import { AREA_BIO, AREAS, GENE_ENSEMBL, type ContextOfUse } from "./config.ts";
import type { BioTargetRow, CdxReadinessRow } from "./bioinformatics.ts";

export interface OntologyConcept {
  id: string;
  uri: string;
  ontology: "MONDO" | "EFO" | "NCIT" | "HGNC" | "UBERON" | "OBI" | "BEST";
  label: string;
  parentClass: string;
  synonyms: string[];
  crossRefs: string[];
  areaIds: string[];
}

export interface AreaOntologyMeta {
  area_id: string;
  ncit_id: string;
  efo_id: string;
  best_category: string;
  specimen_id: string;
  specimen_class: "Liquid Biofluid" | "Solid Tissue / Pathology" | "Digital / Sensor Stream" | "Microbiome / Stool";
  assay_id: string;
  parent_domain: string;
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

export const DISEASE_ONTOLOGIES: Record<string, OntologyConcept> = {
  "Colorectal cancer": {
    id: "MONDO:0005575",
    uri: "http://purl.obolibrary.org/obo/MONDO_0005575",
    ontology: "MONDO",
    label: "Colorectal cancer",
    parentClass: "Solid Tumor / Gastrointestinal Neoplasm",
    synonyms: ["CRC", "colon cancer", "rectal cancer", "colorectal adenocarcinoma", "bowel cancer"],
    crossRefs: ["EFO:0005842", "MeSH:D015179", "NCIT:C2955"],
    areaIds: ["ctdna_mrd", "liquid_biopsy", "germline", "pgx", "companion_dx", "epigenetic"],
  },
  "Breast cancer": {
    id: "MONDO:0007254",
    uri: "http://purl.obolibrary.org/obo/MONDO_0007254",
    ontology: "MONDO",
    label: "Breast cancer",
    parentClass: "Solid Tumor / Thoracic & Endocrine Neoplasm",
    synonyms: ["BC", "breast carcinoma", "mammary carcinoma", "HER2+ breast cancer", "HR+ breast cancer", "TNBC"],
    crossRefs: ["EFO:0000305", "MeSH:D001943", "NCIT:C4872"],
    areaIds: ["ctdna_mrd", "germline", "ai_imaging", "companion_dx", "prs"],
  },
  "Lung cancer": {
    id: "MONDO:0008903",
    uri: "http://purl.obolibrary.org/obo/MONDO_0008903",
    ontology: "MONDO",
    label: "Lung cancer",
    parentClass: "Solid Tumor / Thoracic Neoplasm",
    synonyms: ["NSCLC", "non-small cell lung cancer", "non-small cell lung carcinoma", "SCLC", "lung adenocarcinoma", "pulmonary carcinoma"],
    crossRefs: ["EFO:0001071", "MONDO:0005233", "MeSH:D008175", "NCIT:C4878"],
    areaIds: ["liquid_biopsy", "immuno_response", "ctdna_mrd", "companion_dx", "ai_imaging"],
  },
  "Alzheimer's disease": {
    id: "MONDO:0004975",
    uri: "http://purl.obolibrary.org/obo/MONDO_0004975",
    ontology: "MONDO",
    label: "Alzheimer's disease",
    parentClass: "Neurodegenerative Disease",
    synonyms: ["AD", "Alzheimer disease", "amyloidopathy", "tauopathy", "p-tau217", "cognitive decline"],
    crossRefs: ["EFO:0000249", "MeSH:D000544", "NCIT:C2866"],
    areaIds: ["neuro_blood", "prs", "multiomics"],
  },
  "Parkinson's disease": {
    id: "MONDO:0005180",
    uri: "http://purl.obolibrary.org/obo/MONDO_0005180",
    ontology: "MONDO",
    label: "Parkinson's disease",
    parentClass: "Neurodegenerative Disease",
    synonyms: ["PD", "Parkinson disease", "synucleinopathy", "alpha-synuclein", "LRRK2 parkinsonism"],
    crossRefs: ["EFO:0002508", "MeSH:D010300", "NCIT:C26845"],
    areaIds: ["neuro_blood", "digital_bm", "wes_wgs"],
  },
  "Cardiovascular disease": {
    id: "MONDO:0004995",
    uri: "http://purl.obolibrary.org/obo/MONDO_0004995",
    ontology: "MONDO",
    label: "Cardiovascular disease",
    parentClass: "Cardiometabolic Disease",
    synonyms: ["CVD", "ASCVD", "heart failure", "CAD", "coronary artery disease", "myocardial infarction", "cardiomyopathy"],
    crossRefs: ["EFO:0000319", "MeSH:D002318", "NCIT:C2931"],
    areaIds: ["cardio", "prs", "pgx", "digital_bm"],
  },
  "Type 2 diabetes": {
    id: "MONDO:0005148",
    uri: "http://purl.obolibrary.org/obo/MONDO_0005148",
    ontology: "MONDO",
    label: "Type 2 diabetes",
    parentClass: "Cardiometabolic Disease",
    synonyms: ["T2D", "T2DM", "type 2 diabetes mellitus", "GLP1R", "incretin metabolic disease", "insulin resistance"],
    crossRefs: ["EFO:0001360", "MeSH:D003924", "NCIT:C26747"],
    areaIds: ["multiomics", "prs", "digital_bm", "cardio"],
  },
  "Inflammatory bowel disease": {
    id: "MONDO:0005265",
    uri: "http://purl.obolibrary.org/obo/MONDO_0005265",
    ontology: "MONDO",
    label: "Inflammatory bowel disease",
    parentClass: "Immune-Mediated Inflammatory Disease",
    synonyms: ["IBD", "Crohn disease", "Crohn's disease", "ulcerative colitis", "UC", "mucosal inflammation"],
    crossRefs: ["EFO:0003767", "MeSH:D015212", "NCIT:C3138"],
    areaIds: ["autoimmune", "microbiome", "multiomics"],
  },
};

export const GENE_ONTOLOGIES: Record<string, GeneOntologyMeta> = {
  KRAS: { symbol: "KRAS", hgnc_id: "HGNC:6407", ensembl_id: GENE_ENSEMBL.KRAS, uniprot_id: "P01116", go_process: "RAS protein signal transduction", go_id: "GO:0007265" },
  EGFR: { symbol: "EGFR", hgnc_id: "HGNC:3236", ensembl_id: GENE_ENSEMBL.EGFR, uniprot_id: "P00533", go_process: "EGFR signaling pathway", go_id: "GO:0007173" },
  ERBB2: { symbol: "ERBB2", hgnc_id: "HGNC:3430", ensembl_id: GENE_ENSEMBL.ERBB2, uniprot_id: "P04626", go_process: "ERBB2 signaling pathway", go_id: "GO:0038128" },
  ESR1: { symbol: "ESR1", hgnc_id: "HGNC:3467", ensembl_id: GENE_ENSEMBL.ESR1, uniprot_id: "P03372", go_process: "Estrogen receptor signaling", go_id: "GO:0030520" },
  TP53: { symbol: "TP53", hgnc_id: "HGNC:11998", ensembl_id: GENE_ENSEMBL.TP53, uniprot_id: "P04637", go_process: "DNA damage checkpoint signaling", go_id: "GO:0000077" },
  BRCA1: { symbol: "BRCA1", hgnc_id: "HGNC:1100", ensembl_id: GENE_ENSEMBL.BRCA1, uniprot_id: "P38398", go_process: "Double-strand break repair via HR", go_id: "GO:0000724" },
  BRCA2: { symbol: "BRCA2", hgnc_id: "HGNC:1101", ensembl_id: GENE_ENSEMBL.BRCA2, uniprot_id: "P51587", go_process: "Homologous recombination repair", go_id: "GO:0000724" },
  CD274: { symbol: "CD274", hgnc_id: "HGNC:17635", ensembl_id: GENE_ENSEMBL.CD274, uniprot_id: "Q9NZQ7", go_process: "T cell co-inhibition / PD-L1", go_id: "GO:0050868" },
  MSH2: { symbol: "MSH2", hgnc_id: "HGNC:7325", ensembl_id: GENE_ENSEMBL.MSH2, uniprot_id: "P43246", go_process: "Mismatch repair", go_id: "GO:0006298" },
  TNFRSF17: { symbol: "TNFRSF17", hgnc_id: "HGNC:11913", ensembl_id: GENE_ENSEMBL.TNFRSF17, uniprot_id: "Q02223", go_process: "B-cell maturation / NF-kB", go_id: "GO:0030183" },
  CD19: { symbol: "CD19", hgnc_id: "HGNC:1633", ensembl_id: GENE_ENSEMBL.CD19, uniprot_id: "P15391", go_process: "B cell receptor signaling", go_id: "GO:0050853" },
  MAPT: { symbol: "MAPT", hgnc_id: "HGNC:6893", ensembl_id: GENE_ENSEMBL.MAPT, uniprot_id: "P10636", go_process: "Microtubule cytoskeleton organization", go_id: "GO:0000226" },
  NEFL: { symbol: "NEFL", hgnc_id: "HGNC:7739", ensembl_id: GENE_ENSEMBL.NEFL, uniprot_id: "P07196", go_process: "Neurofilament bundle assembly", go_id: "GO:0033693" },
  APP: { symbol: "APP", hgnc_id: "HGNC:620", ensembl_id: GENE_ENSEMBL.APP, uniprot_id: "P05067", go_process: "Amyloid-beta formation", go_id: "GO:0034205" },
  TREM2: { symbol: "TREM2", hgnc_id: "HGNC:17761", ensembl_id: GENE_ENSEMBL.TREM2, uniprot_id: "Q9NZC2", go_process: "Microglial cell activation", go_id: "GO:0001774" },
  LRRK2: { symbol: "LRRK2", hgnc_id: "HGNC:18618", ensembl_id: GENE_ENSEMBL.LRRK2, uniprot_id: "Q5S007", go_process: "Autophagy / Rab phosphorylation", go_id: "GO:0006914" },
  SNCA: { symbol: "SNCA", hgnc_id: "HGNC:11138", ensembl_id: GENE_ENSEMBL.SNCA, uniprot_id: "P37840", go_process: "Synaptic vesicle regulation", go_id: "GO:0048489" },
  PCSK9: { symbol: "PCSK9", hgnc_id: "HGNC:20001", ensembl_id: GENE_ENSEMBL.PCSK9, uniprot_id: "Q8NBP7", go_process: "LDL receptor catabolic process", go_id: "GO:0032805" },
  LPA: { symbol: "LPA", hgnc_id: "HGNC:6667", ensembl_id: GENE_ENSEMBL.LPA, uniprot_id: "P08519", go_process: "Lipoprotein metabolic process", go_id: "GO:0042157" },
  NPPB: { symbol: "NPPB", hgnc_id: "HGNC:7940", ensembl_id: GENE_ENSEMBL.NPPB, uniprot_id: "P16860", go_process: "Natriuretic peptide signaling", go_id: "GO:0007166" },
  TNNI3: { symbol: "TNNI3", hgnc_id: "HGNC:11947", ensembl_id: GENE_ENSEMBL.TNNI3, uniprot_id: "P19429", go_process: "Cardiac muscle contraction", go_id: "GO:0060048" },
  CYP2C19: { symbol: "CYP2C19", hgnc_id: "HGNC:2621", ensembl_id: GENE_ENSEMBL.CYP2C19, uniprot_id: "P33261", go_process: "Xenobiotic metabolic process", go_id: "GO:0006805" },
  DPYD: { symbol: "DPYD", hgnc_id: "HGNC:3012", ensembl_id: GENE_ENSEMBL.DPYD, uniprot_id: "Q12882", go_process: "Pyrimidine nucleobase catabolism", go_id: "GO:0006208" },
  UGT1A1: { symbol: "UGT1A1", hgnc_id: "HGNC:12530", ensembl_id: GENE_ENSEMBL.UGT1A1, uniprot_id: "P22309", go_process: "Glucuronidation", go_id: "GO:0052695" },
  S100A8: { symbol: "S100A8", hgnc_id: "HGNC:10498", ensembl_id: GENE_ENSEMBL.S100A8, uniprot_id: "P05109", go_process: "Neutrophil chemotaxis", go_id: "GO:0030593" },
  IFNG: { symbol: "IFNG", hgnc_id: "HGNC:5438", ensembl_id: GENE_ENSEMBL.IFNG, uniprot_id: "P01579", go_process: "Interferon-gamma signaling", go_id: "GO:0060333" },
  STAT1: { symbol: "STAT1", hgnc_id: "HGNC:11362", ensembl_id: GENE_ENSEMBL.STAT1, uniprot_id: "P42224", go_process: "JAK-STAT signaling cascade", go_id: "GO:0007259" },
  DNMT3A: { symbol: "DNMT3A", hgnc_id: "HGNC:2978", ensembl_id: GENE_ENSEMBL.DNMT3A, uniprot_id: "Q9Y6K1", go_process: "De novo DNA methylation", go_id: "GO:0044728" },
  MGMT: { symbol: "MGMT", hgnc_id: "HGNC:7059", ensembl_id: GENE_ENSEMBL.MGMT, uniprot_id: "P16455", go_process: "Direct DNA damage reversal", go_id: "GO:0006307" },
  GLP1R: { symbol: "GLP1R", hgnc_id: "HGNC:4324", ensembl_id: GENE_ENSEMBL.GLP1R, uniprot_id: "P43220", go_process: "Glucagon-like peptide receptor signaling", go_id: "GO:0007186" },
  IL23A: { symbol: "IL23A", hgnc_id: "HGNC:15488", ensembl_id: GENE_ENSEMBL.IL23A, uniprot_id: "Q9NPF7", go_process: "Interleukin-23-mediated signaling", go_id: "GO:0038155" },
  GDF15: { symbol: "GDF15", hgnc_id: "HGNC:30142", ensembl_id: GENE_ENSEMBL.GDF15, uniprot_id: "Q99988", go_process: "Cellular stress response / TGF-beta", go_id: "GO:0007179" },
};

export const COU_ONTOLOGIES: Record<ContextOfUse, { best_id: string; uri: string; definition: string }> = {
  "Predictive / Stratification": {
    best_id: "BEST:Predictive",
    uri: "https://www.ncbi.nlm.nih.gov/books/NBK338448/#_predictive_biomarker",
    definition: "Identifies individuals more likely to experience a favorable or unfavorable effect from exposure to a medical product.",
  },
  "Surrogate / Endpoint": {
    best_id: "BEST:Monitoring / Surrogate",
    uri: "https://www.ncbi.nlm.nih.gov/books/NBK338448/#_monitoring_biomarker",
    definition: "Measured serially to assess disease status, minimal residual disease, or serve as a clinical trial endpoint substitute.",
  },
  "Diagnostic / Screening": {
    best_id: "BEST:Diagnostic",
    uri: "https://www.ncbi.nlm.nih.gov/books/NBK338448/#_diagnostic_biomarker",
    definition: "Detects or confirms presence of a disease or condition of interest, or identifies individuals with a disease subtype.",
  },
  "Prognostic / Risk": {
    best_id: "BEST:Prognostic / Susceptibility",
    uri: "https://www.ncbi.nlm.nih.gov/books/NBK338448/#_prognostic_biomarker",
    definition: "Identifies likelihood of a clinical event, disease recurrence, progression, or baseline genetic susceptibility.",
  },
  "Pharmacodynamic (PD)": {
    best_id: "BEST:Pharmacodynamic",
    uri: "https://www.ncbi.nlm.nih.gov/books/NBK338448/#_pharmacodynamic_response_biomarker",
    definition: "Shows that a biological response has occurred in an individual exposed to a medical product or environmental agent.",
  },
  "Safety / Toxicity": {
    best_id: "BEST:Safety",
    uri: "https://www.ncbi.nlm.nih.gov/books/NBK338448/#_safety_biomarker",
    definition: "Measured before or after exposure to indicate likelihood, presence, or extent of toxicity as an adverse event.",
  },
};

export const AREA_ONTOLOGIES: Record<string, AreaOntologyMeta> = {
  ctdna_mrd: {
    area_id: "ctdna_mrd",
    ncit_id: "NCIT:C173545",
    efo_id: "EFO:0010955",
    best_category: "BEST:Monitoring / Surrogate",
    specimen_id: "UBERON:0001969",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0002117",
    parent_domain: "Liquid Biopsy & Oncology",
    synonyms: ["circulating tumor DNA", "ctDNA", "MRD", "minimal residual disease", "molecular residual disease", "Guardant360", "Signatera"],
  },
  liquid_biopsy: {
    area_id: "liquid_biopsy",
    ncit_id: "NCIT:C124328",
    efo_id: "EFO:0009912",
    best_category: "BEST:Diagnostic",
    specimen_id: "UBERON:0001969",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0002117",
    parent_domain: "Liquid Biopsy & Oncology",
    synonyms: ["cfDNA", "cell-free DNA", "MCED", "multi-cancer early detection", "CTC", "circulating tumor cells"],
  },
  neuro_blood: {
    area_id: "neuro_blood",
    ncit_id: "NCIT:C16342",
    efo_id: "EFO:0000249",
    best_category: "BEST:Diagnostic",
    specimen_id: "UBERON:0001969",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0001588",
    parent_domain: "Neurodegeneration Biofluids",
    synonyms: ["p-tau217", "p-tau181", "phosphorylated tau", "NfL", "neurofilament light", "Abeta42/40", "GFAP", "alpha-synuclein"],
  },
  immuno_response: {
    area_id: "immuno_response",
    ncit_id: "NCIT:C142396",
    efo_id: "EFO:0008568",
    best_category: "BEST:Predictive",
    specimen_id: "NCIT:C143028",
    specimen_class: "Solid Tissue / Pathology",
    assay_id: "OBI:0001980",
    parent_domain: "Immuno-Oncology & Tissue",
    synonyms: ["PD-L1", "TMB", "tumor mutational burden", "MSI-H", "dMMR", "mismatch repair deficiency", "checkpoint inhibitor"],
  },
  cgt_markers: {
    area_id: "cgt_markers",
    ncit_id: "NCIT:C15261",
    efo_id: "EFO:0009714",
    best_category: "BEST:Safety",
    specimen_id: "UBERON:0000178",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0000916",
    parent_domain: "Cell & Gene Therapy",
    synonyms: ["CAR-T", "CAR T", "BCMA", "CD19", "CRS", "cytokine release syndrome", "vector copy number", "VCN"],
  },
  microbiome: {
    area_id: "microbiome",
    ncit_id: "NCIT:C165239",
    efo_id: "EFO:0007874",
    best_category: "BEST:Pharmacodynamic",
    specimen_id: "UBERON:0001988",
    specimen_class: "Microbiome / Stool",
    assay_id: "OBI:0002623",
    parent_domain: "Host-Microbiome Axis",
    synonyms: ["gut microbiome", "16S rRNA", "shotgun metagenomics", "Akkermansia", "SCFA", "dysbiosis"],
  },
  pgx: {
    area_id: "pgx",
    ncit_id: "NCIT:C16973",
    efo_id: "EFO:0004352",
    best_category: "BEST:Safety",
    specimen_id: "UBERON:0000178",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0001271",
    parent_domain: "Clinical Pharmacogenomics",
    synonyms: ["pharmacogenomics", "pharmacogenetics", "PGx", "CYP2C19", "DPYD", "UGT1A1", "CPIC", "drug toxicity"],
  },
  germline: {
    area_id: "germline",
    ncit_id: "NCIT:C17666",
    efo_id: "EFO:0000305",
    best_category: "BEST:Predictive",
    specimen_id: "UBERON:0000178",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0002117",
    parent_domain: "Hereditary Genomics",
    synonyms: ["germline", "BRCA1", "BRCA2", "Lynch syndrome", "HRD", "PALB2", "PARP inhibitor"],
  },
  ai_imaging: {
    area_id: "ai_imaging",
    ncit_id: "NCIT:C177134",
    efo_id: "EFO:0010554",
    best_category: "BEST:Predictive",
    specimen_id: "NCIT:C143028",
    specimen_class: "Solid Tissue / Pathology",
    assay_id: "OBI:0003097",
    parent_domain: "Computational Pathology & AI",
    synonyms: ["digital pathology", "WSI", "whole slide image", "radiomics", "SaMD", "HER2-low AI", "TROP2 QCS"],
  },
  multiomics: {
    area_id: "multiomics",
    ncit_id: "NCIT:C172882",
    efo_id: "EFO:0010183",
    best_category: "BEST:Pharmacodynamic",
    specimen_id: "UBERON:0001969",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0000470",
    parent_domain: "Multi-Omics & Proteomics",
    synonyms: ["proteomics", "metabolomics", "Olink", "SomaScan", "PEA", "mass spectrometry"],
  },
  cardio: {
    area_id: "cardio",
    ncit_id: "NCIT:C16342",
    efo_id: "EFO:0000319",
    best_category: "BEST:Prognostic / Susceptibility",
    specimen_id: "UBERON:0001977",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0001588",
    parent_domain: "Cardiometabolic Biofluids",
    synonyms: ["hs-cTnT", "troponin", "NT-proBNP", "Lp(a)", "lipoprotein(a)", "PCSK9"],
  },
  companion_dx: {
    area_id: "companion_dx",
    ncit_id: "NCIT:C142473",
    efo_id: "EFO:0008568",
    best_category: "BEST:Predictive",
    specimen_id: "NCIT:C143028",
    specimen_class: "Solid Tissue / Pathology",
    assay_id: "OBI:0002117",
    parent_domain: "Regulatory Companion Diagnostics",
    synonyms: ["companion diagnostic", "CDx", "FDA PMA", "biomarker-selected", "bridging validation"],
  },
  autoimmune: {
    area_id: "autoimmune",
    ncit_id: "NCIT:C2889",
    efo_id: "EFO:0005140",
    best_category: "BEST:Pharmacodynamic",
    specimen_id: "UBERON:0001977",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0001588",
    parent_domain: "Immunology & Inflammation",
    synonyms: ["calprotectin", "S100A8", "interferon signature", "autoantibody", "ANA", "IL-23"],
  },
  epigenetic: {
    area_id: "epigenetic",
    ncit_id: "NCIT:C16555",
    efo_id: "EFO:0004191",
    best_category: "BEST:Diagnostic",
    specimen_id: "UBERON:0001969",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0000748",
    parent_domain: "Epigenomics & Methylation",
    synonyms: ["methylation", "MGMT", "epigenetic clock", "GrimAge", "DunedinPACE", "cfDNA methylation"],
  },
  digital_bm: {
    area_id: "digital_bm",
    ncit_id: "NCIT:C176731",
    efo_id: "EFO:0010554",
    best_category: "BEST:Monitoring / Surrogate",
    specimen_id: "OBI:0000968",
    specimen_class: "Digital / Sensor Stream",
    assay_id: "OBI:0000968",
    parent_domain: "Digital Health & Sensors",
    synonyms: ["actigraphy", "wearable", "PPG", "gait velocity", "voice biomarker", "MDDT", "CGM"],
  },
  wes_wgs: {
    area_id: "wes_wgs",
    ncit_id: "NCIT:C101294",
    efo_id: "EFO:0004422",
    best_category: "BEST:Diagnostic",
    specimen_id: "UBERON:0000178",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0002118",
    parent_domain: "Broad Clinical Sequencing",
    synonyms: ["WES", "WGS", "whole exome sequencing", "whole genome sequencing", "CNV", "SNV"],
  },
  prs: {
    area_id: "prs",
    ncit_id: "NCIT:C181447",
    efo_id: "EFO:0004417",
    best_category: "BEST:Prognostic / Susceptibility",
    specimen_id: "UBERON:0000178",
    specimen_class: "Liquid Biofluid",
    assay_id: "OBI:0001271",
    parent_domain: "Population Polygenic Risk",
    synonyms: ["PRS", "PGS", "polygenic risk score", "polygenic score", "GWAS risk"],
  },
};

export interface OntologyExpansion {
  matchedAreas: string[];
  matchedDiseases: string[];
  matchedGenes: string[];
  matchedSpecimenClasses: string[];
  resolvedLabels: string[];
  expandedQuery: string;
}

export function expandOntologyQuery(query: string): OntologyExpansion {
  const q = query.trim();
  const ql = q.toLowerCase();
  const areaSet = new Set<string>();
  const disSet = new Set<string>();
  const geneSet = new Set<string>();
  const specClassSet = new Set<string>();
  const labelSet = new Set<string>();
  const extraTokens = new Set<string>();

  if (!q) {
    return {
      matchedAreas: [],
      matchedDiseases: [],
      matchedGenes: [],
      matchedSpecimenClasses: [],
      resolvedLabels: [],
      expandedQuery: q,
    };
  }

  // 1. Disease ontologies (MONDO / EFO / MeSH / parent disease classes / synonyms)
  for (const [name, c] of Object.entries(DISEASE_ONTOLOGIES)) {
    const terms = [name, c.id, c.parentClass, ...c.synonyms, ...c.crossRefs];
    const hit = terms.some((t) => {
      const tl = t.toLowerCase();
      if (tl.includes(":")) return ql.includes(tl);
      const esc = tl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${esc}\\b`, "i").test(q);
    });
    if (hit) {
      disSet.add(name);
      labelSet.add(`${name} (${c.id})`);
      c.areaIds.forEach((a) => areaSet.add(a));
      extraTokens.add(name);
      c.synonyms.slice(0, 3).forEach((s) => extraTokens.add(s));
    }
  }

  // 2. Gene ontologies (HGNC / Ensembl / UniProt / GO)
  for (const [sym, g] of Object.entries(GENE_ONTOLOGIES)) {
    const hit =
      new RegExp(`\\b${sym}\\b`, "i").test(q) ||
      ql.includes(g.hgnc_id.toLowerCase()) ||
      ql.includes(g.ensembl_id.toLowerCase()) ||
      ql.includes(g.uniprot_id.toLowerCase()) ||
      ql.includes(g.go_id.toLowerCase());
    if (hit) {
      geneSet.add(sym);
      labelSet.add(`${sym} (${g.hgnc_id})`);
      extraTokens.add(sym);
      extraTokens.add(g.go_process);
      for (const [aid, meta] of Object.entries(AREA_BIO)) {
        if (meta.genes.includes(sym)) areaSet.add(aid);
      }
    }
  }

  // 3. Area & specimen-class ontologies (NCIT / EFO / UBERON / OBI / BEST)
  for (const [aid, meta] of Object.entries(AREA_ONTOLOGIES)) {
    const scMatch =
      ql.includes(meta.specimen_class.toLowerCase()) ||
      (meta.specimen_class === "Liquid Biofluid" && /\b(liquid biofluid|biofluid|blood[- ]based|plasma)\b/i.test(q)) ||
      (meta.specimen_class === "Solid Tissue / Pathology" && /\b(solid tissue|ffpe|pathology slide)\b/i.test(q));
    if (scMatch) {
      specClassSet.add(meta.specimen_class);
      areaSet.add(aid);
      labelSet.add(`${meta.specimen_class} (${meta.specimen_id})`);
    }
    const idMatch =
      ql.includes(meta.ncit_id.toLowerCase()) ||
      ql.includes(meta.efo_id.toLowerCase()) ||
      ql.includes(meta.specimen_id.toLowerCase()) ||
      ql.includes(meta.assay_id.toLowerCase()) ||
      ql.includes(meta.parent_domain.toLowerCase()) ||
      meta.synonyms.some((syn) => {
        const esc = syn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`\\b${esc}\\b`, "i").test(q);
      });
    if (idMatch) {
      areaSet.add(aid);
      labelSet.add(`${AREAS[aid]?.name ?? aid} (${meta.ncit_id})`);
      meta.synonyms.slice(0, 3).forEach((s) => extraTokens.add(s));
    }
  }

  const expandedQuery = extraTokens.size ? `${q} ${Array.from(extraTokens).join(" ")}` : q;
  return {
    matchedAreas: Array.from(areaSet),
    matchedDiseases: Array.from(disSet),
    matchedGenes: Array.from(geneSet),
    matchedSpecimenClasses: Array.from(specClassSet),
    resolvedLabels: Array.from(labelSet).slice(0, 8),
    expandedQuery,
  };
}

export function buildOntologyRegistryPayload() {
  return {
    diseases: Object.values(DISEASE_ONTOLOGIES),
    genes: Object.values(GENE_ONTOLOGIES),
    areas: Object.entries(AREA_ONTOLOGIES).map(([area_id, meta]) => ({
      ...meta,
      name: AREAS[area_id]?.name ?? area_id,
      primary_cou: AREA_BIO[area_id]?.primary_cou ?? "Predictive / Stratification",
      specimen: AREA_BIO[area_id]?.specimen ?? "Plasma / Tissue",
      assay: AREA_BIO[area_id]?.assay ?? "NGS / Immunoassay",
    })),
    cou: Object.entries(COU_ONTOLOGIES).map(([name, meta]) => ({ name, ...meta })),
  };
}

export function buildOntologyJsonLd(
  targets: BioTargetRow[],
  cdxList: CdxReadinessRow[],
  names: Record<string, string>,
) {
  const cdxByArea = new Map(cdxList.map((c) => [c.area_id, c]));
  const graph: Array<Record<string, unknown>> = [];
  const seenIds = new Set<string>();

  const pushUnique = (node: Record<string, unknown>) => {
    const id = String(node["@id"] ?? "");
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    graph.push(node);
  };

  for (const [aid, meta] of Object.entries(AREA_ONTOLOGIES)) {
    const bio = AREA_BIO[aid];
    const cdx = cdxByArea.get(aid);
    const areaTargets = targets.filter((t) => t.area_id === aid);
    pushUnique({
      "@id": `radar:area/${aid}`,
      "@type": ["skos:Concept", "ncit:BiomarkerArea"],
      "rdfs:label": names[aid] ?? AREAS[aid]?.name ?? aid,
      "skos:exactMatch": [meta.ncit_id, meta.efo_id],
      "skos:broader": meta.parent_domain,
      "best:contextOfUse": bio?.primary_cou ?? "Predictive / Stratification",
      "obi:specimen": { "@id": meta.specimen_id, "rdfs:label": bio?.specimen, "skos:broader": meta.specimen_class },
      "obi:assay": { "@id": meta.assay_id, "rdfs:label": bio?.assay },
      "fda:cdxTier": cdx?.cdx_tier ?? bio?.cdx_tier ?? "Exploratory",
      "radar:anchoredGenes": areaTargets.map((t) => GENE_ONTOLOGIES[t.gene_symbol]?.hgnc_id ?? t.ensembl_id),
    });
  }

  for (const t of targets) {
    const gOnt = GENE_ONTOLOGIES[t.gene_symbol];
    const disEntry = Object.values(DISEASE_ONTOLOGIES).find(
      (d) => t.top_disease.toLowerCase().includes(d.label.toLowerCase()) || d.synonyms.some((s) => t.top_disease.toLowerCase().includes(s.toLowerCase())),
    );
    pushUnique({
      "@id": gOnt?.hgnc_id ?? t.ensembl_id,
      "@type": "hgnc:Gene",
      "rdfs:label": t.gene_symbol,
      "ensembl:id": t.ensembl_id,
      "uniprot:id": gOnt?.uniprot_id ?? null,
      "go:biologicalProcess": gOnt ? { "@id": gOnt.go_id, "rdfs:label": gOnt.go_process } : null,
      "reactome:topPathway": t.top_pathway,
      "ot:associationScore": t.ot_score,
      "ot:associatedDisease": disEntry ? { "@id": disEntry.id, "rdfs:label": t.top_disease } : t.top_disease,
      "ot:maxDrugStage": t.max_drug_stage,
    });
  }

  return {
    "@context": {
      rdfs: "http://www.w3.org/2000/01/rdf-schema#",
      skos: "http://www.w3.org/2004/02/skos/core#",
      mondo: "http://purl.obolibrary.org/obo/MONDO_",
      efo: "http://www.ebi.ac.uk/efo/EFO_",
      ncit: "http://purl.obolibrary.org/obo/NCIT_",
      uberon: "http://purl.obolibrary.org/obo/UBERON_",
      obi: "http://purl.obolibrary.org/obo/OBI_",
      go: "http://purl.obolibrary.org/obo/GO_",
      hgnc: "https://identifiers.org/hgnc/",
      ensembl: "https://identifiers.org/ensembl/",
      uniprot: "https://identifiers.org/uniprot/",
      radar: "https://biomarker-radar.local/ontology/",
    },
    "@graph": graph,
  };
}

export interface OlsLiveHit {
  obo_id: string;
  label: string;
  ontology_name: string;
  iri: string;
  description: string;
}

export async function lookupOntologyTerm(query: string): Promise<{
  query: string;
  local: OntologyExpansion;
  ols_hits: OlsLiveHit[];
  ols_source: "live-ebi-ols4" | "local-registry-only";
}> {
  const local = expandOntologyQuery(query);
  const trimmed = query.trim();
  if (!trimmed) {
    return { query: trimmed, local, ols_hits: [], ols_source: "local-registry-only" };
  }

  try {
    const qs = new URLSearchParams({
      q: trimmed,
      ontology: "mondo,efo,obi,uberon,ncit,go",
      rows: "6",
    });
    const res = await fetch(`https://www.ebi.ac.uk/ols4/api/search?${qs.toString()}`, {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: "application/json", "User-Agent": "biomarker-radar-zenixbio/0.2" },
    });
    if (!res.ok) {
      return { query: trimmed, local, ols_hits: [], ols_source: "local-registry-only" };
    }
    const payload: any = await res.json();
    const docs: any[] = payload?.response?.docs ?? [];
    const ols_hits: OlsLiveHit[] = docs.slice(0, 6).map((d) => ({
      obo_id: String(d.obo_id || d.short_form || ""),
      label: String(d.label || ""),
      ontology_name: String(d.ontology_name || "").toUpperCase(),
      iri: String(d.iri || ""),
      description: Array.isArray(d.description) ? String(d.description[0] || "") : String(d.description || ""),
    }));
    return {
      query: trimmed,
      local,
      ols_hits,
      ols_source: ols_hits.length ? "live-ebi-ols4" : "local-registry-only",
    };
  } catch {
    return { query: trimmed, local, ols_hits: [], ols_source: "local-registry-only" };
  }
}
