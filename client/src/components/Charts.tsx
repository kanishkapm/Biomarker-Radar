import { PlotlyChart } from "./PlotlyChart";
import type { AreaScoreRow, BioTargetRow } from "../types";

export function QuadrantChart({
  scores,
  shortNames,
  colMap,
}: {
  scores: AreaScoreRow[];
  shortNames: Record<string, string>;
  colMap: Record<string, string>;
}) {
  const W = 1040;
  const H = 540;
  const X0 = -4;
  const X1 = 104;
  const minMom = Math.min(...scores.map((s) => s.momentum));
  const maxMom = Math.max(...scores.map((s) => s.momentum));
  const Y0 = Math.max(0, minMom - 8);
  const Y1 = Math.min(100, maxMom + 8);

  const pxX = (v: number) => ((v - X0) / (X1 - X0)) * W;
  const pxY = (v: number) => ((v - Y0) / (Y1 - Y0)) * H;

  const maxVol = Math.max(1, ...scores.map((s) => Math.max(1, s.trials_last5)));
  const diamMap = new Map<string, number>();
  const pts = new Map<string, [number, number, number]>();
  const boxes: Array<[number, number, number, number]> = [];

  for (const s of scores) {
    const vol = Math.max(1, s.trials_last5);
    const d = 12 + 20 * Math.sqrt(vol / maxVol);
    diamMap.set(s.area_id, d);
    const x = pxX(s.maturity);
    const y = pxY(s.momentum);
    const r = d / 2;
    pts.set(s.area_id, [x, y, r]);
    boxes.push([x - r, y - r, x + r, y + r]);
  }

  const overlap = (b: [number, number, number, number]) =>
    boxes.reduce(
      (sum, o) => sum + Math.max(0, Math.min(b[2], o[2]) - Math.max(b[0], o[0])) * Math.max(0, Math.min(b[3], o[3]) - Math.max(b[1], o[1])),
      0,
    );

  const pos: Record<string, string> = {};
  const sorted = [...scores].sort((a, b) => b.trials_last5 - a.trials_last5);
  for (const s of sorted) {
    const [x, y, r] = pts.get(s.area_id)!;
    const lblText = shortNames[s.area_id] ?? s.area_id;
    const w = 6.4 * lblText.length + 4;
    const h = 14;
    const g = 3;
    const cands: Array<[string, [number, number, number, number]]> = [
      ["top center", [x - w / 2, y + r + g, x + w / 2, y + r + g + h]],
      ["bottom center", [x - w / 2, y - r - g - h, x + w / 2, y - r - g]],
      ["middle right", [x + r + g, y - h / 2, x + r + g + w, y + h / 2]],
      ["middle left", [x - r - g - w, y - h / 2, x - r - g, y + h / 2]],
      ["top right", [x + r * 0.7, y + r * 0.7, x + r * 0.7 + w, y + r * 0.7 + h]],
      ["top left", [x - r * 0.7 - w, y + r * 0.7, x - r * 0.7, y + r * 0.7 + h]],
      ["bottom right", [x + r * 0.7, y - r * 0.7 - h, x + r * 0.7 + w, y - r * 0.7]],
      ["bottom left", [x - r * 0.7 - w, y - r * 0.7 - h, x - r * 0.7, y - r * 0.7]],
    ];
    let bestName = cands[0][0];
    let bestBox = cands[0][1];
    let bestCost = Infinity;
    for (const [cName, b] of cands) {
      const outside = Math.max(0, -b[0]) + Math.max(0, b[2] - W) + Math.max(0, -b[1]) + Math.max(0, b[3] - H);
      const cost = overlap(b) + outside * 50;
      if (cost < bestCost) {
        bestCost = cost;
        bestName = cName;
        bestBox = b;
      }
    }
    pos[s.area_id] = bestName;
    boxes.push(bestBox);
  }

  const traces: any[] = [];
  for (const lbl of ["Emerging", "Growing", "Established", "Niche / slow"]) {
    const d = scores.filter((s) => s.label === lbl);
    if (!d.length) continue;
    traces.push({
      type: "scatter",
      x: d.map((s) => s.maturity),
      y: d.map((s) => s.momentum),
      mode: "markers+text",
      name: lbl,
      text: d.map((s) => shortNames[s.area_id] ?? s.area_id),
      textposition: d.map((s) => pos[s.area_id]),
      textfont: { size: 11, color: "#D5E2EE" },
      marker: {
        size: d.map((s) => diamMap.get(s.area_id)),
        sizemode: "diameter",
        color: colMap[lbl],
        opacity: 0.85,
        line: { width: 1.5, color: "rgba(255,255,255,0.55)" },
      },
      customdata: d.map((s) => [s.name, s.trials_last5, s.potential]),
      hovertemplate:
        `<b>%{customdata[0]}</b><br>${lbl}<br>Momentum %{y:.0f} · Maturity %{x:.0f}` +
        "<br>Innovation potential %{customdata[2]:.0f}<br>Trials (5y) %{customdata[1]:,}<extra></extra>",
    });
  }

  const annotations = [
    [X0 + 1, Y1 - 1, "EMERGING", "left"],
    [X1 - 1, Y1 - 1, "GROWING", "right"],
    [X1 - 1, Y0 + 1, "ESTABLISHED", "right"],
    [X0 + 1, Y0 + 1, "NICHE / SLOW", "left"],
  ].map(([xx, yy, t, anchor]) => ({
    x: xx,
    y: yy,
    text: t,
    showarrow: false,
    xanchor: anchor,
    yanchor: Number(yy) > 50 ? "top" : "bottom",
    font: { size: 11, color: "rgba(160,185,205,0.45)" },
  }));

  const layout = {
    height: H + 80,
    margin: { l: 55, r: 15, t: 40, b: 48 },
    xaxis: { range: [X0, X1], title: "Maturity: closer to the clinic →", showgrid: false, zeroline: false },
    yaxis: { range: [Y0, Y1], title: "Momentum: accelerating →", gridcolor: "rgba(160,185,205,0.08)", zeroline: false },
    legend: { orientation: "h", y: 1.07, x: 0, title: { text: "" } },
    hoverlabel: { bgcolor: "#0B1524", bordercolor: "#1FB5C9", font: { size: 12 } },
    annotations,
    shapes: [
      { type: "line", x0: X0, x1: X1, y0: 50, y1: 50, line: { dash: "dot", color: "rgba(160,185,205,0.35)", width: 1.5 } },
      { type: "line", x0: 50, x1: 50, y0: Y0, y1: Y1, line: { dash: "dot", color: "rgba(160,185,205,0.35)", width: 1.5 } },
    ],
  };

  return <PlotlyChart data={traces} layout={layout} />;
}

