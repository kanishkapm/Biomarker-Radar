export const YEARS = Array.from({ length: 16 }, (_, i) => 2010 + i); // 2010..2025
export const LAST_YEAR = YEARS[YEARS.length - 1];
export const WS_FROM = 2021;
export const WS_TO = 2025;
export const PREV_FROM = 2016;
export const PREV_TO = 2020;

export interface AreaConfig {
  name: string;
  ct: string;
  pm: string;
}

export const AREAS: Record<string, AreaConfig> = {
  ctdna_mrd: {
    name: "ctDNA & molecular residual disease",
    ct: '"circulating tumor DNA" OR ctDNA OR "molecular residual disease" OR "minimal residual disease"',
    pm: '"circulating tumor DNA"[tiab] OR ctDNA[tiab] OR "molecular residual disease"[tiab] OR "minimal residual disease"[tiab]',
  },
  liquid_biopsy: {
    name: "Liquid biopsy & early cancer detection",
    ct: '"liquid biopsy" OR "cell-free DNA" OR "circulating tumor cells" OR "multi-cancer early detection"',
    pm: '"liquid biopsy"[tiab] OR "cell-free DNA"[tiab] OR "circulating tumor cells"[tiab] OR "multi-cancer early detection"[tiab]',
  },
  neuro_blood: {
    name: "Neurodegeneration blood biomarkers",
    ct: '"plasma p-tau" OR "phosphorylated tau" OR "neurofilament light" OR "amyloid biomarker"',
    pm: '"p-tau"[tiab] OR "phosphorylated tau"[tiab] OR "neurofilament light"[tiab] OR "plasma amyloid"[tiab]',
  },
  immuno_response: {
    name: "Immunotherapy response biomarkers",
    ct: '"tumor mutational burden" OR "PD-L1 expression" OR "microsatellite instability" OR "mismatch repair deficiency"',
    pm: '"tumor mutational burden"[tiab] OR "PD-L1 expression"[tiab] OR "microsatellite instability"[tiab] OR "mismatch repair deficiency"[tiab]',
  },
  cgt_markers: {
    name: "Cell & gene therapy biomarkers",
    ct: '("CAR-T" OR "CAR T" OR "gene therapy") AND biomarker',
    pm: '("CAR-T"[tiab] OR "chimeric antigen receptor"[tiab] OR "gene therapy"[tiab]) AND biomarker*[tiab]',
  },
  microbiome: {
    name: "Microbiome signatures",
    ct: "microbiome AND biomarker",
    pm: "microbiome[tiab] AND biomarker*[tiab]",
  },
  pgx: {
    name: "Pharmacogenomics",
    ct: "pharmacogenomic OR pharmacogenetic",
    pm: "pharmacogenomic*[tiab] OR pharmacogenetic*[tiab]",
  },
  germline: {
    name: "Germline cancer predisposition",
    ct: 'germline AND (BRCA1 OR BRCA2 OR "Lynch syndrome" OR "hereditary cancer")',
    pm: 'germline[tiab] AND (BRCA1[tiab] OR BRCA2[tiab] OR "Lynch syndrome"[tiab] OR "hereditary cancer"[tiab])',
  },
  ai_imaging: {
    name: "AI / digital pathology & radiomics",
    ct: '"digital pathology" OR radiomics OR "artificial intelligence" AND biomarker',
    pm: '"digital pathology"[tiab] OR radiomic*[tiab] OR ("artificial intelligence"[tiab] AND biomarker*[tiab])',
  },
  multiomics: {
    name: "Proteomic / metabolomic / multi-omics panels",
    ct: '(proteomic OR metabolomic OR "multi-omics") AND biomarker',
    pm: '(proteomic*[tiab] OR metabolomic*[tiab] OR "multi-omics"[tiab]) AND biomarker*[tiab]',
  },
  cardio: {
    name: "Cardiovascular biomarkers",
    ct: '"high-sensitivity troponin" OR "NT-proBNP" OR "lipoprotein(a)"',
    pm: '"high-sensitivity troponin"[tiab] OR "NT-proBNP"[tiab] OR "lipoprotein(a)"[tiab]',
  },
  companion_dx: {
    name: "Companion diagnostics / biomarker-selected therapy",
    ct: '"companion diagnostic" OR "biomarker-selected" OR "biomarker-driven"',
    pm: '"companion diagnostic*"[tiab] OR "biomarker-driven"[tiab] OR "biomarker-selected"[tiab]',
  },
  autoimmune: {
    name: "Inflammatory & autoimmune biomarkers",
    ct: 'calprotectin OR autoantibody OR "interferon signature"',
    pm: 'calprotectin[tiab] OR autoantibod*[tiab] OR "interferon signature"[tiab]',
  },
  epigenetic: {
    name: "Epigenetic / methylation biomarkers",
    ct: "(methylation OR epigenetic) AND biomarker",
    pm: "(methylation[tiab] OR epigenetic[tiab]) AND biomarker*[tiab]",
  },
  digital_bm: {
    name: "Digital biomarkers & wearables",
    ct: '"digital biomarker" OR wearable',
    pm: '"digital biomarker*"[tiab] OR wearable*[tiab]',
  },
  wes_wgs: {
    name: "Whole exome / genome sequencing biomarkers",
    ct: '("whole exome sequencing" OR "whole genome sequencing" OR "exome sequencing") AND (biomarker OR variant OR germline OR "rare disease" OR cancer OR tumor)',
    pm: '("whole exome sequencing"[tiab] OR "whole genome sequencing"[tiab] OR "exome sequencing"[tiab]) AND (biomarker*[tiab] OR variant*[tiab] OR germline[tiab] OR "rare disease"[tiab] OR cancer[tiab] OR tumor[tiab] OR tumour[tiab])',
  },
  prs: {
    name: "Polygenic risk scores",
    ct: '"polygenic risk score" OR "polygenic score" OR "polygenic risk"',
    pm: '"polygenic risk score*"[tiab] OR "polygenic score*"[tiab] OR "polygenic risk"[tiab]',
  },
};

