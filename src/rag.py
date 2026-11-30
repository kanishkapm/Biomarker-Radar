"""Retrieval-augmented answers over the Radar's own data.

Retrieval : BM25 (pure Python, no embedding model, no downloads) over ~1,500 PubMed / trial records.
Grounding : every answer gets (a) numbered source records and (b) the model's own numbers
            (momentum, maturity, label, forecast) as structured context.
Generation: Claude if an API key is available (env ANTHROPIC_API_KEY or passed in), instructed to answer
            ONLY from the supplied context and to cite [n]. Without a key, a transparent extractive
            answer is produced from the same context, so the app never hallucinates and never breaks.
"""
import math
import os
import re
from collections import Counter

import duckdb

from config import AREA_BIO, DB_PATH

STOP = set("a an the of and or to in on for with by is are was were be been this that these those as at it its "
           "from which what how why who when where can could should would will may might do does did than then "
           "into over under about across between among their there have has had not no we our us you your".split())
TOKEN = re.compile(r"[a-z0-9][a-z0-9\-\+]*")


def tok(text):
    return [t for t in TOKEN.findall(text.lower()) if t not in STOP and len(t) > 1]


class BM25:
    def __init__(self, docs, k1=1.5, b=0.75):
        self.docs, self.k1, self.b = docs, k1, b
        self.tf = [Counter(tok(d["text"])) for d in docs]
        self.len = [sum(c.values()) for c in self.tf]
        self.avg = sum(self.len) / max(len(docs), 1)
        df = Counter(t for c in self.tf for t in c)
        n = len(docs)
        self.idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}

    def search(self, query, k=6, area_id=None, source=None):
        q = tok(query)
        scored = []
        for i, d in enumerate(self.docs):
            if (area_id and d["area_id"] != area_id) or (source and d["source"] != source):
                continue
            s = 0.0
            for t in q:
                f = self.tf[i].get(t)
                if f:
                    s += self.idf.get(t, 0) * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * self.len[i] / self.avg))
            if s > 0:
                scored.append((s, i))
        scored.sort(reverse=True)
        return [dict(self.docs[i], score=round(s, 2)) for s, i in scored[:k]]


_INDEX = None


_MTIME = None


def index():
    """BM25 index, rebuilt automatically when the database file changes (after an auto-refresh)."""
    global _INDEX, _MTIME
    mtime = DB_PATH.stat().st_mtime
    if _INDEX is None or mtime != _MTIME:
        con = duckdb.connect(str(DB_PATH), read_only=True)
        docs = con.execute("SELECT doc_id, area_id, source, ref, title, year, text FROM docs").df().to_dict("records")
        con.close()
        _INDEX, _MTIME = BM25(docs), mtime
    return _INDEX


def retrieve(query, k=6, area_id=None, source=None):
    return index().search(query, k, area_id, source)


def _structured_context(area_ids):
    con = duckdb.connect(str(DB_PATH), read_only=True)
    sc = con.execute("SELECT * FROM scores").df().set_index("area_id")
    con.close()
    lines = []
    for a in area_ids:
        if a in sc.index:
            r = sc.loc[a]
            meta = AREA_BIO.get(a, {})
            genes = ", ".join(meta.get("genes", [])[:4])
            cdx = meta.get("cdx_tier", "n/a")
            lines.append(f"- {r['name']}: label={r['label']}, momentum={r['momentum']:.0f}/100, "
                         f"maturity={r['maturity']:.0f}/100, rank {int(r['rank'])} of {len(sc)}, "
                         f"trials {int(r['trials_last5'])} (last 5y), forecast ~{r['forecast_2030']:.0f} trials/yr by 2030, "
                         f"CDx={cdx}, anchor_genes=[{genes}]")
    return "\n".join(lines)


def _sentences(text):
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if len(s.strip()) > 40]


def _extractive(question, hits):
    q = set(tok(question))
    out = []
    for n, h in enumerate(hits, 1):
        best = sorted(_sentences(h["text"]), key=lambda s: -len(q & set(tok(s))))[:1]
        if best:
            out.append(f"- {best[0]} [{n}]")
    return "\n".join(out) if out else "No relevant records found in the corpus."


SYSTEM = ("You are the analyst behind Biomarker Radar. Answer ONLY from the numbered SOURCES and the MODEL "
          "NUMBERS provided. Cite sources as [n]. If the context does not contain the answer, say so. "
          "Be concise (under 180 words), mention uncertainty, and never give clinical advice.")


# ---------------------------------------------------------------- LLM providers (Claude or xAI Grok)
GROK_BASE = os.environ.get("RADAR_GROK_BASE", "https://api.x.ai/v1")      # OpenAI-compatible endpoint
_GROK_MODEL_CACHE = {}


def _pick_key(passed):
    """Return (key, provider). A key typed in the app wins; otherwise the server's environment variables.
    Provider is read from the key prefix (xai- = Grok, sk-ant- = Claude); override with RADAR_PROVIDER."""
    key = passed or os.environ.get("XAI_API_KEY") or os.environ.get("GROK_API_KEY") or os.environ.get("ANTHROPIC_API_KEY")
    if not key:
        return None, None
    key = key.strip()
    prov = os.environ.get("RADAR_PROVIDER") or ("grok" if key.startswith("xai-") else "claude")
    return key, prov


