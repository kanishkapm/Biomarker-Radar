"""Pure-Python core engine for Biomarker Radar (Streamlit edition).

Contains:
- Instant percentile rescoring (matches the TypeScript scoring engine)
- Therapeutic area and theme aggregation
- Biomedical ontology query expansion, live EMBL-EBI OLS4 lookup, and W3C JSON-LD export
- Zero-key BM25 grounded Q&A (+ optional Gemini API synthesis via GEMINI_API_KEY)
- Strategy Copilot brief generator
- Live ClinicalTrials.gov v2 YTD refresh and Hugging Face CellGemma baseline loader
"""

from __future__ import annotations

import json
import math
import os
import re
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from urllib.parse import urlencode
from urllib.request import Request, urlopen

try:
    import requests
except ImportError:  # pragma: no cover - stdlib fallback for minimal environments
    requests = None


def _http_get_json(url: str, params: Optional[Dict[str, Any]] = None, timeout: int = 8) -> Optional[Any]:
    if requests is not None:
        resp = requests.get(url, params=params, timeout=timeout)
        return resp.json() if resp.ok else None
    full_url = f"{url}?{urlencode(params)}" if params else url
    req = Request(full_url, headers={"User-Agent": "BiomarkerRadar/1.0"})
    with urlopen(req, timeout=timeout) as resp:
        if 200 <= resp.status < 300:
            return json.loads(resp.read().decode("utf-8"))
    return None


def _http_post_json(url: str, payload: Dict[str, Any], timeout: int = 15) -> Optional[Any]:
    if requests is not None:
        resp = requests.post(url, json=payload, timeout=timeout)
        return resp.json() if resp.ok else None
    body = json.dumps(payload).encode("utf-8")
    req = Request(
        url,
        data=body,
        headers={"Content-Type": "application/json", "User-Agent": "BiomarkerRadar/1.0"},
        method="POST",
    )
    with urlopen(req, timeout=timeout) as resp:
        if 200 <= resp.status < 300:
            return json.loads(resp.read().decode("utf-8"))
    return None

DATA_FILE = Path(__file__).resolve().parent / "streamlit_data.json"

PERTURBATION_TYPES = [
    "Small-Molecule Sensitizer",
    "CRISPR Gene Knockout",
    "Cytokine / Immune Modulation",
    "Combination Regimen",
]

DATASET_MAP = {
    "Small-Molecule Sensitizer": "tahoe",
    "CRISPR Gene Knockout": "norman",
    "Cytokine / Immune Modulation": "parse",
    "Combination Regimen": "tisch",
}

GENE_COUNTS = {
    "tahoe": 19720,
    "norman": 19720,
    "parse": 19720,
    "tisch": 19720,
}

CELLGEMMA_DECODER_BASE = (
    "https://huggingface.co/google/cellgemma-e4b/resolve/main/decoders"
)