export const SECONDARY = new Set(["liquid_biopsy", "companion_dx"]);

export const SHORT: Record<string, string> = {
  ctdna_mrd: "ctDNA / MRD",
  liquid_biopsy: "Liquid biopsy",
  neuro_blood: "Neuro blood markers",
  immuno_response: "Immunotherapy response",
  cgt_markers: "Cell & gene therapy",
  microbiome: "Microbiome",
  pgx: "Pharmacogenomics",
  germline: "Germline risk",
  ai_imaging: "AI pathology / radiomics",
  multiomics: "Multi-omics panels",
  cardio: "Cardiovascular",
  companion_dx: "Companion diagnostics",
  autoimmune: "Autoimmune / inflammatory",
  epigenetic: "Epigenetic / methylation",
  digital_bm: "Digital biomarkers",
  wes_wgs: "Exome / genome seq.",
  prs: "Polygenic risk scores",
};

export const COL: Record<string, string> = {
  Emerging: "#E4572E",
  Growing: "#F3A712",
  Established: "#2E86AB",
  "Niche / slow": "#9AA5B1",
};

export const THEMES: Record<string, string[]> = {
  "AI / ML & digital": ["ai_imaging", "digital_bm"],
  "Multi-omics & genomics": ["multiomics", "epigenetic", "wes_wgs", "prs", "germline", "pgx", "microbiome"],
  Immunotherapy: ["immuno_response", "companion_dx"],
  "Cell & gene therapy": ["cgt_markers"],
  "Liquid biopsy & early detection": ["ctdna_mrd", "liquid_biopsy"],
  "Neuro, cardio & immune markers": ["neuro_blood", "cardio", "autoimmune"],
};

