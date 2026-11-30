"""Automatic update job: pull new data, rebuild the model, swap it into the live app safely.

  1. copy the live database to a scratch file
  2. collect.py        re-pull the latest full year, year-to-date counts, white-space and country grids
  3. build_corpus.py   re-fetch the newest PubMed abstracts / trial records, log which are new
  4. model.py          re-forecast and re-score everything
  5. atomically replace the live database (os.replace) - the app never sees a half-written file

If any step fails the live database is left untouched. A file lock prevents two refreshes at once.
Run by hand:  python src/refresh.py        Scheduled: the app starts a background scheduler (see app.py),
or add a cron line, e.g.  0 3 * * *  /path/.venv/bin/python /path/src/refresh.py
"""
import os
import shutil
import subprocess
import sys
import time

try:
    import fcntl
except ImportError:  # Windows fallback
    fcntl = None

import duckdb

from config import DB_PATH, ROOT

SRC = ROOT / "src"
TMP = DB_PATH.with_name("radar_refresh.duckdb")
LOCK = DB_PATH.with_name(".refresh.lock")
LOG = ROOT / "outputs" / "refresh.log"


def _try_lock(f):
    if fcntl is None:
        return True
    fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    return True


def _unlock(f):
    if fcntl is not None:
        fcntl.flock(f, fcntl.LOCK_UN)


def is_running():
    """True if another process holds the refresh lock."""
    LOCK.parent.mkdir(exist_ok=True)
    with open(LOCK, "a+") as f:
        try:
            _try_lock(f)
            _unlock(f)
            return False
        except OSError:
            return True


def last_refresh():
    """Timestamp string of the last successful refresh (falls back to the original collection time)."""
    try:
        con = duckdb.connect(str(DB_PATH), read_only=True)
        m = dict(con.execute("SELECT key, value FROM meta").fetchall())
        con.close()
        return m.get("last_refresh") or m.get("collected_at")
    except Exception:
        return None


def age_hours():
    ts = last_refresh()
    if not ts:
        return 1e9
    return (time.time() - time.mktime(time.strptime(ts, "%Y-%m-%d %H:%M"))) / 3600


def log(msg):
    LOG.parent.mkdir(exist_ok=True)
    with open(LOG, "a") as f:
        f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')}  {msg}\n")
    print(msg, flush=True)


def run():
    LOCK.parent.mkdir(exist_ok=True)
    lock = open(LOCK, "a+")
    try:
        _try_lock(lock)
    except OSError:
        log("refresh already running - skipped")
        return 2
    try:
        t0 = time.time()
        log("refresh started")
        shutil.copy(DB_PATH, TMP)
        env = dict(os.environ, RADAR_DB=str(TMP))
        for step in (["collect.py"], ["build_corpus.py", "--force"], ["model.py"]):
            log(f"  running {step[0]}")
            subprocess.run([sys.executable, str(SRC / step[0]), *step[1:]], env=env, check=True, cwd=str(ROOT),
                           stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        try:
            log("  running enrich.py")
            subprocess.run([sys.executable, str(SRC / "enrich.py")], env=env, check=True, cwd=str(ROOT),
                           stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        except Exception as e:
            log(f"  enrich.py warning (non-fatal): {e}")
        con = duckdb.connect(str(TMP))
        con.execute("DELETE FROM meta WHERE key='last_refresh'")
        con.execute("INSERT INTO meta VALUES ('last_refresh', ?)", [time.strftime("%Y-%m-%d %H:%M")])
        n_new = con.execute("SELECT count(*) FROM updates WHERE ts = (SELECT max(ts) FROM updates)").fetchone()[0]
        con.close()
        os.replace(TMP, DB_PATH)  # atomic swap
        log(f"refresh finished in {time.time() - t0:.0f}s; new records in latest update: {n_new}")
        return 0
    except subprocess.CalledProcessError as e:
        log(f"refresh FAILED at {e.cmd[1].split('/')[-1]}: {(e.stderr or b'').decode()[-300:]} - live data unchanged")
        return 1
    except Exception as e:
        log(f"refresh FAILED: {type(e).__name__}: {e} - live data unchanged")
        return 1
    finally:
        if TMP.exists():
            TMP.unlink()
        _unlock(lock)
        lock.close()


if __name__ == "__main__":
    sys.exit(run())