def load_snapshot(path: Optional[Path] = None) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Load the exported Biomarker Radar dataset and configuration JSON."""
    target = path or DATA_FILE
    with open(target, "r", encoding="utf-8") as fh:
        payload = json.load(fh)
    return payload["data"], payload["config"]


# ---------------------------------------------------------------------------
# Scoring helpers (mirrors client/src/scoring.ts)
# ---------------------------------------------------------------------------

def _pct_rank(values: List[float]) -> List[float]:
    n = len(values)
    if n == 0:
        return []
    indexed = sorted(((v, i) for i, v in enumerate(values)), key=lambda x: x[0])
    ranks = [0.0] * n
    i = 0
    while i < n:
        j = i
        while j + 1 < n and indexed[j + 1][0] == indexed[i][0]:
            j += 1
        avg_rank = (i + 1 + j + 1) / 2.0
        for k in range(i, j + 1):
            ranks[indexed[k][1]] = avg_rank / n
        i = j + 1
    return ranks


def _rank_desc(values: List[float]) -> List[int]:
    indexed = sorted(((v, i) for i, v in enumerate(values)), key=lambda x: (-x[0], x[1]))
    out = [0] * len(values)
    for pos, (_, orig_idx) in enumerate(indexed):
        out[orig_idx] = pos + 1
    return out


def _assign_label(momentum: float, maturity: float) -> str:
    hi_m = momentum >= 50
    hi_x = maturity >= 50
    if hi_m and not hi_x:
        return "Emerging"
    if hi_m and hi_x:
        return "Growing"
    if not hi_m and hi_x:
        return "Established"
    return "Niche / slow"


def rescore_areas(
    base_rows: List[Dict[str, Any]],
    mw: Dict[str, float],
    xw: Dict[str, float],
    pw: Dict[str, float],
) -> List[Dict[str, Any]]:
    """Recompute Momentum, Maturity, Potential, Quadrant label, and Rank."""
    if not base_rows:
        return []

    metric_keys = [
        "trial_growth",
        "forecast_growth",
        "pub_growth",
        "persistence",
        "late_share",
        "volume",
        "industry_share",
        "evidence_signal",
        "late_live",
        "geo_breadth",
        "progression",
    ]
    pct_map = {k: _pct_rank([float(r.get(k, 0.0)) for r in base_rows]) for k in metric_keys}

    m_denom = sum(mw.values()) or 1.0
    x_denom = sum(xw.values()) or 1.0
    p_denom = sum(pw.values()) or 1.0

    momentums = [
        100.0 * sum(w * pct_map.get(k, [0.0] * len(base_rows))[idx] for k, w in mw.items()) / m_denom
        for idx in range(len(base_rows))
    ]
    maturities = [
        100.0 * sum(w * pct_map.get(k, [0.0] * len(base_rows))[idx] for k, w in xw.items()) / x_denom
        for idx in range(len(base_rows))
    ]
    mom_pct = _pct_rank(momentums)
    potentials = [
        100.0
        * sum(
            w * (mom_pct[idx] if k == "momentum" else pct_map.get(k, [0.0] * len(base_rows))[idx])
            for k, w in pw.items()
        )
        / p_denom
        for idx in range(len(base_rows))
    ]
    ranks = _rank_desc(momentums)

    out: List[Dict[str, Any]] = []
    for idx, row in enumerate(base_rows):
        copy = dict(row)
        copy["momentum"] = momentums[idx]
        copy["maturity"] = maturities[idx]
        copy["potential"] = potentials[idx]
        copy["label"] = _assign_label(momentums[idx], maturities[idx])
        copy["rank"] = ranks[idx]
        out.append(copy)
    return out


def compute_therapeutic_scores(
    scores: List[Dict[str, Any]],
    ta_grid: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Rank therapeutic areas by momentum-weighted exposure, 5y growth, and breadth."""
    score_map = {s["area_id"]: s for s in scores}
    keep = set(score_map.keys())
    grouped: Dict[str, Dict[str, List[Dict[str, Any]]]] = {}

    for row in ta_grid:
        if row["area_id"] not in keep:
            continue
        bucket = grouped.setdefault(row["ta"], {"now": [], "prev": []})
        if row["win"] == "now":
            bucket["now"].append(row)
        else:
            bucket["prev"].append(row)

    raw_rows: List[Dict[str, Any]] = []
    for ta, grp in grouped.items():
        t_now = sum(r["trials"] for r in grp["now"])
        t_prev = sum(r["trials"] for r in grp["prev"])
        p_now = sum(r["pubs"] for r in grp["now"])
        exposure = sum(
            r["trials"] * score_map[r["area_id"]]["momentum"] / 100.0 for r in grp["now"]
        )
        breadth = sum(1 for r in grp["now"] if r["trials"] >= 20)
        top_row = max(grp["now"], key=lambda r: r["trials"], default=None)
        raw_rows.append(
            {
                "ta": ta,
                "trials_now": t_now,
                "trials_prev": t_prev,
                "pubs_now": p_now,
                "growth": math.log((t_now + 1) / (t_prev + 1)),
                "exposure": exposure,
                "breadth": breadth,
                "top_area": top_row["area_id"] if top_row else "",
            }
        )
    if not raw_rows:
        return []

    exp_pct = _pct_rank([r["exposure"] for r in raw_rows])
    gr_pct = _pct_rank([r["growth"] for r in raw_rows])
    br_pct = _pct_rank([float(r["breadth"]) for r in raw_rows])

    for i, r in enumerate(raw_rows):
        r["score"] = 100.0 * (0.4 * exp_pct[i] + 0.4 * gr_pct[i] + 0.2 * br_pct[i])
    ranks = _rank_desc([r["score"] for r in raw_rows])
    for i, r in enumerate(raw_rows):
        r["rank"] = ranks[i]
    return sorted(raw_rows, key=lambda r: r["rank"])