export const THERAPEUTIC_AREAS: Record<string, [string, string]> = {
  Oncology: [
    "cancer OR neoplasm OR tumor OR carcinoma OR leukemia OR lymphoma OR melanoma OR myeloma",
    "cancer*[tiab] OR neoplasm*[tiab] OR tumor[tiab] OR tumour[tiab] OR carcinoma[tiab] OR leukemia[tiab] OR lymphoma[tiab]",
  ],
  Neurology: [
    'Alzheimer OR Parkinson OR dementia OR "multiple sclerosis" OR epilepsy OR stroke OR "amyotrophic lateral sclerosis"',
    'Alzheimer*[tiab] OR Parkinson*[tiab] OR dementia[tiab] OR "multiple sclerosis"[tiab] OR epilepsy[tiab] OR stroke[tiab]',
  ],
  Cardiovascular: [
    '"heart failure" OR "myocardial infarction" OR "coronary artery disease" OR hypertension OR "atrial fibrillation" OR "cardiovascular disease"',
    '"heart failure"[tiab] OR "myocardial infarction"[tiab] OR "coronary artery disease"[tiab] OR hypertension[tiab] OR "atrial fibrillation"[tiab] OR "cardiovascular disease"[tiab]',
  ],
  "Metabolic & endocrine": [
    '"type 2 diabetes" OR "type 1 diabetes" OR obesity OR "fatty liver" OR NAFLD OR MASLD',
    '"type 2 diabetes"[tiab] OR "type 1 diabetes"[tiab] OR obesity[tiab] OR "fatty liver"[tiab] OR NAFLD[tiab] OR MASLD[tiab]',
  ],
  "Immunology & inflammation": [
    '"rheumatoid arthritis" OR lupus OR psoriasis OR Crohn OR "ulcerative colitis" OR "atopic dermatitis" OR asthma',
    '"rheumatoid arthritis"[tiab] OR lupus[tiab] OR psoriasis[tiab] OR Crohn*[tiab] OR "ulcerative colitis"[tiab] OR "atopic dermatitis"[tiab] OR asthma[tiab]',
  ],
  "Rare & genetic disease": [
    '"rare disease" OR "genetic disorder" OR hereditary OR congenital',
    '"rare disease"[tiab] OR "genetic disorder"[tiab] OR hereditary[tiab] OR congenital[tiab]',
  ],
  "Infectious disease": [
    'sepsis OR tuberculosis OR HIV OR hepatitis OR "COVID-19" OR infection',
    'sepsis[tiab] OR tuberculosis[tiab] OR HIV[tiab] OR hepatitis[tiab] OR "COVID-19"[tiab] OR infection[tiab]',
  ],
  Respiratory: [
    'COPD OR "pulmonary fibrosis" OR "cystic fibrosis" OR "pulmonary hypertension"',
    'COPD[tiab] OR "pulmonary fibrosis"[tiab] OR "cystic fibrosis"[tiab] OR "pulmonary hypertension"[tiab]',
  ],
  "Mental health": [
    'depression OR schizophrenia OR "bipolar disorder" OR autism OR ADHD',
    'depression[tiab] OR schizophrenia[tiab] OR "bipolar disorder"[tiab] OR autism[tiab] OR ADHD[tiab]',
  ],
  Renal: [
    '"chronic kidney disease" OR "kidney failure" OR nephropathy OR "kidney transplant"',
    '"chronic kidney disease"[tiab] OR "kidney failure"[tiab] OR nephropathy[tiab] OR "kidney transplant"[tiab]',
  ],
};

export const PHASES = ["PHASE1", "PHASE2", "PHASE3"] as const;
export const STATUSES = ["RECRUITING", "ACTIVE_NOT_RECRUITING", "NOT_YET_RECRUITING", "COMPLETED"] as const;
export const TERMINATED_STATUSES = ["TERMINATED", "WITHDRAWN"] as const;

export const COUNTRIES = [
  "United States",
  "China",
  "India",
  "France",
  "Germany",
  "United Kingdom",
  "Italy",
  "Spain",
  "Canada",
  "Japan",
  "South Korea",
  "Netherlands",
  "Australia",
  "Brazil",
  "Egypt",
  "Denmark",
];

export const WEST = new Set([
  "United States",
  "Canada",
  "France",
  "Germany",
  "United Kingdom",
  "Italy",
  "Spain",
  "Netherlands",
  "Denmark",
]);

