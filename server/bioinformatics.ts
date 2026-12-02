import {
  AREA_BIO,
  AREAS,
  DISEASES,
  GENE_ENSEMBL,
  PHASES,
  PREV_FROM,
  PREV_TO,
  ROLE_PATTERNS,
  TERMINATED_STATUSES,
  WS_FROM,
  WS_TO,
} from "./config.ts";

export interface BioTargetRow {
  area_id: string;
  gene_symbol: string;
  ensembl_id: string;
  approved_name: string;
  sm_tractable: boolean;
  ab_tractable: boolean;
  protac_tractable: boolean;
  sm_clinical: boolean;
  ab_clinical: boolean;
  top_pathway: string;
  pathway_count: number;
  top_disease: string;
  ot_score: number;
  drug_count: number;
  approved_drugs: string;
  clinical_drugs: string;
  modalities: string;
  max_drug_stage: string;
  provenance: string;
}

export interface CdxReadinessRow {
  area_id: string;
  cdx_tier: string;
  fda_pma_hits: number | null;
  cdx_note: string;
  anchor_entities: string;
  provenance: string;
}

export interface PreprintRow {
  area_id: string;
  preprints_now: number;
  preprints_prev: number;
  preprint_growth: number;
}

export interface DeriskDiseaseRow {
  disease: string;
  stratified_completed: number;
  stratified_terminated: number;
  unstratified_completed: number;
  unstratified_terminated: number;
  stratified_term_pct: number;
  unstratified_term_pct: number;
  derisk_lift_pp: number;
  provenance: string;
}

export interface TerminatedPipelineRow {
  area_id: string;
  phase: string;
  status: string;
  trials: number;
}

export interface DocRecord {
  doc_id: string;
  area_id: string;
  source: "pubmed" | "trial";
  ref: string;
  title: string;
  year: number;
  text: string;
  strong: number;
}

export interface DocRoleRow {
  doc_id: string;
  area_id: string;
  source: string;
  role: string;
  entities: string;
}

const OT_URL = "https://api.platform.opentargets.org/api/v4/graphql";
const EPMC_URL = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";
const FDA_PMA_URL = "https://api.fda.gov/device/pma.json";
const CT_URL = "https://clinicaltrials.gov/api/v2/studies";

const OT_QUERY = `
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
`;

const STAGE_ORDER: Record<string, number> = {
  APPROVAL: 4,
  PHASE_4: 4,
  PHASE_3: 3,
  PHASE_2: 2,
  PHASE_1: 1,
  PRECLINICAL: 0,
};

async function safeJson(url: string, init?: RequestInit): Promise<any> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(url, {
        ...init,
        signal: ctrl.signal,
        headers: {
          "User-Agent": "biomarker-radar-zenixbio/0.2",
          ...(init?.headers ?? {}),
        },
      });
      clearTimeout(timer);
      if (res.ok) return await res.json();
      if (res.status === 400 || res.status === 404) return null;
    } catch {
      // retry once
    }
    await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
  }
  return null;
}

export async function ctCount(term: string, y0: number, y1: number, extra = "", cond?: string): Promise<number> {
  let adv = `AREA[StartDate]RANGE[${y0}-01-01,${y1}-12-31]${extra ? ` AND ${extra}` : ""}`;
  if (cond) adv += ` AND EXPANSION[Concept]AREA[Condition](${cond})`;
  const qs = new URLSearchParams({
    "query.term": term,
    "filter.advanced": adv,
    pageSize: "1",
    countTotal: "true",
  });
  const j = await safeJson(`${CT_URL}?${qs.toString()}`);
  return j ? Number(j.totalCount || 0) : 0;
}

