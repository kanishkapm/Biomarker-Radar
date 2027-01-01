"""Biomarker Radar — Standalone Python Streamlit Dashboard.

Run locally:
    pip install -r requirements.txt
    streamlit run streamlit_app.py

Deploy free on Streamlit Community Cloud (share.streamlit.io) by pointing
to this file (streamlit_app.py) in your GitHub repository.
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List

import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from radar_engine import (
    PERTURBATION_TYPES,
    answer_question,
    brief_to_markdown,
    build_ontology_jsonld,
    build_strategy_brief,
    compute_theme_scores,
    compute_therapeutic_scores,
    fetch_live_ctgov_ytd,
    load_snapshot,
    lookup_ontology_ols4,
    rescore_areas,
    run_cellgemma_baseline,
)

st.set_page_config(
    page_title="Biomarker Radar",
    page_icon="🎯",
    layout="wide",
    initial_sidebar_state="expanded",
)

# Subtle dark-bioluminescent polish matching the web app
st.markdown(
    """
    <style>
      .radar-hero {
        border: 1px solid rgba(120, 200, 220, 0.2);
        border-radius: 18px;
        padding: 1.8rem 2rem;
        margin-bottom: 1.2rem;
        background: radial-gradient(circle at 50% 0%, rgba(31,181,201,0.18), rgba(7,14,25,0.92) 70%);
      }
      .radar-eyebrow {
        color: #7FD6E3;
        font-size: 0.78rem;
        font-weight: 700;
        letter-spacing: 0.2em;
        text-transform: uppercase;
      }
      .radar-sub {
        color: #C9D6E2;
        font-size: 1rem;
        margin-top: 0.4rem;
      }
      .cou-pill {
        display: inline-block;
        padding: 0.15rem 0.55rem;
        margin: 0.15rem 0.25rem 0.15rem 0;
        border-radius: 999px;
        border: 1px solid rgba(31,181,201,0.45);
        background: rgba(31,181,201,0.14);
        color: #9EEAF4;
        font-size: 0.78rem;
        font-weight: 600;
      }
    </style>
    """,
    unsafe_allow_html=True,
)


@st.cache_data(show_spinner=False)
def get_base_snapshot():
    return load_snapshot()


if "live_ytd" not in st.session_state:
    st.session_state.live_ytd = None
if "chat_history" not in st.session_state:
    st.session_state.chat_history = []
if "ols_result" not in st.session_state:
    st.session_state.ols_result = None
if "cg_result" not in st.session_state:
    st.session_state.cg_result = None

data_raw, config = get_base_snapshot()
data = dict(data_raw)
if st.session_state.live_ytd:
    data["ytd"] = st.session_state.live_ytd

SECONDARY = set(config["SECONDARY"])
COL = config["COL"]
SHORT = config["SHORT"]
THEMES = config["THEMES"]
DISEASES = config["DISEASES"]
ONTOLOGY = config.get("ONTOLOGY", {})
WS_FROM, WS_TO = config["WS_FROM"], config["WS_TO"]
PREV_FROM, PREV_TO = config["PREV_FROM"], config["PREV_TO"]
LAST_YEAR = config["LAST_YEAR"]

NAV_PAGES = [
    "Home",
    "Insights",
    "Rankings",
    "Compare",
    "Therapy areas",
    "Global",
    "Gaps",
    "Pipeline",
    "Targets & Bio",
    "Explorer",
    "Chat",
]

# ---------------------------------------------------------------------------
# Sidebar: Navigation, Scope, Live Scoring Weights, Live Refresh
# ---------------------------------------------------------------------------
with st.sidebar:
    st.title("🎯 Biomarker Radar")
    st.caption("Open-data biomarker intelligence (Python / Streamlit edition)")

    page = st.radio("Navigate", NAV_PAGES, index=0)
    st.divider()

    include_all = st.checkbox("Include 2 overlapping areas (17 instead of 15)", value=False)

    with st.expander("Scoring weights (live)", expanded=False):
        mw = {
            k: st.slider(k.replace("_", " ").title(), 0, 100, int(round(v * 100)), key=f"mw_{k}") / 100.0
            for k, v in config["MOMENTUM_W"].items()
        }
        xw = {
            k: st.slider(k.replace("_", " ").title(), 0, 100, int(round(v * 100)), key=f"xw_{k}") / 100.0
            for k, v in config["MATURITY_W"].items()
        }
        pw = {
            k: st.slider(f"Potential: {k.replace('_', ' ')}", 0, 100, int(round(v * 100)), key=f"pw_{k}") / 100.0
            for k, v in config["POTENTIAL_W"].items()
        }

    st.divider()
    last_updated = data["meta"].get("last_refresh") or data["meta"].get("collected_at") or "?"
    st.caption(f"Baseline updated **{last_updated}**")
    if st.button("Refresh live 2026 CT.gov counts", use_container_width=True):
        with st.spinner("Querying ClinicalTrials.gov v2 API…"):
            rows = fetch_live_ctgov_ytd(config)
            if rows:
                st.session_state.live_ytd = rows
                st.success(f"Synced {len(rows)} live areas from ClinicalTrials.gov.")
            else:
                st.warning("Could not reach ClinicalTrials.gov right now; keeping baseline counts.")

# Filter scope & rescore instantly
base_scores = data["scores"] if include_all else [s for s in data["scores"] if s["area_id"] not in SECONDARY]
scores = rescore_areas(base_scores, mw, xw, pw)
names = {s["area_id"]: s["name"] for s in scores}
keep = set(names.keys())
cdx_map = {c["area_id"]: c["cdx_tier"] for c in data["cdx_readiness"] if c["area_id"] in keep}
tas = compute_therapeutic_scores(scores, data["ta_grid"])
themes = compute_theme_scores(scores, THEMES)


def _plotly_dark(fig: go.Figure, height: int = 440) -> go.Figure:
    fig.update_layout(
        template="plotly_dark",
        height=height,
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(255,255,255,0.02)",
        margin=dict(l=40, r=20, t=45, b=40),
    )
    return fig


def _build_knowledge_graph_fig(area_filter: str, specimen_filter: str) -> go.Figure:
    area_ont_map = {a["area_id"]: a for a in ONTOLOGY.get("areas", [])}
    bt_rows = [b for b in data["bio_targets"] if b["area_id"] in keep]
    if area_filter != "All areas":
        bt_rows = [b for b in bt_rows if names.get(b["area_id"]) == area_filter]
    if specimen_filter != "All":
        bt_rows = [
            b
            for b in bt_rows
            if area_ont_map.get(b["area_id"], {}).get("specimen_class") == specimen_filter
        ]
    bt_rows = bt_rows[:35]

    areas = sorted({b["area_id"] for b in bt_rows})
    genes = sorted({b["gene_symbol"] for b in bt_rows})
    pathways = sorted({b["top_pathway"] for b in bt_rows if b.get("top_pathway")})[:18]
    drugs = sorted(
        {
            (b["approved_drugs"].split(",")[0].strip() if b["approved_drugs"] != "None" else b["clinical_drugs"].split(",")[0].strip())
            for b in bt_rows
            if b["approved_drugs"] != "None" or b["clinical_drugs"] != "None"
        }
    )[:18]
    diseases = sorted({b["top_disease"] for b in bt_rows if b.get("top_disease")})[:14]

    def _y_pos(items: List[str]) -> Dict[str, float]:
        if not items:
            return {}
        return {item: float(i) / max(len(items) - 1, 1) for i, item in enumerate(items)}

    pos: Dict[str, tuple[float, float]] = {}
    for k, y in _y_pos(areas).items():
        pos[f"A:{k}"] = (0.0, y)
    for k, y in _y_pos(genes).items():
        pos[f"G:{k}"] = (1.0, y)
    for k, y in _y_pos(pathways).items():
        pos[f"P:{k}"] = (2.0, y)
    for k, y in _y_pos(drugs).items():
        pos[f"R:{k}"] = (3.0, y)
    for k, y in _y_pos(diseases).items():
        pos[f"D:{k}"] = (4.0, y)

    edge_x: List[Any] = []
    edge_y: List[Any] = []
    for b in bt_rows:
        a_key = f"A:{b['area_id']}"
        g_key = f"G:{b['gene_symbol']}"
        p_key = f"P:{b.get('top_pathway', '')}"
        d_raw = b["approved_drugs"].split(",")[0].strip() if b["approved_drugs"] != "None" else b["clinical_drugs"].split(",")[0].strip()
        r_key = f"R:{d_raw}"
        dis_key = f"D:{b.get('top_disease', '')}"
        for u, v in [(a_key, g_key), (g_key, p_key), (p_key, r_key), (r_key, dis_key)]:
            if u in pos and v in pos:
                edge_x.extend([pos[u][0], pos[v][0], None])
                edge_y.extend([pos[u][1], pos[v][1], None])

    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=edge_x,
            y=edge_y,
            mode="lines",
            line=dict(color="rgba(127, 214, 227, 0.25)", width=1),
            hoverinfo="none",
            showlegend=False,
        )
    )

    layers = [
        ("Biomarker Area", areas, "A:", "#1FB5C9", lambda k: SHORT.get(k, k)),
        ("Target Gene", genes, "G:", "#F59E0B", lambda k: k),
        ("Reactome Pathway", pathways, "P:", "#A78BFA", lambda k: k[:26]),
        ("Drug / Agent", drugs, "R:", "#22C55E", lambda k: k[:24]),
        ("Disease", diseases, "D:", "#F97316", lambda k: k[:24]),
    ]
    for label, items, prefix, color, fmt in layers:
        xs = [pos[f"{prefix}{k}"][0] for k in items if f"{prefix}{k}" in pos]
        ys = [pos[f"{prefix}{k}"][1] for k in items if f"{prefix}{k}" in pos]
        texts = [fmt(k) for k in items if f"{prefix}{k}" in pos]
        fig.add_trace(
            go.Scatter(
                x=xs,
                y=ys,
                mode="markers+text",
                name=label,
                text=texts,
                textposition="top center",
                textfont=dict(size=10, color="#DCE8F2"),
                marker=dict(size=11, color=color, line=dict(color="#070E19", width=1)),
                hovertemplate="%{text}<extra>" + label + "</extra>",
            )
        )

    fig.update_xaxes(
        tickvals=[0, 1, 2, 3, 4],
        ticktext=["Area", "Gene", "Pathway", "Drug", "Disease"],
        showgrid=False,
        zeroline=False,
    )
    fig.update_yaxes(visible=False, showgrid=False, zeroline=False)
    return _plotly_dark(fig, height=520)


# ---------------------------------------------------------------------------
# Pages
# ---------------------------------------------------------------------------

if page == "Home":
    st.markdown(
        f"""
        <div class="radar-hero">
          <div class="radar-eyebrow">OPEN DATA · CLINICALTRIALS.GOV + PUBMED · PYTHON EDITION</div>
          <h1 style="margin:0.35rem 0 0.2rem;">Where is biomarker innovation moving?</h1>
          <div class="radar-sub">
            {len(scores)} emerging clinical biomarker areas scored on momentum, maturity, and innovation potential —
            with 5-layer ontology graphs, 2030 forecasts, Strategy Copilot briefs, and CellGemma baselines.
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    trials_total = sum(c["value"] for c in data["counts"] if c["area_id"] in keep and c["metric"] == "trials_total")
    papers_total = sum(c["value"] for c in data["counts"] if c["area_id"] in keep and c["metric"] == "pubs")
    docs_count = sum(1 for d in data["docs"] if d["area_id"] in keep)

    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Biomarker areas", len(scores))
    c2.metric("Trials analysed", f"{trials_total:,}")
    c3.metric("Papers counted", f"{papers_total:,}")
    c4.metric("Evidence records", docs_count)

    emerging = sorted([s for s in scores if s["label"] == "Emerging"], key=lambda s: -s["momentum"])
    top_pot = sorted(scores, key=lambda s: -s["potential"])[:3]
    top_cand = max([w for w in data["whitespace_scores"] if w["area_id"] in keep and w["candidate"]], key=lambda w: w["gap"], default=None)

    st.subheader("Headline findings")
    if emerging:
        st.markdown(f"- **Emerging now:** {', '.join(e['name'] for e in emerging[:4])}.")
    st.markdown(f"- **Highest innovation potential:** {', '.join(p['name'] for p in top_pot)}.")
    if tas:
        fastest = max(tas, key=lambda t: t["growth"])
        st.markdown(
            f"- **Leading therapeutic areas:** {', '.join(t['ta'] for t in tas[:3])} (fastest growing: **{fastest['ta']}**)."
        )
    if top_cand:
        st.markdown(
            f"- **Largest research-vs-trials gap:** {names.get(top_cand['area_id'], top_cand['area_id'])} in "
            f"{top_cand['disease']} ({top_cand['pubs']} papers vs {top_cand['trials']} trials)."
        )

    st.subheader("Momentum versus maturity")
    df_s = pd.DataFrame(scores)
    fig_q = px.scatter(
        df_s,
        x="maturity",
        y="momentum",
        size="trials_last5",
        color="label",
        text=df_s["area_id"].map(lambda x: SHORT.get(x, x)),
        color_discrete_map=COL,
        hover_data=["name", "trials_last5", "pubs_last5", "forecast_2030"],
    )
    fig_q.add_hline(y=50, line_dash="dash", line_color="rgba(255,255,255,0.25)")
    fig_q.add_vline(x=50, line_dash="dash", line_color="rgba(255,255,255,0.25)")
    fig_q.update_traces(textposition="top center")
    st.plotly_chart(_plotly_dark(fig_q, height=480), use_container_width=True)

    st.subheader("Themes overview")
    df_th = pd.DataFrame(themes)
    df_th["top_area"] = df_th["top_area"].map(lambda x: names.get(x, x))
    st.dataframe(df_th, use_container_width=True, hide_index=True)

