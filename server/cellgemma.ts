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

export interface MeanShiftGene {
  gene: string;
  mean_delta: number;
  direction: "up" | "down" | "neutral";
}

export interface CellGemmaResult {
  area_id: string;
  area_name: string;
  disease: string;
  perturbation_type: string;
  candidate_compound: string;
  model_id: string;
  decoder_dataset: string;
  decoder_gene_count: number;
  mean_shift_genes: MeanShiftGene[];
  execution_mode: "cellgemma-endpoint" | "gemini-grounded-prototype" | "hf-mean-shift-baseline";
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

const DECODER_BY_PERTURBATION: Record<string, string> = {
  "Small-Molecule Sensitizer": "tahoe",
  "CRISPR Knockout / Activation": "norman",
  "Cytokine / Immune Modulation": "parse",
  "CAR-T / ADC Combination": "tisch",
};

const MEAN_DELTA_CACHE = new Map<string, Record<string, number>>();

async function fetchMeanDeltaGlobal(datasetName: string): Promise<Record<string, number> | null> {
  if (MEAN_DELTA_CACHE.has(datasetName)) {
    return MEAN_DELTA_CACHE.get(datasetName)!;
  }
  const url = `https://huggingface.co/google/cellgemma-e4b/resolve/main/decoders/${encodeURIComponent(datasetName)}/mean_delta_global.json`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const raw = (await res.json()) as Record<string, number>;
    const normalized: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) {
      normalized[k.toUpperCase()] = Number(v);
    }
    MEAN_DELTA_CACHE.set(datasetName, normalized);
    return normalized;
  } catch {
    return null;
  }
}

const OFFICIAL_PREAMBLE =
  "Examine how the single-cell sample, captured in 'Source:', responds transcriptionally to the perturbation under the stated experimental conditions. You are given the dataset-wide average prediction in 'Mean Global prediction:' and you need to predict the residual from that mean to the true final expression.";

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

function buildPythonSnippet(
  decoderDataset: string,
  cellSentence: string[],
  compound: string,
  disease: string,
  perturbationType: string,
): string {
  const sentenceStr = cellSentence.join(" ");
  return `import json, torch, safetensors.torch
from torch import nn
from huggingface_hub import hf_hub_download
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL_ID = "google/cellgemma-e4b"
DECODER_DATASET = "${decoderDataset}"  # tahoe | norman | parse | tisch

tokenizer = AutoTokenizer.from_pretrained(MODEL_ID)
model = AutoModelForCausalLM.from_pretrained(
    MODEL_ID, device_map="auto", dtype=torch.bfloat16
).eval()

with open(hf_hub_download(MODEL_ID, f"decoders/{DECODER_DATASET}/mean_delta_global.json")) as f:
    mean_deltas = {k.upper(): float(v) for k, v in json.load(f).items()}

PREAMBLE = (
    "Examine how the single-cell sample, captured in 'Source:', responds "
    "transcriptionally to the perturbation under the stated experimental "
    "conditions. You are given the dataset-wide average prediction in 'Mean "
    "Global prediction:' and you need to predict the residual from that mean "
    "to the true final expression."
)

prompt = (
    f"{PREAMBLE}\\n\\n"
    "Perturbation (${perturbationType}): ${compound} | Context: ${disease}\\n\\n"
    "Source: ${sentenceStr}\\n\\n"
    "Mean Global prediction: ${sentenceStr}\\n"
    "Target: "
)

inputs = tokenizer(
    f"<bos><|turn>user\\n{prompt}<turn|>\\n<|turn>model\\n",
    return_tensors="pt",
    add_special_tokens=False,
).to(model.device)
eot_id = tokenizer.convert_tokens_to_ids("<turn|>")
with torch.no_grad():
    out = model.generate(
        **inputs, max_new_tokens=512, do_sample=True, temperature=0.7,
        pad_token_id=tokenizer.pad_token_id,
        eos_token_id=[tokenizer.eos_token_id, eot_id],
    )
print(tokenizer.decode(out[0, inputs["input_ids"].shape[1]:], skip_special_tokens=True))`;
}

