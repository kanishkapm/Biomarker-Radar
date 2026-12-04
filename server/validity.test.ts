import test from "node:test";
import assert from "node:assert/strict";
import { generateSeedDataset } from "./dataSeed.ts";
import { computeValidityScores } from "./validity.ts";

test("computeValidityScores returns all 17 areas with bounded 0-100 scores", () => {
  const ds = generateSeedDataset();
  const rows = computeValidityScores(
    ds.scores,
    ds.bio_targets,
    ds.cdx_readiness,
    ds.preprints,
    ds.doc_roles,
  );

  assert.equal(rows.length, ds.scores.length);
  for (const r of rows) {
    assert.ok(r.validity_score >= 0 && r.validity_score <= 100, `Out of range score for ${r.area_id}`);
    assert.ok(r.disease_association >= 0 && r.disease_association <= 25);
    assert.ok(r.clinical_outcomes >= 0 && r.clinical_outcomes <= 25);
    assert.ok(r.assay_verification >= 0 && r.assay_verification <= 25);
    assert.ok(r.multi_source_breadth >= 0 && r.multi_source_breadth <= 25);
    assert.ok(r.specimen.length > 0);
    assert.ok(r.assay.length > 0);
    assert.ok(r.primary_cou.length > 0);
  }
});

test("FDA-cleared oncology CDx areas outrank pre-commercial RUO areas on Validity Index", () => {
  const ds = generateSeedDataset();
  const rows = computeValidityScores(
    ds.scores,
    ds.bio_targets,
    ds.cdx_readiness,
    ds.preprints,
    ds.doc_roles,
  );

  const immuno = rows.find((r) => r.area_id === "immuno_response");
  const ctdna = rows.find((r) => r.area_id === "ctdna_mrd");
  const microbiome = rows.find((r) => r.area_id === "microbiome");
  const prs = rows.find((r) => r.area_id === "prs");

  assert.ok(immuno && ctdna && microbiome && prs);
  assert.ok(immuno.validity_score > microbiome.validity_score);
  assert.ok(ctdna.validity_score > prs.validity_score);
  assert.equal(immuno.qualification_stage, "FDA/EMA Qualified CDx");
});
