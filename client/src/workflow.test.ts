import test from "node:test";
import assert from "node:assert/strict";
import {
  WORKFLOW_PHASES,
  WORKFLOW_STEPS,
  getNextWorkflowStep,
  getPrevWorkflowStep,
  getWorkflowStep,
} from "./workflow.ts";

test("workflow starts at Overview (Home) and ends cleanly at Ask the Radar (Chat)", () => {
  assert.equal(WORKFLOW_STEPS.length, 11);
  assert.equal(WORKFLOW_STEPS[0].key, "Overview");
  assert.equal(WORKFLOW_STEPS[0].shortLabel, "Home");
  assert.equal(WORKFLOW_STEPS[WORKFLOW_STEPS.length - 1].key, "Ask the Radar");
  assert.equal(WORKFLOW_STEPS[WORKFLOW_STEPS.length - 1].shortLabel, "Chat");

  WORKFLOW_STEPS.forEach((step, idx) => {
    assert.equal(step.step, idx + 1);
    assert.ok(WORKFLOW_PHASES.some((p) => p.phase === step.phase));
  });
});

test("prev and next navigation helpers step sequentially without dead ends", () => {
  assert.equal(getPrevWorkflowStep("Overview"), null);
  assert.equal(getNextWorkflowStep("Overview")?.key, "Key insights");
  assert.equal(getPrevWorkflowStep("Targets & Bio")?.key, "Pipeline");
  assert.equal(getNextWorkflowStep("Targets & Bio")?.key, "Area explorer");
  assert.equal(getNextWorkflowStep("Ask the Radar"), null);
  assert.equal(getWorkflowStep("Unknown").key, "Overview");
});