export async function fetchOpenTargetsTarget(geneSymbol: string, ensemblId: string): Promise<Omit<BioTargetRow, "area_id"> | null> {
  const j = await safeJson(OT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: OT_QUERY, variables: { ens: ensemblId } }),
  });
  const t = j?.data?.target;
  if (!t) return null;

  const tract: any[] = t.tractability ?? [];
  const hasMod = (mod: string) => tract.some((x) => x.modality === mod && x.value);
  const hasClin = (mod: string) =>
    tract.some(
      (x) =>
        x.modality === mod &&
        x.value &&
        ["Approved Drug", "Advanced Clinical", "Phase 1 Clinical"].includes(x.label),
    );
  const pathways: string[] = (t.pathways ?? []).map((p: any) => p.pathway).filter(Boolean);
  const topTerms: string[] = (t.pathways ?? []).map((p: any) => p.topLevelTerm).filter(Boolean);
  const assoc: any[] = t.associatedDiseases?.rows ?? [];
  const topDis = assoc[0]?.disease?.name ?? "Multiple indications";
  const otScore = assoc[0] ? Number(assoc[0].score) : 0;

  const cand = t.drugAndClinicalCandidates ?? {};
  const rows: any[] = cand.rows ?? [];
  const approvedSet = new Set<string>();
  const clinicalSet = new Set<string>();
  const modSet = new Set<string>();
  let maxStage = "Preclinical / Tool";
  let bestOrder = -1;

  for (const r of rows) {
    const drugName = r.drug?.name;
    const st = r.maxClinicalStage ?? "";
    if ((STAGE_ORDER[st] ?? -1) > bestOrder) {
      bestOrder = STAGE_ORDER[st] ?? -1;
      maxStage = st || maxStage;
    }
    if (r.drug?.drugType) modSet.add(r.drug.drugType);
    if (drugName) {
      if (st === "APPROVAL") approvedSet.add(drugName);
    }
  }
  for (const r of rows) {
    const drugName = r.drug?.name;
    if (drugName && !approvedSet.has(drugName)) clinicalSet.add(drugName);
  }

  return {
    gene_symbol: t.approvedSymbol || geneSymbol,
    ensembl_id: ensemblId,
    approved_name: t.approvedName || "",
    sm_tractable: Boolean(hasClin("SM") || hasMod("SM")),
    ab_tractable: Boolean(hasClin("AB") || hasMod("AB")),
    protac_tractable: Boolean(hasClin("PR") || hasMod("PR")),
    sm_clinical: Boolean(hasClin("SM")),
    ab_clinical: Boolean(hasClin("AB")),
    top_pathway: pathways[0] || topTerms[0] || "Signaling",
    pathway_count: new Set(pathways).size,
    top_disease: topDis,
    ot_score: Math.round(otScore * 1000) / 1000,
    drug_count: Number(cand.count ?? rows.length),
    approved_drugs: approvedSet.size ? Array.from(approvedSet).sort().slice(0, 4).join(", ") : "None",
    clinical_drugs: clinicalSet.size ? Array.from(clinicalSet).sort().slice(0, 4).join(", ") : "None",
    modalities: modSet.size ? Array.from(modSet).sort().slice(0, 3).join(", ") : "Exploratory",
    max_drug_stage: maxStage || "Preclinical",
    provenance: "Live Open Targets v4",
  };
}

export async function collectBioTargets(): Promise<BioTargetRow[]> {
  const uniqueGenes = Array.from(
    new Set(
      Object.values(AREA_BIO)
        .flatMap((m) => m.genes)
        .filter((g) => g in GENE_ENSEMBL),
    ),
  ).sort();

  const geneMap = new Map<string, Omit<BioTargetRow, "area_id">>();
  const concurrency = 4;
  for (let i = 0; i < uniqueGenes.length; i += concurrency) {
    const batch = uniqueGenes.slice(i, i + concurrency);
    const res = await Promise.all(batch.map((g) => fetchOpenTargetsTarget(g, GENE_ENSEMBL[g])));
    batch.forEach((g, idx) => {
      if (res[idx]) geneMap.set(g, res[idx]!);
    });
  }

  const rows: BioTargetRow[] = [];
  for (const [aid, meta] of Object.entries(AREA_BIO)) {
    for (const g of meta.genes) {
      const hit = geneMap.get(g);
      if (hit) rows.push({ area_id: aid, ...hit });
    }
  }
  return rows;
}

type SeedTuple = [
  string,
  boolean,
  boolean,
  boolean,
  boolean,
  boolean,
  string,
  string,
  number,
  number,
  string,
  string,
  string,
  string,
];

