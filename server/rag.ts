import { GoogleGenAI } from "@google/genai";
import { AREA_BIO, AREAS, SHORT } from "./config.ts";
import type { DocRecord } from "./bioinformatics.ts";
import type { RadarDataset } from "./dataSeed.ts";
import type { AreaScoreRow } from "./model.ts";
import { AREA_ONTOLOGIES, expandOntologyQuery } from "./ontology.ts";

const STOP = new Set(
  "a an the of and or to in on for with by is are was were be been this that these those as at it its from which what how why who when where can could should would will may might do does did than then into over under about across between among their there have has had not no we our us you your".split(
    " ",
  ),
);
const TOKEN_RE = /[a-z0-9][a-z0-9\-\+]*/g;

export function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(TOKEN_RE) ?? [];
  return matches.filter((t) => !STOP.has(t) && t.length > 1);
}

export interface SearchHit extends DocRecord {
  score: number;
}

export class BM25 {
  docs: DocRecord[];
  k1: number;
  b: number;
  tf: Map<string, number>[];
  len: number[];
  avg: number;
  idf: Map<string, number>;

  constructor(docs: DocRecord[], k1 = 1.5, b = 0.75) {
    this.docs = docs;
    this.k1 = k1;
    this.b = b;
    this.tf = docs.map((d) => {
      const m = new Map<string, number>();
      for (const t of tokenize(d.text)) m.set(t, (m.get(t) ?? 0) + 1);
      return m;
    });
    this.len = this.tf.map((c) => {
      let sum = 0;
      for (const v of c.values()) sum += v;
      return sum;
    });
    this.avg = this.len.reduce((a, b) => a + b, 0) / Math.max(docs.length, 1);
    const df = new Map<string, number>();
    for (const c of this.tf) {
      for (const t of c.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    }
    const n = docs.length;
    this.idf = new Map<string, number>();
    for (const [t, f] of df.entries()) {
      this.idf.set(t, Math.log(1 + (n - f + 0.5) / (f + 0.5)));
    }
  }

  search(query: string, k = 6, areaId?: string | null, source?: string | null): SearchHit[] {
    const q = tokenize(query);
    const scored: Array<{ s: number; i: number }> = [];
    for (let i = 0; i < this.docs.length; i++) {
      const d = this.docs[i];
      if ((areaId && d.area_id !== areaId) || (source && d.source !== source)) continue;
      let s = 0;
      for (const t of q) {
        const f = this.tf[i].get(t);
        if (f) {
          const idf = this.idf.get(t) ?? 0;
          s += (idf * f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * this.len[i]) / this.avg));
        }
      }
      if (s > 0) scored.push({ s, i });
    }
    scored.sort((a, b) => b.s - a.s);
    return scored.slice(0, k).map(({ s, i }) => ({ ...this.docs[i], score: Math.round(s * 100) / 100 }));
  }
}

const AREA_ALIASES: Array<[string, RegExp]> = [
  ["ctdna_mrd", /\b(ctdna|mrd|circulating tumor dna|minimal residual|molecular residual)\b/i],
  ["liquid_biopsy", /\b(liquid biopsy|cfdna|cell-free dna|mced|circulating tumor cell)\b/i],
  ["neuro_blood", /\b(neuro|p-tau|ptau|tau|nfl|neurofilament|alzheimer|amyloid)\b/i],
  ["immuno_response", /\b(immunotherapy|pd-l1|pdl1|tmb|tumor mutational burden|msi-h|dmmr|checkpoint)\b/i],
  ["cgt_markers", /\b(car-t|car t|cell & gene|cgt|bcma|cd19|crs|gene therapy)\b/i],
  ["microbiome", /\b(microbiome|gut|16s|metagenomic|akkermansia|dysbiosis)\b/i],
  ["pgx", /\b(pharmacogenomic|pharmacogenetic|pgx|cyp2c19|dpyd|ugt1a1|toxicity)\b/i],
  ["germline", /\b(germline|brca1|brca2|lynch|hereditary|palb2)\b/i],
  ["ai_imaging", /\b(ai|digital pathology|radiomics|whole-slide|wsi|imaging|deep learning)\b/i],
  ["multiomics", /\b(multi-omics|multiomics|proteomic|metabolomic|olink|somascan)\b/i],
  ["cardio", /\b(cardio|cardiovascular|troponin|nt-probnp|lp\(a\)|lipoprotein|pcsk9)\b/i],
  ["companion_dx", /\b(companion diagnostic|cdx|biomarker-selected|biomarker-driven)\b/i],
  ["autoimmune", /\b(autoimmune|inflammatory|calprotectin|interferon|lupus|ibd|crohn)\b/i],
  ["epigenetic", /\b(epigenetic|methylation|mgmt|dnmt3a|grimage)\b/i],
  ["digital_bm", /\b(digital biomarker|wearable|actigraphy|gait|voice biomarker|ppg)\b/i],
  ["wes_wgs", /\b(wes|wgs|whole exome|whole genome|exome sequencing)\b/i],
  ["prs", /\b(prs|pgs|polygenic)\b/i],
];

