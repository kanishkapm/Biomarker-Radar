import { AREA_BIO, AREAS } from "./config.ts";
import {
  classifyDocsRoles,
  collectBioTargets,
  collectCdxReadiness,
  collectDeriskDisease,
  collectPreprints,
  collectTerminatedPipeline,
  ctCount,
} from "./bioinformatics.ts";
import { generateSeedDataset, type RadarDataset } from "./dataSeed.ts";
import { runCellGemmaPrototype, type CellGemmaRequest } from "./cellgemma.ts";
import { answerQuestion, BM25 } from "./rag.ts";
import { computeValidityScores } from "./validity.ts";

class RadarStore {
  dataset: RadarDataset;
  bm25: BM25;
  syncing = false;
  refreshing = false;

  constructor() {
    this.dataset = generateSeedDataset();
    this.bm25 = new BM25(this.dataset.docs);
  }

  getData() {
    return {
      ...this.dataset,
      syncing: this.syncing,
      refreshing: this.refreshing,
    };
  }

  countryActivity(areaId?: string | null, topN = 10) {
    const rows = areaId
      ? this.dataset.countries.filter((c) => c.area_id === areaId)
      : Array.from(
          this.dataset.countries.reduce((acc, r) => {
            acc.set(r.country, (acc.get(r.country) ?? 0) + r.trials);
            return acc;
          }, new Map<string, number>()),
        ).map(([country, trials]) => ({ country, trials }));
    return rows.sort((a, b) => b.trials - a.trials).slice(0, topN);
  }

  searchEvidence(query: string, areaId?: string | null, k = 5) {
    return this.bm25.search(query, k, areaId).map((h) => ({
      ref: h.ref,
      area_id: h.area_id,
      year: h.year,
      title: h.title,
      excerpt: h.text.slice(0, 400),
      score: h.score,
    }));
  }

