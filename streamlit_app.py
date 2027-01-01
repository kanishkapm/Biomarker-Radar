"""Biomarker Radar — Standalone Python Streamlit Dashboard (matching Web UI).

Run locally:
    pip install -r requirements.txt
    streamlit run streamlit_app.py

Deploy free on Streamlit Community Cloud (share.streamlit.io) by pointing
to this file (streamlit_app.py) in your GitHub repository.
"""

from __future__ import annotations

import html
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
from streamlit_theme import (
    build_quadrant_figure,
    build_ta_leadership_figure,
    inject_theme,
    render_brand_header,
    render_callout,
    render_hero,
    render_html_table,
    render_knowledge_graph_svg,
    render_metrics_grid,
    render_progress_html,
    render_scrollcue,
    render_stage_badge_html,
    render_tag_html,
    style_plotly,
)

st.set_page_config(
    page_title="Biomarker Radar",
    page_icon="◎",
    layout="wide",
    initial_sidebar_state="collapsed",
)

inject_theme()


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
if "nav_page" not in st.session_state:
    st.session_state.nav_page = "Home"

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


def _go(target: str) -> None:
    st.session_state.nav_page = target
    st.session_state.top_nav_radio = target


# ---------------------------------------------------------------------------
# Collapsible Sidebar: Scope, Live Scoring Weights, Live Refresh
# ---------------------------------------------------------------------------
with st.sidebar:
    st.markdown("### ◎ Controls & Weights")
    st.caption("Adjust model assumptions live — every chart and ranking recomputes instantly.")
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

# ---------------------------------------------------------------------------
# Brand header + sleek horizontal top navigation bar (matches web app)
# ---------------------------------------------------------------------------
render_brand_header()
st.markdown('<div class="br-topnav">', unsafe_allow_html=True)
page = st.radio(
    "Top navigation",
    NAV_PAGES,
    index=NAV_PAGES.index(st.session_state.nav_page) if st.session_state.nav_page in NAV_PAGES else 0,
    horizontal=True,
    label_visibility="collapsed",
    key="top_nav_radio",
)
st.markdown("</div>", unsafe_allow_html=True)
st.session_state.nav_page = page

# Filter scope & rescore instantaneously
base_scores = data["scores"] if include_all else [s for s in data["scores"] if s["area_id"] not in SECONDARY]
scores = rescore_areas(base_scores, mw, xw, pw)
names = {s["area_id"]: s["name"] for s in scores}
keep = set(names.keys())
cdx_map = {c["area_id"]: c["cdx_tier"] for c in data["cdx_readiness"] if c["area_id"] in keep}
tas = compute_therapeutic_scores(scores, data["ta_grid"])
themes = compute_theme_scores(scores, THEMES)


# ---------------------------------------------------------------------------
# Pages
# ---------------------------------------------------------------------------