function detectMentionedAreas(text: string): string[] {
  const lower = text.toLowerCase();
  const found = new Set<string>();
  for (const [aid, rx] of AREA_ALIASES) {
    if (lower.includes(aid) || rx.test(text)) found.add(aid);
  }
  const ont = expandOntologyQuery(text);
  for (const aid of ont.matchedAreas) found.add(aid);
  return Array.from(found);
}

function structuredContext(areaIds: string[], dataset: RadarDataset): string {
  const scMap = new Map(dataset.scores.map((s) => [s.area_id, s]));
  const lines: string[] = [];
  for (const a of areaIds) {
    const r = scMap.get(a);
    if (!r) continue;
    const meta = AREA_BIO[a];
    const ont = AREA_ONTOLOGIES[a];
    const genes = (meta?.genes ?? []).slice(0, 4).join(", ");
    const cdx = dataset.cdx_readiness.find((c) => c.area_id === a)?.cdx_tier ?? meta?.cdx_tier ?? "n/a";
    const ontTag = ont ? `ontology=[${ont.ncit_id}, ${ont.efo_id}, ${ont.best_category}, ${ont.specimen_id}]` : "";
    lines.push(
      `- ${r.name}: label=${r.label}, momentum=${Math.round(r.momentum)}/100, maturity=${Math.round(r.maturity)}/100, potential=${Math.round(r.potential)}/100, rank ${r.rank} of ${dataset.scores.length}, trials ${r.trials_last5} (last 5y), forecast ~${Math.round(r.forecast_2030)} trials/yr by 2030, CDx=${cdx}, anchor_genes=[${genes}] ${ontTag}`,
    );
  }
  return lines.join("\n");
}

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 35);
}

function extractiveLines(question: string, hits: SearchHit[]): string[] {
  const q = new Set(tokenize(question));
  const out: string[] = [];
  hits.forEach((h, idx) => {
    const sents = sentences(h.text).sort((a, b) => {
      const sa = tokenize(a).filter((t) => q.has(t)).length;
      const sb = tokenize(b).filter((t) => q.has(t)).length;
      return sb - sa;
    });
    if (sents[0]) out.push(`- ${sents[0]} [${idx + 1}]`);
  });
  return out;
}

