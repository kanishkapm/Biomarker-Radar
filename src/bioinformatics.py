"""Bioinformatics, clinical de-risking, preprint velocity, and FDA CDx readiness layer.

Integrates four open biomedical intelligence sources on top of ClinicalTrials.gov & PubMed:
  1. Open Targets Platform v4 GraphQL -> gene/target tractability, Reactome pathways, disease scores & clinical drugs
  2. ClinicalTrials.gov v2             -> TERMINATED/WITHDRAWN counts & biomarker-stratified vs. unstratified attrition
  3. Europe PMC (SRC:PPR)              -> bioRxiv / medRxiv preprints (12-24 month early-signal velocity)
  4. openFDA PMA                       -> FDA companion diagnostic / IVD clearance counts & readiness tier
Also extracts clinical roles (Stratification / PD / Endpoint / Safety) and named biomarker entities from `docs`.
"""
import re
import time
from concurrent.futures import ThreadPoolExecutor

import pandas as pd
import requests

from config import (AREA_BIO, AREAS, DISEASES, GENE_ENSEMBL, PHASES, PREV_FROM, PREV_TO,
                    ROLE_PATTERNS, TERMINATED_STATUSES, WS_FROM, WS_TO)

OT_URL = "https://api.platform.opentargets.org/api/v4/graphql"
EPMC_URL = "https://www.ebi.ac.uk/europepmc/webservices/rest/search"
FDA_PMA_URL = "https://api.fda.gov/device/pma.json"
CT_URL = "https://clinicaltrials.gov/api/v2/studies"

_SESSION = requests.Session()
_SESSION.headers["User-Agent"] = "biomarker-radar-zenixbio/0.2"

_OT_QUERY = """
query TargetInfo($ens: String!) {
  target(ensemblId: $ens) {
    id
    approvedSymbol
    approvedName
    tractability { label modality value }
    pathways { pathway topLevelTerm }
    associatedDiseases(page: {index: 0, size: 3}) {
      rows { score disease { id name } }
    }
    drugAndClinicalCandidates {
      count
      rows {
        maxClinicalStage
        drug { name drugType }
      }
    }
  }
}
"""

_STAGE_ORDER = {"APPROVAL": 4, "PHASE_4": 4, "PHASE_3": 3, "PHASE_2": 2, "PHASE_1": 1, "PRECLINICAL": 0}


def _safe_json(method, url, **kwargs):
    for attempt in range(3):
        try:
            r = _SESSION.request(method, url, timeout=20, **kwargs)
            if r.status_code == 200:
                return r.json()
            if r.status_code in (400, 404):
                return None
        except requests.RequestException:
            pass
        time.sleep(1.0 * (attempt + 1))
    return None


def _ct_count(term, y0, y1, extra="", cond=None):
    adv = f"AREA[StartDate]RANGE[{y0}-01-01,{y1}-12-31]" + (f" AND {extra}" if extra else "")
    if cond:
        adv += f" AND EXPANSION[Concept]AREA[Condition]({cond})"
    params = {"query.term": term, "filter.advanced": adv, "pageSize": 1, "countTotal": "true"}
    j = _safe_json("GET", CT_URL, params=params)
    return int(j.get("totalCount", 0)) if j else 0


