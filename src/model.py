"""Stage 2 - Analytics & model.

Reads yearly counts from DuckDB and produces, per biomarker area:
  1. a 5-year damped-trend forecast of new trials (with 80% interval)
  2. a rolling-origin backtest vs. a naive baseline (so the forecast's value is measured, not assumed)
  3. a Momentum score (is activity accelerating?) and a Maturity score (how close to the clinic?)
  4. a label: Emerging / Growing / Established / Niche
  5. a weight-sensitivity test (are the top-ranked areas stable if the weights change?)
  6. white-space scores for area x disease (publication-heavy but trial-light cells)

Usage: python src/model.py
"""
import warnings

import duckdb
import numpy as np
import pandas as pd
from statsmodels.tsa.holtwinters import ExponentialSmoothing

from config import AREAS, COUNTRIES, DB_PATH, LAST_YEAR, OUT_DIR, THEMES, YEARS

warnings.filterwarnings("ignore")
H = 5  # forecast horizon (years)

MOMENTUM_W = {"trial_growth": 0.30, "forecast_growth": 0.25, "pub_growth": 0.25, "persistence": 0.20}
MATURITY_W = {"late_share": 0.30, "volume": 0.30, "industry_share": 0.15, "evidence_signal": 0.25}
# "Potential to drive future innovation": momentum, a live late-stage pipeline, commercial pull (industry share),
# global breadth and early-to-late progression. Weights are a judgement call; the app lets you change them.
POTENTIAL_W = {"momentum": 0.30, "late_live": 0.20, "industry_share": 0.20, "geo_breadth": 0.15, "progression": 0.15}
WEST = {"United States", "Canada", "France", "Germany", "United Kingdom", "Italy", "Spain", "Netherlands", "Denmark"}
LIVE = ("RECRUITING", "ACTIVE_NOT_RECRUITING", "NOT_YET_RECRUITING")


# ----------------------------------------------------------------- forecasting
def forecast(series, h=H):
    """Damped-trend exponential smoothing on log1p(counts). Returns (mean, lo80, hi80)."""
    y = np.log1p(np.asarray(series, float))
    try:
        # damping fixed at 0.8: the auto-estimated value (~1) let growth run on almost undamped (e.g. 5x in 5 years)
        # and had a worse backtest error (0.279 vs 0.263). 0.8 was the best of {0.7, 0.8, 0.9, 0.95, auto}.
        fit = ExponentialSmoothing(y, trend="add", damped_trend=True,
                                   initialization_method="estimated").fit(damping_trend=0.8)
        f, sd = fit.forecast(h), float(np.std(fit.resid, ddof=1))
    except Exception:                                    # fall back to naive
        f, sd = np.repeat(y[-1], h), float(np.std(np.diff(y))) if len(y) > 2 else 0.2
    k = 1.2816 * sd * np.sqrt(np.arange(1, h + 1))      # 80% interval
    return np.expm1(f), np.expm1(f - k), np.expm1(f + k)


def smape(a, f):
    a, f = np.asarray(a, float), np.asarray(f, float)
    return float(np.mean(2 * np.abs(f - a) / (np.abs(a) + np.abs(f) + 1e-9)))


def backtest(wide, metric="trials_total", origins=range(2016, 2022), horizon=3):
    """Rolling origin: fit on data up to `origin`, predict the next `horizon` years."""
    rows = []
    for area in wide.index.get_level_values(0).unique():
        s = wide.loc[(area, metric)]
        for o in origins:
            train, test = s.loc[:o], s.loc[o + 1:o + horizon]
            if len(test) < horizon:
                continue
            m = forecast(train.values, horizon)[0]
            naive = np.repeat(train.values[-1], horizon)
            rows.append(dict(area_id=area, origin=o, model=smape(test.values, m),
                             naive=smape(test.values, naive)))
    return pd.DataFrame(rows)


# ----------------------------------------------------------------- features
def pct(s):
    return s.rank(pct=True)