const BIO_SEED: Record<string, SeedTuple> = {
  KRAS: ["KRas proto-oncogene, GTPase", true, true, true, true, false, "RAF/MAP kinase cascade", "Non-small cell lung carcinoma", 0.83, 3, "SOTORASIB, ADAGRASIB", "SALIRASIB", "Small molecule", "APPROVAL"],
  EGFR: ["Epidermal growth factor receptor", true, true, true, true, true, "Signaling by EGFR", "Non-small cell lung carcinoma", 0.89, 18, "OSIMERTINIB, ERLOTINIB, CETUXIMAB", "AMIVANTAMAB, LAZERTINIB", "Small molecule, Antibody", "APPROVAL"],
  ERBB2: ["Erb-b2 receptor tyrosine kinase 2", true, true, true, true, true, "Signaling by ERBB2", "Breast carcinoma", 0.87, 14, "TRASTUZUMAB, TUCATINIB", "TRASTUZUMAB DERUXTECAN", "Antibody, Small molecule", "APPROVAL"],
  ESR1: ["Estrogen receptor 1", true, false, true, true, false, "Estrogen-dependent gene expression", "Breast carcinoma", 0.84, 9, "ELACESTRANT, FULVESTRANT", "CAMIZESTRANT, GIRESDESTRANT", "Small molecule", "APPROVAL"],
  TP53: ["Tumor protein p53", true, false, false, false, false, "Transcriptional Regulation by TP53", "Li-Fraumeni syndrome", 0.91, 2, "None", "APR-246, PC14586", "Small molecule", "PHASE_2"],
  BRCA1: ["BRCA1 DNA repair associated", false, false, false, false, false, "Homology Directed Repair", "Hereditary breast & ovarian cancer", 0.92, 0, "None (PARP synthetic lethality)", "OLAPARIB (pathway)", "Small molecule", "APPROVAL"],
  BRCA2: ["BRCA2 DNA repair associated", false, false, false, false, false, "Homology Directed Repair", "Hereditary breast & ovarian cancer", 0.91, 0, "None (PARP synthetic lethality)", "TALAZOPARIB (pathway)", "Small molecule", "APPROVAL"],
  CD274: ["CD274 molecule (PD-L1)", false, true, false, false, true, "PD-1 signaling", "Non-small cell lung carcinoma", 0.82, 7, "ATEZOLIZUMAB, DURVALUMAB, AVELUMAB", "COSIBELIMAB", "Antibody", "APPROVAL"],
  MSH2: ["MutS homolog 2", false, false, false, false, false, "Mismatch repair", "Lynch syndrome", 0.88, 0, "None (IO predictive marker)", "PEMBROLIZUMAB (MSI-H)", "Antibody", "APPROVAL"],
  TNFRSF17: ["TNF receptor superfamily member 17 (BCMA)", false, true, false, false, true, "TNFR2 non-canonical NF-kB", "Multiple myeloma", 0.85, 6, "TECLISTAMAB, CILTACABTAGENE", "BELANTAMAB MAFODOTIN", "Antibody, Cell therapy", "APPROVAL"],
  CD19: ["CD19 molecule", false, true, false, false, true, "B cell receptor signaling", "B-cell acute lymphoblastic leukemia", 0.86, 8, "TISAGENLECLEUCEL, AXICABTAGENE", "OBECABTAGENE", "Cell therapy, Antibody", "APPROVAL"],
  MAPT: ["Microtubule associated protein tau", true, true, true, false, true, "Axon guidance & tau phosphorylation", "Alzheimer disease", 0.84, 4, "None", "SEMTEMEMAB, BIIB080", "Antibody, Oligonucleotide", "PHASE_2"],
  NEFL: ["Neurofilament light chain", false, false, false, false, false, "Axonal cytoskeleton integrity", "Amyotrophic lateral sclerosis", 0.72, 0, "None (PD/prognostic biomarker)", "TOFERSEN (NfL endpoint)", "Oligonucleotide", "APPROVAL"],
  APP: ["Amyloid beta precursor protein", true, true, false, false, true, "Amyloid fiber formation", "Alzheimer disease", 0.90, 5, "LECANEMAB, DONANEMAB", "REMTERNETUG", "Antibody", "APPROVAL"],
  TREM2: ["Triggering receptor expressed on myeloid cells 2", false, true, false, false, true, "Microglial activation / DAP12", "Alzheimer disease", 0.78, 2, "None", "AL002, DNL919", "Antibody", "PHASE_2"],
  LRRK2: ["Leucine rich repeat kinase 2", true, false, true, false, false, "Rab GTPase / autophagy", "Parkinson disease", 0.85, 3, "None", "BIIB122 (DNL151), DNL201", "Small molecule", "PHASE_2"],
  SNCA: ["Synuclein alpha", true, true, true, false, true, "Alpha-synuclein aggregation", "Parkinson disease", 0.87, 3, "None", "PRASINEZUMAB, BIIB054", "Antibody", "PHASE_2"],
  PCSK9: ["Proprotein convertase subtilisin/kexin type 9", true, true, false, true, true, "Plasma lipoprotein clearance", "Familial hypercholesterolemia", 0.91, 6, "EVOLOCUMAB, ALIROCUMAB, INCLISIRAN", "MK-0616", "Antibody, siRNA, Peptide", "APPROVAL"],
  LPA: ["Lipoprotein(a)", false, false, false, false, false, "Lipoprotein metabolism", "Coronary artery disease", 0.82, 3, "None", "PELACARSEN, OLPASIRAN, LEPODISIRAN", "Oligonucleotide, siRNA", "PHASE_3"],
  NPPB: ["Natriuretic peptide B (NT-proBNP)", false, true, false, false, true, "Natriuretic peptide signaling", "Heart failure", 0.80, 1, "NESIRITIDE", "CENDERITIDE", "Protein", "APPROVAL"],
  TNNI3: ["Troponin I3, cardiac type", false, false, false, false, false, "Cardiac muscle contraction", "Cardiomyopathy", 0.83, 0, "None (diagnostic marker)", "Diagnostic standard", "Diagnostic", "APPROVAL"],
  CYP2C19: ["Cytochrome P450 family 2 subfamily C 19", true, false, false, false, false, "Xenobiotic / clopidogrel metabolism", "Clopidogrel pharmacogenetics", 0.79, 0, "PGx dosing marker", "CPIC guideline biomarker", "Diagnostic", "APPROVAL"],
  DPYD: ["Dihydropyrimidine dehydrogenase", true, false, false, false, false, "Pyrimidine catabolism", "Fluoropyrimidine toxicity", 0.81, 0, "PGx toxicity marker", "5-FU / capecitabine safety", "Diagnostic", "APPROVAL"],
  UGT1A1: ["UDP glucuronosyltransferase 1A1", true, false, false, false, false, "Glucuronidation / irinotecan", "Irinotecan neutropenia", 0.80, 0, "PGx dosing marker", "Sacituzumab / irinotecan", "Diagnostic", "APPROVAL"],
  S100A8: ["S100 calcium binding protein A8 (Calprotectin)", false, true, false, false, false, "Neutrophil degranulation", "Inflammatory bowel disease", 0.69, 1, "None", "Tasquinimod", "Small molecule", "PHASE_2"],
  IFNG: ["Interferon gamma", false, true, false, false, true, "Interferon gamma signaling", "Hemophagocytic lymphohistiocytosis", 0.77, 3, "EMAPALUMAB", "FONTOLIZUMAB", "Antibody", "APPROVAL"],
  STAT1: ["Signal transducer and activator of transcription 1", true, false, true, false, false, "JAK-STAT signaling", "Autoimmune / interferonopathy", 0.76, 1, "RUXOLITINIB (pathway)", "JAK/STAT modulators", "Small molecule", "APPROVAL"],
  DNMT3A: ["DNA methyltransferase 3 alpha", true, false, true, true, false, "DNA methylation", "Acute myeloid leukemia", 0.83, 2, "AZACITIDINE, DECITABINE", "GSK3685032", "Small molecule", "APPROVAL"],
  MGMT: ["O-6-methylguanine-DNA methyltransferase", true, false, false, false, false, "Direct DNA reversal repair", "Glioblastoma", 0.78, 1, "TEMOZOLOMIDE (predictive)", "LOMEGUATRIB", "Small molecule", "PHASE_2"],
  GLP1R: ["Glucagon like peptide 1 receptor", true, true, false, true, false, "Incretin / GLP-1 signaling", "Type 2 diabetes & obesity", 0.90, 9, "SEMAGLUTIDE, TIRZEPATIDE, LIRAGLUTIDE", "ORFORGLIPRON, RETATRUTIDE", "Peptide, Small molecule", "APPROVAL"],
  IL23A: ["Interleukin 23 subunit alpha", false, true, false, false, true, "Interleukin-23 signaling", "Psoriasis & Crohn disease", 0.86, 5, "GUSELKUMAB, RISANKIZUMAB, MIRIKIZUMAB", "ICOTROKINRA", "Antibody, Peptide", "APPROVAL"],
  GDF15: ["Growth differentiation factor 15", false, true, false, false, false, "Cellular stress & cachexia response", "Cancer cachexia / cardiometabolic", 0.74, 2, "None", "PONSEGROMAB, NGM120", "Antibody", "PHASE_2"],
};