# ------------------------------------------------------------------ 1. Open Targets GraphQL
def fetch_opentargets_target(gene_symbol, ensembl_id):
    """Query Open Targets v4 GraphQL for one gene target."""
    j = _safe_json("POST", OT_URL, json={"query": _OT_QUERY, "variables": {"ens": ensembl_id}})
    t = (j or {}).get("data", {}).get("target")
    if not t:
        return None
    tract = t.get("tractability") or []
    has_mod = lambda mod: any(x.get("modality") == mod and x.get("value") for x in tract)
    has_clin = lambda mod: any(
        x.get("modality") == mod and x.get("value")
        and x.get("label") in ("Approved Drug", "Advanced Clinical", "Phase 1 Clinical")
        for x in tract
    )
    pathways = [p.get("pathway") for p in (t.get("pathways") or []) if p.get("pathway")]
    top_terms = [p.get("topLevelTerm") for p in (t.get("pathways") or []) if p.get("topLevelTerm")]
    assoc = (t.get("associatedDiseases") or {}).get("rows") or []
    top_dis = assoc[0]["disease"]["name"] if assoc else "Multiple indications"
    ot_score = float(assoc[0]["score"]) if assoc else 0.0

    cand = t.get("drugAndClinicalCandidates") or {}
    rows = cand.get("rows") or []
    approved = sorted({r["drug"]["name"] for r in rows if r.get("maxClinicalStage") == "APPROVAL" and r.get("drug")})
    clinical = sorted({r["drug"]["name"] for r in rows if r.get("drug") and r["drug"]["name"] not in approved})
    max_stage = max((r.get("maxClinicalStage", "") for r in rows),
                    key=lambda s: _STAGE_ORDER.get(s, -1), default="Preclinical / Tool")
    modalities = sorted({r["drug"].get("drugType", "") for r in rows if r.get("drug") and r["drug"].get("drugType")})

    return dict(
        gene_symbol=t.get("approvedSymbol") or gene_symbol,
        ensembl_id=ensembl_id,
        approved_name=t.get("approvedName") or "",
        sm_tractable=bool(has_clin("SM") or has_mod("SM")),
        ab_tractable=bool(has_clin("AB") or has_mod("AB")),
        protac_tractable=bool(has_clin("PR") or has_mod("PR")),
        sm_clinical=bool(has_clin("SM")),
        ab_clinical=bool(has_clin("AB")),
        top_pathway=pathways[0] if pathways else (top_terms[0] if top_terms else "Signaling"),
        pathway_count=len(set(pathways)),
        top_disease=top_dis,
        ot_score=round(ot_score, 3),
        drug_count=int(cand.get("count") or len(rows)),
        approved_drugs=", ".join(approved[:4]) if approved else "None",
        clinical_drugs=", ".join(clinical[:4]) if clinical else "None",
        modalities=", ".join(modalities[:3]) if modalities else "Exploratory",
        max_drug_stage=max_stage or "Preclinical",
        provenance="Live Open Targets v4",
    )


def collect_bio_targets():
    """Fetch Open Targets data for all unique genes across AREA_BIO, then join to area_id."""
    unique_genes = {g for meta in AREA_BIO.values() for g in meta["genes"] if g in GENE_ENSEMBL}
    gene_map = {}
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {g: ex.submit(fetch_opentargets_target, g, GENE_ENSEMBL[g]) for g in sorted(unique_genes)}
        for g, fut in futs.items():
            res = fut.result()
            if res:
                gene_map[g] = res

    rows = []
    for aid, meta in AREA_BIO.items():
        for g in meta["genes"]:
            if g in gene_map:
                rows.append(dict(area_id=aid, **gene_map[g]))
    return pd.DataFrame(rows)