function composeInteractiveLocalAnswer(
  question: string,
  areas: string[],
  hits: SearchHit[],
  dataset: RadarDataset,
): { text: string; followups: string[]; detectedArea?: string } {
  const ql = question.toLowerCase();
  const scores = dataset.scores;
  const scMap = new Map(scores.map((s) => [s.area_id, s]));
  const primaryArea = areas[0];
  const primaryShort = primaryArea ? SHORT[primaryArea] ?? AREAS[primaryArea]?.name : undefined;

  // 1. White space / research gaps
  if (/\b(gap|gaps|white space|whitespace|under-?studied|opportunity|opportunities)\b/i.test(ql)) {
    const cands = [...dataset.whitespace_scores]
      .filter((w) => w.candidate && (!primaryArea || areas.includes(w.area_id)))
      .sort((a, b) => b.gap - a.gap)
      .slice(0, 5);
    const list = cands.length
      ? cands
      : [...dataset.whitespace_scores].filter((w) => w.candidate).sort((a, b) => b.gap - a.gap).slice(0, 5);
    const bullets = list.map(
      (c) =>
        `- **${AREAS[c.area_id]?.name ?? c.area_id}** in **${c.disease}**: ${c.pubs} papers vs. ${c.trials} trials (gap **+${c.gap.toFixed(2)}**)`,
    );
    const ev = extractiveLines(question, hits).slice(0, 3);
    const text =
      `**Top literature-over-trials white space (2021–2025)**\n` +
      `These cells have strong publication volume (≥30 papers) relative to interventional trial activity:\n\n` +
      `${bullets.join("\n")}` +
      (ev.length ? `\n\n**Supporting evidence**\n${ev.join("\n")}` : "");
    return {
      text,
      detectedArea: list[0]?.area_id ?? primaryArea,
      followups: [
        `What is the CDx readiness for ${SHORT[list[0]?.area_id] ?? "polygenic risk scores"}?`,
        `Show target genes and drugs for ${SHORT[list[0]?.area_id] ?? "polygenic risk scores"}`,
        "Which areas are emerging?",
      ],
    };
  }

  // 2. Closest to clinic / most mature
  if (/\b(closest|clinic|mature|maturity|late[- ]stage|phase 3|ready|commercial)\b/i.test(ql)) {
    const topMature = [...scores].sort((a, b) => b.maturity - a.maturity).slice(0, 5);
    const bullets = topMature.map(
      (r, i) =>
        `- **${r.name}** (${r.label}): maturity **${Math.round(r.maturity)}/100**, ${Math.round(r.late_live)} live Phase 3 trials, ${(r.industry_share * 100).toFixed(0)}% industry share, CDx: ${AREA_BIO[r.area_id]?.cdx_tier ?? "n/a"}${hits[i] ? ` [${i + 1}]` : ""}`,
    );
    return {
      text: `**Closest to the clinic (ranked by Maturity)**\n\n${bullets.join("\n")}\n\nMaturity blends Phase 3 share, 5-year trial volume, industry sponsorship, and strong-design publication evidence.`,
      detectedArea: topMature[0]?.area_id,
      followups: [
        `Tell me about ${SHORT[topMature[0]?.area_id] ?? "Cardiovascular"}`,
        "Which areas have the highest innovation potential?",
        "Where are the biggest research gaps?",
      ],
    };
  }

  // 3. Genes / targets / drugs / CDx
  if (/\b(gene|genes|target|targets|drug|drugs|pathway|cdx|fda|pma|regulatory|tractab)\b/i.test(ql)) {
    const scopeIds = areas.length ? areas : ["ctdna_mrd", "immuno_response", "neuro_blood"];
    const bt = dataset.bio_targets.filter((b) => scopeIds.includes(b.area_id)).slice(0, 6);
    const cdxRows = dataset.cdx_readiness.filter((c) => scopeIds.includes(c.area_id));
    const cdxLines = cdxRows.map(
      (c) =>
        `- **${AREAS[c.area_id]?.name ?? c.area_id}**: **${c.cdx_tier}**${c.fda_pma_hits !== null ? ` (${c.fda_pma_hits} openFDA PMA hits)` : ""} — ${c.cdx_note}`,
    );
    const geneLines = bt.map(
      (t) =>
        `- **${t.gene_symbol}** (${t.top_disease}, OT score ${t.ot_score.toFixed(2)}): ${t.max_drug_stage}; approved: ${t.approved_drugs}; pipeline: ${t.clinical_drugs}`,
    );
    return {
      text:
        `**FDA CDx & Regulatory Readiness**\n${cdxLines.join("\n")}\n\n**Anchored Open Targets Genes & Drugs**\n${geneLines.join("\n")}`,
      detectedArea: scopeIds[0],
      followups: [
        `What is the 2030 forecast for ${SHORT[scopeIds[0]] ?? "this area"}?`,
        `How strong is the clinical trial evidence for ${SHORT[scopeIds[0]] ?? "this area"}?`,
        "Which therapeutic areas are leading?",
      ],
    };
  }

  // 4. Forecast / 2030 / backtest
  if (/\b(forecast|2030|predict|projection|future|trend|backtest|grow)\b/i.test(ql)) {
    const list = areas.length
      ? areas.map((id) => scMap.get(id)).filter((x): x is AreaScoreRow => Boolean(x))
      : [...scores].sort((a, b) => b.forecast_growth - a.forecast_growth).slice(0, 5);
    const lines = list.map((r, i) => {
      const f2030 = dataset.forecast.find((f) => f.area_id === r.area_id && f.year === 2030);
      const ci = f2030 ? ` (80% interval: ${Math.round(f2030.lo80)}–${Math.round(f2030.hi80)}/yr)` : "";
      return `- **${r.name}**: projected **~${Math.round(r.forecast_2030)} trials/yr by 2030**${ci}, momentum **${Math.round(r.momentum)}/100**${hits[i] ? ` [${i + 1}]` : ""}`;
    });
    return {
      text:
        `**5-Year Clinical Trial Forecast (2026–2030)**\n\n${lines.join("\n")}\n\n` +
        `Model backtest sMAPE: **${dataset.meta.bt_model}** vs. naive **${dataset.meta.bt_naive}** (beats naive in ${(Number(dataset.meta.bt_win_rate) * 100).toFixed(0)}% of rolling forecasts).`,
      detectedArea: list[0]?.area_id,
      followups: [
        `Show target genes and CDx status for ${SHORT[list[0]?.area_id] ?? "this area"}`,
        "Which countries lead biomarker trials?",
        "Where are the biggest research gaps?",
      ],
    };
  }

  // 5. Countries / geography
  if (/\b(countr|geograph|global|china|us|united states|europe|region|site)\b/i.test(ql)) {
    const scopeId = areas.length === 1 ? areas[0] : null;
    const map = new Map<string, number>();
    for (const c of dataset.countries) {
      if (scopeId && c.area_id !== scopeId) continue;
      map.set(c.country, (map.get(c.country) ?? 0) + c.trials);
    }
    const topC = Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    const lines = topC.map(([country, trials], idx) => `${idx + 1}. **${country}** — ${trials.toLocaleString()} trial sites`);
    return {
      text: `**Global Clinical Trial Activity (${scopeId ? AREAS[scopeId]?.name : "All tracked areas"}, 2021–2025)**\n\n${lines.join("\n")}`,
      detectedArea: scopeId ?? undefined,
      followups: [
        "Which areas are emerging?",
        "Where are the biggest research gaps?",
        "Compare ctDNA and liquid biopsy",
      ],
    };
  }

  // 6. Compare two or more areas
  if (/\b(compare|versus|vs\.?|difference)\b/i.test(ql) && areas.length >= 2) {
    const picked = areas.slice(0, 3).map((id) => scMap.get(id)).filter((x): x is AreaScoreRow => Boolean(x));
    const lines = picked.map(
      (r) =>
        `- **${r.name}** (${r.label}, #${r.rank}): Momentum **${Math.round(r.momentum)}**, Maturity **${Math.round(r.maturity)}**, Potential **${Math.round(r.potential)}**, Trials (5y) **${r.trials_last5.toLocaleString()}**, Strong-design **${(r.evidence_signal * 100).toFixed(0)}%**, 2030 fc **~${Math.round(r.forecast_2030)}/yr**`,
    );
    return {
      text: `**Side-by-side Comparison**\n\n${lines.join("\n")}\n\n**Key evidence**\n${extractiveLines(question, hits).slice(0, 3).join("\n")}`,
      detectedArea: picked[0]?.area_id,
      followups: [
        `Show CDx & Open Targets genes for ${SHORT[picked[0]?.area_id] ?? "this area"}`,
        `What is the white space for ${SHORT[picked[1]?.area_id] ?? "the second area"}?`,
      ],
    };
  }

  // 7. Default grounded synthesis (Emerging / Specific area / Evidence query)
  const struct = structuredContext(areas, dataset);
  const ev = extractiveLines(question, hits);
  const intro = primaryShort
    ? `Here is what the Biomarker Radar model and indexed corpus show for **${primaryShort}**:`
    : `Here is what the Biomarker Radar model and indexed evidence show:`;

  const text = `${intro}\n\n**Model numbers**\n${struct || "- Across all 17 tracked biomarker areas"}\n\n**Most relevant evidence**\n${
    ev.length ? ev.join("\n") : "No matching abstract excerpts found."
  }`;

  const followups = primaryArea
    ? [
        `What is the 2030 forecast for ${primaryShort}?`,
        `Show target genes & FDA CDx readiness for ${primaryShort}`,
        `Where is the disease white space for ${primaryShort}?`,
      ]
    : [
        "Which area is closest to the clinic?",
        "Where are the biggest research gaps?",
        "Which countries lead clinical trials?",
      ];

  return { text, followups, detectedArea: primaryArea };
}

