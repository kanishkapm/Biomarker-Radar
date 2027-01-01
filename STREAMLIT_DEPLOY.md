# Deploy Biomarker Radar to Streamlit Community Cloud (Python)

This repository now includes a **100% Python Streamlit edition** so you do **not** need to touch TypeScript to run or deploy it.

## Files used by Streamlit
- `streamlit_app.py` — main dashboard (all 11 views, Knowledge Graph, Ontology Explorer, Q&A, Strategy Copilot, CellGemma Lab)
- `radar_engine.py` — pure Python scoring, ontology expansion, live API lookups, and Q&A engine
- `streamlit_data.json` — baseline dataset snapshot exported from Biomarker Radar (359 KB)
- `requirements.txt` — Python packages (`streamlit`, `pandas`, `numpy`, `plotly`, `requests`)

## Run locally
```bash
pip install -r requirements.txt
streamlit run streamlit_app.py
```

## Push to GitHub & deploy free on Streamlit Cloud (3 minutes)
1. Push these files to your GitHub repo (`streamlit_app.py`, `radar_engine.py`, `streamlit_data.json`, `requirements.txt`).
2. Go to [share.streamlit.io](https://share.streamlit.io) and sign in with GitHub.
3. Click **Create app** → pick your repository and branch (`main`).
4. Set **Main file path** to:
   ```
   streamlit_app.py
   ```
5. Click **Deploy!** (Streamlit installs `requirements.txt` automatically in ~30–60 seconds.)

### Optional: Enable Gemini AI answers in Chat
By default, **Ask the Radar** works with **zero API keys** using built-in BM25 retrieval + ontology expansion.
If you want LLM-synthesized answers, open **App Settings → Secrets** on Streamlit Cloud and add:
```toml
GEMINI_API_KEY = "your-key-here"
```
