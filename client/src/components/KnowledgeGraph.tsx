import { useMemo, useState } from "react";
import type { BioTargetRow, CdxReadinessRow, OntologyRegistryPayload } from "../types";

export type KgNodeKind = "area" | "gene" | "pathway" | "drug" | "disease";

export interface KgNode {
  id: string;
  kind: KgNodeKind;
  label: string;
  subtitle?: string;
  ontologyId?: string;
  ontologyMeta?: string;
  score?: number;
  meta?: BioTargetRow;
  areaId?: string;
  cdxTier?: string;
}

export interface KgEdge {
  id: string;
  source: string;
  target: string;
  predicate: "biomarker_anchor" | "involved_in" | "targeted_by" | "associated_with";
}

const NODE_COLORS: Record<KgNodeKind, string> = {
  area: "#1FB5C9",
  gene: "#F3A712",
  pathway: "#A78BFA",
  drug: "#21C372",
  disease: "#E4572E",
};

const NODE_LABELS: Record<KgNodeKind, string> = {
  area: "Biomarker area",
  gene: "Target gene",
  pathway: "Reactome pathway",
  drug: "Drug / agent",
  disease: "Disease",
};

function parseDrugList(row: BioTargetRow): string[] {
  const combined = `${row.approved_drugs ?? ""}, ${row.clinical_drugs ?? ""}`;
  return Array.from(
    new Set(
      combined
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s && s !== "None" && s !== "—" && s !== "N/A"),
    ),
  ).slice(0, 2);
}

