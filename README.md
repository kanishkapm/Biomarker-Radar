# Biomarker Radar

[![TypeScript](https://img.shields.io/badge/TypeScript-Full--Stack-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![Express 5](https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![Open Targets v4](https://img.shields.io/badge/Open_Targets-v4_GraphQL-0B6EFD?style=flat-square)](https://platform.opentargets.org/)
[![CellGemma E4B](https://img.shields.io/badge/Hugging_Face-cellgemma--e4b-FFD21E?style=flat-square&logo=huggingface&logoColor=black)](https://huggingface.co/google/cellgemma-e4b)
[![Streamlit App](https://img.shields.io/badge/Streamlit-Live_App-FF4B4B?style=flat-square&logo=streamlit&logoColor=white)](https://biomarker-radar-ayfzdb4qq8jm5u89jfxoo8.streamlit.app/)
[![AI Studio App](https://img.shields.io/badge/AI_Studio-App_Link-1FB5C9?style=flat-square)](https://ais-pre-7qvvfpercssloxp3p4jkmv-958369721779.asia-northeast1.run.app)

**Biomarker Radar** is an open-data translational biomarker intelligence platform available in **both Python (Streamlit) and TypeScript (`Express` + `React 19` + `Vite` + `Plotly.js`)**. It tracks **17 clinical biomarker areas** across **8 major diseases** and **16 countries**, combining percentile-ranked momentum/maturity scoring, out-of-sample 2030 clinical trial forecasts, a **5-layer biomedical Knowledge Graph**, live **Open Targets / ClinicalTrials.gov / Europe PMC / openFDA PMA** enrichment, **CellGemma (`google/cellgemma-e4b`)** perturbation baselines, and citation-grounded **Ask the Radar** Q&A.

## Live Apps

| Edition | Link | Stack |
|---|---|---|
| **Streamlit Cloud (Python — Live & Free)** | [biomarker-radar-ayfzdb4qq8jm5u89jfxoo8.streamlit.app](https://biomarker-radar-ayfzdb4qq8jm5u89jfxoo8.streamlit.app/) | `streamlit_app.py`, `streamlit_theme.py`, `radar_engine.py` |
| **Google AI Studio (TypeScript)** | [ais-pre-7qvvfpercssloxp3p4jkmv-958369721779.asia-northeast1.run.app](https://ais-pre-7qvvfpercssloxp3p4jkmv-958369721779.asia-northeast1.run.app) | React 19, Express 5, Vite, Plotly.js |

> **Tip:** To run the **Python / Streamlit** edition locally:
> ```bash
> pip install -r requirements.txt
> streamlit run streamlit_app.py
> ```
> See [`STREAMLIT_DEPLOY.md`](STREAMLIT_DEPLOY.md) for Streamlit Community Cloud setup.
>
> **Free TypeScript hosting (no AI Studio billing):** Push this repo to GitHub and connect it on [render.com](https://render.com) → **New Blueprint** (it automatically detects `render.yaml`, builds with `npm install && npm run build`, and serves the full-stack app at a free public URL).

---

## Why Biomarker Radar

- **Multi-source clinical & biological grounding.** Pairs a calibrated 2010–2025 baseline with one-click live syncing from **Open Targets v4 GraphQL**, **ClinicalTrials.gov v2**, **Europe PMC** preprints, and **openFDA PMA** filings.
- **Quantitative scoring & sensitivity.** Evaluates biomarker areas on **Momentum**, **Maturity**, and **Innovation Potential** (`0–100` percentile blends) validated with **400-draw Dirichlet Monte Carlo** rank stability (`Top-5 stability`).
- **Out-of-sample validated forecasts.** Projects 5-year clinical trial volume (`2026–2030`) with damped-trend Holt exponential smoothing ($\phi = 0.8$) and rolling-origin **SMAPE backtesting** against a naive baseline.
- **5-layer biomedical Knowledge Graph.** Links `Biomarker Area → Target Gene → Reactome Pathway → Drug / Agent → Disease` across 32 anchored genes and 278 triples with **Layered flow** and **Constellation graph** layouts, search, CSV export, and a **Node Inspector**.
- **Trial de-risking & white-space discovery.** Quantifies biomarker-stratified vs. unstratified Phase 2/3 termination lift (`pp`) and surfaces under-trialed `disease × biomarker` opportunities (`log(pubs) − log(trials)`).
- **CellGemma (`google/cellgemma-e4b`) integration.** Fetches live `decoders/<dataset>/mean_delta_global.json` baselines (`tahoe`, `norman`, `parse`, `tisch`) directly from Hugging Face, formats official Cell Sentence prompts, connects to optional single-GPU `CELLGEMMA_ENDPOINT_URL` inference, and exports runnable PyTorch scripts.
- **Zero-key resilience & instant client re-scoring.** Works out of the box with no external API keys via built-in **BM25** retrieval and deterministic analytics, while browser weight sliders recompute all area, theme, and therapeutic-area rankings instantaneously.

---

## Architecture

The server starts a single Express process (`server.ts`) on port `3000` that instantiates an in-memory `RadarStore` (`server/tools.ts`) and indexes the evidence corpus into a custom BM25 engine (`server/rag.ts`). In development, Vite runs as Express middleware; in production, Express serves the compiled `dist/` SPA alongside `/api/*` routes.

```
[Public APIs: Open Targets v4 · CT.gov v2 · Europe PMC · openFDA PMA · Hugging Face]
                                       │
                        POST /api/sync-bio | /api/refresh | /api/cellgemma-simulate
                                       ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│ Express Backend (server.ts · Port 3000)                                       │
│  ├─ RadarStore & BM25 Index (server/tools.ts, server/rag.ts)                  │
│  ├─ Quantitative Scoring, Holt Forecasts & SMAPE Backtests (server/model.ts)  │
│  └─ Optional LLM / GPU Synthesis (GEMINI_API_KEY / XAI_API_KEY / GPU Endpoint)│
└──────────────────────────────────────┬────────────────────────────────────────┘
                                       │ GET /api/data · POST /api/ask
                                       ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│ React 19 + Plotly.js Client (client/src/)                                     │
│  ├─ Instant Client Rescoring on Weight Slider Changes (scoring.ts)            │
│  ├─ Interactive 5-Layer Knowledge Graph (KnowledgeGraph.tsx)                  │
│  └─ 11 Interactive Views + Strategy Copilot + CellGemma Lab                   │
└───────────────────────────────────────────────────────────────────────────────┘
```

---

## Getting Started

### Prerequisites

- **Node.js `22+`** and `npm`
- Optional API keys (configured server-side via `.env`, never exposed to the browser):
  - `GEMINI_API_KEY` (server-side `@google/genai` synthesis using `gemini-4-hydrogen`)
  - `XAI_API_KEY` / `ANTHROPIC_API_KEY` (optional LLM overrides for **Ask the Radar**)
  - `CELLGEMMA_ENDPOINT_URL` (optional single-GPU `google/cellgemma-e4b` inference service)

### Build and verify

```bash
git clone https://github.com/kanishkapm/Biomarker-Radar.git
cd Biomarker-Radar

npm install
npm run lint    # TypeScript type-check (tsc --noEmit)
npm run build   # Compile production client bundle into dist/
```

### Run a local node

```bash
cp .env.example .env   # optional: configure server-side keys
npm run dev            # starts Express + Vite dev server on http://0.0.0.0:3000
```

Or run the compiled production build:

```bash
npm run build
NODE_ENV=production npm start
```

Verify the running server and exercise the API over HTTP:

```bash
# 1. Health & active provider check
curl -fsS http://localhost:3000/api/health

# 2. Compact biomarker area rankings
curl -fsS http://localhost:3000/api/tools/areas | head -c 400

# 3. Grounded Q&A query
curl -fsS -X POST http://localhost:3000/api/ask \
  -H 'Content-Type: application/json' \
  --data '{"question":"Which areas are emerging?"}'

# 4. CellGemma (google/cellgemma-e4b) Hugging Face baseline run
curl -fsS -X POST http://localhost:3000/api/cellgemma-simulate \
  -H 'Content-Type: application/json' \
  --data '{"areaId":"ctdna_mrd","disease":"Colorectal cancer","perturbationType":"Small-Molecule Sensitizer"}'
```

---

## Dashboard Views

| View | Purpose |
|---|---|
| **Home (`Overview`)** | 4-quadrant Momentum vs. Maturity radar, 17-area ranking snapshot, thematic scores (AI/ML, multi-omics, immunotherapy, CGT) |
| **Insights (`Key insights`)** | Narrative insights across geography, hype vs. evidence, pipeline depth, 2030 leader, and white space (Markdown export) |
| **Rankings** | Interactive rankings table with live weight sensitivity, FDA CDx tier, 2030 forecast, and 400-draw Top-5 rank stability (CSV export) |
| **Pipeline** | Phase 1→3 distribution, recruiting Phase 3 depth, early-to-late progression, terminated trials, and biomarker attrition de-risking |
| **Targets & Bio** | 5-layer interactive Knowledge Graph, Modality Tractability (`SM`/`AB`/`PROTAC`), Open Targets drugs, clinical roles, and FDA CDx readiness |
| **Therapy areas** | 10 therapeutic areas ranked by momentum-weighted trial exposure, 5-year growth, and biomarker breadth |
| **Explorer (`Area explorer`)** | Per-area deep dive: 2010–2025 history, 2026–2030 damped-trend forecast + 80% CI, SMAPE backtest, and evidence corpus |
| **Compare** | Side-by-side multi-metric radar and trajectory comparison across selected biomarker areas |
| **Global** | 16-country clinical trial footprint, `2016–2020` vs. `2021–2025` geographic shift, and US vs. China parity |
| **Gaps (`White space`)** | `Area × disease` log-ratio analysis highlighting strong publication momentum ahead of interventional trials |
| **Chat (`Ask the Radar`)** | 3-tab hub: multi-turn grounded **Q&A** with clickable `[n]` citations, **Strategy Copilot** trial brief generator, and **CellGemma Lab** |

---

## API Surface

| Endpoint | Method | Description |
|---|---|---|
| `/api/health` | `GET` | Server health status and active provider flags (`gemini`, `xai`, `anthropic`, `cellgemmaEndpoint`) |
| `/api/data` | `GET` | Full active dataset (`scores`, `counts`, `forecast`, `backtest`, `bio_targets`, `cdx_readiness`, `docs`) and `config` |
| `/api/tools/areas` | `GET` | Compact JSON array of ranked biomarker areas (`momentum`, `maturity`, `rank`) |
| `/api/ask` | `POST` | BM25 retrieval + LLM / local grounded synthesis (`{ question, areaId?, history? }`) |
| `/api/strategy-brief` | `GET` | Builds structured trial eligibility & de-risking brief (`?areaId=&disease=&phase=&modality=`) |
| `/api/sync-bio` | `POST` | Triggers live parallel sync against Open Targets v4, Europe PMC, openFDA PMA, and CT.gov v2 de-risking |
| `/api/refresh` | `POST` | Polls ClinicalTrials.gov v2 for live 2026 YTD trial counts across all 17 areas |
| `/api/cellgemma-simulate` | `POST` | Fetches live `google/cellgemma-e4b` Hugging Face baselines, builds Cell Sentence prompt + single-GPU Python script |

---

## Methodology

1. **Forecast & Backtest:** Damped-trend Holt exponential smoothing ($\phi = 0.8$) on $\log(1 + \text{trials/year})$ 5 years ahead (`2026–2030`) with 80% intervals, benchmarked by rolling-origin 3-year SMAPE backtests (`2016–2021`) against a naive baseline.
2. **Momentum (`0–100`):** Percentile-rank blend of 5-year trial growth (`30%`), forecast growth (`25%`), publication growth (`25%`), and trend persistence (`20%`).
3. **Maturity (`0–100`):** Phase 3 share (`30%`), 5-year trial volume (`30%`), industry sponsorship (`15%`), and strong-design evidence signal (`25%` — RCTs, meta-analyses, multicenter/validation studies, guidelines).
4. **Quadrant Classification:** High momentum + low maturity = *Emerging*; high + high = *Growing*; low + high = *Established*; low + low = *Niche / slow*.
5. **Innovation Potential (`0–100`):** Momentum (`30%`), live Phase 3 volume (`20%`), industry share (`20%`), geographic breadth (`15%`), and early-to-late progression ratio (`15%`).
6. **White Space:** $\log(\text{pubs} + 1) - \log(\text{trials} + 1)$ centered against the median cell with $\ge 30$ papers; top quartile flagged as candidate opportunities.

---

## Project Structure

```text
server.ts                     Express entry point, API routes, Vite dev middleware / static dist serving
server/
  config.ts                   17 biomarker areas, 8 diseases, 16 countries, 32 Ensembl genes, role regexes
  model.ts                    Holt damped forecasting, SMAPE backtest, scoring, white space, Monte Carlo stability
  dataSeed.ts                 Calibrated 2010–2025 baseline dataset & indexed PubMed/CT.gov evidence corpus
  bioinformatics.ts           Live async fetchers (Open Targets v4, CT.gov v2, Europe PMC, openFDA PMA)
  cellgemma.ts                Hugging Face google/cellgemma-e4b baseline loader, prompt builder & GPU client
  rag.ts                      BM25 index, conversational intent routing, LLM synthesis & deterministic fallback
  tools.ts                    In-memory RadarStore, live sync orchestration & Strategy Copilot brief builder
client/
  index.html                  HTML entry point
  src/
    App.tsx                   Application shell, collapsible settings sidebar, watchlist alerts, navigation
    scoring.ts                Real-time browser rescoring for weight sensitivity sliders
    types.ts                  Shared TypeScript interfaces
    theme.css                 Bioluminescent dark UI stylesheet
    components/
      KnowledgeGraph.tsx      Interactive 5-layer SVG Knowledge Graph (Layered flow + Constellation + Inspector)
      Charts.tsx              Domain Plotly chart builders (quadrant, pipeline, forecasts, maps, white space)
      PlotlyChart.tsx         React wrapper for plotly.js-dist-min
    pages/
      CorePages.tsx           Overview, Key insights, Rankings, Pipeline, Targets & Bio
      AnalyticsPages.tsx      Therapeutic areas, Area explorer, Compare areas, Global activity, White space
      ChatCopilotPage.tsx     Ask the Radar (Grounded Q&A), Strategy Copilot & CellGemma Lab
streamlit_app.py              Python / Streamlit edition dashboard (all 11 views, matching dark bioluminescent UI)
streamlit_theme.py            Streamlit CSS theme, glass tables, collision-free QuadrantChart & SVG Knowledge Graph
radar_engine.py               Pure-Python scoring, ontology expansion, OLS4 lookup, Q&A & CellGemma engine
streamlit_data.json           Pre-exported baseline dataset snapshot used by Streamlit
.streamlit/config.toml        Streamlit dark bioluminescent theme colors
requirements.txt              Python dependencies for Streamlit Community Cloud
STREAMLIT_DEPLOY.md           Step-by-step Streamlit deployment guide
```

---

## Observability & Configuration

- `GET /api/health` returns JSON service health and boolean provider availability flags without exposing secrets.
- Configuration variables are documented in `.env.example` (`PORT`, `GEMINI_API_KEY`, `XAI_API_KEY`, `ANTHROPIC_API_KEY`, `CELLGEMMA_ENDPOINT_URL`, `RADAR_REFRESH_HOURS`).
- **Hosting note:** Because `/api/*` endpoints run server-side in Node/Express, deploy as a full-stack service (Google AI Studio, Cloud Run, Render, or Railway) rather than static GitHub Pages.

---

## Known Limitations & Disclaimer

- **In-memory state:** Startup loads the calibrated 2010–2025 baseline into RAM; live **Sync Bio & CDx** / **Refresh data** updates persist for the active server lifetime.
- **CellGemma hardware:** Stage 1 8B-parameter residual generation (`google/cellgemma-e4b`) requires a GPU endpoint (`CELLGEMMA_ENDPOINT_URL`) or local single-GPU execution using the exported Python script; CPU-only environments execute live Hugging Face `mean_delta_global.json` baselines without fabricating neural outputs.
- **Scope:** Counts-based research and portfolio-intelligence prototype built on public data—not intended as clinical, diagnostic, or medical advice.