export const LIVE = new Set(["RECRUITING", "ACTIVE_NOT_RECRUITING", "NOT_YET_RECRUITING"]);

export const STRONG_PUBTYPES = new Set([
  "Randomized Controlled Trial",
  "Meta-Analysis",
  "Systematic Review",
  "Validation Study",
  "Multicenter Study",
  "Clinical Trial",
  "Practice Guideline",
  "Controlled Clinical Trial",
]);

export const DISEASES: Record<string, [string, string]> = {
  "Colorectal cancer": [
    '"colorectal cancer" OR "colon cancer" OR "rectal cancer"',
    '"colorectal cancer"[tiab] OR "colon cancer"[tiab] OR "rectal cancer"[tiab]',
  ],
  "Breast cancer": ['"breast cancer"', '"breast cancer"[tiab]'],
  "Lung cancer": ['"lung cancer" OR NSCLC', '"lung cancer"[tiab] OR NSCLC[tiab]'],
  "Alzheimer's disease": ['"Alzheimer"', "Alzheimer*[tiab]"],
  "Parkinson's disease": ['"Parkinson"', "Parkinson*[tiab]"],
  "Cardiovascular disease": [
    '"cardiovascular disease" OR "heart failure" OR "myocardial infarction"',
    '"cardiovascular disease"[tiab] OR "heart failure"[tiab] OR "myocardial infarction"[tiab]',
  ],
  "Type 2 diabetes": ['"type 2 diabetes"', '"type 2 diabetes"[tiab]'],
  "Inflammatory bowel disease": [
    '"Crohn" OR "ulcerative colitis" OR "inflammatory bowel disease"',
    'Crohn*[tiab] OR "ulcerative colitis"[tiab] OR "inflammatory bowel disease"[tiab]',
  ],
};

export const GENE_ENSEMBL: Record<string, string> = {
  KRAS: "ENSG00000133703",
  EGFR: "ENSG00000146648",
  ERBB2: "ENSG00000141736",
  ESR1: "ENSG00000091831",
  TP53: "ENSG00000141510",
  BRCA1: "ENSG00000012048",
  BRCA2: "ENSG00000139618",
  CD274: "ENSG00000120217",
  MSH2: "ENSG00000095002",
  TNFRSF17: "ENSG00000048462",
  CD19: "ENSG00000177455",
  MAPT: "ENSG00000186868",
  NEFL: "ENSG00000277586",
  APP: "ENSG00000142192",
  TREM2: "ENSG00000095970",
  LRRK2: "ENSG00000188906",
  SNCA: "ENSG00000145335",
  PCSK9: "ENSG00000169174",
  LPA: "ENSG00000198670",
  NPPB: "ENSG00000120937",
  TNNI3: "ENSG00000129991",
  CYP2C19: "ENSG00000165841",
  DPYD: "ENSG00000188641",
  UGT1A1: "ENSG00000241635",
  S100A8: "ENSG00000143546",
  IFNG: "ENSG00000111537",
  STAT1: "ENSG00000115415",
  DNMT3A: "ENSG00000119772",
  MGMT: "ENSG00000170430",
  GLP1R: "ENSG00000112164",
  IL23A: "ENSG00000110944",
  GDF15: "ENSG00000130513",
};

export type ContextOfUse =
  | "Predictive / Stratification"
  | "Surrogate / Endpoint"
  | "Diagnostic / Screening"
  | "Prognostic / Risk"
  | "Pharmacodynamic (PD)"
  | "Safety / Toxicity";

export interface AreaBioMeta {
  genes: string[];
  cdx_tier: string;
  cdx_query: string;
  cdx_note: string;
  entities: string[];
  primary_cou: ContextOfUse;
  specimen: string;
  assay: string;
}

