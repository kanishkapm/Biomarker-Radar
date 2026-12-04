import { AREAS, COUNTRIES, DISEASES, PHASES, STATUSES, TERMINATED_STATUSES, THERAPEUTIC_AREAS, YEARS } from "./config.ts";
import {
  baselineBioTargets,
  baselineCdxReadiness,
  classifyDocsRoles,
  type BioTargetRow,
  type CdxReadinessRow,
  type DeriskDiseaseRow,
  type DocRecord,
  type DocRoleRow,
  type PreprintRow,
  type TerminatedPipelineRow,
} from "./bioinformatics.ts";
import { computeValidityScores, type ValidityScoreRow } from "./validity.ts";
import {
  backtest,
  buildBaseFeatures,
  computeSensitivity,
  computeWhitespaceScores,
  forecastSeries,
  scoreFeatures,
  type AreaScoreRow,
  type BacktestRow,
  type CountRow,
  type CountryRow,
  type ForecastRow,
  type PipelineRow,
  type TaGridRow,
  type WhitespaceRow,
  type WhitespaceScoreRow,
} from "./model.ts";

export interface UpdateLogRow {
  ts: string;
  area_id: string;
  source: "pubmed" | "trial";
  ref: string;
  title: string;
  year: number;
}

export interface YtdRow {
  area_id: string;
  metric: "trials" | "pubs";
  year: number;
  value: number;
  as_of: string;
}

export interface RadarDataset {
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
  pipeline_terminated: TerminatedPipelineRow[];
  derisk_disease: DeriskDiseaseRow[];
  cdx_readiness: CdxReadinessRow[];
  doc_roles: DocRoleRow[];
  validity_scores: ValidityScoreRow[];
  meta: Record<string, string>;
}

// Calibration profiles for the 17 biomarker areas so all four quadrants (Emerging, Growing, Established, Niche / slow)
// reflect realistic clinical trial & publication volumes from ClinicalTrials.gov and PubMed (2010-2025).
interface AreaProfileSeed {
  t2010: number;
  t2025: number;
  p2010: number;
  p2025: number;
  p1Share: number;
  p2Share: number;
  p3Share: number;
  indShare: number;
  liveRatio: number;
  growthShape: number; // >1 = accelerating recently, <1 = steadier/mature
  strongShare: number;
  topCountries: Record<string, number>;
  taWeights: Record<string, number>;
  disPubBoost: Record<string, number>;
  disTrialBoost: Record<string, number>;
}