elif page == "Insights":
    st.header("Key insights")
    top_mom = sorted(scores, key=lambda s: -s["momentum"])[:3]
    top_2030 = sorted(scores, key=lambda s: -s["forecast_2030"])[:3]
    top_ind = sorted(scores, key=lambda s: -s["industry_share"])[:3]

    mom_summary = ", ".join(f"{s['name']} ({s['momentum']:.0f})" for s in top_mom)
    fc_summary = ", ".join(f"{s['name']} (~{s['forecast_2030']:.0f}/yr)" for s in top_2030)
    ind_summary = ", ".join(f"{s['name']} ({s['industry_share']*100:.0f}%)" for s in top_ind)

    summary_md = "\n".join(
        [
            "# Biomarker Radar — Executive Insights",
            "",
            f"- **Top momentum leaders:** {mom_summary}",
            f"- **Projected 2030 trial volume leaders:** {fc_summary}",
            f"- **Highest industry sponsorship share:** {ind_summary}",
            f"- **Leading therapeutic area:** {tas[0]['ta']} (score {tas[0]['score']:.0f}/100)" if tas else "",
            f"- **Backtest win rate vs naive baseline:** {data['meta'].get('bt_win_rate', '?')}",
        ]
    )
    st.markdown(summary_md)
    st.download_button(
        "Download insights (Markdown)",
        data=summary_md,
        file_name="biomarker_radar_insights.md",
        mime="text/markdown",
    )

