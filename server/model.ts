import { AREAS, COUNTRIES, LAST_YEAR, LIVE, THEMES, WEST, YEARS } from "./config.ts";

export const H = 5;

export const MOMENTUM_W = {
  trial_growth: 0.30,
  forecast_growth: 0.25,
  pub_growth: 0.25,
  persistence: 0.20,
};

export const MATURITY_W = {
  late_share: 0.30,
  volume: 0.30,
  industry_share: 0.15,
  evidence_signal: 0.25,
};

export const POTENTIAL_W = {
  momentum: 0.30,
  late_live: 0.20,
  industry_share: 0.20,
  geo_breadth: 0.15,
  progression: 0.15,
};

export interface CountRow {
  area_id: string;
  metric: string;
  year: number;
  value: number;
}

export interface PipelineRow {
  area_id: string;
  phase: string;
  status: string;
  trials: number;
}

export interface CountryRow {
  area_id: string;
  country: string;
  trials: number;
}

export interface TaGridRow {
  area_id: string;
  ta: string;
  win: "now" | "prev";
  trials: number;
  pubs: number;
}

export interface WhitespaceRow {
  area_id: string;
  disease: string;
  trials: number;
  pubs: number;
}

export interface WhitespaceScoreRow extends WhitespaceRow {
  log_ratio: number;
  gap: number;
  candidate: boolean;
}

export interface AreaScoreRow {
  area_id: string;
  name: string;
  trials_last5: number;
  pubs_last5: number;
  trial_growth: number;
  pub_growth: number;
  forecast_growth: number;
  persistence: number;
  late_share: number;
  industry_share: number;
  volume: number;
  evidence_signal: number;
  forecast_2030: number;
  late_live: number;
  live_share: number;
  progression: number;
  geo_breadth: number;
  non_west_share: number;
  momentum: number;
  maturity: number;
  potential: number;
  label: string;
  rank: number;
  mean_rank?: number;
  best_rank?: number;
  worst_rank?: number;
  top5_freq?: number;
}

export interface ForecastRow {
  area_id: string;
  year: number;
  forecast: number;
  lo80: number;
  hi80: number;
}

export interface BacktestRow {
  area_id: string;
  origin: number;
  model: number;
  naive: number;
}

export interface TaScoreRow {
  ta: string;
  trials_now: number;
  trials_prev: number;
  pubs_now: number;
  growth: number;
  exposure: number;
  breadth: number;
  top_area: string;
  score: number;
  rank: number;
}

export interface ThemeScoreRow {
  theme: string;
  areas: number;
  momentum: number;
  potential: number;
  trials_last5: number;
  top_area: string;
}

/** Damped-trend Holt exponential smoothing on log1p(counts) with damping phi = 0.8 */
export function forecastSeries(series: number[], h = H): { mean: number[]; lo80: number[]; hi80: number[] } {
  const y = series.map((v) => Math.log1p(Math.max(0, v)));
  const n = y.length;
  if (n < 3) {
    const last = y[n - 1] ?? 0;
    const mean = Array.from({ length: h }, () => Math.expm1(last));
    const lo80 = Array.from({ length: h }, (_, i) => Math.max(0, Math.expm1(last - 1.2816 * 0.2 * Math.sqrt(i + 1))));
    const hi80 = Array.from({ length: h }, (_, i) => Math.expm1(last + 1.2816 * 0.2 * Math.sqrt(i + 1)));
    return { mean, lo80, hi80 };
  }

  const phi = 0.8;
  let bestSse = Infinity;
  let bestForecast: number[] = [];
  let bestSd = 0.15;

  const initB0 = (y[Math.min(2, n - 1)] - y[0]) / Math.max(1, Math.min(2, n - 1));
  const initL0 = y[0];

  for (const alpha of [0.2, 0.35, 0.5, 0.7, 0.85]) {
    for (const beta of [0.05, 0.15, 0.3, 0.5]) {
      let l = initL0;
      let b = initB0;
      const resids: number[] = [];
      let sse = 0;
      for (let t = 0; t < n; t++) {
        const yHat = l + phi * b;
        const err = y[t] - yHat;
        resids.push(err);
        sse += err * err;
        const lNext = alpha * y[t] + (1 - alpha) * (l + phi * b);
        const bNext = beta * (lNext - l) + (1 - beta) * phi * b;
        l = lNext;
        b = bNext;
      }
      if (sse < bestSse) {
        bestSse = sse;
        const meanR = resids.reduce((a, c) => a + c, 0) / resids.length;
        const varR = resids.reduce((a, c) => a + (c - meanR) ** 2, 0) / Math.max(1, resids.length - 1);
        bestSd = Math.sqrt(varR) || 0.1;
        bestForecast = [];
        let phiSum = 0;
        for (let k = 1; k <= h; k++) {
          phiSum += Math.pow(phi, k);
          bestForecast.push(l + phiSum * b);
        }
      }
    }
  }

  const mean = bestForecast.map((f) => Math.max(0, Math.expm1(f)));
  const lo80 = bestForecast.map((f, idx) => Math.max(0, Math.expm1(f - 1.2816 * bestSd * Math.sqrt(idx + 1))));
  const hi80 = bestForecast.map((f, idx) => Math.max(0, Math.expm1(f + 1.2816 * bestSd * Math.sqrt(idx + 1))));
  return { mean, lo80, hi80 };
}