def compute_theme_scores(
    scores: List[Dict[str, Any]],
    themes: Dict[str, List[str]],
) -> List[Dict[str, Any]]:
    score_map = {s["area_id"]: s for s in scores}
    rows: List[Dict[str, Any]] = []
    for theme, area_ids in themes.items():
        active = [score_map[aid] for aid in area_ids if aid in score_map]
        if not active:
            continue
        top = max(active, key=lambda a: a["momentum"])
        rows.append(
            {
                "theme": theme,
                "areas": len(active),
                "momentum": sum(a["momentum"] for a in active) / len(active),
                "potential": sum(a["potential"] for a in active) / len(active),
                "trials_last5": sum(a["trials_last5"] for a in active),
                "top_area": top["area_id"],
            }
        )
    return sorted(rows, key=lambda r: -r["momentum"])


# ---------------------------------------------------------------------------
# Biomedical Ontology Engine (local registry + live EMBL-EBI OLS4)
# ---------------------------------------------------------------------------

def expand_ontology_query(
    query: str,
    ontology: Dict[str, Any],
) -> Dict[str, Any]:
    """Resolve synonyms, CURIEs (MONDO/EFO/HGNC/Ensembl/UBERON/OBI), and specimen classes."""
    q_low = (query or "").lower()
    matched_areas: List[str] = []
    resolved_labels: List[str] = []
    expanded_terms: List[str] = []

    def _add_area(aid: str) -> None:
        if aid not in matched_areas:
            matched_areas.append(aid)

    def _add_label(label: str) -> None:
        if label not in resolved_labels:
            resolved_labels.append(label)

    # Diseases
    for d in ontology.get("diseases", []):
        tokens = [d["id"], d["label"], *d.get("synonyms", []), *d.get("crossRefs", [])]
        if any(t and t.lower() in q_low for t in tokens):
            _add_label(f"{d['label']} ({d['id']})")
            expanded_terms.extend([d["label"], *d.get("synonyms", [])[:3]])
            for aid in d.get("areaIds", []):
                _add_area(aid)

    # Genes
    for g in ontology.get("genes", []):
        tokens = [g["symbol"], g["hgnc_id"], g["ensembl_id"], g["uniprot_id"]]
        if any(t and re.search(rf"\b{re.escape(t.lower())}\b", q_low) for t in tokens):
            _add_label(f"{g['symbol']} ({g['hgnc_id']} / {g['ensembl_id']})")
            expanded_terms.extend([g["symbol"], g.get("go_process", "")])

    # Areas & specimen classes
    for a in ontology.get("areas", []):
        tokens = [
            a["area_id"],
            a["ncit_id"],
            a["efo_id"],
            a["specimen_id"],
            a["assay_id"],
            a["specimen_class"],
            a["name"],
            *a.get("synonyms", []),
        ]
        if any(t and t.lower() in q_low for t in tokens):
            _add_area(a["area_id"])
            if a["specimen_class"].lower() in q_low or a["specimen_id"].lower() in q_low:
                _add_label(f"{a['specimen_class']} ({a['specimen_id']})")
            else:
                _add_label(f"{a['name']} ({a['ncit_id']})")
            expanded_terms.extend(a.get("synonyms", [])[:3])

    return {
        "matched_areas": matched_areas,
        "resolved_labels": resolved_labels,
        "expanded_query": f"{query} {' '.join(expanded_terms)}".strip(),
    }