elif page == "Rankings":
    st.header("Biomarker area rankings")
    st.caption("Move the scoring weight sliders in the sidebar to recompute all ranks instantaneously.")
    df_r = pd.DataFrame(sorted(scores, key=lambda s: s["rank"]))
    df_r["cdx_tier"] = df_r["area_id"].map(lambda x: cdx_map.get(x, "Exploratory"))
    cols = [
        "rank",
        "name",
        "label",
        "momentum",
        "maturity",
        "potential",
        "trials_last5",
        "pubs_last5",
        "evidence_signal",
        "cdx_tier",
        "forecast_2030",
        "top5_freq",
    ]
    show_df = df_r[cols].copy()
    show_df["momentum"] = show_df["momentum"].round(1)
    show_df["maturity"] = show_df["maturity"].round(1)
    show_df["potential"] = show_df["potential"].round(1)
    show_df["evidence_signal"] = (show_df["evidence_signal"] * 100).round(0)
    show_df["forecast_2030"] = show_df["forecast_2030"].round(0)
    show_df["top5_freq"] = (show_df["top5_freq"] * 100).round(0)
    st.dataframe(show_df, use_container_width=True, hide_index=True)
    st.download_button(
        "Download rankings (CSV)",
        data=show_df.to_csv(index=False),
        file_name="biomarker_radar_rankings.csv",
        mime="text/csv",
    )

