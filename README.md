# Biomarker Radar

Where is clinical biomarker innovation moving? Biomarker Radar scores 17 biomarker areas (ctDNA, liquid biopsy,
neurodegeneration blood markers, whole exome/genome sequencing, polygenic risk scores, microbiome, AI pathology ...)
on **momentum** (is activity accelerating?) and **maturity** (how close to the clinic?), forecasts trial activity,
maps global activity, finds **white space** (papers far ahead of trials), and answers questions with **cited evidence (RAG)**.
The same model is exposed to AI clients through an **MCP server**.

Built for the ZenixBio / Agilisium hackathon, Problem Statement 1 (*Emerging Clinical Biomarker Intelligence for Precision Medicine*).

## How it answers the problem statement

| The statement asks for | Where |
|---|---|
| Identify 10-15 emerging biomarker areas | 15 core areas (17 with the optional overlapping pair), scored and labelled: *Overview*, *Rankings* |
| Evaluate them and their potential | Momentum, maturity (incl. text-derived evidence signal), **innovation potential**, hype-vs-evidence check |
| Map development pipelines | Phase mix, live Phase 3 trials, status breakdown, progression proxy: *Pipeline* |
| Global clinical trial activity | Trials by country, then vs now, fastest-growing countries: *Global activity* |
| Which therapeutic areas will lead | 10 therapeutic areas ranked on exposure, growth and breadth: *Therapeutic areas*, *Key insights* |
| Themes: AI/ML, multi-omics, immunotherapy, CGT | Each theme mapped to areas and scored: *Overview* |

## Architecture

```
 ClinicalTrials.gov API v2 ─┐   collect.py        yearly counts, white-space grid, country counts
                            ├──►─────────────┐
 NCBI PubMed E-utilities  ──┘   build_corpus.py   ~1,500 abstracts / trial records (RAG corpus)
                                               ▼
                                      DuckDB  (data/radar.duckdb, ~13 MB)
                                               ▼
                     model.py   forecast · backtest · momentum/maturity · labels · sensitivity · white space
                                               ▼
                         tools.py   (one read-only tool layer: rank, forecast, white_space, countries, search, ask)
                                │  uses rag.py (BM25 retrieval + optional Claude generation)
                      ┌─────────┴──────────┐
                  app.py (Streamlit)    mcp_server.py (MCP, stdio)
```

| File | Role |
|---|---|
| `src/config.py` | The 17 areas, 8 diseases, 16 countries and their search queries. Edit here to change scope. |
| `src/collect.py` | Throttled, resumable API ingestion of counts (no records). |
| `src/build_corpus.py` | Recent PubMed abstracts and trial records per area, for RAG and the evidence signal. |
| `src/bioinformatics.py` | Open Targets v4 GraphQL, Europe PMC preprints, CT.gov de-risking, openFDA CDx & trial role tagging. |
| `src/enrich.py` | Populates the bioinformatics, preprint, terminated-trial, de-risking & CDx tables in DuckDB. |
| `src/model.py` | Forecast, backtest, scores, labels, weight-sensitivity test, white-space scoring. |
| `src/rag.py` | BM25 retrieval, routing for ranking-style questions, grounded answer (Claude/Grok or extractive). |
| `src/tools.py` | Shared tool layer used by both the app and the MCP server (incl. `bio_targets`, `cdx_readiness`, `strategy_brief`). |
| `src/refresh.py` | Auto-update job: re-pull, rebuild, enrich, atomic swap into the live database. |
| `src/mcp_server.py` | MCP server exposing the tools to Claude Desktop / Claude Code. |
| `app.py` | Overview, Insights, Rankings, Pipeline (+ De-risking), Targets & Bio, Therapy areas, Explorer, Compare, Global, Gaps, Chat & Strategy Copilot. |

## How the model works

1. **Forecast.** Damped-trend exponential smoothing on log(1 + trials/year), 5 years ahead, 80% interval. Damping is fixed at 0.8:
   the auto-estimated value let growth run on almost undamped (5x in 5 years) and had a worse backtest error. 0.8 was the best of a
   small grid {0.7, 0.8, 0.9, 0.95, auto}, so the reported backtest is slightly optimistic (tuned on the same history).
2. **Backtest.** Rolling origin (2016-2021), 3-year horizon, vs a naive "same as last year" forecast; shown in the app.
3. **Momentum (0-100)** = percentile-rank blend: trial growth 30%, forecast growth 25%, publication growth 25%, persistence 20%.
4. **Maturity (0-100)** = Phase 3 share 30%, trial volume 30%, industry share 15%, evidence signal 25%
   (share of recent papers that are RCTs, meta-analyses, validation/multicenter studies or guidelines, from the RAG corpus).
5. **Label.** High momentum + low maturity = *Emerging*; high + high = *Growing*; low + high = *Established*; else *Niche / slow*.
6. **Sensitivity.** 1,000 re-scorings with perturbed weights; "top-5 stability" shows how much a rank depends on the weights.
   Weights are also adjustable live in the app sidebar.