def baseline_bio_targets():
    """Fallback curated Open Targets structure used if live enrichment has not been run yet."""
    seed = {
        "KRAS": ("KRas proto-oncogene, GTPase", True, True, True, True, False, "RAF/MAP kinase cascade", "Non-small cell lung carcinoma", 0.83, 3, "SOTORASIB, ADAGRASIB", "SALIRASIB", "Small molecule", "APPROVAL"),
        "EGFR": ("Epidermal growth factor receptor", True, True, True, True, True, "Signaling by EGFR", "Non-small cell lung carcinoma", 0.89, 18, "OSIMERTINIB, ERLOTINIB, CETUXIMAB", "AMIVANTAMAB, LAZERTINIB", "Small molecule, Antibody", "APPROVAL"),
        "ERBB2": ("Erb-b2 receptor tyrosine kinase 2", True, True, True, True, True, "Signaling by ERBB2", "Breast carcinoma", 0.87, 14, "TRASTUZUMAB, TUCATINIB", "TRASTUZUMAB DERUXTECAN", "Antibody, Small molecule", "APPROVAL"),
        "ESR1": ("Estrogen receptor 1", True, False, True, True, False, "Estrogen-dependent gene expression", "Breast carcinoma", 0.84, 9, "ELACESTRANT, FULVESTRANT", "CAMIZESTRANT, GIRESDESTRANT", "Small molecule", "APPROVAL"),
        "TP53": ("Tumor protein p53", True, False, False, False, False, "Transcriptional Regulation by TP53", "Li-Fraumeni syndrome", 0.91, 2, "None", "APR-246, PC14586", "Small molecule", "PHASE_2"),
        "BRCA1": ("BRCA1 DNA repair associated", False, False, False, False, False, "Homology Directed Repair", "Hereditary breast & ovarian cancer", 0.92, 0, "None (PARP synthetic lethality)", "OLAPARIB (pathway)", "Small molecule", "APPROVAL"),
        "BRCA2": ("BRCA2 DNA repair associated", False, False, False, False, False, "Homology Directed Repair", "Hereditary breast & ovarian cancer", 0.91, 0, "None (PARP synthetic lethality)", "TALAZOPARIB (pathway)", "Small molecule", "APPROVAL"),
        "CD274": ("CD274 molecule (PD-L1)", False, True, False, False, True, "PD-1 signaling", "Non-small cell lung carcinoma", 0.82, 7, "ATEZOLIZUMAB, DURVALUMAB, AVELUMAB", "COSIBELIMAB", "Antibody", "APPROVAL"),
        "MSH2": ("MutS homolog 2", False, False, False, False, False, "Mismatch repair", "Lynch syndrome", 0.88, 0, "None (IO predictive marker)", "PEMBROLIZUMAB (MSI-H)", "Antibody", "APPROVAL"),
        "TNFRSF17": ("TNF receptor superfamily member 17 (BCMA)", False, True, False, False, True, "TNFR2 non-canonical NF-kB", "Multiple myeloma", 0.85, 6, "TECLISTAMAB, CILTACABTAGENE", "BELANTAMAB MAFODOTIN", "Antibody, Cell therapy", "APPROVAL"),
        "CD19": ("CD19 molecule", False, True, False, False, True, "B cell receptor signaling", "B-cell acute lymphoblastic leukemia", 0.86, 8, "TISAGENLECLEUCEL, AXICABTAGENE", "OBECABTAGENE", "Cell therapy, Antibody", "APPROVAL"),
        "MAPT": ("Microtubule associated protein tau", True, True, True, False, True, "Axon guidance & tau phosphorylation", "Alzheimer disease", 0.84, 4, "None", "SEMTEMEMAB, BIIB080", "Antibody, Oligonucleotide", "PHASE_2"),
        "NEFL": ("Neurofilament light chain", False, False, False, False, False, "Axonal cytoskeleton integrity", "Amyotrophic lateral sclerosis", 0.72, 0, "None (PD/prognostic biomarker)", "TOFERSEN (NfL endpoint)", "Oligonucleotide", "APPROVAL"),
        "APP": ("Amyloid beta precursor protein", True, True, False, False, True, "Amyloid fiber formation", "Alzheimer disease", 0.90, 5, "LECANEMAB, DONANEMAB", "REMTERNETUG", "Antibody", "APPROVAL"),
        "TREM2": ("Triggering receptor expressed on myeloid cells 2", False, True, False, False, True, "Microglial activation / DAP12", "Alzheimer disease", 0.78, 2, "None", "AL002, DNL919", "Antibody", "PHASE_2"),
        "LRRK2": ("Leucine rich repeat kinase 2", True, False, True, False, False, "Rab GTPase / autophagy", "Parkinson disease", 0.85, 3, "None", "BIIB122 (DNL151), DNL201", "Small molecule", "PHASE_2"),
        "SNCA": ("Synuclein alpha", True, True, True, False, True, "Alpha-synuclein aggregation", "Parkinson disease", 0.87, 3, "None", "PRASINEZUMAB, BIIB054", "Antibody", "PHASE_2"),
        "PCSK9": ("Proprotein convertase subtilisin/kexin type 9", True, True, False, True, True, "Plasma lipoprotein clearance", "Familial hypercholesterolemia", 0.91, 6, "EVOLOCUMAB, ALIROCUMAB, INCLISIRAN", "MK-0616", "Antibody, siRNA, Peptide", "APPROVAL"),
        "LPA": ("Lipoprotein(a)", False, False, False, False, False, "Lipoprotein metabolism", "Coronary artery disease", 0.82, 3, "None", "PELACARSEN, OLPASIRAN, LEPODISIRAN", "Oligonucleotide, siRNA", "PHASE_3"),
        "NPPB": ("Natriuretic peptide B (NT-proBNP)", False, True, False, False, True, "Natriuretic peptide signaling", "Heart failure", 0.80, 1, "NESIRITIDE", "CENDERITIDE", "Protein", "APPROVAL"),
        "TNNI3": ("Troponin I3, cardiac type", False, False, False, False, False, "Cardiac muscle contraction", "Cardiomyopathy", 0.83, 0, "None (diagnostic marker)", "Diagnostic standard", "Diagnostic", "APPROVAL"),
        "CYP2C19": ("Cytochrome P450 family 2 subfamily C 19", True, False, False, False, False, "Xenobiotic / clopidogrel metabolism", "Clopidogrel pharmacogenetics", 0.79, 0, "PGx dosing marker", "CPIC guideline biomarker", "Diagnostic", "APPROVAL"),
        "DPYD": ("Dihydropyrimidine dehydrogenase", True, False, False, False, False, "Pyrimidine catabolism", "Fluoropyrimidine toxicity", 0.81, 0, "PGx toxicity marker", "5-FU / capecitabine safety", "Diagnostic", "APPROVAL"),
        "UGT1A1": ("UDP glucuronosyltransferase 1A1", True, False, False, False, False, "Glucuronidation / irinotecan", "Irinotecan neutropenia", 0.80, 0, "PGx dosing marker", "Sacituzumab / irinotecan", "Diagnostic", "APPROVAL"),
        "S100A8": ("S100 calcium binding protein A8 (Calprotectin)", False, True, False, False, False, "Neutrophil degranulation", "Inflammatory bowel disease", 0.69, 1, "None", "Tasquinimod", "Small molecule", "PHASE_2"),
        "IFNG": ("Interferon gamma", False, True, False, False, True, "Interferon gamma signaling", "Hemophagocytic lymphohistiocytosis", 0.77, 3, "EMAPALUMAB", "FONTOLIZUMAB", "Antibody", "APPROVAL"),
        "STAT1": ("Signal transducer and activator of transcription 1", True, False, True, False, False, "JAK-STAT signaling", "Autoimmune / interferonopathy", 0.76, 1, "RUXOLITINIB (pathway)", "JAK/STAT modulators", "Small molecule", "APPROVAL"),
        "DNMT3A": ("DNA methyltransferase 3 alpha", True, False, True, True, False, "DNA methylation", "Acute myeloid leukemia", 0.83, 2, "AZACITIDINE, DECITABINE", "GSK3685032", "Small molecule", "APPROVAL"),
        "MGMT": ("O-6-methylguanine-DNA methyltransferase", True, False, False, False, False, "Direct DNA reversal repair", "Glioblastoma", 0.78, 1, "TEMOZOLOMIDE (predictive)", "LOMEGUATRIB", "Small molecule", "PHASE_2"),
        "GLP1R": ("Glucagon like peptide 1 receptor", True, True, False, True, False, "Incretin / GLP-1 signaling", "Type 2 diabetes & obesity", 0.90, 9, "SEMAGLUTIDE, TIRZEPATIDE, LIRAGLUTIDE", "ORFORGLIPRON, RETATRUTIDE", "Peptide, Small molecule", "APPROVAL"),
        "IL23A": ("Interleukin 23 subunit alpha", False, True, False, False, True, "Interleukin-23 signaling", "Psoriasis & Crohn disease", 0.86, 5, "GUSELKUMAB, RISANKIZUMAB, MIRIKIZUMAB", "ICOTROKINRA", "Antibody, Peptide", "APPROVAL"),
        "GDF15": ("Growth differentiation factor 15", False, True, False, False, False, "Cellular stress & cachexia response", "Cancer cachexia / cardiometabolic", 0.74, 2, "None", "PONSEGROMAB, NGM120", "Antibody", "PHASE_2"),
    }
    rows = []
    for aid, meta in AREA_BIO.items():
        for g in meta["genes"]:
            if g in seed:
                s = seed[g]
                rows.append(dict(
                    area_id=aid, gene_symbol=g, ensembl_id=GENE_ENSEMBL.get(g, ""),
                    approved_name=s[0], sm_tractable=s[1], ab_tractable=s[2], protac_tractable=s[3],
                    sm_clinical=s[4], ab_clinical=s[5], top_pathway=s[6], pathway_count=12,
                    top_disease=s[7], ot_score=s[8], drug_count=s[9], approved_drugs=s[10],
                    clinical_drugs=s[11], modalities=s[12], max_drug_stage=s[13],
                    provenance="Curated Open Targets baseline",
                ))
    return pd.DataFrame(rows)