export const AREA_BIO: Record<string, AreaBioMeta> = {
  ctdna_mrd: {
    genes: ["KRAS", "EGFR", "ESR1", "TP53"],
    cdx_tier: "FDA-Cleared CDx",
    cdx_query: '"circulating tumor DNA" OR "liquid biopsy" OR "Guardant360" OR "FoundationOne Liquid"',
    cdx_note: "FDA-cleared ctDNA CDx panels (e.g., Guardant360 CDx, FoundationOne Liquid CDx); MRD assays expanding.",
    entities: ["ctDNA", "MRD", "EGFR", "KRAS", "ESR1", "PIK3CA", "TP53"],
    primary_cou: "Surrogate / Endpoint",
    specimen: "Plasma (cfDNA)",
    assay: "Targeted NGS / Tumor-informed ddPCR",
  },
  liquid_biopsy: {
    genes: ["EGFR", "KRAS", "ERBB2", "TP53"],
    cdx_tier: "FDA-Cleared CDx",
    cdx_query: '"liquid biopsy" OR "cell-free DNA"',
    cdx_note: "Cleared liquid biopsy CDx in NSCLC/breast; MCED screening tests remain LDT/breakthrough stage.",
    entities: ["cfDNA", "CTCs", "MCED", "ctDNA", "EGFR", "KRAS"],
    primary_cou: "Diagnostic / Screening",
    specimen: "Plasma (cfDNA / CTCs)",
    assay: "Hybrid-capture NGS / Methylation sequencing",
  },
  neuro_blood: {
    genes: ["MAPT", "NEFL", "APP", "TREM2", "LRRK2", "SNCA"],
    cdx_tier: "FDA-Cleared IVD",
    cdx_query: '"p-tau" OR "amyloid" OR "neurofilament"',
    cdx_note: "CSF & emerging plasma p-tau217 / amyloid IVD clearances; blood NfL/TREM2 largely RUO/LDT.",
    entities: ["p-tau217", "p-tau181", "NfL", "Abeta42/40", "GFAP", "TREM2", "alpha-synuclein"],
    primary_cou: "Diagnostic / Screening",
    specimen: "Plasma / CSF",
    assay: "Ultrasensitive Immunoassay (SIMOA / ECL / LC-MS)",
  },
  immuno_response: {
    genes: ["CD274", "MSH2", "IFNG", "STAT1"],
    cdx_tier: "FDA-Cleared CDx",
    cdx_query: '"PD-L1" OR "microsatellite instability" OR "tumor mutational burden"',
    cdx_note: "Established FDA-cleared CDx (PD-L1 IHC 22C3/SP142, TMB, MSI-H/dMMR).",
    entities: ["PD-L1", "TMB", "MSI-H", "dMMR", "IFN-gamma", "TILs"],
    primary_cou: "Predictive / Stratification",
    specimen: "FFPE Tumor Tissue",
    assay: "IHC (22C3/SP142) / Comprehensive NGS",
  },
  cgt_markers: {
    genes: ["CD19", "TNFRSF17", "IFNG"],
    cdx_tier: "CLIA / LDT Available",
    cdx_query: '"CAR-T" OR "chimeric antigen receptor"',
    cdx_note: "Vector copy number, CAR persistence & CRS cytokines (IL-6/IFN-g) run via central CLIA labs.",
    entities: ["CD19", "BCMA", "CAR persistence", "IL-6", "vector copy number", "CRS"],
    primary_cou: "Safety / Toxicity",
    specimen: "Whole Blood / Serum / PBMC",
    assay: "Flow Cytometry / ddPCR / Multiplex Cytokine ELISA",
  },
  microbiome: {
    genes: ["IL23A", "S100A8"],
    cdx_tier: "RUO / Pre-commercial",
    cdx_query: '"microbiome" AND "diagnostic"',
    cdx_note: "No FDA-cleared microbiome biomarker CDx yet; mostly exploratory 16S/metagenomic signatures.",
    entities: ["16S rRNA", "shotgun metagenomics", "SCFA", "Akkermansia", "gut dysbiosis"],
    primary_cou: "Pharmacodynamic (PD)",
    specimen: "Stool / Mucosal Swab",
    assay: "Shotgun Metagenomics / 16S rRNA Sequencing",
  },
  pgx: {
    genes: ["CYP2C19", "DPYD", "UGT1A1"],
    cdx_tier: "FDA-Cleared IVD",
    cdx_query: '"CYP2C19" OR "UGT1A1" OR "pharmacogenomic"',
    cdx_note: "FDA PGx labeling & cleared genotyping assays for CYP2C19, UGT1A1, TPMT; DPYD evolving.",
    entities: ["CYP2C19", "CYP2D6", "DPYD", "UGT1A1", "TPMT", "HLA-B*57:01"],
    primary_cou: "Safety / Toxicity",
    specimen: "Whole Blood / Buccal Swab",
    assay: "qPCR Genotyping / PGx Array",
  },
  germline: {
    genes: ["BRCA1", "BRCA2", "MSH2", "TP53"],
    cdx_tier: "FDA-Cleared CDx",
    cdx_query: '"BRCA1" OR "BRCA2" OR "Lynch syndrome"',
    cdx_note: "FDA-cleared BRCA1/2 CDx (BRACAnalysis CDx) for PARP inhibitors; Lynch panel IVDs.",
    entities: ["BRCA1", "BRCA2", "PALB2", "MLH1", "MSH2", "HRD"],
    primary_cou: "Predictive / Stratification",
    specimen: "Whole Blood / Saliva",
    assay: "Hereditary Germline NGS Panel",
  },
  ai_imaging: {
    genes: ["ERBB2", "CD274", "EGFR"],
    cdx_tier: "CLIA / Emerging SaMD",
    cdx_query: '"digital pathology" OR "radiomics"',
    cdx_note: "Growing FDA 510(k)/De Novo AI pathology & radiology clearances (SaMD); biomarker scoring emerging.",
    entities: ["WSI AI", "radiomics", "HER2-low AI", "TROP2 QCS", "deep learning pathology"],
    primary_cou: "Predictive / Stratification",
    specimen: "Digitized H&E / IHC Slide / CT-MRI",
    assay: "Deep Learning SaMD / Quantitative Spatial Pathology",
  },
  multiomics: {
    genes: ["GDF15", "GLP1R", "IL23A", "TREM2"],
    cdx_tier: "CLIA / LDT Available",
    cdx_query: '"proteomic" OR "metabolomic"',
    cdx_note: "High-plex proteomic/metabolomic panels (Olink, SomaScan) deployed via CLIA LDTs; CDx rare.",
    entities: ["Olink proteomic", "SomaScan", "GDF-15", "metabolomic panel", "multi-omics"],
    primary_cou: "Pharmacodynamic (PD)",
    specimen: "Plasma / Serum",
    assay: "High-Plex Proteomics (PEA / Aptamer) + LC-MS",
  },
  cardio: {
    genes: ["NPPB", "TNNI3", "PCSK9", "LPA", "GDF15"],
    cdx_tier: "FDA-Cleared IVD",
    cdx_query: '"troponin" OR "NT-proBNP" OR "lipoprotein(a)"',
    cdx_note: "Mature FDA-cleared IVDs for hs-TnT/hs-TnI & NT-proBNP; Lp(a) standardized assays for antisense trials.",
    entities: ["hs-cTnT", "NT-proBNP", "Lp(a)", "PCSK9", "GDF-15", "GLP-1"],
    primary_cou: "Prognostic / Risk",
    specimen: "Serum / Plasma",
    assay: "Automated Chemiluminescent Immunoassay (CLIA)",
  },
  companion_dx: {
    genes: ["EGFR", "KRAS", "ERBB2", "BRCA1", "CD274"],
    cdx_tier: "FDA-Cleared CDx",
    cdx_query: '"companion diagnostic"',
    cdx_note: "Direct FDA PMA pathway; core commercial mechanism for targeted oncology & precision therapies.",
    entities: ["CDx", "EGFR", "KRAS G12C", "HER2", "ALK", "PD-L1", "BRCA1/2"],
    primary_cou: "Predictive / Stratification",
    specimen: "FFPE Tumor Tissue / Plasma",
    assay: "FDA-Approved PMA NGS / IHC / FISH",
  },
  autoimmune: {
    genes: ["S100A8", "IFNG", "STAT1", "IL23A"],
    cdx_tier: "FDA-Cleared IVD",
    cdx_query: '"calprotectin" OR "autoantibody"',
    cdx_note: "Cleared IVDs for fecal calprotectin & classic autoantibodies; IFN gene signature panels remain LDT/trial.",
    entities: ["calprotectin", "IFN signature", "anti-CCP", "ANA", "IL-23", "STAT1"],
    primary_cou: "Pharmacodynamic (PD)",
    specimen: "Serum / Stool / Whole Blood",
    assay: "ELISA / Multiplex Autoantibody / RNA Transcript Signature",
  },
  epigenetic: {
    genes: ["MGMT", "DNMT3A"],
    cdx_tier: "CLIA / LDT Available",
    cdx_query: '"methylation" AND "biomarker"',
    cdx_note: "Cleared stool/blood CRC methylation IVDs (e.g., Septin9/Cologuard); MGMT & methylation clocks LDT/RUO.",
    entities: ["MGMT promoter", "cfDNA methylation", "DNMT3A", "DunedinPACE", "GrimAge"],
    primary_cou: "Diagnostic / Screening",
    specimen: "Plasma (cfDNA) / FFPE / Stool",
    assay: "Bisulfite Methylation Array / Targeted EM-seq",
  },
  digital_bm: {
    genes: ["LRRK2", "SNCA", "GLP1R"],
    cdx_tier: "FDA-Cleared SaMD / RUO",
    cdx_query: '"digital biomarker" OR "wearable"',
    cdx_note: "510(k)-cleared ECG/sleep/actigraphy devices; composite digital endpoints undergoing FDA MDDT qualification.",
    entities: ["actigraphy", "PPG/ECG", "gait velocity", "voice biomarker", "CGM"],
    primary_cou: "Surrogate / Endpoint",
    specimen: "Continuous Sensor Stream",
    assay: "Wearable Actigraphy / PPG / Acoustic ML",
  },
  wes_wgs: {
    genes: ["BRCA1", "TP53", "LRRK2", "DNMT3A"],
    cdx_tier: "CLIA / LDT Available",
    cdx_query: '"whole exome" OR "whole genome"',
    cdx_note: "Clinical WES/WGS broadly offered as CLIA LDTs for rare disease & oncology; targeted CDx panels cleared.",
    entities: ["WES", "WGS", "germline variant", "somatic SNV", "CNV"],
    primary_cou: "Diagnostic / Screening",
    specimen: "Whole Blood / Fresh-Frozen or FFPE",
    assay: "Short-Read / Long-Read Exome & Genome Sequencing",
  },
  prs: {
    genes: ["PCSK9", "LPA", "APP", "BRCA1", "GLP1R"],
    cdx_tier: "RUO / Pre-commercial",
    cdx_query: '"polygenic risk score"',
    cdx_note: "No FDA-cleared CDx yet; strong academic publication lead vs. minimal interventional trials.",
    entities: ["PRS", "PGS", "GWAS risk score", "APOE4 + PRS", "CAD PRS"],
    primary_cou: "Prognostic / Risk",
    specimen: "Whole Blood / Saliva",
    assay: "Genome-Wide Imputed SNP Genotyping Array / Low-Pass WGS",
  },
};

export const ROLE_PATTERNS: Array<[string, RegExp]> = [
  [
    "Stratification / Inclusion",
    /\b(eligib\w+|inclusion|select\w+|stratif\w+|enrichment|positive|mutation|wild-type|carrier|biomarker-driven|biomarker-selected|companion diagnostic)\b/gi,
  ],
  [
    "Pharmacodynamic (PD)",
    /\b(pharmacodynamic|target engagement|dose[- ]response|modulation|suppression|clearance|kinetics|pathway inhibition)\b/gi,
  ],
  [
    "Surrogate / Endpoint",
    /\b(endpoint|outcome|response rate|progression-free|overall survival|prognostic|predict\w+|efficacy|minimal residual disease|MRD)\b/gi,
  ],
  [
    "Safety / Toxicity",
    /\b(toxicity|adverse event|safety|cytokine release|CRS|hepatotoxicity|pharmacogenomic|DPYD|UGT1A1|tolerability)\b/gi,
  ],
];