export function BioNetworkChart({
  targets,
  names,
  shortNames,
}: {
  targets: BioTargetRow[];
  names: Record<string, string>;
  shortNames: Record<string, string>;
}) {
  const sub = targets.slice(0, 36);
  const areas = Array.from(new Set(sub.map((r) => r.area_id)));
  const genes = Array.from(new Set(sub.map((r) => r.gene_symbol)));
  const diseases = Array.from(new Set(sub.map((r) => r.top_disease)));

  const pos = new Map<string, [number, number]>();
  areas.forEach((a, i) => pos.set(`area:${a}`, [0.0, 1.0 - (i + 0.5) / Math.max(areas.length, 1)]));
  genes.forEach((g, i) => pos.set(`gene:${g}`, [0.5, 1.0 - (i + 0.5) / Math.max(genes.length, 1)]));
  diseases.forEach((d, i) => pos.set(`dis:${d}`, [1.0, 1.0 - (i + 0.5) / Math.max(diseases.length, 1)]));

  const ex: Array<number | null> = [];
  const ey: Array<number | null> = [];
  for (const r of sub) {
    const [x0, y0] = pos.get(`area:${r.area_id}`)!;
    const [x1, y1] = pos.get(`gene:${r.gene_symbol}`)!;
    const [x2, y2] = pos.get(`dis:${r.top_disease}`)!;
    ex.push(x0, x1, null, x1, x2, null);
    ey.push(y0, y1, null, y1, y2, null);
  }

  const makeNodes = (
    kind: string,
    items: string[],
    labelFn: (k: string) => string,
    color: string,
    textposition: string,
    size: number,
    name: string,
  ) => ({
    type: "scatter",
    x: items.map((k) => pos.get(`${kind}:${k}`)![0]),
    y: items.map((k) => pos.get(`${kind}:${k}`)![1]),
    mode: "markers+text",
    name,
    text: items.map(labelFn),
    textposition,
    textfont: { size: 10.5, color: "#D5E2EE" },
    marker: { size, color, line: { width: 1, color: "#04080F" } },
    hoverinfo: "text",
  });

  const traces = [
    {
      type: "scatter",
      x: ex,
      y: ey,
      mode: "lines",
      line: { width: 1, color: "rgba(120,200,220,0.22)" },
      hoverinfo: "skip",
      showlegend: false,
    },
    makeNodes("area", areas, (a) => shortNames[a] ?? names[a] ?? a, "#1FB5C9", "middle left", 13, "Biomarker area"),
    makeNodes("gene", genes, (g) => g, "#F3A712", "top center", 11, "Target gene (Open Targets)"),
    makeNodes("dis", diseases, (d) => (d.length > 28 ? `${d.slice(0, 28)}…` : d), "#E4572E", "middle right", 12, "Linked disease"),
  ];

  const layout = {
    height: Math.max(460, 22 * Math.max(areas.length, genes.length, diseases.length)),
    margin: { l: 155, r: 185, t: 35, b: 10 },
    xaxis: { range: [-0.38, 1.42], showgrid: false, zeroline: false, showticklabels: false },
    yaxis: { range: [-0.04, 1.04], showgrid: false, zeroline: false, showticklabels: false },
    legend: { orientation: "h", y: 1.04, x: 0 },
  };

  return <PlotlyChart data={traces} layout={layout} />;
}