export function baselineBioTargets(): BioTargetRow[] {
  const rows: BioTargetRow[] = [];
  for (const [aid, meta] of Object.entries(AREA_BIO)) {
    for (const g of meta.genes) {
      const s = BIO_SEED[g];
      if (!s) continue;
      rows.push({
        area_id: aid,
        gene_symbol: g,
        ensembl_id: GENE_ENSEMBL[g] ?? "",
        approved_name: s[0],
        sm_tractable: s[1],
        ab_tractable: s[2],
        protac_tractable: s[3],
        sm_clinical: s[4],
        ab_clinical: s[5],
        top_pathway: s[6],
        pathway_count: 12,
        top_disease: s[7],
        ot_score: s[8],
        drug_count: s[9],
        approved_drugs: s[10],
        clinical_drugs: s[11],
        modalities: s[12],
        max_drug_stage: s[13],
        provenance: "Curated Open Targets baseline",
      });
    }
  }
  return rows;
}

export async function epmcPreprintCount(term: string, y0: number, y1: number): Promise<number> {
  const q = `SRC:PPR AND (${term}) AND FIRST_PDATE:[${y0}-01-01 TO ${y1}-12-31]`;
  const qs = new URLSearchParams({ query: q, format: "json", pageSize: "1" });
  const j = await safeJson(`${EPMC_URL}?${qs.toString()}`);
  return j ? Number(j.hitCount || 0) : 0;
}

