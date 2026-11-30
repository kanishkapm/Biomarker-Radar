"""Tool layer - one set of read-only functions over the Radar's data.

Used by BOTH the MCP server (so Claude / any MCP client can query the model) and the Streamlit app,
so the two always give the same answers. Everything returns plain JSON-serialisable Python objects.
"""
import duckdb

import bioinformatics as bio
import rag
from config import AREAS, AREA_BIO, DB_PATH


def _q(sql, params=None):
    con = duckdb.connect(str(DB_PATH), read_only=True)
    try:
        return con.execute(sql, params or []).df()
    finally:
        con.close()


def _q_opt(table):
    con = duckdb.connect(str(DB_PATH), read_only=True)
    try:
        return con.execute(f"SELECT * FROM {table}").df()
    except duckdb.CatalogException:
        return None
    finally:
        con.close()


def list_areas():
    """All biomarker areas with their id, name, label, momentum and maturity."""
    df = _q("SELECT area_id, name, label, round(momentum,1) AS momentum, round(maturity,1) AS maturity, \"rank\" "
            "FROM scores ORDER BY \"rank\"")
    return df.to_dict("records")


def rank_areas(label=None, top_n=20):
    """Areas ranked by momentum. Optionally filter by label: Emerging, Growing, Established, 'Niche / slow'."""
    df = _q("SELECT area_id, name, label, round(momentum,1) AS momentum, round(maturity,1) AS maturity, "
            "trials_last5, pubs_last5, round(top5_freq,2) AS top5_stability, \"rank\" FROM scores ORDER BY \"rank\"")
    if label:
        df = df[df.label.str.lower() == label.lower()]
    return df.head(top_n).to_dict("records")


def area_profile(area_id):
    """Full scored profile of one area: all features, scores, label and weight-stability."""
    df = _q("SELECT * FROM scores WHERE area_id = ?", [area_id])
    return df.round(3).to_dict("records")[0] if len(df) else {"error": f"unknown area_id {area_id}"}


def forecast(area_id):
    """5-year forecast of new trials per year with an 80% interval, plus the model's backtest error."""
    f = _q("SELECT year, round(forecast,1) AS forecast, round(lo80,1) AS lo80, round(hi80,1) AS hi80 "
           "FROM forecast WHERE area_id = ? ORDER BY year", [area_id])
    m = dict(_q("SELECT key, value FROM meta").values.tolist())
    return {"area_id": area_id, "forecast": f.to_dict("records"),
            "backtest_smape_model": m.get("bt_model"), "backtest_smape_naive": m.get("bt_naive"),
            "note": "Rough trend estimate from ~15 annual points; see backtest error."}


def white_space(disease=None, top_n=10):
    """Area x disease pairs where publications are far ahead of trials (candidate research gaps)."""
    df = _q("SELECT w.area_id, s.name AS area, w.disease, w.pubs, w.trials, w.gap, w.candidate "
            "FROM whitespace_scores w JOIN scores s USING(area_id) ORDER BY w.gap DESC")
    if disease:
        df = df[df.disease.str.lower().str.contains(disease.lower())]
    return df[df.candidate].head(top_n).round(2).to_dict("records")


def country_activity(area_id=None, top_n=10):
    """Trials per country (2021-2025). With area_id, for that area; otherwise summed over all areas."""
    if area_id:
        df = _q("SELECT country, trials FROM countries WHERE area_id = ? ORDER BY trials DESC", [area_id])
    else:
        df = _q("SELECT country, sum(trials)::INT AS trials FROM countries GROUP BY country ORDER BY trials DESC")
    return df.head(top_n).to_dict("records")


def therapeutic_areas(top_n=10):
    """Therapeutic areas ranked by likelihood of leading biomarker innovation (exposure, growth, breadth)."""
    import model
    sc = _q("SELECT * FROM scores").set_index("area_id")
    ta = model.therapeutic_scores(sc, _q("SELECT * FROM ta_grid"))
    ta["top_area"] = ta.top_area.map(sc["name"])
    return ta.head(top_n).round(2).reset_index().to_dict("records")


def pipeline_status(area_id):
    """Development pipeline of one area: trials by phase and status (started 2021-2025), plus health metrics."""
    p = _q("SELECT phase, status, trials FROM pipeline WHERE area_id = ?", [area_id])
    s = _q("SELECT late_live, live_share, progression, potential FROM scores WHERE area_id = ?", [area_id])
    return {"area_id": area_id, "by_phase_status": p.to_dict("records"),
            "summary": s.round(3).to_dict("records")[0] if len(s) else {}}


