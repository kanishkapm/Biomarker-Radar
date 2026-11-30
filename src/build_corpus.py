"""Stage 1b - Build the RAG corpus.

For every area, store a small sample of recent evidence (text, not just counts):
  * PubMed: the most recent abstracts (2023+), with publication types
  * ClinicalTrials.gov: trial records (title, phase, status, sponsor, summary)
~60 + 30 documents per area, about 1,500 documents in total (a few MB).

Two uses:
  1. Retrieval for the "Ask the Radar" assistant, so every answer cites real records.
  2. A text-derived evidence signal: share of recent papers with a stronger study design
     (randomized trial, meta-analysis, systematic review, validation or multicenter study, guideline).

Usage: python src/build_corpus.py        (resumable; skips areas already stored)
"""
import time
import xml.etree.ElementTree as ET

import duckdb
import requests

from collect import CT_T, CT_URL, PM_T, SESSION, _get
from config import AREAS, DB_PATH, STRONG_PUBTYPES

ESEARCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
EFETCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
N_PUBS, N_TRIALS = 60, 30


def pubmed_docs(term, n=N_PUBS):
    j = _get(ESEARCH, {"db": "pubmed", "term": term, "datetype": "pdat", "mindate": 2023, "maxdate": 2026,
                       "retmax": n, "sort": "pub_date", "retmode": "json"}, PM_T)
    ids = j["esearchresult"]["idlist"]
    if not ids:
        return []
    content = None
    for attempt in range(5):  # NCBI returns occasional 5xx; retry with backoff
        PM_T.wait()
        try:
            r = SESSION.post(EFETCH, data={"db": "pubmed", "id": ",".join(ids), "retmode": "xml"}, timeout=60)
            if r.status_code == 200:
                content = r.content
                break
        except requests.RequestException:
            pass
        time.sleep(2 * (attempt + 1))
    if content is None:
        raise RuntimeError("PubMed efetch failed after retries")
    docs = []
    for art in ET.fromstring(content).iter("PubmedArticle"):
        pmid = art.findtext(".//PMID")
        title = "".join(art.find(".//ArticleTitle").itertext()) if art.find(".//ArticleTitle") is not None else ""
        abstract = " ".join("".join(a.itertext()) for a in art.findall(".//Abstract/AbstractText"))
        if not abstract:
            continue
        year = art.findtext(".//JournalIssue/PubDate/Year") or (art.findtext(".//ArticleDate/Year")) or ""
        ptypes = {p.text for p in art.findall(".//PublicationType")}
        docs.append(dict(source="pubmed", ref=f"PMID:{pmid}", title=title.strip(),
                         year=int(year) if year.isdigit() else None, text=f"{title}. {abstract}",
                         strong=int(bool(ptypes & STRONG_PUBTYPES))))
    return docs


def trial_docs(term, n=N_TRIALS):
    j = _get(CT_URL, {"query.term": term, "pageSize": n,
                      "filter.advanced": "AREA[StartDate]RANGE[2022-01-01,2026-12-31]"}, CT_T)
    docs = []
    for s in j.get("studies", []):
        p = s["protocolSection"]
        nct = p["identificationModule"]["nctId"]
        title = p["identificationModule"].get("briefTitle", "")
        phases = ",".join(p.get("designModule", {}).get("phases", [])) or "n/a"
        status = p.get("statusModule", {}).get("overallStatus", "")
        start = p.get("statusModule", {}).get("startDateStruct", {}).get("date", "")
        sponsor = p.get("sponsorCollaboratorsModule", {}).get("leadSponsor", {}).get("name", "")
        summary = p.get("descriptionModule", {}).get("briefSummary", "")
        text = f"{title}. Phase: {phases}. Status: {status}. Sponsor: {sponsor}. {summary}"
        docs.append(dict(source="trial", ref=nct, title=title, year=int(start[:4]) if start[:4].isdigit() else None,
                         text=text, strong=0))
    return docs


def main(force=False):
    con = duckdb.connect(str(DB_PATH))
    con.execute("""CREATE TABLE IF NOT EXISTS docs(doc_id VARCHAR, area_id VARCHAR, source VARCHAR, ref VARCHAR,
                   title VARCHAR, year INT, text VARCHAR, strong INT)""")
    con.execute("CREATE TABLE IF NOT EXISTS updates(ts VARCHAR, area_id VARCHAR, source VARCHAR, ref VARCHAR, "
                "title VARCHAR, year INT)")
    old = set(con.execute("SELECT area_id, ref FROM docs").fetchall())
    if force:  # full refresh: re-fetch the newest records and log what is new
        con.execute("DELETE FROM docs")
    have = {r[0] for r in con.execute("SELECT DISTINCT area_id FROM docs").fetchall()}
    stamp = time.strftime("%Y-%m-%d %H:%M")
    for aid, a in AREAS.items():
        if aid in have:
            continue
        docs = pubmed_docs(a["pm"]) + trial_docs(a["ct"])
        for i, d in enumerate(docs):
            con.execute("INSERT INTO docs VALUES (?,?,?,?,?,?,?,?)",
                        [f"{aid}-{i}", aid, d["source"], d["ref"], d["title"], d["year"], d["text"], d["strong"]])
            if old and (aid, d["ref"]) not in old:  # genuinely new record since the previous build
                con.execute("INSERT INTO updates VALUES (?,?,?,?,?,?)",
                            [stamp, aid, d["source"], d["ref"], d["title"], d["year"]])
        print(f"{aid}: {sum(d['source']=='pubmed' for d in docs)} papers, "
              f"{sum(d['source']=='trial' for d in docs)} trials")
    print("corpus size:", con.execute("SELECT count(*) FROM docs").fetchone()[0], "documents")


if __name__ == "__main__":
    import sys
    main(force="--force" in sys.argv)