export async function collectPreprints(): Promise<PreprintRow[]> {
  const keys = Object.keys(AREAS);
  const rows: PreprintRow[] = [];
  for (let i = 0; i < keys.length; i += 4) {
    const batch = keys.slice(i, i + 4);
    const res = await Promise.all(
      batch.map(async (aid) => {
        const q = AREAS[aid].ct;
        const [now, prev] = await Promise.all([epmcPreprintCount(q, WS_FROM, WS_TO), epmcPreprintCount(q, PREV_FROM, PREV_TO)]);
        return {
          area_id: aid,
          preprints_now: now,
          preprints_prev: prev,
          preprint_growth: Math.round(((now + 1) / (prev + 1)) * 100) / 100,
        };
      }),
    );
    rows.push(...res);
  }
  return rows;
}

export async function collectTerminatedPipeline(): Promise<TerminatedPipelineRow[]> {
  const jobs = Object.keys(AREAS).flatMap((a) =>
    PHASES.flatMap((p) => TERMINATED_STATUSES.map((s) => ({ a, p, s }))),
  );
  const rows: TerminatedPipelineRow[] = [];
  for (let i = 0; i < jobs.length; i += 6) {
    const batch = jobs.slice(i, i + 6);
    const res = await Promise.all(
      batch.map(async ({ a, p, s }) => {
        const trials = await ctCount(AREAS[a].ct, WS_FROM, WS_TO, `AREA[Phase]${p} AND AREA[OverallStatus]${s}`);
        return { area_id: a, phase: p, status: s, trials };
      }),
    );
    rows.push(...res);
  }
  return rows;
}

