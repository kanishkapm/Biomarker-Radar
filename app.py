"""Biomarker Radar - Streamlit app.   Run:  streamlit run app.py"""
import os
import re
import subprocess
import sys
import threading
import time
from pathlib import Path

import duckdb
import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

sys.path.insert(0, str(Path(__file__).parent / "src"))
import bioinformatics as bio  # noqa: E402
import refresh  # noqa: E402
import tools  # noqa: E402
from config import (AREAS, AREA_BIO, DB_PATH, DISEASES, LAST_YEAR, PREV_FROM, PREV_TO, ROOT, SECONDARY,  # noqa: E402
                    THEMES, WS_FROM, WS_TO)
from model import (MATURITY_W, MOMENTUM_W, POTENTIAL_W, WEST, add_potential, label, score,  # noqa: E402
                   therapeutic_scores, theme_scores)

st.set_page_config(page_title="Biomarker Radar", page_icon="🧬", layout="wide", initial_sidebar_state="collapsed")
COL = {"Emerging": "#E4572E", "Growing": "#F3A712", "Established": "#2E86AB", "Niche / slow": "#9AA5B1"}
st.markdown(f"<style>{(Path(__file__).parent / 'assets' / 'theme.css').read_text()}</style>", unsafe_allow_html=True)


@st.cache_data
def load(db_mtime):
    """`db_mtime` is the cache key: when an auto-refresh swaps in a new database file, the app reloads by itself."""
    con = duckdb.connect(str(DB_PATH), read_only=True)
    d = {t: con.execute(f"SELECT * FROM {t}").df() for t in
         ["counts", "scores", "forecast", "backtest", "whitespace_scores", "countries", "docs"]}
    opt_tables = ("ytd", "updates", "pipeline", "ta_grid", "countries_prev",
                  "bio_targets", "preprints", "pipeline_terminated", "derisk_disease", "cdx_readiness", "doc_roles")
    for opt in opt_tables:  # absent until first collected / enriched
        try:
            d[opt] = con.execute(f"SELECT * FROM {opt}").df()
        except duckdb.CatalogException:
            d[opt] = pd.DataFrame()
    d["meta"] = dict(con.execute("SELECT key, value FROM meta").fetchall())
    con.close()
    return d


@st.cache_data
def cached_doc_roles(docs_df):
    return bio.classify_docs_roles(docs_df)