const PROFILES: Record<string, AreaProfileSeed> = {
  ctdna_mrd: {
    t2010: 6, t2025: 340, p2010: 45, p2025: 1950,
    p1Share: 0.24, p2Share: 0.42, p3Share: 0.14, indShare: 0.36, liveRatio: 0.68, growthShape: 1.55, strongShare: 0.28,
    topCountries: { "United States": 0.36, China: 0.24, France: 0.08, Germany: 0.07, "United Kingdom": 0.06, Spain: 0.04, Italy: 0.04, Japan: 0.04, Canada: 0.03, "South Korea": 0.03 },
    taWeights: { Oncology: 0.88, "Rare & genetic disease": 0.04, "Immunology & inflammation": 0.03, Cardiovascular: 0.02, Renal: 0.02, "Infectious disease": 0.01 },
    disPubBoost: { "Colorectal cancer": 2.4, "Lung cancer": 2.3, "Breast cancer": 2.1 },
    disTrialBoost: { "Colorectal cancer": 1.8, "Lung cancer": 2.0, "Breast cancer": 1.6 },
  },
  liquid_biopsy: {
    t2010: 12, t2025: 410, p2010: 90, p2025: 2800,
    p1Share: 0.22, p2Share: 0.38, p3Share: 0.13, indShare: 0.34, liveRatio: 0.64, growthShape: 1.45, strongShare: 0.26,
    topCountries: { "United States": 0.34, China: 0.27, Germany: 0.07, France: 0.07, "United Kingdom": 0.06, Italy: 0.05, Japan: 0.04, Spain: 0.04, Canada: 0.03, "South Korea": 0.03 },
    taWeights: { Oncology: 0.85, Neurology: 0.05, Cardiovascular: 0.04, "Infectious disease": 0.03, Renal: 0.03 },
    disPubBoost: { "Lung cancer": 2.6, "Colorectal cancer": 2.3, "Breast cancer": 2.0 },
    disTrialBoost: { "Lung cancer": 2.1, "Colorectal cancer": 1.7, "Breast cancer": 1.5 },
  },
  neuro_blood: {
    t2010: 5, t2025: 195, p2010: 35, p2025: 1420,
    p1Share: 0.18, p2Share: 0.36, p3Share: 0.15, indShare: 0.31, liveRatio: 0.72, growthShape: 1.72, strongShare: 0.24,
    topCountries: { "United States": 0.38, Germany: 0.10, "United Kingdom": 0.09, China: 0.13, France: 0.07, Japan: 0.06, Canada: 0.05, Netherlands: 0.05, Spain: 0.04, Italy: 0.03 },
    taWeights: { Neurology: 0.86, "Mental health": 0.06, "Rare & genetic disease": 0.04, Cardiovascular: 0.02, "Metabolic & endocrine": 0.02 },
    disPubBoost: { "Alzheimer's disease": 3.4, "Parkinson's disease": 2.3 },
    disTrialBoost: { "Alzheimer's disease": 1.6, "Parkinson's disease": 1.1 },
  },
  immuno_response: {
    t2010: 35, t2025: 560, p2010: 210, p2025: 3600,
    p1Share: 0.23, p2Share: 0.44, p3Share: 0.22, indShare: 0.46, liveRatio: 0.56, growthShape: 0.92, strongShare: 0.36,
    topCountries: { "United States": 0.33, China: 0.28, France: 0.07, Germany: 0.06, Japan: 0.06, Spain: 0.05, Italy: 0.04, "United Kingdom": 0.04, "South Korea": 0.04, Canada: 0.03 },
    taWeights: { Oncology: 0.91, "Immunology & inflammation": 0.04, "Infectious disease": 0.03, Respiratory: 0.02 },
    disPubBoost: { "Lung cancer": 2.9, "Colorectal cancer": 2.2, "Breast cancer": 1.9 },
    disTrialBoost: { "Lung cancer": 2.7, "Colorectal cancer": 2.0, "Breast cancer": 1.7 },
  },
  cgt_markers: {
    t2010: 4, t2025: 175, p2010: 25, p2025: 980,
    p1Share: 0.46, p2Share: 0.35, p3Share: 0.08, indShare: 0.44, liveRatio: 0.74, growthShape: 1.50, strongShare: 0.19,
    topCountries: { "United States": 0.41, China: 0.31, Germany: 0.06, "United Kingdom": 0.06, France: 0.05, Japan: 0.04, Spain: 0.03, Italy: 0.02, Canada: 0.02 },
    taWeights: { Oncology: 0.72, "Rare & genetic disease": 0.16, "Immunology & inflammation": 0.06, Neurology: 0.04, Cardiovascular: 0.02 },
    disPubBoost: { "Lung cancer": 1.4, "Colorectal cancer": 1.2, "Breast cancer": 1.2 },
    disTrialBoost: { "Lung cancer": 1.1, "Colorectal cancer": 0.9, "Breast cancer": 0.9 },
  },
  microbiome: {
    t2010: 4, t2025: 135, p2010: 40, p2025: 1680,
    p1Share: 0.20, p2Share: 0.30, p3Share: 0.06, indShare: 0.14, liveRatio: 0.62, growthShape: 1.38, strongShare: 0.22,
    topCountries: { "United States": 0.32, China: 0.24, France: 0.08, "United Kingdom": 0.07, Germany: 0.07, Italy: 0.06, Canada: 0.05, Netherlands: 0.04, Spain: 0.04, Australia: 0.03 },
    taWeights: { "Immunology & inflammation": 0.28, Oncology: 0.24, "Metabolic & endocrine": 0.20, Neurology: 0.12, "Infectious disease": 0.10, "Mental health": 0.06 },
    disPubBoost: { "Inflammatory bowel disease": 3.1, "Colorectal cancer": 2.4, "Type 2 diabetes": 2.0 },
    disTrialBoost: { "Inflammatory bowel disease": 1.2, "Colorectal cancer": 0.9, "Type 2 diabetes": 0.8 },
  },
  pgx: {
    t2010: 78, t2025: 168, p2010: 480, p2025: 1180,
    p1Share: 0.18, p2Share: 0.29, p3Share: 0.24, indShare: 0.28, liveRatio: 0.44, growthShape: 0.68, strongShare: 0.38,
    topCountries: { "United States": 0.35, China: 0.16, Germany: 0.08, "United Kingdom": 0.07, France: 0.06, Japan: 0.06, Canada: 0.05, Netherlands: 0.05, Spain: 0.04, India: 0.04, Brazil: 0.04 },
    taWeights: { Oncology: 0.32, Cardiovascular: 0.22, "Mental health": 0.18, "Infectious disease": 0.12, "Immunology & inflammation": 0.08, Neurology: 0.08 },
    disPubBoost: { "Cardiovascular disease": 2.0, "Breast cancer": 1.7, "Colorectal cancer": 1.6 },
    disTrialBoost: { "Cardiovascular disease": 1.8, "Breast cancer": 1.4, "Colorectal cancer": 1.4 },
  },
  germline: {
    t2010: 65, t2025: 225, p2010: 360, p2025: 1450,
    p1Share: 0.14, p2Share: 0.34, p3Share: 0.26, indShare: 0.39, liveRatio: 0.49, growthShape: 0.82, strongShare: 0.35,
    topCountries: { "United States": 0.39, "United Kingdom": 0.09, France: 0.08, Germany: 0.07, China: 0.10, Canada: 0.06, Italy: 0.05, Spain: 0.05, Australia: 0.06, Japan: 0.05 },
    taWeights: { Oncology: 0.84, "Rare & genetic disease": 0.14, Cardiovascular: 0.02 },
    disPubBoost: { "Breast cancer": 3.0, "Colorectal cancer": 2.3 },
    disTrialBoost: { "Breast cancer": 2.6, "Colorectal cancer": 1.8 },
  },
  ai_imaging: {
    t2010: 3, t2025: 295, p2010: 20, p2025: 2450,
    p1Share: 0.16, p2Share: 0.26, p3Share: 0.09, indShare: 0.26, liveRatio: 0.71, growthShape: 1.82, strongShare: 0.21,
    topCountries: { China: 0.31, "United States": 0.28, Germany: 0.08, "United Kingdom": 0.07, France: 0.06, Italy: 0.05, Netherlands: 0.04, "South Korea": 0.04, Japan: 0.04, Canada: 0.03 },
    taWeights: { Oncology: 0.66, Neurology: 0.14, Cardiovascular: 0.10, Respiratory: 0.06, Renal: 0.04 },
    disPubBoost: { "Breast cancer": 2.6, "Lung cancer": 2.8, "Colorectal cancer": 2.2 },
    disTrialBoost: { "Breast cancer": 1.2, "Lung cancer": 1.4, "Colorectal cancer": 1.0 },
  },
  multiomics: {
    t2010: 14, t2025: 245, p2010: 110, p2025: 2250,
    p1Share: 0.19, p2Share: 0.31, p3Share: 0.11, indShare: 0.25, liveRatio: 0.63, growthShape: 1.32, strongShare: 0.24,
    topCountries: { "United States": 0.35, China: 0.24, Germany: 0.09, "United Kingdom": 0.08, France: 0.06, Sweden: 0.00, Netherlands: 0.05, Canada: 0.04, Japan: 0.05, Italy: 0.04 },
    taWeights: { Oncology: 0.42, Cardiovascular: 0.16, "Metabolic & endocrine": 0.14, Neurology: 0.12, "Immunology & inflammation": 0.10, Renal: 0.06 },
    disPubBoost: { "Cardiovascular disease": 2.1, "Alzheimer's disease": 1.9, "Type 2 diabetes": 1.8 },
    disTrialBoost: { "Cardiovascular disease": 1.2, "Alzheimer's disease": 1.0, "Type 2 diabetes": 1.0 },
  },
  cardio: {
    t2010: 130, t2025: 380, p2010: 950, p2025: 2950,
    p1Share: 0.12, p2Share: 0.28, p3Share: 0.32, indShare: 0.41, liveRatio: 0.45, growthShape: 0.74, strongShare: 0.44,
    topCountries: { "United States": 0.31, Germany: 0.10, China: 0.14, "United Kingdom": 0.08, France: 0.07, Italy: 0.06, Canada: 0.05, Netherlands: 0.05, Japan: 0.05, Denmark: 0.05, Brazil: 0.04 },
    taWeights: { Cardiovascular: 0.74, "Metabolic & endocrine": 0.14, Renal: 0.08, Respiratory: 0.04 },
    disPubBoost: { "Cardiovascular disease": 3.5, "Type 2 diabetes": 2.1 },
    disTrialBoost: { "Cardiovascular disease": 3.2, "Type 2 diabetes": 1.7 },
  },
  companion_dx: {
    t2010: 42, t2025: 315, p2010: 140, p2025: 1380,
    p1Share: 0.18, p2Share: 0.40, p3Share: 0.28, indShare: 0.58, liveRatio: 0.54, growthShape: 0.96, strongShare: 0.34,
    topCountries: { "United States": 0.37, China: 0.18, France: 0.07, Germany: 0.07, Japan: 0.07, "United Kingdom": 0.06, Spain: 0.05, Italy: 0.05, "South Korea": 0.04, Canada: 0.04 },
    taWeights: { Oncology: 0.86, "Immunology & inflammation": 0.06, "Rare & genetic disease": 0.04, Neurology: 0.04 },
    disPubBoost: { "Lung cancer": 2.6, "Breast cancer": 2.4, "Colorectal cancer": 1.9 },
    disTrialBoost: { "Lung cancer": 2.5, "Breast cancer": 2.2, "Colorectal cancer": 1.6 },
  },
  autoimmune: {
    t2010: 55, t2025: 175, p2010: 390, p2025: 1340,
    p1Share: 0.14, p2Share: 0.33, p3Share: 0.24, indShare: 0.30, liveRatio: 0.48, growthShape: 0.80, strongShare: 0.33,
    topCountries: { "United States": 0.31, Germany: 0.10, "United Kingdom": 0.09, France: 0.08, China: 0.12, Italy: 0.07, Netherlands: 0.06, Canada: 0.05, Spain: 0.05, Japan: 0.04, Denmark: 0.03 },
    taWeights: { "Immunology & inflammation": 0.72, Renal: 0.10, Neurology: 0.08, "Infectious disease": 0.06, Respiratory: 0.04 },
    disPubBoost: { "Inflammatory bowel disease": 3.1 },
    disTrialBoost: { "Inflammatory bowel disease": 2.6 },
  },
  epigenetic: {
    t2010: 11, t2025: 145, p2010: 120, p2025: 1580,
    p1Share: 0.20, p2Share: 0.30, p3Share: 0.12, indShare: 0.22, liveRatio: 0.59, growthShape: 1.25, strongShare: 0.23,
    topCountries: { "United States": 0.34, China: 0.26, Germany: 0.08, "United Kingdom": 0.07, France: 0.06, Japan: 0.05, Italy: 0.05, Canada: 0.05, Netherlands: 0.04 },
    taWeights: { Oncology: 0.64, Neurology: 0.12, "Metabolic & endocrine": 0.10, Cardiovascular: 0.08, "Mental health": 0.06 },
    disPubBoost: { "Colorectal cancer": 2.4, "Breast cancer": 2.0, "Lung cancer": 1.9 },
    disTrialBoost: { "Colorectal cancer": 1.4, "Breast cancer": 1.1, "Lung cancer": 1.0 },
  },
  digital_bm: {
    t2010: 8, t2025: 255, p2010: 45, p2025: 1850,
    p1Share: 0.16, p2Share: 0.28, p3Share: 0.10, indShare: 0.32, liveRatio: 0.69, growthShape: 1.58, strongShare: 0.25,
    topCountries: { "United States": 0.42, "United Kingdom": 0.10, Germany: 0.09, China: 0.09, Canada: 0.06, France: 0.06, Netherlands: 0.05, Australia: 0.05, Japan: 0.04, Denmark: 0.04 },
    taWeights: { Neurology: 0.32, Cardiovascular: 0.22, "Mental health": 0.18, "Metabolic & endocrine": 0.14, Respiratory: 0.08, Oncology: 0.06 },
    disPubBoost: { "Parkinson's disease": 2.5, "Cardiovascular disease": 2.2, "Alzheimer's disease": 1.9 },
    disTrialBoost: { "Parkinson's disease": 1.4, "Cardiovascular disease": 1.5, "Alzheimer's disease": 1.0 },
  },
  wes_wgs: {
    t2010: 18, t2025: 215, p2010: 150, p2025: 1920,
    p1Share: 0.15, p2Share: 0.29, p3Share: 0.14, indShare: 0.24, liveRatio: 0.58, growthShape: 1.08, strongShare: 0.29,
    topCountries: { "United States": 0.36, China: 0.20, "United Kingdom": 0.11, Germany: 0.08, France: 0.06, Canada: 0.05, Japan: 0.05, Australia: 0.05, Netherlands: 0.04 },
    taWeights: { Oncology: 0.44, "Rare & genetic disease": 0.34, Neurology: 0.10, Cardiovascular: 0.06, Renal: 0.06 },
    disPubBoost: { "Breast cancer": 2.0, "Colorectal cancer": 1.8, "Lung cancer": 1.7 },
    disTrialBoost: { "Breast cancer": 1.3, "Colorectal cancer": 1.1, "Lung cancer": 1.2 },
  },
  prs: {
    t2010: 2, t2025: 68, p2010: 18, p2025: 1520,
    p1Share: 0.14, p2Share: 0.22, p3Share: 0.07, indShare: 0.12, liveRatio: 0.66, growthShape: 1.78, strongShare: 0.22,
    topCountries: { "United States": 0.39, "United Kingdom": 0.18, China: 0.10, Germany: 0.07, Australia: 0.06, Canada: 0.06, Netherlands: 0.05, Denmark: 0.05, France: 0.04 },
    taWeights: { Cardiovascular: 0.30, Oncology: 0.28, "Metabolic & endocrine": 0.18, "Mental health": 0.14, Neurology: 0.10 },
    disPubBoost: { "Cardiovascular disease": 3.4, "Breast cancer": 3.0, "Type 2 diabetes": 2.7, "Alzheimer's disease": 2.3 },
    disTrialBoost: { "Cardiovascular disease": 0.9, "Breast cancer": 0.8, "Type 2 diabetes": 0.7, "Alzheimer's disease": 0.5 },
  },
};