export async function collectDeriskDisease(): Promise<DeriskDiseaseRow[]> {
  const bmTerm = "biomarker OR ctDNA OR mutation OR expression OR genomic OR proteomic OR tau OR predictive";
  const p23 = "(AREA[Phase]PHASE2 OR AREA[Phase]PHASE3)";
  const entries = Object.entries(DISEASES);
  const rows: DeriskDiseaseRow[] = [];
  for (let i = 0; i < entries.length; i += 2) {
    const batch = entries.slice(i, i + 2);
    const res = await Promise.all(
      batch.map(async ([disease, [cond]]) => {
        const [stComp, stTerm, allComp, allTerm] = await Promise.all([
          ctCount(bmTerm, 2016, WS_TO, `${p23} AND AREA[OverallStatus]COMPLETED`, cond),
          ctCount(bmTerm, 2016, WS_TO, `${p23} AND (AREA[OverallStatus]TERMINATED OR AREA[OverallStatus]WITHDRAWN)`, cond),
          ctCount("", 2016, WS_TO, `${p23} AND AREA[OverallStatus]COMPLETED`, cond),
          ctCount("", 2016, WS_TO, `${p23} AND (AREA[OverallStatus]TERMINATED OR AREA[OverallStatus]WITHDRAWN)`, cond),
        ]);
        const unComp = Math.max(allComp - stComp, 0);
        const unTerm = Math.max(allTerm - stTerm, 0);
        const stRate = (100 * stTerm) / Math.max(stComp + stTerm, 1);
        const unRate = (100 * unTerm) / Math.max(unComp + unTerm, 1);
        return {
          disease,
          stratified_completed: stComp,
          stratified_terminated: stTerm,
          unstratified_completed: unComp,
          unstratified_terminated: unTerm,
          stratified_term_pct: Math.round(stRate * 10) / 10,
          unstratified_term_pct: Math.round(unRate * 10) / 10,
          derisk_lift_pp: Math.round((unRate - stRate) * 10) / 10,
          provenance: "Live ClinicalTrials.gov v2",
        };
      }),
    );
    rows.push(...res);
  }
  return rows;
}

export async function collectCdxReadiness(): Promise<CdxReadinessRow[]> {
  const entries = Object.entries(AREA_BIO);
  const rows: CdxReadinessRow[] = [];
  for (let i = 0; i < entries.length; i += 4) {
    const batch = entries.slice(i, i + 4);
    const res = await Promise.all(
      batch.map(async ([aid, meta]) => {
        const qs = new URLSearchParams({ search: meta.cdx_query, limit: "1" });
        const j = await safeJson(`${FDA_PMA_URL}?${qs.toString()}`);
        const pmaHits = Number(j?.meta?.results?.total ?? 0);
        return {
          area_id: aid,
          cdx_tier: meta.cdx_tier,
          fda_pma_hits: pmaHits,
          cdx_note: meta.cdx_note,
          anchor_entities: meta.entities.slice(0, 5).join(", "),
          provenance: "Live openFDA PMA + curated CDx",
        };
      }),
    );
    rows.push(...res);
  }
  return rows;
}

export function baselineCdxReadiness(): CdxReadinessRow[] {
  const pmaDefaults: Record<string, number> = {
    ctdna_mrd: 28,
    liquid_biopsy: 22,
    neuro_blood: 9,
    immuno_response: 41,
    cgt_markers: 6,
    microbiome: 0,
    pgx: 14,
    germline: 32,
    ai_imaging: 5,
    multiomics: 3,
    cardio: 64,
    companion_dx: 57,
    autoimmune: 18,
    epigenetic: 11,
    digital_bm: 7,
    wes_wgs: 12,
    prs: 0,
  };
  return Object.entries(AREA_BIO).map(([aid, meta]) => ({
    area_id: aid,
    cdx_tier: meta.cdx_tier,
    fda_pma_hits: pmaDefaults[aid] ?? 0,
    cdx_note: meta.cdx_note,
    anchor_entities: meta.entities.slice(0, 5).join(", "),
    provenance: "Curated FDA CDx baseline",
  }));
}

export function classifyDocsRoles(docs: DocRecord[]): DocRoleRow[] {
  return docs.map((r) => {
    const text = r.text || "";
    let bestRole = "Exploratory / Discovery";
    let bestCount = 0;
    for (const [role, rx] of ROLE_PATTERNS) {
      const rxCopy = new RegExp(rx.source, rx.flags);
      const matches = text.match(rxCopy);
      const cnt = matches ? matches.length : 0;
      if (cnt > bestCount) {
        bestCount = cnt;
        bestRole = role;
      }
    }
    const ents = (AREA_BIO[r.area_id]?.entities ?? []).filter((e) => {
      const esc = e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${esc}\\b`, "i").test(text);
    });
    return {
      doc_id: r.doc_id,
      area_id: r.area_id,
      source: r.source,
      role: bestRole,
      entities: ents.slice(0, 4).join(", "),
    };
  });
}
