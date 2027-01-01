"""Pure-Python unit tests for radar_engine.py."""

import unittest

from radar_engine import (
    answer_question,
    brief_to_markdown,
    build_ontology_jsonld,
    build_strategy_brief,
    compute_theme_scores,
    compute_therapeutic_scores,
    expand_ontology_query,
    load_snapshot,
    rescore_areas,
)


class RadarEngineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data, cls.config = load_snapshot()
        secondary = set(cls.config["SECONDARY"])
        base = [s for s in cls.data["scores"] if s["area_id"] not in secondary]
        cls.scores = rescore_areas(
            base,
            cls.config["MOMENTUM_W"],
            cls.config["MATURITY_W"],
            cls.config["POTENTIAL_W"],
        )

    def test_rescore_and_aggregations(self):
        self.assertEqual(len(self.scores), 15)
        ranks = sorted(s["rank"] for s in self.scores)
        self.assertEqual(ranks, list(range(1, 16)))
        tas = compute_therapeutic_scores(self.scores, self.data["ta_grid"])
        self.assertGreaterEqual(len(tas), 5)
        themes = compute_theme_scores(self.scores, self.config["THEMES"])
        self.assertGreaterEqual(len(themes), 4)

    def test_ontology_expansion_and_jsonld(self):
        ont = self.config["ONTOLOGY"]
        exp = expand_ontology_query("Which liquid biofluid biomarkers work in NSCLC?", ont)
        self.assertTrue(any("MONDO:0008903" in lbl for lbl in exp["resolved_labels"]))
        self.assertIn("ctdna_mrd", exp["matched_areas"])
        jsonld = build_ontology_jsonld(self.data, self.config)
        self.assertIn("@context", jsonld)
        self.assertGreater(len(jsonld["@graph"]), 40)

    def test_grounded_qa_and_strategy_brief(self):
        qa = answer_question("Which areas are emerging?", self.data, self.config, self.scores)
        self.assertIn("Emerging", qa["answer"])
        self.assertGreater(len(qa["sources"]), 0)
        brief = build_strategy_brief(
            "ctdna_mrd", "Colorectal cancer", "PHASE2", "Targeted / Small Molecule", self.data, self.scores
        )
        md = brief_to_markdown(brief)
        self.assertIn("Draft Trial Eligibility Clause", md)
        self.assertIn("Colorectal cancer", md)


if __name__ == "__main__":
    unittest.main()
