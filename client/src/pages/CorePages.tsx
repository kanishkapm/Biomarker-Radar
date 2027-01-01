import { useState } from "react";
import { QuadrantChart } from "../components/Charts";
import { KnowledgeGraph } from "../components/KnowledgeGraph";
import { OntologyExplorer } from "../components/OntologyExplorer";
import { PlotlyChart } from "../components/PlotlyChart";
import { SlidesExportModal } from "../components/SlidesExportModal";
import { exportInsightsToSlides } from "../googleSlides";
import type {
  AreaScoreRow,
  BioTargetRow,
  CdxReadinessRow,
  CountryRow,
  DocRecord,
  DocRoleRow,
  OntologyRegistryPayload,
  PreprintRow,
  RadarConfig,
  RadarData,
  TaScoreRow,
  ThemeScoreRow,
  ValidityScoreRow,
} from "../types";

export function stageBadgeClass(stage: string): string {
  if (stage.includes("Qualified")) return "stage-badge qualified";
  if (stage.includes("Translation")) return "stage-badge translation";
  if (stage.includes("Bridging")) return "stage-badge bridging";
  return "stage-badge exploratory";
}

export function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function TagBadge({ label, colMap }: { label: string; colMap: Record<string, string> }) {
  return (
    <span className="tag" style={{ background: colMap[label] ?? "#2E86AB" }}>
      {label}
    </span>
  );
}

export function ProgressCell({ value, max, text }: { value: number; max: number; text: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="prog-cell">
      <div className="prog-track">
        <div className="prog-fill" style={{ width: `${pct}%` }} />
      </div>
      <span>{text}</span>
    </div>
  );
}