# ------------------------------------------------------------------ 2. Preprints (Europe PMC bioRxiv/medRxiv)
def epmc_preprint_count(term, y0, y1):
    q = f"SRC:PPR AND ({term}) AND FIRST_PDATE:[{y0}-01-01 TO {y1}-12-31]"
    j = _safe_json("GET", EPMC_URL, params={"query": q, "format": "json", "pageSize": 1})
    return int(j.get("hitCount", 0)) if j else 0


def collect_preprints(areas=None):
    areas = areas or AREAS
    rows = []

    def job(aid):
        q = AREAS[aid]["ct"]
        now = epmc_preprint_count(q, WS_FROM, WS_TO)
        prev = epmc_preprint_count(q, PREV_FROM, PREV_TO)
        return dict(area_id=aid, preprints_now=now, preprints_prev=prev,
                    preprint_growth=round((now + 1) / (prev + 1), 2))

    with ThreadPoolExecutor(max_workers=4) as ex:
        for r in ex.map(job, list(areas)):
            rows.append(r)
    return pd.DataFrame(rows)


# ------------------------------------------------------------------ 3. Terminated trials & De-risking
def collect_terminated_pipeline(areas=None):
    areas = areas or AREAS
    jobs = [(a, p, s) for a in areas for p in PHASES for s in TERMINATED_STATUSES]

    def run(j):
        a, p, s = j
        n = _ct_count(AREAS[a]["ct"], WS_FROM, WS_TO, extra=f"AREA[Phase]{p} AND AREA[OverallStatus]{s}")
        return dict(area_id=a, phase=p, status=s, trials=n)

    with ThreadPoolExecutor(max_workers=4) as ex:
        rows = list(ex.map(run, jobs))
    return pd.DataFrame(rows)


