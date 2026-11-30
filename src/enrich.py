"""Stage 1c - Bioinformatics, De-Risking, Preprint & FDA CDx Enrichment.

Populates six additive tables in DuckDB without disturbing existing scoring tables:
  * bio_targets          (Open Targets v4 GraphQL: genes, pathways, tractability, drugs)
  * preprints            (Europe PMC SRC:PPR: bioRxiv/medRxiv early-signal counts)
  * pipeline_terminated  (ClinicalTrials.gov v2: TERMINATED / WITHDRAWN by area & phase)
  * derisk_disease       (ClinicalTrials.gov v2: biomarker-mentioned vs. overall Phase 2/3 attrition)
  * cdx_readiness        (openFDA PMA hits + FDA CDx / IVD readiness tiers)
  * doc_roles            (Clinical role & named-biomarker entity tags from `docs`)

Usage:  python src/enrich.py
"""
import duckdb

from bioinformatics import (classify_docs_roles, collect_bio_targets, collect_cdx_readiness,
                            collect_derisk_disease, collect_preprints, collect_terminated_pipeline)
from config import DB_PATH


def _save(con, name, df):
    if df is not None and len(df):
        con.execute(f"CREATE OR REPLACE TABLE {name} AS SELECT * FROM df")
        print(f"  {name}: {len(df)} rows saved")
    else:
        print(f"  {name}: 0 rows (skipped)")


def main():
    con = duckdb.connect(str(DB_PATH))
    steps = [
        ("bio_targets", collect_bio_targets),
        ("preprints", collect_preprints),
        ("pipeline_terminated", collect_terminated_pipeline),
        ("derisk_disease", collect_derisk_disease),
        ("cdx_readiness", collect_cdx_readiness),
    ]
    for name, fn in steps:
        try:
            print(f"Enriching {name}...")
            _save(con, name, fn())
        except Exception as e:
            print(f"  {name} failed ({type(e).__name__}: {e}) - leaving unchanged")

    try:
        docs = con.execute("SELECT doc_id, area_id, source, text FROM docs").df()
        _save(con, "doc_roles", classify_docs_roles(docs))
    except Exception as e:
        print(f"  doc_roles skipped ({type(e).__name__}: {e})")

    con.close()


if __name__ == "__main__":
    main()