export function smape(a: number[], f: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += (2 * Math.abs(f[i] - a[i])) / (Math.abs(a[i]) + Math.abs(f[i]) + 1e-9);
  }
  return sum / Math.max(1, a.length);
}

export function backtest(counts: CountRow[], metric = "trials_total", origins = [2016, 2017, 2018, 2019, 2020, 2021], horizon = 3): BacktestRow[] {
  const byArea = new Map<string, Map<number, number>>();
  for (const r of counts) {
    if (r.metric !== metric) continue;
    if (!byArea.has(r.area_id)) byArea.set(r.area_id, new Map());
    byArea.get(r.area_id)!.set(r.year, r.value);
  }
  const rows: BacktestRow[] = [];
  for (const [area, ym] of byArea.entries()) {
    for (const o of origins) {
      const train = YEARS.filter((y) => y <= o).map((y) => ym.get(y) ?? 0);
      const testYears = YEARS.filter((y) => y > o && y <= o + horizon);
      if (testYears.length < horizon) continue;
      const test = testYears.map((y) => ym.get(y) ?? 0);
      const m = forecastSeries(train, horizon).mean;
      const naive = Array.from({ length: horizon }, () => train[train.length - 1] ?? 0);
      rows.push({
        area_id: area,
        origin: o,
        model: smape(test, m),
        naive: smape(test, naive),
      });
    }
  }
  return rows;
}

/** Matches pandas Series.rank(pct=True) with average ties */
export function pctRank(values: number[]): number[] {
  const n = values.length;
  if (n === 0) return [];
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = (i + 1 + (j + 1)) / 2;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].i] = avgRank / n;
    }
    i = j + 1;
  }
  return ranks;
}

/** Matches pandas Series.rank(ascending=False, method="first") */
export function rankDescFirst(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v || a.i - b.i);
  const out = new Array<number>(values.length);
  indexed.forEach((item, idx) => {
    out[item.i] = idx + 1;
  });
  return out;
}