elif page == "Compare":
    st.header("Compare biomarker areas")
    default_ids = list(names.keys())[:3]
    selected_names = st.multiselect(
        "Pick 2–4 areas to compare",
        options=list(names.values()),
        default=[names[i] for i in default_ids],
        max_selections=4,
    )
    sel_ids = [aid for aid, nm in names.items() if nm in selected_names]
    if sel_ids:
        score_map = {s["area_id"]: s for s in scores}
        axes = ["Momentum", "Maturity", "Potential", "Industry %", "Strong design %"]
        fig = go.Figure()
        for aid in sel_ids:
            s = score_map[aid]
            vals = [
                s["momentum"],
                s["maturity"],
                s["potential"],
                s["industry_share"] * 100,
                s["evidence_signal"] * 100,
            ]
            fig.add_trace(
                go.Scatterpolar(r=vals + [vals[0]], theta=axes + [axes[0]], fill="toself", name=SHORT.get(aid, aid))
            )
        fig.update_layout(polar=dict(radialaxis=dict(visible=True, range=[0, 100])))
        st.plotly_chart(_plotly_dark(fig, height=440), use_container_width=True)

        df_c = pd.DataFrame(
            [c for c in data["counts"] if c["area_id"] in sel_ids and c["metric"] == "trials_total"]
        )
        df_c["area"] = df_c["area_id"].map(lambda x: SHORT.get(x, x))
        fig_t = px.line(df_c, x="year", y="value", color="area", markers=True, title="Clinical trials per year")
        st.plotly_chart(_plotly_dark(fig_t, height=380), use_container_width=True)

