import { GoogleGenAI } from "@google/genai";
import { AREA_BIO, AREAS } from "./config.ts";
import type { RadarDataset } from "./dataSeed.ts";
import type { BM25 } from "./rag.ts";

export interface CellGemmaRequest {
  areaId: string;
  disease: string;
  perturbationType:
    | "Small-Molecule Sensitizer"
    | "CRISPR Knockout / Activation"
    | "Cytokine / Immune Modulation"
    | "CAR-T / ADC Combination";
  candidateCompound?: string;
  cellSentence?: string[];
}

export interface CellGemmaResult {
  area_id: string;
  area_name: string;
  disease: string;
  perturbation_type: string;
  candidate_compound: string;
  model_id: string;
  execution_mode: "cellgemma-endpoint" | "gemini-grounded-prototype" | "opentargets-mechanistic-map";
  cell_sentence: string[];
  cellgemma_prompt: string;
  python_snippet: string;
  analysis: string;
  anchor_targets: Array<{
    gene_symbol: string;
    ensembl_id: string;
    ot_score: number;
    top_pathway: string;
    max_drug_stage: string;
    approved_drugs: string;
    clinical_drugs: string;
  }>;
  cdx_tier: string;
  derisk_lift_pp: number | null;
  sources: Array<{ n: number; ref: string; year: number; title: string }>;
}

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: { "User-Agent": "aistudio-build" },
      },
    });
  }
  return geminiClient;
}

function buildPythonSnippet(cellSentence: string[], compound: string, disease: string, perturbationType: string): string {
  const sentenceStr = cellSentence.join(" ");
  return `import torch
from transformers import AutoTokenizer, AutoModelForCausalLM

# Google DeepMind CellGemma (built on Gemma 4 E4B, Apache 2.0)
model_id = "google/cellgemma-e4b"
tokenizer = AutoTokenizer.from_pretrained(model_id)
model = AutoModelForCausalLM.from_pretrained(
    model_id, torch_dtype=torch.bfloat16, device_map="auto"
)

prompt = (
    "<cell_sentence>${sentenceStr}</cell_sentence>\\n"
    "Disease context: ${disease}\\n"
    "Perturbation (${perturbationType}): ${compound}\\n"
    "Predict ranked residual gene shifts (+upregulated / -downregulated):"
)
inputs = tokenizer(prompt, return_tensors="pt").to(model.device)
out = model.generate(**inputs, max_new_tokens=256)
print(tokenizer.decode(out[0], skip_special_tokens=True))`;
}

function deterministicMechanisticFallback(
  req: CellGemmaRequest,
  areaName: string,
  targets: CellGemmaResult["anchor_targets"],
  cdxTier: string,
  deriskLift: number | null,
  cellSentence: string[],
  sources: CellGemmaResult["sources"],
): string {
  const topT = targets[0];
  const drugs = Array.from(
    new Set(
      targets
        .flatMap((t) => [t.approved_drugs, t.clinical_drugs])
        .join(", ")
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s && s !== "None" && s !== "—"),
    ),
  ).slice(0, 6);

  const lines: string[] = [
    `**CellGemma (Gemma 4 E4B) Perturbation Design — ${areaName} in ${req.disease}**`,
    `- **Cell Sentence (${cellSentence.length} whole-gene tokens):** \`${cellSentence.join(" → ")}\``,
    `- **Perturbation Mode:** ${req.perturbationType} (${req.candidateCompound || "anchor target modulation"})`,
  ];

  if (topT) {
    lines.push(
      `- **Primary Open Targets Anchor:** **${topT.gene_symbol}** (${topT.ensembl_id}, OT score **${topT.ot_score.toFixed(2)}**, Reactome pathway: *${topT.top_pathway}*, max stage: ${topT.max_drug_stage}).`,
    );
  }
  if (drugs.length) {
    lines.push(`- **Linked Approved / Pipeline Agents (Open Targets):** ${drugs.join(", ")}.`);
  }
  lines.push(
    `- **Translational & CDx Context:** FDA CDx status is **${cdxTier}**${
      deriskLift !== null ? `; biomarker-mentioned Phase 2/3 trials show **${deriskLift >= 0 ? "+" : ""}${deriskLift.toFixed(1)} pp** attrition diff in ${req.disease}` : ""
    }.`,
  );
  if (sources.length) {
    lines.push(
      `- **Grounded Evidence:** ${sources.map((s) => `${s.ref} (${s.year}) [${s.n}]`).join(", ")}.`,
    );
  }
  lines.push(
    `\n**Note:** No live single-GPU \`CELLGEMMA_ENDPOINT_URL\` is attached in this web sandbox, so numeric residual log-fold changes are not fabricated. Use the generated Cell Sentence payload or Python script to execute \`google/cellgemma-e4b\` on a single workstation GPU.`,
  );
  return lines.join("\n");
}

