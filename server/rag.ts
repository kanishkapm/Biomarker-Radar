import { AREA_BIO } from "./config.ts";
import type { DocRecord } from "./bioinformatics.ts";
import type { AreaScoreRow } from "./model.ts";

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

function structuredContext(areaIds: string[], scores: AreaScoreRow[]): string {
  const scMap = new Map(scores.map((s) => [s.area_id, s]));
  const lines: string[] = [];
  for (const a of areaIds) {
    const r = scMap.get(a);
    if (!r) continue;
    const meta = AREA_BIO[a];
    const genes = (meta?.genes ?? []).slice(0, 4).join(", ");
    const cdx = meta?.cdx_tier ?? "n/a";
    lines.push(
      `- ${r.name}: label=${r.label}, momentum=${Math.round(r.momentum)}/100, maturity=${Math.round(r.maturity)}/100, rank ${r.rank} of ${scores.length}, trials ${r.trials_last5} (last 5y), forecast ~${Math.round(r.forecast_2030)} trials/yr by 2030, CDx=${cdx}, anchor_genes=[${genes}]`,
    );
  }
  return lines.join("\n");
}

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 40);
}

function extractive(question: string, hits: SearchHit[]): string {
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
  return out.length ? out.join("\n") : "No relevant records found in the corpus.";
}

const SYSTEM =
  "You are the analyst behind Biomarker Radar. Answer ONLY from the numbered SOURCES and the MODEL NUMBERS provided. Cite sources as [n]. If the context does not contain the answer, say so. Be concise (under 180 words), mention uncertainty, and never give clinical advice.";

const GROK_BASE = process.env.RADAR_GROK_BASE || "https://api.x.ai/v1";
const GROK_MODEL_CACHE = new Map<string, string>();

function pickKey(passed?: string | null): { key: string | null; provider: "grok" | "claude" | null } {
  const raw = passed || process.env.XAI_API_KEY || process.env.GROK_API_KEY || process.env.ANTHROPIC_API_KEY;
  if (!raw || !raw.trim()) return { key: null, provider: null };
  const key = raw.trim();
  const envProv = process.env.RADAR_PROVIDER?.toLowerCase();
  const provider: "grok" | "claude" =
    envProv === "grok" || envProv === "claude" ? envProv : key.startsWith("xai-") ? "grok" : "claude";
  return { key, provider };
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
  provider: "grok" | "claude",
  key: string,
  turns: Array<{ role: string; content: string }>,
  userMsg: string,
): Promise<{ text: string; mode: string }> {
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

const AGGREGATE_RE = /\b(which|top|rank\w*|fastest|leading|lead|best|most|emerging|growing|established|niche|momentum|overall|compare|biggest|next)\b/i;

function aggregateAreas(question: string, scores: AreaScoreRow[], n = 5): string[] {
  let sc = [...scores].sort((a, b) => a.rank - b.rank);
  const ql = question.toLowerCase();
  for (const lbl of ["emerging", "growing", "established", "niche"]) {
    if (ql.includes(lbl)) {
      sc = sc.filter((r) => r.label.toLowerCase().startsWith(lbl));
      break;
    }
  }
  return sc.slice(0, n).map((r) => r.area_id);
}

export async function answerQuestion(
  bm25: BM25,
  scores: AreaScoreRow[],
  question: string,
  opts: {
    areaId?: string | null;
    k?: number;
    apiKey?: string | null;
    history?: Array<{ role: string; content: string }>;
  } = {},
) {
  const k = opts.k ?? 6;
  const history = opts.history ?? [];
  let searchQ = question;
  const prevUser = history.filter((m) => m.role === "user").map((m) => m.content);
  if (prevUser.length && tokenize(question).length < 5) {
    searchQ = `${prevUser[prevUser.length - 1]} ${question}`;
  }

  let hits: SearchHit[];
  let areas: string[];
  if (!opts.areaId && AGGREGATE_RE.test(searchQ)) {
    areas = aggregateAreas(searchQ, scores);
    const per = Math.max(1, Math.floor(k / Math.max(areas.length, 1)));
    hits = areas.flatMap((a) => bm25.search(searchQ, per, a)).slice(0, k);
    if (!hits.length) hits = bm25.search(searchQ, k);
  } else {
    hits = bm25.search(searchQ, k, opts.areaId);
    areas = opts.areaId ? [opts.areaId] : Array.from(new Set(hits.map((h) => h.area_id))).slice(0, 3);
  }

  const struct = structuredContext(areas, scores);
  let mode = "extractive";
  let text: string | null = null;

  const { key, provider } = pickKey(opts.apiKey);
  if (key && provider && hits.length) {
    const ctx = hits.map((h, i) => `[${i + 1}] (${h.ref}, ${h.year}) ${h.text.slice(0, 900)}`).join("\n\n");
    const turns = history.slice(-4).map((m) => ({ role: m.role, content: m.content.slice(0, 700) }));
    while (turns.length && turns[0].role !== "user") turns.shift();
    const userMsg = `MODEL NUMBERS:\n${struct}\n\nSOURCES:\n${ctx}\n\nQUESTION: ${question}`;
    try {
      const gen = await generateLlm(provider, key, turns, userMsg);
      text = gen.text;
      mode = gen.mode;
    } catch (e: any) {
      text = null;
      mode = `extractive (LLM unavailable: ${e?.message || "request failed"})`;
    }
  }

  if (text === null) {
    const ext = extractive(question, hits);
    text = struct ? `**Model numbers**\n${struct}\n\n**Most relevant evidence**\n${ext}` : ext;
  }

  return {
    answer: text,
    mode,
    sources: hits.map((h, i) => ({
      n: i + 1,
      ref: h.ref,
      year: h.year,
      title: h.title,
    })),
  };
}