elif page == "Therapy areas":
    st.header("Therapeutic areas")
    df_ta = pd.DataFrame(tas)
    df_ta["growth_x"] = (df_ta["trials_now"] / df_ta["trials_prev"].clip(lower=1)).round(2)
    df_ta["lead_area"] = df_ta["top_area"].map(lambda x: names.get(x, x))
    st.dataframe(
        df_ta[["rank", "ta", "score", "trials_now", "trials_prev", "growth_x", "pubs_now", "breadth", "lead_area"]],
        use_container_width=True,
        hide_index=True,
    )

    grid_now = [g for g in data["ta_grid"] if g["win"] == "now" and g["area_id"] in keep]
    df_hm = pd.DataFrame(grid_now)
    pivot = df_hm.pivot_table(index="area_id", columns="ta", values="trials", aggfunc="sum", fill_value=0)
    pivot.index = [names.get(i, i) for i in pivot.index]
    fig_hm = px.imshow(np.log1p(pivot), aspect="auto", color_continuous_scale="YlOrRd", title="log(1 + trials) heatmap")
    st.plotly_chart(_plotly_dark(fig_hm, height=520), use_container_width=True)

elif page == "Global":
    st.header("Global trial footprint")
    df_now = pd.DataFrame([r for r in data["countries"] if r["area_id"] in keep])
    df_prev = pd.DataFrame([r for r in data["countries_prev"] if r["area_id"] in keep])
    tot_now = df_now.groupby("country", as_index=False)["trials"].sum().rename(columns={"trials": "trials_now"})
    tot_prev = df_prev.groupby("country", as_index=False)["trials"].sum().rename(columns={"trials": "trials_prev"})
    merged = tot_now.merge(tot_prev, on="country", how="left").fillna(0)
    merged = merged.sort_values("trials_now", ascending=False)

    fig_map = px.choropleth(
        merged,
        locations="country",
        locationmode="country names",
        color="trials_now",
        color_continuous_scale="Tealgrn",
        title=f"Clinical trial locations ({WS_FROM}–{WS_TO})",
    )
    st.plotly_chart(_plotly_dark(fig_map, height=430), use_container_width=True)

    fig_bar = px.bar(
        merged.head(12),
        x="country",
        y=["trials_prev", "trials_now"],
        barmode="group",
        title=f"Previous ({PREV_FROM}–{PREV_TO}) vs current ({WS_FROM}–{WS_TO})",
    )
    st.plotly_chart(_plotly_dark(fig_bar, height=380), use_container_width=True)

elif page == "Gaps":
    st.header("Research white space (literature vs. trials)")
    df_ws = pd.DataFrame([w for w in data["whitespace_scores"] if w["area_id"] in keep])
    df_ws["area"] = df_ws["area_id"].map(lambda x: names.get(x, x))
    fig_ws = px.scatter(
        df_ws,
        x="trials",
        y="pubs",
        color="candidate",
        hover_data=["area", "disease", "gap"],
        log_x=True,
        log_y=True,
        title="PubMed papers vs ClinicalTrials.gov trials (top quartile gap = candidate)",
    )
    st.plotly_chart(_plotly_dark(fig_ws, height=460), use_container_width=True)
    st.dataframe(
        df_ws[df_ws["candidate"]].sort_values("gap", ascending=False)[["area", "disease", "pubs", "trials", "gap"]],
        use_container_width=True,
        hide_index=True,
    )

