# Deploy Biomarker Radar to Streamlit Community Cloud (Python)

**Live app:** https://biomarker-radar-ayfzdb4qq8jm5u89jfxoo8.streamlit.app/

This repository includes a **100% Python Streamlit edition** styled with the same **dark bioluminescent UI**, hexagonal-glow hero, collision-free QuadrantChart, glass tables/badges, and interactive 5-layer SVG Knowledge Graph as the web app.

## Files used by Streamlit
Push these files to your GitHub repo:
- `.streamlit/config.toml` — exact dark bioluminescent theme config (`#04080F` / `#070E19` / `#1FB5C9`)
- `streamlit_app.py` — main dashboard (all 11 views, matching top navigation, KPI cards, charts, Ontology OLS4 Explorer, Q&A, Strategy Copilot, CellGemma Lab)
- `streamlit_theme.py` — CSS theme, HTML tables/badges, collision-free QuadrantChart, and interactive SVG Knowledge Graph
- `radar_engine.py` — pure Python scoring, ontology expansion, live API lookups, and Q&A engine
- `streamlit_data.json` — baseline dataset snapshot exported from Biomarker Radar (359 KB)
- `requirements.txt` — Python packages (`streamlit`, `pandas`, `numpy`, `plotly`, `requests`)

## Run locally
```bash
pip install -r requirements.txt
streamlit run streamlit_app.py
```

## Push to GitHub & deploy free on Streamlit Cloud (3 minutes)
1. Push the files above (including the `.streamlit/` folder) to your GitHub repo.
2. Go to [share.streamlit.io](https://share.streamlit.io) and sign in with GitHub.
3. Click **Create app** → pick your repository and branch (`main`).
4. Set **Main file path** to:
   ```
   streamlit_app.py
   ```
5. Click **Deploy!** (Streamlit installs `requirements.txt` automatically in ~30–60 seconds and gives you a permanent public URL with no AI Studio cookies required.)

### Optional: Enable Gemini AI answers in Chat
By default, **Ask the Radar** works with **zero API keys** using built-in BM25 retrieval + ontology expansion.
If you want LLM-synthesized answers, open **App Settings → Secrets** on Streamlit Cloud and add:
```toml
GEMINI_API_KEY = "your-key-here"
```