def lookup_ontology_ols4(query: str, ontology: Dict[str, Any]) -> Dict[str, Any]:
    """Query local canonical ontology registry and augment with live EMBL-EBI OLS4 search."""
    local = expand_ontology_query(query, ontology)
    remote_hits: List[Dict[str, str]] = []
    source = "Local Ontology Registry"

    try:
        payload = _http_get_json(
            "https://www.ebi.ac.uk/ols4/api/search",
            params={
                "q": query,
                "ontology": "mondo,efo,obi,uberon,ncit,go",
                "rows": 8,
            },
            timeout=5,
        )
        if payload:
            docs = payload.get("response", {}).get("docs", [])
            for doc in docs:
                remote_hits.append(
                    {
                        "curie": doc.get("obo_id") or doc.get("short_form") or "",
                        "ontology": (doc.get("ontology_prefix") or "").upper(),
                        "label": doc.get("label") or "",
                        "description": (doc.get("description") or [""])[0][:180]
                        if isinstance(doc.get("description"), list)
                        else str(doc.get("description") or "")[:180],
                        "iri": doc.get("iri") or "",
                    }
                )
            if remote_hits:
                source = "Local Ontology + Live EMBL-EBI OLS4"
    except Exception:
        pass

    return {"source": source, "local": local, "remote_hits": remote_hits}


def build_ontology_jsonld(data: Dict[str, Any], config: Dict[str, Any]) -> Dict[str, Any]:
    """Export Biomarker Radar ontology knowledge graph as W3C JSON-LD."""
    ont = config.get("ONTOLOGY", {})
    graph: List[Dict[str, Any]] = []

    for d in ont.get("diseases", []):
        graph.append(
            {
                "@id": d["id"],
                "@type": "Disease",
                "label": d["label"],
                "parentClass": d["parentClass"],
                "synonyms": d["synonyms"],
                "exactMatch": d["crossRefs"],
                "relatedBiomarkerAreas": d["areaIds"],
            }
        )
    for g in ont.get("genes", []):
        graph.append(
            {
                "@id": g["hgnc_id"],
                "@type": "GeneTarget",
                "symbol": g["symbol"],
                "ensemblId": g["ensembl_id"],
                "uniprotId": g["uniprot_id"],
                "biologicalProcess": {"@id": g["go_id"], "label": g["go_process"]},
            }
        )
    cdx_map = {c["area_id"]: c["cdx_tier"] for c in data.get("cdx_readiness", [])}
    for a in ont.get("areas", []):
        graph.append(
            {
                "@id": a["ncit_id"],
                "@type": "BiomarkerArea",
                "areaId": a["area_id"],
                "label": a["name"],
                "efoId": a["efo_id"],
                "parentDomain": a["parent_domain"],
                "contextOfUse": a["best_category"],
                "specimen": {"@id": a["specimen_id"], "class": a["specimen_class"], "label": a["specimen"]},
                "assay": {"@id": a["assay_id"], "label": a["assay"]},
                "cdxTier": cdx_map.get(a["area_id"], "Exploratory"),
            }
        )

    return {
        "@context": {
            "MONDO": "http://purl.obolibrary.org/obo/MONDO_",
            "EFO": "http://www.ebi.ac.uk/efo/EFO_",
            "NCIT": "http://purl.obolibrary.org/obo/NCIT_",
            "HGNC": "https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/HGNC:",
            "UBERON": "http://purl.obolibrary.org/obo/UBERON_",
            "OBI": "http://purl.obolibrary.org/obo/OBI_",
            "GO": "http://purl.obolibrary.org/obo/GO_",
            "BEST": "https://www.ncbi.nlm.nih.gov/books/NBK338448/#",
        },
        "@graph": graph,
    }


# ---------------------------------------------------------------------------
# Grounded BM25 Q&A + Optional Gemini Synthesis
# ---------------------------------------------------------------------------