elif page == "Pipeline":
    st.header("Development pipeline & attrition de-risking")
    df_p = pd.DataFrame([p for p in data["pipeline"] if p["area_id"] in keep])
    by_phase = df_p.groupby(["area_id", "phase"], as_index=False)["trials"].sum()
    by_phase["area"] = by_phase["area_id"].map(lambda x: names.get(x, x))
    fig_p = px.bar(by_phase, y="area", x="trials", color="phase", orientation="h", title="Active pipeline by phase")
    st.plotly_chart(_plotly_dark(fig_p, height=520), use_container_width=True)

    st.subheader("Phase 2/3 biomarker de-risking")
    df_dr = pd.DataFrame(data["derisk_disease"])
    fig_dr = px.bar(
        df_dr,
        x="disease",
        y=["stratified_term_pct", "unstratified_term_pct"],
        barmode="group",
        title="Phase 2/3 termination rate: biomarker-stratified vs unstratified",
    )
    st.plotly_chart(_plotly_dark(fig_dr, height=380), use_container_width=True)
    st.dataframe(df_dr, use_container_width=True, hide_index=True)

elif page == "Targets & Bio":
    st.header("Targets, Knowledge Graph, Validity Index & Ontology")
    col_a, col_b = st.columns([1.4, 1])
    scope = col_a.selectbox("Filter Knowledge Graph by area", ["All areas"] + list(names.values()))
    spec_classes = ["All"] + sorted({a["specimen_class"] for a in ONTOLOGY.get("areas", [])})
    spec_filter = col_b.selectbox("Ontology specimen class", spec_classes)

    st.plotly_chart(_build_knowledge_graph_fig(scope, spec_filter), use_container_width=True)

    jsonld_doc = build_ontology_jsonld(data, config)
    st.download_button(
        "Download W3C JSON-LD ontology graph",
        data=json.dumps(jsonld_doc, indent=2),
        file_name="biomarker_radar_ontology.jsonld",
        mime="application/ld+json",
    )

    tab_val, tab_targets, tab_ont = st.tabs(["Validity Index & CDx", "Open Targets Genes", "Ontology Normalizer (OLS4)"])
    with tab_val:
        df_v = pd.DataFrame([v for v in data["validity_scores"] if v["area_id"] in keep]).sort_values(
            "validity_score", ascending=False
        )
        st.dataframe(
            df_v[["name", "primary_cou", "specimen", "assay", "cdx_tier", "validity_score", "qualification_stage"]],
            use_container_width=True,
            hide_index=True,
        )
    with tab_targets:
        df_bt = pd.DataFrame([b for b in data["bio_targets"] if b["area_id"] in keep])
        df_bt["area"] = df_bt["area_id"].map(lambda x: names.get(x, x))
        st.dataframe(
            df_bt[["area", "gene_symbol", "ensembl_id", "ot_score", "max_drug_stage", "top_pathway", "approved_drugs"]],
            use_container_width=True,
            hide_index=True,
        )
    with tab_ont:
        st.caption("Normalize any disease, synonym, gene, or CURIE via local registry + live EMBL-EBI OLS4 API.")
        ont_q = st.text_input("Search biomedical term", value="NSCLC", placeholder="e.g., NSCLC, MONDO:0004975, HGNC:6407, liquid biofluid")
        if st.button("Resolve term", type="primary") and ont_q.strip():
            with st.spinner("Resolving against local ontology & EMBL-EBI OLS4…"):
                st.session_state.ols_result = lookup_ontology_ols4(ont_q.strip(), ONTOLOGY)
        res = st.session_state.ols_result
        if res:
            st.success(f"Source: {res['source']}")
            if res["local"]["resolved_labels"]:
                pills = "".join(f'<span class="cou-pill">{lbl}</span>' for lbl in res["local"]["resolved_labels"])
                st.markdown(f"**Local matches:** {pills}", unsafe_allow_html=True)
            if res["remote_hits"]:
                st.dataframe(pd.DataFrame(res["remote_hits"]), use_container_width=True, hide_index=True)

        sub_d, sub_g, sub_s, sub_c = st.tabs(["Diseases (MONDO/EFO)", "Genes (HGNC/UniProt/GO)", "Specimens & Assays", "BEST Context-of-Use"])
        sub_d.dataframe(pd.DataFrame(ONTOLOGY.get("diseases", [])), use_container_width=True, hide_index=True)
        sub_g.dataframe(pd.DataFrame(ONTOLOGY.get("genes", [])), use_container_width=True, hide_index=True)
        sub_s.dataframe(pd.DataFrame(ONTOLOGY.get("areas", [])), use_container_width=True, hide_index=True)
        sub_c.dataframe(pd.DataFrame(ONTOLOGY.get("cou", [])), use_container_width=True, hide_index=True)

