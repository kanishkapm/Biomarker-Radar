"""Central configuration: biomarker areas, diseases, years, paths."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# RADAR_DB lets the refresh job build a new database beside the live one, then swap it in atomically.
DB_PATH = Path(os.environ.get("RADAR_DB", ROOT / "data" / "radar.duckdb"))
OUT_DIR = ROOT / "outputs"

YEARS = list(range(2010, 2026))          # complete calendar years only
LAST_YEAR = YEARS[-1]
WS_FROM, WS_TO = 2021, 2025              # window for the white-space grid

# Each area = one search definition for ClinicalTrials.gov (Essie syntax)
# and one for PubMed. Queries are deliberately transparent and editable.
AREAS = {
    "ctdna_mrd": dict(
        name="ctDNA & molecular residual disease",
        ct='"circulating tumor DNA" OR ctDNA OR "molecular residual disease" OR "minimal residual disease"',
        pm='"circulating tumor DNA"[tiab] OR ctDNA[tiab] OR "molecular residual disease"[tiab] OR "minimal residual disease"[tiab]'),
    "liquid_biopsy": dict(
        name="Liquid biopsy & early cancer detection",
        ct='"liquid biopsy" OR "cell-free DNA" OR "circulating tumor cells" OR "multi-cancer early detection"',
        pm='"liquid biopsy"[tiab] OR "cell-free DNA"[tiab] OR "circulating tumor cells"[tiab] OR "multi-cancer early detection"[tiab]'),
    "neuro_blood": dict(
        name="Neurodegeneration blood biomarkers",
        ct='"plasma p-tau" OR "phosphorylated tau" OR "neurofilament light" OR "amyloid biomarker"',
        pm='"p-tau"[tiab] OR "phosphorylated tau"[tiab] OR "neurofilament light"[tiab] OR "plasma amyloid"[tiab]'),
    "immuno_response": dict(
        name="Immunotherapy response biomarkers",
        ct='"tumor mutational burden" OR "PD-L1 expression" OR "microsatellite instability" OR "mismatch repair deficiency"',
        pm='"tumor mutational burden"[tiab] OR "PD-L1 expression"[tiab] OR "microsatellite instability"[tiab] OR "mismatch repair deficiency"[tiab]'),
    "cgt_markers": dict(
        name="Cell & gene therapy biomarkers",
        ct='("CAR-T" OR "CAR T" OR "gene therapy") AND biomarker',
        pm='("CAR-T"[tiab] OR "chimeric antigen receptor"[tiab] OR "gene therapy"[tiab]) AND biomarker*[tiab]'),
    "microbiome": dict(
        name="Microbiome signatures",
        ct='microbiome AND biomarker',
        pm='microbiome[tiab] AND biomarker*[tiab]'),
    "pgx": dict(
        name="Pharmacogenomics",
        ct='pharmacogenomic OR pharmacogenetic',
        pm='pharmacogenomic*[tiab] OR pharmacogenetic*[tiab]'),
    "germline": dict(
        name="Germline cancer predisposition",
        ct='germline AND (BRCA1 OR BRCA2 OR "Lynch syndrome" OR "hereditary cancer")',
        pm='germline[tiab] AND (BRCA1[tiab] OR BRCA2[tiab] OR "Lynch syndrome"[tiab] OR "hereditary cancer"[tiab])'),
    "ai_imaging": dict(
        name="AI / digital pathology & radiomics",
        ct='"digital pathology" OR radiomics OR "artificial intelligence" AND biomarker',
        pm='"digital pathology"[tiab] OR radiomic*[tiab] OR ("artificial intelligence"[tiab] AND biomarker*[tiab])'),
    "multiomics": dict(
        name="Proteomic / metabolomic / multi-omics panels",
        ct='(proteomic OR metabolomic OR "multi-omics") AND biomarker',
        pm='(proteomic*[tiab] OR metabolomic*[tiab] OR "multi-omics"[tiab]) AND biomarker*[tiab]'),
    "cardio": dict(
        name="Cardiovascular biomarkers",
        ct='"high-sensitivity troponin" OR "NT-proBNP" OR "lipoprotein(a)"',
        pm='"high-sensitivity troponin"[tiab] OR "NT-proBNP"[tiab] OR "lipoprotein(a)"[tiab]'),
    "companion_dx": dict(
        name="Companion diagnostics / biomarker-selected therapy",
        ct='"companion diagnostic" OR "biomarker-selected" OR "biomarker-driven"',
        pm='"companion diagnostic*"[tiab] OR "biomarker-driven"[tiab] OR "biomarker-selected"[tiab]'),
    "autoimmune": dict(
        name="Inflammatory & autoimmune biomarkers",
        ct='calprotectin OR autoantibody OR "interferon signature"',
        pm='calprotectin[tiab] OR autoantibod*[tiab] OR "interferon signature"[tiab]'),
    "epigenetic": dict(
        name="Epigenetic / methylation biomarkers",
        ct='(methylation OR epigenetic) AND biomarker',
        pm='(methylation[tiab] OR epigenetic[tiab]) AND biomarker*[tiab]'),
    "digital_bm": dict(
        name="Digital biomarkers & wearables",
        ct='"digital biomarker" OR wearable',
        pm='"digital biomarker*"[tiab] OR wearable*[tiab]'),
    # genomic-sequencing areas (the AND clause keeps out pathogen genome sequencing)
    "wes_wgs": dict(
        name="Whole exome / genome sequencing biomarkers",
        ct='("whole exome sequencing" OR "whole genome sequencing" OR "exome sequencing") AND (biomarker OR variant OR germline OR "rare disease" OR cancer OR tumor)',
        pm='("whole exome sequencing"[tiab] OR "whole genome sequencing"[tiab] OR "exome sequencing"[tiab]) AND (biomarker*[tiab] OR variant*[tiab] OR germline[tiab] OR "rare disease"[tiab] OR cancer[tiab] OR tumor[tiab] OR tumour[tiab])'),
    "prs": dict(
        name="Polygenic risk scores",
        ct='"polygenic risk score" OR "polygenic score" OR "polygenic risk"',
        pm='"polygenic risk score*"[tiab] OR "polygenic score*"[tiab] OR "polygenic risk"[tiab]'),
}

# The statement asks for 10-15 areas. These two overlap heavily with ctDNA and immunotherapy markers, so the app
# shows a "core 15" by default (tick a box in the sidebar to include them).
SECONDARY = {"liquid_biopsy", "companion_dx"}

# Themes named in the problem statement (AI/ML, multi-omics, immunotherapy, CGT ...) mapped to our areas
THEMES = {
    "AI / ML & digital": ["ai_imaging", "digital_bm"],
    "Multi-omics & genomics": ["multiomics", "epigenetic", "wes_wgs", "prs", "germline", "pgx", "microbiome"],
    "Immunotherapy": ["immuno_response", "companion_dx"],
    "Cell & gene therapy": ["cgt_markers"],
    "Liquid biopsy & early detection": ["ctdna_mrd", "liquid_biopsy"],
    "Neuro, cardio & immune markers": ["neuro_blood", "cardio", "autoimmune"],
}

# Therapeutic areas (ClinicalTrials.gov condition query, PubMed query)
THERAPEUTIC_AREAS = {
    "Oncology": ('cancer OR neoplasm OR tumor OR carcinoma OR leukemia OR lymphoma OR melanoma OR myeloma',
                 'cancer*[tiab] OR neoplasm*[tiab] OR tumor[tiab] OR tumour[tiab] OR carcinoma[tiab] OR leukemia[tiab] OR lymphoma[tiab]'),
    "Neurology": ('Alzheimer OR Parkinson OR dementia OR "multiple sclerosis" OR epilepsy OR stroke OR "amyotrophic lateral sclerosis"',
                  'Alzheimer*[tiab] OR Parkinson*[tiab] OR dementia[tiab] OR "multiple sclerosis"[tiab] OR epilepsy[tiab] OR stroke[tiab]'),
    "Cardiovascular": ('"heart failure" OR "myocardial infarction" OR "coronary artery disease" OR hypertension OR "atrial fibrillation" OR "cardiovascular disease"',
                       '"heart failure"[tiab] OR "myocardial infarction"[tiab] OR "coronary artery disease"[tiab] OR hypertension[tiab] OR "atrial fibrillation"[tiab] OR "cardiovascular disease"[tiab]'),
    "Metabolic & endocrine": ('"type 2 diabetes" OR "type 1 diabetes" OR obesity OR "fatty liver" OR NAFLD OR MASLD',
                              '"type 2 diabetes"[tiab] OR "type 1 diabetes"[tiab] OR obesity[tiab] OR "fatty liver"[tiab] OR NAFLD[tiab] OR MASLD[tiab]'),
    "Immunology & inflammation": ('"rheumatoid arthritis" OR lupus OR psoriasis OR Crohn OR "ulcerative colitis" OR "atopic dermatitis" OR asthma',
                                  '"rheumatoid arthritis"[tiab] OR lupus[tiab] OR psoriasis[tiab] OR Crohn*[tiab] OR "ulcerative colitis"[tiab] OR "atopic dermatitis"[tiab] OR asthma[tiab]'),
    "Rare & genetic disease": ('"rare disease" OR "genetic disorder" OR hereditary OR congenital',
                               '"rare disease"[tiab] OR "genetic disorder"[tiab] OR hereditary[tiab] OR congenital[tiab]'),
    "Infectious disease": ('sepsis OR tuberculosis OR HIV OR hepatitis OR "COVID-19" OR infection',
                           'sepsis[tiab] OR tuberculosis[tiab] OR HIV[tiab] OR hepatitis[tiab] OR "COVID-19"[tiab] OR infection[tiab]'),
    "Respiratory": ('COPD OR "pulmonary fibrosis" OR "cystic fibrosis" OR "pulmonary hypertension"',
                    'COPD[tiab] OR "pulmonary fibrosis"[tiab] OR "cystic fibrosis"[tiab] OR "pulmonary hypertension"[tiab]'),
    "Mental health": ('depression OR schizophrenia OR "bipolar disorder" OR autism OR ADHD',
                      'depression[tiab] OR schizophrenia[tiab] OR "bipolar disorder"[tiab] OR autism[tiab] OR ADHD[tiab]'),
    "Renal": ('"chronic kidney disease" OR "kidney failure" OR nephropathy OR "kidney transplant"',
              '"chronic kidney disease"[tiab] OR "kidney failure"[tiab] OR nephropathy[tiab] OR "kidney transplant"[tiab]'),
}

PREV_FROM, PREV_TO = 2016, 2020          # comparison window for "is this growing?" (country and therapeutic area)
PHASES = ["PHASE1", "PHASE2", "PHASE3"]
STATUSES = ["RECRUITING", "ACTIVE_NOT_RECRUITING", "NOT_YET_RECRUITING", "COMPLETED"]
TERMINATED_STATUSES = ["TERMINATED", "WITHDRAWN"]

# countries for the global-activity layer (trial locations, WS_FROM..WS_TO)
COUNTRIES = ["United States", "China", "India", "France", "Germany", "United Kingdom", "Italy", "Spain",
             "Canada", "Japan", "South Korea", "Netherlands", "Australia", "Brazil", "Egypt", "Denmark"]

# Published-article types treated as stronger evidence designs (used for the text-based evidence signal)
STRONG_PUBTYPES = {"Randomized Controlled Trial", "Meta-Analysis", "Systematic Review", "Validation Study",
                   "Multicenter Study", "Clinical Trial", "Practice Guideline", "Controlled Clinical Trial"}

DISEASES = {
    "Colorectal cancer": ('"colorectal cancer" OR "colon cancer" OR "rectal cancer"',
                          '"colorectal cancer"[tiab] OR "colon cancer"[tiab] OR "rectal cancer"[tiab]'),
    "Breast cancer": ('"breast cancer"', '"breast cancer"[tiab]'),
    "Lung cancer": ('"lung cancer" OR NSCLC', '"lung cancer"[tiab] OR NSCLC[tiab]'),
    "Alzheimer's disease": ('"Alzheimer"', 'Alzheimer*[tiab]'),
    "Parkinson's disease": ('"Parkinson"', 'Parkinson*[tiab]'),
    "Cardiovascular disease": ('"cardiovascular disease" OR "heart failure" OR "myocardial infarction"',
                               '"cardiovascular disease"[tiab] OR "heart failure"[tiab] OR "myocardial infarction"[tiab]'),
    "Type 2 diabetes": ('"type 2 diabetes"', '"type 2 diabetes"[tiab]'),
    "Inflammatory bowel disease": ('"Crohn" OR "ulcerative colitis" OR "inflammatory bowel disease"',
                                   'Crohn*[tiab] OR "ulcerative colitis"[tiab] OR "inflammatory bowel disease"[tiab]'),
}

# Verified Ensembl gene IDs (Open Targets Platform v4) for target-biomarker-drug mapping
GENE_ENSEMBL = {
    "KRAS": "ENSG00000133703", "EGFR": "ENSG00000146648", "ERBB2": "ENSG00000141736",
    "ESR1": "ENSG00000091831", "TP53": "ENSG00000141510", "BRCA1": "ENSG00000012048",
    "BRCA2": "ENSG00000139618", "CD274": "ENSG00000120217", "MSH2": "ENSG00000095002",
    "TNFRSF17": "ENSG00000048462", "CD19": "ENSG00000177455", "MAPT": "ENSG00000186868",
    "NEFL": "ENSG00000277586", "APP": "ENSG00000142192", "TREM2": "ENSG00000095970",
    "LRRK2": "ENSG00000188906", "SNCA": "ENSG00000145335", "PCSK9": "ENSG00000169174",
    "LPA": "ENSG00000198670", "NPPB": "ENSG00000120937", "TNNI3": "ENSG00000129991",
    "CYP2C19": "ENSG00000165841", "DPYD": "ENSG00000188641", "UGT1A1": "ENSG00000241635",
    "S100A8": "ENSG00000143546", "IFNG": "ENSG00000111537", "STAT1": "ENSG00000115415",
    "DNMT3A": "ENSG00000119772", "MGMT": "ENSG00000170430", "GLP1R": "ENSG00000112164",
    "IL23A": "ENSG00000110944", "GDF15": "ENSG00000130513",
}

# Area -> bioinformatics anchor genes, regulatory CDx/IVD readiness, and representative named biomarkers
AREA_BIO = {
    "ctdna_mrd": dict(
        genes=["KRAS", "EGFR", "ESR1", "TP53"],
        cdx_tier="FDA-Cleared CDx",
        cdx_query='"circulating tumor DNA" OR "liquid biopsy" OR "Guardant360" OR "FoundationOne Liquid"',
        cdx_note="FDA-cleared ctDNA CDx panels (e.g., Guardant360 CDx, FoundationOne Liquid CDx); MRD assays expanding.",
        entities=["ctDNA", "MRD", "EGFR", "KRAS", "ESR1", "PIK3CA", "TP53"],
    ),
    "liquid_biopsy": dict(
        genes=["EGFR", "KRAS", "ERBB2", "TP53"],
        cdx_tier="FDA-Cleared CDx",
        cdx_query='"liquid biopsy" OR "cell-free DNA"',
        cdx_note="Cleared liquid biopsy CDx in NSCLC/breast; MCED screening tests remain LDT/breakthrough stage.",
        entities=["cfDNA", "CTCs", "MCED", "ctDNA", "EGFR", "KRAS"],
    ),
    "neuro_blood": dict(
        genes=["MAPT", "NEFL", "APP", "TREM2", "LRRK2", "SNCA"],
        cdx_tier="FDA-Cleared IVD",
        cdx_query='"p-tau" OR "amyloid" OR "neurofilament"',
        cdx_note="CSF & emerging plasma p-tau217 / amyloid IVD clearances; blood NfL/TREM2 largely RUO/LDT.",
        entities=["p-tau217", "p-tau181", "NfL", "Abeta42/40", "GFAP", "TREM2", "alpha-synuclein"],
    ),
    "immuno_response": dict(
        genes=["CD274", "MSH2", "IFNG", "STAT1"],
        cdx_tier="FDA-Cleared CDx",
        cdx_query='"PD-L1" OR "microsatellite instability" OR "tumor mutational burden"',
        cdx_note="Established FDA-cleared CDx (PD-L1 IHC 22C3/SP142, TMB, MSI-H/dMMR).",
        entities=["PD-L1", "TMB", "MSI-H", "dMMR", "IFN-gamma", "TILs"],
    ),
    "cgt_markers": dict(
        genes=["CD19", "TNFRSF17", "IFNG"],
        cdx_tier="CLIA / LDT Available",
        cdx_query='"CAR-T" OR "chimeric antigen receptor"',
        cdx_note="Vector copy number, CAR persistence & CRS cytokines (IL-6/IFN-g) run via central CLIA labs.",
        entities=["CD19", "BCMA", "CAR persistence", "IL-6", "vector copy number", "CRS"],
    ),
    "microbiome": dict(
        genes=["IL23A", "S100A8"],
        cdx_tier="RUO / Pre-commercial",
        cdx_query='"microbiome" AND "diagnostic"',
        cdx_note="No FDA-cleared microbiome biomarker CDx yet; mostly exploratory 16S/metagenomic signatures.",
        entities=["16S rRNA", "shotgun metagenomics", "SCFA", "Akkermansia", "gut dysbiosis"],
    ),
    "pgx": dict(
        genes=["CYP2C19", "DPYD", "UGT1A1"],
        cdx_tier="FDA-Cleared IVD",
        cdx_query='"CYP2C19" OR "UGT1A1" OR "pharmacogenomic"',
        cdx_note="FDA PGx labeling & cleared genotyping assays for CYP2C19, UGT1A1, TPMT; DPYD evolving.",
        entities=["CYP2C19", "CYP2D6", "DPYD", "UGT1A1", "TPMT", "HLA-B*57:01"],
    ),
    "germline": dict(
        genes=["BRCA1", "BRCA2", "MSH2", "TP53"],
        cdx_tier="FDA-Cleared CDx",
        cdx_query='"BRCA1" OR "BRCA2" OR "Lynch syndrome"',
        cdx_note="FDA-cleared BRCA1/2 CDx (BRACAnalysis CDx) for PARP inhibitors; Lynch panel IVDs.",
        entities=["BRCA1", "BRCA2", "PALB2", "MLH1", "MSH2", "HRD"],
    ),
    "ai_imaging": dict(
        genes=["ERBB2", "CD274", "EGFR"],
        cdx_tier="CLIA / Emerging SaMD",
        cdx_query='"digital pathology" OR "radiomics"',
        cdx_note="Growing FDA 510(k)/De Novo AI pathology & radiology clearances (SaMD); biomarker scoring emerging.",
        entities=["WSI AI", "radiomics", "HER2-low AI", "TROP2 QCS", "deep learning pathology"],
    ),
    "multiomics": dict(
        genes=["GDF15", "GLP1R", "IL23A", "TREM2"],
        cdx_tier="CLIA / LDT Available",
        cdx_query='"proteomic" OR "metabolomic"',
        cdx_note="High-plex proteomic/metabolomic panels (Olink, SomaScan) deployed via CLIA LDTs; CDx rare.",
        entities=["Olink proteomic", "SomaScan", "GDF-15", "metabolomic panel", "multi-omics"],
    ),
    "cardio": dict(
        genes=["NPPB", "TNNI3", "PCSK9", "LPA", "GDF15"],
        cdx_tier="FDA-Cleared IVD",
        cdx_query='"troponin" OR "NT-proBNP" OR "lipoprotein(a)"',
        cdx_note="Mature FDA-cleared IVDs for hs-TnT/hs-TnI & NT-proBNP; Lp(a) standardized assays for antisense trials.",
        entities=["hs-cTnT", "NT-proBNP", "Lp(a)", "PCSK9", "GDF-15", "GLP-1"],
    ),
    "companion_dx": dict(
        genes=["EGFR", "KRAS", "ERBB2", "BRCA1", "CD274"],
        cdx_tier="FDA-Cleared CDx",
        cdx_query='"companion diagnostic"',
        cdx_note="Direct FDA PMA pathway; core commercial mechanism for targeted oncology & precision therapies.",
        entities=["CDx", "EGFR", "KRAS G12C", "HER2", "ALK", "PD-L1", "BRCA1/2"],
    ),
    "autoimmune": dict(
        genes=["S100A8", "IFNG", "STAT1", "IL23A"],
        cdx_tier="FDA-Cleared IVD",
        cdx_query='"calprotectin" OR "autoantibody"',
        cdx_note="Cleared IVDs for fecal calprotectin & classic autoantibodies; IFN gene signature panels remain LDT/trial.",
        entities=["calprotectin", "IFN signature", "anti-CCP", "ANA", "IL-23", "STAT1"],
    ),
    "epigenetic": dict(
        genes=["MGMT", "DNMT3A"],
        cdx_tier="CLIA / LDT Available",
        cdx_query='"methylation" AND "biomarker"',
        cdx_note="Cleared stool/blood CRC methylation IVDs (e.g., Septin9/Cologuard); MGMT & methylation clocks LDT/RUO.",
        entities=["MGMT promoter", "cfDNA methylation", "DNMT3A", "DunedinPACE", "GrimAge"],
    ),
    "digital_bm": dict(
        genes=["LRRK2", "SNCA", "GLP1R"],
        cdx_tier="FDA-Cleared SaMD / RUO",
        cdx_query='"digital biomarker" OR "wearable"',
        cdx_note="510(k)-cleared ECG/sleep/actigraphy devices; composite digital endpoints undergoing FDA MDDT qualification.",
        entities=["actigraphy", "PPG/ECG", "gait velocity", "voice biomarker", "CGM"],
    ),
    "wes_wgs": dict(
        genes=["BRCA1", "TP53", "LRRK2", "DNMT3A"],
        cdx_tier="CLIA / LDT Available",
        cdx_query='"whole exome" OR "whole genome"',
        cdx_note="Clinical WES/WGS broadly offered as CLIA LDTs for rare disease & oncology; targeted CDx panels cleared.",
        entities=["WES", "WGS", "germline variant", "somatic SNV", "CNV"],
    ),
    "prs": dict(
        genes=["PCSK9", "LPA", "APP", "BRCA1", "GLP1R"],
        cdx_tier="RUO / Pre-commercial",
        cdx_query='"polygenic risk score"',
        cdx_note="No FDA-cleared CDx yet; strong academic publication lead vs. minimal interventional trials.",
        entities=["PRS", "PGS", "GWAS risk score", "APOE4 + PRS", "CAD PRS"],
    ),
}

# Clinical role classification patterns over trial/paper text
ROLE_PATTERNS = {
    "Stratification / Inclusion": r"\b(eligib\w+|inclusion|select\w+|stratif\w+|enrichment|positive|mutation|wild-type|carrier|biomarker-driven|biomarker-selected|companion diagnostic)\b",
    "Pharmacodynamic (PD)": r"\b(pharmacodynamic|target engagement|dose[- ]response|modulation|suppression|clearance|kinetics|pathway inhibition)\b",
    "Surrogate / Endpoint": r"\b(endpoint|outcome|response rate|progression-free|overall survival|prognostic|predict\w+|efficacy|minimal residual disease|MRD)\b",
    "Safety / Toxicity": r"\b(toxicity|adverse event|safety|cytokine release|CRS|hepatotoxicity|pharmacogenomic|DPYD|UGT1A1|tolerability)\b",
}