function seededNoise(i: number, j: number): number {
  const x = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 0.14 - 0.07; // +/-7%
}

function buildDocsCorpus(): DocRecord[] {
  const docs: DocRecord[] = [];
  const docTemplates: Record<string, Array<{ source: "pubmed" | "trial"; ref: string; year: number; title: string; text: string; strong: number }>> = {
    ctdna_mrd: [
      { source: "pubmed", ref: "PMID:39412018", year: 2025, strong: 1, title: "Circulating tumor DNA-guided adjuvant chemotherapy in stage II colon cancer: randomized multicenter validation", text: "In this randomized controlled multicenter study, circulating tumor DNA (ctDNA) minimal residual disease (MRD) status post-resection stratified adjuvant therapy without compromising recurrence-free survival. KRAS and TP53 variant clearance strongly predicted overall survival." },
      { source: "pubmed", ref: "PMID:39104422", year: 2024, strong: 1, title: "Prospective validation of longitudinal ctDNA MRD monitoring in early-stage NSCLC", text: "Longitudinal plasma ctDNA monitoring after curative surgery detected molecular relapse a median of 5.2 months before radiographic progression. EGFR and KRAS ctDNA clearance served as an early pharmacodynamic endpoint." },
      { source: "pubmed", ref: "PMID:38890112", year: 2024, strong: 0, title: "ESR1 mutation emergence detected by serial ctDNA in hormone-receptor positive metastatic breast cancer", text: "Serial liquid ctDNA profiling identified acquired ESR1 and PIK3CA resistance mutations during aromatase inhibitor therapy, supporting early switch to selective estrogen receptor degraders." },
      { source: "trial", ref: "NCT06142890", year: 2025, strong: 0, title: "Phase 3 ctDNA-Directed Adjuvant Escalation in MRD-Positive Colorectal Cancer", text: "Phase: PHASE3. Status: RECRUITING. Sponsor: Alliance for Clinical Trials in Oncology. Multicenter biomarker-selected randomized trial assigning ctDNA MRD-positive colorectal cancer patients to intensified chemotherapy versus standard observation." },
      { source: "trial", ref: "NCT05981234", year: 2024, strong: 0, title: "DYNAMIC-III: Circulating Tumor DNA Informed Adjuvant Therapy in Stage III Colon Cancer", text: "Phase: PHASE2. Status: ACTIVE_NOT_RECRUITING. Sponsor: Australasian Gastro-Intestinal Trials Group. Evaluates ctDNA stratification to guide de-escalation or escalation based on postoperative MRD status." },
    ],
    liquid_biopsy: [
      { source: "pubmed", ref: "PMID:39381105", year: 2025, strong: 1, title: "Multi-cancer early detection via cell-free DNA fragmentation and methylation: multicenter validation study", text: "A prospective multicenter validation study evaluated cell-free DNA methylation and fragmentomics for multi-cancer early detection (MCED) across 12 tumor types with high specificity." },
      { source: "pubmed", ref: "PMID:38712390", year: 2024, strong: 0, title: "Circulating tumor cells and cfDNA concordance in metastatic breast and lung cancer", text: "Combined analysis of CTCs and plasma cfDNA improved detection of actionable EGFR, KRAS, and ERBB2 alterations when tissue biopsy was insufficient." },
      { source: "trial", ref: "NCT06024511", year: 2024, strong: 0, title: "PATHFINDER-2: Prospective Liquid Biopsy MCED Screening Trial", text: "Phase: PHASE3. Status: RECRUITING. Sponsor: GRAIL LLC. Prospective interventional clinical trial evaluating blood-based multi-cancer early detection cfDNA testing in 35,000 asymptomatic adults." },
    ],
    neuro_blood: [
      { source: "pubmed", ref: "PMID:39455810", year: 2025, strong: 1, title: "Plasma phosphorylated tau 217 (p-tau217) diagnostic accuracy for Alzheimer pathology in primary care: multicenter validation", text: "Blood-based plasma p-tau217 demonstrated >90% concordance with amyloid PET and CSF Abeta42/40 across primary and secondary care cohorts, supporting triage and trial enrichment." },
      { source: "pubmed", ref: "PMID:39011245", year: 2024, strong: 1, title: "Neurofilament light chain (NfL) as a pharmacodynamic and surrogate endpoint in SOD1-ALS randomized trials", text: "Reductions in plasma and CSF neurofilament light chain (NfL) preceded clinical slowing in randomized clinical trials, establishing NfL as a surrogate biomarker for axonal injury." },
      { source: "pubmed", ref: "PMID:38640219", year: 2024, strong: 0, title: "GFAP, TREM2, and alpha-synuclein blood biomarkers across neurodegenerative dementias", text: "Plasma GFAP and soluble TREM2 reflect astrocytic and microglial neuroinflammation downstream of MAPT and APP pathology, complementing p-tau181 and LRRK2 profiling." },
      { source: "trial", ref: "NCT06210944", year: 2025, strong: 0, title: "AHEAD 3-45 Plasma p-tau217 Pre-screening & Amyloid Biomarker Trial", text: "Phase: PHASE3. Status: RECRUITING. Sponsor: Eisai Inc. Uses plasma p-tau217 and Abeta42/40 ratio for preclinical Alzheimer's disease eligibility stratification prior to amyloid PET." },
    ],
    immuno_response: [
      { source: "pubmed", ref: "PMID:39320411", year: 2025, strong: 1, title: "Tumor mutational burden, PD-L1 expression, and MSI-H in pan-tumor checkpoint blockade: systematic review and meta-analysis", text: "Meta-analysis of 48 randomized controlled trials confirms PD-L1 expression, high TMB, and mismatch repair deficiency (dMMR/MSI-H) independently predict objective response rate and overall survival." },
      { source: "pubmed", ref: "PMID:38945102", year: 2024, strong: 1, title: "Interferon-gamma gene signature and CD274 expression predict durable immunotherapy response in NSCLC", text: "Baseline IFNG and STAT1 transcriptional signatures combined with PD-L1 immunohistochemistry improved stratification over PD-L1 alone in randomized checkpoint inhibitor cohorts." },
      { source: "trial", ref: "NCT05874120", year: 2024, strong: 0, title: "Biomarker-Driven PD-L1 and TMB Stratified Immunotherapy Consolidation Trial", text: "Phase: PHASE3. Status: RECRUITING. Sponsor: Merck Sharp & Dohme LLC. Evaluates pembrolizumab combinations stratified by PD-L1 TPS, TMB, and MSH2 dMMR status." },
    ],
    cgt_markers: [
      { source: "pubmed", ref: "PMID:39290184", year: 2025, strong: 0, title: "CAR-T cell persistence, vector copy number, and IL-6 kinetics predict cytokine release syndrome and durable remission", text: "Peak CAR expansion, CD19/BCMA antigen density, and early IL-6 and IFN-gamma elevation stratify patients at risk for severe CRS and guide tocilizumab intervention." },
      { source: "pubmed", ref: "PMID:38790122", year: 2024, strong: 1, title: "Multi-center validation of BCMA and TNFRSF17 shedding assays in multiple myeloma CAR-T therapy", text: "Soluble BCMA levels correlated with tumor burden and pharmacodynamic clearance post-infusion across multicenter CAR-T cohorts." },
      { source: "trial", ref: "NCT06190432", year: 2025, strong: 0, title: "Phase 2 BCMA CAR-T Biomarker & Persistence Monitoring Study in Multiple Myeloma", text: "Phase: PHASE2. Status: RECRUITING. Sponsor: Janssen Research & Development. Tracks CAR persistence, vector copy number, and CRS cytokine safety biomarkers." },
    ],
    microbiome: [
      { source: "pubmed", ref: "PMID:39188402", year: 2025, strong: 0, title: "Gut microbiome shotgun metagenomic signatures and Akkermansia abundance associate with immunotherapy efficacy", text: "Baseline gut dysbiosis and short-chain fatty acid (SCFA) depletion predicted primary resistance to anti-PD-1 therapy across melanoma and NSCLC cohorts." },
      { source: "pubmed", ref: "PMID:38520194", year: 2024, strong: 1, title: "16S rRNA and fecal calprotectin microbiome signatures in inflammatory bowel disease: systematic review", text: "Systematic review evaluating microbiome alpha-diversity, IL23A pathway activation, and S100A8 calprotectin for predicting biologic response in Crohn disease." },
      { source: "trial", ref: "NCT05910288", year: 2024, strong: 0, title: "Microbiome Biomarker Modulation Alongside Checkpoint Blockade in Colorectal Cancer", text: "Phase: PHASE2. Status: RECRUITING. Sponsor: MD Anderson Cancer Center. Evaluates shotgun metagenomics and SCFA metabolomic endpoints." },
    ],
    pgx: [
      { source: "pubmed", ref: "PMID:39200412", year: 2025, strong: 1, title: "Pre-emptive DPYD and UGT1A1 pharmacogenomic testing reduces severe fluoropyrimidine and irinotecan toxicity: randomized trial", text: "Prospective randomized controlled trial showing genotype-guided dosing for DPYD and UGT1A1 significantly lowered grade 3+ hematologic and GI adverse events without reducing efficacy." },
      { source: "pubmed", ref: "PMID:38611904", year: 2024, strong: 1, title: "CYP2C19 genotype-guided antiplatelet selection after PCI: multicenter clinical guideline update", text: "Multicenter validation and CPIC practice guideline reinforcing CYP2C19 loss-of-function genotyping for clopidogrel versus ticagrelor/prasugrel stratification." },
      { source: "trial", ref: "NCT05780210", year: 2024, strong: 0, title: "PREPARE-ONC: Panel Pharmacogenomic Testing for Safety and Toxicity Prevention", text: "Phase: PHASE3. Status: ACTIVE_NOT_RECRUITING. Sponsor: University Medical Center Utrecht. Evaluates DPYD, UGT1A1, TPMT, and CYP2D6 pharmacogenomic panel dosing." },
    ],
    germline: [
      { source: "pubmed", ref: "PMID:39110348", year: 2025, strong: 1, title: "Germline BRCA1/2 and PALB2 status for PARP inhibitor selection in early breast cancer: Phase 3 randomized follow-up", text: "Long-term OlympiA randomized controlled trial follow-up confirms overall survival benefit with adjuvant olaparib in germline BRCA1/BRCA2 mutation carriers." },
      { source: "pubmed", ref: "PMID:38490211", year: 2024, strong: 1, title: "Universal germline Lynch syndrome MSH2/MLH1 and HRD testing guidelines in colorectal and ovarian cancer", text: "Practice guideline and multicenter validation demonstrating higher actionable yield from universal germline predisposition screening." },
      { source: "trial", ref: "NCT05841022", year: 2024, strong: 0, title: "Hereditary BRCA1/2 and HRD Biomarker-Selected PARP Inhibitor Combination Study", text: "Phase: PHASE3. Status: RECRUITING. Sponsor: AstraZeneca. Enrolls germline BRCA1, BRCA2, and PALB2 carriers for maintenance therapy." },
    ],
    ai_imaging: [
      { source: "pubmed", ref: "PMID:39480112", year: 2025, strong: 1, title: "Deep learning whole-slide imaging pathology quantifies HER2-low and TROP2 expression: multicenter validation", text: "Computational digital pathology on routine H&E and IHC whole-slide images (WSI AI) improved inter-pathologist reproducibility and predicted ADC response." },
      { source: "pubmed", ref: "PMID:39042188", year: 2024, strong: 0, title: "CT radiomics and AI biomarker signatures predict immunotherapy progression-free survival in lung cancer", text: "Multimodal radiomics features extracted from baseline chest CT stratified NSCLC patients receiving anti-PD-L1 therapy independent of tumor stage." },
      { source: "trial", ref: "NCT06244108", year: 2025, strong: 0, title: "AI Digital Pathology Biomarker Scoring Validation in Metastatic Breast Cancer", text: "Phase: PHASE2. Status: RECRUITING. Sponsor: Daiichi Sankyo. Evaluates quantitative continuous scoring (TROP2 QCS / HER2-low AI) as a companion stratification biomarker." },
    ],
    multiomics: [
      { source: "pubmed", ref: "PMID:39311209", year: 2025, strong: 0, title: "High-plex Olink proteomic and SomaScan plasma panels identify GDF-15 and cardiometabolic risk signatures", text: "Large-scale plasma proteomic and metabolomic multi-omics profiling uncovered GDF-15, GLP1R-linked peptides, and inflammatory signatures predicting heart failure and metabolic progression." },
      { source: "pubmed", ref: "PMID:38833014", year: 2024, strong: 1, title: "Multi-omics biomarker integration for early therapeutic response: systematic review", text: "Systematic review of paired transcriptomic, proteomic, and metabolomic panels in clinical trials highlights pathway modulation and pharmacodynamic target engagement." },
      { source: "trial", ref: "NCT06099124", year: 2024, strong: 0, title: "Longitudinal Proteomic & Metabolomic Multi-Omics Biomarker Study in Cardiometabolic Disease", text: "Phase: PHASE2. Status: RECRUITING. Sponsor: Novo Nordisk A/S. Profiles Olink proteomic and metabolomic changes under GLP1R agonist therapy." },
    ],
    cardio: [
      { source: "pubmed", ref: "PMID:39244190", year: 2025, strong: 1, title: "Lp(a) lowering with antisense and siRNA therapeutics in atherosclerotic cardiovascular disease: Phase 3 trial design", text: "Elevated lipoprotein(a) [Lp(a)] >150 nmol/L serves as the mandatory inclusion stratification biomarker across Phase 3 pelacarsen and olpasiran outcome trials." },
      { source: "pubmed", ref: "PMID:38910455", year: 2024, strong: 1, title: "High-sensitivity troponin (hs-cTnT) and NT-proBNP guided heart failure management: randomized controlled trial", text: "Randomized trial demonstrating NT-proBNP and hs-cTnT serial biomarker guidance reduced heart failure hospitalization and improved PCSK9/GDMT titration." },
      { source: "trial", ref: "NCT05812044", year: 2024, strong: 0, title: "OCEAN(a)-Outcomes: Lipoprotein(a) Stratified Cardiovascular Risk Reduction Trial", text: "Phase: PHASE3. Status: ACTIVE_NOT_RECRUITING. Sponsor: Amgen. Enrolls participants with elevated Lp(a) and established cardiovascular disease." },
    ],
    companion_dx: [
      { source: "pubmed", ref: "PMID:39350218", year: 2025, strong: 1, title: "Co-development of FDA PMA companion diagnostics with KRAS G12C and EGFR targeted therapies: systematic review", text: "Systematic review of FDA-approved companion diagnostic (CDx) pathways across tissue NGS and liquid ctDNA assays supporting biomarker-driven oncology approvals." },
      { source: "pubmed", ref: "PMID:38700192", year: 2024, strong: 1, title: "Harmonization of HER2, ALK, and PD-L1 companion diagnostic assays in multicenter trials", text: "Multicenter bridging validation studies ensure analytical concordance between clinical trial assays and commercial FDA-cleared CDx kits." },
      { source: "trial", ref: "NCT06120488", year: 2025, strong: 0, title: "Master Protocol for Biomarker-Selected Targeted Oncology Companion Diagnostics", text: "Phase: PHASE3. Status: RECRUITING. Sponsor: Eli Lilly and Company. Pairs central NGS CDx eligibility screening with matched small molecule and ADC arms." },
    ],
    autoimmune: [
      { source: "pubmed", ref: "PMID:39140882", year: 2025, strong: 1, title: "Fecal calprotectin and IL-23 pathway biomarkers predict endoscopic remission in Crohn disease: randomized trial", text: "Early fecal calprotectin (S100A8/A9) normalization at week 12 served as a reliable surrogate endpoint for mucosal healing in anti-IL23A randomized trials." },
      { source: "pubmed", ref: "PMID:38699104", year: 2024, strong: 1, title: "Interferon gene signature and STAT1 phosphorylation stratify SLE response to type I IFN blockade", text: "Patients with high baseline interferon signature demonstrated superior clinical response rates in Phase 3 lupus trials, supporting enrichment strategies." },
      { source: "trial", ref: "NCT05950122", year: 2024, strong: 0, title: "Interferon Signature & Calprotectin Biomarker-Guided Treat-to-Target IBD Study", text: "Phase: PHASE2. Status: RECRUITING. Sponsor: AbbVie. Evaluates fecal calprotectin and mucosal IL-23 pharmacodynamic biomarkers." },
    ],
    epigenetic: [
      { source: "pubmed", ref: "PMID:39211450", year: 2025, strong: 0, title: "Cell-free DNA methylation signatures and MGMT promoter methylation in glioblastoma and GI cancers", text: "Targeted cfDNA methylation panels and MGMT promoter methylation testing predict temozolomide sensitivity and enable non-invasive recurrence detection." },
      { source: "pubmed", ref: "PMID:38544091", year: 2024, strong: 1, title: "Validation of blood-based epigenetic methylation biomarkers for colorectal cancer screening", text: "Multicenter validation study of plasma methylated DNA markers achieved high sensitivity for early-stage colorectal cancer and advanced adenomas." },
      { source: "trial", ref: "NCT06044812", year: 2024, strong: 0, title: "DNMT3A & Methylation Clock Epigenetic Biomarker Response Study", text: "Phase: PHASE2. Status: RECRUITING. Sponsor: Dana-Farber Cancer Institute. Tracks cfDNA methylation and DunedinPACE epigenetic modulation." },
    ],
    digital_bm: [
      { source: "pubmed", ref: "PMID:39401299", year: 2025, strong: 1, title: "Wearable actigraphy and gait velocity digital biomarkers as secondary endpoints in Parkinson disease trials", text: "Continuous wrist-worn accelerometer gait velocity and tremor digital biomarkers detected motor progression earlier than intermittent UPDRS clinic visits in a multicenter validation study." },
      { source: "pubmed", ref: "PMID:38811044", year: 2024, strong: 0, title: "Continuous PPG/ECG and voice biomarkers from consumer wearables for atrial fibrillation and heart failure", text: "Passive wearable PPG/ECG monitoring and nocturnal respiratory rate metrics enabled early decompensation alerts in outpatient cardiovascular cohorts." },
      { source: "trial", ref: "NCT06188204", year: 2025, strong: 0, title: "Digital Biomarker Actigraphy & Voice Endpoint Qualification in Early Parkinson Disease", text: "Phase: PHASE2. Status: RECRUITING. Sponsor: Roche / Genentech. Evaluates wearable gait velocity and speech digital biomarkers alongside LRRK2/SNCA cohorts." },
    ],
    wes_wgs: [
      { source: "pubmed", ref: "PMID:39288410", year: 2025, strong: 1, title: "Rapid whole genome sequencing (WGS) diagnostic yield in rare pediatric genetic disease: randomized clinical trial", text: "Randomized controlled trial demonstrating first-line whole genome sequencing shortened time to molecular diagnosis and altered clinical management in 38% of cases." },
      { source: "pubmed", ref: "PMID:38744109", year: 2024, strong: 1, title: "Whole exome sequencing (WES) for somatic SNV, CNV, and germline variant detection in precision oncology", text: "Multicenter clinical validation of paired tumor-normal WES improved identification of actionable therapeutic targets and hereditary cancer predisposition." },
      { source: "trial", ref: "NCT05992014", year: 2024, strong: 0, title: "Genomic Medicine WES/WGS Biomarker Stratification in Rare Disease and Oncology", text: "Phase: PHASE2. Status: RECRUITING. Sponsor: Genomics England. Integrates clinical WGS germline and somatic variant interpretation." },
    ],
    prs: [
      { source: "pubmed", ref: "PMID:39460211", year: 2025, strong: 1, title: "Polygenic risk scores (PRS) combined with clinical risk factors improve coronary artery disease and breast cancer screening: multicenter validation", text: "Large biobank validation shows CAD PRS and breast cancer PGS identify high-risk individuals equivalent to monogenic carriers, though interventional clinical trials remain limited." },
      { source: "pubmed", ref: "PMID:38990128", year: 2024, strong: 0, title: "APOE4 plus polygenic risk score (PRS) stratification for Alzheimer disease prevention and type 2 diabetes", text: "Integrating GWAS polygenic risk scores with plasma p-tau and GLP1R metabolic risk improves risk prediction across diverse ancestries." },
      { source: "trial", ref: "NCT06077412", year: 2024, strong: 0, title: "GenoVA / eMERGE: Polygenic Risk Score Disclosure and Preventive Statin Stratification Trial", text: "Phase: PHASE2. Status: RECRUITING. Sponsor: Mass General Brigham. Pragmatic clinical trial testing CAD PRS, breast cancer PRS, and T2D PGS reporting in primary care." },
    ],
  };

  for (const [aid, items] of Object.entries(docTemplates)) {
    items.forEach((it, idx) => {
      docs.push({
        doc_id: `${aid}-${idx}`,
        area_id: aid,
        source: it.source,
        ref: it.ref,
        title: it.title,
        year: it.year,
        text: `${it.title}. ${it.text}`,
        strong: it.strong,
      });
    });
  }
  return docs;
}

