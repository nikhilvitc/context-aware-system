#!/usr/bin/env python3
"""Time /api/explain in kids mode with the hosted language model enabled.

Needs the backend on 127.0.0.1:8000. Explanations are computed locally.
Writes research/report_figures/live_latency.json
"""

from __future__ import annotations

import json
import sqlite3
import statistics
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = "http://127.0.0.1:8000"
RHYME = "baa_baa_black_sheep"


def post(path: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method="POST", headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req, timeout=60).read())


def main() -> None:
    document_id = post(f"/api/rhymes/{RHYME}/open")["document_id"]
    conn = sqlite3.connect(ROOT / "data" / "rhyme_textvqa.db")
    taps = conn.execute(
        "SELECT text, (x1 + x2) / 2, (y1 + y2) / 2 FROM ocr_tokens WHERE page_id = "
        "(SELECT page_id FROM pages WHERE rhyme_id = ? ORDER BY page_id LIMIT 1)",
        (RHYME,),
    ).fetchall()[:10]
    times, samples = [], []
    for word, x, y in taps:
        start = time.perf_counter()
        reply = post("/api/explain", {"document_id": document_id, "page": 0, "x": int(x), "y": int(y), "mode": "rhyme_kids"})
        times.append(1000 * (time.perf_counter() - start))
        samples.append({"word": word, "explanation": reply.get("explanation")})
    ordered = sorted(times)
    out = {
        "n": len(times),
        "median_ms": statistics.median(times),
        "p95_ms": ordered[int(round(0.95 * (len(ordered) - 1)))],
        "max_ms": ordered[-1],
        "samples": samples,
    }
    (Path(__file__).parent / "live_latency.json").write_text(json.dumps(out, indent=2, ensure_ascii=False))
    print(json.dumps(out, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