const SYSTEM =
  "You are the interactive analyst behind Biomarker Radar. Answer ONLY from the numbered SOURCES and the MODEL NUMBERS provided. Cite sources as [n]. If the context does not contain the answer, say so. Be concise (under 180 words), conversational, mention uncertainty, and never give clinical advice.";

const GROK_BASE = process.env.RADAR_GROK_BASE || "https://api.x.ai/v1";
const GROK_MODEL_CACHE = new Map<string, string>();

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return geminiClient;
}

function pickKey(passed?: string | null): { key: string | null; provider: "gemini" | "grok" | "claude" | null } {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const envProv = process.env.RADAR_PROVIDER?.toLowerCase();
  if (geminiKey && (!envProv || envProv === "gemini") && !passed) {
    return { key: geminiKey, provider: "gemini" };
  }
  const xaiKey = (passed?.startsWith("xai-") ? passed : process.env.XAI_API_KEY || process.env.GROK_API_KEY)?.trim();
  if (xaiKey && xaiKey.startsWith("xai-") && (!envProv || envProv === "grok")) {
    return { key: xaiKey, provider: "grok" };
  }
  const claudeKey = (passed?.startsWith("sk-ant-") ? passed : process.env.ANTHROPIC_API_KEY)?.trim();
  if (claudeKey && claudeKey.startsWith("sk-ant-") && (!envProv || envProv === "claude")) {
    return { key: claudeKey, provider: "claude" };
  }
  if (geminiKey) return { key: geminiKey, provider: "gemini" };
  return { key: null, provider: null };
}