function buildKnowledgeGraph(
  targets: BioTargetRow[],
  cdxList: CdxReadinessRow[],
  names: Record<string, string>,
  shortNames: Record<string, string>,
  options: {
    showPathways: boolean;
    showDrugs: boolean;
    showDiseases: boolean;
    maxTargets: number;
    ontology?: OntologyRegistryPayload;
  },
): { nodes: KgNode[]; edges: KgEdge[]; allTriples: Array<{ subject: string; predicate: string; object: string; ot_score: number }> } {
  const cdxByArea = new Map(cdxList.map((c) => [c.area_id, c.cdx_tier]));
  const areaOntMap = new Map((options.ontology?.areas ?? []).map((a) => [a.area_id, a]));
  const geneOntMap = new Map((options.ontology?.genes ?? []).map((g) => [g.symbol, g]));
  const disOntList = options.ontology?.diseases ?? [];
  const allTriples: Array<{ subject: string; predicate: string; object: string; ot_score: number }> = [];

  for (const t of targets) {
    const areaLbl = names[t.area_id] ?? t.area_id;
    allTriples.push({ subject: areaLbl, predicate: "biomarker_anchor", object: t.gene_symbol, ot_score: t.ot_score });
    if (t.top_pathway && t.top_pathway !== "—") {
      allTriples.push({ subject: t.gene_symbol, predicate: "involved_in", object: t.top_pathway, ot_score: t.ot_score });
    }
    for (const d of parseDrugList(t)) {
      allTriples.push({ subject: t.gene_symbol, predicate: "targeted_by", object: d, ot_score: t.ot_score });
    }
    if (t.top_disease) {
      allTriples.push({ subject: t.gene_symbol, predicate: "associated_with", object: t.top_disease, ot_score: t.ot_score });
    }
  }

  const subset = [...targets].sort((a, b) => b.ot_score - a.ot_score).slice(0, options.maxTargets);
  const nodeMap = new Map<string, KgNode>();
  const edgeMap = new Map<string, KgEdge>();

  const ensureNode = (node: KgNode) => {
    if (!nodeMap.has(node.id)) nodeMap.set(node.id, node);
  };
  const addEdge = (source: string, target: string, predicate: KgEdge["predicate"]) => {
    const id = `${source}|${predicate}|${target}`;
    if (!edgeMap.has(id)) edgeMap.set(id, { id, source, target, predicate });
  };

  for (const t of subset) {
    const areaId = `area:${t.area_id}`;
    const geneId = `gene:${t.gene_symbol}`;
    const aOnt = areaOntMap.get(t.area_id);
    const gOnt = geneOntMap.get(t.gene_symbol);

    ensureNode({
      id: areaId,
      kind: "area",
      label: shortNames[t.area_id] ?? names[t.area_id] ?? t.area_id,
      subtitle: names[t.area_id] ?? t.area_id,
      ontologyId: aOnt ? `${aOnt.ncit_id} · ${aOnt.efo_id}` : undefined,
      ontologyMeta: aOnt ? `${aOnt.best_category} · ${aOnt.specimen_id} (${aOnt.specimen_class})` : undefined,
      areaId: t.area_id,
      cdxTier: cdxByArea.get(t.area_id) ?? "Exploratory",
    });

    ensureNode({
      id: geneId,
      kind: "gene",
      label: t.gene_symbol,
      subtitle: `${t.ensembl_id} · ${t.approved_name || t.gene_symbol}`,
      ontologyId: gOnt ? `${gOnt.hgnc_id} · UniProt:${gOnt.uniprot_id}` : t.ensembl_id,
      ontologyMeta: gOnt ? `${gOnt.go_id} (${gOnt.go_process})` : undefined,
      score: t.ot_score,
      meta: t,
      areaId: t.area_id,
    });

    addEdge(areaId, geneId, "biomarker_anchor");

    if (options.showPathways && t.top_pathway && t.top_pathway !== "—") {
      const pId = `pathway:${t.top_pathway}`;
      ensureNode({
        id: pId,
        kind: "pathway",
        label: t.top_pathway.length > 26 ? `${t.top_pathway.slice(0, 25)}…` : t.top_pathway,
        subtitle: t.top_pathway,
        ontologyId: "Reactome Pathway",
      });
      addEdge(geneId, pId, "involved_in");
    }

    if (options.showDrugs) {
      for (const dr of parseDrugList(t)) {
        const dId = `drug:${dr}`;
        ensureNode({
          id: dId,
          kind: "drug",
          label: dr.length > 22 ? `${dr.slice(0, 21)}…` : dr,
          subtitle: `${dr} (${t.max_drug_stage})`,
          ontologyId: `Stage: ${t.max_drug_stage}`,
        });
        addEdge(geneId, dId, "targeted_by");
      }
    }

    if (options.showDiseases && t.top_disease) {
      const disId = `disease:${t.top_disease}`;
      const dOnt = disOntList.find(
        (d) =>
          t.top_disease.toLowerCase().includes(d.label.toLowerCase()) ||
          d.synonyms.some((s) => t.top_disease.toLowerCase().includes(s.toLowerCase())),
      );
      ensureNode({
        id: disId,
        kind: "disease",
        label: t.top_disease.length > 26 ? `${t.top_disease.slice(0, 25)}…` : t.top_disease,
        subtitle: t.top_disease,
        ontologyId: dOnt?.id,
        ontologyMeta: dOnt ? `is_a ${dOnt.parentClass}` : undefined,
      });
      addEdge(geneId, disId, "associated_with");
    }
  }

  return {
    nodes: Array.from(nodeMap.values()),
    edges: Array.from(edgeMap.values()),
    allTriples,
  };
}

