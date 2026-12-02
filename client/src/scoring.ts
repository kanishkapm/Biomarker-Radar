import type { AreaScoreRow, TaGridRow, TaScoreRow, ThemeScoreRow } from "./types";

function pctRank(values: number[]): number[] {
  const n = values.length;
  if (n === 0) return [];
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = (i + 1 + (j + 1)) / 2;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank / n;
    i = j + 1;
  }
  return ranks;
}

function rankDescFirst(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v || a.i - b.i);
  const out = new Array<number>(values.length);
  indexed.forEach((item, idx) => {
    out[item.i] = idx + 1;
  });
  return out;
}

function assignLabel(momentum: number, maturity: number): string {
  const hiM = momentum >= 50;
  const hiX = maturity >= 50;
  if (hiM && !hiX) return "Emerging";
  if (hiM && hiX) return "Growing";
  if (!hiM && hiX) return "Established";
  return "Niche / slow";
}

export function rescoreAreas(
  baseRows: AreaScoreRow[],
  mw: Record<string, number>,
  xw: Record<string, number>,
  pw: Record<string, number>,
): AreaScoreRow[] {
  if (!baseRows.length) return [];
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
  const pctMap: Record<string, number[]> = {};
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

export function computeTherapeuticScores(scores: AreaScoreRow[], taGrid: TaGridRow[]): TaScoreRow[] {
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
  return scored.map((r, i) => ({ ...r, rank: ranks[i] })).sort((a, b) => a.rank - b.rank);
}

export function computeThemeScores(scores: AreaScoreRow[], themes: Record<string, string[]>): ThemeScoreRow[] {
  const map = new Map(scores.map((s) => [s.area_id, s]));
  const rows: ThemeScoreRow[] = [];
  for (const [theme, ids] of Object.entries(themes)) {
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