def build_features(wide, evidence=None):
    """`evidence`: {area_id: share of recent PubMed papers with a stronger study design} from the RAG corpus."""
    evidence = evidence or {}
    recs = []
    for area in AREAS:
        t, p = wide.loc[(area, "trials_total")], wide.loc[(area, "pubs")]
        last5, prev5 = list(range(LAST_YEAR - 4, LAST_YEAR + 1)), list(range(LAST_YEAR - 9, LAST_YEAR - 4))
        last3 = list(range(LAST_YEAR - 2, LAST_YEAR + 1))
        fc = forecast(t.values)[0]
        sm = t.rolling(3, min_periods=1).mean()          # smooth before counting up-years
        ups = (sm.diff().dropna().iloc[-8:] > 0).mean()
        tot5 = max(t.loc[last5].sum(), 1)
        recs.append(dict(
            area_id=area, name=AREAS[area]["name"],
            trials_last5=int(t.loc[last5].sum()), pubs_last5=int(p.loc[last5].sum()),
            trial_growth=np.log((t.loc[last5].sum() + 1) / (t.loc[prev5].sum() + 1)),
            pub_growth=np.log((p.loc[last5].sum() + 1) / (p.loc[prev5].sum() + 1)),
            forecast_growth=np.log((fc[:3].mean() + 1) / (t.loc[last3].mean() + 1)),
            persistence=float(ups),
            late_share=wide.loc[(area, "trials_p3")].loc[last5].sum() / tot5,
            industry_share=wide.loc[(area, "trials_industry")].loc[last5].sum() / tot5,
            volume=np.log1p(tot5),
            evidence_signal=float(evidence.get(area, 0.0)),
            forecast_2030=float(fc[-1]),
        ))
    return pd.DataFrame(recs).set_index("area_id")


def extra_features(feat, wide, con):
    """Pipeline, progression and geography features (need the pipeline / countries tables from collect.py)."""
    last5, prev5 = list(range(LAST_YEAR - 4, LAST_YEAR + 1)), list(range(LAST_YEAR - 9, LAST_YEAR - 4))
    pipe = con.execute("SELECT * FROM pipeline").df()
    ctry = con.execute("SELECT * FROM countries").df()
    for a in feat.index:
        p = pipe[pipe.area_id == a]
        feat.loc[a, "late_live"] = float(p[(p.phase == "PHASE3") & p.status.isin(LIVE)].trials.sum())
        feat.loc[a, "live_share"] = p[p.status.isin(LIVE)].trials.sum() / max(p.trials.sum(), 1)
        # progression: late-phase starts now relative to mid-phase starts a window earlier (a conversion proxy)
        feat.loc[a, "progression"] = (wide.loc[(a, "trials_p3")].loc[last5].sum() + 1) / (wide.loc[(a, "trials_p2")].loc[prev5].sum() + 1)
        c = ctry[ctry.area_id == a]
        feat.loc[a, "geo_breadth"] = float((c.trials >= 5).sum() / len(COUNTRIES))
        feat.loc[a, "non_west_share"] = c[~c.country.isin(WEST)].trials.sum() / max(c.trials.sum(), 1)
    return feat


def add_potential(f, w=POTENTIAL_W):
    f = f.copy()
    f["potential"] = 100 * sum(v * pct(f[k]) for k, v in w.items()) / sum(w.values())
    return f


def therapeutic_scores(S, ta_grid):
    """Which therapeutic areas concentrate the activity of high-momentum biomarker areas, and are growing?
    Trials are counted per biomarker area, so a trial matching two areas is counted twice (an overlap caveat)."""
    g = ta_grid[ta_grid.area_id.isin(S.index)]
    now = g[g.win == "now"].merge(S[["momentum"]], left_on="area_id", right_index=True)
    prev = g[g.win == "prev"]
    rows = []
    for ta, d in now.groupby("ta"):
        t_now, t_prev = int(d.trials.sum()), int(prev[prev.ta == ta].trials.sum())
        rows.append(dict(ta=ta, trials_now=t_now, trials_prev=t_prev, pubs_now=int(d.pubs.sum()),
                         growth=float(np.log((t_now + 1) / (t_prev + 1))),
                         exposure=float((d.trials * d.momentum / 100).sum()),
                         breadth=int((d.trials >= 20).sum()),
                         top_area=d.sort_values("trials", ascending=False).iloc[0].area_id))
    df = pd.DataFrame(rows).set_index("ta")
    df["score"] = 100 * (0.4 * pct(df.exposure) + 0.4 * pct(df.growth) + 0.2 * pct(df.breadth))
    df["rank"] = df.score.rank(ascending=False, method="first").astype(int)
    return df.sort_values("rank")


def theme_scores(S):
    rows = [dict(theme=t, areas=len(ids), momentum=S.loc[ids, "momentum"].mean(), potential=S.loc[ids, "potential"].mean(),
                 trials_last5=int(S.loc[ids, "trials_last5"].sum()), top_area=S.loc[ids, "momentum"].idxmax())
            for t, ids in ((t, [a for a in ids if a in S.index]) for t, ids in THEMES.items()) if ids]
    return pd.DataFrame(rows).set_index("theme").sort_values("momentum", ascending=False)


def score(feat, mw=MOMENTUM_W, xw=MATURITY_W):
    f = feat.copy()
    f["momentum"] = 100 * sum(w * pct(f[k]) for k, w in mw.items()) / sum(mw.values())
    f["maturity"] = 100 * sum(w * pct(f[k]) for k, w in xw.items()) / sum(xw.values())
    return f


