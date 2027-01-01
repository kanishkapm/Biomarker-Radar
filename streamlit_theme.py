"""Bioluminescent visual layer for the Streamlit edition of Biomarker Radar.

Faithfully mirrors client/src/theme.css, client/src/components/Charts.tsx,
and client/src/components/KnowledgeGraph.tsx so the Python/Streamlit app
looks and feels identical to the TypeScript/React web app.
"""

from __future__ import annotations

import html
import json
import math
from typing import Any, Dict, List, Optional, Sequence, Tuple

import plotly.graph_objects as go
import streamlit as st
import streamlit.components.v1 as components

BIOLUMINESCENT_CSS = """
<style>
@import url('https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600;700&display=swap');

:root {
  --teal: #1FB5C9;
  --line: rgba(120, 200, 220, 0.16);
  --muted: #8FA3B5;
  --bg: #04080F;
  --sidebar-bg: #070E19;
  --card-bg: rgba(255, 255, 255, 0.03);
  --surface: #0B1524;
  --text: #E6EEF6;
}

/* Global canvas & fonts */
html, body, .stApp {
  font-family: 'Inter', system-ui, -apple-system, sans-serif !important;
  color: var(--text) !important;
  background: radial-gradient(1100px 600px at 50% -8%, rgba(31, 181, 201, 0.11), transparent 60%), #04080F !important;
  background-attachment: fixed !important;
}

header[data-testid="stHeader"] {
  background: rgba(4, 8, 15, 0.72) !important;
  backdrop-filter: blur(10px);
  border-bottom: 1px solid rgba(120, 200, 220, 0.08);
}

#MainMenu, footer {
  visibility: hidden;
}

.block-container {
  max-width: 1280px !important;
  padding-top: 1.5rem !important;
  padding-bottom: 3rem !important;
}

/* Sidebar */
section[data-testid="stSidebar"] {
  background: var(--sidebar-bg) !important;
  border-right: 1px solid var(--line) !important;
}

section[data-testid="stSidebar"] .stMarkdown p,
section[data-testid="stSidebar"] label {
  color: #C9D6E2 !important;
}

/* Top brand header */
.br-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.7rem;
}

.br-brand {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.09em;
  font-size: 1.05rem;
  color: #FFFFFF;
}

.br-brand .mark {
  font-size: 1.65rem;
  line-height: 1;
  color: var(--teal);
  text-shadow: 0 0 16px rgba(31, 181, 201, 0.75);
}

.br-brand small {
  display: block;
  font-weight: 400;
  letter-spacing: 0;
  color: var(--muted);
  font-size: 0.73rem;
}

.br-navline {
  border-bottom: 1px solid var(--line);
  margin: 0.35rem 0 1.35rem;
}

/* Turn horizontal radio into sleek underlined top-nav tabs */
div[data-testid="stRadio"][aria-label="Top navigation"],
.br-topnav div[role="radiogroup"] {
  display: flex !important;
  flex-wrap: wrap !important;
  justify-content: center !important;
  gap: 0.2rem 1.05rem !important;
  border-bottom: 1px solid var(--line);
  padding-bottom: 0.35rem;
  margin-bottom: 1.15rem;
}

.br-topnav div[role="radiogroup"] label {
  background: transparent !important;
  border: none !important;
  border-bottom: 2px solid transparent !important;
  border-radius: 0 !important;
  padding: 0.2rem 0.25rem 0.45rem !important;
  margin: 0 !important;
  cursor: pointer !important;
  transition: color 0.15s, border-color 0.15s !important;
}

.br-topnav div[role="radiogroup"] label > div:first-child {
  display: none !important;
}

.br-topnav div[role="radiogroup"] label p {
  color: #C9D6E2 !important;
  font-size: 0.92rem !important;
  font-weight: 500 !important;
  margin: 0 !important;
  white-space: nowrap !important;
}

.br-topnav div[role="radiogroup"] label:hover p {
  color: #FFFFFF !important;
}

.br-topnav div[role="radiogroup"] label:has(input:checked) {
  border-bottom: 2px solid var(--teal) !important;
}

.br-topnav div[role="radiogroup"] label:has(input:checked) p {
  color: #FFFFFF !important;
  font-weight: 600 !important;
}

/* Hero banner matching theme.css hexagonal glow */
.br-hero {
  position: relative;
  border-radius: 30px;
  overflow: hidden;
  text-align: center;
  padding: 4.5rem 1.5rem 2.7rem;
  margin: 0.25rem 0 0.95rem;
  border: 1px solid var(--line);
  background:
    radial-gradient(closest-side at 50% 52%, rgba(31, 181, 201, 0.30), rgba(12, 60, 85, 0.30) 55%, rgba(4, 8, 15, 0) 100%),
    radial-gradient(ellipse at center, rgba(4, 8, 15, 0) 35%, rgba(4, 8, 15, 0.96) 78%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='100'%3E%3Cpath d='M28 66L0 50L0 16L28 0L56 16L56 50L28 66L28 100' fill='none' stroke='%2366d6e8' stroke-opacity='0.22' stroke-width='1.3'/%3E%3Cpath d='M28 0L28 34L0 50L0 84L28 100L56 84L56 50L28 34' fill='none' stroke='%2366d6e8' stroke-opacity='0.12' stroke-width='1'/%3E%3C/svg%3E") 0 0 / 84px 150px,
    #04080F;
}

.br-hero .eyebrow {
  color: #7FD6E3;
  letter-spacing: 0.3em;
  font-size: 0.74rem;
  font-weight: 600;
  text-transform: uppercase;
}

.br-hero .eyebrow::before {
  content: "";
  display: inline-block;
  width: 30px;
  height: 1px;
  background: #7FD6E3;
  vertical-align: middle;
  margin-right: 14px;
}

.br-hero h2 {
  font-family: 'Inter', system-ui, sans-serif !important;
  font-size: clamp(1.7rem, 3.3vw, 2.65rem) !important;
  font-weight: 700 !important;
  color: #E6EEF6 !important;
  margin: 0.85rem 0 0 !important;
  padding: 0 !important;
  line-height: 1.15 !important;
}

.br-hero .script {
  font-family: 'Instrument Serif', Georgia, 'Times New Roman', serif !important;
  font-style: italic !important;
  font-weight: 400 !important;
  font-size: clamp(3.1rem, 8vw, 6.8rem) !important;
  line-height: 0.96 !important;
  color: #FFFFFF !important;
  text-shadow: 0 0 44px rgba(31, 181, 201, 0.45);
  margin: 0.2rem 0 1.05rem !important;
}

.br-hero .sub {
  max-width: 660px;
  margin: 0 auto;
  color: #B8C7D6;
  font-size: 1.04rem;
  line-height: 1.6;
}

.br-scrollcue {
  text-align: center;
  color: #6E8496;
  letter-spacing: 0.35em;
  font-size: 0.69rem;
  margin: 0.75rem 0 1.45rem;
}

/* Pill buttons matching theme.css */
.stButton > button,
.stDownloadButton > button {
  border-radius: 999px !important;
  border: 1px solid rgba(255, 255, 255, 0.24) !important;
  background: rgba(255, 255, 255, 0.03) !important;
  color: #E6EEF6 !important;
  font-weight: 600 !important;
  font-size: 0.88rem !important;
  padding: 0.45rem 1.2rem !important;
  transition: border-color 0.15s, background 0.15s, color 0.15s !important;
}

.stButton > button:hover,
.stDownloadButton > button:hover {
  border-color: var(--teal) !important;
  color: #FFFFFF !important;
  background: rgba(31, 181, 201, 0.12) !important;
}

.stButton > button[kind="primary"] {
  background: linear-gradient(180deg, #169AAB, #0C6D7B) !important;
  border: 1px solid #2FC6DA !important;
  color: #FFFFFF !important;
  box-shadow: 0 0 24px rgba(31, 181, 201, 0.36) !important;
}

/* Surfaces, KPI Metric Grid, Callouts & Cards */
.br-grid-4 {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1rem;
  margin: 1rem 0 1.15rem;
}

.br-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
  margin: 1rem 0 1.15rem;
}

@media (max-width: 900px) {
  .br-grid-4, .br-grid-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

.br-metric {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 0.95rem 1.15rem;
}

.br-metric .m-label {
  font-size: 0.81rem;
  color: var(--muted);
  margin-bottom: 0.28rem;
}

.br-metric .m-value {
  font-size: 1.55rem;
  font-weight: 700;
  color: #FFFFFF;
}

.br-callout {
  border-radius: 14px;
  padding: 0.85rem 1.1rem;
  margin: 0.9rem 0 1.1rem;
  font-size: 0.92rem;
  line-height: 1.5;
}

.br-callout.info {
  background: rgba(31, 181, 201, 0.11);
  border: 1px solid rgba(31, 181, 201, 0.32);
  color: #D7F1F6;
}

.br-callout.success {
  background: rgba(33, 195, 114, 0.11);
  border: 1px solid rgba(33, 195, 114, 0.30);
  color: #CCF3DF;
}

.br-callout.warning {
  background: rgba(243, 167, 18, 0.12);
  border: 1px solid rgba(243, 167, 18, 0.34);
  color: #FBE7C0;
}

.br-bullets {
  color: #DCE8F2;
  line-height: 1.65;
  padding-left: 1.25rem;
  margin: 0.4rem 0 1.25rem;
}

.br-bullets li {
  margin-bottom: 0.3rem;
}

.br-bullets strong {
  color: #FFFFFF;
}

.br-caption {
  color: var(--muted);
  font-size: 0.84rem;
  line-height: 1.45;
  margin: 0.25rem 0 0.85rem;
}

/* Badges & progress bars */
.br-tag {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 12px;
  color: #FFFFFF;
  font-size: 0.78rem;
  font-weight: 600;
  white-space: nowrap;
}

.br-stage-badge {
  display: inline-block;
  padding: 2px 9px;
  border-radius: 10px;
  font-size: 0.76rem;
  font-weight: 600;
  white-space: nowrap;
}

.br-stage-badge.qualified { background: rgba(33, 195, 114, 0.16); border: 1px solid rgba(33, 195, 114, 0.42); color: #7EEBB2; }
.br-stage-badge.translation { background: rgba(31, 181, 201, 0.16); border: 1px solid rgba(31, 181, 201, 0.42); color: #9EEAF4; }
.br-stage-badge.bridging { background: rgba(243, 167, 18, 0.16); border: 1px solid rgba(243, 167, 18, 0.42); color: #F9D284; }
.br-stage-badge.exploratory { background: rgba(160, 185, 205, 0.12); border: 1px solid rgba(160, 185, 205, 0.32); color: #C9D6E2; }

.cou-pill {
  display: inline-block;
  padding: 0.16rem 0.6rem;
  margin: 0.15rem 0.25rem 0.15rem 0;
  border-radius: 999px;
  border: 1px solid rgba(31, 181, 201, 0.42);
  background: rgba(31, 181, 201, 0.14);
  color: #9EEAF4;
  font-size: 0.78rem;
  font-weight: 600;
}

.br-prog-cell {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 105px;
}

.br-prog-track {
  flex: 1;
  height: 7px;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 999px;
  overflow: hidden;
}

.br-prog-fill {
  height: 100%;
  background: linear-gradient(90deg, #169AAB, #2FC6DA);
  border-radius: 999px;
}

/* Custom dark glass tables matching theme.css */
.br-table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: rgba(7, 14, 25, 0.78);
  margin: 0.75rem 0 1rem;
}

table.br-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.86rem;
}

table.br-table th {
  text-align: left;
  padding: 0.65rem 0.8rem;
  background: rgba(255, 255, 255, 0.03);
  color: var(--muted);
  font-weight: 600;
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}

table.br-table td {
  padding: 0.58rem 0.8rem;
  border-bottom: 1px solid rgba(120, 200, 220, 0.08);
  color: #DCE8F2;
  vertical-align: middle;
}

table.br-table tr:last-child td {
  border-bottom: none;
}

table.br-table tr:hover td {
  background: rgba(31, 181, 201, 0.06);
}

/* Streamlit Tabs matching theme.css underline */
button[data-baseweb="tab"] {
  background: transparent !important;
  color: var(--muted) !important;
  font-weight: 600 !important;
}

button[data-baseweb="tab"][aria-selected="true"] {
  color: #FFFFFF !important;
}

div[data-baseweb="tab-highlight"] {
  background-color: var(--teal) !important;
}

/* Inputs & Selects */
div[data-baseweb="select"] > div,
.stTextInput input,
.stTextArea textarea {
  background-color: #0B1524 !important;
  border-color: var(--line) !important;
  border-radius: 10px !important;
  color: var(--text) !important;
}

div[data-testid="stExpander"] {
  background: rgba(255, 255, 255, 0.02) !important;
  border: 1px solid var(--line) !important;
  border-radius: 12px !important;
}
</style>
"""