elif page == "Explorer":
    st.header("Area explorer & 2030 forecast")
    sel_name = st.selectbox("Select biomarker area", list(names.values()))
    aid = next(k for k, v in names.items() if v == sel_name)
    s_row = next(s for s in scores if s["area_id"] == aid)

    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Momentum", f"{s_row['momentum']:.0f}/100")
    c2.metric("Maturity", f"{s_row['maturity']:.0f}/100")
    c3.metric(f"Trials ({LAST_YEAR-4}–{LAST_YEAR})", f"{s_row['trials_last5']:,}")
    c4.metric("2030 forecast", f"~{s_row['forecast_2030']:.0f}/yr")

    hist = sorted([c for c in data["counts"] if c["area_id"] == aid and c["metric"] == "trials_total"], key=lambda x: x["year"])
    fc = sorted([f for f in data["forecast"] if f["area_id"] == aid], key=lambda x: x["year"])
    fig_f = go.Figure()
    fig_f.add_trace(go.Scatter(x=[h["year"] for h in hist], y=[h["value"] for h in hist], mode="lines+markers", name="Historical"))
    fig_f.add_trace(go.Scatter(x=[f["year"] for f in fc], y=[f["forecast"] for f in fc], mode="lines+markers", name="Forecast", line=dict(dash="dash")))
    fig_f.add_trace(
        go.Scatter(
            x=[f["year"] for f in fc] + [f["year"] for f in reversed(fc)],
            y=[f["hi80"] for f in fc] + [f["lo80"] for f in reversed(fc)],
            fill="toself",
            fillcolor="rgba(31,181,201,0.16)",
            line=dict(color="rgba(0,0,0,0)"),
            name="80% interval",
        )
    )
    st.plotly_chart(_plotly_dark(fig_f, height=400), use_container_width=True)

    st.subheader("Indexed PubMed & ClinicalTrials.gov evidence")
    ev = sorted([d for d in data["docs"] if d["area_id"] == aid], key=lambda x: -x["year"])
    if ev:
        st.dataframe(pd.DataFrame(ev)[["source", "ref", "year", "title", "strong"]], use_container_width=True, hide_index=True)
    else:
        st.info("No indexed evidence records found for this area.")