def collect_derisk_disease():
    """Compare Phase 2/3 completion vs. termination rates for biomarker-mentioned vs. overall disease trials."""
    bm_term = "biomarker OR ctDNA OR mutation OR expression OR genomic OR proteomic OR tau OR predictive"
    rows = []

    def run(disease):
        cond, _ = DISEASES[disease]
        p23 = "(AREA[Phase]PHASE2 OR AREA[Phase]PHASE3)"
        st_comp = _ct_count(bm_term, 2016, WS_TO, extra=f"{p23} AND AREA[OverallStatus]COMPLETED", cond=cond)
        st_term = _ct_count(bm_term, 2016, WS_TO,
                            extra=f"{p23} AND (AREA[OverallStatus]TERMINATED OR AREA[OverallStatus]WITHDRAWN)", cond=cond)
        all_comp = _ct_count("", 2016, WS_TO, extra=f"{p23} AND AREA[OverallStatus]COMPLETED", cond=cond)
        all_term = _ct_count("", 2016, WS_TO,
                             extra=f"{p23} AND (AREA[OverallStatus]TERMINATED OR AREA[OverallStatus]WITHDRAWN)", cond=cond)
        un_comp = max(all_comp - st_comp, 0)
        un_term = max(all_term - st_term, 0)
        st_rate = 100.0 * st_term / max(st_comp + st_term, 1)
        un_rate = 100.0 * un_term / max(un_comp + un_term, 1)
        return dict(
            disease=disease,
            stratified_completed=st_comp, stratified_terminated=st_term,
            unstratified_completed=un_comp, unstratified_terminated=un_term,
            stratified_term_pct=round(st_rate, 1),
            unstratified_term_pct=round(un_rate, 1),
            derisk_lift_pp=round(un_rate - st_rate, 1),
            provenance="Live ClinicalTrials.gov v2",
        )

    with ThreadPoolExecutor(max_workers=4) as ex:
        rows = list(ex.map(run, list(DISEASES)))
    return pd.DataFrame(rows)