def inject_theme() -> None:
    st.markdown(BIOLUMINESCENT_CSS, unsafe_allow_html=True)


def render_brand_header() -> None:
    st.markdown(
        """
        <div class="br-topbar">
          <div class="br-brand">
            <span class="mark">◎</span>
            <span>BIOMARKER RADAR<small>Open-data biomarker intelligence · ClinicalTrials.gov + PubMed</small></span>
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_hero(area_count: int) -> None:
    st.markdown(
        f"""
        <div class="br-hero">
          <div class="eyebrow">OPEN DATA · CLINICALTRIALS.GOV + PUBMED · UPDATED DAILY</div>
          <h2>Where is biomarker innovation moving?</h2>
          <div class="script">Find the signal.</div>
          <div class="sub">
            {area_count} emerging clinical biomarker areas, scored on momentum, maturity and innovation potential,
            with their development pipelines, global trial activity and the therapeutic areas set to lead.
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_scrollcue() -> None:
    st.markdown('<div class="br-scrollcue">SCROLL TO DIVE IN</div>', unsafe_allow_html=True)


def render_metrics_grid(items: Sequence[Tuple[str, str]], cols: int = 4) -> None:
    cls = "br-grid-3" if cols == 3 else "br-grid-4"
    cards = "".join(
        f'<div class="br-metric"><div class="m-label">{html.escape(label)}</div>'
        f'<div class="m-value">{html.escape(val)}</div></div>'
        for label, val in items
    )
    st.markdown(f'<div class="{cls}">{cards}</div>', unsafe_allow_html=True)


def render_callout(text: str, kind: str = "info") -> None:
    st.markdown(f'<div class="br-callout {kind}">{text}</div>', unsafe_allow_html=True)


def render_tag_html(label: str, col_map: Dict[str, str]) -> str:
    color = col_map.get(label, "#2E86AB")
    return f'<span class="br-tag" style="background:{html.escape(color)}">{html.escape(label)}</span>'


def render_stage_badge_html(stage: str) -> str:
    if "Qualified" in stage:
        cls = "qualified"
    elif "Translation" in stage:
        cls = "translation"
    elif "Bridging" in stage:
        cls = "bridging"
    else:
        cls = "exploratory"
    return f'<span class="br-stage-badge {cls}">{html.escape(stage)}</span>'


def render_progress_html(value: float, max_val: float, text: str) -> str:
    pct = max(0.0, min(100.0, (value / max(max_val, 1e-9)) * 100.0))
    return (
        f'<div class="br-prog-cell">'
        f'<div class="br-prog-track"><div class="br-prog-fill" style="width:{pct:.1f}%"></div></div>'
        f'<span>{html.escape(text)}</span></div>'
    )


def render_html_table(headers: Sequence[str], rows: Sequence[Sequence[str]]) -> None:
    ths = "".join(f"<th>{html.escape(h)}</th>" for h in headers)
    trs = []
    for row in rows:
        tds = "".join(f"<td>{cell}</td>" for cell in row)
        trs.append(f"<tr>{tds}</tr>")
    st.markdown(
        f'<div class="br-table-wrap"><table class="br-table"><thead><tr>{ths}</tr></thead>'
        f'<tbody>{"".join(trs)}</tbody></table></div>',
        unsafe_allow_html=True,
    )


def style_plotly(fig: go.Figure, height: int = 440, margin: Optional[Dict[str, int]] = None) -> go.Figure:
    fig.update_layout(
        template="plotly_dark",
        height=height,
        font=dict(family="Inter, system-ui, sans-serif", color="#E6EEF6"),
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
        hoverlabel=dict(bgcolor="#0B1524", bordercolor="#1FB5C9", font=dict(size=12, color="#E6EEF6")),
        margin=margin or dict(l=48, r=22, t=42, b=44),
    )
    fig.update_xaxes(gridcolor="rgba(160,185,205,0.08)", zeroline=False)
    fig.update_yaxes(gridcolor="rgba(160,185,205,0.08)", zeroline=False)
    return fig


def build_quadrant_figure(
    scores: List[Dict[str, Any]],
    short_names: Dict[str, str],
    col_map: Dict[str, str],
) -> go.Figure:
    """Exact port of client/src/components/Charts.tsx QuadrantChart with collision-free labels."""
    W, H = 1040.0, 540.0
    X0, X1 = -4.0, 104.0
    min_mom = min((s["momentum"] for s in scores), default=0.0)
    max_mom = max((s["momentum"] for s in scores), default=100.0)
    Y0 = max(0.0, min_mom - 8.0)
    Y1 = min(100.0, max_mom + 8.0)

    def px_x(v: float) -> float:
        return ((v - X0) / (X1 - X0)) * W

    def px_y(v: float) -> float:
        return ((v - Y0) / (Y1 - Y0)) * H

    max_vol = max([1.0, *(max(1.0, float(s["trials_last5"])) for s in scores)])
    diam_map: Dict[str, float] = {}
    pts: Dict[str, Tuple[float, float, float]] = {}
    boxes: List[Tuple[float, float, float, float]] = []

    for s in scores:
        vol = max(1.0, float(s["trials_last5"]))
        d = 12.0 + 20.0 * math.sqrt(vol / max_vol)
        aid = s["area_id"]
        diam_map[aid] = d
        x, y, r = px_x(float(s["maturity"])), px_y(float(s["momentum"])), d / 2.0
        pts[aid] = (x, y, r)
        boxes.append((x - r, y - r, x + r, y + r))

    def overlap(b: Tuple[float, float, float, float]) -> float:
        return sum(
            max(0.0, min(b[2], o[2]) - max(b[0], o[0])) * max(0.0, min(b[3], o[3]) - max(b[1], o[1]))
            for o in boxes
        )

    pos: Dict[str, str] = {}
    for s in sorted(scores, key=lambda r: -float(r["trials_last5"])):
        aid = s["area_id"]
        x, y, r = pts[aid]
        lbl_text = short_names.get(aid, aid)
        w = 6.4 * len(lbl_text) + 4.0
        h = 14.0
        g = 3.0
        cands = [
            ("top center", (x - w / 2, y + r + g, x + w / 2, y + r + g + h)),
            ("bottom center", (x - w / 2, y - r - g - h, x + w / 2, y - r - g)),
            ("middle right", (x + r + g, y - h / 2, x + r + g + w, y + h / 2)),
            ("middle left", (x - r - g - w, y - h / 2, x - r - g, y + h / 2)),
            ("top right", (x + r * 0.7, y + r * 0.7, x + r * 0.7 + w, y + r * 0.7 + h)),
            ("top left", (x - r * 0.7 - w, y + r * 0.7, x - r * 0.7, y + r * 0.7 + h)),
            ("bottom right", (x + r * 0.7, y - r * 0.7 - h, x + r * 0.7 + w, y - r * 0.7)),
            ("bottom left", (x - r * 0.7 - w, y - r * 0.7 - h, x - r * 0.7, y - r * 0.7)),
        ]
        best_name, best_box, best_cost = cands[0][0], cands[0][1], float("inf")
        for c_name, b in cands:
            outside = max(0.0, -b[0]) + max(0.0, b[2] - W) + max(0.0, -b[1]) + max(0.0, b[3] - H)
            cost = overlap(b) + outside * 50.0
            if cost < best_cost:
                best_name, best_box, best_cost = c_name, b, cost
        pos[aid] = best_name
        boxes.append(best_box)

    fig = go.Figure()
    for lbl in ["Emerging", "Growing", "Established", "Niche / slow"]:
        d = [s for s in scores if s["label"] == lbl]
        if not d:
            continue
        fig.add_trace(
            go.Scatter(
                x=[s["maturity"] for s in d],
                y=[s["momentum"] for s in d],
                mode="markers+text",
                name=lbl,
                text=[short_names.get(s["area_id"], s["area_id"]) for s in d],
                textposition=[pos[s["area_id"]] for s in d],
                textfont=dict(size=11, color="#D5E2EE"),
                marker=dict(
                    size=[diam_map[s["area_id"]] for s in d],
                    sizemode="diameter",
                    color=col_map.get(lbl, "#1FB5C9"),
                    opacity=0.86,
                    line=dict(width=1.5, color="rgba(255,255,255,0.55)"),
                ),
                customdata=[[s["name"], int(s["trials_last5"]), float(s["potential"])] for s in d],
                hovertemplate=(
                    "<b>%{customdata[0]}</b><br>"
                    + lbl
                    + "<br>Momentum %{y:.0f} · Maturity %{x:.0f}"
                    "<br>Innovation potential %{customdata[2]:.0f}"
                    "<br>Trials (5y) %{customdata[1]:,}<extra></extra>"
                ),
            )
        )

    annotations = []
    for xx, yy, txt, anchor in [
        (X0 + 1, Y1 - 1, "EMERGING", "left"),
        (X1 - 1, Y1 - 1, "GROWING", "right"),
        (X1 - 1, Y0 + 1, "ESTABLISHED", "right"),
        (X0 + 1, Y0 + 1, "NICHE / SLOW", "left"),
    ]:
        annotations.append(
            dict(
                x=xx,
                y=yy,
                text=txt,
                showarrow=False,
                xanchor=anchor,
                yanchor="top" if yy > 50 else "bottom",
                font=dict(size=11, color="rgba(160,185,205,0.45)"),
            )
        )

    fig.update_layout(
        annotations=annotations,
        legend=dict(orientation="h", y=1.08, x=0, title=dict(text="")),
        shapes=[
            dict(type="line", x0=X0, x1=X1, y0=50, y1=50, line=dict(dash="dot", color="rgba(160,185,205,0.35)", width=1.5)),
            dict(type="line", x0=50, x1=50, y0=Y0, y1=Y1, line=dict(dash="dot", color="rgba(160,185,205,0.35)", width=1.5)),
        ],
    )
    style_plotly(fig, height=580, margin=dict(l=55, r=18, t=42, b=50))
    fig.update_xaxes(range=[X0, X1], title="Maturity: closer to the clinic →", showgrid=False)
    fig.update_yaxes(range=[Y0, Y1], title="Momentum: accelerating →", gridcolor="rgba(160,185,205,0.08)")
    return fig


def build_ta_leadership_figure(tas: List[Dict[str, Any]]) -> go.Figure:
    """Horizontal Therapeutic Area leadership bar chart matching CorePages.tsx."""
    tas_sorted = sorted(tas, key=lambda t: -t["score"])
    fig = go.Figure(
        go.Bar(
            orientation="h",
            x=[t["score"] for t in tas_sorted],
            y=[t["ta"] for t in tas_sorted],
            marker=dict(
                color=[t["growth"] for t in tas_sorted],
                colorscale="Oranges",
                colorbar=dict(title="growth"),
            ),
            hovertemplate="<b>%{y}</b><br>Score: %{x:.1f}<extra></extra>",
        )
    )
    style_plotly(fig, height=420, margin=dict(l=190, r=30, t=20, b=45))
    fig.update_xaxes(title="leadership score (0–100)")
    fig.update_yaxes(autorange="reversed", showgrid=False)
    return fig


def render_knowledge_graph_svg(
    bio_targets: List[Dict[str, Any]],
    cdx_map: Dict[str, str],
    names: Dict[str, str],
    short_names: Dict[str, str],
    area_ont_map: Dict[str, Dict[str, Any]],
    area_filter: str = "All areas",
    specimen_filter: str = "All",
) -> None:
    """Interactive 5-layer SVG Knowledge Graph mirroring client/src/components/KnowledgeGraph.tsx."""
    rows = bio_targets
    if area_filter != "All areas":
        rows = [b for b in rows if names.get(b["area_id"]) == area_filter]
    if specimen_filter != "All":
        rows = [b for b in rows if area_ont_map.get(b["area_id"], {}).get("specimen_class") == specimen_filter]
    rows = rows[:42]

    nodes_map: Dict[str, Dict[str, Any]] = {}
    edges: List[Dict[str, str]] = []
    seen_edges = set()

    def add_node(nid: str, kind: str, label: str, meta: Dict[str, Any]) -> None:
        if nid not in nodes_map:
            nodes_map[nid] = {"id": nid, "kind": kind, "label": label, "meta": meta}

    def add_edge(src: str, tgt: str, pred: str) -> None:
        key = (src, tgt, pred)
        if key not in seen_edges:
            seen_edges.add(key)
            edges.append({"source": src, "target": tgt, "predicate": pred})

    for b in rows:
        aid = b["area_id"]
        a_id = f"area:{aid}"
        ont = area_ont_map.get(aid, {})
        add_node(
            a_id,
            "area",
            short_names.get(aid, names.get(aid, aid)),
            {
                "Full Name": names.get(aid, aid),
                "NCIT / EFO": f"{ont.get('ncit_id', '—')} / {ont.get('efo_id', '—')}",
                "Specimen": f"{ont.get('specimen_class', '—')} ({ont.get('specimen_id', '—')})",
                "Context-of-Use": ont.get("best_category", "—"),
                "FDA CDx Tier": cdx_map.get(aid, "Exploratory"),
            },
        )
        g_id = f"gene:{b['gene_symbol']}"
        add_node(
            g_id,
            "gene",
            b["gene_symbol"],
            {
                "Ensembl ID": b.get("ensembl_id", "—"),
                "Open Targets Score": f"{float(b.get('ot_score', 0)):.2f}",
                "Max Drug Stage": str(b.get("max_drug_stage", "—")),
                "Top Pathway": b.get("top_pathway", "—"),
            },
        )
        add_edge(a_id, g_id, "biomarker_anchor")

        pw = (b.get("top_pathway") or "").strip()
        prev_id = g_id
        if pw and pw not in ("—", "None", "N/A"):
            p_id = f"pathway:{pw}"
            add_node(
                p_id,
                "pathway",
                pw[:26] + ("…" if len(pw) > 26 else ""),
                {"Reactome Pathway": pw, "Linked Gene": b["gene_symbol"]},
            )
            add_edge(g_id, p_id, "involved_in")
            prev_id = p_id

        drug_raw = f"{b.get('approved_drugs', '')}, {b.get('clinical_drugs', '')}"
        drugs = []
        for tok in drug_raw.split(","):
            t = tok.strip()
            if t and t not in ("None", "—", "N/A") and t not in drugs:
                drugs.append(t)
        if drugs:
            d_name = drugs[0]
            dr_id = f"drug:{d_name}"
            status = "Approved" if d_name in (b.get("approved_drugs") or "") else "Clinical trial"
            add_node(
                dr_id,
                "drug",
                d_name[:22] + ("…" if len(d_name) > 22 else ""),
                {"Drug / Agent": d_name, "Status": status, "Target Gene": b["gene_symbol"]},
            )
            add_edge(prev_id, dr_id, "targeted_by")

        dis = (b.get("top_disease") or "").strip()
        if dis and dis not in ("—", "None", "N/A"):
            ds_id = f"disease:{dis}"
            add_node(
                ds_id,
                "disease",
                dis[:26] + ("…" if len(dis) > 26 else ""),
                {"Disease": dis, "Evidence Gene": b["gene_symbol"]},
            )
            add_edge(g_id, ds_id, "associated_with")

    cols_order = ["area", "gene", "pathway", "drug", "disease"]
    col_x = {"area": 95, "gene": 300, "pathway": 525, "drug": 750, "disease": 970}
    col_labels = {
        "area": "Biomarker area",
        "gene": "Target gene",
        "pathway": "Reactome pathway",
        "drug": "Drug / agent",
        "disease": "Disease",
    }
    col_colors = {
        "area": "#1FB5C9",
        "gene": "#F3A712",
        "pathway": "#A78BFA",
        "drug": "#21C372",
        "disease": "#E4572E",
    }

    buckets: Dict[str, List[Dict[str, Any]]] = {k: [] for k in cols_order}
    for n in nodes_map.values():
        buckets[n["kind"]].append(n)

    max_len = max((len(v) for v in buckets.values()), default=1)
    svg_h = max(460, min(860, max_len * 30 + 90))
    svg_w = 1090

    for k in cols_order:
        items = buckets[k]
        span = svg_h - 86
        step = span / max(len(items), 1)
        for i, n in enumerate(items):
            n["x"] = col_x[k]
            n["y"] = 58 + step * (i + 0.5)

    payload_json = json.dumps(
        {
            "nodes": list(nodes_map.values()),
            "edges": edges,
            "colX": col_x,
            "colLabels": col_labels,
            "colColors": col_colors,
            "w": svg_w,
            "h": svg_h,
        }
    )

    component_html = f"""
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0;
    background: transparent;
    font-family: 'Inter', system-ui, sans-serif;
    color: #E6EEF6;
  }}
  .kg-shell {{
    display: grid;
    grid-template-columns: 1fr 270px;
    gap: 14px;
    background: radial-gradient(circle at 30% 10%, rgba(31,181,201,0.09), rgba(7,14,25,0.92) 70%);
    border: 1px solid rgba(120, 200, 220, 0.18);
    border-radius: 18px;
    padding: 14px;
  }}
  @media (max-width: 820px) {{
    .kg-shell {{ grid-template-columns: 1fr; }}
  }}
  .kg-legend {{
    display: flex;
    flex-wrap: wrap;
    gap: 10px 16px;
    margin-bottom: 8px;
    font-size: 12px;
    color: #C9D6E2;
  }}
  .kg-legend span {{
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }}
  .kg-dot {{
    width: 10px;
    height: 10px;
    border-radius: 50%;
    display: inline-block;
  }}
  .kg-canvas-wrap {{
    overflow: auto;
    border-radius: 12px;
    border: 1px solid rgba(120,200,220,0.10);
    background: rgba(4, 8, 15, 0.65);
  }}
  svg {{ display: block; width: 100%; height: auto; }}
  .edge {{
    fill: none;
    stroke: rgba(120, 200, 220, 0.20);
    stroke-width: 1.2;
    transition: opacity 0.18s, stroke 0.18s, stroke-width 0.18s;
  }}
  .edge.active {{
    stroke: #1FB5C9;
    stroke-width: 2.2;
    opacity: 1 !important;
  }}
  .edge.dim {{ opacity: 0.05; }}
  .node {{ cursor: pointer; transition: opacity 0.18s; }}
  .node.dim {{ opacity: 0.22; }}
  .node text {{
    fill: #DCE8F2;
    font-size: 10.5px;
    font-weight: 500;
    pointer-events: none;
  }}
  .node.active text {{ fill: #FFFFFF; font-weight: 700; }}
  .kg-panel {{
    background: rgba(11, 21, 36, 0.85);
    border: 1px solid rgba(120,200,220,0.16);
    border-radius: 12px;
    padding: 13px;
    font-size: 12.5px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }}
  .kg-panel h4 {{
    margin: 0;
    font-size: 13px;
    color: #FFFFFF;
  }}
  .kg-search {{
    width: 100%;
    padding: 7px 10px;
    border-radius: 8px;
    border: 1px solid rgba(120,200,220,0.22);
    background: #070E19;
    color: #E6EEF6;
    font-size: 12px;
    outline: none;
  }}
  .kg-search:focus {{ border-color: #1FB5C9; }}
  .kg-kv {{
    border-top: 1px solid rgba(120,200,220,0.12);
    padding-top: 7px;
  }}
  .kg-kv div {{
    margin-bottom: 6px;
    line-height: 1.4;
  }}
  .kg-kv .k {{ color: #8FA3B5; font-size: 11px; display: block; }}
  .kg-kv .v {{ color: #E6EEF6; font-weight: 500; }}
  .kg-reset {{
    margin-top: auto;
    padding: 6px 10px;
    border-radius: 999px;
    border: 1px solid rgba(120,200,220,0.3);
    background: rgba(31,181,201,0.12);
    color: #9EEAF4;
    cursor: pointer;
    font-size: 11.5px;
    font-weight: 600;
  }}
  .kg-reset:hover {{ background: rgba(31,181,201,0.24); }}
</style>
</head>
<body>
<div class="kg-shell">
  <div>
    <div class="kg-legend" id="legend"></div>
    <div class="kg-canvas-wrap">
      <svg id="kgSvg"></svg>
    </div>
  </div>
  <div class="kg-panel">
    <input class="kg-search" id="searchBox" placeholder="Highlight gene, drug, disease..." />
    <div id="inspector">
      <h4>Node Inspector</h4>
      <p style="color:#8FA3B5;margin:6px 0 0;line-height:1.45;">
        Click any node to highlight its connected biomarker → gene → pathway → drug → disease chain.
      </p>
    </div>
    <button class="kg-reset" id="resetBtn">Reset selection</button>
  </div>
</div>
<script>
const DATA = {payload_json};
const svgNS = "http://www.w3.org/2000/svg";
const svg = document.getElementById("kgSvg");
svg.setAttribute("viewBox", `0 0 ${{DATA.w}} ${{DATA.h}}`);

// Legend
const legend = document.getElementById("legend");
Object.entries(DATA.colLabels).forEach(([k, lbl]) => {{
  const s = document.createElement("span");
  s.innerHTML = `<i class="kg-dot" style="background:${{DATA.colColors[k]}}"></i>${{lbl}}`;
  legend.appendChild(s);
}});

// Column headings
Object.entries(DATA.colX).forEach(([k, x]) => {{
  const t = document.createElementNS(svgNS, "text");
  t.setAttribute("x", x);
  t.setAttribute("y", 26);
  t.setAttribute("text-anchor", "middle");
  t.setAttribute("fill", "#8FA3B5");
  t.setAttribute("font-size", "11");
  t.setAttribute("font-weight", "600");
  t.textContent = DATA.colLabels[k].toUpperCase();
  svg.appendChild(t);
}});

const nodeById = Object.fromEntries(DATA.nodes.map(n => [n.id, n]));
const edgeEls = [];
const nodeEls = new Map();

DATA.edges.forEach(e => {{
  const a = nodeById[e.source], b = nodeById[e.target];
  if (!a || !b) return;
  const dx = (b.x - a.x) * 0.52;
  const p = document.createElementNS(svgNS, "path");
  p.setAttribute("d", `M${{a.x}},${{a.y}} C${{a.x + dx}},${{a.y}} ${{b.x - dx}},${{b.y}} ${{b.x}},${{b.y}}`);
  p.setAttribute("class", "edge");
  svg.appendChild(p);
  edgeEls.push({{el: p, e}});
}});

DATA.nodes.forEach(n => {{
  const g = document.createElementNS(svgNS, "g");
  g.setAttribute("class", "node");
  g.setAttribute("transform", `translate(${{n.x}},${{n.y}})`);

  const c = document.createElementNS(svgNS, "circle");
  c.setAttribute("r", n.kind === "area" ? 7 : 5.5);
  c.setAttribute("fill", DATA.colColors[n.kind]);
  c.setAttribute("stroke", "#04080F");
  c.setAttribute("stroke-width", "1.4");
  g.appendChild(c);

  const t = document.createElementNS(svgNS, "text");
  const isLeft = n.kind === "area";
  const isRight = n.kind === "disease";
  t.setAttribute("x", isLeft ? -11 : (isRight ? 11 : 0));
  t.setAttribute("y", (isLeft || isRight) ? 3.5 : -10);
  t.setAttribute("text-anchor", isLeft ? "end" : (isRight ? "start" : "middle"));
  t.textContent = n.label;
  g.appendChild(t);

  g.addEventListener("click", () => selectNode(n.id));
  svg.appendChild(g);
  nodeEls.set(n.id, g);
}});

function selectNode(nid) {{
  const connected = new Set([nid]);
  edgeEls.forEach(({{el, e}}) => {{
    const hit = e.source === nid || e.target === nid;
    el.classList.toggle("active", hit);
    el.classList.toggle("dim", !hit);
    if (hit) {{ connected.add(e.source); connected.add(e.target); }}
  }});
  nodeEls.forEach((g, id) => {{
    g.classList.toggle("active", id === nid);
    g.classList.toggle("dim", !connected.has(id));
  }});
  const n = nodeById[nid];
  const esc = (s) => String(s).replace(/[&<>"']/g, ch => ({{"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;","'":"&#39;"}}[ch]));
  const rows = Object.entries(n.meta || {{}}).map(([k, v]) => `<div><span class="k">${{esc(k)}}</span><span class="v">${{esc(v)}}</span></div>`).join("");
  document.getElementById("inspector").innerHTML = `
    <div style="display:flex;align-items:center;gap:7px;">
      <i class="kg-dot" style="background:${{DATA.colColors[n.kind]}}"></i>
      <span style="color:#8FA3B5;font-size:11px;text-transform:uppercase;font-weight:700;">${{esc(DATA.colLabels[n.kind])}}</span>
    </div>
    <h4>${{esc(n.label)}}</h4>
    <div class="kg-kv">${{rows}}</div>
  `;
}}

function resetSelection() {{
  edgeEls.forEach(({{el}}) => {{ el.classList.remove("active", "dim"); }});
  nodeEls.forEach((g) => {{ g.classList.remove("active", "dim"); }});
  document.getElementById("searchBox").value = "";
  document.getElementById("inspector").innerHTML = `
    <h4>Node Inspector</h4>
    <p style="color:#8FA3B5;margin:6px 0 0;line-height:1.45;">
      Click any node to highlight its connected biomarker → gene → pathway → drug → disease chain.
    </p>`;
}}

document.getElementById("resetBtn").addEventListener("click", resetSelection);
document.getElementById("searchBox").addEventListener("input", (ev) => {{
  const q = ev.target.value.trim().toLowerCase();
  if (!q) {{ resetSelection(); return; }}
  const matched = new Set();
  DATA.nodes.forEach(n => {{
    if (n.label.toLowerCase().includes(q) || JSON.stringify(n.meta || {{}}).toLowerCase().includes(q)) {{
      matched.add(n.id);
    }}
  }});
  nodeEls.forEach((g, id) => {{
    g.classList.toggle("active", matched.has(id));
    g.classList.toggle("dim", !matched.has(id));
  }});
  edgeEls.forEach(({{el, e}}) => {{
    const hit = matched.has(e.source) && matched.has(e.target);
    el.classList.toggle("active", hit);
    el.classList.toggle("dim", !hit);
  }});
}});
</script>
</body>
</html>
"""
    components.html(component_html, height=svg_h + 76, scrolling=True)
