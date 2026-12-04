import assert from "node:assert/strict";
import test from "node:test";
import {
  buildInsightsSlideDefinitions,
  buildSlidesBatchRequests,
  buildStrategySlideDefinitions,
} from "./googleSlides.ts";
import type { StrategyBrief } from "./types.ts";

const SAMPLE_BRIEF: StrategyBrief = {
  area_id: "ctdna_mrd",
  area_name: "ctDNA & molecular residual disease",
  disease: "Colorectal cancer",
  phase: "PHASE3",
  modality: "Targeted / Small Molecule",
  momentum: 82,
  maturity: 74,
  potential: 86,
  label: "Growing",
  genes: "KRAS (OT 0.83, APPROVAL)",
  targets: [
    {
      area_id: "ctdna_mrd",
      gene_symbol: "KRAS",
      ensembl_id: "ENSG00000133703",
      approved_name: "KRas proto-oncogene",
      sm_tractable: true,
      ab_tractable: true,
      protac_tractable: true,
      sm_clinical: true,
      ab_clinical: false,
      top_pathway: "RAF/MAP kinase cascade",
      pathway_count: 12,
      top_disease: "Colorectal cancer",
      ot_score: 0.83,
      drug_count: 3,
      approved_drugs: "SOTORASIB",
      clinical_drugs: "SALIRASIB",
      modalities: "Small molecule",
      max_drug_stage: "APPROVAL",
      provenance: "Live Open Targets v4",
    },
  ],
  entities: ["ctDNA", "MRD", "KRAS"],
  cdx_tier: "FDA-Cleared CDx",
  cdx_note: "Cleared ctDNA panels",
  primary_cou: "Surrogate / Endpoint",
  specimen: "Plasma (cfDNA)",
  assay: "Targeted NGS",
  validity_score: 81,
  qualification_stage: "FDA/EMA Qualified CDx",
  derisk: {
    disease: "Colorectal cancer",
    stratified_completed: 265,
    stratified_terminated: 54,
    unstratified_completed: 410,
    unstratified_terminated: 112,
    stratified_term_pct: 16.9,
    unstratified_term_pct: 21.5,
    derisk_lift_pp: 4.6,
    provenance: "Curated CT.gov v2 baseline",
  },
  whitespace: {
    area_id: "ctdna_mrd",
    disease: "Colorectal cancer",
    trials: 24,
    pubs: 180,
    log_ratio: 1.98,
    gap: 0.45,
    candidate: false,
  },
  top_countries: [{ country: "United States", trials: 180 }],
  eligibility_snippet: "Inclusion: Confirmed Colorectal cancer; plasma ctDNA MRD+",
  evidence: [{ ref: "PMID:39412018", area_id: "ctdna_mrd", year: 2025, title: "ctDNA MRD trial", excerpt: "...", score: 3.1 }],
};

test("buildStrategySlideDefinitions produces 4 structured slides with CoU and Validity metrics", () => {
  const defs = buildStrategySlideDefinitions(SAMPLE_BRIEF);
  assert.equal(defs.length, 4);
  assert.ok(defs[0].title.includes("ctDNA"));
  assert.ok(defs[0].bullets.some((b) => b.includes("Validity Index 81/100")));
  assert.ok(defs[2].bullets.some((b) => b.includes("Eligibility Snippet:")));
});

test("buildSlidesBatchRequests generates unique objectIds and non-empty insertText calls", () => {
  const defs = buildInsightsSlideDefinitions([
    { title: "Insight A", body: "Body A" },
    { title: "Insight B", body: "Body B" },
    { title: "Insight C", body: "Body C" },
    { title: "Insight D", body: "Body D" },
    { title: "Insight E", body: "Body E" },
  ]);
  assert.equal(defs.length, 2);

  const reqs = buildSlidesBatchRequests(defs, "insights", 2);
  const createdIds = reqs
    .map((r) => (r.createSlide as { objectId?: string } | undefined)?.objectId || (r.createShape as { objectId?: string } | undefined)?.objectId)
    .filter((x): x is string => Boolean(x));

  assert.equal(new Set(createdIds).size, createdIds.length, "All objectIds must be unique");
  const texts = reqs
    .map((r) => (r.insertText as { text?: string } | undefined)?.text)
    .filter((x): x is string => typeof x === "string");
  assert.ok(texts.length >= 8);
  for (const t of texts) {
    assert.ok(t.trim().length > 0, "No empty insertText payloads");
  }
});