elif page == "Chat":
    st.header("Ask the Radar, Strategy Copilot & CellGemma Lab")
    tab_qa, tab_cp, tab_cg = st.tabs(["Grounded Q&A", "Strategy Copilot", "CellGemma Lab (Gemma 4 E4B)"])

    gemini_key = None
    try:
        gemini_key = st.secrets.get("GEMINI_API_KEY")
    except Exception:
        gemini_key = os.environ.get("GEMINI_API_KEY")

    with tab_qa:
        focus_label = st.selectbox("Optional focus area", ["Auto-detect"] + list(names.values()))
        focus_id = None if focus_label == "Auto-detect" else next(k for k, v in names.items() if v == focus_label)

        for msg in st.session_state.chat_history:
            with st.chat_message(msg["role"]):
                st.markdown(msg["content"])
                if msg.get("ontology_terms"):
                    pills = "".join(f'<span class="cou-pill">{lbl}</span>' for lbl in msg["ontology_terms"])
                    st.markdown(f"Ontology resolved: {pills}", unsafe_allow_html=True)
                if msg.get("sources"):
                    with st.expander(f"Sources ({len(msg['sources'])})"):
                        for src in msg["sources"]:
                            st.write(f"[{src['n']}] **{src['ref']}** ({src['year']}) — {src['title']}")

        prompt = st.chat_input("Ask e.g. 'Which liquid biofluid biomarkers work in NSCLC?' or 'Emerging areas?'")
        if prompt:
            st.session_state.chat_history.append({"role": "user", "content": prompt})
            res = answer_question(prompt, data, config, scores, focus_area_id=focus_id, gemini_api_key=gemini_key)
            st.session_state.chat_history.append(
                {
                    "role": "assistant",
                    "content": res["answer"],
                    "ontology_terms": res["ontology_terms"],
                    "sources": res["sources"],
                }
            )
            st.rerun()

    with tab_cp:
        c1, c2 = st.columns(2)
        cp_area_name = c1.selectbox("Biomarker area", list(names.values()), key="cp_area")
        cp_dis = c2.selectbox("Target disease", DISEASES, key="cp_dis")
        c3, c4 = st.columns(2)
        cp_phase = c3.selectbox("Trial phase", ["PHASE1", "PHASE2", "PHASE3"], index=1, key="cp_phase")
        cp_mod = c4.selectbox("Modality", ["Targeted / Small Molecule", "Antibody / Biologic", "Cell / Gene Therapy", "Immunotherapy"], key="cp_mod")
        cp_aid = next(k for k, v in names.items() if v == cp_area_name)
        brief = build_strategy_brief(cp_aid, cp_dis, cp_phase, cp_mod, data, scores)
        md_brief = brief_to_markdown(brief)
        st.markdown(md_brief)
        st.download_button(
            "Download Strategy Brief (Markdown)",
            data=md_brief,
            file_name=f"strategy_{cp_aid}_{cp_phase.lower()}.md",
            mime="text/markdown",
        )

    with tab_cg:
        st.caption(
            "Connects to Google DeepMind's open-source **CellGemma** (`google/cellgemma-e4b`) live Hugging Face "
            "mean-shift decoder deltas and builds Cell Sentence perturbation prompts."
        )
        c1, c2 = st.columns(2)
        cg_area_name = c1.selectbox("Biomarker area ", list(names.values()), key="cg_area")
        cg_dis = c2.selectbox("Target disease ", DISEASES, key="cg_dis")
        c3, c4 = st.columns(2)
        cg_perturb = c3.selectbox("Perturbation modality", PERTURBATION_TYPES, key="cg_perturb")
        cg_compound = c4.text_input("Candidate compound / edit (optional)", key="cg_compound")
        cg_aid = next(k for k, v in names.items() if v == cg_area_name)
        default_genes = " ".join([b["gene_symbol"] for b in data["bio_targets"] if b["area_id"] == cg_aid][:6])
        cg_sentence = st.text_input("Cell Sentence (ordered gene tokens)", value=default_genes, key="cg_sentence")

        if st.button("Run CellGemma Baseline", type="primary"):
            with st.spinner("Fetching live CellGemma mean-shift decoder deltas from Hugging Face…"):
                st.session_state.cg_result = run_cellgemma_baseline(
                    cg_aid, cg_dis, cg_perturb, cg_sentence, cg_compound, data
                )

        cg_res = st.session_state.cg_result
        if cg_res:
            m1, m2, m3, m4 = st.columns(4)
            m1.metric("Decoder dataset", cg_res["decoder_dataset"])
            m2.metric("Gene count", f"{cg_res['decoder_gene_count']:,}")
            m3.metric("CDx tier", cg_res["cdx_tier"])
            m4.metric("Attrition diff", f"{cg_res['derisk_lift_pp']:+.1f} pp" if cg_res["derisk_lift_pp"] is not None else "—")
            if cg_res["mean_shift_genes"]:
                st.dataframe(pd.DataFrame(cg_res["mean_shift_genes"]), use_container_width=True, hide_index=True)
            st.code(cg_res["prompt"], language="text")
            st.download_button(
                "Download GPU Python script (.py)",
                data=cg_res["python_snippet"],
                file_name=f"cellgemma_{cg_aid}.py",
                mime="text/x-python",
            )

st.divider()
st.caption("Biomarker Radar · research-support prototype built on public ClinicalTrials.gov, PubMed, Open Targets & EMBL-EBI OLS4 data · not clinical advice")
