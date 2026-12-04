import test from "node:test";
import assert from "node:assert/strict";
import { buildOntologyJsonLd, buildOntologyRegistryPayload, expandOntologyQuery } from "./ontology.ts";
import { baselineBioTargets, baselineCdxReadiness } from "./bioinformatics.ts";
import { AREAS } from "./config.ts";

test("expandOntologyQuery resolves disease synonyms and MONDO IDs to biomarker areas", () => {
  const bySynonym = expandOntologyQuery("What liquid biopsy markers work in NSCLC?");
  assert.ok(bySynonym.matchedDiseases.includes("Lung cancer"));
  assert.ok(bySynonym.matchedAreas.includes("liquid_biopsy"));
  assert.ok(bySynonym.matchedAreas.includes("immuno_response"));

  const byId = expandOntologyQuery("MONDO:0004975 biomarkers");
  assert.ok(byId.matchedDiseases.includes("Alzheimer's disease"));
  assert.ok(byId.matchedAreas.includes("neuro_blood"));
});

test("expandOntologyQuery resolves gene HGNC/Ensembl IDs and specimen classes", () => {
  const byHgnc = expandOntologyQuery("Tell me about HGNC:6407");
  assert.ok(byHgnc.matchedGenes.includes("KRAS"));
  assert.ok(byHgnc.matchedAreas.includes("ctdna_mrd"));

  const bySpec = expandOntologyQuery("liquid biofluid assays");
  assert.ok(bySpec.matchedSpecimenClasses.includes("Liquid Biofluid"));
  assert.ok(bySpec.matchedAreas.length >= 5);
});

test("buildOntologyRegistryPayload and JSON-LD produce complete canonical graph records", () => {
  const reg = buildOntologyRegistryPayload();
  assert.equal(reg.areas.length, Object.keys(AREAS).length);
  assert.equal(reg.diseases.length, 8);
  assert.ok(reg.genes.length >= 30);

  const names = Object.fromEntries(Object.entries(AREAS).map(([k, v]) => [k, v.name]));
  const jsonLd = buildOntologyJsonLd(baselineBioTargets(), baselineCdxReadiness(), names);
  assert.ok(jsonLd["@context"].mondo);
  assert.ok(jsonLd["@graph"].length >= Object.keys(AREAS).length + 20);
});