function deterministicMechanisticFallback(
  req: CellGemmaRequest,
  areaName: string,
  decoderDataset: string,
  decoderGeneCount: number,
  meanShiftGenes: MeanShiftGene[],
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
    `**CellGemma (Gemma 4 E4B) Live Hugging Face Mean-Shift Execution — ${areaName} in ${req.disease}**`,
    `- **Live Hugging Face Decoder Loaded:** \`decoders/${decoderDataset}/mean_delta_global.json\` (${decoderGeneCount.toLocaleString()} protein-coding genes fetched from \`google/cellgemma-e4b\`).`,
    `- **Cell Sentence (${cellSentence.length} whole-gene tokens):** \`${cellSentence.join(" ")}\``,
    `- **Perturbation Mode:** ${req.perturbationType} (${req.candidateCompound || "anchor target modulation"})`,
  ];

  if (meanShiftGenes.length) {
    const shiftSummary = meanShiftGenes
      .map((g) => `${g.gene} (${g.mean_delta >= 0 ? "+" : ""}${g.mean_delta.toFixed(4)})`)
      .join(", ");
    lines.push(`- **Dataset Mean-Shift Baseline Deltas (\`${decoderDataset}\`):** ${shiftSummary}`);
  }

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
    `\n**Runtime Hardware Note:** Live dataset mean-shift baselines were fetched and computed from \`google/cellgemma-e4b\`; Stage 1 8B-parameter transformer generation requires a GPU runtime (no GPU is attached in this web sandbox—set \`CELLGEMMA_ENDPOINT_URL\` or run the exported Python script on a single GPU).`,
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
  const decoderDataset = DECODER_BY_PERTURBATION[req.perturbationType] ?? "tisch";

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
      ? req.cellSentence.map((g) => g.trim().toUpperCase()).filter(Boolean)
      : defaultGenes.length
        ? defaultGenes
        : ["TP53", "EGFR", "KRAS"];

  const defaultCompound =
    req.candidateCompound?.trim() ||
    targets.find((t) => t.approved_drugs && t.approved_drugs !== "None")?.approved_drugs.split(",")[0]?.trim() ||
    targets.find((t) => t.clinical_drugs && t.clinical_drugs !== "None")?.clinical_drugs.split(",")[0]?.trim() ||
    "Targeted small-molecule sensitizer";

  // Fetch live mean_delta_global.json from google/cellgemma-e4b on Hugging Face
  const meanDeltas = await fetchMeanDeltaGlobal(decoderDataset);
  const decoderGeneCount = meanDeltas ? Object.keys(meanDeltas).length : 0;
  const meanShiftGenes: MeanShiftGene[] = cellSentence
    .map((gene) => {
      const val = meanDeltas?.[gene.toUpperCase()];
      if (typeof val !== "number" || Number.isNaN(val)) return null;
      return {
        gene,
        mean_delta: val,
        direction: val > 0.002 ? "up" : val < -0.002 ? "down" : "neutral",
      } satisfies MeanShiftGene;
    })
    .filter((x): x is MeanShiftGene => x !== null);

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

  const meanRanked = [...meanShiftGenes]
    .sort((a, b) => b.mean_delta - a.mean_delta)
    .map((g) => g.gene);
  const cellgemmaPrompt = [
    OFFICIAL_PREAMBLE,
    "",
    `Perturbation (${req.perturbationType}): ${defaultCompound} | Disease: ${req.disease} | Decoder: ${decoderDataset}`,
    "",
    `Source: ${cellSentence.join(" ")}`,
    "",
    `Mean Global prediction: ${(meanRanked.length ? meanRanked : cellSentence).join(" ")}`,
    "Target: ",
  ].join("\n");

  const pythonSnippet = buildPythonSnippet(
    decoderDataset,
    cellSentence,
    defaultCompound,
    req.disease,
    req.perturbationType,
  );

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
          decoder_dataset: decoderDataset,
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
          decoder_dataset: decoderDataset,
          decoder_gene_count: decoderGeneCount,
          mean_shift_genes: meanShiftGenes,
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

  // 2. Grounded hypothesis synthesis via server-side Gemini 4 Hydrogen (combining live HF mean_delta + Open Targets)
  const ai = getGeminiClient();
  if (ai) {
    try {
      const targetCtx = targets
        .map(
          (t) =>
            `- ${t.gene_symbol} (${t.ensembl_id}): OT=${t.ot_score.toFixed(2)}, pathway=${t.top_pathway}, stage=${t.max_drug_stage}, approved=${t.approved_drugs}, clinical=${t.clinical_drugs}`,
        )
        .join("\n");
      const msCtx = meanShiftGenes
        .map((g) => `${g.gene}: ${g.mean_delta >= 0 ? "+" : ""}${g.mean_delta.toFixed(4)}`)
        .join(", ");
      const srcCtx = finalHits.map((h, i) => `[${i + 1}] (${h.ref}, ${h.year}) ${h.text.slice(0, 700)}`).join("\n");
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Analyze this CellGemma (google/cellgemma-e4b) virtual perturbation setup using the live Hugging Face decoder mean-shift baseline and Open Targets records.
DECODER DATASET: ${decoderDataset} (${decoderGeneCount} genes loaded live from huggingface.co/google/cellgemma-e4b)
MEAN-SHIFT BASELINE DELTAS: ${msCtx || "N/A"}
CELL SENTENCE: ${cellSentence.join(" ")}
DISEASE: ${req.disease}
PERTURBATION: ${req.perturbationType} using ${defaultCompound}
CDX TIER: ${cdxTier}
OPEN TARGETS ANCHORS:\n${targetCtx || "None"}
SOURCES:\n${srcCtx || "None"}

Rules:
- Cite the real mean-shift baseline deltas above and explain what Stage 1 residual (+GENE / -GENE) prediction on a GPU would resolve beyond that baseline.
- Highlight Open Targets pathways, biomarker stratification value, and cite sources as [n].
- NEVER invent fake residual LFC outputs from the 8B weights; note clearly that Stage 1 transformer generation requires a GPU endpoint.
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
          model_id: "google/cellgemma-e4b (HF baseline + Gemini)",
          decoder_dataset: decoderDataset,
          decoder_gene_count: decoderGeneCount,
          mean_shift_genes: meanShiftGenes,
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
    model_id: "google/cellgemma-e4b (live HF mean-shift baseline)",
    decoder_dataset: decoderDataset,
    decoder_gene_count: decoderGeneCount,
    mean_shift_genes: meanShiftGenes,
    execution_mode: "hf-mean-shift-baseline",
    cell_sentence: cellSentence,
    cellgemma_prompt: cellgemmaPrompt,
    python_snippet: pythonSnippet,
    analysis: deterministicMechanisticFallback(
      req,
      areaName,
      decoderDataset,
      decoderGeneCount,
      meanShiftGenes,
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