if page == "Home":
    render_hero(len(scores))

    c_l, c1, c2, c3, c4, c_r = st.columns([1.2, 1.4, 1.15, 1.2, 1.15, 1.2])
    c1.button("Explore the rankings →", type="primary", use_container_width=True, on_click=_go, args=("Rankings",))
    c2.button("Targets & Bio", use_container_width=True, on_click=_go, args=("Targets & Bio",))
    c3.button("CellGemma Lab", use_container_width=True, on_click=_go, args=("Chat",))
    c4.button("Ask the Radar", use_container_width=True, on_click=_go, args=("Chat",))

    render_scrollcue()

    trials_total = sum(c["value"] for c in data["counts"] if c["area_id"] in keep and c["metric"] == "trials_total")
    papers_total = sum(c["value"] for c in data["counts"] if c["area_id"] in keep and c["metric"] == "pubs")
    docs_count = sum(1 for d in data["docs"] if d["area_id"] in keep)

    render_metrics_grid(
        [
            ("Biomarker areas", str(len(scores))),
            ("Trials analysed", f"{trials_total:,}"),
            ("Papers counted", f"{papers_total:,}"),
            ("Evidence records indexed", f"{docs_count:,}"),
        ],
        cols=4,
    )

    updates = [u for u in data.get("updates", []) if u["area_id"] in keep]
    if updates:
        latest_ts = max(u["ts"] for u in updates)
        latest_count = sum(1 for u in updates if u["ts"] == latest_ts)
        render_callout(
            f"🆕 Last update ({html.escape(latest_ts)}): {latest_count} new papers/trials added to the evidence base. "
            f"Ask the chatbot “What is new since the last update?”",
            kind="success",
        )

    emerging = sorted([s for s in scores if s["label"] == "Emerging"], key=lambda s: -s["momentum"])
    top_pot = sorted(scores, key=lambda s: -s["potential"])[:3]
    top_cand = max(
        [w for w in data["whitespace_scores"] if w["area_id"] in keep and w["candidate"]],
        key=lambda w: w["gap"],
        default=None,
    )
    country_totals: Dict[str, int] = {}
    for r in data["countries"]:
        if r["area_id"] in keep:
            country_totals[r["country"]] = country_totals.get(r["country"], 0) + int(r["trials"])
    top_countries = sorted(country_totals.items(), key=lambda kv: -kv[1])[:3]

    st.subheader("Headline findings")
    bullets: List[str] = []
    if emerging:
        bullets.append(f"<li><strong>Emerging now:</strong> {html.escape(', '.join(e['name'] for e in emerging[:4]))}.</li>")
    bullets.append(
        f"<li><strong>Highest potential to drive innovation:</strong> {html.escape(', '.join(p['name'] for p in top_pot))}.</li>"
    )
    if tas:
        fastest = max(tas, key=lambda t: t["growth"])
        bullets.append(
            f"<li><strong>Therapeutic areas likely to lead:</strong> "
            f"{html.escape(', '.join(t['ta'] for t in tas[:3]))} (of {len(tas)} tracked); "
            f"fastest growing: <strong>{html.escape(fastest['ta'])}</strong>.</li>"
        )
    if top_cand:
        bullets.append(
            f"<li><strong>Largest literature-over-trials gap:</strong> "
            f"{html.escape(names.get(top_cand['area_id'], top_cand['area_id']))} in "
            f"{html.escape(top_cand['disease'])} ({top_cand['pubs']} papers vs {top_cand['trials']} trials, "
            f"{WS_FROM}–{WS_TO}).</li>"
        )
    if top_countries:
        ct_str = ", ".join(f"{c} ({n:,})" for c, n in top_countries)
        bullets.append(f"<li><strong>Most active countries (trial locations):</strong> {html.escape(ct_str)}.</li>")
    st.markdown(f'<ul class="br-bullets">{"".join(bullets)}</ul>', unsafe_allow_html=True)

    st.subheader("Momentum versus maturity")
    st.plotly_chart(build_quadrant_figure(scores, SHORT, COL), use_container_width=True, config={"displayModeBar": False})
    st.markdown(
        '<div class="br-caption">Bubble size = trials in the last 5 years. Hover a bubble for details.</div>',
        unsafe_allow_html=True,
    )

    if tas:
        st.subheader("Which therapeutic areas will lead biomarker innovation?")
        st.plotly_chart(build_ta_leadership_figure(tas), use_container_width=True, config={"displayModeBar": False})
        st.markdown(
            '<div class="br-caption">Leadership score = momentum-weighted trial exposure 40% · growth vs the previous '
            '5 years 40% · breadth across biomarker areas 20%. Open <strong>Therapy areas</strong> for details.</div>',
            unsafe_allow_html=True,
        )

    st.subheader("Themes from the problem statement")
    render_html_table(
        ["Theme", "Areas", "Avg momentum", "Avg potential", "Trials (5y)", "Lead area"],
        [
            [
                html.escape(t["theme"]),
                str(t["areas"]),
                f"{t['momentum']:.1f}",
                f"{t['potential']:.1f}",
                f"{int(t['trials_last5']):,}",
                html.escape(names.get(t["top_area"], t["top_area"])),
            ]
            for t in themes
        ],
    )

