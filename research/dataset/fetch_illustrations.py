#!/usr/bin/env python3
"""Download public-domain nursery-rhyme illustrations into data/rhyme_assets/.

Primary sources: Wikimedia Commons Denslow / Mother Goose plates (PD-US).
Local files already present are kept (so you can drop your own art too).
"""

from __future__ import annotations

import argparse
import json
import ssl
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "data" / "rhyme_assets"

UA = {"User-Agent": "Tap2ExplainRhymeBot/1.0 (educational; research; contact: local)"}

# Verified Commons File: titles (spaces OK — quoted in URL).
COMMONS_CANDIDATES: dict[str, list[str]] = {
    "humpty_dumpty": [
        "Humpty Dumpty 1 - WW Denslow - Project Gutenberg etext 18546.jpg",
        "Denslow's Humpty Dumpty 1904.jpg",
        "Denslow-PictureBooks-1903-Humpty Dumpty-01.jpg",
    ],
    "jack_and_jill": [
        "Jack and Jill 1 - WW Denslow - Project Gutenberg etext 18546.jpg",
        "Jack and Jill 2 - WW Denslow - Project Gutenberg etext 18546.jpg",
        "Denslow-Mother Goose-080&081-Jack and Jill went up the hill.jpg",
    ],
    "twinkle_twinkle": [
        "Night sky with stars.jpg",
        "Twinkle Twinkle Little Star.jpg",
    ],
    "baa_baa_black_sheep": [
        "Baa, Baa, Black Sheep 1 - WW Denslow - Project Gutenberg etext 18546.jpg",
        "Baa, Baa, Black Sheep 2 - WW Denslow - Project Gutenberg etext 18546.jpg",
        "Denslow-Mother Goose-024&025-Baa, Baa Black Sheep.jpg",
    ],
    "mary_had_a_little_lamb": [
        "Mary had a little lamb 1 - WW Denslow - Project Gutenberg etext 18546.jpg",
        "Mary had a little lamb 2 - WW Denslow - Project Gutenberg etext 18546.jpg",
        "Denslow-PictureBooks-1903-Mary Had a Little Lamb-01.jpg",
    ],
    "hey_diddle_diddle": [
        "Hey Diddle Diddle 1 - WW Denslow - Project Gutenberg etext 18546.jpg",
        "Hey Diddle Diddle 2 - WW Denslow - Project Gutenberg etext 18546.jpg",
        "Denslow-Mother Goose-084&085-Hey! Diddle, Diddle, the Cat and the Fiddle.jpg",
    ],
    "itsy_bitsy_spider": [
        "The itsy bitsy spider went up the water spout.jpg",
        "Itsy Bitsy Spider.jpg",
    ],
    "row_your_boat": [
        "28 Row Row Row Your Boat.png",
        "Children play Row, Row, Row Your Boat.jpg",
        "Rowing boat.jpg",
    ],
    "hickory_dickory_dock": [
        "Hickety Dickety Dock 1 - WW Denslow - Project Gutenberg etext 18546.jpg",
        "Hickety Dickety Dock 2 - WW Denslow - Project Gutenberg etext 18546.jpg",
    ],
    "little_miss_muffet": [
        "Little Miss Muffet 1 - WW Denslow - Project Gutenberg etext 18546.jpg",
        "Little Miss Muffet 2 - WW Denslow - Project Gutenberg etext 18546.jpg",
    ],
    "old_macdonald": [
        "Farmyard.jpg",
        "Barn and silo.jpg",
    ],
    "five_little_monkeys": [
        "Japanese Macaques grooming.jpg",
        "Barbary macaque.jpg",
    ],
}


def _ctx() -> ssl.SSLContext:
    return ssl.create_default_context()


def _url(filename: str, width: int = 1200) -> str:
    return (
        "https://commons.wikimedia.org/wiki/Special:FilePath/"
        f"{urllib.parse.quote(filename)}?width={width}"
    )


