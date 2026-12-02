# Biomarker Radar

**Live Web App:** [Launch Biomarker Radar](https://ais-dev-7qvvfpercssloxp3p4jkmv-958369721779.asia-northeast1.run.app) *(Development App URL — or publish via Share/Deploy in Google AI Studio to activate the Shared App URL)*

Biomarker Radar tracks clinical biomarker innovation across **17 biomarker areas** (ctDNA/MRD, liquid biopsy, neurodegeneration blood markers, WES/WGS, polygenic risk scores, microbiome, AI pathology, pharmacogenomics, companion diagnostics, and more). It scores **momentum**, **clinical maturity**, and **innovation potential**, forecasts 5-year clinical trial volume with rolling backtests, maps global trial activity, uncovers **research white space**, enriches targets via **Open Targets**, **Europe PMC**, **openFDA PMA**, and **ClinicalTrials.gov**, and provides an interactive **Ask the Radar** Q&A + **Strategy Copilot**.

## Dashboard Views

| View | Purpose |
|---|---|
| **Overview** | Momentum vs. Maturity quadrant, 17-area rankings summary, thematic scores (AI/ML, multi-omics, immunotherapy, CGT) |
| **Key insights** | Automated narrative findings across geography, hype vs. evidence, pipeline depth, and emerging themes |
| **Rankings** | Interactive rankings table with live sidebar weight sliders and 1,000-trial weight-sensitivity stability |
| **Pipeline** | Trial phase mix, recruiting Phase 3 trials, status breakdown, progression proxy, and disease de-risking lift |
| **Targets & Bio** | Open Targets v4 gene tractability & approved/pipeline drugs, Europe PMC preprints, FDA CDx readiness, and trial role tagging |
| **Therapeutic areas** | 10 therapeutic areas ranked by trial exposure, 5-year growth, and breadth |
| **Area explorer** | Deep dive per biomarker area: 2010–2025 history, 2026–2030 damped-trend forecast, backtest, and evidence corpus |
| **Compare areas** | Side-by-side radar and metric comparison across selected biomarker areas |
| **Global activity** | Country-level clinical trial footprint, historical shift, and fastest-growing geographies |
| **White space** | Area × disease log-ratio gap analysis highlighting strong literature volume ahead of interventional trials |
| **Ask the Radar** | Multi-turn grounded Q&A with clickable `[n]` citations, follow-up chips, Strategy Copilot, and **CellGemma Lab (Gemma 4 E4B)** |

## Architecture

Full-stack TypeScript web application running Express + Vite (React 19 + Plotly.js) on port `3000`:

```
server.ts                     Express entry point, API routes, Vite dev middleware / static dist serving
├── server/
│   ├── config.ts             17 biomarker areas, 8 diseases, 16 countries, 32 Ensembl genes, theme/role rules
│   ├── dataSeed.ts           Deterministic in-memory seed dataset across 2010–2025 + recent RAG documents
│   ├── model.ts              Damped exponential smoothing, rolling backtest, momentum/maturity/potential & white space
│   ├── bioinformatics.ts     Live fetchers for Open Targets v4, Europe PMC, openFDA PMA, ClinicalTrials.gov v2
│   ├── rag.ts                BM25 retrieval, conversational intent routing, Gemini & grounded local analyst
│   └── tools.ts              Shared in-memory store, live sync orchestration, strategy brief builder
└── client/
    ├── index.html            HTML entry point
    └── src/
        ├── App.tsx           Shell, collapsible live-weight sidebar, watchlist alerts, view routing
        ├── theme.css         Bioluminescent dark theme
        ├── scoring.ts        Client-side live rescoring when sidebar weight sliders move
        ├── components/       Plotly wrapper and domain chart components
        └── pages/            11 dashboard pages + interactive Ask the Radar & Strategy Copilot
```

## API Endpoints

| Method & Path | Description |
|---|---|
| `GET /api/health` | Health status and configured LLM provider availability |
| `GET /api/data` | Full dataset, computed scores, forecasts, bioinformatics tables, and config |
| `GET /api/tools/areas` | Compact summary of tracked biomarker areas and scores |
| `POST /api/ask` | Grounded multi-turn Q&A (`{ question, areaId?, history? }`) returning answer, mode, `detectedArea`, `followups`, and numbered `sources` |
| `GET /api/strategy-brief` | Generates translational strategy & eligibility brief (`areaId`, `disease`, `phase`, `modality`) |
| `POST /api/sync-bio` | Fetches live Open Targets v4, Europe PMC preprints, openFDA CDx, and CT.gov de-risking data |
| `POST /api/refresh` | Pulls updated year-to-date ClinicalTrials.gov v2 counts |

## Methodology

1. **Forecast & Backtest:** Damped-trend exponential smoothing (`phi = 0.8`) on `log(1 + trials/year)` 5 years ahead (`2026–2030`) with 80% prediction intervals, evaluated via rolling-origin 3-year backtests (`2016–2021`) against a naive baseline.
2. **Momentum (`0–100`):** Percentile-rank blend of 5-year trial growth (30%), forecast growth (25%), publication growth (25%), and persistence (20%).
3. **Maturity (`0–100`):** Phase 3 share (30%), 5-year trial volume (30%), industry sponsorship share (15%), and strong-design evidence signal (25% — RCTs, meta-analyses, multicenter/validation studies, guidelines).
4. **Classification:** High momentum + low maturity = *Emerging*; high + high = *Growing*; low + high = *Established*; otherwise *Niche / slow*.
5. **Innovation Potential (`0–100`):** Momentum (30%), live Phase 3 trials (20%), industry share (20%), geographic breadth (15%), and progression ratio (15%).
6. **White Space:** `log(papers + 1) - log(trials + 1)` centered against the median cell with `>= 30` papers; top quartile flagged as candidate opportunities.

## Interactive Q&A & Optional LLM Providers

**Ask the Radar** works out of the box with zero external API keys using BM25 evidence retrieval and the built-in interactive grounded analyst (intent detection for emerging rankings, clinic readiness, Open Targets genes/CDx, 2030 forecasts, white-space gaps, country activity, and side-by-side comparisons).

When `GEMINI_API_KEY` is configured on the server (using `@google/genai` with `gemini-4-hydrogen`), answers are synthesized conversationally over the retrieved abstracts and model scores. Optional server-side `XAI_API_KEY` (`xai-...`) or `ANTHROPIC_API_KEY` (`sk-ant-...`) overrides are also supported. Never expose API keys in client code.

## Local Development

Requires **Node.js 22+**.

```bash
npm install
cp .env.example .env   # optional: add GEMINI_API_KEY
npm run dev            # starts Express + Vite dev server on http://0.0.0.0:3000
```

Other scripts:

```bash
npm run lint           # TypeScript type-check (tsc --noEmit)
npm run build          # Build client bundle into dist/
NODE_ENV=production npm start
```

## Turning Biomarker Radar into a Product

The current app already covers the core intelligence engine, live external API enrichment, interactive Q&A, and strategy brief generation. To evolve it into a commercial precision-medicine intelligence SaaS product:

1. **Multi-User Workspaces & Persistence:** Add user authentication, saved biomarker watchlists, custom disease/query configurations, and shareable Strategy Brief workspaces backed by Firestore or PostgreSQL.
2. **Automated Scheduled Ingestion:** Move data refresh from on-demand in-memory syncing to a scheduled Cloud Run / worker job writing daily PubMed, ClinicalTrials.gov v2, Open Targets, and openFDA snapshots into persistent storage with weekly email/Slack digest alerts.
3. **Exportable Team Deliverables:** Expand the Strategy Copilot Markdown briefs into branded PDF/DOCX executive readouts, slide summaries, and programmatic REST/API access for biopharma competitive-intelligence and translational teams.
4. **CellGemma (Gemma 4 E4B) Virtual Perturbation Engine:** Connect a single-GPU inference microservice running Google DeepMind's open-source **CellGemma** model (see below) to pair macro trial/literature trends with single-cell mechanistic predictions.

## How CellGemma (Gemma 4 E4B) Helps Biomarker Radar

Google DeepMind's **CellGemma** (Apache 2.0, built on **Gemma 4 E4B** and trained on 564M+ single-cell states with ~20,000 dedicated whole-gene tokens) models how human cells respond to small molecules, CRISPR edits, cytokines, and clinical treatments on a single modern workstation GPU. Integrating CellGemma as an inference backend adds three capabilities Biomarker Radar currently lacks:

| Current Capability | CellGemma (Gemma 4 E4B) Upgrade |
|---|---|
| **Targets & Bio** pulls static gene tractability & approved/pipeline drugs for 32 anchor genes from Open Targets. | Run *in-silico* perturbation screens across those anchor genes to predict which small molecules or edits upregulate/downregulate target expression before wet-lab validation. |
| **Pipeline De-risking** tracks historical trial completion vs. termination rates for biomarker-selected trials. | Simulate tumor/immune resistance mechanisms (such as low surface antigen expression like GPNMB/CD19/BCMA in CAR-T & ADC trials) to suggest combination sensitizers. |
| **White Space & Strategy Copilot** identifies under-trialed disease × biomarker pairs from publications and generates eligibility clauses. | Score single-cell RNA-seq profiles ("cell sentences") for predicted responder vs. non-responder signatures to sharpen patient stratification and Phase 1/2 biomarker hypotheses. |

Because CellGemma requires a GPU runtime for single-cell weights, it is best deployed as a dedicated single-GPU Python/vLLM microservice (via Hugging Face weights) called by `server.ts`.

## Hosting & Adding the Link on GitHub

- **GitHub Repository Website Link:** On GitHub (`kanishkapm/Biomarker-Radar`), click the gear icon next to **About** (top-right of the repo) and paste `https://ais-dev-7qvvfpercssloxp3p4jkmv-958369721779.asia-northeast1.run.app` (or your published Shared App URL `https://ais-pre-7qvvfpercssloxp3p4jkmv-958369721779.asia-northeast1.run.app` after clicking **Share / Deploy** in Google AI Studio) in the **Website** field so anyone visiting the repository can launch the live web app in one click.
- **Why Full-Stack Hosting Instead of Static GitHub Pages:** GitHub Pages only serves static files (`dist/`) and cannot execute the Node.js/Express backend (`server.ts`) required for `/api/ask`, `/api/cellgemma-simulate`, `/api/sync-bio`, `/api/refresh`, or server-side `GEMINI_API_KEY`. Host the Express + Vite app on **Google Cloud Run**, **Render**, **Railway**, or Google AI Studio.

## Known Limitations

- Counts, rather than individual study quality grading, drive macro scores; keyword queries between related areas (such as ctDNA and liquid biopsy) can overlap.
- Small baseline trial counts can amplify percentage growth rates; always inspect 5-year volume alongside momentum rank.
- Registry start dates reflect sponsor plans and can shift retroactively.
- Research-support tool only — not intended as clinical or regulatory advice.