elif page == "Insights":
    st.header("Key insights")
    top_mom = sorted(scores, key=lambda s: -s["momentum"])[:3]
    top_2030 = sorted(scores, key=lambda s: -s["forecast_2030"])[:3]
    top_ind = sorted(scores, key=lambda s: -s["industry_share"])[:3]

    render_metrics_grid(
        [
            ("Top momentum leader", f"{top_mom[0]['name']} ({top_mom[0]['momentum']:.0f})" if top_mom else "—"),
            ("Top 2030 forecast", f"{top_2030[0]['name']} (~{top_2030[0]['forecast_2030']:.0f}/yr)" if top_2030 else "—"),
            ("Leading therapy area", f"{tas[0]['ta']} ({tas[0]['score']:.0f}/100)" if tas else "—"),
            ("Backtest win rate", str(data["meta"].get("bt_win_rate", "?"))),
        ],
        cols=4,
    )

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
    render_callout(
        f"<strong>Executive Brief:</strong> Momentum is led by {html.escape(mom_summary)}. "
        f"By 2030, trial volume projections point to {html.escape(fc_summary)}.",
        kind="info",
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
    st.markdown(
        '<div class="br-caption">Open the left sidebar to adjust scoring weight sliders and recompute all ranks live.</div>',
        unsafe_allow_html=True,
    )
    sorted_scores = sorted(scores, key=lambda s: s["rank"])
    render_html_table(
        ["#", "Biomarker area", "Stage", "Momentum", "Maturity", "Potential", "Trials (5y)", "Papers (5y)", "CDx tier", "2030 / yr"],
        [
            [
                str(s["rank"]),
                f"<strong>{html.escape(s['name'])}</strong>",
                render_tag_html(s["label"], COL),
                render_progress_html(s["momentum"], 100.0, f"{s['momentum']:.0f}"),
                render_progress_html(s["maturity"], 100.0, f"{s['maturity']:.0f}"),
                f"{s['potential']:.0f}",
                f"{int(s['trials_last5']):,}",
                f"{int(s['pubs_last5']):,}",
                html.escape(cdx_map.get(s["area_id"], "Exploratory")),
                f"~{s['forecast_2030']:.0f}",
            ]
            for s in sorted_scores
        ],
    )
    df_r = pd.DataFrame(sorted_scores)
    df_r["cdx_tier"] = df_r["area_id"].map(lambda x: cdx_map.get(x, "Exploratory"))
    csv_cols = [
        "rank", "name", "label", "momentum", "maturity", "potential",
        "trials_last5", "pubs_last5", "evidence_signal", "cdx_tier", "forecast_2030", "top5_freq",
    ]
    st.download_button(
        "Download rankings (CSV)",
        data=df_r[csv_cols].to_csv(index=False),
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
        palette = ["#1FB5C9", "#F3A712", "#A78BFA", "#21C372"]
        fig = go.Figure()
        for idx, aid in enumerate(sel_ids):
            s = score_map[aid]
            vals = [
                s["momentum"],
                s["maturity"],
                s["potential"],
                s["industry_share"] * 100,
                s["evidence_signal"] * 100,
            ]
            fig.add_trace(
                go.Scatterpolar(
                    r=vals + [vals[0]],
                    theta=axes + [axes[0]],
                    fill="toself",
                    name=SHORT.get(aid, aid),
                    line=dict(color=palette[idx % len(palette)], width=2),
                )
            )
        fig.update_layout(
            polar=dict(
                bgcolor="rgba(0,0,0,0)",
                radialaxis=dict(visible=True, range=[0, 100], gridcolor="rgba(160,185,205,0.14)"),
                angularaxis=dict(gridcolor="rgba(160,185,205,0.14)"),
            )
        )
        st.plotly_chart(style_plotly(fig, height=450), use_container_width=True, config={"displayModeBar": False})

        df_c = pd.DataFrame(
            [c for c in data["counts"] if c["area_id"] in sel_ids and c["metric"] == "trials_total"]
        )
        df_c["area"] = df_c["area_id"].map(lambda x: SHORT.get(x, x))
        fig_t = px.line(
            df_c,
            x="year",
            y="value",
            color="area",
            markers=True,
            title="Clinical trials per year",
            color_discrete_sequence=palette,
        )
        st.plotly_chart(style_plotly(fig_t, height=380), use_container_width=True, config={"displayModeBar": False})

elif page == "Therapy areas":
    st.header("Therapeutic areas")
    st.markdown(
        '<div class="br-caption">Ranked by momentum-weighted trial exposure (40%), growth vs the previous 5 years (40%) '
        'and breadth across biomarker areas (20%).</div>',
        unsafe_allow_html=True,
    )
    render_html_table(
        ["#", "Therapeutic area", "Leadership score", f"Trials {WS_FROM}–{WS_TO}", f"Trials {PREV_FROM}–{PREV_TO}", "Growth ×", "Papers", "Areas ≥20", "Lead biomarker area"],
        [
            [
                str(r["rank"]),
                f"<strong>{html.escape(r['ta'])}</strong>",
                render_progress_html(r["score"], 100.0, f"{r['score']:.0f}"),
                f"{int(r['trials_now']):,}",
                f"{int(r['trials_prev']):,}",
                f"{r['trials_now'] / max(r['trials_prev'], 1):.2f}",
                f"{int(r['pubs_now']):,}",
                str(r["breadth"]),
                html.escape(names.get(r["top_area"], r["top_area"])),
            ]
            for r in tas
        ],
    )

    grid_now = [g for g in data["ta_grid"] if g["win"] == "now" and g["area_id"] in keep]
    df_hm = pd.DataFrame(grid_now)
    if not df_hm.empty:
        pivot = df_hm.pivot_table(index="area_id", columns="ta", values="trials", aggfunc="sum", fill_value=0)
        pivot.index = [names.get(i, i) for i in pivot.index]
        fig_hm = px.imshow(
            np.log1p(pivot),
            aspect="auto",
            color_continuous_scale="YlOrRd",
            title="Where each biomarker area is being tested — log(1 + trials)",
        )
        fig_hm.update_xaxes(tickangle=-30)
        st.plotly_chart(
            style_plotly(fig_hm, height=540, margin=dict(l=220, r=30, t=50, b=100)),
            use_container_width=True,
            config={"displayModeBar": False},
        )

elif page == "Global":
    st.header("Global trial footprint")
    df_now = pd.DataFrame([r for r in data["countries"] if r["area_id"] in keep])
    df_prev = pd.DataFrame([r for r in data["countries_prev"] if r["area_id"] in keep])
    tot_now = df_now.groupby("country", as_index=False)["trials"].sum().rename(columns={"trials": "trials_now"})
    tot_prev = df_prev.groupby("country", as_index=False)["trials"].sum().rename(columns={"trials": "trials_prev"})
    merged = tot_now.merge(tot_prev, on="country", how="left").fillna(0).sort_values("trials_now", ascending=False)

    fig_map = px.choropleth(
        merged,
        locations="country",
        locationmode="country names",
        color="trials_now",
        color_continuous_scale=[[0.0, "#0B1F30"], [0.45, "#0E7490"], [1.0, "#2FC6DA"]],
        title=f"Clinical trial locations ({WS_FROM}–{WS_TO})",
    )
    fig_map.update_geos(
        bgcolor="rgba(0,0,0,0)",
        landcolor="#0B1524",
        oceancolor="rgba(4,8,15,0)",
        lakecolor="rgba(4,8,15,0)",
        coastlinecolor="rgba(120,200,220,0.25)",
        countrycolor="rgba(120,200,220,0.18)",
        showframe=False,
    )
    st.plotly_chart(style_plotly(fig_map, height=460), use_container_width=True, config={"displayModeBar": False})

    fig_bar = px.bar(
        merged.head(12),
        x="country",
        y=["trials_prev", "trials_now"],
        barmode="group",
        title=f"Previous ({PREV_FROM}–{PREV_TO}) vs current ({WS_FROM}–{WS_TO})",
        color_discrete_sequence=["#475569", "#1FB5C9"],
    )
    st.plotly_chart(style_plotly(fig_bar, height=380), use_container_width=True, config={"displayModeBar": False})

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
        color_discrete_map={True: "#F3A712", False: "#1FB5C9"},
        title="PubMed papers vs ClinicalTrials.gov trials (top quartile gap = amber candidate)",
    )
    st.plotly_chart(style_plotly(fig_ws, height=470), use_container_width=True, config={"displayModeBar": False})
    cands = df_ws[df_ws["candidate"]].sort_values("gap", ascending=False)
    render_html_table(
        ["Biomarker area", "Disease", "Papers", "Trials", "Gap score"],
        [
            [html.escape(r["area"]), html.escape(r["disease"]), f"{int(r['pubs']):,}", f"{int(r['trials']):,}", f"{r['gap']:.2f}"]
            for _, r in cands.iterrows()
        ],
    )

elif page == "Pipeline":
    st.header("Development pipeline & attrition de-risking")
    df_p = pd.DataFrame([p for p in data["pipeline"] if p["area_id"] in keep])
    by_phase = df_p.groupby(["area_id", "phase"], as_index=False)["trials"].sum()
    by_phase["area"] = by_phase["area_id"].map(lambda x: names.get(x, x))
    fig_p = px.bar(
        by_phase,
        y="area",
        x="trials",
        color="phase",
        orientation="h",
        title="Active pipeline by phase",
        color_discrete_sequence=["#1FB5C9", "#A78BFA", "#F3A712", "#21C372", "#E4572E"],
    )
    st.plotly_chart(style_plotly(fig_p, height=520, margin=dict(l=210, r=20, t=45, b=40)), use_container_width=True, config={"displayModeBar": False})

    st.subheader("Phase 2/3 biomarker de-risking")
    df_dr = pd.DataFrame(data["derisk_disease"])
    fig_dr = px.bar(
        df_dr,
        x="disease",
        y=["stratified_term_pct", "unstratified_term_pct"],
        barmode="group",
        title="Phase 2/3 termination rate: biomarker-stratified vs unstratified (%)",
        color_discrete_sequence=["#21C372", "#E4572E"],
    )
    st.plotly_chart(style_plotly(fig_dr, height=380), use_container_width=True, config={"displayModeBar": False})
    render_html_table(
        ["Disease", "Stratified term %", "Unstratified term %", "Attrition lift (pp)"],
        [
            [
                html.escape(r["disease"]),
                f"{r['stratified_term_pct']:.1f}%",
                f"{r['unstratified_term_pct']:.1f}%",
                f"{r['derisk_lift_pp']:+.1f} pp",
            ]
            for _, r in df_dr.iterrows()
        ],
    )

elif page == "Targets & Bio":
    st.header("Targets, Knowledge Graph, Validity Index & Ontology")
    col_a, col_b = st.columns([1.4, 1])
    scope = col_a.selectbox("Filter Knowledge Graph by area", ["All areas"] + list(names.values()))
    spec_classes = ["All"] + sorted({a["specimen_class"] for a in ONTOLOGY.get("areas", [])})
    spec_filter = col_b.selectbox("Ontology specimen class", spec_classes)

    area_ont_map = {a["area_id"]: a for a in ONTOLOGY.get("areas", [])}
    bt_filtered = [b for b in data["bio_targets"] if b["area_id"] in keep]
    render_knowledge_graph_svg(
        bt_filtered,
        cdx_map,
        names,
        SHORT,
        area_ont_map,
        area_filter=scope,
        specimen_filter=spec_filter,
    )

    jsonld_doc = build_ontology_jsonld(data, config)
    st.download_button(
        "Download W3C JSON-LD ontology graph",
        data=json.dumps(jsonld_doc, indent=2),
        file_name="biomarker_radar_ontology.jsonld",
        mime="application/ld+json",
    )

    tab_val, tab_targets, tab_ont = st.tabs(["Validity Index & CDx", "Open Targets Genes", "Ontology Normalizer (OLS4)"])
    with tab_val:
        val_rows = sorted([v for v in data["validity_scores"] if v["area_id"] in keep], key=lambda x: -x["validity_score"])
        render_html_table(
            ["Biomarker area", "Context-of-Use", "Specimen", "Assay", "CDx tier", "Validity", "Stage"],
            [
                [
                    f"<strong>{html.escape(v['name'])}</strong>",
                    html.escape(v["primary_cou"]),
                    html.escape(v["specimen"]),
                    html.escape(v["assay"]),
                    html.escape(v["cdx_tier"]),
                    render_progress_html(v["validity_score"], 100.0, f"{v['validity_score']:.0f}"),
                    render_stage_badge_html(v["qualification_stage"]),
                ]
                for v in val_rows
            ],
        )
    with tab_targets:
        render_html_table(
            ["Area", "Gene", "Ensembl ID", "OT score", "Max stage", "Top pathway", "Approved drugs"],
            [
                [
                    html.escape(names.get(b["area_id"], b["area_id"])),
                    f"<strong>{html.escape(b['gene_symbol'])}</strong>",
                    html.escape(str(b.get("ensembl_id", "—"))),
                    f"{float(b.get('ot_score', 0)):.2f}",
                    html.escape(str(b.get("max_drug_stage", "—"))),
                    html.escape(str(b.get("top_pathway", "—"))),
                    html.escape(str(b.get("approved_drugs", "None"))),
                ]
                for b in bt_filtered
            ],
        )
    with tab_ont:
        st.caption("Normalize any disease, synonym, gene, or CURIE via local registry + live EMBL-EBI OLS4 API.")
        ont_q = st.text_input("Search biomedical term", value="NSCLC", placeholder="e.g., NSCLC, MONDO:0004975, HGNC:6407, liquid biofluid")
        if st.button("Resolve term", type="primary") and ont_q.strip():
            with st.spinner("Resolving against local ontology & EMBL-EBI OLS4…"):
                st.session_state.ols_result = lookup_ontology_ols4(ont_q.strip(), ONTOLOGY)
        res = st.session_state.ols_result
        if res:
            render_callout(f"<strong>Source:</strong> {html.escape(res['source'])}", kind="success")
            if res["local"]["resolved_labels"]:
                pills = "".join(f'<span class="cou-pill">{html.escape(lbl)}</span>' for lbl in res["local"]["resolved_labels"])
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

    render_metrics_grid(
        [
            ("Momentum", f"{s_row['momentum']:.0f}/100"),
            ("Maturity", f"{s_row['maturity']:.0f}/100"),
            (f"Trials ({LAST_YEAR-4}–{LAST_YEAR})", f"{int(s_row['trials_last5']):,}"),
            ("2030 forecast", f"~{s_row['forecast_2030']:.0f}/yr"),
        ],
        cols=4,
    )

    hist = sorted([c for c in data["counts"] if c["area_id"] == aid and c["metric"] == "trials_total"], key=lambda x: x["year"])
    fc = sorted([f for f in data["forecast"] if f["area_id"] == aid], key=lambda x: x["year"])
    fig_f = go.Figure()
    fig_f.add_trace(
        go.Scatter(
            x=[h["year"] for h in hist],
            y=[h["value"] for h in hist],
            mode="lines+markers",
            name="Historical",
            line=dict(color="#1FB5C9", width=2.5),
        )
    )
    fig_f.add_trace(
        go.Scatter(
            x=[f["year"] for f in fc],
            y=[f["forecast"] for f in fc],
            mode="lines+markers",
            name="Forecast",
            line=dict(color="#F3A712", width=2.2, dash="dash"),
        )
    )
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
    st.plotly_chart(style_plotly(fig_f, height=410), use_container_width=True, config={"displayModeBar": False})

    st.subheader("Indexed PubMed & ClinicalTrials.gov evidence")
    ev = sorted([d for d in data["docs"] if d["area_id"] == aid], key=lambda x: -x["year"])
    if ev:
        render_html_table(
            ["Source", "Ref", "Year", "Title", "Strong design"],
            [
                [
                    html.escape(str(d["source"])),
                    html.escape(str(d["ref"])),
                    str(d["year"]),
                    html.escape(str(d["title"])),
                    "Yes" if d.get("strong") else "—",
                ]
                for d in ev
            ],
        )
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
                    pills = "".join(f'<span class="cou-pill">{html.escape(lbl)}</span>' for lbl in msg["ontology_terms"])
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
            render_metrics_grid(
                [
                    ("Decoder dataset", cg_res["decoder_dataset"]),
                    ("Gene count", f"{cg_res['decoder_gene_count']:,}"),
                    ("CDx tier", cg_res["cdx_tier"]),
                    ("Attrition diff", f"{cg_res['derisk_lift_pp']:+.1f} pp" if cg_res["derisk_lift_pp"] is not None else "—"),
                ],
                cols=4,
            )
            if cg_res["mean_shift_genes"]:
                st.dataframe(pd.DataFrame(cg_res["mean_shift_genes"]), use_container_width=True, hide_index=True)
            st.code(cg_res["prompt"], language="text")
            st.download_button(
                "Download GPU Python script (.py)",
                data=cg_res["python_snippet"],
                file_name=f"cellgemma_{cg_aid}.py",
                mime="text/x-python",
            )

st.markdown('<div class="br-navline"></div>', unsafe_allow_html=True)
st.markdown(
    '<div class="br-caption">Biomarker Radar · research-support prototype built on public ClinicalTrials.gov, PubMed, '
    'Open Targets &amp; EMBL-EBI OLS4 data · not clinical advice</div>',
    unsafe_allow_html=True,
)
