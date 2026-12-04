export interface CountRow {
  area_id: string;
  metric: string;
  year: number;
  value: number;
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

export interface WhitespaceScoreRow {
  area_id: string;
  disease: string;
  trials: number;
  pubs: number;
  log_ratio: number;
  gap: number;
  candidate: boolean;
}

export interface CountryRow {
  area_id: string;
  country: string;
  trials: number;
}

export interface DocRecord {
  doc_id: string;
  area_id: string;
  source: "pubmed" | "trial";
  ref: string;
  title: string;
  year: number;
  text: string;
  strong: number;
}

export interface YtdRow {
  area_id: string;
  metric: "trials" | "pubs";
  year: number;
  value: number;
  as_of: string;
}

export interface UpdateLogRow {
  ts: string;
  area_id: string;
  source: "pubmed" | "trial";
  ref: string;
  title: string;
  year: number;
}

export interface PipelineRow {
  area_id: string;
  phase: string;
  status: string;
  trials: number;
}

export interface TaGridRow {
  area_id: string;
  ta: string;
  win: "now" | "prev";
  trials: number;
  pubs: number;
}

export interface BioTargetRow {
  area_id: string;
  gene_symbol: string;
  ensembl_id: string;
  approved_name: string;
  sm_tractable: boolean;
  ab_tractable: boolean;
  protac_tractable: boolean;
  sm_clinical: boolean;
  ab_clinical: boolean;
  top_pathway: string;
  pathway_count: number;
  top_disease: string;
  ot_score: number;
  drug_count: number;
  approved_drugs: string;
  clinical_drugs: string;
  modalities: string;
  max_drug_stage: string;
  provenance: string;
}

export interface PreprintRow {
  area_id: string;
  preprints_now: number;
  preprints_prev: number;
  preprint_growth: number;
}

export interface DeriskDiseaseRow {
  disease: string;
  stratified_completed: number;
  stratified_terminated: number;
  unstratified_completed: number;
  unstratified_terminated: number;
  stratified_term_pct: number;
  unstratified_term_pct: number;
  derisk_lift_pp: number;
  provenance: string;
}

export interface CdxReadinessRow {
  area_id: string;
  cdx_tier: string;
  fda_pma_hits: number | null;
  cdx_note: string;
  anchor_entities: string;
  provenance: string;
}

export interface DocRoleRow {
  doc_id: string;
  area_id: string;
  source: string;
  role: string;
  entities: string;
}

export interface ValidityScoreRow {
  area_id: string;
  name: string;
  primary_cou: string;
  specimen: string;
  assay: string;
  cdx_tier: string;
  pma_hits: number;
  anchor_genes: string[];
  disease_association: number;
  clinical_outcomes: number;
  assay_verification: number;
  multi_source_breadth: number;
  validity_score: number;
  qualification_stage: string;
  distinct_roles: number;
}

export interface RadarData {
  counts: CountRow[];
  scores: AreaScoreRow[];
  forecast: ForecastRow[];
  backtest: BacktestRow[];
  whitespace_scores: WhitespaceScoreRow[];
  countries: CountryRow[];
  countries_prev: CountryRow[];
  docs: DocRecord[];
  ytd: YtdRow[];
  updates: UpdateLogRow[];
  pipeline: PipelineRow[];
  ta_grid: TaGridRow[];
  bio_targets: BioTargetRow[];
  preprints: PreprintRow[];
  pipeline_terminated: PipelineRow[];
  derisk_disease: DeriskDiseaseRow[];
  cdx_readiness: CdxReadinessRow[];
  doc_roles: DocRoleRow[];
  validity_scores: ValidityScoreRow[];
  meta: Record<string, string>;
  syncing?: boolean;
  refreshing?: boolean;
}

export interface OntologyConcept {
  id: string;
  uri: string;
  ontology: string;
  label: string;
  parentClass: string;
  synonyms: string[];
  crossRefs: string[];
  areaIds: string[];
}

export interface AreaOntologyMeta {
  area_id: string;
  name: string;
  ncit_id: string;
  efo_id: string;
  best_category: string;
  specimen_id: string;
  specimen_class: string;
  assay_id: string;
  parent_domain: string;
  primary_cou: string;
  specimen: string;
  assay: string;
  synonyms: string[];
}

export interface GeneOntologyMeta {
  symbol: string;
  hgnc_id: string;
  ensembl_id: string;
  uniprot_id: string;
  go_process: string;
  go_id: string;
}

export interface CouOntologyMeta {
  name: string;
  best_id: string;
  uri: string;
  definition: string;
}

export interface OntologyRegistryPayload {
  diseases: OntologyConcept[];
  genes: GeneOntologyMeta[];
  areas: AreaOntologyMeta[];
  cou: CouOntologyMeta[];
}

export interface RadarConfig {
  AREAS: Record<string, { name: string; ct: string; pm: string }>;
  AREA_BIO: Record<
    string,
    {
      genes: string[];
      cdx_tier: string;
      cdx_query: string;
      cdx_note: string;
      entities: string[];
      primary_cou?: string;
      specimen?: string;
      assay?: string;
    }
  >;
  SECONDARY: string[];
  THEMES: Record<string, string[]>;
  DISEASES: string[];
  COUNTRIES: string[];
  SHORT: Record<string, string>;
  COL: Record<string, string>;
  LAST_YEAR: number;
  WS_FROM: number;
  WS_TO: number;
  PREV_FROM: number;
  PREV_TO: number;
  MOMENTUM_W: Record<string, number>;
  MATURITY_W: Record<string, number>;
  POTENTIAL_W: Record<string, number>;
  ONTOLOGY?: OntologyRegistryPayload;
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

export interface ChatSource {
  n: number;
  ref: string;
  year: number;
  title: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  mode?: string;
  detectedArea?: string;
  ontologyTerms?: string[];
  followups?: string[];
  sources?: ChatSource[];
}

export interface StrategyBrief {
  area_id: string;
  area_name: string;
  disease: string;
  phase: string;
  modality: string;
  momentum: number;
  maturity: number;
  potential: number;
  label: string;
  genes: string;
  targets: BioTargetRow[];
  entities: string[];
  cdx_tier: string;
  cdx_note: string;
  primary_cou?: string;
  specimen?: string;
  assay?: string;
  validity_score?: number | null;
  qualification_stage?: string | null;
  derisk: DeriskDiseaseRow | null;
  whitespace: WhitespaceScoreRow | null;
  top_countries: Array<{ country: string; trials: number }>;
  eligibility_snippet: string;
  evidence: Array<{ ref: string; area_id: string; year: number; title: string; excerpt: string; score: number }>;
}

export interface CellGemmaResult {
  area_id: string;
  area_name: string;
  disease: string;
  perturbation_type: string;
  candidate_compound: string;
  model_id: string;
  decoder_dataset: string;
  decoder_gene_count: number;
  mean_shift_genes: Array<{
    gene: string;
    mean_delta: number;
    direction: "up" | "down" | "neutral";
  }>;
  execution_mode: "cellgemma-endpoint" | "gemini-grounded-prototype" | "hf-mean-shift-baseline";
  cell_sentence: string[];
  cellgemma_prompt: string;
  python_snippet: string;
  analysis: string;
  anchor_targets: Array<{
    gene_symbol: string;
    ensembl_id: string;
    ot_score: number;
    top_pathway: string;
    max_drug_stage: string;
    approved_drugs: string;
    clinical_drugs: string;
  }>;
  cdx_tier: string;
  derisk_lift_pp: number | null;
  sources: ChatSource[];
}