@st.cache_resource
def start_scheduler():
    """Background thread: refresh the data every RADAR_REFRESH_HOURS (default 24) while the app is running."""
    def loop():
        while True:
            try:
                hours = float(os.environ.get("RADAR_REFRESH_HOURS", "24"))
                if hours > 0 and refresh.age_hours() > hours and not refresh.is_running():
                    subprocess.run([sys.executable, str(ROOT / "src" / "refresh.py")], cwd=str(ROOT),
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except Exception:
                pass
            time.sleep(1800)
    threading.Thread(target=loop, daemon=True, name="radar-refresh").start()
    return True


start_scheduler()

try:
    D = load(DB_PATH.stat().st_mtime)
except Exception as e:
    st.error(f"No model output found ({type(e).__name__}). Run collect.py, build_corpus.py and model.py first.")
    st.stop()

counts, fc, ws, ctry, docs = D["counts"], D["forecast"], D["whitespace_scores"], D["countries"], D["docs"]
base = D["scores"].set_index("area_id")
names = base["name"].to_dict()

# ------------------------------------------------------------------ sidebar
st.sidebar.title("🎯 Biomarker Radar")


def open_chat():
    st.session_state["page"] = "Ask the Radar"     # callback: runs before the rerun, so it may set the radio's key


def goto(target):
    st.session_state["page"] = target


NAV = {"Overview": "Home", "Key insights": "Insights", "Rankings": "Rankings", "Pipeline": "Pipeline",
       "Targets & Bio": "Targets & Bio", "Therapeutic areas": "Therapy areas", "Area explorer": "Explorer",
       "Compare areas": "Compare", "Global activity": "Global", "White space": "Gaps", "Ask the Radar": "Chat"}
_b, _sp, _c = st.columns([4, 4, 2], vertical_alignment="center")
_b.markdown("<div class='brand'><span class='mark'>⬡</span><div>BIOMARKER RADAR<small>Open-data biomarker "
            "intelligence</small></div></div>", unsafe_allow_html=True)
_c.button("Ask the Radar", on_click=open_chat, type="primary", key="hdr_chat", width="stretch")
page = st.radio("Navigate", list(NAV), key="page", horizontal=True, format_func=NAV.get, label_visibility="collapsed")
st.markdown("<div class='navline'></div>", unsafe_allow_html=True)
st.sidebar.markdown("### ⚙️ Settings")
include_all = st.sidebar.checkbox("Include 2 overlapping areas (17 instead of 15)", value=False,
                                  help="The problem statement asks for 10-15 areas. Liquid biopsy and companion "
                                       "diagnostics overlap heavily with ctDNA and immunotherapy markers.")
with st.sidebar.expander("Scoring weights (live)"):
    mw = {k: st.slider(k.replace("_", " "), 0, 100, int(v * 100), key="m" + k) / 100 for k, v in MOMENTUM_W.items()}
    xw = {k: st.slider(k.replace("_", " "), 0, 100, int(v * 100), key="x" + k) / 100 for k, v in MATURITY_W.items()}
    pw = {k: st.slider("potential: " + k.replace("_", " "), 0, 100, int(v * 100), key="p" + k) / 100
          for k, v in POTENTIAL_W.items()}
    st.caption("Scores are recomputed instantly. Stability figures apply to default weights only.")
api_key = st.sidebar.text_input("LLM API key (optional): Grok (xai-…) or Claude (sk-ant-…)", type="password",
                                help="Enables written answers in 'Ask the Radar'. Kept in this session only. "
                                     "Safer: set XAI_API_KEY on the server instead of typing it here.")
last = D["meta"].get("last_refresh") or D["meta"].get("collected_at", "?")
st.sidebar.divider()
if refresh.is_running():
    st.sidebar.info("🔄 Updating from ClinicalTrials.gov & PubMed… the app reloads itself when done.")
else:
    st.sidebar.caption(f"📚 Literature last updated **{last}** · auto-refresh every "
                       f"{os.environ.get('RADAR_REFRESH_HOURS', '24')} h")
    c_ref1, c_ref2 = st.sidebar.columns(2)
    if c_ref1.button("Refresh data"):
        subprocess.Popen([sys.executable, str(ROOT / "src" / "refresh.py")], cwd=str(ROOT),
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        st.sidebar.success("Full update started.")
    if c_ref2.button("Sync Bio & CDx"):
        subprocess.Popen([sys.executable, str(ROOT / "src" / "enrich.py")], cwd=str(ROOT),
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        st.sidebar.success("Bio/CDx sync started (~30s). Reload shortly.")

base_f = base if include_all else base[~base.index.isin(SECONDARY)]   # percentiles are computed within the shown set
S = add_potential(score(base_f, mw, xw), pw)
S["label"] = label(S)
S["rank"] = S.momentum.rank(ascending=False, method="first").astype(int)
default_w = (all(abs(mw[k] - MOMENTUM_W[k]) < 1e-9 for k in mw) and all(abs(xw[k] - MATURITY_W[k]) < 1e-9 for k in xw)
             and all(abs(pw[k] - POTENTIAL_W[k]) < 1e-9 for k in pw))

keep = set(S.index)                      # restrict every table to the areas being shown


def _f(df):
    return df[df.area_id.isin(keep)] if len(df) and "area_id" in df.columns else df


counts, fc, ws, ctry, docs = map(_f, (counts, fc, ws, ctry, docs))
for _k in ("pipeline", "ta_grid", "countries_prev", "updates", "ytd", "backtest",
           "bio_targets", "preprints", "pipeline_terminated", "cdx_readiness", "doc_roles"):
    D[_k] = _f(D[_k])
names = {k: v for k, v in names.items() if k in keep}

with st.sidebar.expander("📌 Watchlist alerts"):
    watched = st.multiselect("Follow biomarker areas", list(names),
                             default=[a for a in ("neuro_blood", "prs") if a in names],
                             format_func=names.get, key="watchlist")
    upd_sb = D["updates"]
    if len(upd_sb) and watched:
        latest_ts = upd_sb.ts.max()
        hits_w = upd_sb[(upd_sb.ts == latest_ts) & (upd_sb.area_id.isin(watched))]
        st.caption(f"Latest sync ({latest_ts}): **{len(hits_w)}** new records in watched areas.")
        for _, r_w in hits_w.head(4).iterrows():
            st.markdown(f"- `{names.get(r_w.area_id, r_w.area_id)}`: {r_w.ref}")
    elif watched:
        st.caption("Watching " + ", ".join(names[w] for w in watched))

bio_targets_df = D["bio_targets"] if len(D["bio_targets"]) else _f(bio.baseline_bio_targets())
cdx_df = D["cdx_readiness"] if len(D["cdx_readiness"]) else _f(bio.baseline_cdx_readiness())
doc_roles_df = D["doc_roles"] if len(D["doc_roles"]) else cached_doc_roles(docs)
cdx_map = cdx_df.set_index("area_id")["cdx_tier"].to_dict() if len(cdx_df) else {}
TAS = therapeutic_scores(S, D["ta_grid"]) if len(D["ta_grid"]) else pd.DataFrame()
THM = theme_scores(S)
PHASE_NAME = {"PHASE1": "Phase 1", "PHASE2": "Phase 2", "PHASE3": "Phase 3"}
STATUS_NAME = {"RECRUITING": "Recruiting", "ACTIVE_NOT_RECRUITING": "Active, not recruiting",
               "NOT_YET_RECRUITING": "Not yet recruiting", "COMPLETED": "Completed"}


def tag(lbl):
    return f"<span class='tag' style='background:{COL[lbl]}'>{lbl}</span>"


SHORT = {"ctdna_mrd": "ctDNA / MRD", "liquid_biopsy": "Liquid biopsy", "neuro_blood": "Neuro blood markers",
         "immuno_response": "Immunotherapy response", "cgt_markers": "Cell & gene therapy", "microbiome": "Microbiome",
         "pgx": "Pharmacogenomics", "germline": "Germline risk", "ai_imaging": "AI pathology / radiomics",
         "multiomics": "Multi-omics panels", "cardio": "Cardiovascular", "companion_dx": "Companion diagnostics",
         "autoimmune": "Autoimmune / inflammatory", "epigenetic": "Epigenetic / methylation",
         "digital_bm": "Digital biomarkers", "wes_wgs": "Exome / genome seq.", "prs": "Polygenic risk scores"}


def quadrant_chart(S, W=1040, H=540):
    """Momentum vs maturity bubbles with short labels placed greedily so they do not collide.
    Placement works in approximate pixel space (W x H plot area); good at desktop widths."""
    X0, X1, Y0, Y1 = -4, 104, max(0, S.momentum.min() - 8), min(100, S.momentum.max() + 8)
    px_x = lambda v: (v - X0) / (X1 - X0) * W
    px_y = lambda v: (v - Y0) / (Y1 - Y0) * H
    vol = S.trials_last5.clip(lower=1)
    diam = 12 + 20 * np.sqrt(vol / vol.max())                    # 12-32 px bubbles
    pts = {a: (px_x(S.loc[a, "maturity"]), px_y(S.loc[a, "momentum"]), diam[a] / 2) for a in S.index}
    boxes = [(x - r, y - r, x + r, y + r) for x, y, r in pts.values()]   # bubbles are obstacles too

    def overlap(b):
        return sum(max(0, min(b[2], o[2]) - max(b[0], o[0])) * max(0, min(b[3], o[3]) - max(b[1], o[1])) for o in boxes)

    pos = {}
    for a in S.sort_values("trials_last5", ascending=False).index:  # big bubbles choose first
        x, y, r = pts[a]
        w, h, g = 6.4 * len(SHORT.get(a, a)) + 4, 14, 3
        cands = {"top center": (x - w / 2, y + r + g, x + w / 2, y + r + g + h),
                 "bottom center": (x - w / 2, y - r - g - h, x + w / 2, y - r - g),
                 "middle right": (x + r + g, y - h / 2, x + r + g + w, y + h / 2),
                 "middle left": (x - r - g - w, y - h / 2, x - r - g, y + h / 2),
                 "top right": (x + r * .7, y + r * .7, x + r * .7 + w, y + r * .7 + h),
                 "top left": (x - r * .7 - w, y + r * .7, x - r * .7, y + r * .7 + h),
                 "bottom right": (x + r * .7, y - r * .7 - h, x + r * .7 + w, y - r * .7),
                 "bottom left": (x - r * .7 - w, y - r * .7 - h, x - r * .7, y - r * .7)}

        def cost(item):  # overlapping area with placed labels/bubbles, plus a penalty for leaving the plot
            b = item[1]
            outside = max(0, -b[0]) + max(0, b[2] - W) + max(0, -b[1]) + max(0, b[3] - H)
            return overlap(b) + outside * 50
        best = min(cands.items(), key=cost)  # ties keep the candidate order (top centre preferred)
        pos[a] = best[0]
        boxes.append(best[1])

    fig = go.Figure()
    for lbl in ["Emerging", "Growing", "Established", "Niche / slow"]:
        d = S[S.label == lbl]
        if not len(d):
            continue
        fig.add_trace(go.Scatter(
            x=d.maturity, y=d.momentum, mode="markers+text", name=lbl,
            text=[SHORT.get(a, a) for a in d.index], textposition=[pos[a] for a in d.index],
            textfont=dict(size=11, color="#D5E2EE"),
            marker=dict(size=diam[d.index], sizemode="diameter", color=COL[lbl], opacity=.85,
                        line=dict(width=1.5, color="rgba(255,255,255,.55)")),
            customdata=np.stack([d.name, d.trials_last5, d.potential], axis=-1),
            hovertemplate="<b>%{customdata[0]}</b><br>" + lbl + "<br>Momentum %{y:.0f} · Maturity %{x:.0f}"
                          "<br>Innovation potential %{customdata[2]:.0f}<br>Trials (5y) %{customdata[1]:,}<extra></extra>"))
    for xx, yy, t, anchor in [(X0 + 1, Y1 - 1, "EMERGING", "left"), (X1 - 1, Y1 - 1, "GROWING", "right"),
                              (X1 - 1, Y0 + 1, "ESTABLISHED", "right"), (X0 + 1, Y0 + 1, "NICHE / SLOW", "left")]:
        fig.add_annotation(x=xx, y=yy, text=t, showarrow=False, xanchor=anchor,
                           yanchor="top" if yy > 50 else "bottom",
                           font=dict(size=11, color="rgba(160,185,205,.45)"))
    fig.add_hline(y=50, line_dash="dot", line_color="rgba(160,185,205,.35)")
    fig.add_vline(x=50, line_dash="dot", line_color="rgba(160,185,205,.35)")
    fig.update_layout(height=H + 80, margin=dict(l=10, r=10, t=40, b=10),
                      xaxis=dict(range=[X0, X1], title="Maturity: closer to the clinic →", showgrid=False, zeroline=False),
                      yaxis=dict(range=[Y0, Y1], title="Momentum: accelerating →", gridcolor="rgba(160,185,205,.08)",
                                 zeroline=False),
                      legend=dict(orientation="h", y=1.06, x=0, title_text=""),
                      hoverlabel=dict(bgcolor="#0B1524", bordercolor="#1FB5C9", font_size=12),
                      paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)")
    return fig


def bio_network_chart(bt_df, names):
    """3-layer bipartite/tripartite graph: Biomarker Area -> Target Gene -> Top Disease / Modality."""
    sub = bt_df.head(36).copy()
    areas = list(dict.fromkeys(sub.area_id))
    genes = list(dict.fromkeys(sub.gene_symbol))
    diseases = list(dict.fromkeys(sub.top_disease))
    pos = {}
    for i, a in enumerate(areas):
        pos[("area", a)] = (0.0, 1.0 - (i + 0.5) / max(len(areas), 1))
    for i, g in enumerate(genes):
        pos[("gene", g)] = (0.5, 1.0 - (i + 0.5) / max(len(genes), 1))
    for i, d in enumerate(diseases):
        pos[("dis", d)] = (1.0, 1.0 - (i + 0.5) / max(len(diseases), 1))

    ex, ey = [], []
    for _, r in sub.iterrows():
        x0, y0 = pos[("area", r.area_id)]
        x1, y1 = pos[("gene", r.gene_symbol)]
        x2, y2 = pos[("dis", r.top_disease)]
        ex += [x0, x1, None, x1, x2, None]
        ey += [y0, y1, None, y1, y2, None]

    fig = go.Figure()
    fig.add_trace(go.Scatter(x=ex, y=ey, mode="lines", line=dict(width=1, color="rgba(120,200,220,0.22)"),
                             hoverinfo="skip", showlegend=False))

    def add_nodes(kind, items, label_fn, color, textpos, size, name):
        xs = [pos[(kind, k)][0] for k in items]
        ys = [pos[(kind, k)][1] for k in items]
        fig.add_trace(go.Scatter(
            x=xs, y=ys, mode="markers+text", name=name,
            text=[label_fn(k) for k in items], textposition=textpos,
            textfont=dict(size=10.5, color="#D5E2EE"),
            marker=dict(size=size, color=color, line=dict(width=1, color="#04080F")),
            hoverinfo="text",
        ))

    add_nodes("area", areas, lambda a: SHORT.get(a, names.get(a, a)), "#1FB5C9", "middle left", 13, "Biomarker area")
    add_nodes("gene", genes, lambda g: g, "#F3A712", "top center", 11, "Target gene (Open Targets)")
    add_nodes("dis", diseases, lambda d: d[:28] + ("…" if len(d) > 28 else ""), "#E4572E", "middle right", 12, "Linked disease")
    fig.update_layout(
        height=max(460, 22 * max(len(areas), len(genes), len(diseases))),
        margin=dict(l=145, r=175, t=35, b=10),
        xaxis=dict(range=[-0.38, 1.42], showgrid=False, zeroline=False, showticklabels=False),
        yaxis=dict(range=[-0.04, 1.04], showgrid=False, zeroline=False, showticklabels=False),
        legend=dict(orientation="h", y=1.04, x=0),
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
    )
    return fig


# ------------------------------------------------------------------ overview
if page == "Overview":
    st.markdown(f"""<div class='hero'>
      <div class='eyebrow'>OPEN DATA · CLINICALTRIALS.GOV + PUBMED · UPDATED DAILY</div>
      <h2>Where is biomarker innovation moving?</h2>
      <div class='script'>Find the signal.</div>
      <div class='sub'>{len(S)} emerging clinical biomarker areas, scored on momentum, maturity and innovation
      potential, with their development pipelines, global trial activity and the therapeutic areas set to lead.</div>
    </div>""", unsafe_allow_html=True)
    _, h1, h2, _ = st.columns([3, 1.6, 1.4, 3])
    h1.button("Explore the rankings  →", on_click=goto, args=("Rankings",), type="primary", width="stretch", key="hero_rank")
    h2.button("Ask the Radar", on_click=open_chat, width="stretch", key="hero_chat")
    st.markdown("<div class='scrollcue'>SCROLL TO DIVE IN</div>", unsafe_allow_html=True)
    c = st.columns(4)
    c[0].metric("Biomarker areas", len(S))
    c[1].metric("Trials analysed", f"{int(counts[counts.metric == 'trials_total'].value.sum()):,}")
    c[2].metric("Papers counted", f"{int(counts[counts.metric == 'pubs'].value.sum()):,}")
    c[3].metric("Evidence records indexed", f"{len(docs):,}")
    upd = D["updates"]
    if len(upd):
        st.success(f"🆕 Last update ({upd.ts.max()}): {int((upd.ts == upd.ts.max()).sum())} new papers/trials "
                   "added to the evidence base. Ask the chatbot “What is new since the last update?”")


    em = S[S.label == "Emerging"].sort_values("momentum", ascending=False)
    cand = ws[ws.candidate].sort_values("gap", ascending=False).head(1)
    st.subheader("Headline findings")
    st.markdown(f"- **Emerging now:** " + ", ".join(f"**{n}**" for n in em.name.head(4)) + ".")
    st.markdown(f"- **Highest potential to drive innovation:** " +
                ", ".join(f"**{n}**" for n in S.sort_values("potential", ascending=False).name.head(3)) + ".")
    if len(TAS):
        st.markdown("- **Therapeutic areas likely to lead:** " + ", ".join(f"**{t}**" for t in TAS.index[:3]) +
                    f" (of {len(TAS)} tracked); fastest growing: **{TAS.growth.idxmax()}**.")
    if len(cand):
        r = cand.iloc[0]
        st.markdown(f"- **Largest literature-over-trials gap:** {names[r.area_id]} in {r.disease} "
                    f"({int(r.pubs)} papers vs {int(r.trials)} trials, {WS_FROM}–{WS_TO}), a lead worth investigating.")
    tc = tools.country_activity(top_n=3)
    st.markdown("- **Most active countries (trial locations):** " + ", ".join(f"{x['country']} ({x['trials']:,})" for x in tc) + ".")

    st.subheader("Momentum versus maturity")
    st.plotly_chart(quadrant_chart(S), width="stretch", config={"displayModeBar": False})
    st.caption("Bubble size = trials in the last 5 years. Hover a bubble for details.")

    if len(TAS):
        st.subheader("Which therapeutic areas will lead biomarker innovation?")
        st.plotly_chart(px.bar(TAS.reset_index(), x="score", y="ta", orientation="h", color="growth",
                               color_continuous_scale="Oranges",
                               labels={"score": "leadership score (0–100)", "ta": "", "growth": "growth"}).update_layout(
            yaxis=dict(autorange="reversed"), height=420), width="stretch")
        st.caption("Leadership score = momentum-weighted trial exposure 40% · growth vs the previous 5 years 40% · "
                   "breadth across biomarker areas 20%. Open **Therapeutic areas** for details.")

    st.subheader("Themes from the problem statement")
    st.dataframe(THM.reset_index().rename(columns={"theme": "Theme", "areas": "Areas", "momentum": "Avg momentum",
                                                   "potential": "Avg potential", "trials_last5": "Trials (5y)",
                                                   "top_area": "Lead area"}).assign(
        **{"Lead area": lambda d: d["Lead area"].map(names)}).round(1), hide_index=True, width="stretch")

# ------------------------------------------------------------------ key insights
elif page == "Key insights":
    st.header("Key insights")
    st.caption("Generated from the current data; they update with every refresh. Each insight shows the numbers behind it.")
    ins = []
    top = S.sort_values("potential", ascending=False).iloc[0]
    ins.append(("🚀 Highest potential to drive innovation",
                f"**{top['name']}** scores {top.potential:.0f}/100 (momentum {top.momentum:.0f}, {top.label}). "
                f"It combines {int(top.late_live)} live Phase 3 trials, {top.industry_share:.0%} industry sponsorship and "
                f"activity in {top.geo_breadth * 16:.0f} of 16 tracked countries."))
    em = S[S.label == "Emerging"].sort_values("momentum", ascending=False)
    if len(em):
        ins.append(("🌱 Emerging areas to watch", "; ".join(f"**{r['name']}** (momentum {r.momentum:.0f}, "
                    f"{int(r.trials_last5):,} trials)" for _, r in em.head(4).iterrows()) +
                    ". High momentum, low maturity: early, fast-moving, not yet validated."))
    if len(TAS):
        lead, fast = TAS.iloc[0], TAS.growth.idxmax()
        mult = TAS.loc[fast, "trials_now"] / max(TAS.loc[fast, "trials_prev"], 1)
        ins.append(("🏥 Therapeutic areas likely to lead",
                    f"**{TAS.index[0]}** ranks first on the leadership score (momentum-weighted exposure, growth and "
                    f"breadth); **{fast}** is growing fastest ({mult:.1f}× the {PREV_FROM}–{PREV_TO} level). "
                    f"**{TAS.trials_now.idxmax()}** remains the largest by volume ({int(TAS.trials_now.max()):,} trials in "
                    f"{WS_FROM}–{WS_TO}). Next on the score: {', '.join(TAS.index[1:3])}."))
    big = S.sort_values("late_live", ascending=False).iloc[0]
    prog = S[S.trials_last5 >= 100].sort_values("progression", ascending=False).iloc[0]
    ins.append(("🧭 Pipeline depth",
                f"**{big['name']}** has the largest live late-stage pipeline ({int(big.late_live)} Phase 3 trials recruiting or active). "
                f"**{prog['name']}** shows the strongest early-to-late progression (Phase 3 starts are {prog.progression:.1f}× "
                f"the Phase 2 starts of the earlier period)."))
    cp = D["countries_prev"]
    if len(cp):
        def tot(df, c): return int(df[df.country == c].trials.sum())
        cn, us, cn0, us0 = tot(ctry, "China"), tot(ctry, "United States"), tot(cp, "China"), tot(cp, "United States")
        nw = lambda df: df[~df.country.isin(WEST)].trials.sum() / max(df.trials.sum(), 1)
        ins.append(("🌍 Geography is shifting",
                    f"China now hosts **{cn / max(us, 1):.0%}** as many biomarker trial sites as the US (was "
                    f"{cn0 / max(us0, 1):.0%} in {PREV_FROM}–{PREV_TO}). Share of trial activity outside the US, Canada and "
                    f"Western Europe: **{nw(ctry):.0%}** (was {nw(cp):.0%})."))
    hi, lo = S.sort_values("industry_share").iloc[-1], S.sort_values("industry_share").iloc[0]
    ins.append(("🏭 Industry versus academia",
                f"Industry sponsors {hi.industry_share:.0%} of **{hi['name']}** trials but only {lo.industry_share:.0%} of "
                f"**{lo['name']}**. Low industry share means the field is academic-led and may still be pre-commercial."))
    med = S.evidence_signal.median()
    hype = S[(S.momentum >= 70) & (S.evidence_signal < med)]
    quiet = S[(S.momentum < 40) & (S.maturity > 60)]
    ins.append(("⚖️ Hype versus evidence",
                (f"High momentum but weaker-than-median study designs: {', '.join(hype['name'])}. " if len(hype) else "") +
                (f"Quietly mature (slow growth, strong pipeline): {', '.join(quiet['name'])}." if len(quiet) else "") or
                "No area stands out on this measure."))
    ins.append(("🧬 Themes from the statement",
                "; ".join(f"**{t}** momentum {r.momentum:.0f}" for t, r in THM.iterrows()) +
                f". Strongest: **{THM.index[0]}**."))
    g = S.sort_values("forecast_growth", ascending=False).iloc[0]
    now = int(counts[(counts.area_id == g.name) & (counts.metric == "trials_total") & (counts.year == LAST_YEAR)].value.sum())
    ins.append(("📈 Forecast leader",
                f"**{g['name']}** is projected to grow from {now} new trials in {LAST_YEAR} to about {g.forecast_2030:.0f} "
                f"per year by 2030 (a rough trend, not a precise prediction; see the backtest)."))
    cand = ws[ws.candidate].sort_values("gap", ascending=False)
    if len(cand):
        r = cand.iloc[0]
        ins.append(("🔎 Research white space",
                    f"**{names[r.area_id]}** in **{r.disease}**: {int(r.pubs)} papers against only {int(r.trials)} trials "
                    f"({WS_FROM}–{WS_TO}), a lead for new studies."))
    cols = st.columns(2)
    for i, (title, body) in enumerate(ins):
        with cols[i % 2].container(border=True):
            st.markdown(f"#### {title}")
            st.markdown(body)
    md = "# Biomarker Radar: key insights\n\n" + "\n\n".join(f"## {t}\n{b}" for t, b in ins) + \
         "\n\nCounts-based research-support output; not clinical advice.\n"
    st.download_button("Download insights (Markdown)", md, "biomarker_insights.md", "text/markdown")

# ------------------------------------------------------------------ pipeline
elif page == "Pipeline":
    st.header("Development pipeline")
    pipe = D["pipeline"]
    if not len(pipe):
        st.warning("Pipeline data not collected yet. Run the refresh.")
        st.stop()
    st.caption(f"Trials that started {WS_FROM}–{WS_TO}, by phase and current status. Terminated, withdrawn and "
               "unknown-status trials are not shown.")
    ph = pipe.groupby(["area_id", "phase"], as_index=False).trials.sum()
    ph["Area"], ph["Phase"] = ph.area_id.map(names), ph.phase.map(PHASE_NAME)
    order = ph[ph.phase == "PHASE3"].sort_values("trials", ascending=False).Area.tolist()
    st.plotly_chart(px.bar(ph, y="Area", x="trials", color="Phase", orientation="h", barmode="stack",
                           category_orders={"Area": order[::-1]}, title="Pipeline by phase").update_layout(height=520),
                    width="stretch")
    tab = S[["name", "label", "late_live", "live_share", "progression", "trials_last5"]].copy()
    tab["live_share"] *= 100
    st.subheader("Pipeline health")
    st.dataframe(tab.sort_values("late_live", ascending=False).reset_index(drop=True), hide_index=True, width="stretch",
                 column_config={"name": "Area", "label": "Label",
                                "late_live": st.column_config.NumberColumn("Live Phase 3 trials", help="Phase 3 trials recruiting, active or not yet recruiting"),
                                "live_share": st.column_config.NumberColumn("Live share", format="%.0f%%", help="Share of trials that are still recruiting, active or about to start"),
                                "progression": st.column_config.NumberColumn("Progression ×", format="%.1f", help="Phase 3 starts now divided by Phase 2 starts in the previous 5 years"),
                                "trials_last5": "Trials (5y)"})
    aid = st.selectbox("Area detail", list(names), format_func=names.get, key="pipe_area")
    p = pipe[pipe.area_id == aid].copy()
    p["Phase"], p["Status"] = p.phase.map(PHASE_NAME), p.status.map(STATUS_NAME)
    l, r = st.columns(2)
    tot = p.groupby("Phase", as_index=False).trials.sum()
    l.plotly_chart(go.Figure(go.Funnel(y=tot.Phase, x=tot.trials, textinfo="value+percent initial")).update_layout(
        title="Phase funnel", height=330), width="stretch")
    r.plotly_chart(px.bar(p, x="Phase", y="trials", color="Status", title="Status within each phase").update_layout(height=330),
                   width="stretch")
    st.caption("Progression × is a proxy for conversion, not a measured transition rate: it compares Phase 3 starts now "
               "with Phase 2 starts in the previous five years.")

    # --- Biomarker De-risking & Trial Attrition ---
    st.subheader("Biomarker de-risking & trial attrition (Phase 2/3)")
    dr = D["derisk_disease"]
    pt = D["pipeline_terminated"]
    if len(dr):
        avg_lift = dr.derisk_lift_pp.mean()
        st.caption(f"Compares Phase 2/3 termination/withdrawal rates (2016–{WS_TO}) for biomarker-mentioned vs. "
                   f"unstratified trials across {len(dr)} diseases (positive = lower termination in biomarker cohort; "
                   f"negative often reflects refractory oncology populations). Mean diff: **{avg_lift:+.1f} pp**.")
        dr_m = dr.melt(id_vars="disease", value_vars=["stratified_term_pct", "unstratified_term_pct"],
                       var_name="Cohort", value_name="Termination %")
        dr_m["Cohort"] = dr_m.Cohort.map({"stratified_term_pct": "Biomarker-mentioned",
                                          "unstratified_term_pct": "Unstratified"})
        st.plotly_chart(px.bar(dr_m, x="disease", y="Termination %", color="Cohort", barmode="group",
                               color_discrete_map={"Biomarker-mentioned": "#1FB5C9", "Unstratified": "#E4572E"},
                               title="Phase 2/3 termination rate: biomarker-mentioned vs. unstratified").update_layout(
            height=360, paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)"), width="stretch")
        st.dataframe(dr[["disease", "stratified_completed", "stratified_terminated", "stratified_term_pct",
                         "unstratified_term_pct", "derisk_lift_pp"]].rename(columns={
            "disease": "Disease", "stratified_completed": "Biomarker completed",
            "stratified_terminated": "Biomarker terminated", "stratified_term_pct": "Biomarker term %",
            "unstratified_term_pct": "Unstratified term %", "derisk_lift_pp": "Attrition diff (pp)",
        }), hide_index=True, width="stretch")
    else:
        st.info("Click **Sync Bio & CDx** in the sidebar to pull live Phase 2/3 terminated vs. stratified attrition rates from ClinicalTrials.gov v2.")
    if len(pt):
        pt_sum = pt.groupby("area_id", as_index=False).trials.sum()
        pt_sum["Area"] = pt_sum.area_id.map(names)
        st.plotly_chart(px.bar(pt_sum.sort_values("trials", ascending=False), x="trials", y="Area", orientation="h",
                               title=f"Terminated & withdrawn trials ({WS_FROM}–{WS_TO})").update_layout(
            height=400, paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)"), width="stretch")

# ------------------------------------------------------------------ targets & bioinformatics
elif page == "Targets & Bio":
    st.header("Bioinformatics, drug discovery & CDx readiness")
    st.caption("Connects biomarker areas to Open Targets gene-pathway-drug tractability, clinical biomarker roles, "
               "bioRxiv/medRxiv preprints, and FDA companion diagnostic readiness.")
    bt_all = bio_targets_df.copy()
    bt_all["Area"] = bt_all.area_id.map(names)
    prov = bt_all.provenance.iloc[0] if len(bt_all) else "Baseline"
    c = st.columns(4)
    c[0].metric("Anchored genes", bt_all.gene_symbol.nunique())
    c[1].metric("Clinical / approved drugs", int(bt_all.drop_duplicates("gene_symbol").drug_count.sum()))
    c[2].metric("FDA-cleared CDx/IVD areas", sum(1 for v in cdx_map.values() if v.startswith("FDA-Cleared")))
    pp_df = D["preprints"]
    c[3].metric("Preprints tracked (bioRxiv/medRxiv)",
                f"{int(pp_df.preprints_now.sum()):,}" if len(pp_df) else "Sync Bio & CDx",
                help=f"Source: {prov}")

    st.subheader("Gene – biomarker – disease network")
    net_scope = st.selectbox("Filter network by biomarker area", ["All areas"] + list(names),
                             format_func=lambda x: x if x == "All areas" else names[x], key="net_scope")
    net_df = bt_all if net_scope == "All areas" else bt_all[bt_all.area_id == net_scope]
    st.plotly_chart(bio_network_chart(net_df, names), width="stretch", config={"displayModeBar": False})

    st.subheader("Target tractability & drug discovery pipeline (Open Targets v4)")
    f1, f2 = st.columns(2)
    mod_filt = f1.selectbox("Filter by modality tractability", ["All", "Small molecule", "Antibody", "PROTAC"], key="mod_f")
    stage_filt = f2.selectbox("Filter by max drug stage", ["All", "APPROVAL", "PHASE_3", "PHASE_2"], key="stg_f")
    t_show = net_df.copy()
    if mod_filt == "Small molecule":
        t_show = t_show[t_show.sm_tractable]
    elif mod_filt == "Antibody":
        t_show = t_show[t_show.ab_tractable]
    elif mod_filt == "PROTAC":
        t_show = t_show[t_show.protac_tractable]
    if stage_filt != "All":
        t_show = t_show[t_show.max_drug_stage == stage_filt]
    st.dataframe(t_show[["gene_symbol", "Area", "ot_score", "top_pathway", "sm_tractable", "ab_tractable",
                         "protac_tractable", "max_drug_stage", "approved_drugs", "clinical_drugs"]].rename(columns={
        "gene_symbol": "Gene", "ot_score": "OT score", "top_pathway": "Reactome pathway",
        "sm_tractable": "SM", "ab_tractable": "AB", "protac_tractable": "PROTAC",
        "max_drug_stage": "Max stage", "approved_drugs": "Approved drugs", "clinical_drugs": "Clinical candidates",
    }).sort_values("OT score", ascending=False), hide_index=True, width="stretch")

    st.subheader("Clinical biomarker roles & named entities (from evidence corpus)")
    if len(doc_roles_df):
        rc = doc_roles_df.groupby(["area_id", "role"], as_index=False).size()
        rc["Area"] = rc.area_id.map(names)
        st.plotly_chart(px.bar(rc, y="Area", x="size", color="role", orientation="h", barmode="stack",
                               labels={"size": "Indexed records", "role": "Clinical role"},
                               title="How biomarkers are used across indexed abstracts & trials").update_layout(
            height=480, paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)"), width="stretch")

    st.subheader("FDA CDx / IVD readiness & preprint velocity")
    cdx_show = cdx_df.copy()
    cdx_show["Area"] = cdx_show.area_id.map(names)
    if len(pp_df):
        cdx_show = cdx_show.merge(pp_df[["area_id", "preprints_now", "preprint_growth"]], on="area_id", how="left")
        cols_cdx = ["Area", "cdx_tier", "fda_pma_hits", "preprints_now", "preprint_growth", "anchor_entities", "cdx_note"]
    else:
        cols_cdx = ["Area", "cdx_tier", "anchor_entities", "cdx_note"]
    st.dataframe(cdx_show[cols_cdx].rename(columns={
        "cdx_tier": "CDx readiness", "fda_pma_hits": "openFDA PMA", "preprints_now": "Preprints (5y)",
        "preprint_growth": "Preprint growth ×", "anchor_entities": "Named biomarkers", "cdx_note": "Regulatory notes",
    }), hide_index=True, width="stretch")

# ------------------------------------------------------------------ therapeutic areas
elif page == "Therapeutic areas":
    st.header("Therapeutic areas")
    if not len(TAS):
        st.warning("Therapeutic-area data not collected yet. Run the refresh.")
        st.stop()
    st.write("Which therapeutic areas will lead biomarker innovation? Ranked by momentum-weighted trial exposure (40%), "
             "growth versus the previous five years (40%) and breadth across biomarker areas (20%).")
    show = TAS.reset_index().rename(columns={"ta": "Therapeutic area"})
    show["Lead biomarker area"] = show.top_area.map(names)
    show["Growth ×"] = (show.trials_now / show.trials_prev.clip(lower=1)).round(2)
    st.dataframe(show[["rank", "Therapeutic area", "score", "trials_now", "trials_prev", "Growth ×", "pubs_now", "breadth",
                       "Lead biomarker area"]].round(1), hide_index=True, width="stretch", column_config={
        "rank": "#", "score": st.column_config.ProgressColumn("Leadership score", min_value=0, max_value=100, format="%.0f"),
        "trials_now": f"Trials {WS_FROM}–{WS_TO}", "trials_prev": f"Trials {PREV_FROM}–{PREV_TO}",
        "pubs_now": "Papers", "breadth": "Biomarker areas ≥20 trials"})
    grid = D["ta_grid"][D["ta_grid"].win == "now"].copy()
    grid["Area"] = grid.area_id.map(names)
    heat = grid.pivot(index="Area", columns="ta", values="trials")
    st.plotly_chart(px.imshow(np.log1p(heat), color_continuous_scale="YlOrRd", aspect="auto",
                              labels=dict(color="log(1+trials)", x="Therapeutic area"),
                              title="Where each biomarker area is being tested").update_layout(height=560),
                    width="stretch")
    sel = st.selectbox("Therapeutic area detail", list(TAS.index))
    d = D["ta_grid"][D["ta_grid"].ta == sel].copy()
    d["Area"], d["Period"] = d.area_id.map(names), d.win.map({"now": f"{WS_FROM}–{WS_TO}", "prev": f"{PREV_FROM}–{PREV_TO}"})
    top = d[d.win == "now"].sort_values("trials", ascending=False).head(8).Area.tolist()
    st.plotly_chart(px.bar(d[d.Area.isin(top)], x="Area", y="trials", color="Period", barmode="group",
                           title=f"{sel}: top biomarker areas, then and now").update_layout(height=380), width="stretch")
    st.caption("A trial matching two biomarker areas is counted in both, and therapeutic areas are matched on the trial's "
               "listed conditions, so figures are indicative rather than exact.")

# ------------------------------------------------------------------ rankings
elif page == "Rankings":
    st.header("Rankings")
    t = S.reset_index().sort_values("rank")
    t["stability"] = t.top5_freq if default_w else np.nan
    t["cdx_tier"] = t.area_id.map(cdx_map).fillna("Exploratory")
    show = t[["rank", "name", "label", "momentum", "maturity", "potential", "trials_last5", "pubs_last5",
              "evidence_signal", "cdx_tier", "forecast_2030", "stability"]]
    show = show.assign(evidence_signal=show.evidence_signal * 100)
    st.dataframe(show.round(2), hide_index=True, width="stretch", height=620, column_config={
        "name": "Area", "momentum": st.column_config.ProgressColumn("Momentum", min_value=0, max_value=100, format="%.0f"),
        "maturity": st.column_config.ProgressColumn("Maturity", min_value=0, max_value=100, format="%.0f"),
        "potential": st.column_config.ProgressColumn("Potential", min_value=0, max_value=100, format="%.0f",
                                                     help="Momentum, live late-stage pipeline, industry share, global breadth, progression"),
        "evidence_signal": st.column_config.NumberColumn("Strong-design", format="%.0f%%",
                                                         help="Share of recent papers that are RCTs, meta-analyses, validation or multicenter studies"),
        "cdx_tier": "CDx readiness",
        "forecast_2030": st.column_config.NumberColumn("2030 (fc)", format="%.0f"),
        "stability": st.column_config.ProgressColumn("Top-5 stab.", min_value=0, max_value=1, format="%.0f%%")})
    st.download_button("Download ranking (CSV)", show.to_csv(index=False), "biomarker_ranking.csv", "text/csv")

# ------------------------------------------------------------------ area explorer
elif page == "Area explorer":
    aid = st.selectbox("Biomarker area", list(names), format_func=names.get)
    st.session_state["last_area"] = aid                          # the chatbot defaults to this area
    r = S.loc[aid]
    st.markdown(f"## {names[aid]} {tag(r.label)}", unsafe_allow_html=True)
    a, b, c, d, e = st.columns(5)
    a.metric("Momentum", f"{r.momentum:.0f}"); b.metric("Maturity", f"{r.maturity:.0f}")
    c.metric(f"Trials {LAST_YEAR-4}–{LAST_YEAR}", f"{int(r.trials_last5):,}")
    d.metric("Strong-design papers", f"{r.evidence_signal:.0%}")
    e.metric("Forecast 2030", f"{r.forecast_2030:,.0f}/yr")
    bt_area = bio_targets_df[bio_targets_df.area_id == aid]
    if len(bt_area):
        st.caption(f"**FDA CDx status:** {cdx_map.get(aid, 'Exploratory')} · **Anchor genes:** " +
                   ", ".join(f"`{x.gene_symbol}` ({x.max_drug_stage})" for _, x in bt_area.head(5).iterrows()))

    s = counts[(counts.area_id == aid) & (counts.metric == "trials_total")].sort_values("year")
    f = fc[fc.area_id == aid].sort_values("year")
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=s.year, y=s.value, name="Actual", line=dict(color="#2E86AB", width=3)))
    fig.add_trace(go.Scatter(x=f.year, y=f.forecast, name="Forecast", line=dict(color="#E4572E", dash="dash")))
    fig.add_trace(go.Scatter(x=list(f.year) + list(f.year[::-1]), y=list(f.hi80) + list(f.lo80[::-1]), fill="toself",
                             line=dict(width=0), fillcolor="rgba(228,87,46,0.18)", name="80% interval", hoverinfo="skip"))
    fig.update_layout(title="New trials per start year", height=360, yaxis_title="trials")
    st.plotly_chart(fig, width="stretch")
    l, rr = st.columns(2)
    ph = counts[(counts.area_id == aid) & counts.metric.isin(["trials_p1", "trials_p2", "trials_p3"])].copy()
    ph["Phase"] = ph.metric.map({"trials_p1": "Phase 1", "trials_p2": "Phase 2", "trials_p3": "Phase 3"})
    l.plotly_chart(px.bar(ph, x="year", y="value", color="Phase", title="Pipeline stage mix", labels={"value": "trials"}),
                   width="stretch")
    p = counts[(counts.area_id == aid) & (counts.metric == "pubs")]
    rr.plotly_chart(px.area(p, x="year", y="value", title="PubMed publications per year", labels={"value": "papers"}),
                    width="stretch")

    yt = D["ytd"][D["ytd"].area_id == aid] if len(D["ytd"]) else D["ytd"]
    if len(yt):
        y = yt.set_index("metric")
        st.info(f"📅 **{int(yt.year.iloc[0])} so far** (as of {yt.as_of.iloc[0]}): "
                f"{int(y.loc['trials', 'value']):,} trials registered with a {int(yt.year.iloc[0])} start date · "
                f"{int(y.loc['pubs', 'value']):,} papers published. Partial year: not used in scoring.")
    newer = D["updates"][D["updates"].area_id == aid] if len(D["updates"]) else D["updates"]
    if len(newer):
        latest = newer[newer.ts == newer.ts.max()]
        st.success(f"🆕 {len(latest)} new record(s) added in the update of {newer.ts.max()}: " +
                   "; ".join(f"{x.ref}" for _, x in latest.head(6).iterrows()))

    st.subheader("Recent evidence")
    ev = docs[docs.area_id == aid].sort_values("year", ascending=False)
    for _, x in ev[ev.source == "trial"].head(3).iterrows():
        st.markdown(f"🧪 **{x.ref}** ({x.year}) — {x.title}")
    for _, x in ev[ev.source == "pubmed"].head(4).iterrows():
        st.markdown(f"📄 **{x.ref}** ({x.year}) — {x.title}")
    brief = (f"# {names[aid]}\nLabel: {r.label}. Momentum {r.momentum:.0f}/100, maturity {r.maturity:.0f}/100, "
             f"rank {int(r['rank'])}/{len(S)}.\nTrials {LAST_YEAR-4}-{LAST_YEAR}: {int(r.trials_last5)}; "
             f"forecast ~{r.forecast_2030:.0f} trials/yr by 2030.\n\n## Evidence\n" +
             "\n".join(f"- {x.ref} ({x.year}) {x.title}" for _, x in ev.head(8).iterrows()) +
             "\n\nCounts-based research-support output; not clinical advice.\n")
    st.download_button("Download area brief (Markdown)", brief, f"{aid}_brief.md", "text/markdown")
    st.info(f"ClinicalTrials.gov query: `{AREAS[aid]['ct']}`  \nPubMed query: `{AREAS[aid]['pm']}`")

# ------------------------------------------------------------------ compare
elif page == "Compare areas":
    st.header("Compare areas")
    pick = st.multiselect("Pick 2–4 areas", list(names), default=list(S.sort_values("rank").index[:3]),
                          format_func=names.get, max_selections=4)
    feats = {"trial_growth": "Trial growth", "forecast_growth": "Forecast growth", "pub_growth": "Publication growth",
             "persistence": "Persistence", "late_share": "Phase 3 share", "industry_share": "Industry share",
             "volume": "Trial volume", "evidence_signal": "Strong-design papers"}
    P = S[list(feats)].rank(pct=True) * 100
    fig = go.Figure()
    for a in pick:
        v = P.loc[a].tolist()
        fig.add_trace(go.Scatterpolar(r=v + v[:1], theta=list(feats.values()) + [list(feats.values())[0]],
                                      fill="toself", name=names[a], opacity=0.55))
    fig.update_layout(
        polar=dict(
            bgcolor="rgba(12, 22, 38, 0.72)",
            radialaxis=dict(range=[0, 100], showticklabels=True, gridcolor="rgba(160,185,205,0.20)",
                            tickfont=dict(color="#9FB3C8")),
            angularaxis=dict(gridcolor="rgba(160,185,205,0.20)", tickfont=dict(color="#E6EEF6")),
        ),
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)", height=560,
    )
    st.plotly_chart(fig, width="stretch")
    st.caption("Each axis is the area's percentile rank (0–100) among all areas on that feature.")

# ------------------------------------------------------------------ global
elif page == "Global activity":
    st.header("Global trial activity")
    opt = st.selectbox("Scope", ["All areas"] + list(names), format_func=lambda x: x if x == "All areas" else names[x])
    g = ctry if opt == "All areas" else ctry[ctry.area_id == opt]
    g = g.groupby("country", as_index=False).trials.sum().sort_values("trials", ascending=False)
    fig = px.choropleth(g, locations="country", locationmode="country names", color="trials",
                        color_continuous_scale="YlOrRd")
    fig.update_layout(
        height=480, margin=dict(l=0, r=0, t=10, b=0),
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        geo=dict(bgcolor="rgba(0,0,0,0)", lakecolor="#04080F", landcolor="#0E1A2B",
                 countrycolor="rgba(160,185,205,0.25)", showframe=False),
    )
    st.plotly_chart(fig, width="stretch")
    tot = g.trials.sum()
    c = st.columns(3)
    c[0].metric("Top country", g.iloc[0].country if len(g) else "–")
    non_west = g[~g.country.isin(["United States", "Canada", "France", "Germany", "United Kingdom", "Italy", "Spain",
                                  "Netherlands", "Denmark"])].trials.sum()
    c[1].metric("Share outside US / Canada / W. Europe", f"{non_west / tot:.0%}" if tot else "–")
    c[2].metric("Countries tracked", len(g))
    cp = D["countries_prev"]
    if len(cp):
        cp = (cp if opt == "All areas" else cp[cp.area_id == opt]).groupby("country", as_index=False).trials.sum()
        gg = g.merge(cp, on="country", suffixes=("_now", "_prev"))
        top12 = gg.sort_values("trials_now", ascending=False).head(12).melt(
            id_vars="country", value_vars=["trials_prev", "trials_now"], var_name="Period", value_name="trials")
        top12["Period"] = top12.Period.map({"trials_prev": f"{PREV_FROM}–{PREV_TO}", "trials_now": f"{WS_FROM}–{WS_TO}"})
        st.plotly_chart(px.bar(top12, x="country", y="trials", color="Period", barmode="group",
                               title="Top countries: then and now"), width="stretch")
        fast = gg[gg.trials_prev >= 20].assign(growth=lambda d: d.trials_now / d.trials_prev).sort_values(
            "growth", ascending=False).head(5)
        if len(fast):
            st.markdown("**Fastest-growing countries** (at least 20 trials in the earlier period): " +
                        ", ".join(f"{r.country} ({r.growth:.1f}×)" for r in fast.itertuples()))
    else:
        st.plotly_chart(px.bar(g.head(12), x="country", y="trials"), width="stretch")
    st.caption(f"Trials listing at least one site in the country, {WS_FROM}–{WS_TO}. Multi-country trials count "
               "once per country, and only the 16 countries in config are tracked.")

# ------------------------------------------------------------------ white space
elif page == "White space":
    st.header("White space")
    w = ws.copy(); w["area"] = w.area_id.map(names)
    st.write("Each cell is log(papers) − log(trials) for an area × disease pair, relative to the typical cell "
             f"({WS_FROM}–{WS_TO}). **Red = many papers, few trials.** Cells with under 30 papers are too sparse to flag.")
    heat = w.pivot(index="area", columns="disease", values="gap")
    st.plotly_chart(px.imshow(heat, color_continuous_scale="RdBu_r", zmin=-3, zmax=3, aspect="auto").update_layout(height=560),
                    width="stretch")
    cand = w[w.candidate].sort_values("gap", ascending=False)[["area_id", "area", "disease", "pubs", "trials", "gap"]].copy()
    cand["CDx readiness"] = cand.area_id.map(cdx_map).fillna("Exploratory")
    pp_df = D["preprints"]
    if len(pp_df):
        pp_map = pp_df.set_index("area_id")["preprints_now"].to_dict()
        cand["Preprints (5y)"] = cand.area_id.map(pp_map)
        cand_cols = ["area", "disease", "pubs", "trials", "Preprints (5y)", "CDx readiness", "gap"]
    else:
        cand_cols = ["area", "disease", "pubs", "trials", "CDx readiness", "gap"]
    st.subheader(f"Candidate research & CDx white space ({len(cand)})")
    st.dataframe(cand[cand_cols].round(2), hide_index=True, width="stretch")
    cdx_opp = cand[cand["CDx readiness"].str.contains("RUO|CLIA|Emerging", na=False)]
    if len(cdx_opp):
        st.info(f"💡 **Top CDx partnering lead:** **{cdx_opp.iloc[0].area}** in **{cdx_opp.iloc[0].disease}** "
                f"({int(cdx_opp.iloc[0].pubs)} papers, {int(cdx_opp.iloc[0].trials)} trials, status: `{cdx_opp.iloc[0]['CDx readiness']}`).")
    st.download_button("Download gaps (CSV)", cand[cand_cols].to_csv(index=False), "white_space_gaps.csv", "text/csv")
    st.caption("Leads to investigate, not proof that nothing is being done: keyword queries and registry coverage are imperfect.")

# ------------------------------------------------------------------ RAG chat & Strategy Copilot
elif page == "Ask the Radar":
    st.header("Ask the Radar & Strategy Copilot")
    tab_qa, tab_cop = st.tabs(["💬 Grounded Q&A", "🧭 Biomarker & Trial Strategy Copilot"])

    with tab_qa:
        st.caption("Grounded answers: retrieval over recent PubMed abstracts and trial records, combined with the "
                   "model's own scores. Every claim is tied to a numbered source.")
        opts = ["All areas"] + list(names)
        start = st.session_state.get("last_area", "All areas")      # follow the area the user was just exploring
        scope = st.selectbox("Focus on", opts, index=opts.index(start) if start in opts else 0,
                             format_func=lambda x: x if x == "All areas" else names[x])
        if "chat" not in st.session_state:
            st.session_state.chat = []

        SUGGEST = [
            ("Emerging areas?", "Which areas are emerging?"),
            ("Closest to clinic?", "Which area is closest to the clinic?"),
            ("Biggest gaps?", "Where are the biggest research gaps?"),
            ("What's new?", "What is new since the last update?"),
        ]
        picked = None
        cols = st.columns(len(SUGGEST) + 1)
        for col, (lbl, full_q) in zip(cols, SUGGEST):
            if col.button(lbl, key="sug_" + lbl, width="stretch"):
                picked = full_q
        if cols[-1].button("Clear chat", width="stretch"):
            st.session_state.chat = []
            st.rerun()

        def show_sources(srcs):
            with st.expander("Sources"):
                for s in srcs:
                    st.markdown(f"[{s['n']}] **{s['ref']}** ({s['year']}) — {s['title']}")

        for m in st.session_state.chat:
            with st.chat_message(m["role"]):
                st.markdown(m["content"])
                if m.get("sources"):
                    show_sources(m["sources"])

        q = st.chat_input("Ask about any biomarker area, e.g. 'How strong is the evidence for ctDNA?'") or picked
        if q:
            history = [{"role": m["role"], "content": m["content"]} for m in st.session_state.chat]
            st.session_state.chat.append({"role": "user", "content": q})
            with st.chat_message("user"):
                st.markdown(q)
            with st.chat_message("assistant"):
                upd = D["updates"]
                if re.search(r"\b(what'?s new|new since|newest|latest|recently added)\b", q.lower()) and len(upd):
                    latest = upd[upd.ts == upd.ts.max()]
                    if scope != "All areas":
                        latest = latest[latest.area_id == scope]
                    latest = latest.sort_values("year", ascending=False).head(8)
                    r = {"answer": f"**Added in the update of {upd.ts.max()}** "
                                   f"({len(upd[upd.ts == upd.ts.max()])} new records overall):\n\n" +
                                  ("\n".join(f"- [{i}] {names[x.area_id]}: {x.title}" for i, (_, x) in
                                             enumerate(latest.iterrows(), 1)) or "_Nothing new for this area._"),
                         "mode": "update log",
                         "sources": [{"n": i, "ref": x.ref, "year": x.year, "title": x.title}
                                     for i, (_, x) in enumerate(latest.iterrows(), 1)]}
                else:
                    with st.spinner("Retrieving evidence…"):
                        r = tools.ask(q, None if scope == "All areas" else scope, api_key or None, history)
                st.markdown(r["answer"])
                st.caption(f"Mode: {r['mode']}" + ("" if r["mode"].startswith(("claude", "grok", "update log")) else
                                                    " · add a Grok or Claude API key in the sidebar for written answers"))
                show_sources(r["sources"])
            st.session_state.chat.append({"role": "assistant", "content": r["answer"], "sources": r["sources"]})

    with tab_cop:
        st.caption("Generates an industry-ready Translational Biomarker & Eligibility Brief combining Open Targets "
                   "gene tractability, trial de-risking, FDA CDx readiness, and eligibility criteria for downstream clinical screening.")
        c1, c2 = st.columns(2)
        cp_area = c1.selectbox("Biomarker area", list(names), format_func=names.get, key="cp_area")
        cp_dis = c2.selectbox("Target disease", list(DISEASES), key="cp_dis")
        c3, c4 = st.columns(2)
        cp_phase = c3.selectbox("Planned trial phase", ["PHASE1", "PHASE2", "PHASE3"], index=1, key="cp_phase")
        cp_mod = c4.selectbox("Drug modality", ["Targeted / Small Molecule", "Monoclonal Antibody / ADC",
                                                "Cell & Gene Therapy", "siRNA / Oligonucleotide"], key="cp_mod")
        brief_data = tools.strategy_brief(cp_area, cp_dis, cp_phase, cp_mod)
        if "error" not in brief_data:
            m1, m2, m3, m4 = st.columns(4)
            m1.metric("Area momentum", f"{brief_data['momentum']:.0f}/100")
            m2.metric("Innovation potential", f"{brief_data['potential']:.0f}/100")
            m3.metric("CDx readiness", brief_data["cdx_tier"])
            dr_i = brief_data.get("derisk")
            m4.metric("Attrition diff (P2/3)", f"{dr_i['derisk_lift_pp']:+.1f} pp" if dr_i else "Sync Bio & CDx",
                      help="Unstratified minus biomarker-mentioned termination rate (+ = lower attrition in biomarker cohort)")

            st.markdown(f"**Anchored Open Targets genes:** {brief_data['genes']}")
            st.markdown(f"**Named biomarkers:** {', '.join(f'`{e}`' for e in brief_data['entities'])}")
            st.markdown(f"**Regulatory / CDx note:** {brief_data['cdx_note']}")
            if brief_data.get("whitespace"):
                wsi = brief_data["whitespace"]
                st.markdown(f"**Disease White Space (`{cp_dis}`):** {int(wsi['pubs'])} papers vs. {int(wsi['trials'])} trials "
                            f"(gap `{wsi['gap']:+.2f}`, candidate={bool(wsi['candidate'])})")
            st.markdown("**Ready-to-use Trial Eligibility Biomarker Snippet** *(feeds automated patient eligibility screening)*:")
            st.code(brief_data["eligibility_snippet"], language="text")
            if brief_data["top_countries"]:
                st.markdown("**Top recruiting geographies:** " +
                            ", ".join(f"{x['country']} ({x['trials']:,})" for x in brief_data["top_countries"]))
            with st.expander("Supporting PubMed / ClinicalTrials.gov evidence"):
                for ev in brief_data["evidence"]:
                    st.markdown(f"- **{ev['ref']}** ({ev['year']}) — {ev['title']}")

            md_brief = (
                f"# Translational Biomarker Strategy Brief\n"
                f"**Area:** {brief_data['area_name']} ({brief_data['label']})  \n"
                f"**Disease:** {cp_dis} · **Phase:** {cp_phase} · **Modality:** {cp_mod}\n\n"
                f"- **Scores:** Momentum {brief_data['momentum']}/100 · Maturity {brief_data['maturity']}/100 · Potential {brief_data['potential']}/100\n"
                f"- **Anchored Targets (Open Targets):** {brief_data['genes']}\n"
                f"- **FDA CDx Status:** {brief_data['cdx_tier']} — {brief_data['cdx_note']}\n"
                f"- **Suggested Eligibility Clause:** `{brief_data['eligibility_snippet']}`\n\n"
                f"## Evidence\n" +
                "\n".join(f"- {ev['ref']} ({ev['year']}): {ev['title']}" for ev in brief_data["evidence"]) + "\n"
            )
            st.download_button("Download Strategy Brief (Markdown)", md_brief,
                               f"strategy_{cp_area}_{cp_phase.lower()}.md", "text/markdown")

    st.caption("Research-support only. Check the cited records before relying on any statement.")

st.markdown("<div class='foot'>Biomarker Radar · research-support prototype built on public ClinicalTrials.gov and "
            "PubMed data · not clinical advice</div>", unsafe_allow_html=True)