def _why(e):
    """Short, key-free reason for an LLM failure."""
    import requests
    if isinstance(e, requests.HTTPError) and e.response is not None:
        try:
            detail = e.response.json().get("error", {})
            detail = detail.get("message", detail) if isinstance(detail, dict) else detail
        except Exception:
            detail = e.response.text
        return f"HTTP {e.response.status_code} {str(detail)[:120]}"
    return type(e).__name__


def _grok_model(key):
    """RADAR_GROK_MODEL if set; otherwise the first chat-capable 'grok' model the account can see."""
    if os.environ.get("RADAR_GROK_MODEL"):
        return os.environ["RADAR_GROK_MODEL"]
    if key not in _GROK_MODEL_CACHE:
        import requests
        ids = []
        try:
            r = requests.get(f"{GROK_BASE}/models", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            r.raise_for_status()
            ids = [m["id"] for m in r.json().get("data", [])]
        except Exception:
            pass
        ok = [i for i in ids if "grok" in i and not any(x in i for x in ("image", "imagine", "video", "embed", "vision"))]
        _GROK_MODEL_CACHE[key] = sorted(ok)[-1] if ok else "grok-4"
    return _GROK_MODEL_CACHE[key]


def _generate(provider, key, turns, user_msg):
    if provider == "grok":
        import requests
        model = _grok_model(key)
        r = requests.post(f"{GROK_BASE}/chat/completions", timeout=90,
                          headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                          json={"model": model, "temperature": 0.2, "max_tokens": 600,
                                "messages": [{"role": "system", "content": SYSTEM}] + turns +
                                            [{"role": "user", "content": user_msg}]})
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"], f"grok ({model})"
    import anthropic
    model = os.environ.get("RADAR_MODEL", "claude-sonnet-5-5")
    msg = anthropic.Anthropic(api_key=key).messages.create(
        model=model, max_tokens=600, system=SYSTEM, messages=turns + [{"role": "user", "content": user_msg}])
    return msg.content[0].text, "claude"


AGGREGATE = re.compile(r"\b(which|top|rank\w*|fastest|leading|lead|best|most|emerging|growing|established|niche|"
                       r"momentum|overall|compare|biggest|next)\b", re.I)


def _aggregate_areas(question, n=5):
    """Ranking-style questions ('which areas are emerging?') are answered from the model's scores first:
    keyword retrieval alone cannot tell which areas are emerging, the scoring model can."""
    con = duckdb.connect(str(DB_PATH), read_only=True)
    sc = con.execute("SELECT area_id, label, \"rank\" FROM scores ORDER BY \"rank\"").df()
    con.close()
    ql = question.lower()
    for lbl in ("emerging", "growing", "established", "niche"):
        if lbl in ql:
            sc = sc[sc.label.str.lower().str.startswith(lbl)]
            break
    return sc.area_id.head(n).tolist()


def answer(question, area_id=None, k=6, api_key=None, history=None):
    """`history`: earlier turns [{role, content}, ...] so follow-ups like 'and its forecast?' make sense."""
    history = history or []
    search_q = question
    prev_user = [m["content"] for m in history if m["role"] == "user"]
    if prev_user and len(tok(question)) < 5:      # short follow-up: borrow context from the last question
        search_q = f"{prev_user[-1]} {question}"
    if area_id is None and AGGREGATE.search(search_q):
        areas = _aggregate_areas(search_q)
        per = max(1, k // max(len(areas), 1))
        hits = [h for a in areas for h in retrieve(search_q, k=per, area_id=a)][:k]
    else:
        hits = retrieve(search_q, k=k, area_id=area_id)
        areas = [area_id] if area_id else list(dict.fromkeys(h["area_id"] for h in hits))[:3]
    struct = _structured_context(areas)
    mode, text = "extractive", None
    key, provider = _pick_key(api_key)
    if key and hits:
        ctx = "\n\n".join(f"[{n}] ({h['ref']}, {h['year']}) {h['text'][:900]}" for n, h in enumerate(hits, 1))
        turns = [{"role": m["role"], "content": m["content"][:700]} for m in history[-4:]]
        while turns and turns[0]["role"] != "user":   # chat APIs need the first turn to be the user's
            turns.pop(0)
        user_msg = f"MODEL NUMBERS:\n{struct}\n\nSOURCES:\n{ctx}\n\nQUESTION: {question}"
        try:
            text, mode = _generate(provider, key, turns, user_msg)
        except Exception as e:  # network / key / model errors -> fall back and tell the user why
            text, mode = None, f"extractive (LLM unavailable: {_why(e)})"
    if text is None:
        text = (f"**Model numbers**\n{struct}\n\n**Most relevant evidence**\n{_extractive(question, hits)}"
                if struct else _extractive(question, hits))
    return {"answer": text, "mode": mode, "sources": hits}