export function buildBaseFeatures(
  counts: CountRow[],
  pipeline: PipelineRow[],
  countries: CountryRow[],
  evidence: Record<string, number>,
): Omit<AreaScoreRow, "momentum" | "maturity" | "potential" | "label" | "rank">[] {
  const lookup = new Map<string, number>();
  for (const r of counts) {
    lookup.set(`${r.area_id}|${r.metric}|${r.year}`, r.value);
  }
  const getSeries = (area: string, metric: string) => YEARS.map((y) => lookup.get(`${area}|${metric}|${y}`) ?? 0);

  const last5 = YEARS.slice(-5); // 2021..2025
  const prev5 = YEARS.slice(-10, -5); // 2016..2020
  const last3 = YEARS.slice(-3); // 2023..2025

  const sumYears = (area: string, metric: string, yrs: number[]) =>
    yrs.reduce((acc, y) => acc + (lookup.get(`${area}|${metric}|${y}`) ?? 0), 0);

  const recs: Omit<AreaScoreRow, "momentum" | "maturity" | "potential" | "label" | "rank">[] = [];

  for (const area of Object.keys(AREAS)) {
    const tSeries = getSeries(area, "trials_total");
    const fc = forecastSeries(tSeries).mean;

    // 3-year rolling mean ups in last 8 diffs
    const sm: number[] = [];
    for (let i = 0; i < tSeries.length; i++) {
      const start = Math.max(0, i - 2);
      const slice = tSeries.slice(start, i + 1);
      sm.push(slice.reduce((a, b) => a + b, 0) / slice.length);
    }
    const diffs: number[] = [];
    for (let i = 1; i < sm.length; i++) diffs.push(sm[i] - sm[i - 1]);
    const last8 = diffs.slice(-8);
    const persistence = last8.filter((d) => d > 0).length / Math.max(1, last8.length);

    const tLast5 = sumYears(area, "trials_total", last5);
    const tPrev5 = sumYears(area, "trials_total", prev5);
    const pLast5 = sumYears(area, "pubs", last5);
    const pPrev5 = sumYears(area, "pubs", prev5);
    const tLast3Mean = sumYears(area, "trials_total", last3) / last3.length;
    const fc3Mean = (fc[0] + fc[1] + fc[2]) / 3;
    const tot5 = Math.max(tLast5, 1);

    const pipeA = pipeline.filter((p) => p.area_id === area);
    const lateLive = pipeA.filter((p) => p.phase === "PHASE3" && LIVE.has(p.status)).reduce((s, r) => s + r.trials, 0);
    const totalPipe = pipeA.reduce((s, r) => s + r.trials, 0);
    const liveAll = pipeA.filter((p) => LIVE.has(p.status)).reduce((s, r) => s + r.trials, 0);
    const liveShare = liveAll / Math.max(totalPipe, 1);
    const progression =
      (sumYears(area, "trials_p3", last5) + 1) / (sumYears(area, "trials_p2", prev5) + 1);

    const ctryA = countries.filter((c) => c.area_id === area);
    const geoBreadth = ctryA.filter((c) => c.trials >= 5).length / COUNTRIES.length;
    const ctryTotal = ctryA.reduce((s, r) => s + r.trials, 0);
    const nonWest = ctryA.filter((c) => !WEST.has(c.country)).reduce((s, r) => s + r.trials, 0);

    recs.push({
      area_id: area,
      name: AREAS[area].name,
      trials_last5: Math.round(tLast5),
      pubs_last5: Math.round(pLast5),
      trial_growth: Math.log((tLast5 + 1) / (tPrev5 + 1)),
      pub_growth: Math.log((pLast5 + 1) / (pPrev5 + 1)),
      forecast_growth: Math.log((fc3Mean + 1) / (tLast3Mean + 1)),
      persistence,
      late_share: sumYears(area, "trials_p3", last5) / tot5,
      industry_share: sumYears(area, "trials_industry", last5) / tot5,
      volume: Math.log1p(tot5),
      evidence_signal: Number(evidence[area] ?? 0),
      forecast_2030: fc[fc.length - 1],
      late_live: lateLive,
      live_share: liveShare,
      progression,
      geo_breadth: geoBreadth,
      non_west_share: nonWest / Math.max(ctryTotal, 1),
    });
  }
  return recs;
}

export function assignLabel(momentum: number, maturity: number): string {
  const hiM = momentum >= 50;
  const hiX = maturity >= 50;
  if (hiM && !hiX) return "Emerging";
  if (hiM && hiX) return "Growing";
  if (!hiM && hiX) return "Established";
  return "Niche / slow";
}

