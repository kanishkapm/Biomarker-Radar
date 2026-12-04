import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import {
  AREA_BIO,
  AREAS,
  COL,
  COUNTRIES,
  DISEASES,
  LAST_YEAR,
  PREV_FROM,
  PREV_TO,
  SECONDARY,
  SHORT,
  THEMES,
  WS_FROM,
  WS_TO,
} from "./server/config.ts";
import { MATURITY_W, MOMENTUM_W, POTENTIAL_W } from "./server/model.ts";
import { buildOntologyJsonLd, buildOntologyRegistryPayload, lookupOntologyTerm } from "./server/ontology.ts";
import { store } from "./server/tools.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      status: "healthy",
      providers: {
        gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
        xai: Boolean(process.env.XAI_API_KEY?.trim() || process.env.GROK_API_KEY?.trim()),
        anthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
        cellgemmaEndpoint: Boolean(process.env.CELLGEMMA_ENDPOINT_URL?.trim()),
      },
    });
  });

  app.get("/api/data", (_req, res) => {
    res.json({
      data: store.getData(),
      config: {
        AREAS,
        AREA_BIO,
        SECONDARY: Array.from(SECONDARY),
        THEMES,
        DISEASES: Object.keys(DISEASES),
        COUNTRIES,
        SHORT,
        COL,
        LAST_YEAR,
        WS_FROM,
        WS_TO,
        PREV_FROM,
        PREV_TO,
        MOMENTUM_W,
        MATURITY_W,
        POTENTIAL_W,
        ONTOLOGY: buildOntologyRegistryPayload(),
      },
    });
  });

  app.get("/api/ontology/lookup", async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (!q) {
      res.status(400).json({ error: "q is required" });
      return;
    }
    const result = await lookupOntologyTerm(q);
    res.json(result);
  });

  app.get("/api/ontology/jsonld", (_req, res) => {
    const names = Object.fromEntries(Object.entries(AREAS).map(([k, v]) => [k, v.name]));
    const doc = buildOntologyJsonLd(store.dataset.bio_targets, store.dataset.cdx_readiness, names);
    res.json(doc);
  });

  app.get("/api/tools/areas", (_req, res) => {
    res.json(store.dataset.scores.map((s) => ({
      area_id: s.area_id,
      name: s.name,
      label: s.label,
      momentum: Math.round(s.momentum * 10) / 10,
      maturity: Math.round(s.maturity * 10) / 10,
      rank: s.rank,
    })));
  });

  app.post("/api/ask", async (req, res) => {
    try {
      const { question, areaId, apiKey, history } = req.body ?? {};
      if (!question || typeof question !== "string") {
        res.status(400).json({ error: "question is required" });
        return;
      }
      const result = await store.ask(question, { areaId: areaId || null, apiKey: apiKey || null, history: history || [] });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Failed to answer question" });
    }
  });

  app.get("/api/strategy-brief", (req, res) => {
    const areaId = String(req.query.areaId || "ctdna_mrd");
    const disease = String(req.query.disease || "Colorectal cancer");
    const phase = String(req.query.phase || "PHASE2");
    const modality = String(req.query.modality || "Targeted / Small Molecule");
    const brief = store.strategyBrief(areaId, disease, phase, modality);
    if ("error" in brief) {
      res.status(404).json(brief);
      return;
    }
    res.json(brief);
  });

  app.post("/api/sync-bio", async (_req, res) => {
    const result = await store.syncBioAndCdx();
    res.json({ ...result, data: store.getData() });
  });

  app.post("/api/refresh", async (_req, res) => {
    const result = await store.refreshData();
    res.json({ ...result, data: store.getData() });
  });

  app.post("/api/cellgemma-simulate", async (req, res) => {
    try {
      const { areaId, disease, perturbationType, candidateCompound, cellSentence } = req.body ?? {};
      const result = await store.simulateCellGemma({
        areaId: String(areaId || "cgt_markers"),
        disease: String(disease || "Colorectal cancer"),
        perturbationType: perturbationType || "Small-Molecule Sensitizer",
        candidateCompound: typeof candidateCompound === "string" ? candidateCompound : undefined,
        cellSentence: Array.isArray(cellSentence) ? cellSentence.map(String) : undefined,
      });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "CellGemma prototype run failed" });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api")) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Biomarker Radar listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
