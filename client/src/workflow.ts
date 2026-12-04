export type WorkflowPhase = "Discover" | "Map Landscape" | "Validate & De-Risk" | "Strategize & Act";

export interface WorkflowStep {
  step: number;
  key: string;
  shortLabel: string;
  phase: WorkflowPhase;
  title: string;
  summary: string;
  whenToUse: string;
}

export const WORKFLOW_PHASES: Array<{ phase: WorkflowPhase; subtitle: string }> = [
  { phase: "Discover", subtitle: "Scan overall momentum, insights & top-ranked biomarkers" },
  { phase: "Map Landscape", subtitle: "Compare areas, disease specialties, countries & gaps" },
  { phase: "Validate & De-Risk", subtitle: "Inspect clinical pipelines, targets, CoU & Validity Index" },
  { phase: "Strategize & Act", subtitle: "Deep-dive 2030 forecasts & generate trial/CDx briefs" },
];

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    step: 1,
    key: "Overview",
    shortLabel: "Home",
    phase: "Discover",
    title: "Landscape Overview",
    summary: "Start here for the 4-quadrant Momentum vs. Maturity map, headline findings, and therapeutic leadership.",
    whenToUse: "First orientation across all 15–17 emerging clinical biomarker areas.",
  },
  {
    step: 2,
    key: "Key insights",
    shortLabel: "Insights",
    phase: "Discover",
    title: "Key Insights",
    summary: "Read data-backed takeaways on hype vs. evidence, industry sponsorship, and emerging leaders.",
    whenToUse: "When you want an executive summary ready to export as Markdown.",
  },
  {
    step: 3,
    key: "Rankings",
    shortLabel: "Rankings",
    phase: "Discover",
    title: "Area Rankings",
    summary: "Compare all areas on 0–100 Momentum, Maturity, Potential, strong-design share, and top-5 stability.",
    whenToUse: "To shortlist top candidates or export full benchmark rankings as CSV.",
  },
  {
    step: 4,
    key: "Compare areas",
    shortLabel: "Compare",
    phase: "Map Landscape",
    title: "Side-by-Side Comparison",
    summary: "Overlay 2–4 biomarker areas across radar axes, trial trends, and publication growth.",
    whenToUse: "When deciding between competing biomarker modalities or shortlists.",
  },
  {
    step: 5,
    key: "Therapeutic areas",
    shortLabel: "Therapy areas",
    phase: "Map Landscape",
    title: "Therapeutic Leadership",
    summary: "Identify which therapeutic areas (oncology, neurology, cardiometabolic, immunology) lead innovation.",
    whenToUse: "To align biomarker selection with disease portfolio strategy.",
  },
  {
    step: 6,
    key: "Global activity",
    shortLabel: "Global",
    phase: "Map Landscape",
    title: "Global Trial Footprint",
    summary: "Inspect clinical trial distribution across 16 countries and track US vs. China site parity shifts.",
    whenToUse: "When planning multi-regional clinical recruitment or regulatory reach.",
  },
  {
    step: 7,
    key: "White space",
    shortLabel: "Gaps",
    phase: "Map Landscape",
    title: "Research White Space",
    summary: "Spot biomarker × disease intersections with high PubMed research volume but sparse clinical trials.",
    whenToUse: "To uncover under-explored translational opportunities for new studies.",
  },
  {
    step: 8,
    key: "Pipeline",
    shortLabel: "Pipeline",
    phase: "Validate & De-Risk",
    title: "Clinical Pipeline & Attrition",
    summary: "Check Phase 1–3 progression, recruiting depth, and Phase 2/3 attrition lift with biomarker stratification.",
    whenToUse: "Before committing to a trial phase; verify translational conversion and attrition risk.",
  },
  {
    step: 9,
    key: "Targets & Bio",
    shortLabel: "Targets & Bio",
    phase: "Validate & De-Risk",
    title: "Targets, CoU & Validity Index",
    summary: "Explore the Knowledge Graph, filter by Context-of-Use & specimen, and score Validity Index (0–100) + FDA CDx.",
    whenToUse: "To validate biological druggability, assay platform, and regulatory readiness before building a brief.",
  },
  {
    step: 10,
    key: "Area explorer",
    shortLabel: "Explorer",
    phase: "Strategize & Act",
    title: "Single-Area Deep Dive",
    summary: "Inspect one biomarker area’s 2030 clinical trial forecast, backtest error, and PubMed/CT.gov evidence log.",
    whenToUse: "When drilling deep into a single finalist area’s primary literature and trajectory.",
  },
  {
    step: 11,
    key: "Ask the Radar",
    shortLabel: "Chat",
    phase: "Strategize & Act",
    title: "Grounded Q&A, Strategy Copilot & CellGemma",
    summary: "Ask cited questions, generate a CoU-ready Strategy Brief with eligibility clauses, or run CellGemma perturbation.",
    whenToUse: "Final step: synthesize cited answers and export an actionable trial/biomarker brief.",
  },
];

export function getWorkflowStep(pageKey: string): WorkflowStep {
  return WORKFLOW_STEPS.find((s) => s.key === pageKey) ?? WORKFLOW_STEPS[0];
}

export function getPrevWorkflowStep(pageKey: string): WorkflowStep | null {
  const idx = WORKFLOW_STEPS.findIndex((s) => s.key === pageKey);
  return idx > 0 ? WORKFLOW_STEPS[idx - 1] : null;
}

export function getNextWorkflowStep(pageKey: string): WorkflowStep | null {
  const idx = WORKFLOW_STEPS.findIndex((s) => s.key === pageKey);
  return idx >= 0 && idx < WORKFLOW_STEPS.length - 1 ? WORKFLOW_STEPS[idx + 1] : null;
}