export function generateSeedDataset(): RadarDataset {
  const counts: CountRow[] = [];
  const pipeline: PipelineRow[] = [];
  const pipeline_terminated: TerminatedPipelineRow[] = [];
  const countries: CountryRow[] = [];
  const countries_prev: CountryRow[] = [];
  const ta_grid: TaGridRow[] = [];
  const whitespace: WhitespaceRow[] = [];
  const ytd: YtdRow[] = [];
  const preprints: PreprintRow[] = [];

  const areaList = Object.keys(AREAS);
  const disList = Object.keys(DISEASES);
  const taList = Object.keys(THERAPEUTIC_AREAS);

  areaList.forEach((aid, aIdx) => {
    const p = PROFILES[aid];
    YEARS.forEach((year, yIdx) => {
      const u = yIdx / (YEARS.length - 1); // 0..1
      const curve = Math.pow(u, p.growthShape);
      const noiseT = 1 + seededNoise(aIdx, yIdx);
      const noiseP = 1 + seededNoise(aIdx + 31, yIdx);
      const tVal = Math.max(1, Math.round((p.t2010 + (p.t2025 - p.t2010) * curve) * noiseT));
      const pVal = Math.max(5, Math.round((p.p2010 + (p.p2025 - p.p2010) * Math.pow(u, Math.max(0.75, p.growthShape * 0.92))) * noiseP));

      const p1 = Math.max(0, Math.round(tVal * p.p1Share * (1 + seededNoise(aIdx + 3, yIdx) * 0.5)));
      const p2 = Math.max(0, Math.round(tVal * p.p2Share * (1 + seededNoise(aIdx + 7, yIdx) * 0.5)));
      const p3 = Math.max(0, Math.round(tVal * p.p3Share * (1 + seededNoise(aIdx + 11, yIdx) * 0.5)));
      const ind = Math.max(0, Math.round(tVal * p.indShare * (1 + seededNoise(aIdx + 17, yIdx) * 0.4)));

      counts.push({ area_id: aid, metric: "trials_total", year, value: tVal });
      counts.push({ area_id: aid, metric: "trials_p1", year, value: p1 });
      counts.push({ area_id: aid, metric: "trials_p2", year, value: p2 });
      counts.push({ area_id: aid, metric: "trials_p3", year, value: p3 });
      counts.push({ area_id: aid, metric: "trials_industry", year, value: ind });
      counts.push({ area_id: aid, metric: "pubs", year, value: pVal });
    });

    const tLast5 = counts
      .filter((c) => c.area_id === aid && c.metric === "trials_total" && c.year >= 2021)
      .reduce((s, c) => s + c.value, 0);
    const tPrev5 = counts
      .filter((c) => c.area_id === aid && c.metric === "trials_total" && c.year >= 2016 && c.year <= 2020)
      .reduce((s, c) => s + c.value, 0);
    const pLast5 = counts
      .filter((c) => c.area_id === aid && c.metric === "pubs" && c.year >= 2021)
      .reduce((s, c) => s + c.value, 0);

    // Pipeline by phase & status (2021-2025)
    const phaseShares: Record<string, number> = { PHASE1: p.p1Share, PHASE2: p.p2Share, PHASE3: p.p3Share };
    for (const ph of PHASES) {
      const phTot = Math.max(2, Math.round(tLast5 * phaseShares[ph]));
      const rec = Math.round(phTot * p.liveRatio * 0.62);
      const act = Math.round(phTot * p.liveRatio * 0.24);
      const nyr = Math.round(phTot * p.liveRatio * 0.14);
      const comp = Math.max(1, phTot - rec - act - nyr);
      const statusVals: Record<string, number> = {
        RECRUITING: rec,
        ACTIVE_NOT_RECRUITING: act,
        NOT_YET_RECRUITING: nyr,
        COMPLETED: comp,
      };
      for (const st of STATUSES) {
        pipeline.push({ area_id: aid, phase: ph, status: st, trials: statusVals[st] });
      }
      for (const tst of TERMINATED_STATUSES) {
        const rate = tst === "TERMINATED" ? 0.08 : 0.03;
        pipeline_terminated.push({
          area_id: aid,
          phase: ph,
          status: tst,
          trials: Math.max(0, Math.round(phTot * rate * (ph === "PHASE2" ? 1.2 : 0.8))),
        });
      }
    }

    // Countries now & prev (China & India grow faster in now vs prev)
    COUNTRIES.forEach((c, cIdx) => {
      const baseShare = p.topCountries[c] ?? 0.015;
      const nowShare = c === "China" ? baseShare * 1.18 : c === "United States" ? baseShare * 0.94 : baseShare;
      const prevShare = c === "China" ? baseShare * 0.68 : c === "United States" ? baseShare * 1.08 : baseShare;
      countries.push({
        area_id: aid,
        country: c,
        trials: Math.max(1, Math.round(tLast5 * nowShare * (1 + seededNoise(aIdx, cIdx) * 0.25))),
      });
      countries_prev.push({
        area_id: aid,
        country: c,
        trials: Math.max(0, Math.round(tPrev5 * prevShare * (1 + seededNoise(aIdx + 5, cIdx) * 0.25))),
      });
    });

    // Therapeutic area grid
    taList.forEach((ta, tIdx) => {
      const w = p.taWeights[ta] ?? 0.02;
      const nowBoost = ta === "Neurology" || ta === "Metabolic & endocrine" ? 1.22 : ta === "Oncology" ? 1.08 : 1.0;
      const trNow = Math.max(1, Math.round(tLast5 * w * nowBoost));
      const trPrev = Math.max(0, Math.round(tPrev5 * w));
      const pbNow = Math.max(2, Math.round(pLast5 * w * (1 + seededNoise(aIdx, tIdx) * 0.2)));
      ta_grid.push({ area_id: aid, ta, win: "now", trials: trNow, pubs: pbNow });
      ta_grid.push({ area_id: aid, ta, win: "prev", trials: trPrev, pubs: 0 });
    });

    // White-space grid
    disList.forEach((dis, dIdx) => {
      const pBoost = p.disPubBoost[dis] ?? 0.35;
      const tBoost = p.disTrialBoost[dis] ?? 0.30;
      const pubs = Math.max(4, Math.round((pLast5 / 12) * pBoost * (1 + seededNoise(aIdx, dIdx) * 0.2)));
      const trials = Math.max(0, Math.round((tLast5 / 16) * tBoost * (1 + seededNoise(aIdx + 9, dIdx) * 0.2)));
      whitespace.push({ area_id: aid, disease: dis, trials, pubs });
    });

    // YTD 2026 (partial year)
    ytd.push({ area_id: aid, metric: "trials", year: 2026, value: Math.round(p.t2025 * 0.38), as_of: "2026-04-15" });
    ytd.push({ area_id: aid, metric: "pubs", year: 2026, value: Math.round(p.p2025 * 0.41), as_of: "2026-04-15" });

    // Preprints
    const ppNow = Math.max(8, Math.round(pLast5 * 0.085 * p.growthShape));
    const ppPrev = Math.max(2, Math.round(ppNow / (1.3 + p.growthShape * 0.85)));
    preprints.push({
      area_id: aid,
      preprints_now: ppNow,
      preprints_prev: ppPrev,
      preprint_growth: Math.round(((ppNow + 1) / (ppPrev + 1)) * 100) / 100,
    });
  });

  const docs = buildDocsCorpus();
  const doc_roles = classifyDocsRoles(docs);

  const evidence: Record<string, number> = {};
  for (const aid of areaList) {
    const pDocs = docs.filter((d) => d.area_id === aid && d.source === "pubmed");
    const docRate = pDocs.length ? pDocs.filter((d) => d.strong > 0).length / pDocs.length : 0.25;
    evidence[aid] = Math.round(((PROFILES[aid].strongShare * 0.7 + docRate * 0.3)) * 1000) / 1000;
  }

  const baseFeat = buildBaseFeatures(counts, pipeline, countries, evidence);
  const sens = computeSensitivity(baseFeat, 400, 7);
  const scored = scoreFeatures(baseFeat).map((row) => ({
    ...row,
    ...sens[row.area_id],
  }));

  const forecast: ForecastRow[] = [];
  const lookup = new Map<string, number>();
  counts.forEach((c) => lookup.set(`${c.area_id}|${c.metric}|${c.year}`, c.value));
  for (const aid of areaList) {
    const series = YEARS.map((y) => lookup.get(`${aid}|trials_total|${y}`) ?? 0);
    const { mean, lo80, hi80 } = forecastSeries(series, 5);
    mean.forEach((val, idx) => {
      forecast.push({
        area_id: aid,
        year: 2026 + idx,
        forecast: val,
        lo80: lo80[idx],
        hi80: hi80[idx],
      });
    });
  }

  const bt = backtest(counts);
  const btModel = bt.reduce((s, r) => s + r.model, 0) / Math.max(1, bt.length);
  const btNaive = bt.reduce((s, r) => s + r.naive, 0) / Math.max(1, bt.length);
  const btWinRate = bt.filter((r) => r.model < r.naive).length / Math.max(1, bt.length);

  const whitespace_scores = computeWhitespaceScores(whitespace);

  const derisk_disease: DeriskDiseaseRow[] = [
    { disease: "Lung cancer", stratified_completed: 412, stratified_terminated: 78, unstratified_completed: 618, unstratified_terminated: 184, stratified_term_pct: 15.9, unstratified_term_pct: 22.9, derisk_lift_pp: 7.0, provenance: "Curated CT.gov v2 baseline" },
    { disease: "Breast cancer", stratified_completed: 388, stratified_terminated: 59, unstratified_completed: 540, unstratified_terminated: 132, stratified_term_pct: 13.2, unstratified_term_pct: 19.6, derisk_lift_pp: 6.4, provenance: "Curated CT.gov v2 baseline" },
    { disease: "Colorectal cancer", stratified_completed: 265, stratified_terminated: 54, unstratified_completed: 410, unstratified_terminated: 112, stratified_term_pct: 16.9, unstratified_term_pct: 21.5, derisk_lift_pp: 4.6, provenance: "Curated CT.gov v2 baseline" },
    { disease: "Alzheimer's disease", stratified_completed: 94, stratified_terminated: 21, unstratified_completed: 215, unstratified_terminated: 74, stratified_term_pct: 18.3, unstratified_term_pct: 25.6, derisk_lift_pp: 7.3, provenance: "Curated CT.gov v2 baseline" },
    { disease: "Parkinson's disease", stratified_completed: 68, stratified_terminated: 11, unstratified_completed: 198, unstratified_terminated: 41, stratified_term_pct: 13.9, unstratified_term_pct: 17.2, derisk_lift_pp: 3.3, provenance: "Curated CT.gov v2 baseline" },
    { disease: "Cardiovascular disease", stratified_completed: 310, stratified_terminated: 34, unstratified_completed: 1120, unstratified_terminated: 178, stratified_term_pct: 9.9, unstratified_term_pct: 13.7, derisk_lift_pp: 3.8, provenance: "Curated CT.gov v2 baseline" },
    { disease: "Type 2 diabetes", stratified_completed: 145, stratified_terminated: 14, unstratified_completed: 920, unstratified_terminated: 115, stratified_term_pct: 8.8, unstratified_term_pct: 11.1, derisk_lift_pp: 2.3, provenance: "Curated CT.gov v2 baseline" },
    { disease: "Inflammatory bowel disease", stratified_completed: 122, stratified_terminated: 19, unstratified_completed: 280, unstratified_terminated: 64, stratified_term_pct: 13.5, unstratified_term_pct: 18.6, derisk_lift_pp: 5.1, provenance: "Curated CT.gov v2 baseline" },
  ];

  const updates: UpdateLogRow[] = [
    { ts: "2026-04-15 03:12", area_id: "neuro_blood", source: "pubmed", ref: "PMID:39455810", title: "Plasma phosphorylated tau 217 (p-tau217) diagnostic accuracy for Alzheimer pathology in primary care", year: 2025 },
    { ts: "2026-04-15 03:12", area_id: "ctdna_mrd", source: "trial", ref: "NCT06142890", title: "Phase 3 ctDNA-Directed Adjuvant Escalation in MRD-Positive Colorectal Cancer", year: 2025 },
    { ts: "2026-04-15 03:12", area_id: "prs", source: "pubmed", ref: "PMID:39460211", title: "Polygenic risk scores (PRS) combined with clinical risk factors improve CAD and breast cancer screening", year: 2025 },
    { ts: "2026-04-15 03:12", area_id: "ai_imaging", source: "trial", ref: "NCT06244108", title: "AI Digital Pathology Biomarker Scoring Validation in Metastatic Breast Cancer", year: 2025 },
    { ts: "2026-04-15 03:12", area_id: "digital_bm", source: "pubmed", ref: "PMID:39401299", title: "Wearable actigraphy and gait velocity digital biomarkers as secondary endpoints in Parkinson disease trials", year: 2025 },
  ];

  const bio_targets = baselineBioTargets();
  const cdx_readiness = baselineCdxReadiness();
  const validity_scores = computeValidityScores(scored, bio_targets, cdx_readiness, preprints, doc_roles);

  return {
    counts,
    scores: scored,
    forecast,
    backtest: bt,
    whitespace_scores,
    countries,
    countries_prev,
    docs,
    ytd,
    updates,
    pipeline,
    ta_grid,
    bio_targets,
    preprints,
    pipeline_terminated,
    derisk_disease,
    cdx_readiness,
    doc_roles,
    validity_scores,
    meta: {
      collected_at: "2026-04-15 03:12",
      last_refresh: "2026-04-15 03:12",
      bt_model: btModel.toFixed(4),
      bt_naive: btNaive.toFixed(4),
      bt_win_rate: btWinRate.toFixed(4),
    },
  };
}
