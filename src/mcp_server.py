"""MCP server for Biomarker Radar (stdio transport).

Lets any MCP client (Claude Desktop, Claude Code, ...) query the model through tools instead of
screenshots or copy-paste. Read-only. Start with:  .venv/bin/python src/mcp_server.py
"""
from mcp.server.fastmcp import FastMCP

import tools

mcp = FastMCP("biomarker-radar")


@mcp.tool()
def list_areas() -> list:
    """List all biomarker areas with id, name, label (Emerging/Growing/Established/Niche), momentum and maturity."""
    return tools.list_areas()


@mcp.tool()
def rank_areas(label: str = "", top_n: int = 20) -> list:
    """Rank biomarker areas by momentum. label optionally filters: Emerging, Growing, Established, 'Niche / slow'."""
    return tools.rank_areas(label or None, top_n)


@mcp.tool()
def area_profile(area_id: str) -> dict:
    """Full scored profile of one area (growth, persistence, phase mix, evidence signal, stability)."""
    return tools.area_profile(area_id)


@mcp.tool()
def forecast(area_id: str) -> dict:
    """5-year forecast of new trials per year with an 80% interval, plus the model's backtest error."""
    return tools.forecast(area_id)


@mcp.tool()
def white_space(disease: str = "", top_n: int = 10) -> list:
    """Area x disease pairs where publications outpace trials: candidate research gaps (leads, not proof)."""
    return tools.white_space(disease or None, top_n)


@mcp.tool()
def country_activity(area_id: str = "", top_n: int = 10) -> list:
    """Clinical-trial counts per country (2021-2025), for one area or summed over all areas."""
    return tools.country_activity(area_id or None, top_n)


@mcp.tool()
def therapeutic_areas(top_n: int = 10) -> list:
    """Therapeutic areas ranked by likelihood of leading biomarker innovation (exposure, growth, breadth)."""
    return tools.therapeutic_areas(top_n)


@mcp.tool()
def pipeline_status(area_id: str) -> dict:
    """Development pipeline of one area: trials by phase and status plus live Phase 3 count and progression."""
    return tools.pipeline_status(area_id)


@mcp.tool()
def search_evidence(query: str, area_id: str = "", k: int = 5) -> list:
    """Retrieve the most relevant recent PubMed abstracts and trial records for a free-text query."""
    return tools.search_evidence(query, area_id or None, k)


@mcp.tool()
def ask(question: str, area_id: str = "") -> dict:
    """Grounded, cited answer about the biomarker landscape (retrieval + the model's own numbers)."""
    return tools.ask(question, area_id or None)


@mcp.tool()
def bio_targets(area_id: str = "", gene: str = "") -> list:
    """Open Targets gene-pathway-drug tractability records linked to biomarker areas."""
    return tools.bio_targets(area_id or None, gene or None)


@mcp.tool()
def cdx_readiness(area_id: str = "") -> list:
    """FDA companion diagnostic / IVD readiness tier and openFDA PMA hit counts."""
    return tools.cdx_readiness(area_id or None)


@mcp.tool()
def strategy_brief(area_id: str, disease: str, phase: str = "PHASE2", modality: str = "Targeted / Small Molecule") -> dict:
    """Generate a Translational Biomarker & Eligibility Strategy Brief for a planned clinical trial."""
    return tools.strategy_brief(area_id, disease, phase, modality)


if __name__ == "__main__":
    mcp.run()