function layoutGraph(
  nodes: KgNode[],
  edges: KgEdge[],
  mode: "constellation" | "layered",
  width: number,
  height: number,
): Map<string, { x: number; y: number }> {
  const pos = new Map<string, { x: number; y: number }>();
  if (!nodes.length) return pos;

  const activeKinds: KgNodeKind[] = ["area", "gene", "pathway", "drug", "disease"].filter((k) =>
    nodes.some((n) => n.kind === k),
  ) as KgNodeKind[];

  if (mode === "layered") {
    const padX = 165;
    const padY = 44;
    const usableW = width - padX * 2;
    const usableH = height - padY * 2;
    activeKinds.forEach((kind, colIdx) => {
      const colNodes = nodes.filter((n) => n.kind === kind);
      const x = activeKinds.length === 1 ? width / 2 : padX + (colIdx / (activeKinds.length - 1)) * usableW;
      colNodes.forEach((n, rowIdx) => {
        const y = padY + ((rowIdx + 0.5) / Math.max(colNodes.length, 1)) * usableH;
        pos.set(n.id, { x, y });
      });
    });
    return pos;
  }

  // Deterministic ring + force-directed spring relaxation for Constellation mode
  const cx = width / 2;
  const cy = height / 2;
  const radiusByKind: Record<KgNodeKind, number> = {
    gene: 120,
    area: 235,
    pathway: 260,
    drug: 310,
    disease: 280,
  };

  nodes.forEach((n, idx) => {
    const angle = (idx / Math.max(nodes.length, 1)) * Math.PI * 2;
    const r = radiusByKind[n.kind];
    pos.set(n.id, {
      x: cx + Math.cos(angle) * r * 1.25,
      y: cy + Math.sin(angle) * r * 0.85,
    });
  });

  const vel = new Map<string, { vx: number; vy: number }>();
  for (const n of nodes) vel.set(n.id, { vx: 0, vy: 0 });

  for (let iter = 0; iter < 90; iter++) {
    // Repulsion between all pairs
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const pa = pos.get(a.id)!;
        const pb = pos.get(b.id)!;
        const dx = pa.x - pb.x;
        const dy = pa.y - pb.y;
        const dist2 = Math.max(dx * dx + dy * dy, 64);
        const dist = Math.sqrt(dist2);
        const force = 2600 / dist2;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        vel.get(a.id)!.vx += fx;
        vel.get(a.id)!.vy += fy;
        vel.get(b.id)!.vx -= fx;
        vel.get(b.id)!.vy -= fy;
      }
    }

    // Spring attraction along edges
    for (const e of edges) {
      const pa = pos.get(e.source);
      const pb = pos.get(e.target);
      if (!pa || !pb) continue;
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const dist = Math.max(Math.sqrt(dx * dx + dy * dy), 1);
      const targetLen = 115;
      const k = (dist - targetLen) * 0.035;
      const fx = (dx / dist) * k;
      const fy = (dy / dist) * k;
      vel.get(e.source)!.vx += fx;
      vel.get(e.source)!.vy += fy;
      vel.get(e.target)!.vx -= fx;
      vel.get(e.target)!.vy -= fy;
    }

    // Centering gravity + boundary clamp
    for (const n of nodes) {
      const p = pos.get(n.id)!;
      const v = vel.get(n.id)!;
      v.vx = (v.vx + (cx - p.x) * 0.008) * 0.72;
      v.vy = (v.vy + (cy - p.y) * 0.011) * 0.72;
      p.x = Math.min(width - 115, Math.max(115, p.x + v.vx));
      p.y = Math.min(height - 38, Math.max(42, p.y + v.vy));
    }
  }

  return pos;
}