def label(f):
    hi_m, hi_x = f.momentum >= 50, f.maturity >= 50
    return np.select([hi_m & ~hi_x, hi_m & hi_x, ~hi_m & hi_x],
                     ["Emerging", "Growing", "Established"], "Niche / slow")


def sensitivity(feat, n=1000, seed=7):
    """Re-score with randomly perturbed momentum weights; how stable is the ranking?"""
    rng = np.random.default_rng(seed)
    keys, base = list(MOMENTUM_W), np.array(list(MOMENTUM_W.values()))
    ranks = []
    for _ in range(n):
        w = rng.dirichlet(base * 20)
        s = score(feat, dict(zip(keys, w)))
        ranks.append(s.momentum.rank(ascending=False))
    r = pd.concat(ranks, axis=1)
    return pd.DataFrame({"mean_rank": r.mean(axis=1), "best_rank": r.min(axis=1),
                         "worst_rank": r.max(axis=1), "top5_freq": (r <= 5).mean(axis=1)})


# ----------------------------------------------------------------- white space
def whitespace_scores(ws):
    """gap = log(papers+1) - log(trials+1), minus the median of cells with enough papers to be meaningful.
    >0 means the literature is further ahead of the trials than is typical. Candidates = top quartile
    among cells with >=30 papers (sparse cells are too noisy to flag)."""
    ws = ws.copy()
    ws["log_ratio"] = np.log1p(ws.pubs) - np.log1p(ws.trials)
    enough = ws.pubs >= 30
    ws["gap"] = (ws.log_ratio - ws.loc[enough, "log_ratio"].median()).round(3)
    ws["candidate"] = enough & (ws.log_ratio >= ws.loc[enough, "log_ratio"].quantile(0.75))
    return ws


# ----------------------------------------------------------------- main
def main():
    con = duckdb.connect(str(DB_PATH))
    counts = con.execute("SELECT * FROM counts").df()
    # rows = (area, metric), columns = year  ->  wide.loc[(area, metric)] is a Series by year
    wide = counts.pivot_table(index=["area_id", "metric"], columns="year", values="value")[YEARS]
    try:  # text-derived evidence signal from the RAG corpus (run build_corpus.py first)
        evidence = dict(con.execute("SELECT area_id, avg(strong) FROM docs WHERE source='pubmed' "
                                    "GROUP BY area_id").fetchall())
    except duckdb.CatalogException:
        evidence = {}
    feat = extra_features(build_features(wide, evidence), wide, con)
    scored = add_potential(score(feat))
    scored["label"] = label(scored)
    scored["rank"] = scored.momentum.rank(ascending=False).astype(int)
    sens = sensitivity(feat)
    scored = scored.join(sens)

    # forecast table
    fr = []
    for area in AREAS:
        m, lo, hi = forecast(wide.loc[(area, "trials_total")].values)
        for i, y in enumerate(range(LAST_YEAR + 1, LAST_YEAR + 1 + H)):
            fr.append(dict(area_id=area, year=y, forecast=m[i], lo80=max(lo[i], 0), hi80=hi[i]))
    fc = pd.DataFrame(fr)

    bt = backtest(wide)
    bt_summary = bt.groupby("area_id")[["model", "naive"]].mean()
    win_rate = float((bt.model < bt.naive).mean())

    ws = con.execute("SELECT w.*, 1 AS x FROM whitespace w").df().drop(columns="x")
    wsc = whitespace_scores(ws)

    for name, df in {"scores": scored.reset_index(), "forecast": fc, "backtest": bt,
                     "whitespace_scores": wsc}.items():
        con.execute(f"CREATE OR REPLACE TABLE {name} AS SELECT * FROM df")
    con.execute("DELETE FROM meta WHERE key IN ('bt_model','bt_naive','bt_win_rate')")
    for k, v in {"bt_model": bt.model.mean(), "bt_naive": bt.naive.mean(), "bt_win_rate": win_rate}.items():
        con.execute("INSERT INTO meta VALUES (?,?)", [k, str(round(float(v), 4))])

    OUT_DIR.mkdir(exist_ok=True)
    scored.reset_index().to_csv(OUT_DIR / "area_scores.csv", index=False)
    fc.to_csv(OUT_DIR / "forecasts.csv", index=False)
    wsc.sort_values("gap", ascending=False).to_csv(OUT_DIR / "white_space.csv", index=False)

    cols = ["name", "momentum", "maturity", "label", "rank", "top5_freq"]
    print(scored.sort_values("rank")[cols].round(2).to_string())
    print(f"\nBacktest sMAPE (lower=better): model {bt.model.mean():.3f} vs naive {bt.naive.mean():.3f}; "
          f"model beats naive in {win_rate:.0%} of {len(bt)} forecasts")


if __name__ == "__main__":
    main()