def _tokenize(text: str) -> List[str]:
    return [t for t in re.findall(r"[a-z0-9\-]+", (text or "").lower()) if len(t) > 1]


def bm25_search(
    query: str,
    docs: List[Dict[str, Any]],
    top_k: int = 5,
    area_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    pool = [d for d in docs if not area_id or d["area_id"] == area_id] or docs
    if not pool:
        return []

    q_tokens = _tokenize(query)
    if not q_tokens:
        return pool[:top_k]

    tokenized_docs = [_tokenize(f"{d['title']} {d.get('text', '')} {d['area_id']}") for d in pool]
    avg_len = sum(len(t) for t in tokenized_docs) / max(len(tokenized_docs), 1)
    n_docs = len(pool)

    df: Counter[str] = Counter()
    for t_doc in tokenized_docs:
        for tok in set(t_doc):
            df[tok] += 1

    scored: List[Tuple[float, Dict[str, Any]]] = []
    k1, b = 1.5, 0.75
    for idx, t_doc in enumerate(tokenized_docs):
        counts = Counter(t_doc)
        doc_len = len(t_doc)
        score = 0.0
        for q in q_tokens:
            if q not in counts:
                continue
            tf = counts[q]
            idf = math.log(1.0 + (n_docs - df[q] + 0.5) / (df[q] + 0.5))
            score += idf * (tf * (k1 + 1.0)) / (tf + k1 * (1.0 - b + b * doc_len / max(avg_len, 1.0)))
        if score > 0:
            scored.append((score, pool[idx]))

    scored.sort(key=lambda x: -x[0])
    if not scored:
        return sorted(pool, key=lambda d: -d.get("year", 0))[:top_k]
    return [d for _, d in scored[:top_k]]


def answer_question(
    question: str,
    data: Dict[str, Any],
    config: Dict[str, Any],
    scores: List[Dict[str, Any]],
    focus_area_id: Optional[str] = None,
    gemini_api_key: Optional[str] = None,
) -> Dict[str, Any]:
    """Answer a question grounded in Biomarker Radar scores, ontology, and indexed evidence."""
    ont = config.get("ONTOLOGY", {})
    exp = expand_ontology_query(question, ont)
    q_low = question.lower()

    active_area = focus_area_id or (exp["matched_areas"][0] if exp["matched_areas"] else None)
    docs = bm25_search(exp["expanded_query"], data.get("docs", []), top_k=5, area_id=active_area)
    cdx_map = {c["area_id"]: c["cdx_tier"] for c in data.get("cdx_readiness", [])}
    score_map = {s["area_id"]: s for s in scores}

    # Build grounded structured context
    lines: List[str] = []
    if "new" in q_low or "update" in q_low or "latest" in q_low:
        updates = data.get("updates", [])
        if updates:
            lines.append("**Latest evidence updates:**")
            for u in updates[:5]:
                lines.append(f"- {u['ts']} · `{u['area_id']}` · **{u['ref']}** ({u['year']}): {u['title']}")

    if "emerging" in q_low:
        em = sorted([s for s in scores if s["label"] == "Emerging"], key=lambda s: -s["momentum"])
        lines.append("**Emerging biomarker areas (high momentum, lower maturity):**")
        for s in em[:5]:
            lines.append(
                f"- **{s['name']}** — Momentum {s['momentum']:.0f}/100, Maturity {s['maturity']:.0f}/100, "
                f"2030 forecast ~{s['forecast_2030']:.0f} trials/yr, CDx: {cdx_map.get(s['area_id'], 'Exploratory')}"
            )
    elif "gap" in q_low or "white space" in q_low:
        cands = sorted(
            [w for w in data.get("whitespace_scores", []) if w.get("candidate")],
            key=lambda w: -w["gap"],
        )[:5]
        names = {s["area_id"]: s["name"] for s in scores}
        lines.append("**Largest literature-over-trials white-space gaps:**")
        for w in cands:
            lines.append(
                f"- **{names.get(w['area_id'], w['area_id'])}** in {w['disease']}: "
                f"{w['pubs']} papers vs {w['trials']} trials (gap score {w['gap']:.2f})"
            )
    elif active_area and active_area in score_map:
        s = score_map[active_area]
        genes = [b["gene_symbol"] for b in data.get("bio_targets", []) if b["area_id"] == active_area][:5]
        lines.append(f"**Model numbers for {s['name']}:**")
        lines.append(
            f"- Label: **{s['label']}** · Momentum **{s['momentum']:.0f}/100** · Maturity **{s['maturity']:.0f}/100** · "
            f"Rank **#{s['rank']} of {len(scores)}** · Trials (5y): **{s['trials_last5']:,}** · "
            f"2030 forecast: **~{s['forecast_2030']:.0f}/yr** · CDx: **{cdx_map.get(active_area, 'Exploratory')}**"
        )
        if genes:
            lines.append(f"- Anchor Open Targets genes: `{', '.join(genes)}`")
    else:
        top = sorted(scores, key=lambda s: -s["momentum"])[:5]
        lines.append("**Top biomarker areas by momentum:**")
        for s in top:
            lines.append(
                f"- **{s['name']}** ({s['label']}) — Momentum {s['momentum']:.0f}/100, "
                f"Maturity {s['maturity']:.0f}/100, CDx: {cdx_map.get(s['area_id'], 'Exploratory')}"
            )

    sources = [
        {"n": i + 1, "ref": d["ref"], "year": d["year"], "title": d["title"], "source": d["source"], "area_id": d["area_id"]}
        for i, d in enumerate(docs)
    ]

    if sources:
        lines.append("\n**Most relevant indexed evidence:**")
        for src in sources:
            lines.append(f"- {src['title']} [{src['n']}]")

    grounded_answer = "\n".join(lines)
    mode = "grounded BM25 analyst"

    # Optional Gemini enhancement if the user provides GEMINI_API_KEY in Secrets/env
    api_key = (gemini_api_key or os.environ.get("GEMINI_API_KEY") or "").strip()
    if api_key:
        try:
            prompt = (
                "You are Biomarker Radar, a concise scientific intelligence analyst. "
                "Answer the user question strictly using the context below and cite evidence inline as [1], [2], etc.\n\n"
                f"Question: {question}\n\n"
                f"Ontology tags: {', '.join(exp['resolved_labels']) or 'none'}\n\n"
                f"Context:\n{grounded_answer}\n"
            )
            payload = _http_post_json(
                f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}",
                {"contents": [{"parts": [{"text": prompt}]}]},
                timeout=15,
            )
            if payload:
                candidates = payload.get("candidates", [])
                if candidates:
                    txt = candidates[0]["content"]["parts"][0]["text"]
                    if txt:
                        grounded_answer = txt
                        mode = "Gemini + BM25 grounded"
        except Exception:
            pass

    return {
        "answer": grounded_answer,
        "sources": sources,
        "ontology_terms": exp["resolved_labels"],
        "mode": mode,
    }


