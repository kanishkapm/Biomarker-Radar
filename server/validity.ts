import { AREA_BIO, AREAS, type ContextOfUse } from "./config.ts";
import type { BioTargetRow, CdxReadinessRow, DocRoleRow, PreprintRow } from "./bioinformatics.ts";
import type { AreaScoreRow } from "./model.ts";

export type QualificationStage =
  | "FDA/EMA Qualified CDx"
  | "Clinical Trial / IVD Translation"
  | "CLIA / LDT Bridging"
  | "Exploratory Discovery";

export interface ValidityScoreRow {
  area_id: string;
  name: string;
  primary_cou: ContextOfUse;
  specimen: string;
  assay: string;
  cdx_tier: string;
  pma_hits: number;
  anchor_genes: string[];
  disease_association: number; // 0-25
  clinical_outcomes: number; // 0-25
  assay_verification: number; // 0-25
  multi_source_breadth: number; // 0-25
  validity_score: number; // 0-100
  qualification_stage: QualificationStage;
  distinct_roles: number;
}

const TIER_BASE: Record<string, number> = {
  "FDA-Cleared CDx": 18,
  "FDA-Cleared IVD": 16,
  "FDA-Cleared SaMD / RUO": 12,
  "CLIA / Emerging SaMD": 11,
  "CLIA / LDT Available": 10,
  "RUO / Pre-commercial": 4,
};

const STAGE_PTS: Record<string, number> = {
  APPROVAL: 10,
  PHASE_4: 10,
  PHASE_3: 7,
  PHASE_2: 4,
  PHASE_1: 2,
};

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

export function computeValidityScores(
  scores: AreaScoreRow[],
  bioTargets: BioTargetRow[],
  cdxReadiness: CdxReadinessRow[],
  preprints: PreprintRow[],
  docRoles: DocRoleRow[],
): ValidityScoreRow[] {
  const cdxMap = new Map(cdxReadiness.map((c) => [c.area_id, c]));
  const ppMap = new Map(preprints.map((p) => [p.area_id, p]));

  return scores
    .map((sc) => {
      const aid = sc.area_id;
      const meta = AREA_BIO[aid];
      const targets = bioTargets.filter((t) => t.area_id === aid);
      const cdx = cdxMap.get(aid);
      const pp = ppMap.get(aid);
      const roles = new Set(docRoles.filter((r) => r.area_id === aid).map((r) => r.role));

      // 1. Disease Association (0-25) from Open Targets evidence
      const maxOt = targets.length ? Math.max(...targets.map((t) => t.ot_score)) : 0.4;
      const diseaseAssociation = Math.min(25, round1(maxOt * 25));

      // 2. Clinical Outcomes (0-25) from strong-design evidence + Phase 3 trial share
      const evPart = Math.min(1, Math.max(0, sc.evidence_signal) / 0.5) * 15;
      const latePart = Math.min(1, Math.max(0, sc.late_share) / 0.3) * 10;
      const clinicalOutcomes = Math.min(25, round1(evPart + latePart));

      // 3. Assay Verification (0-25) from FDA CDx/IVD readiness + openFDA PMA precedent
      const tier = cdx?.cdx_tier ?? meta?.cdx_tier ?? "Exploratory";
      const tierBase = TIER_BASE[tier] ?? 5;
      const pmaHits = cdx?.fda_pma_hits ?? 0;
      const pmaBonus = Math.min(1, pmaHits / 40) * 7;
      const assayVerification = Math.min(25, round1(tierBase + pmaBonus));

      // 4. Multi-Source Breadth (0-25) from clinical drug stage + CoU role coverage + preprints
      const bestStagePts = targets.reduce((mx, t) => Math.max(mx, STAGE_PTS[t.max_drug_stage] ?? 1), 1);
      const rolePts = Math.min(roles.size / 4, 1) * 8;
      const ppPts = Math.min((pp?.preprints_now ?? 0) / 800, 1) * 7;
      const multiSourceBreadth = Math.min(25, round1(bestStagePts + rolePts + ppPts));

      const total = Math.min(
        100,
        Math.round(diseaseAssociation + clinicalOutcomes + assayVerification + multiSourceBreadth),
      );

      let stage: QualificationStage = "Exploratory Discovery";
      if (total >= 78 && tier.startsWith("FDA-Cleared")) {
        stage = "FDA/EMA Qualified CDx";
      } else if (total >= 64) {
        stage = "Clinical Trial / IVD Translation";
      } else if (total >= 48) {
        stage = "CLIA / LDT Bridging";
      }

      return {
        area_id: aid,
        name: sc.name || AREAS[aid]?.name || aid,
        primary_cou: meta?.primary_cou ?? "Predictive / Stratification",
        specimen: meta?.specimen ?? "Plasma / Tissue",
        assay: meta?.assay ?? "NGS / Immunoassay",
        cdx_tier: tier,
        pma_hits: pmaHits,
        anchor_genes: meta?.genes ?? [],
        disease_association: diseaseAssociation,
        clinical_outcomes: clinicalOutcomes,
        assay_verification: assayVerification,
        multi_source_breadth: multiSourceBreadth,
        validity_score: total,
        qualification_stage: stage,
        distinct_roles: roles.size,
      };
    })
    .sort((a, b) => b.validity_score - a.validity_score);
}
