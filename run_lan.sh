#!/usr/bin/env bash
# Start Biomarker Radar so other devices on the same network can open it.
# (Network settings live here, not in .streamlit/config.toml, so the same repo also deploys on Streamlit Cloud.)
cd "$(dirname "$0")"
echo "Open from another device on the same network:"
for ip in $(hostname -I 2>/dev/null); do echo "   http://$ip:8501"; done
exec .venv/bin/streamlit run app.py --server.address 0.0.0.0 --server.port 8501