# ---------------------------------------------------------------------------
# Strategy Copilot Brief Builder
# ---------------------------------------------------------------------------

def build_strategy_brief(
    area_id: str,
    disease: str,
    phase: str,
    modality: str,
    data: Dict[str, Any],
    scores: List[Dict[str, Any]],
) -> Dict[str, Any]:
    score_row = next((s for s in scores if s["area_id"] == area_id), scores[0])
    cdx = next((c for c in data.get("cdx_readiness", []) if c["area_id"] == area_id), None)
    val = next((v for v in data.get("validity_scores", []) if v["area_id"] == area_id), None)
    dr = next((d for d in data.get("derisk_disease", []) if d["disease"] == disease), None)
    ws = next(
        (w for w in data.get("whitespace_scores", []) if w["area_id"] == area_id and w["disease"] == disease),
        None,
    )
    targets = sorted(
        [b for b in data.get("bio_targets", []) if b["area_id"] == area_id],
        key=lambda x: -x["ot_score"],
    )[:5]
    evidence = sorted(
        [d for d in data.get("docs", []) if d["area_id"] == area_id],
        key=lambda x: -x["year"],
    )[:6]

    top_gene_str = ", ".join(t["gene_symbol"] for t in targets[:3]) or "primary anchor markers"
    eligibility = (
        f"Patients with histologically confirmed {disease} eligible for {phase} ({modality}) therapy, "
        f"stratified using {val['specimen'] if val else 'validated biofluid/tissue'} testing for {top_gene_str} "
        f"via {val['assay'] if val else 'CLIA-validated NGS/immunoassay'} under Context-of-Use: "
        f"{val['primary_cou'] if val else 'Predictive / Stratification'}."
    )

    return {
        "area_id": area_id,
        "area_name": score_row["name"],
        "disease": disease,
        "phase": phase,
        "modality": modality,
        "label": score_row["label"],
        "momentum": round(score_row["momentum"], 1),
        "maturity": round(score_row["maturity"], 1),
        "forecast_2030": round(score_row["forecast_2030"]),
        "cdx_tier": cdx["cdx_tier"] if cdx else "Exploratory",
        "cdx_note": cdx["cdx_note"] if cdx else "",
        "validity_score": val["validity_score"] if val else None,
        "qualification_stage": val["qualification_stage"] if val else "Exploratory",
        "primary_cou": val["primary_cou"] if val else "Predictive / Stratification",
        "derisk_lift_pp": dr["derisk_lift_pp"] if dr else None,
        "ws_pubs": ws["pubs"] if ws else None,
        "ws_trials": ws["trials"] if ws else None,
        "targets": targets,
        "eligibility_clause": eligibility,
        "evidence": evidence,
    }