export function OverviewPage({
  scores,
  data,
  config,
  names,
  tas,
  themes,
  onNavigate,
  onOpenCellGemma,
}: {
  scores: AreaScoreRow[];
  data: RadarData;
  config: RadarConfig;
  names: Record<string, string>;
  tas: TaScoreRow[];
  themes: ThemeScoreRow[];
  onNavigate: (page: string) => void;
  onOpenCellGemma: (areaId?: string) => void;
}) {
  const trialsAnalysed = data.counts
    .filter((c) => c.metric === "trials_total")
    .reduce((s, c) => s + c.value, 0);
  const papersCounted = data.counts
    .filter((c) => c.metric === "pubs")
    .reduce((s, c) => s + c.value, 0);

  const latestTs = data.updates.length ? data.updates.reduce((m, u) => (u.ts > m ? u.ts : m), "") : "";
  const latestCount = latestTs ? data.updates.filter((u) => u.ts === latestTs).length : 0;

  const emerging = [...scores].filter((s) => s.label === "Emerging").sort((a, b) => b.momentum - a.momentum);
  const topPotential = [...scores].sort((a, b) => b.potential - a.potential).slice(0, 3);
  const topCand = [...data.whitespace_scores].filter((w) => w.candidate).sort((a, b) => b.gap - a.gap)[0];
  const fastestTa = tas.length ? [...tas].sort((a, b) => b.growth - a.growth)[0] : null;

  const countryTotals = Array.from(
    data.countries.reduce((acc, r) => {
      acc.set(r.country, (acc.get(r.country) ?? 0) + r.trials);
      return acc;
    }, new Map<string, number>()),
  )
    .map(([country, trials]) => ({ country, trials }))
    .sort((a, b) => b.trials - a.trials)
    .slice(0, 3);

  const tasSorted = [...tas].sort((a, b) => b.score - a.score);

  return (
    <div>
      <div className="hero">
        <div className="eyebrow">OPEN DATA · CLINICALTRIALS.GOV + PUBMED · UPDATED DAILY</div>
        <h2>Where is biomarker innovation moving?</h2>
        <div className="script">Find the signal.</div>
        <div className="sub">
          {scores.length} emerging clinical biomarker areas, scored on momentum, maturity and innovation potential,
          with their development pipelines, global trial activity and the therapeutic areas set to lead.
        </div>
      </div>

      <div className="hero-actions">
        <button className="st-btn primary" onClick={() => onNavigate("Rankings")}>
          Explore the rankings →
        </button>
        <button className="st-btn" onClick={() => onNavigate("Targets & Bio")}>
          Targets &amp; Bio
        </button>
        <button className="st-btn" onClick={() => onOpenCellGemma()}>
          CellGemma Lab
        </button>
        <button className="st-btn" onClick={() => onNavigate("Ask the Radar")}>
          Ask the Radar
        </button>
      </div>
      <div className="scrollcue">SCROLL TO DIVE IN</div>

      <div className="grid-4">
        <div className="st-metric">
          <div className="m-label">Biomarker areas</div>
          <div className="m-value">{scores.length}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">Trials analysed</div>
          <div className="m-value">{trialsAnalysed.toLocaleString()}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">Papers counted</div>
          <div className="m-value">{papersCounted.toLocaleString()}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">Evidence records indexed</div>
          <div className="m-value">{data.docs.length.toLocaleString()}</div>
        </div>
      </div>

      {latestCount > 0 && (
        <div className="st-callout success">
          🆕 Last update ({latestTs}): {latestCount} new papers/trials added to the evidence base. Ask the chatbot
          “What is new since the last update?”
        </div>
      )}

      <h3>Headline findings</h3>
      <ul className="bullets">
        {emerging.length > 0 && (
          <li>
            <strong>Emerging now:</strong>{" "}
            {emerging
              .slice(0, 4)
              .map((e) => e.name)
              .join(", ")}
            .
          </li>
        )}
        <li>
          <strong>Highest potential to drive innovation:</strong> {topPotential.map((p) => p.name).join(", ")}.
        </li>
        {tas.length > 0 && fastestTa && (
          <li>
            <strong>Therapeutic areas likely to lead:</strong>{" "}
            {tas
              .slice(0, 3)
              .map((t) => t.ta)
              .join(", ")}{" "}
            (of {tas.length} tracked); fastest growing: <strong>{fastestTa.ta}</strong>.
          </li>
        )}
        {topCand && (
          <li>
            <strong>Largest literature-over-trials gap:</strong> {names[topCand.area_id] ?? topCand.area_id} in{" "}
            {topCand.disease} ({topCand.pubs} papers vs {topCand.trials} trials, {config.WS_FROM}–{config.WS_TO}), a
            lead worth investigating.
          </li>
        )}
        <li>
          <strong>Most active countries (trial locations):</strong>{" "}
          {countryTotals.map((c) => `${c.country} (${c.trials.toLocaleString()})`).join(", ")}.
        </li>
      </ul>

      <h3>Momentum versus maturity</h3>
      <QuadrantChart scores={scores} shortNames={config.SHORT} colMap={config.COL} />
      <div className="st-caption">Bubble size = trials in the last 5 years. Hover a bubble for details.</div>

      {tasSorted.length > 0 && (
        <>
          <h3>Which therapeutic areas will lead biomarker innovation?</h3>
          <PlotlyChart
            data={[
              {
                type: "bar",
                orientation: "h",
                x: tasSorted.map((t) => t.score),
                y: tasSorted.map((t) => t.ta),
                marker: {
                  color: tasSorted.map((t) => t.growth),
                  colorscale: "Oranges",
                  colorbar: { title: "growth" },
                },
                hovertemplate: "<b>%{y}</b><br>Score: %{x:.1f}<extra></extra>",
              },
            ]}
            layout={{
              height: 420,
              margin: { l: 190, r: 30, t: 20, b: 45 },
              xaxis: { title: "leadership score (0–100)", gridcolor: "rgba(160,185,205,0.08)" },
              yaxis: { autorange: "reversed" },
            }}
          />
          <div className="st-caption">
            Leadership score = momentum-weighted trial exposure 40% · growth vs the previous 5 years 40% · breadth across
            biomarker areas 20%. Open <strong>Therapeutic areas</strong> for details.
          </div>
        </>
      )}

      <h3>Themes from the problem statement</h3>
      <div className="table-wrap">
        <table className="st-table">
          <thead>
            <tr>
              <th>Theme</th>
              <th>Areas</th>
              <th>Avg momentum</th>
              <th>Avg potential</th>
              <th>Trials (5y)</th>
              <th>Lead area</th>
            </tr>
          </thead>
          <tbody>
            {themes.map((t) => (
              <tr key={t.theme}>
                <td>{t.theme}</td>
                <td>{t.areas}</td>
                <td>{t.momentum.toFixed(1)}</td>
                <td>{t.potential.toFixed(1)}</td>
                <td>{t.trials_last5.toLocaleString()}</td>
                <td>{names[t.top_area] ?? t.top_area}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function KeyInsightsPage({
  scores,
  data,
  config,
  names,
  tas,
  themes,
  workspaceToken = null,
  workspaceEmail = null,
  onGoogleSignIn,
}: {
  scores: AreaScoreRow[];
  data: RadarData;
  config: RadarConfig;
  names: Record<string, string>;
  tas: TaScoreRow[];
  themes: ThemeScoreRow[];
  workspaceToken?: string | null;
  workspaceEmail?: string | null;
  onGoogleSignIn?: () => Promise<string | null>;
}) {
  const [slidesOpen, setSlidesOpen] = useState(false);
  const ins: Array<{ title: string; body: string }> = [];

  const top = [...scores].sort((a, b) => b.potential - a.potential)[0];
  if (top) {
    ins.push({
      title: "🚀 Highest potential to drive innovation",
      body: `${top.name} scores ${top.potential.toFixed(0)}/100 (momentum ${top.momentum.toFixed(0)}, ${top.label}). It combines ${Math.round(top.late_live)} live Phase 3 trials, ${(top.industry_share * 100).toFixed(0)}% industry sponsorship and activity in ${(top.geo_breadth * 16).toFixed(0)} of 16 tracked countries.`,
    });
  }

  const em = [...scores].filter((s) => s.label === "Emerging").sort((a, b) => b.momentum - a.momentum);
  if (em.length) {
    ins.push({
      title: "🌱 Emerging areas to watch",
      body:
        em
          .slice(0, 4)
          .map((r) => `${r.name} (momentum ${r.momentum.toFixed(0)}, ${r.trials_last5.toLocaleString()} trials)`)
          .join("; ") + ". High momentum, low maturity: early, fast-moving, not yet validated.",
    });
  }

  if (tas.length) {
    const fast = [...tas].sort((a, b) => b.growth - a.growth)[0];
    const largest = [...tas].sort((a, b) => b.trials_now - a.trials_now)[0];
    const mult = fast.trials_now / Math.max(fast.trials_prev, 1);
    ins.push({
      title: "🏥 Therapeutic areas likely to lead",
      body: `${tas[0].ta} ranks first on the leadership score (momentum-weighted exposure, growth and breadth); ${fast.ta} is growing fastest (${mult.toFixed(1)}× the ${config.PREV_FROM}–${config.PREV_TO} level). ${largest.ta} remains the largest by volume (${largest.trials_now.toLocaleString()} trials in ${config.WS_FROM}–${config.WS_TO}). Next on the score: ${tas
        .slice(1, 3)
        .map((t) => t.ta)
        .join(", ")}.`,
    });
  }

  const big = [...scores].sort((a, b) => b.late_live - a.late_live)[0];
  const prog = [...scores].filter((s) => s.trials_last5 >= 100).sort((a, b) => b.progression - a.progression)[0];
  if (big && prog) {
    ins.push({
      title: "🧭 Pipeline depth",
      body: `${big.name} has the largest live late-stage pipeline (${Math.round(big.late_live)} Phase 3 trials recruiting or active). ${prog.name} shows the strongest early-to-late progression (Phase 3 starts are ${prog.progression.toFixed(1)}× the Phase 2 starts of the earlier period).`,
    });
  }

  const westSet = new Set(["United States", "Canada", "France", "Germany", "United Kingdom", "Italy", "Spain", "Netherlands", "Denmark"]);
  if (data.countries_prev.length) {
    const tot = (arr: CountryRow[], c: string) => arr.filter((x) => x.country === c).reduce((s, x) => s + x.trials, 0);
    const cn = tot(data.countries, "China");
    const us = tot(data.countries, "United States");
    const cn0 = tot(data.countries_prev, "China");
    const us0 = tot(data.countries_prev, "United States");
    const nw = (arr: CountryRow[]) =>
      arr.filter((x) => !westSet.has(x.country)).reduce((s, x) => s + x.trials, 0) /
      Math.max(arr.reduce((s, x) => s + x.trials, 0), 1);
    ins.push({
      title: "🌍 Geography is shifting",
      body: `China now hosts ${((cn / Math.max(us, 1)) * 100).toFixed(0)}% as many biomarker trial sites as the US (was ${((cn0 / Math.max(us0, 1)) * 100).toFixed(0)}% in ${config.PREV_FROM}–${config.PREV_TO}). Share of trial activity outside the US, Canada and Western Europe: ${(nw(data.countries) * 100).toFixed(0)}% (was ${(nw(data.countries_prev) * 100).toFixed(0)}%).`,
    });
  }

  const byInd = [...scores].sort((a, b) => a.industry_share - b.industry_share);
  if (byInd.length) {
    const lo = byInd[0];
    const hi = byInd[byInd.length - 1];
    ins.push({
      title: "🏭 Industry versus academia",
      body: `Industry sponsors ${(hi.industry_share * 100).toFixed(0)}% of ${hi.name} trials but only ${(lo.industry_share * 100).toFixed(0)}% of ${lo.name}. Low industry share means the field is academic-led and may still be pre-commercial.`,
    });
  }

  const sortedEv = [...scores].map((s) => s.evidence_signal).sort((a, b) => a - b);
  const med = sortedEv[Math.floor(sortedEv.length / 2)] ?? 0;
  const hype = scores.filter((s) => s.momentum >= 70 && s.evidence_signal < med);
  const quiet = scores.filter((s) => s.momentum < 40 && s.maturity > 60);
  const hypeText =
    (hype.length ? `High momentum but weaker-than-median study designs: ${hype.map((h) => h.name).join(", ")}. ` : "") +
    (quiet.length ? `Quietly mature (slow growth, strong pipeline): ${quiet.map((q) => q.name).join(", ")}.` : "");
  ins.push({
    title: "⚖️ Hype versus evidence",
    body: hypeText || "No area stands out on this measure.",
  });

  if (themes.length) {
    ins.push({
      title: "🧬 Themes from the statement",
      body: `${themes.map((t) => `${t.theme} momentum ${t.momentum.toFixed(0)}`).join("; ")}. Strongest: ${themes[0].theme}.`,
    });
  }

  const g = [...scores].sort((a, b) => b.forecast_growth - a.forecast_growth)[0];
  if (g) {
    const now = data.counts
      .filter((c) => c.area_id === g.area_id && c.metric === "trials_total" && c.year === config.LAST_YEAR)
      .reduce((s, c) => s + c.value, 0);
    ins.push({
      title: "📈 Forecast leader",
      body: `${g.name} is projected to grow from ${now} new trials in ${config.LAST_YEAR} to about ${g.forecast_2030.toFixed(0)} per year by 2030 (a rough trend, not a precise prediction; see the backtest).`,
    });
  }

  const cand = [...data.whitespace_scores].filter((w) => w.candidate).sort((a, b) => b.gap - a.gap)[0];
  if (cand) {
    ins.push({
      title: "🔎 Research white space",
      body: `${names[cand.area_id] ?? cand.area_id} in ${cand.disease}: ${cand.pubs} papers against only ${cand.trials} trials (${config.WS_FROM}–${config.WS_TO}), a lead for new studies.`,
    });
  }

  const md =
    "# Biomarker Radar: key insights\n\n" +
    ins.map((i) => `## ${i.title}\n${i.body}`).join("\n\n") +
    "\n\nCounts-based research-support output; not clinical advice.\n";

  return (
    <div>
      <h2>Key insights</h2>
      <div className="st-caption">
        Generated from the current data; they update with every refresh. Each insight shows the numbers behind it.
      </div>
      <div className="grid-2">
        {ins.map((item) => (
          <div className="st-card" key={item.title}>
            <h4>{item.title}</h4>
            <p>{item.body}</p>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
        <button className="st-btn" onClick={() => downloadText("biomarker_insights.md", md, "text/markdown")}>
          Download insights (Markdown)
        </button>
        <button type="button" className="st-btn primary" onClick={() => setSlidesOpen(true)}>
          Export Insights to Google Slides
        </button>
      </div>
      <SlidesExportModal
        open={slidesOpen}
        onClose={() => setSlidesOpen(false)}
        defaultDeckTitle={`Biomarker Radar: Key Landscape Insights (${config.WS_FROM}–${config.WS_TO})`}
        slideSummaryLines={[
          `Landscape Insights Deck (${Math.max(1, Math.ceil(ins.length / 4))} formatted slides)`,
          ...ins.slice(0, 4).map((x) => x.title.replace(/^[^\w]+/, "")),
        ]}
        accessToken={workspaceToken}
        userEmail={workspaceEmail}
        onSignIn={onGoogleSignIn ?? (async () => null)}
        onExecuteExport={(token, opts) => exportInsightsToSlides(token, ins, opts)}
      />
    </div>
  );
}

export function RankingsPage({
  scores,
  cdxMap,
  defaultWeights,
  colMap,
}: {
  scores: AreaScoreRow[];
  cdxMap: Record<string, string>;
  defaultWeights: boolean;
  colMap: Record<string, string>;
}) {
  const sorted = [...scores].sort((a, b) => a.rank - b.rank);

  const downloadCsv = () => {
    const header = "rank,name,label,momentum,maturity,potential,trials_last5,pubs_last5,evidence_signal,cdx_tier,forecast_2030,stability";
    const rows = sorted.map((r) =>
      [
        r.rank,
        `"${r.name}"`,
        `"${r.label}"`,
        r.momentum.toFixed(2),
        r.maturity.toFixed(2),
        r.potential.toFixed(2),
        r.trials_last5,
        r.pubs_last5,
        (r.evidence_signal * 100).toFixed(2),
        `"${cdxMap[r.area_id] ?? "Exploratory"}"`,
        r.forecast_2030.toFixed(2),
        defaultWeights && r.top5_freq !== undefined ? r.top5_freq.toFixed(2) : "",
      ].join(","),
    );
    downloadText("biomarker_ranking.csv", [header, ...rows].join("\n"), "text/csv");
  };

  return (
    <div>
      <h2>Rankings</h2>
      <div className="table-wrap">
        <table className="st-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Area</th>
              <th>Label</th>
              <th>Momentum</th>
              <th>Maturity</th>
              <th>Potential</th>
              <th>Trials (5y)</th>
              <th>Pubs (5y)</th>
              <th>Strong-design</th>
              <th>CDx readiness</th>
              <th>2030 (fc)</th>
              <th>Top-5 stab.</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.area_id}>
                <td>{r.rank}</td>
                <td>{r.name}</td>
                <td>
                  <TagBadge label={r.label} colMap={colMap} />
                </td>
                <td>
                  <ProgressCell value={r.momentum} max={100} text={r.momentum.toFixed(0)} />
                </td>
                <td>
                  <ProgressCell value={r.maturity} max={100} text={r.maturity.toFixed(0)} />
                </td>
                <td>
                  <ProgressCell value={r.potential} max={100} text={r.potential.toFixed(0)} />
                </td>
                <td>{r.trials_last5.toLocaleString()}</td>
                <td>{r.pubs_last5.toLocaleString()}</td>
                <td>{(r.evidence_signal * 100).toFixed(0)}%</td>
                <td>{cdxMap[r.area_id] ?? "Exploratory"}</td>
                <td>{r.forecast_2030.toFixed(0)}</td>
                <td>
                  {defaultWeights && r.top5_freq !== undefined ? (
                    <ProgressCell value={r.top5_freq} max={1} text={`${(r.top5_freq * 100).toFixed(0)}%`} />
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="st-btn" onClick={downloadCsv}>
        Download ranking (CSV)
      </button>
    </div>
  );
}

const PHASE_NAME: Record<string, string> = { PHASE1: "Phase 1", PHASE2: "Phase 2", PHASE3: "Phase 3" };
const STATUS_NAME: Record<string, string> = {
  RECRUITING: "Recruiting",
  ACTIVE_NOT_RECRUITING: "Active, not recruiting",
  NOT_YET_RECRUITING: "Not yet recruiting",
  COMPLETED: "Completed",
};

export function PipelinePage({
  scores,
  data,
  config,
  names,
  colMap,
}: {
  scores: AreaScoreRow[];
  data: RadarData;
  config: RadarConfig;
  names: Record<string, string>;
  colMap: Record<string, string>;
}) {
  const areaIds = Object.keys(names);
  const [aid, setAid] = useState<string>(areaIds[0] ?? "ctdna_mrd");
  const selectedAid = areaIds.includes(aid) ? aid : areaIds[0];

  const pipe = data.pipeline;
  const byAreaPhase = new Map<string, number>();
  for (const r of pipe) {
    const k = `${r.area_id}|${r.phase}`;
    byAreaPhase.set(k, (byAreaPhase.get(k) ?? 0) + r.trials);
  }

  const orderedAreas = [...areaIds].sort(
    (a, b) => (byAreaPhase.get(`${a}|PHASE3`) ?? 0) - (byAreaPhase.get(`${b}|PHASE3`) ?? 0),
  );

  const phaseTraces = ["PHASE1", "PHASE2", "PHASE3"].map((ph) => ({
    type: "bar",
    orientation: "h",
    name: PHASE_NAME[ph],
    y: orderedAreas.map((a) => names[a]),
    x: orderedAreas.map((a) => byAreaPhase.get(`${a}|${ph}`) ?? 0),
  }));

  const pSel = pipe.filter((p) => p.area_id === selectedAid);
  const funnelTotals = ["PHASE1", "PHASE2", "PHASE3"].map((ph) => ({
    phase: PHASE_NAME[ph],
    trials: pSel.filter((r) => r.phase === ph).reduce((s, r) => s + r.trials, 0),
  }));

  const statusTraces = Object.keys(STATUS_NAME).map((st) => ({
    type: "bar",
    name: STATUS_NAME[st],
    x: ["PHASE1", "PHASE2", "PHASE3"].map((ph) => PHASE_NAME[ph]),
    y: ["PHASE1", "PHASE2", "PHASE3"].map((ph) => pSel.find((r) => r.phase === ph && r.status === st)?.trials ?? 0),
  }));

  const dr = data.derisk_disease;
  const avgLift = dr.length ? dr.reduce((s, r) => s + r.derisk_lift_pp, 0) / dr.length : 0;

  const ptMap = new Map<string, number>();
  for (const r of data.pipeline_terminated) {
    ptMap.set(r.area_id, (ptMap.get(r.area_id) ?? 0) + r.trials);
  }
  const ptSorted = Array.from(ptMap.entries())
    .map(([area_id, trials]) => ({ area: names[area_id] ?? area_id, trials }))
    .sort((a, b) => a.trials - b.trials);

  const healthRows = [...scores].sort((a, b) => b.late_live - a.late_live);

  return (
    <div>
      <h2>Development pipeline</h2>
      <div className="st-caption">
        Trials that started {config.WS_FROM}–{config.WS_TO}, by phase and current status. Terminated, withdrawn and
        unknown-status trials are not shown.
      </div>
      <PlotlyChart
        data={phaseTraces}
        layout={{
          title: "Pipeline by phase",
          barmode: "stack",
          height: 520,
          margin: { l: 250, r: 20, t: 45, b: 40 },
          xaxis: { title: "trials", gridcolor: "rgba(160,185,205,0.08)" },
        }}
      />

      <h3>Pipeline health</h3>
      <div className="table-wrap">
        <table className="st-table">
          <thead>
            <tr>
              <th>Area</th>
              <th>Label</th>
              <th>Live Phase 3 trials</th>
              <th>Live share</th>
              <th>Progression ×</th>
              <th>Trials (5y)</th>
            </tr>
          </thead>
          <tbody>
            {healthRows.map((r) => (
              <tr key={r.area_id}>
                <td>{r.name}</td>
                <td>
                  <TagBadge label={r.label} colMap={colMap} />
                </td>
                <td>{Math.round(r.late_live)}</td>
                <td>{(r.live_share * 100).toFixed(0)}%</td>
                <td>{r.progression.toFixed(1)}</td>
                <td>{r.trials_last5.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="st-field" style={{ maxWidth: 420, marginTop: "1rem" }}>
        <label>Area detail</label>
        <select className="st-select" value={selectedAid} onChange={(e) => setAid(e.target.value)}>
          {areaIds.map((id) => (
            <option key={id} value={id}>
              {names[id]}
            </option>
          ))}
        </select>
      </div>

      <div className="grid-2">
        <PlotlyChart
          data={[
            {
              type: "funnel",
              y: funnelTotals.map((f) => f.phase),
              x: funnelTotals.map((f) => f.trials),
              textinfo: "value+percent initial",
            },
          ]}
          layout={{ title: "Phase funnel", height: 330, margin: { l: 90, r: 20, t: 45, b: 30 } }}
        />
        <PlotlyChart
          data={statusTraces}
          layout={{
            title: "Status within each phase",
            barmode: "stack",
            height: 330,
            margin: { l: 55, r: 20, t: 45, b: 40 },
            yaxis: { title: "trials", gridcolor: "rgba(160,185,205,0.08)" },
          }}
        />
      </div>
      <div className="st-caption">
        Progression × is a proxy for conversion, not a measured transition rate: it compares Phase 3 starts now with Phase
        2 starts in the previous five years.
      </div>

      <h3>Biomarker de-risking & trial attrition (Phase 2/3)</h3>
      {dr.length > 0 && (
        <>
          <div className="st-caption">
            Compares Phase 2/3 termination/withdrawal rates (2016–{config.WS_TO}) for biomarker-mentioned vs.
            unstratified trials across {dr.length} diseases (positive = lower termination in biomarker cohort; negative
            often reflects refractory oncology populations). Mean diff:{" "}
            <strong>
              {avgLift >= 0 ? "+" : ""}
              {avgLift.toFixed(1)} pp
            </strong>
            .
          </div>
          <PlotlyChart
            data={[
              {
                type: "bar",
                name: "Biomarker-mentioned",
                x: dr.map((d) => d.disease),
                y: dr.map((d) => d.stratified_term_pct),
                marker: { color: "#1FB5C9" },
              },
              {
                type: "bar",
                name: "Unstratified",
                x: dr.map((d) => d.disease),
                y: dr.map((d) => d.unstratified_term_pct),
                marker: { color: "#E4572E" },
              },
            ]}
            layout={{
              title: "Phase 2/3 termination rate: biomarker-mentioned vs. unstratified",
              barmode: "group",
              height: 360,
              margin: { l: 55, r: 20, t: 45, b: 95 },
              yaxis: { title: "Termination %", gridcolor: "rgba(160,185,205,0.08)" },
            }}
          />
          <div className="table-wrap">
            <table className="st-table">
              <thead>
                <tr>
                  <th>Disease</th>
                  <th>Biomarker completed</th>
                  <th>Biomarker terminated</th>
                  <th>Biomarker term %</th>
                  <th>Unstratified term %</th>
                  <th>Attrition diff (pp)</th>
                </tr>
              </thead>
              <tbody>
                {dr.map((r) => (
                  <tr key={r.disease}>
                    <td>{r.disease}</td>
                    <td>{r.stratified_completed}</td>
                    <td>{r.stratified_terminated}</td>
                    <td>{r.stratified_term_pct}%</td>
                    <td>{r.unstratified_term_pct}%</td>
                    <td>
                      {r.derisk_lift_pp >= 0 ? "+" : ""}
                      {r.derisk_lift_pp}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {ptSorted.length > 0 && (
        <PlotlyChart
          data={[
            {
              type: "bar",
              orientation: "h",
              y: ptSorted.map((x) => x.area),
              x: ptSorted.map((x) => x.trials),
              marker: { color: "#2E86AB" },
            },
          ]}
          layout={{
            title: `Terminated & withdrawn trials (${config.WS_FROM}–${config.WS_TO})`,
            height: 430,
            margin: { l: 250, r: 20, t: 45, b: 40 },
            xaxis: { title: "trials", gridcolor: "rgba(160,185,205,0.08)" },
          }}
        />
      )}
    </div>
  );
}

export function TargetsBioPage({
  bioTargets,
  cdxList,
  cdxMap,
  preprints,
  docRoles,
  docs,
  validityScores = [],
  ontology,
  names,
  shortNames,
  onSelectArea,
  onNavigate,
  onOpenCellGemma,
  onOpenCopilot,
}: {
  bioTargets: BioTargetRow[];
  cdxList: CdxReadinessRow[];
  cdxMap: Record<string, string>;
  preprints: PreprintRow[];
  docRoles: DocRoleRow[];
  docs: DocRecord[];
  validityScores?: ValidityScoreRow[];
  ontology?: OntologyRegistryPayload;
  names: Record<string, string>;
  shortNames: Record<string, string>;
  onSelectArea?: (areaId: string) => void;
  onNavigate?: (page: string) => void;
  onOpenCellGemma?: (areaId?: string) => void;
  onOpenCopilot?: (areaId: string) => void;
}) {
  const areaIds = Object.keys(names);
  const [netScope, setNetScope] = useState<string>("All areas");
  const [modFilter, setModFilter] = useState<string>("All");
  const [stageFilter, setStageFilter] = useState<string>("All");
  const [roleFilter, setRoleFilter] = useState<string>("All");
  const [couFilter, setCouFilter] = useState<string>("All");
  const [specimenFilter, setSpecimenFilter] = useState<string>("All");

  const uniqueGenes = new Set(bioTargets.map((b) => b.gene_symbol)).size;
  const totalDrugs = Array.from(
    bioTargets.reduce((m, b) => m.set(b.gene_symbol, b.drug_count), new Map<string, number>()).values(),
  ).reduce((a, b) => a + b, 0);
  const clearedCdx = Object.values(cdxMap).filter((v) => v.startsWith("FDA-Cleared")).length;
  const ppTotal = preprints.reduce((s, p) => s + p.preprints_now, 0);
  const uniquePathways = new Set(bioTargets.map((b) => b.top_pathway).filter((p) => p && p !== "—")).size;

  const netDf = netScope === "All areas" ? bioTargets : bioTargets.filter((b) => b.area_id === netScope);
  let tShow = [...netDf];
  if (modFilter === "Small molecule") tShow = tShow.filter((t) => t.sm_tractable);
  else if (modFilter === "Antibody") tShow = tShow.filter((t) => t.ab_tractable);
  else if (modFilter === "PROTAC") tShow = tShow.filter((t) => t.protac_tractable);
  if (stageFilter !== "All") tShow = tShow.filter((t) => t.max_drug_stage === stageFilter);
  tShow.sort((a, b) => b.ot_score - a.ot_score);

  const roles = Array.from(new Set(docRoles.map((r) => r.role)));
  const roleTraces = roles.map((role) => ({
    type: "bar",
    orientation: "h",
    name: role,
    y: areaIds.map((aid) => names[aid]),
    x: areaIds.map((aid) => docRoles.filter((r) => r.area_id === aid && r.role === role).length),
  }));

  // Modality tractability breakdown by area
  const tractAreas = areaIds.filter((aid) => bioTargets.some((b) => b.area_id === aid));
  const tractTraces = [
    {
      type: "bar",
      name: "Small molecule tractable",
      x: tractAreas.map((aid) => shortNames[aid] ?? aid),
      y: tractAreas.map((aid) => bioTargets.filter((b) => b.area_id === aid && b.sm_tractable).length),
      marker: { color: "#1FB5C9" },
    },
    {
      type: "bar",
      name: "Antibody tractable",
      x: tractAreas.map((aid) => shortNames[aid] ?? aid),
      y: tractAreas.map((aid) => bioTargets.filter((b) => b.area_id === aid && b.ab_tractable).length),
      marker: { color: "#F3A712" },
    },
    {
      type: "bar",
      name: "PROTAC tractable",
      x: tractAreas.map((aid) => shortNames[aid] ?? aid),
      y: tractAreas.map((aid) => bioTargets.filter((b) => b.area_id === aid && b.protac_tractable).length),
      marker: { color: "#A78BFA" },
    },
  ];

  const docById = new Map(docs.map((d) => [d.doc_id, d]));
  const filteredRoles = (roleFilter === "All" ? docRoles : docRoles.filter((r) => r.role === roleFilter))
    .filter((r) => netScope === "All areas" || r.area_id === netScope)
    .slice(0, 16);

  const ppMap = new Map(preprints.map((p) => [p.area_id, p]));

  const couOptions = Array.from(new Set(validityScores.map((v) => v.primary_cou)));
  const specimenOptions = Array.from(new Set(validityScores.map((v) => v.specimen))).sort();
  const filteredValidity = validityScores.filter(
    (v) =>
      (netScope === "All areas" || v.area_id === netScope) &&
      (couFilter === "All" || v.primary_cou === couFilter) &&
      (specimenFilter === "All" || v.specimen === specimenFilter),
  );
  const validityForChart = [...filteredValidity].sort((a, b) => a.validity_score - b.validity_score);
  const validityTraces = [
    {
      type: "bar",
      orientation: "h",
      name: "Disease association (0–25)",
      y: validityForChart.map((v) => shortNames[v.area_id] ?? v.name),
      x: validityForChart.map((v) => v.disease_association),
      marker: { color: "#1FB5C9" },
    },
    {
      type: "bar",
      orientation: "h",
      name: "Clinical outcomes (0–25)",
      y: validityForChart.map((v) => shortNames[v.area_id] ?? v.name),
      x: validityForChart.map((v) => v.clinical_outcomes),
      marker: { color: "#21C372" },
    },
    {
      type: "bar",
      orientation: "h",
      name: "Assay verification (0–25)",
      y: validityForChart.map((v) => shortNames[v.area_id] ?? v.name),
      x: validityForChart.map((v) => v.assay_verification),
      marker: { color: "#F3A712" },
    },
    {
      type: "bar",
      orientation: "h",
      name: "Multi-source breadth (0–25)",
      y: validityForChart.map((v) => shortNames[v.area_id] ?? v.name),
      x: validityForChart.map((v) => v.multi_source_breadth),
      marker: { color: "#A78BFA" },
    },
  ];

  return (
    <div>
      <h2>Bioinformatics, Knowledge Graph &amp; CDx Readiness</h2>
      <div className="st-caption">
        Interactive biomedical knowledge graph linking biomarker areas to Open Targets genes, Reactome pathways,
        clinical/approved drugs, FDA CDx readiness, and literature biomarker roles.
      </div>

      <div className="grid-5">
        <div className="st-metric">
          <div className="m-label">Anchored genes</div>
          <div className="m-value">{uniqueGenes}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">Reactome pathways</div>
          <div className="m-value">{uniquePathways}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">Clinical / approved drugs</div>
          <div className="m-value">{totalDrugs}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">FDA-cleared CDx areas</div>
          <div className="m-value">{clearedCdx}</div>
        </div>
        <div className="st-metric">
          <div className="m-label">Preprints (bioRxiv/medRxiv)</div>
          <div className="m-value">{ppTotal ? ppTotal.toLocaleString() : "Sync Bio & CDx"}</div>
        </div>
      </div>

      <h3>Interactive Biomedical Knowledge Graph (Area → Gene → Pathway → Drug → Disease)</h3>
      <div className="st-field" style={{ maxWidth: 420 }}>
        <label>Filter network &amp; tables by biomarker area</label>
        <select className="st-select" value={netScope} onChange={(e) => setNetScope(e.target.value)}>
          <option value="All areas">All areas</option>
          {areaIds.map((id) => (
            <option key={id} value={id}>
              {names[id]}
            </option>
          ))}
        </select>
      </div>
      <KnowledgeGraph
        targets={netDf}
        cdxList={cdxList}
        ontology={ontology}
        names={names}
        shortNames={shortNames}
        scopeArea={netScope}
        onSelectArea={setNetScope}
        onOpenExplorer={(areaId) => {
          onSelectArea?.(areaId);
          onNavigate?.("Area explorer");
        }}
        onOpenCellGemma={(areaId) => {
          if (onOpenCellGemma) onOpenCellGemma(areaId);
          else onNavigate?.("Ask the Radar");
        }}
      />

      <OntologyExplorer
        ontology={ontology}
        names={names}
        onFilterGraphArea={(aid) => setNetScope(aid)}
        onOpenCopilot={(aid) => onOpenCopilot?.(aid)}
      />

      <h3>Context-of-Use (CoU) &amp; Biomarker Validity Index (Discovery → Qualified CDx)</h3>
      <div className="st-caption">
        Harmonizes each biomarker area by primary Context-of-Use (FDA-NIH BEST taxonomy), specimen matrix, assay
        platform, and a 4-pillar Validity Index (0–100) bridging exploratory discovery to FDA/EMA qualification.
      </div>

      <div className="kg-toolbar" style={{ marginBottom: "0.75rem" }}>
        <div className="chip-list" aria-label="Filter by Context-of-Use">
          {["All", ...couOptions].map((cou) => (
            <button
              key={cou}
              type="button"
              className={`chip-btn ${couFilter === cou ? "selected" : ""}`}
              onClick={() => setCouFilter(cou)}
            >
              {cou}
            </button>
          ))}
        </div>
        <div className="st-field" style={{ minWidth: 230, marginBottom: 0 }}>
          <label htmlFor="specimen-filter">Specimen matrix</label>
          <select
            id="specimen-filter"
            className="st-select"
            value={specimenFilter}
            onChange={(e) => setSpecimenFilter(e.target.value)}
          >
            <option value="All">All specimen matrices</option>
            {specimenOptions.map((sp) => (
              <option key={sp} value={sp}>
                {sp}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filteredValidity.length > 0 ? (
        <>
          <PlotlyChart
            data={validityTraces}
            layout={{
              title: "Biomarker Validity Index Breakdown (4 Translational Pillars, 0–100)",
              barmode: "stack",
              height: Math.max(280, Math.min(540, 120 + filteredValidity.length * 26)),
              margin: { l: 175, r: 25, t: 45, b: 40 },
              xaxis: { title: "Validity Index (0–100)", range: [0, 102], gridcolor: "rgba(160,185,205,0.08)" },
            }}
          />

          <div className="table-wrap">
            <table className="st-table">
              <thead>
                <tr>
                  <th>Area</th>
                  <th>Primary CoU</th>
                  <th>Specimen matrix</th>
                  <th>Assay platform</th>
                  <th>Validity Index</th>
                  <th>Qualification stage</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredValidity.map((v) => (
                  <tr key={v.area_id}>
                    <td>
                      <strong>{v.name}</strong>
                    </td>
                    <td>
                      <span className="cou-badge">{v.primary_cou}</span>
                    </td>
                    <td>{v.specimen}</td>
                    <td>{v.assay}</td>
                    <td>
                      <ProgressCell value={v.validity_score} max={100} text={`${v.validity_score}/100`} />
                    </td>
                    <td>
                      <span className={stageBadgeClass(v.qualification_stage)}>{v.qualification_stage}</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="st-btn sm"
                        onClick={() => onOpenCopilot?.(v.area_id)}
                      >
                        Build Brief →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="st-callout info">
          No biomarker areas match the selected Context-of-Use and Specimen filter combination.
        </div>
      )}

      <h3>Modality Tractability Landscape Across Biomarker Areas</h3>
      {tractAreas.length > 0 && (
        <PlotlyChart
          data={tractTraces}
          layout={{
            title: "Open Targets druggability by modality (Small Molecule, Antibody, PROTAC)",
            barmode: "group",
            height: 360,
            margin: { l: 45, r: 20, t: 45, b: 95 },
            yaxis: { title: "Tractable anchor genes", gridcolor: "rgba(160,185,205,0.08)" },
          }}
        />
      )}

      <h3>Target tractability &amp; drug discovery pipeline (Open Targets v4)</h3>
      <div className="grid-2">
        <div className="st-field">
          <label>Filter by modality tractability</label>
          <select className="st-select" value={modFilter} onChange={(e) => setModFilter(e.target.value)}>
            <option value="All">All</option>
            <option value="Small molecule">Small molecule</option>
            <option value="Antibody">Antibody</option>
            <option value="PROTAC">PROTAC</option>
          </select>
        </div>
        <div className="st-field">
          <label>Filter by max drug stage</label>
          <select className="st-select" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
            <option value="All">All</option>
            <option value="APPROVAL">APPROVAL</option>
            <option value="PHASE_3">PHASE_3</option>
            <option value="PHASE_2">PHASE_2</option>
          </select>
        </div>
      </div>

      <div className="table-wrap">
        <table className="st-table">
          <thead>
            <tr>
              <th>Gene</th>
              <th>Area</th>
              <th>OT score</th>
              <th>Reactome pathway</th>
              <th>SM</th>
              <th>AB</th>
              <th>PROTAC</th>
              <th>Max stage</th>
              <th>Approved drugs</th>
              <th>Clinical candidates</th>
            </tr>
          </thead>
          <tbody>
            {tShow.map((t, i) => (
              <tr key={`${t.area_id}-${t.gene_symbol}-${i}`}>
                <td>
                  <strong>{t.gene_symbol}</strong>
                </td>
                <td>{names[t.area_id] ?? t.area_id}</td>
                <td>{t.ot_score.toFixed(2)}</td>
                <td>{t.top_pathway}</td>
                <td>{t.sm_tractable ? "✓" : "—"}</td>
                <td>{t.ab_tractable ? "✓" : "—"}</td>
                <td>{t.protac_tractable ? "✓" : "—"}</td>
                <td>{t.max_drug_stage}</td>
                <td>{t.approved_drugs}</td>
                <td>{t.clinical_drugs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Clinical biomarker roles &amp; named entities (from evidence corpus)</h3>
      {docRoles.length > 0 && (
        <PlotlyChart
          data={roleTraces}
          layout={{
            title: "How biomarkers are used across indexed abstracts & trials",
            barmode: "stack",
            height: 480,
            margin: { l: 250, r: 20, t: 45, b: 40 },
            xaxis: { title: "Indexed records", gridcolor: "rgba(160,185,205,0.08)" },
          }}
        />
      )}

      <div className="chip-list" style={{ margin: "0.65rem 0 0.75rem" }}>
        {["All", ...roles].map((r) => (
          <button
            key={r}
            type="button"
            className={`chip-btn ${roleFilter === r ? "selected" : ""}`}
            onClick={() => setRoleFilter(r)}
          >
            {r}
          </button>
        ))}
      </div>

      {filteredRoles.length > 0 && (
        <div className="table-wrap">
          <table className="st-table">
            <thead>
              <tr>
                <th>Record</th>
                <th>Area</th>
                <th>Clinical role</th>
                <th>Extracted entities</th>
                <th>Title</th>
              </tr>
            </thead>
            <tbody>
              {filteredRoles.map((r) => {
                const doc = docById.get(r.doc_id);
                return (
                  <tr key={r.doc_id}>
                    <td>
                      <code className="inline">{doc?.ref ?? r.doc_id}</code>
                    </td>
                    <td>{shortNames[r.area_id] ?? r.area_id}</td>
                    <td>{r.role}</td>
                    <td>{r.entities || "—"}</td>
                    <td>{doc?.title ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h3>FDA CDx / IVD readiness &amp; preprint velocity</h3>
      <div className="table-wrap">
        <table className="st-table">
          <thead>
            <tr>
              <th>Area</th>
              <th>CDx readiness</th>
              <th>openFDA PMA</th>
              <th>Preprints (5y)</th>
              <th>Preprint growth ×</th>
              <th>Named biomarkers</th>
              <th>Regulatory notes</th>
            </tr>
          </thead>
          <tbody>
            {cdxList.map((c) => {
              const pp = ppMap.get(c.area_id);
              return (
                <tr key={c.area_id}>
                  <td>{names[c.area_id] ?? c.area_id}</td>
                  <td>{c.cdx_tier}</td>
                  <td>{c.fda_pma_hits ?? "—"}</td>
                  <td>{pp ? pp.preprints_now.toLocaleString() : "—"}</td>
                  <td>{pp ? `${pp.preprint_growth.toFixed(2)}×` : "—"}</td>
                  <td>{c.anchor_entities}</td>
                  <td>{c.cdx_note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