def search_evidence(query, area_id=None, k=5):
    """Retrieve the most relevant PubMed abstracts / trial records (BM25) for a free-text query."""
    return [{"ref": h["ref"], "area_id": h["area_id"], "year": h["year"], "title": h["title"],
             "excerpt": h["text"][:400], "score": h["score"]} for h in rag.retrieve(query, k=k, area_id=area_id)]


def ask(question, area_id=None, api_key=None, history=None):
    """Grounded answer (RAG): retrieved sources + the model's own numbers; cites [n]."""
    r = rag.answer(question, area_id=area_id, api_key=api_key, history=history)
    return {"answer": r["answer"], "mode": r["mode"],
            "sources": [{"n": i, "ref": h["ref"], "year": h["year"], "title": h["title"]}
                        for i, h in enumerate(r["sources"], 1)]}


def bio_targets(area_id=None, gene=None):
    """Target-biomarker-drug records (Open Targets v4 + curated baseline fallback)."""
    df = _q_opt("bio_targets")
    if df is None or not len(df):
        df = bio.baseline_bio_targets()
    if area_id:
        df = df[df.area_id == area_id]
    if gene:
        df = df[df.gene_symbol.str.upper() == gene.upper()]
    return df.to_dict("records")


def cdx_readiness(area_id=None):
    """FDA CDx / IVD readiness tier and openFDA PMA hit counts per area."""
    df = _q_opt("cdx_readiness")
    if df is None or not len(df):
        df = bio.baseline_cdx_readiness()
    if area_id:
        df = df[df.area_id == area_id]
    return df.to_dict("records")


def derisk_benchmarks(disease=None):
    """Biomarker-stratified vs. unstratified Phase 2/3 termination rates by disease."""
    df = _q_opt("derisk_disease")
    if df is None or not len(df):
        return []
    if disease:
        df = df[df.disease.str.lower().str.contains(disease.lower())]
    return df.to_dict("records")


def strategy_brief(area_id, disease, phase="PHASE2", modality="Targeted / Small Molecule"):
    """Generate a structured Translational Biomarker & Eligibility Strategy Brief for a trial plan."""
    prof = area_profile(area_id)
    if "error" in prof:
        return prof
    targets = bio_targets(area_id=area_id)
    cdx = cdx_readiness(area_id=area_id)
    cdx_info = cdx[0] if cdx else {}
    derisk = derisk_benchmarks(disease=disease)
    derisk_info = derisk[0] if derisk else None
    ws_rows = _q("SELECT pubs, trials, gap, candidate FROM whitespace_scores WHERE area_id = ? AND disease = ?",
                 [area_id, disease]).to_dict("records")
    ws_info = ws_rows[0] if ws_rows else None
    top_ctry = country_activity(area_id=area_id, top_n=4)
    ev = search_evidence(f"{AREAS[area_id]['name']} {disease}", area_id=area_id, k=4)
    meta = AREA_BIO.get(area_id, {})
    entities = meta.get("entities", [])
    gene_str = ", ".join(f"{t['gene_symbol']} (OT {t['ot_score']:.2f}, {t['max_drug_stage']})" for t in targets[:4])
    elig_clause = (
        f"Inclusion: Confirmed {disease}; central/CLIA biomarker assessment for "
        f"{', '.join(entities[:3]) or prof['name']} prior to {phase} enrollment; "
        f"stratification aligned to {modality} mechanism."
    )
    return {
        "area_id": area_id,
        "area_name": prof["name"],
        "disease": disease,
        "phase": phase,
        "modality": modality,
        "momentum": round(float(prof["momentum"]), 1),
        "maturity": round(float(prof["maturity"]), 1),
        "potential": round(float(prof["potential"]), 1),
        "label": prof["label"],
        "genes": gene_str or "None mapped",
        "targets": targets[:5],
        "entities": entities,
        "cdx_tier": cdx_info.get("cdx_tier", "Exploratory"),
        "cdx_note": cdx_info.get("cdx_note", ""),
        "derisk": derisk_info,
        "whitespace": ws_info,
        "top_countries": top_ctry,
        "eligibility_snippet": elig_clause,
        "evidence": ev,
    }
