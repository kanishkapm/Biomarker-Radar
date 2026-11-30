"""Stage 1 - Ingestion.

Pulls aggregate COUNTS (not records) from two public APIs and stores them in DuckDB:
  * ClinicalTrials.gov API v2  -> trials per start-year (total, by phase, industry-sponsored)
  * NCBI PubMed E-utilities    -> publications per year
Only counts are stored, so the whole dataset is a few hundred KB.
The script is resumable: rows already in the database are skipped.

Usage:  python src/collect.py            (full run)
        python src/collect.py --quick    (3 areas, for a smoke test)
"""
import argparse
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import duckdb
import requests

from config import (AREAS, COUNTRIES, DB_PATH, DISEASES, PHASES, PREV_FROM, PREV_TO, STATUSES, THERAPEUTIC_AREAS,
                    WS_FROM, WS_TO, YEARS)

CT_URL = "https://clinicaltrials.gov/api/v2/studies"
PM_URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi"
SESSION = requests.Session()
SESSION.headers["User-Agent"] = "biomarker-radar-hackathon/0.1"


class Throttle:
    """Minimum gap between calls to one host (polite use of public APIs)."""
    def __init__(self, per_second):
        self.gap, self.last, self.lock = 1.0 / per_second, 0.0, threading.Lock()

    def wait(self):
        with self.lock:
            now = time.monotonic()
            sleep = self.last + self.gap - now
            if sleep > 0:
                time.sleep(sleep)
            self.last = time.monotonic()


CT_T, PM_T = Throttle(6), Throttle(2.5)


def _get(url, params, throttle, tries=5):
    for i in range(tries):
        throttle.wait()
        try:
            r = SESSION.get(url, params=params, timeout=30)
            if r.status_code == 200:
                return r.json()
        except requests.RequestException:
            pass
        time.sleep(1.5 * (i + 1))
    raise RuntimeError(f"API failed: {url} {params}")


def ct_count(term, y0, y1, extra="", cond=None):
    """`term` searches all text; `cond` restricts to the Condition field (avoids matching a disease
    that is only mentioned in eligibility/exclusion criteria)."""
    adv = f"AREA[StartDate]RANGE[{y0}-01-01,{y1}-12-31]" + (f" AND {extra}" if extra else "")
    if cond:  # Concept expansion: the default (MeSH-tree) expansion pulled in unrelated trials,
        adv += f" AND EXPANSION[Concept]AREA[Condition]({cond})"  # e.g. myeloma -> "cardiovascular"
    params = {"query.term": term, "filter.advanced": adv, "pageSize": 1, "countTotal": "true"}
    j = _get(CT_URL, params, CT_T)
    return int(j.get("totalCount", 0))


def pm_count(term, y0, y1):
    j = _get(PM_URL, {"db": "pubmed", "term": term, "datetype": "pdat", "mindate": y0,
                      "maxdate": y1, "retmode": "json", "rettype": "count"}, PM_T)
    return int(j["esearchresult"]["count"])


# metric name -> (source, extra filter)
METRICS = {
    "trials_total": ("ct", ""),
    "trials_p1": ("ct", "AREA[Phase]PHASE1"),
    "trials_p2": ("ct", "AREA[Phase]PHASE2"),
    "trials_p3": ("ct", "AREA[Phase]PHASE3"),
    "trials_industry": ("ct", "AREA[LeadSponsorClass]INDUSTRY"),
    "pubs": ("pm", ""),
}


def _fill(con, table, cols, jobs, fn):
    """Run `fn(job)` for every job not already stored (key = the first len(job) columns) and insert results."""
    done = {tuple(r) for r in con.execute(f"SELECT {', '.join(cols[:len(jobs[0])])} FROM {table}").fetchall()} if jobs else set()
    todo = [j for j in jobs if tuple(j) not in done]
    print(f"{table}: {len(todo)} calls")
    with ThreadPoolExecutor(max_workers=4) as ex:
        for row in ex.map(fn, todo):
            con.execute(f"INSERT INTO {table} VALUES ({','.join('?' * len(row))})", list(row))


def extra_layers(con, areas):
    """Pipeline status, therapeutic-area grid (two time windows) and country activity in an earlier window."""
    con.execute("CREATE TABLE IF NOT EXISTS pipeline(area_id VARCHAR, phase VARCHAR, status VARCHAR, trials INT)")
    con.execute("CREATE TABLE IF NOT EXISTS ta_grid(area_id VARCHAR, ta VARCHAR, win VARCHAR, trials INT, pubs INT)")
    con.execute("CREATE TABLE IF NOT EXISTS countries_prev(area_id VARCHAR, country VARCHAR, trials INT)")

    # 1. development pipeline: trials started in the recent window, by phase and current status
    jobs = [(a, p, s) for a in areas for p in PHASES for s in STATUSES]
    _fill(con, "pipeline", ["area_id", "phase", "status", "trials"], jobs,
          lambda j: (*j, ct_count(AREAS[j[0]]["ct"], WS_FROM, WS_TO,
                                  extra=f"AREA[Phase]{j[1]} AND AREA[OverallStatus]{j[2]}")))

    # 2. therapeutic areas x biomarker areas: trials now, trials earlier, papers now
    def ta_job(j):
        a, ta, w = j
        ct_q, pm_q = THERAPEUTIC_AREAS[ta]
        if w == "prev":
            return a, ta, w, ct_count(AREAS[a]["ct"], PREV_FROM, PREV_TO, cond=ct_q), 0
        t = ct_count(AREAS[a]["ct"], WS_FROM, WS_TO, cond=ct_q)
        p = pm_count(f"({AREAS[a]['pm']}) AND ({pm_q})", WS_FROM, WS_TO)
        return a, ta, w, t, p
    _fill(con, "ta_grid", ["area_id", "ta", "win", "trials", "pubs"],
          [(a, ta, w) for a in areas for ta in THERAPEUTIC_AREAS for w in ("now", "prev")], ta_job)

    # 3. countries in the earlier window, to see where activity is growing
    _fill(con, "countries_prev", ["area_id", "country", "trials"], [(a, c) for a in areas for c in COUNTRIES],
          lambda j: (*j, ct_count(AREAS[j[0]]["ct"], PREV_FROM, PREV_TO, extra=f'AREA[LocationCountry]"{j[1]}"')))