7. **White space.** Area x disease gap = log(papers+1) - log(trials+1) relative to the median cell with >=30 papers; top quartile flagged.
8. **Innovation potential (0-100)** = momentum 30%, live Phase 3 trials 20%, industry share 20%, geographic breadth 15%, progression 15%.
9. **Therapeutic-area leadership (0-100)** = momentum-weighted trial exposure 40%, growth vs the previous 5 years 40%, breadth 20%.
   Trials matching two biomarker areas are counted in both.
10. **Key insights** page: auto-generated findings (geography, hype vs evidence, pipeline depth, themes), each with its numbers.

## Automatic updates

While the app is running, a background scheduler refreshes the data every 24 h (`RADAR_REFRESH_HOURS`, 0 disables).
A refresh (about 90 s) re-pulls the latest full year and year-to-date counts, re-fetches the newest PubMed abstracts and
trial records, logs which records are new, re-forecasts and re-scores, then swaps the new database in atomically
(`os.replace`), so the app never reads a half-written file and reloads itself. If any step fails, the live data is untouched
(see `outputs/refresh.log`). The sidebar shows the last update and has a "Refresh data now" button. Manual run:
`.venv/bin/python src/refresh.py`. Without the app running, use cron, e.g. `0 3 * * * /ABS/.venv/bin/python /ABS/src/refresh.py`.

## Run it

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python src/collect.py          # ~20 min, needs internet, resumable
.venv/bin/python src/build_corpus.py     # ~2 min
.venv/bin/python src/model.py            # seconds
.venv/bin/python src/enrich.py           # ~30 s (Open Targets, preprints, CT.gov de-risking, openFDA CDx)
.venv/bin/streamlit run app.py
```

**Written answers from an LLM (optional).** "Ask the Radar" works without a key (extractive answers from cited sources).
For written answers, supply a **Grok (xAI, key starts `xai-`)** or **Claude (Anthropic, `sk-ant-`)** key; the provider is detected
from the prefix. Preferred: set it on the server so it never passes through the browser, e.g.
`XAI_API_KEY=xai-... ./run_lan.sh` (or `ANTHROPIC_API_KEY`). Or paste it in the app sidebar (kept in that session only,
but sent over plain HTTP on a LAN). A key set on the server is used by every visitor. Overrides: `RADAR_GROK_MODEL`
(default: first chat-capable `grok` model the account lists), `RADAR_MODEL` (Claude), `RADAR_PROVIDER`.
The question and the retrieved public abstracts are sent to the chosen provider. The Grok path was tested against a mock
of the API, not against xAI itself.

## Deploy on Streamlit Community Cloud

1. Push this folder to a GitHub repository (the database `data/radar.duckdb` is included; `.venv` and logs are not).
2. Go to https://share.streamlit.io, sign in with GitHub, click **Create app**, pick the repo, branch `main`,
   main file `app.py`. In **Advanced settings** choose Python 3.10 or newer.
3. Optional, for written chatbot answers: in **App settings -> Secrets** add `XAI_API_KEY = "xai-..."`
   (or `ANTHROPIC_API_KEY`). Streamlit Cloud exposes top-level secrets as environment variables, which the app reads.

Notes: Community Cloud apps sleep when unused and restart from the committed database, so refreshed data only lasts
while the app is awake; push an updated `data/radar.duckdb` to make a refresh permanent. Anyone with the link can use
the app, and a key set in Secrets is used for every visitor.

## MCP: query the model from Claude

Claude Code: `claude mcp add biomarker-radar -- /ABS/PATH/biomarker_radar/.venv/bin/python /ABS/PATH/biomarker_radar/src/mcp_server.py`

Claude Desktop (`claude_desktop_config.json`):
```json
{"mcpServers": {"biomarker-radar": {
  "command": "/ABS/PATH/biomarker_radar/.venv/bin/python",
  "args": ["/ABS/PATH/biomarker_radar/src/mcp_server.py"]}}}
```
Tools: `list_areas`, `rank_areas`, `area_profile`, `forecast`, `white_space`, `country_activity`, `search_evidence`, `ask`.
(Pinned to `mcp<2`: the 2.x SDK renamed `FastMCP`.)

## Known limitations (state these in the demo)

- Counts, not study quality, drive the scores. Areas are keyword queries and overlap (e.g. ctDNA and liquid biopsy).
- ClinicalTrials.gov `query.term` searches all text; disease matching uses the Condition field with concept expansion
  (the default expansion matched unrelated trials, found and fixed during development).
- Growth percentages on small bases (e.g. polygenic risk scores) can inflate momentum. Check volume next to rank.
- The evidence signal uses PubMed publication types, which are assigned after indexing, so the newest papers look weaker
  than they are. It is also sampled from only the 60 most recent abstracts per area.
- Registry start dates can be planned rather than actual; the current partial year is excluded.
- Forecasts from ~15 annual points are rough trends; weights are expert-chosen.
- Research-support tool, not clinical advice.