export function KnowledgeGraph({
  targets,
  cdxList,
  ontology,
  names,
  shortNames,
  scopeArea,
  onSelectArea,
  onOpenExplorer,
  onOpenCellGemma,
}: {
  targets: BioTargetRow[];
  cdxList: CdxReadinessRow[];
  ontology?: OntologyRegistryPayload;
  names: Record<string, string>;
  shortNames: Record<string, string>;
  scopeArea: string;
  onSelectArea: (areaId: string) => void;
  onOpenExplorer?: (areaId: string) => void;
  onOpenCellGemma?: (areaId?: string) => void;
}) {
  const [layoutMode, setLayoutMode] = useState<"constellation" | "layered">("layered");
  const [showPathways, setShowPathways] = useState(true);
  const [showDrugs, setShowDrugs] = useState(true);
  const [showDiseases, setShowDiseases] = useState(true);
  const [specimenClass, setSpecimenClass] = useState<string>("All");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const areaClassMap = useMemo(
    () => new Map((ontology?.areas ?? []).map((a) => [a.area_id, a.specimen_class])),
    [ontology],
  );
  const specimenClasses = useMemo(
    () => ["All", ...Array.from(new Set((ontology?.areas ?? []).map((a) => a.specimen_class)))],
    [ontology],
  );

  const filteredTargets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return targets.filter((t) => {
      if (specimenClass !== "All" && areaClassMap.get(t.area_id) !== specimenClass) return false;
      if (!q) return true;
      return (
        t.gene_symbol.toLowerCase().includes(q) ||
        t.top_pathway.toLowerCase().includes(q) ||
        t.top_disease.toLowerCase().includes(q) ||
        t.approved_drugs.toLowerCase().includes(q) ||
        t.clinical_drugs.toLowerCase().includes(q) ||
        (names[t.area_id] ?? "").toLowerCase().includes(q)
      );
    });
  }, [targets, search, names, specimenClass, areaClassMap]);

  const { nodes, edges, allTriples } = useMemo(
    () =>
      buildKnowledgeGraph(filteredTargets, cdxList, names, shortNames, {
        showPathways,
        showDrugs,
        showDiseases,
        maxTargets: scopeArea === "All areas" && !search.trim() && specimenClass === "All" ? 18 : 30,
        ontology,
      }),
    [filteredTargets, cdxList, names, shortNames, showPathways, showDrugs, showDiseases, scopeArea, search, specimenClass, ontology],
  );

  const W = 1080;
  const H = Math.max(520, Math.min(760, 26 * Math.max(nodes.length / 2.2, 16)));
  const positions = useMemo(() => layoutGraph(nodes, edges, layoutMode, W, H), [nodes, edges, layoutMode, H]);

  const activeFocusId = hoveredId ?? selectedId;
  const neighborSet = useMemo(() => {
    const set = new Set<string>();
    if (!activeFocusId) return set;
    set.add(activeFocusId);
    for (const e of edges) {
      if (e.source === activeFocusId) set.add(e.target);
      if (e.target === activeFocusId) set.add(e.source);
    }
    return set;
  }, [activeFocusId, edges]);

  const selectedNode = useMemo(() => nodes.find((n) => n.id === selectedId) ?? null, [nodes, selectedId]);
  const selectedEdges = useMemo(
    () => (selectedId ? edges.filter((e) => e.source === selectedId || e.target === selectedId) : []),
    [edges, selectedId],
  );
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const downloadTriples = () => {
    const header = "subject,predicate,object,ot_score";
    const lines = allTriples.map(
      (r) => `"${r.subject.replace(/"/g, '""')}","${r.predicate}","${r.object.replace(/"/g, '""')}",${r.ot_score.toFixed(2)}`,
    );
    const blob = new Blob([[header, ...lines].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "biomarker_knowledge_graph_triples.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadJsonLd = async () => {
    try {
      const res = await fetch("/api/ontology/jsonld");
      const doc = await res.json();
      const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/ld+json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "biomarker_radar_ontology.jsonld";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // silent fallback
    }
  };

  return (
    <div className="kg-shell">
      <div className="kg-toolbar">
        <div className="kg-toolbar-left">
          <input
            className="st-input"
            style={{ minWidth: 250, maxWidth: 280 }}
            placeholder="Search gene, drug, pathway…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setSelectedId(null);
            }}
          />
          <div className="chip-list">
            <button
              type="button"
              className={`chip-btn ${layoutMode === "layered" ? "selected" : ""}`}
              onClick={() => setLayoutMode("layered")}
            >
              Layered flow
            </button>
            <button
              type="button"
              className={`chip-btn ${layoutMode === "constellation" ? "selected" : ""}`}
              onClick={() => setLayoutMode("constellation")}
            >
              Constellation graph
            </button>
          </div>
        </div>

        <div className="chip-list">
          <button
            type="button"
            className={`chip-btn ${showPathways ? "selected" : ""}`}
            onClick={() => setShowPathways((v) => !v)}
          >
            Pathways
          </button>
          <button
            type="button"
            className={`chip-btn ${showDrugs ? "selected" : ""}`}
            onClick={() => setShowDrugs((v) => !v)}
          >
            Drugs
          </button>
          <button
            type="button"
            className={`chip-btn ${showDiseases ? "selected" : ""}`}
            onClick={() => setShowDiseases((v) => !v)}
          >
            Diseases
          </button>
          <button type="button" className="st-btn sm" onClick={downloadTriples}>
            Export Triples (.csv)
          </button>
          <button type="button" className="st-btn sm" onClick={() => void downloadJsonLd()}>
            Export JSON-LD
          </button>
        </div>
      </div>

      {specimenClasses.length > 1 && (
        <div className="chip-list" style={{ marginBottom: "0.65rem" }} aria-label="Filter graph by ontology specimen class">
          <span className="st-caption" style={{ margin: 0, alignSelf: "center" }}>
            Ontology specimen class:
          </span>
          {specimenClasses.map((sc) => (
            <button
              key={sc}
              type="button"
              className={`chip-btn ${specimenClass === sc ? "selected" : ""}`}
              onClick={() => {
                setSpecimenClass(sc);
                setSelectedId(null);
              }}
            >
              {sc}
            </button>
          ))}
        </div>
      )}

      <div className="kg-legend">
        {(["area", "gene", "pathway", "drug", "disease"] as KgNodeKind[]).map((k) => (
          <span key={k} className="kg-legend-item">
            <span className="kg-dot" style={{ background: NODE_COLORS[k] }} />
            {NODE_LABELS[k]}
          </span>
        ))}
        <span className="st-caption" style={{ margin: 0, marginLeft: "auto" }}>
          Showing {nodes.length} nodes · {edges.length} edges ({allTriples.length} total triples). Click any node to inspect.
        </span>
      </div>

      <div className={`kg-grid ${selectedNode ? "with-inspector" : ""}`}>
        <div className="kg-canvas-wrap">
          {nodes.length === 0 ? (
            <div className="st-caption" style={{ padding: "2rem", textAlign: "center" }}>
              No knowledge graph nodes match your filter.
            </div>
          ) : (
            <svg viewBox={`0 0 ${W} ${H}`} className="kg-svg" role="img" aria-label="Biomedical Knowledge Graph">
              <defs>
                <filter id="kgGlow" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="3.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {edges.map((e) => {
                const p1 = positions.get(e.source);
                const p2 = positions.get(e.target);
                if (!p1 || !p2) return null;
                const isLit = !activeFocusId || (neighborSet.has(e.source) && neighborSet.has(e.target) && (e.source === activeFocusId || e.target === activeFocusId));
                const midX = (p1.x + p2.x) / 2;
                const d =
                  layoutMode === "layered"
                    ? `M ${p1.x} ${p1.y} C ${midX} ${p1.y}, ${midX} ${p2.y}, ${p2.x} ${p2.y}`
                    : `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;
                return (
                  <path
                    key={e.id}
                    d={d}
                    fill="none"
                    stroke={isLit && activeFocusId ? "#1FB5C9" : "rgba(120, 200, 220, 0.24)"}
                    strokeWidth={isLit && activeFocusId ? 2 : 1.1}
                    strokeOpacity={activeFocusId ? (isLit ? 0.9 : 0.14) : 0.55}
                  />
                );
              })}

              {nodes.map((n) => {
                const p = positions.get(n.id);
                if (!p) return null;
                const isLit = !activeFocusId || neighborSet.has(n.id);
                const isSelected = selectedId === n.id;
                const r = n.kind === "gene" ? 7 + (n.score ?? 0.6) * 5 : n.kind === "area" ? 10 : 8;
                const color = NODE_COLORS[n.kind];
                return (
                  <g
                    key={n.id}
                    transform={`translate(${p.x}, ${p.y})`}
                    style={{ cursor: "pointer", opacity: isLit ? 1 : 0.2, transition: "opacity 0.15s" }}
                    onClick={() => setSelectedId((prev) => (prev === n.id ? null : n.id))}
                    onMouseEnter={() => setHoveredId(n.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  >
                    {isSelected && (
                      <circle r={r + 5} fill="none" stroke="#FFFFFF" strokeWidth={1.6} strokeDasharray="3 2" />
                    )}
                    <circle
                      r={r}
                      fill={color}
                      stroke="#04080F"
                      strokeWidth={1.5}
                      filter={isSelected || hoveredId === n.id ? "url(#kgGlow)" : undefined}
                    />
                    <text
                      x={layoutMode === "layered" && n.kind === "area" ? -14 : layoutMode === "layered" && n.kind === "disease" ? 14 : 0}
                      y={layoutMode === "layered" && (n.kind === "area" || n.kind === "disease") ? 4 : -(r + 5)}
                      textAnchor={
                        layoutMode === "layered" && n.kind === "area"
                          ? "end"
                          : layoutMode === "layered" && n.kind === "disease"
                            ? "start"
                            : "middle"
                      }
                      fill={isSelected ? "#FFFFFF" : "#DCE8F2"}
                      fontSize={n.kind === "gene" ? 11 : 10}
                      fontWeight={n.kind === "gene" || isSelected ? 700 : 500}
                    >
                      {n.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {selectedNode && (
          <aside className="kg-inspector">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem" }}>
              <span
                className="tag"
                style={{ background: NODE_COLORS[selectedNode.kind], color: selectedNode.kind === "gene" ? "#04080F" : "#fff" }}
              >
                {NODE_LABELS[selectedNode.kind]}
              </span>
              <button type="button" className="chip-btn" onClick={() => setSelectedId(null)}>
                ✕
              </button>
            </div>

            <h4 style={{ marginTop: "0.65rem", marginBottom: "0.25rem" }}>{selectedNode.subtitle ?? selectedNode.label}</h4>

            {selectedNode.ontologyId && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem", marginBottom: "0.45rem" }}>
                <div>
                  <span className="cou-badge">{selectedNode.ontologyId}</span>
                </div>
                {selectedNode.ontologyMeta && (
                  <div className="st-caption" style={{ margin: 0 }}>
                    {selectedNode.ontologyMeta}
                  </div>
                )}
              </div>
            )}

            {selectedNode.cdxTier && (
              <div className="st-caption" style={{ marginTop: 0 }}>
                FDA CDx Tier: <strong>{selectedNode.cdxTier}</strong>
              </div>
            )}

            {selectedNode.meta && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", fontSize: "0.86rem", marginBottom: "0.75rem" }}>
                <div>
                  <strong>Open Targets Score:</strong> {selectedNode.meta.ot_score.toFixed(2)} · <strong>Max Stage:</strong>{" "}
                  {selectedNode.meta.max_drug_stage}
                </div>
                <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
                  <span className={`chip-btn ${selectedNode.meta.sm_tractable ? "selected" : ""}`}>
                    SM {selectedNode.meta.sm_tractable ? "✓" : "—"}
                  </span>
                  <span className={`chip-btn ${selectedNode.meta.ab_tractable ? "selected" : ""}`}>
                    AB {selectedNode.meta.ab_tractable ? "✓" : "—"}
                  </span>
                  <span className={`chip-btn ${selectedNode.meta.protac_tractable ? "selected" : ""}`}>
                    PROTAC {selectedNode.meta.protac_tractable ? "✓" : "—"}
                  </span>
                </div>
                <div>
                  <strong>Approved:</strong> {selectedNode.meta.approved_drugs}
                </div>
                <div>
                  <strong>Pipeline:</strong> {selectedNode.meta.clinical_drugs}
                </div>
                <a
                  href={`https://platform.opentargets.org/target/${encodeURIComponent(selectedNode.meta.ensembl_id)}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: "#9EEAF4", fontWeight: 600 }}
                >
                  Open in Open Targets ↗
                </a>
              </div>
            )}

            <div style={{ fontSize: "0.83rem", fontWeight: 600, color: "#9EEAF4", marginBottom: "0.35rem" }}>
              Connected Knowledge Triples ({selectedEdges.length})
            </div>
            <div className="kg-triple-list">
              {selectedEdges.slice(0, 10).map((e) => {
                const src = nodeById.get(e.source)?.label ?? e.source;
                const dst = nodeById.get(e.target)?.label ?? e.target;
                return (
                  <div key={e.id} className="kg-triple-row">
                    <span>{src}</span>
                    <code className="inline">{e.predicate}</code>
                    <span>{dst}</span>
                  </div>
                );
              })}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", marginTop: "0.85rem" }}>
              {selectedNode.areaId && (
                <>
                  <button
                    type="button"
                    className="st-btn sm stretch"
                    onClick={() => onSelectArea(selectedNode.areaId!)}
                  >
                    Filter Graph to Area
                  </button>
                  {onOpenExplorer && (
                    <button
                      type="button"
                      className="st-btn sm stretch"
                      onClick={() => onOpenExplorer(selectedNode.areaId!)}
                    >
                      Open Area Explorer →
                    </button>
                  )}
                </>
              )}
              {onOpenCellGemma && (
                <button
                  type="button"
                  className="st-btn sm primary stretch"
                  onClick={() => onOpenCellGemma(selectedNode.areaId)}
                >
                  Test in CellGemma Lab →
                </button>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