def _api_search(query: str, limit: int = 4) -> list[str]:
    params = urllib.parse.urlencode(
        {
            "action": "query",
            "format": "json",
            "list": "search",
            "srsearch": query,
            "srnamespace": 6,
            "srlimit": limit,
        }
    )
    url = f"https://commons.wikimedia.org/w/api.php?{params}"
    req = urllib.request.Request(url, headers=UA)
    try:
        with urllib.request.urlopen(req, context=_ctx(), timeout=30) as resp:
            data = json.loads(resp.read().decode())
        return [
            h["title"].replace("File:", "")
            for h in data.get("query", {}).get("search", [])
            if h["title"].lower().endswith((".jpg", ".jpeg", ".png", ".webp"))
        ]
    except Exception as exc:
        print(f"  search fail ({query}): {exc}")
        return []


def _download(url: str, dest: Path, timeout: int = 60) -> bool:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers=UA)
    try:
        with urllib.request.urlopen(req, context=_ctx(), timeout=timeout) as resp:
            data = resp.read()
            ctype = (resp.headers.get("Content-Type") or "").lower()
        if len(data) < 4000:
            return False
        if "html" in ctype or data[:20].lstrip().startswith(b"<!DOCTYPE"):
            return False
        if not (data[:3] == b"\xff\xd8\xff" or data[:8] == b"\x89PNG\r\n\x1a\n" or data[:4] == b"RIFF"):
            # Accept jpeg/png/webp magic; otherwise likely HTML error
            if b"<html" in data[:200].lower():
                return False
        dest.write_bytes(data)
        return True
    except Exception as exc:
        print(f"  fail {url}: {exc}")
        return False


def fetch_one(rhyme_id: str, force: bool = False) -> Path | None:
    dest = ASSETS / f"{rhyme_id}.jpg"
    if dest.exists() and dest.stat().st_size > 4000 and not force:
        # Re-fetch weak/random placeholders when force, else keep
        print(f"keep {dest.name} ({dest.stat().st_size} bytes)")
        return dest

    names = list(COMMONS_CANDIDATES.get(rhyme_id, []))
    # Extra API search as last resort
    search_q = {
        "humpty_dumpty": "Humpty Dumpty Denslow jpg",
        "jack_and_jill": "Jack and Jill Denslow jpg",
        "twinkle_twinkle": "Twinkle Twinkle Denslow Mother Goose",
        "baa_baa_black_sheep": "Baa Baa Black Sheep Denslow jpg",
        "mary_had_a_little_lamb": "Mary had a little lamb Denslow jpg",
        "hey_diddle_diddle": "Hey Diddle Diddle Denslow jpg",
        "itsy_bitsy_spider": "itsy bitsy spider water spout",
        "row_your_boat": "Row Row Row Your Boat illustration",
        "hickory_dickory_dock": "Hickety Dickety Dock Denslow",
        "little_miss_muffet": "Little Miss Muffet Denslow jpg",
        "old_macdonald": "Old MacDonald farm illustration",
        "five_little_monkeys": "five little monkeys bed illustration",
    }.get(rhyme_id)
    if search_q:
        time.sleep(0.4)
        for hit in _api_search(search_q):
            if hit not in names:
                names.append(hit)

    for name in names:
        print(f"fetch {rhyme_id} ← {name}")
        if _download(_url(name), dest):
            # Normalize extension: keep .jpg path even for png bytes (PIL opens either)
            print(f"  ok {dest} ({dest.stat().st_size} bytes)")
            return dest
        time.sleep(0.3)

    print(f"  WARN: no illustration for {rhyme_id}")
    return None


def fetch_all(force: bool = False) -> dict[str, Path]:
    out: dict[str, Path] = {}
    for rhyme_id in COMMONS_CANDIDATES:
        path = fetch_one(rhyme_id, force=force)
        if path:
            out[rhyme_id] = path
        time.sleep(0.35)
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--force", action="store_true", help="Re-download even if file exists")
    args = parser.parse_args()
    got = fetch_all(force=args.force)
    print(f"Downloaded/kept {len(got)} / {len(COMMONS_CANDIDATES)} illustrations → {ASSETS}")


if __name__ == "__main__":
    main()