export async function runCellGemmaPrototype(
  bm25: BM25,
  dataset: RadarDataset,
  req: CellGemmaRequest,
): Promise<CellGemmaResult> {
  const area = AREAS[req.areaId];
  const areaName = area?.name ?? req.areaId;
  const meta = AREA_BIO[req.areaId];
  const targets = dataset.bio_targets
    .filter((b) => b.area_id === req.areaId)
    .sort((a, b) => b.ot_score - a.ot_score)
    .map((b) => ({
      gene_symbol: b.gene_symbol,
      ensembl_id: b.ensembl_id,
      ot_score: b.ot_score,
      top_pathway: b.top_pathway,
      max_drug_stage: b.max_drug_stage,
      approved_drugs: b.approved_drugs,
      clinical_drugs: b.clinical_drugs,
    }));

  const defaultGenes = Array.from(
    new Set([
      ...(meta?.genes ?? []),
      ...targets.map((t) => t.gene_symbol),
      ...(meta?.entities ?? []).filter((e) => /^[A-Z0-9-]{2,10}$/.test(e)),
    ]),
  ).slice(0, 8);

  const cellSentence =
    req.cellSentence && req.cellSentence.length
      ? req.cellSentence.map((g) => g.trim()).filter(Boolean)
      : defaultGenes.length
        ? defaultGenes
        : ["TP53", "EGFR", "KRAS"];

  const defaultCompound =
    req.candidateCompound?.trim() ||
    targets.find((t) => t.approved_drugs && t.approved_drugs !== "None")?.approved_drugs.split(",")[0]?.trim() ||
    targets.find((t) => t.clinical_drugs && t.clinical_drugs !== "None")?.clinical_drugs.split(",")[0]?.trim() ||
    "Targeted small-molecule sensitizer";

  const cdxRow = dataset.cdx_readiness.find((c) => c.area_id === req.areaId);
  const cdxTier = cdxRow?.cdx_tier ?? meta?.cdx_tier ?? "Exploratory";
  const deriskRow = dataset.derisk_disease.find((d) =>
    d.disease.toLowerCase().includes(req.disease.toLowerCase()),
  );
  const deriskLift = deriskRow ? deriskRow.derisk_lift_pp : null;

  const hits = bm25.search(`${areaName} ${req.disease} ${cellSentence.join(" ")} ${defaultCompound}`, 4, req.areaId);
  const finalHits = hits.length
    ? hits
    : bm25.docs
        .filter((d) => d.area_id === req.areaId)
        .sort((a, b) => b.year - a.year)
        .slice(0, 3)
        .map((d) => ({ ...d, score: 1 }));

  const sources = finalHits.map((h, idx) => ({
    n: idx + 1,
    ref: h.ref,
    year: h.year,
    title: h.title,
  }));

  const cellgemmaPrompt = [
    `<cell_sentence>${cellSentence.join(" ")}</cell_sentence>`,
    `Disease: ${req.disease}`,
    `Biomarker area: ${areaName}`,
    `Perturbation (${req.perturbationType}): ${defaultCompound}`,
    `Task: Predict residual post-perturbation gene shifts (+up / -down) and antigen-sensitization relevance.`,
  ].join("\n");

  const pythonSnippet = buildPythonSnippet(cellSentence, defaultCompound, req.disease, req.perturbationType);

  // 1. Optional live CellGemma (Gemma 4 E4B) single-GPU inference endpoint
  const endpointUrl = process.env.CELLGEMMA_ENDPOINT_URL?.trim();
  if (endpointUrl) {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (process.env.CELLGEMMA_API_KEY?.trim()) {
        headers.Authorization = `Bearer ${process.env.CELLGEMMA_API_KEY.trim()}`;
      }
      const r = await fetch(endpointUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: "google/cellgemma-e4b",
          prompt: cellgemmaPrompt,
          cell_sentence: cellSentence,
          disease: req.disease,
          perturbation_type: req.perturbationType,
          compound: defaultCompound,
        }),
      });
      if (r.ok) {
        const payload: any = await r.json();
        const text = payload.output || payload.generated_text || payload.prediction || JSON.stringify(payload);
        return {
          area_id: req.areaId,
          area_name: areaName,
          disease: req.disease,
          perturbation_type: req.perturbationType,
          candidate_compound: defaultCompound,
          model_id: "google/cellgemma-e4b",
          execution_mode: "cellgemma-endpoint",
          cell_sentence: cellSentence,
          cellgemma_prompt: cellgemmaPrompt,
          python_snippet: pythonSnippet,
          analysis: text,
          anchor_targets: targets,
          cdx_tier: cdxTier,
          derisk_lift_pp: deriskLift,
          sources,
        };
      }
    } catch {
      // Fall through cleanly to grounded synthesis
    }
  }

  // 2. Grounded hypothesis synthesis via server-side Gemini 4 Hydrogen (no fabricated LFC numbers)
  const ai = getGeminiClient();
  if (ai) {
    try {
      const targetCtx = targets
        .map(
          (t) =>
            `- ${t.gene_symbol} (${t.ensembl_id}): OT=${t.ot_score.toFixed(2)}, pathway=${t.top_pathway}, stage=${t.max_drug_stage}, approved=${t.approved_drugs}, clinical=${t.clinical_drugs}`,
        )
        .join("\n");
      const srcCtx = finalHits.map((h, i) => `[${i + 1}] (${h.ref}, ${h.year}) ${h.text.slice(0, 700)}`).join("\n");
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Design a CellGemma (google/cellgemma-e4b) virtual perturbation hypothesis strictly from these real Open Targets records and cited abstracts.
CELL SENTENCE: ${cellSentence.join(" ")}
DISEASE: ${req.disease}
PERTURBATION: ${req.perturbationType} using ${defaultCompound}
CDX TIER: ${cdxTier}
OPEN TARGETS ANCHORS:\n${targetCtx || "None"}
SOURCES:\n${srcCtx || "None"}

Rules:
- Explain how a single-GPU CellGemma (Gemma 4 E4B) residual perturbation run would test ${defaultCompound} / ${req.perturbationType} across these whole-gene tokens in ${req.disease}.
- Highlight target pathways, biomarker stratification value, or antigen-sensitization logic grounded in Open Targets and cite sources as [n].
- NEVER invent fake log-fold-change (LFC) numbers or fake wet-lab results; state clearly what requires live GPU inference via google/cellgemma-e4b.
- Keep under 200 words with crisp bullet points.`,
              },
            ],
          },
        ],
      });
      if (response.text) {
        return {
          area_id: req.areaId,
          area_name: areaName,
          disease: req.disease,
          perturbation_type: req.perturbationType,
          candidate_compound: defaultCompound,
          model_id: "google/cellgemma-e4b (grounded prototype)",
          execution_mode: "gemini-grounded-prototype",
          cell_sentence: cellSentence,
          cellgemma_prompt: cellgemmaPrompt,
          python_snippet: pythonSnippet,
          analysis: response.text,
          anchor_targets: targets,
          cdx_tier: cdxTier,
          derisk_lift_pp: deriskLift,
          sources,
        };
      }
    } catch {
      // Fall through to deterministic mechanistic map
    }
  }

  return {
    area_id: req.areaId,
    area_name: areaName,
    disease: req.disease,
    perturbation_type: req.perturbationType,
    candidate_compound: defaultCompound,
    model_id: "google/cellgemma-e4b (Open Targets mechanistic prototype)",
    execution_mode: "opentargets-mechanistic-map",
    cell_sentence: cellSentence,
    cellgemma_prompt: cellgemmaPrompt,
    python_snippet: pythonSnippet,
    analysis: deterministicMechanisticFallback(
      req,
      areaName,
      targets,
      cdxTier,
      deriskLift,
      cellSentence,
      sources,
    ),
    anchor_targets: targets,
    cdx_tier: cdxTier,
    derisk_lift_pp: deriskLift,
    sources,
  };
}