export function scoreFeatures(
  baseRows: Omit<AreaScoreRow, "momentum" | "maturity" | "potential" | "label" | "rank">[],
  mw: Record<string, number> = MOMENTUM_W,
  xw: Record<string, number> = MATURITY_W,
  pw: Record<string, number> = POTENTIAL_W,
): AreaScoreRow[] {
  if (baseRows.length === 0) return [];
  const pctMap: Record<string, number[]> = {};
  const keys = [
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
  ] as const;
  for (const k of keys) {
    pctMap[k] = pctRank(baseRows.map((r) => Number(r[k])));
  }

  const mDenom = Object.values(mw).reduce((a, b) => a + b, 0) || 1;
  const xDenom = Object.values(xw).reduce((a, b) => a + b, 0) || 1;

  const momentums = baseRows.map((_, idx) => {
    let s = 0;
    for (const [k, w] of Object.entries(mw)) s += w * (pctMap[k]?.[idx] ?? 0);
    return (100 * s) / mDenom;
  });

  const maturities = baseRows.map((_, idx) => {
    let s = 0;
    for (const [k, w] of Object.entries(xw)) s += w * (pctMap[k]?.[idx] ?? 0);
    return (100 * s) / xDenom;
  });

  const momPct = pctRank(momentums);
  const pDenom = Object.values(pw).reduce((a, b) => a + b, 0) || 1;
  const potentials = baseRows.map((_, idx) => {
    let s = 0;
    for (const [k, w] of Object.entries(pw)) {
      const pVal = k === "momentum" ? momPct[idx] : (pctMap[k]?.[idx] ?? 0);
      s += w * pVal;
    }
    return (100 * s) / pDenom;
  });

  const ranks = rankDescFirst(momentums);

  return baseRows.map((r, idx) => ({
    ...r,
    momentum: momentums[idx],
    maturity: maturities[idx],
    potential: potentials[idx],
    label: assignLabel(momentums[idx], maturities[idx]),
    rank: ranks[idx],
  }));
}