async function getGrokModel(key: string): Promise<string> {
  if (process.env.RADAR_GROK_MODEL) return process.env.RADAR_GROK_MODEL;
  if (!GROK_MODEL_CACHE.has(key)) {
    let chosen = "grok-4";
    try {
      const r = await fetch(`${GROK_BASE}/models`, {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (r.ok) {
        const j: any = await r.json();
        const ids: string[] = (j.data ?? []).map((m: any) => m.id).filter(Boolean);
        const ok = ids
          .filter((i) => i.includes("grok") && !["image", "imagine", "video", "embed", "vision"].some((x) => i.includes(x)))
          .sort();
        if (ok.length) chosen = ok[ok.length - 1];
      }
    } catch {
      // fallback to grok-4
    }
    GROK_MODEL_CACHE.set(key, chosen);
  }
  return GROK_MODEL_CACHE.get(key)!;
}

async function generateLlm(
  provider: "gemini" | "grok" | "claude",
  key: string,
  turns: Array<{ role: string; content: string }>,
  userMsg: string,
): Promise<{ text: string; mode: string }> {
  if (provider === "gemini") {
    const ai = getGeminiClient();
    if (!ai) throw new Error("GEMINI_API_KEY is not configured");
    const contents = [
      ...turns.map((t) => ({
        role: t.role === "assistant" ? "model" : "user",
        parts: [{ text: t.content }],
      })),
      { role: "user", parts: [{ text: userMsg }] },
    ];
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents,
      config: {
        systemInstruction: SYSTEM,
      },
    });
    return { text: response.text ?? "", mode: "gemini-4-hydrogen" };
  }

  if (provider === "grok") {
    const model = await getGrokModel(key);
    const r = await fetch(`${GROK_BASE}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 600,
        messages: [{ role: "system", content: SYSTEM }, ...turns, { role: "user", content: userMsg }],
      }),
    });
    if (!r.ok) {
      const txt = await r.text();
      throw new Error(`HTTP ${r.status} ${txt.slice(0, 120)}`);
    }
    const j: any = await r.json();
    return { text: j.choices[0].message.content, mode: `grok (${model})` };
  }

  const model = process.env.RADAR_MODEL || "claude-sonnet-4-20250514";
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 600,
      system: SYSTEM,
      messages: [...turns, { role: "user", content: userMsg }],
    }),
  });
  if (!r.ok) {
    const txt = await r.text();
    throw new Error(`HTTP ${r.status} ${txt.slice(0, 120)}`);
  }
  const j: any = await r.json();
  return { text: j.content?.[0]?.text ?? "", mode: "claude" };
}

const AGGREGATE_RE = /\b(which|top|rank\w*|fastest|leading|lead|best|most|emerging|growing|established|niche|momentum|overall|compare|biggest|next|closest|mature|gap|gaps|white space|forecast|countr)\b/i;

function aggregateAreas(question: string, scores: AreaScoreRow[], n = 5): string[] {
  let sc = [...scores].sort((a, b) => a.rank - b.rank);
  const ql = question.toLowerCase();
  for (const lbl of ["emerging", "growing", "established", "niche"]) {
    if (ql.includes(lbl)) {
      sc = sc.filter((r) => r.label.toLowerCase().startsWith(lbl));
      break;
    }
  }
  if (/\b(closest|clinic|mature|maturity)\b/i.test(ql)) {
    sc = [...scores].sort((a, b) => b.maturity - a.maturity);
  } else if (/\b(potential|innovation)\b/i.test(ql)) {
    sc = [...scores].sort((a, b) => b.potential - a.potential);
  }
  return sc.slice(0, n).map((r) => r.area_id);
}

export async function answerQuestion(
  bm25: BM25,
  dataset: RadarDataset,
  question: string,
  opts: {
    areaId?: string | null;
    k?: number;
    apiKey?: string | null;
    history?: Array<{ role: string; content: string }>;
  } = {},
) {
  const trimmed = question.trim();
  const history = opts.history ?? [];

  // Greeting / help intent
  if (/^(hi|hello|hey|hii+|greetings|help|what can you do\??|how does this work\??)[!.?\s]*$/i.test(trimmed)) {
    const topEm = [...dataset.scores].filter((s) => s.label === "Emerging").sort((a, b) => a.rank - b.rank)[0];
    return {
      answer:
        `Hi! I'm the **Biomarker Radar** analyst. I can query live momentum/maturity scores across 17 biomarker areas, 2030 trial forecasts, Open Targets genes & drugs, FDA CDx readiness, white-space gaps, and indexed PubMed/ClinicalTrials.gov records.\n\n` +
        `Right now **${topEm?.name ?? "Polygenic risk scores"}** leads emerging momentum (${Math.round(topEm?.momentum ?? 87)}/100). Pick a question below or ask anything!`,
      mode: "interactive analyst",
      sources: [],
      followups: [
        "Which areas are emerging?",
        "Which area is closest to the clinic?",
        "Where are the biggest research gaps?",
        "Compare ctDNA and liquid biopsy",
      ],
    };
  }

  const k = opts.k ?? 6;
  const ontExp = expandOntologyQuery(trimmed);
  let searchQ = ontExp.expandedQuery || trimmed;
  const prevUser = history.filter((m) => m.role === "user").map((m) => m.content);
  const prevAssistant = history.filter((m) => m.role === "assistant").map((m) => m.content);
  const mentionedNow = detectMentionedAreas(trimmed);
  const mentionedPrev = prevUser.length ? detectMentionedAreas(`${prevUser[prevUser.length - 1]} ${prevAssistant[prevAssistant.length - 1] ?? ""}`) : [];

  if (prevUser.length && tokenize(trimmed).length < 6) {
    searchQ = `${prevUser[prevUser.length - 1]} ${searchQ}`;
  }

  let hits: SearchHit[];
  let areas: string[];

  if (opts.areaId) {
    areas = [opts.areaId];
    hits = bm25.search(searchQ, k, opts.areaId);
    if (!hits.length) {
      hits = bm25.docs
        .filter((d) => d.area_id === opts.areaId)
        .sort((x, y) => y.year - x.year)
        .slice(0, Math.min(k, 4))
        .map((d) => ({ ...d, score: 1 }));
    }
  } else if (mentionedNow.length > 0) {
    areas = mentionedNow;
    const per = Math.max(2, Math.floor(k / areas.length));
    hits = areas
      .flatMap((a) => {
        const found = bm25.search(searchQ, per, a);
        if (found.length) return found;
        return bm25.docs
          .filter((d) => d.area_id === a)
          .sort((x, y) => y.year - x.year)
          .slice(0, per)
          .map((d) => ({ ...d, score: 1 }));
      })
      .slice(0, k);
  } else if (mentionedPrev.length > 0 && tokenize(trimmed).length < 6) {
    areas = [mentionedPrev[0]];
    hits = bm25.search(searchQ, k, areas[0]);
    if (!hits.length) {
      hits = bm25.docs
        .filter((d) => d.area_id === areas[0])
        .sort((x, y) => y.year - x.year)
        .slice(0, Math.min(k, 4))
        .map((d) => ({ ...d, score: 1 }));
    }
  } else if (AGGREGATE_RE.test(searchQ)) {
    areas = aggregateAreas(searchQ, dataset.scores);
    const per = Math.max(1, Math.floor(k / Math.max(areas.length, 1)));
    hits = areas
      .flatMap((a) => {
        const found = bm25.search(searchQ, per, a);
        if (found.length) return found;
        return bm25.docs
          .filter((d) => d.area_id === a)
          .sort((x, y) => y.year - x.year)
          .slice(0, per)
          .map((d) => ({ ...d, score: 1 }));
      })
      .slice(0, k);
    if (!hits.length) hits = bm25.search(searchQ, k);
  } else {
    hits = bm25.search(searchQ, k);
    areas = Array.from(new Set(hits.map((h) => h.area_id))).slice(0, 3);
  }

  const localResult = composeInteractiveLocalAnswer(trimmed, areas, hits, dataset);
  const struct = structuredContext(areas, dataset);
  let mode = "grounded analyst";
  let text: string | null = null;

  const { key, provider } = pickKey(opts.apiKey);
  if (key && provider && (hits.length || struct)) {
    const ctx = hits.map((h, i) => `[${i + 1}] (${h.ref}, ${h.year}) ${h.text.slice(0, 900)}`).join("\n\n");
    const turns = history.slice(-4).map((m) => ({ role: m.role, content: m.content.slice(0, 700) }));
    while (turns.length && turns[0].role !== "user") turns.shift();
    const userMsg = `MODEL NUMBERS:\n${struct}\n\nSOURCES:\n${ctx || "No text abstracts matched."}\n\nQUESTION: ${trimmed}`;
    try {
      const gen = await generateLlm(provider, key, turns, userMsg);
      text = gen.text;
      mode = gen.mode;
    } catch (e: any) {
      text = null;
      mode = `grounded analyst (LLM unavailable: ${e?.message || "request failed"})`;
    }
  }

  return {
    answer: text ?? localResult.text,
    mode,
    detectedArea: localResult.detectedArea,
    ontologyTerms: ontExp.resolvedLabels,
    followups: localResult.followups,
    sources: hits.map((h, i) => ({
      n: i + 1,
      ref: h.ref,
      year: h.year,
      title: h.title,
    })),
  };
}
