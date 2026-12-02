import { useState } from "react";
import { PlotlyChart } from "../components/PlotlyChart";
import { downloadText, ProgressCell, TagBadge } from "./CorePages";
import type { AreaScoreRow, CountryRow, RadarConfig, RadarData, TaScoreRow } from "../types";

export function TherapeuticAreasPage({
  data,
  config,
  names,
  tas,
}: {
  data: RadarData;
  config: RadarConfig;
  names: Record<string, string>;
  tas: TaScoreRow[];
}) {
  const [selTa, setSelTa] = useState<string>(tas[0]?.ta ?? "Oncology");
  const activeTa = tas.some((t) => t.ta === selTa) ? selTa : tas[0]?.ta ?? "Oncology";

  const areaIds = Object.keys(names);
  const taNames = tas.map((t) => t.ta);
  const zHeat = areaIds.map((aid) =>
    taNames.map((ta) => {
      const hit = data.ta_grid.find((g) => g.area_id === aid && g.ta === ta && g.win === "now");
      return Math.log1p(hit?.trials ?? 0);
    }),
  );

  const dTa = data.ta_grid.filter((g) => g.ta === activeTa && g.area_id in names);
  const topAreaIds = dTa
    .filter((g) => g.win === "now")
    .sort((a, b) => b.trials - a.trials)
    .slice(0, 8)
    .map((g) => g.area_id);

  return (
    <div>
      <h2>Therapeutic areas</h2>
      <p style={{ color: "#C9D6E2", lineHeight: 1.55 }}>
        Which therapeutic areas will lead biomarker innovation? Ranked by momentum-weighted trial exposure (40%), growth
        versus the previous five years (40%) and breadth across biomarker areas (20%).
      </p>

      <div className="table-wrap">
        <table className="st-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Therapeutic area</th>
              <th>Leadership score</th>
              <th>Trials {config.WS_FROM}–{config.WS_TO}</th>
              <th>Trials {config.PREV_FROM}–{config.PREV_TO}</th>
              <th>Growth ×</th>
              <th>Papers</th>
              <th>Biomarker areas ≥20 trials</th>
              <th>Lead biomarker area</th>
            </tr>
          </thead>
          <tbody>
            {tas.map((r) => (
              <tr key={r.ta}>
                <td>{r.rank}</td>
                <td>{r.ta}</td>
                <td>
                  <ProgressCell value={r.score} max={100} text={r.score.toFixed(0)} />
                </td>
                <td>{r.trials_now.toLocaleString()}</td>
                <td>{r.trials_prev.toLocaleString()}</td>
                <td>{(r.trials_now / Math.max(r.trials_prev, 1)).toFixed(2)}</td>
                <td>{r.pubs_now.toLocaleString()}</td>
                <td>{r.breadth}</td>
                <td>{names[r.top_area] ?? r.top_area}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <PlotlyChart
        data={[
          {
            type: "heatmap",
            x: taNames,
            y: areaIds.map((aid) => names[aid]),
            z: zHeat,
            colorscale: "YlOrRd",
            colorbar: { title: "log(1+trials)" },
          },
        ]}
        layout={{
          title: "Where each biomarker area is being tested",
          height: 560,
          margin: { l: 250, r: 30, t: 50, b: 110 },
          xaxis: { title: "Therapeutic area", tickangle: -30 },
        }}
      />

      <div className="st-field" style={{ maxWidth: 400, marginTop: "1rem" }}>
        <label>Therapeutic area detail</label>
        <select className="st-select" value={activeTa} onChange={(e) => setSelTa(e.target.value)}>
          {taNames.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      <PlotlyChart
        data={[
          {
            type: "bar",
            name: `${config.PREV_FROM}–${config.PREV_TO}`,
            x: topAreaIds.map((aid) => names[aid]),
            y: topAreaIds.map((aid) => dTa.find((g) => g.area_id === aid && g.win === "prev")?.trials ?? 0),
          },
          {
            type: "bar",
            name: `${config.WS_FROM}–${config.WS_TO}`,
            x: topAreaIds.map((aid) => names[aid]),
            y: topAreaIds.map((aid) => dTa.find((g) => g.area_id === aid && g.win === "now")?.trials ?? 0),
          },
        ]}
        layout={{
          title: `${activeTa}: top biomarker areas, then and now`,
          barmode: "group",
          height: 380,
          margin: { l: 55, r: 20, t: 45, b: 110 },
          yaxis: { title: "trials", gridcolor: "rgba(160,185,205,0.08)" },
        }}
      />
      <div className="st-caption">
        A trial matching two biomarker areas is counted in both, and therapeutic areas are matched on the trial's listed
        conditions, so figures are indicative rather than exact.
      </div>
    </div>
  );
}

export function AreaExplorerPage({
  scores,
  data,
  config,
  names,
  cdxMap,
  selectedArea,
  onSelectArea,
}: {
  scores: AreaScoreRow[];
  data: RadarData;
  config: RadarConfig;
  names: Record<string, string>;
  cdxMap: Record<string, string>;
  selectedArea: string;
  onSelectArea: (aid: string) => void;
}) {
  const areaIds = Object.keys(names);
  const aid = areaIds.includes(selectedArea) ? selectedArea : areaIds[0];
  const r = scores.find((s) => s.area_id === aid) ?? scores[0];
  const btArea = data.bio_targets.filter((b) => b.area_id === aid);

  const s = data.counts
    .filter((c) => c.area_id === aid && c.metric === "trials_total")
    .sort((a, b) => a.year - b.year);
  const f = data.forecast.filter((x) => x.area_id === aid).sort((a, b) => a.year - b.year);

  const phaseTraces = [
    { key: "trials_p1", label: "Phase 1" },
    { key: "trials_p2", label: "Phase 2" },
    { key: "trials_p3", label: "Phase 3" },
  ].map(({ key, label }) => {
    const rows = data.counts.filter((c) => c.area_id === aid && c.metric === key).sort((a, b) => a.year - b.year);
    return { type: "bar", name: label, x: rows.map((x) => x.year), y: rows.map((x) => x.value) };
  });

  const pubs = data.counts
    .filter((c) => c.area_id === aid && c.metric === "pubs")
    .sort((a, b) => a.year - b.year);

  const ytTrials = data.ytd.find((y) => y.area_id === aid && y.metric === "trials");
  const ytPubs = data.ytd.find((y) => y.area_id === aid && y.metric === "pubs");

  const newer = data.updates.filter((u) => u.area_id === aid);
  const latestTs = newer.length ? newer.reduce((m, u) => (u.ts > m ? u.ts : m), "") : "";
  const latestNewer = latestTs ? newer.filter((u) => u.ts === latestTs) : [];

  const ev = data.docs.filter((d) => d.area_id === aid).sort((a, b) => b.year - a.year);
  const evTrials = ev.filter((d) => d.source === "trial").slice(0, 3);
  const evPubs = ev.filter((d) => d.source === "pubmed").slice(0, 4);

  const brief =
    `# ${names[aid]}\nLabel: ${r.label}. Momentum ${r.momentum.toFixed(0)}/100, maturity ${r.maturity.toFixed(0)}/100, ` +
    `rank ${r.rank}/${scores.length}.\nTrials ${config.LAST_YEAR - 4}-${config.LAST_YEAR}: ${r.trials_last5}; ` +
    `forecast ~${r.forecast_2030.toFixed(0)} trials/yr by 2030.\n\n## Evidence\n` +
    ev
      .slice(0, 8)
      .map((x) => `- ${x.ref} (${x.year}) ${x.title}`)
      .join("\n") +
    "\n\nCounts-based research-support output; not clinical advice.\n";

  return (
    <div>
      <div className="st-field" style={{ maxWidth: 460 }}>
        <label>Biomarker area</label>
        <select className="st-select" value={aid} onChange={(e) => onSelectArea(e.target.value)}>
          {areaIds.map((id) => (
            <option key={id} value={id}>
              {names[id]}
            </option>
          ))}
        </select>
      </div>

      <h2 style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
        <span>{names[aid]}</span>
        <TagBadge label={r.label} colMap={config.COL} />
      </h2>

      <div className="grid-5">
        <div className="st-metric">
          <div className="m-label">Momentum</div>
          <div className="m-value">{r.momentum.toFixed(0)}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">Maturity</div>
          <div className="m-value">{r.maturity.toFixed(0)}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">
            Trials {config.LAST_YEAR - 4}–{config.LAST_YEAR}
          </div>
          <div className="m-value">{r.trials_last5.toLocaleString()}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">Strong-design papers</div>
          <div className="m-value">{(r.evidence_signal * 100).toFixed(0)}%</div>
        </div>
        <div className="st-metric">
          <div className="m-label">Forecast 2030</div>
          <div className="m-value">{Math.round(r.forecast_2030).toLocaleString()}/yr</div>
        </div>
      </div>

      {btArea.length > 0 && (
        <div className="st-caption">
          <strong>FDA CDx status:</strong> {cdxMap[aid] ?? "Exploratory"} · <strong>Anchor genes:</strong>{" "}
          {btArea.slice(0, 5).map((x, idx) => (
            <span key={x.gene_symbol}>
              {idx > 0 ? ", " : ""}
              <code className="inline">{x.gene_symbol}</code> ({x.max_drug_stage})
            </span>
          ))}
        </div>
      )}

      <PlotlyChart
        data={[
          {
            type: "scatter",
            x: s.map((x) => x.year),
            y: s.map((x) => x.value),
            name: "Actual",
            line: { color: "#2E86AB", width: 3 },
          },
          {
            type: "scatter",
            x: f.map((x) => x.year),
            y: f.map((x) => x.forecast),
            name: "Forecast",
            line: { color: "#E4572E", dash: "dash" },
          },
          {
            type: "scatter",
            x: [...f.map((x) => x.year), ...[...f].reverse().map((x) => x.year)],
            y: [...f.map((x) => x.hi80), ...[...f].reverse().map((x) => x.lo80)],
            fill: "toself",
            line: { width: 0 },
            fillcolor: "rgba(228,87,46,0.18)",
            name: "80% interval",
            hoverinfo: "skip",
          },
        ]}
        layout={{
          title: "New trials per start year",
          height: 360,
          margin: { l: 55, r: 20, t: 45, b: 40 },
          yaxis: { title: "trials", gridcolor: "rgba(160,185,205,0.08)" },
        }}
      />

      <div className="grid-2">
        <PlotlyChart
          data={phaseTraces}
          layout={{
            title: "Pipeline stage mix",
            barmode: "stack",
            height: 340,
            margin: { l: 55, r: 20, t: 45, b: 40 },
            yaxis: { title: "trials", gridcolor: "rgba(160,185,205,0.08)" },
          }}
        />
        <PlotlyChart
          data={[
            {
              type: "scatter",
              mode: "lines",
              fill: "tozeroy",
              x: pubs.map((x) => x.year),
              y: pubs.map((x) => x.value),
              line: { color: "#1FB5C9", width: 2.5 },
              fillcolor: "rgba(31,181,201,0.20)",
              name: "PubMed",
            },
          ]}
          layout={{
            title: "PubMed publications per year",
            height: 340,
            margin: { l: 55, r: 20, t: 45, b: 40 },
            yaxis: { title: "papers", gridcolor: "rgba(160,185,205,0.08)" },
          }}
        />
      </div>

      {ytTrials && ytPubs && (
        <div className="st-callout info">
          📅 <strong>{ytTrials.year} so far</strong> (as of {ytTrials.as_of}): {ytTrials.value.toLocaleString()} trials
          registered with a {ytTrials.year} start date · {ytPubs.value.toLocaleString()} papers published. Partial year:
          not used in scoring.
        </div>
      )}

      {latestNewer.length > 0 && (
        <div className="st-callout success">
          🆕 {latestNewer.length} new record(s) added in the update of {latestTs}:{" "}
          {latestNewer
            .slice(0, 6)
            .map((x) => x.ref)
            .join("; ")}
        </div>
      )}

      <h3>Recent evidence</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", marginBottom: "1rem" }}>
        {evTrials.map((x) => (
          <div key={x.doc_id}>
            🧪 <strong>{x.ref}</strong> ({x.year}) — {x.title}
          </div>
        ))}
        {evPubs.map((x) => (
          <div key={x.doc_id}>
            📄 <strong>{x.ref}</strong> ({x.year}) — {x.title}
          </div>
        ))}
      </div>

      <button className="st-btn" onClick={() => downloadText(`${aid}_brief.md`, brief, "text/markdown")}>
        Download area brief (Markdown)
      </button>

      <div className="st-callout info" style={{ marginTop: "1rem" }}>
        <div>
          ClinicalTrials.gov query: <code className="inline">{config.AREAS[aid]?.ct}</code>
        </div>
        <div style={{ marginTop: "0.35rem" }}>
          PubMed query: <code className="inline">{config.AREAS[aid]?.pm}</code>
        </div>
      </div>
    </div>
  );
}

export function CompareAreasPage({
  scores,
  names,
}: {
  scores: AreaScoreRow[];
  names: Record<string, string>;
}) {
  const defaultPick = [...scores]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 3)
    .map((s) => s.area_id);
  const [pick, setPick] = useState<string[]>(defaultPick);

  const areaIds = Object.keys(names);
  const activePick = pick.filter((id) => areaIds.includes(id));

  const togglePick = (id: string) => {
    if (activePick.includes(id)) {
      if (activePick.length > 1) setPick(activePick.filter((x) => x !== id));
    } else if (activePick.length < 4) {
      setPick([...activePick, id]);
    }
  };

  const feats: Array<[keyof AreaScoreRow, string]> = [
    ["trial_growth", "Trial growth"],
    ["forecast_growth", "Forecast growth"],
    ["pub_growth", "Publication growth"],
    ["persistence", "Persistence"],
    ["late_share", "Phase 3 share"],
    ["industry_share", "Industry share"],
    ["volume", "Trial volume"],
    ["evidence_signal", "Strong-design papers"],
  ];

  const pctMatrix = new Map<string, number[]>();
  const n = scores.length;
  for (const [k] of feats) {
    const vals = scores.map((s) => Number(s[k]));
    const indexed = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    const out = new Array<number>(n);
    let i = 0;
    while (i < n) {
      let j = i;
      while (j + 1 < n && indexed[j + 1].v === indexed[i].v) j++;
      const avg = ((i + 1 + (j + 1)) / 2 / n) * 100;
      for (let m = i; m <= j; m++) out[indexed[m].i] = avg;
      i = j + 1;
    }
    pctMatrix.set(k as string, out);
  }

  const scoreIdx = new Map(scores.map((s, idx) => [s.area_id, idx]));
  const thetas = [...feats.map((f) => f[1]), feats[0][1]];

  const traces = activePick.map((aid) => {
    const idx = scoreIdx.get(aid) ?? 0;
    const vals = feats.map(([k]) => pctMatrix.get(k as string)?.[idx] ?? 0);
    return {
      type: "scatterpolar",
      r: [...vals, vals[0]],
      theta: thetas,
      fill: "toself",
      name: names[aid],
      opacity: 0.55,
    };
  });

  return (
    <div>
      <h2>Compare areas</h2>
      <div className="st-field">
        <label>Pick 2–4 areas ({activePick.length} selected)</label>
        <div className="chip-list">
          {areaIds.map((id) => (
            <button
              key={id}
              type="button"
              className={`chip-btn ${activePick.includes(id) ? "selected" : ""}`}
              onClick={() => togglePick(id)}
            >
              {names[id]}
            </button>
          ))}
        </div>
      </div>

      <PlotlyChart
        data={traces}
        layout={{
          height: 560,
          polar: {
            bgcolor: "rgba(12, 22, 38, 0.72)",
            radialaxis: {
              range: [0, 100],
              showticklabels: true,
              gridcolor: "rgba(160,185,205,0.20)",
              tickfont: { color: "#9FB3C8" },
            },
            angularaxis: {
              gridcolor: "rgba(160,185,205,0.20)",
              tickfont: { color: "#E6EEF6" },
            },
          },
        }}
      />
      <div className="st-caption">Each axis is the area's percentile rank (0–100) among all areas on that feature.</div>
    </div>
  );
}

export function GlobalActivityPage({
  data,
  config,
  names,
}: {
  data: RadarData;
  config: RadarConfig;
  names: Record<string, string>;
}) {
  const areaIds = Object.keys(names);
  const [opt, setOpt] = useState<string>("All areas");

  const agg = (rows: CountryRow[]) => {
    const filtered = opt === "All areas" ? rows.filter((r) => r.area_id in names) : rows.filter((r) => r.area_id === opt);
    const map = new Map<string, number>();
    for (const r of filtered) map.set(r.country, (map.get(r.country) ?? 0) + r.trials);
    return Array.from(map.entries())
      .map(([country, trials]) => ({ country, trials }))
      .sort((a, b) => b.trials - a.trials);
  };

  const g = agg(data.countries);
  const cp = agg(data.countries_prev);
  const tot = g.reduce((s, r) => s + r.trials, 0);
  const west = new Set(["United States", "Canada", "France", "Germany", "United Kingdom", "Italy", "Spain", "Netherlands", "Denmark"]);
  const nonWest = g.filter((r) => !west.has(r.country)).reduce((s, r) => s + r.trials, 0);

  const prevMap = new Map(cp.map((r) => [r.country, r.trials]));
  const merged = g.map((r) => ({
    country: r.country,
    trials_now: r.trials,
    trials_prev: prevMap.get(r.country) ?? 0,
  }));
  const top12 = merged.slice(0, 12);
  const fast = merged
    .filter((r) => r.trials_prev >= 20)
    .map((r) => ({ country: r.country, growth: r.trials_now / r.trials_prev }))
    .sort((a, b) => b.growth - a.growth)
    .slice(0, 5);

  return (
    <div>
      <h2>Global trial activity</h2>
      <div className="st-field" style={{ maxWidth: 420 }}>
        <label>Scope</label>
        <select className="st-select" value={opt} onChange={(e) => setOpt(e.target.value)}>
          <option value="All areas">All areas</option>
          {areaIds.map((id) => (
            <option key={id} value={id}>
              {names[id]}
            </option>
          ))}
        </select>
      </div>

      <PlotlyChart
        data={[
          {
            type: "choropleth",
            locations: g.map((r) => r.country),
            locationmode: "country names",
            z: g.map((r) => r.trials),
            colorscale: "YlOrRd",
            colorbar: { title: "trials" },
          },
        ]}
        layout={{
          height: 480,
          margin: { l: 0, r: 0, t: 10, b: 0 },
          geo: {
            bgcolor: "rgba(0,0,0,0)",
            lakecolor: "#04080F",
            landcolor: "#0E1A2B",
            countrycolor: "rgba(160,185,205,0.25)",
            showframe: false,
          },
        }}
      />

      <div className="grid-3">
        <div className="st-metric">
          <div className="m-label">Top country</div>
          <div className="m-value">{g[0]?.country ?? "–"}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">Share outside US / Canada / W. Europe</div>
          <div className="m-value">{tot ? `${((nonWest / tot) * 100).toFixed(0)}%` : "–"}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">Countries tracked</div>
          <div className="m-value">{g.length}</div>
        </div>
      </div>

      <PlotlyChart
        data={[
          {
            type: "bar",
            name: `${config.PREV_FROM}–${config.PREV_TO}`,
            x: top12.map((r) => r.country),
            y: top12.map((r) => r.trials_prev),
          },
          {
            type: "bar",
            name: `${config.WS_FROM}–${config.WS_TO}`,
            x: top12.map((r) => r.country),
            y: top12.map((r) => r.trials_now),
          },
        ]}
        layout={{
          title: "Top countries: then and now",
          barmode: "group",
          height: 390,
          margin: { l: 55, r: 20, t: 45, b: 70 },
          yaxis: { title: "trials", gridcolor: "rgba(160,185,205,0.08)" },
        }}
      />

      {fast.length > 0 && (
        <p style={{ color: "#DCE8F2" }}>
          <strong>Fastest-growing countries</strong> (at least 20 trials in the earlier period):{" "}
          {fast.map((f) => `${f.country} (${f.growth.toFixed(1)}×)`).join(", ")}
        </p>
      )}
      <div className="st-caption">
        Trials listing at least one site in the country, {config.WS_FROM}–{config.WS_TO}. Multi-country trials count once
        per country, and only the 16 countries in config are tracked.
      </div>
    </div>
  );
}

export function WhiteSpacePage({
  data,
  config,
  names,
  cdxMap,
}: {
  data: RadarData;
  config: RadarConfig;
  names: Record<string, string>;
  cdxMap: Record<string, string>;
}) {
  const areaIds = Object.keys(names);
  const w = data.whitespace_scores.filter((r) => r.area_id in names);
  const diseases = config.DISEASES;

  const zHeat = areaIds.map((aid) =>
    diseases.map((dis) => w.find((r) => r.area_id === aid && r.disease === dis)?.gap ?? 0),
  );

  const ppMap = new Map(data.preprints.map((p) => [p.area_id, p.preprints_now]));
  const cand = w
    .filter((r) => r.candidate)
    .sort((a, b) => b.gap - a.gap)
    .map((r) => ({
      ...r,
      area: names[r.area_id] ?? r.area_id,
      cdx: cdxMap[r.area_id] ?? "Exploratory",
      preprints: ppMap.get(r.area_id) ?? null,
    }));

  const cdxOpp = cand.find((c) => /RUO|CLIA|Emerging/.test(c.cdx));

  const downloadCsv = () => {
    const header = "area,disease,pubs,trials,preprints_5y,cdx_readiness,gap";
    const rows = cand.map((c) =>
      [`"${c.area}"`, `"${c.disease}"`, c.pubs, c.trials, c.preprints ?? "", `"${c.cdx}"`, c.gap.toFixed(2)].join(","),
    );
    downloadText("white_space_gaps.csv", [header, ...rows].join("\n"), "text/csv");
  };

  return (
    <div>
      <h2>White space</h2>
      <p style={{ color: "#C9D6E2", lineHeight: 1.55 }}>
        Each cell is log(papers) − log(trials) for an area × disease pair, relative to the typical cell ({config.WS_FROM}
        –{config.WS_TO}). <strong>Red = many papers, few trials.</strong> Cells with under 30 papers are too sparse to
        flag.
      </p>

      <PlotlyChart
        data={[
          {
            type: "heatmap",
            x: diseases,
            y: areaIds.map((aid) => names[aid]),
            z: zHeat,
            zmin: -3,
            zmax: 3,
            colorscale: "RdBu",
            reversescale: true,
            colorbar: { title: "gap" },
          },
        ]}
        layout={{
          height: 560,
          margin: { l: 250, r: 30, t: 25, b: 120 },
          xaxis: { tickangle: -30 },
        }}
      />

      <h3>Candidate research & CDx white space ({cand.length})</h3>
      <div className="table-wrap">
        <table className="st-table">
          <thead>
            <tr>
              <th>Area</th>
              <th>Disease</th>
              <th>Pubs</th>
              <th>Trials</th>
              <th>Preprints (5y)</th>
              <th>CDx readiness</th>
              <th>Gap</th>
            </tr>
          </thead>
          <tbody>
            {cand.map((c) => (
              <tr key={`${c.area_id}-${c.disease}`}>
                <td>{c.area}</td>
                <td>{c.disease}</td>
                <td>{c.pubs}</td>
                <td>{c.trials}</td>
                <td>{c.preprints !== null ? c.preprints.toLocaleString() : "—"}</td>
                <td>{c.cdx}</td>
                <td>{c.gap.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {cdxOpp && (
        <div className="st-callout info">
          💡 <strong>Top CDx partnering lead:</strong> <strong>{cdxOpp.area}</strong> in{" "}
          <strong>{cdxOpp.disease}</strong> ({cdxOpp.pubs} papers, {cdxOpp.trials} trials, status:{" "}
          <code className="inline">{cdxOpp.cdx}</code>).
        </div>
      )}

      <button className="st-btn" onClick={downloadCsv}>
        Download gaps (CSV)
      </button>
      <div className="st-caption">
        Leads to investigate, not proof that nothing is being done: keyword queries and registry coverage are imperfect.
      </div>
    </div>
  );
}