def brief_to_markdown(brief: Dict[str, Any]) -> str:
    lines = [
        f"# Translational Biomarker Strategy Brief: {brief['area_name']}",
        f"**Disease:** {brief['disease']} | **Phase:** {brief['phase']} | **Modality:** {brief['modality']}",
        "",
        "## Executive Metrics",
        f"- **Quadrant:** {brief['label']} (Momentum {brief['momentum']}/100, Maturity {brief['maturity']}/100)",
        f"- **2030 Forecast:** ~{brief['forecast_2030']} trials/year",
        f"- **FDA CDx Readiness:** {brief['cdx_tier']} — {brief['cdx_note']}",
        f"- **Validity Index:** {brief['validity_score']}/100 ({brief['qualification_stage']})",
        f"- **Context-of-Use:** {brief['primary_cou']}",
    ]
    if brief["derisk_lift_pp"] is not None:
        lines.append(f"- **Phase 2/3 Attrition Diff ({brief['disease']}):** {brief['derisk_lift_pp']:+.1f} pp")
    if brief["ws_pubs"] is not None:
        lines.append(f"- **White Space ({brief['disease']}):** {brief['ws_pubs']} papers vs {brief['ws_trials']} trials")
    lines.extend(["", "## Draft Trial Eligibility Clause", brief["eligibility_clause"], "", "## Evidence"])
    for ev in brief["evidence"]:
        lines.append(f"- **{ev['ref']}** ({ev['year']}) — {ev['title']}")
    lines.append("\n_Research-support output generated from public data; not clinical advice._")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Live ClinicalTrials.gov v2 Refresh & CellGemma Hugging Face Baseline
# ---------------------------------------------------------------------------