/** Deterministic PRNG for sensitivity analysis */
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleGamma(shape: number, rand: () => number): number {
  if (shape < 1) {
    return sampleGamma(1 + shape, rand) * Math.pow(rand(), 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  while (true) {
    let x: number;
    let v: number;
    do {
      const u1 = Math.max(1e-12, rand());
      const u2 = rand();
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rand();
    if (u < 1 - 0.0331 * (x * x) * (x * x)) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

export function computeSensitivity(
  baseRows: Omit<AreaScoreRow, "momentum" | "maturity" | "potential" | "label" | "rank">[],
  n = 1000,
  seed = 7,
): Record<string, { mean_rank: number; best_rank: number; worst_rank: number; top5_freq: number }> {
  const rand = mulberry32(seed);
  const keys = Object.keys(MOMENTUM_W);
  const baseW = Object.values(MOMENTUM_W);
  const rankAccum: number[][] = baseRows.map(() => []);

  for (let iter = 0; iter < n; iter++) {
    const gammas = baseW.map((b) => sampleGamma(b * 20, rand));
    const sumG = gammas.reduce((a, b) => a + b, 0) || 1;
    const wObj: Record<string, number> = {};
    keys.forEach((k, i) => {
      wObj[k] = gammas[i] / sumG;
    });
    const scored = scoreFeatures(baseRows, wObj, MATURITY_W, POTENTIAL_W);
    scored.forEach((r, idx) => {
      rankAccum[idx].push(r.rank);
    });
  }

  const out: Record<string, { mean_rank: number; best_rank: number; worst_rank: number; top5_freq: number }> = {};
  baseRows.forEach((row, idx) => {
    const rs = rankAccum[idx];
    const mean = rs.reduce((a, b) => a + b, 0) / rs.length;
    const best = Math.min(...rs);
    const worst = Math.max(...rs);
    const top5 = rs.filter((r) => r <= 5).length / rs.length;
    out[row.area_id] = { mean_rank: mean, best_rank: best, worst_rank: worst, top5_freq: top5 };
  });
  return out;
}

export function computeWhitespaceScores(ws: WhitespaceRow[]): WhitespaceScoreRow[] {
  const withLog = ws.map((r) => ({
    ...r,
    log_ratio: Math.log1p(r.pubs) - Math.log1p(r.trials),
  }));
  const enough = withLog.filter((r) => r.pubs >= 30).map((r) => r.log_ratio).sort((a, b) => a - b);
  const median =
    enough.length === 0
      ? 0
      : enough.length % 2 === 1
      ? enough[(enough.length - 1) / 2]
      : (enough[enough.length / 2 - 1] + enough[enough.length / 2]) / 2;
  const q75Idx = (enough.length - 1) * 0.75;
  const lo = Math.floor(q75Idx);
  const hi = Math.ceil(q75Idx);
  const q75 = enough.length === 0 ? 0 : enough[lo] + (enough[hi] - enough[lo]) * (q75Idx - lo);

  return withLog.map((r) => ({
    ...r,
    gap: Math.round((r.log_ratio - median) * 1000) / 1000,
    candidate: r.pubs >= 30 && r.log_ratio >= q75,
  }));
}

export function therapeuticScores(scores: AreaScoreRow[], taGrid: TaGridRow[]): TaScoreRow[] {
  const scoreMap = new Map(scores.map((s) => [s.area_id, s]));
  const keep = new Set(scores.map((s) => s.area_id));
  const taMap = new Map<string, { now: TaGridRow[]; prev: TaGridRow[] }>();

  for (const r of taGrid) {
    if (!keep.has(r.area_id)) continue;
    if (!taMap.has(r.ta)) taMap.set(r.ta, { now: [], prev: [] });
    if (r.win === "now") taMap.get(r.ta)!.now.push(r);
    else taMap.get(r.ta)!.prev.push(r);
  }

  const rawRows: Omit<TaScoreRow, "score" | "rank">[] = [];
  for (const [ta, grp] of taMap.entries()) {
    const tNow = grp.now.reduce((s, r) => s + r.trials, 0);
    const tPrev = grp.prev.reduce((s, r) => s + r.trials, 0);
    const pNow = grp.now.reduce((s, r) => s + r.pubs, 0);
    const exposure = grp.now.reduce((s, r) => s + (r.trials * (scoreMap.get(r.area_id)?.momentum ?? 0)) / 100, 0);
    const breadth = grp.now.filter((r) => r.trials >= 20).length;
    const topAreaRow = [...grp.now].sort((a, b) => b.trials - a.trials)[0];
    rawRows.push({
      ta,
      trials_now: tNow,
      trials_prev: tPrev,
      pubs_now: pNow,
      growth: Math.log((tNow + 1) / (tPrev + 1)),
      exposure,
      breadth,
      top_area: topAreaRow?.area_id ?? "",
    });
  }
  if (!rawRows.length) return [];

  const expPct = pctRank(rawRows.map((r) => r.exposure));
  const grPct = pctRank(rawRows.map((r) => r.growth));
  const brPct = pctRank(rawRows.map((r) => r.breadth));

  const scored = rawRows.map((r, i) => ({
    ...r,
    score: 100 * (0.4 * expPct[i] + 0.4 * grPct[i] + 0.2 * brPct[i]),
  }));
  const ranks = rankDescFirst(scored.map((r) => r.score));
  return scored
    .map((r, i) => ({ ...r, rank: ranks[i] }))
    .sort((a, b) => a.rank - b.rank);
}

export function themeScores(scores: AreaScoreRow[]): ThemeScoreRow[] {
  const map = new Map(scores.map((s) => [s.area_id, s]));
  const rows: ThemeScoreRow[] = [];
  for (const [theme, ids] of Object.entries(THEMES)) {
    const active = ids.map((id) => map.get(id)).filter((x): x is AreaScoreRow => Boolean(x));
    if (!active.length) continue;
    const momentum = active.reduce((s, a) => s + a.momentum, 0) / active.length;
    const potential = active.reduce((s, a) => s + a.potential, 0) / active.length;
    const trials_last5 = active.reduce((s, a) => s + a.trials_last5, 0);
    const top_area = [...active].sort((a, b) => b.momentum - a.momentum)[0].area_id;
    rows.push({ theme, areas: active.length, momentum, potential, trials_last5, top_area });
  }
  return rows.sort((a, b) => b.momentum - a.momentum);
}