  async ask(
    question: string,
    opts: { areaId?: string | null; apiKey?: string | null; history?: Array<{ role: string; content: string }> },
  ) {
    const upd = this.dataset.updates;
    if (/\b(what'?s new|new since|newest|latest|recently added)\b/i.test(question) && upd.length) {
      const maxTs = upd.reduce((m, u) => (u.ts > m ? u.ts : m), "");
      let latest = upd.filter((u) => u.ts === maxTs);
      const totalNew = latest.length;
      if (opts.areaId) latest = latest.filter((u) => u.area_id === opts.areaId);
      latest = latest.sort((a, b) => b.year - a.year).slice(0, 8);
      const bullets = latest
        .map((x, i) => `- [${i + 1}] ${AREAS[x.area_id]?.name ?? x.area_id}: ${x.title}`)
        .join("\n");
      return {
        answer: `**Added in the update of ${maxTs}** (${totalNew} new records overall):\n\n${bullets || "_Nothing new for this area._"}`,
        mode: "update log",
        followups: ["Which areas are emerging?", "Where are the biggest research gaps?", "Which area is closest to the clinic?"],
        sources: latest.map((x, i) => ({ n: i + 1, ref: x.ref, year: x.year, title: x.title })),
      };
    }
    return answerQuestion(this.bm25, this.dataset, question, {
      areaId: opts.areaId,
      apiKey: opts.apiKey,
      history: opts.history,
    });
  }

  strategyBrief(areaId: string, disease: string, phase = "PHASE2", modality = "Targeted / Small Molecule") {
    const prof = this.dataset.scores.find((s) => s.area_id === areaId);
    if (!prof) return { error: `unknown area_id ${areaId}` };
    const targets = this.dataset.bio_targets.filter((t) => t.area_id === areaId);
    const cdxInfo = this.dataset.cdx_readiness.find((c) => c.area_id === areaId);
    const valInfo = this.dataset.validity_scores.find((v) => v.area_id === areaId) ?? null;
    const deriskInfo =
      this.dataset.derisk_disease.find((d) => d.disease.toLowerCase().includes(disease.toLowerCase())) ?? null;
    const wsInfo =
      this.dataset.whitespace_scores.find((w) => w.area_id === areaId && w.disease === disease) ?? null;
    const topCountries = this.countryActivity(areaId, 4);
    const ev = this.searchEvidence(`${AREAS[areaId].name} ${disease}`, areaId, 4);
    const meta = AREA_BIO[areaId];
    const entities = meta?.entities ?? [];
    const geneStr = targets
      .slice(0, 4)
      .map((t) => `${t.gene_symbol} (OT ${t.ot_score.toFixed(2)}, ${t.max_drug_stage})`)
      .join(", ");
    const specimenSpec = meta?.specimen ?? valInfo?.specimen ?? "Plasma / Tissue";
    const assaySpec = meta?.assay ?? valInfo?.assay ?? "CLIA / NGS";
    const couSpec = meta?.primary_cou ?? valInfo?.primary_cou ?? "Predictive / Stratification";
    const eligClause = `Inclusion (${couSpec}): Confirmed ${disease}; validated ${assaySpec} assessment on ${specimenSpec} for ${
      entities.slice(0, 3).join(", ") || prof.name
    } prior to ${phase} enrollment; stratification aligned to ${modality} mechanism.`;

    return {
      area_id: areaId,
      area_name: prof.name,
      disease,
      phase,
      modality,
      momentum: Math.round(prof.momentum * 10) / 10,
      maturity: Math.round(prof.maturity * 10) / 10,
      potential: Math.round(prof.potential * 10) / 10,
      label: prof.label,
      genes: geneStr || "None mapped",
      targets: targets.slice(0, 5),
      entities,
      cdx_tier: cdxInfo?.cdx_tier ?? "Exploratory",
      cdx_note: cdxInfo?.cdx_note ?? "",
      primary_cou: couSpec,
      specimen: specimenSpec,
      assay: assaySpec,
      validity_score: valInfo?.validity_score ?? null,
      qualification_stage: valInfo?.qualification_stage ?? null,
      derisk: deriskInfo,
      whitespace: wsInfo,
      top_countries: topCountries,
      eligibility_snippet: eligClause,
      evidence: ev,
    };
  }

  async syncBioAndCdx() {
    if (this.syncing) return { status: "already_running" };
    this.syncing = true;
    try {
      const [bt, pp, cdx, dr, pt] = await Promise.all([
        collectBioTargets().catch(() => []),
        collectPreprints().catch(() => []),
        collectCdxReadiness().catch(() => []),
        collectDeriskDisease().catch(() => []),
        collectTerminatedPipeline().catch(() => []),
      ]);
      if (bt.length) this.dataset.bio_targets = bt;
      if (pp.some((r) => r.preprints_now > 0)) this.dataset.preprints = pp;
      if (cdx.some((r) => (r.fda_pma_hits ?? 0) > 0)) this.dataset.cdx_readiness = cdx;
      if (dr.some((r) => r.stratified_completed + r.unstratified_completed > 0)) this.dataset.derisk_disease = dr;
      if (pt.some((r) => r.trials > 0)) this.dataset.pipeline_terminated = pt;
      this.dataset.doc_roles = classifyDocsRoles(this.dataset.docs);
      this.dataset.validity_scores = computeValidityScores(
        this.dataset.scores,
        this.dataset.bio_targets,
        this.dataset.cdx_readiness,
        this.dataset.preprints,
        this.dataset.doc_roles,
      );
      const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
      this.dataset.meta.last_bio_sync = stamp;
      return {
        status: "ok",
        synced_at: stamp,
        live_targets: bt.length,
        live_preprints: pp.filter((r) => r.preprints_now > 0).length,
      };
    } finally {
      this.syncing = false;
    }
  }

  async refreshData() {
    if (this.refreshing) return { status: "already_running" };
    this.refreshing = true;
    try {
      const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
      const today = new Date().toISOString().slice(0, 10);
      const areaKeys = Object.keys(AREAS);
      // Sample live YTD counts from ClinicalTrials.gov v2 for a quick live check
      for (let i = 0; i < areaKeys.length; i += 4) {
        const batch = areaKeys.slice(i, i + 4);
        const res = await Promise.all(batch.map((aid) => ctCount(AREAS[aid].ct, 2026, 2026).catch(() => 0)));
        batch.forEach((aid, idx) => {
          if (res[idx] > 0) {
            const existing = this.dataset.ytd.find((y) => y.area_id === aid && y.metric === "trials");
            if (existing) {
              existing.value = res[idx];
              existing.as_of = today;
            }
          }
        });
      }
      this.dataset.meta.last_refresh = stamp;
      return { status: "ok", last_refresh: stamp };
    } finally {
      this.refreshing = false;
    }
  }

  async simulateCellGemma(req: CellGemmaRequest) {
    return runCellGemmaPrototype(this.bm25, this.dataset, req);
  }
}

export const store = new RadarStore();