def fetch_live_ctgov_ytd(config: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Fetch live 2026+ ClinicalTrials.gov v2 trial counts per biomarker area."""
    areas = config.get("AREAS", {})
    rows: List[Dict[str, Any]] = []
    from datetime import date

    today = date.today().isoformat()
    for aid, meta in areas.items():
        ct_query = meta.get("ct", "")
        try:
            payload = _http_get_json(
                "https://clinicaltrials.gov/api/v2/studies",
                params={
                    "query.term": ct_query,
                    "filter.advanced": "AREA[StartDate]RANGE[2026-01-01,MAX]",
                    "countTotal": "true",
                    "pageSize": 1,
                },
                timeout=8,
            )
            if payload is not None:
                total = int(payload.get("totalCount", 0))
                rows.append({"area_id": aid, "metric": "trials", "year": 2026, "value": total, "as_of": today})
        except Exception:
            continue
    return rows


def run_cellgemma_baseline(
    area_id: str,
    disease: str,
    perturbation_type: str,
    cell_sentence_text: str,
    compound: str,
    data: Dict[str, Any],
) -> Dict[str, Any]:
    """Fetch live CellGemma (google/cellgemma-e4b) Hugging Face mean-shift baseline deltas."""
    dataset = DATASET_MAP.get(perturbation_type, "tahoe")
    anchor_targets = sorted(
        [b for b in data.get("bio_targets", []) if b["area_id"] == area_id],
        key=lambda x: -x["ot_score"],
    )[:5]
    cdx = next((c for c in data.get("cdx_readiness", []) if c["area_id"] == area_id), None)
    dr = next((d for d in data.get("derisk_disease", []) if d["disease"] == disease), None)

    tokens = [t.strip().upper() for t in re.split(r"[\s,;]+", cell_sentence_text or "") if t.strip()]
    if not tokens:
        tokens = [t["gene_symbol"] for t in anchor_targets] or ["KRAS", "EGFR", "TP53"]
    if len(tokens) < 4:
        for t in anchor_targets:
            if t["gene_symbol"] not in tokens:
                tokens.append(t["gene_symbol"])

    chosen_compound = (compound or "").strip()
    if not chosen_compound:
        for t in anchor_targets:
            if t["approved_drugs"] != "None":
                chosen_compound = t["approved_drugs"].split(",")[0].strip()
                break
    if not chosen_compound:
        chosen_compound = "candidate modulator"

    mean_deltas: Dict[str, float] = {}
    live_loaded = False
    try:
        raw = _http_get_json(
            f"{CELLGEMMA_DECODER_BASE}/{dataset}/mean_delta_global.json",
            timeout=10,
        )
        if isinstance(raw, dict):
            mean_deltas = {str(k).upper(): float(v) for k, v in raw.items() if isinstance(v, (int, float))}
            live_loaded = True
    except Exception:
        pass

    shift_rows: List[Dict[str, Any]] = []
    for gene in tokens:
        if gene in mean_deltas:
            val = mean_deltas[gene]
            direction = "up" if val > 0.002 else ("down" if val < -0.002 else "neutral")
            shift_rows.append({"gene": gene, "mean_delta": val, "direction": direction})

    sentence_str = " ".join(tokens)
    prompt = (
        f"Predict the residual gene expression shift in {disease} cells after "
        f"{perturbation_type} perturbation ({chosen_compound}).\n"
        f"Cell Sentence: {sentence_str}\n"
        f"Decoder dataset: {dataset} (google/cellgemma-e4b)"
    )

    py_snippet = f'''# Run google/cellgemma-e4b locally on a single GPU (e.g. Colab A100 / L4)
# pip install torch transformers huggingface_hub
from huggingface_hub import hf_hub_download
import json

delta_path = hf_hub_download(
    repo_id="google/cellgemma-e4b",
    filename="decoders/{dataset}/mean_delta_global.json",
)
deltas = json.load(open(delta_path))
cell_sentence = {tokens!r}
for gene in cell_sentence:
    print(gene, deltas.get(gene, "N/A"))
'''

    return {
        "decoder_dataset": dataset,
        "decoder_gene_count": len(mean_deltas) if live_loaded else GENE_COUNTS.get(dataset, 19720),
        "live_loaded": live_loaded,
        "cell_sentence": tokens,
        "cdx_tier": cdx["cdx_tier"] if cdx else "Exploratory",
        "derisk_lift_pp": dr["derisk_lift_pp"] if dr else None,
        "mean_shift_genes": shift_rows,
        "compound": chosen_compound,
        "prompt": prompt,
        "python_snippet": py_snippet,
        "anchor_targets": anchor_targets,
    }