def main(quick=False):
    DB_PATH.parent.mkdir(exist_ok=True)
    con = duckdb.connect(str(DB_PATH))
    con.execute("CREATE TABLE IF NOT EXISTS counts(area_id VARCHAR, metric VARCHAR, year INT, value INT)")
    con.execute("CREATE TABLE IF NOT EXISTS whitespace(area_id VARCHAR, disease VARCHAR, trials INT, pubs INT)")
    con.execute("CREATE TABLE IF NOT EXISTS meta(key VARCHAR, value VARCHAR)")

    # re-pull the latest full year each run: registrations and papers keep arriving after a year ends
    con.execute("DELETE FROM counts WHERE year = ?", [YEARS[-1]])
    areas = dict(list(AREAS.items())[:3]) if quick else AREAS
    done = {(a, m, y) for a, m, y in con.execute("SELECT area_id, metric, year FROM counts").fetchall()}
    jobs = [(a, m, y) for a in areas for m in METRICS for y in YEARS if (a, m, y) not in done]
    print(f"time-series calls to make: {len(jobs)}")

    def run(job):
        a, m, y = job
        src, extra = METRICS[m]
        v = ct_count(AREAS[a]["ct"], y, y, extra) if src == "ct" else pm_count(AREAS[a]["pm"], y, y)
        return a, m, y, v

    with ThreadPoolExecutor(max_workers=4) as ex:
        for n, (a, m, y, v) in enumerate(ex.map(run, jobs), 1):
            con.execute("INSERT INTO counts VALUES (?,?,?,?)", [a, m, y, v])
            if n % 100 == 0:
                print(f"  {n}/{len(jobs)}")

    # white-space grid: area x disease over the last 5 complete years
    done_ws = {(a, d) for a, d in con.execute("SELECT area_id, disease FROM whitespace").fetchall()}
    ws_jobs = [(a, d) for a in areas for d in DISEASES if (a, d) not in done_ws]
    print(f"white-space cells to make: {len(ws_jobs)}")

    def run_ws(job):
        a, d = job
        ct_q, pm_q = DISEASES[d]
        t = ct_count(AREAS[a]["ct"], WS_FROM, WS_TO, cond=ct_q)
        p = pm_count(f"({AREAS[a]['pm']}) AND ({pm_q})", WS_FROM, WS_TO)
        return a, d, t, p

    with ThreadPoolExecutor(max_workers=4) as ex:
        for a, d, t, p in ex.map(run_ws, ws_jobs):
            con.execute("INSERT INTO whitespace VALUES (?,?,?,?)", [a, d, t, p])

    # global activity: trials per country (any listed location), last 5 complete years
    con.execute("CREATE TABLE IF NOT EXISTS countries(area_id VARCHAR, country VARCHAR, trials INT)")
    done_c = {(a, c) for a, c in con.execute("SELECT area_id, country FROM countries").fetchall()}
    c_jobs = [(a, c) for a in areas for c in COUNTRIES if (a, c) not in done_c]
    print(f"country cells to make: {len(c_jobs)}")

    def run_c(job):
        a, c = job
        return a, c, ct_count(AREAS[a]["ct"], WS_FROM, WS_TO, extra=f'AREA[LocationCountry]"{c}"')

    with ThreadPoolExecutor(max_workers=4) as ex:
        for a, c, t in ex.map(run_c, c_jobs):
            con.execute("INSERT INTO countries VALUES (?,?,?)", [a, c, t])

    extra_layers(con, areas)

    # year-to-date activity (current, incomplete year): shown as "this year so far", never used in scoring
    con.execute("CREATE TABLE IF NOT EXISTS ytd(area_id VARCHAR, metric VARCHAR, year INT, value INT, as_of VARCHAR)")
    con.execute("DELETE FROM ytd")
    this_year, today = time.localtime().tm_year, time.strftime("%Y-%m-%d")

    def run_ytd(a):
        return (a, ct_count(AREAS[a]["ct"], this_year, this_year), pm_count(AREAS[a]["pm"], this_year, this_year))

    with ThreadPoolExecutor(max_workers=4) as ex:
        for a, t, p in ex.map(run_ytd, list(areas)):
            con.execute("INSERT INTO ytd VALUES (?,?,?,?,?)", [a, "trials", this_year, t, today])
            con.execute("INSERT INTO ytd VALUES (?,?,?,?,?)", [a, "pubs", this_year, p, today])

    con.execute("DELETE FROM meta WHERE key='collected_at'")
    con.execute("INSERT INTO meta VALUES ('collected_at', ?)", [time.strftime("%Y-%m-%d %H:%M")])
    print("done. rows:", con.execute("SELECT count(*) FROM counts").fetchone()[0])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    main(ap.parse_args().quick)