# ------------------------------------------------------------------ 4. FDA CDx / IVD Readiness
def collect_cdx_readiness():
    rows = []
    for aid, meta in AREA_BIO.items():
        j = _safe_json("GET", FDA_PMA_URL, params={"search": meta["cdx_query"], "limit": 1})
        pma_hits = int((j or {}).get("meta", {}).get("results", {}).get("total", 0))
        rows.append(dict(
            area_id=aid,
            cdx_tier=meta["cdx_tier"],
            fda_pma_hits=pma_hits,
            cdx_note=meta["cdx_note"],
            anchor_entities=", ".join(meta["entities"][:5]),
            provenance="Live openFDA PMA + curated CDx",
        ))
    return pd.DataFrame(rows)


def baseline_cdx_readiness():
    return pd.DataFrame([
        dict(
            area_id=aid, cdx_tier=meta["cdx_tier"], fda_pma_hits=None,
            cdx_note=meta["cdx_note"], anchor_entities=", ".join(meta["entities"][:5]),
            provenance="Curated FDA CDx baseline",
        )
        for aid, meta in AREA_BIO.items()
    ])


# ------------------------------------------------------------------ 5. Text Role & Entity Extraction over `docs`
_ROLE_RE = {role: re.compile(pat, re.I) for role, pat in ROLE_PATTERNS.items()}


def classify_docs_roles(docs_df):
    """Tag each record in `docs` with primary clinical role and matched named biomarker entities."""
    if not len(docs_df):
        return pd.DataFrame(columns=["doc_id", "area_id", "source", "role", "entities"])
    rows = []
    for _, r in docs_df.iterrows():
        text = str(r.get("text") or "")
        aid = r.get("area_id")
        role_scores = {role: len(rx.findall(text)) for role, rx in _ROLE_RE.items()}
        best_role = max(role_scores.items(), key=lambda x: x[1])[0] if any(role_scores.values()) else "Exploratory / Discovery"
        ents = [e for e in AREA_BIO.get(aid, {}).get("entities", []) if re.search(rf"\b{re.escape(e)}\b", text, re.I)]
        rows.append(dict(doc_id=r.get("doc_id"), area_id=aid, source=r.get("source"),
                         role=best_role, entities=", ".join(ents[:4])))
    return pd.DataFrame(rows)
