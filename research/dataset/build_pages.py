#!/usr/bin/env python3
"""Compose picture-book pages: real public-domain art + rhyme text + tap targets."""

from __future__ import annotations

import argparse
import colorsys
import hashlib
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from research.dataset.db import DEFAULT_DB, init_db, insert_page
from research.dataset.public_rhymes import PUBLIC_RHYMES

PAGE_W = 768
PAGE_H = 1024
PAGES_DIR = ROOT / "data" / "pages"
ASSETS_DIR = ROOT / "data" / "rhyme_assets"

# Illustration band (below title bar)
ILLUST_TOP = 78
ILLUST_BOTTOM = 520
TEXT_TOP = 540


def _font(size: int) -> ImageFont.ImageFont:
    for name in (
        "/System/Library/Fonts/Supplemental/Georgia Bold.ttf",
        "/System/Library/Fonts/Supplemental/Georgia.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/Library/Fonts/Arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        path = Path(name)
        if path.exists():
            return ImageFont.truetype(str(path), size=size)
    return ImageFont.load_default()


def _palette(seed: str):
    digest = hashlib.md5(seed.encode()).hexdigest()
    hue = int(digest[:2], 16) / 255.0
    bg = tuple(int(c * 255) for c in colorsys.hsv_to_rgb(hue, 0.12, 0.97))
    accent = tuple(int(c * 255) for c in colorsys.hsv_to_rgb((hue + 0.35) % 1.0, 0.45, 0.7))
    ink = (36, 32, 40)
    return bg, accent, ink


def _find_asset(rhyme_id: str) -> Path | None:
    base = rhyme_id.split("_v")[0]
    for stem in (rhyme_id, base):
        for ext in (".jpg", ".jpeg", ".png", ".webp"):
            path = ASSETS_DIR / f"{stem}{ext}"
            if path.exists() and path.stat().st_size > 2000:
                return path
    return None


def _paste_illustration(
    page: Image.Image,
    asset: Path,
    variant: int = 0,
) -> None:
    """Fit real art into the illustration band with a soft border."""
    art = Image.open(asset).convert("RGB")
    # Slight per-variant crop/brightness so multi-page variants differ
    if variant:
        enhancer = ImageEnhance.Color(art)
        art = enhancer.enhance(1.0 + 0.04 * (variant % 3))
        w, h = art.size
        shift = (variant * 7) % 20
        art = art.crop((shift, shift, w - shift, h - shift))

    band_h = ILLUST_BOTTOM - ILLUST_TOP
    band = Image.new("RGB", (PAGE_W - 48, band_h), (245, 245, 245))
    fitted = ImageOps.contain(art, (band.width - 8, band.height - 8))
    ox = (band.width - fitted.width) // 2
    oy = (band.height - fitted.height) // 2
    band.paste(fitted, (ox, oy))
    page.paste(band, (24, ILLUST_TOP))
    draw = ImageDraw.Draw(page)
    draw.rectangle(
        [24, ILLUST_TOP, 24 + band.width, ILLUST_TOP + band.height],
        outline=(60, 60, 60),
        width=2,
    )


def _fallback_illustration(
    draw: ImageDraw.ImageDraw,
    objects: list[dict],
    accent: tuple[int, int, int],
) -> None:
    """Only used when no real asset exists."""
    region = (40, ILLUST_TOP + 10, PAGE_W - 40, ILLUST_BOTTOM - 10)
    draw.rectangle(list(region), fill=(255, 255, 255), outline=(80, 80, 80), width=2)
    n = max(1, len(objects))
    gap = (region[2] - region[0]) // n
    for i, obj in enumerate(objects):
        cx = region[0] + gap * i + gap // 2
        cy = (region[1] + region[3]) // 2
        size = 56 + (i % 3) * 10
        box = [cx - size, cy - size, cx + size, cy + size]
        draw.rounded_rectangle(box, radius=18, fill=accent, outline=(40, 40, 40), width=2)
        draw.text((cx - size + 6, cy + size - 24), obj["label"], fill=(20, 20, 20), font=_font(16))


def _object_hitboxes(objects: list[dict]) -> list[dict]:
    """Divide illustration band into tap zones (L→R) over the real art."""
    placed: list[dict] = []
    left, right = 32, PAGE_W - 32
    top, bottom = ILLUST_TOP + 12, ILLUST_BOTTOM - 12
    n = max(1, len(objects))
    width = (right - left) / n
    for i, obj in enumerate(objects):
        x1 = left + i * width + 4
        x2 = left + (i + 1) * width - 4
        placed.append(
            {
                "label": obj["label"],
                "x1": float(x1),
                "y1": float(top),
                "x2": float(x2),
                "y2": float(bottom),
                "attributes": {"category": obj.get("category", "object")},
                "relation_hint": obj.get("relation_hint"),
            }
        )
    return placed


def _layout_tokens(
    draw: ImageDraw.ImageDraw,
    lines: list[str],
    ink: tuple[int, int, int],
) -> list[dict]:
    font = _font(30)
    tokens: list[dict] = []
    y = TEXT_TOP
    token_index = 0
    for line_index, line in enumerate(lines):
        x = 48
        for word in line.split():
            bbox = draw.textbbox((x, y), word, font=font)
            # wrap if needed
            if bbox[2] > PAGE_W - 40:
                y += 48
                x = 48
                bbox = draw.textbbox((x, y), word, font=font)
            draw.text((x, y), word, fill=ink, font=font)
            tokens.append(
                {
                    "token_index": token_index,
                    "text": word.strip(",.;:!?"),
                    "raw": word,
                    "x1": float(bbox[0]),
                    "y1": float(bbox[1]),
                    "x2": float(bbox[2]),
                    "y2": float(bbox[3]),
                    "confidence": 1.0,
                    "line_index": line_index,
                }
            )
            token_index += 1
            x = bbox[2] + 14
        y += 48
    return tokens


def render_page(rhyme: dict, out_path: Path, variant: int = 0) -> tuple[list[dict], list[dict]]:
    base_id = rhyme["rhyme_id"].split("_v")[0]
    bg, accent, ink = _palette(base_id)
    image = Image.new("RGB", (PAGE_W, PAGE_H), bg)
    draw = ImageDraw.Draw(image)

    # Title bar
    draw.rectangle([0, 0, PAGE_W, 70], fill=(255, 250, 235))
    draw.text((36, 14), rhyme["title"], fill=ink, font=_font(36))

    asset = _find_asset(base_id)
    if asset:
        _paste_illustration(image, asset, variant=variant)
        draw = ImageDraw.Draw(image)  # refresh after paste
    else:
        _fallback_illustration(draw, rhyme["objects"], accent)

    # Hitboxes only — UI draws dashed overlays; keep the plate clean
    objects = _object_hitboxes(rhyme["objects"])
    tokens = _layout_tokens(draw, rhyme["lines"], ink)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    image.save(out_path, format="PNG")
    return tokens, objects


def assign_split(index: int, total: int) -> str:
    ratio = index / max(total, 1)
    if ratio < 0.70:
        return "train"
    if ratio < 0.85:
        return "val"
    return "test"


def build(db_path: Path = DEFAULT_DB, pages_dir: Path = PAGES_DIR) -> int:
    conn = init_db(db_path)
    pages_dir.mkdir(parents=True, exist_ok=True)
    meta_cache: dict[str, dict] = {}

    variants_per_rhyme = 3
    total_slots = len(PUBLIC_RHYMES) * variants_per_rhyme
    slot = 0
    missing = []
    for rhyme in PUBLIC_RHYMES:
        if not _find_asset(rhyme["rhyme_id"]):
            missing.append(rhyme["rhyme_id"])
        for page_index in range(variants_per_rhyme):
            variant = dict(rhyme)
            variant["rhyme_id"] = f"{rhyme['rhyme_id']}_v{page_index}"
            page_id = f"{rhyme['rhyme_id']}_{page_index}"
            rel_path = f"pages/{page_id}.png"
            abs_path = pages_dir / f"{page_id}.png"
            tokens, objects = render_page(variant, abs_path, variant=page_index)
            split = assign_split(slot, total_slots)
            insert_page(
                conn,
                page_id=page_id,
                rhyme_id=rhyme["rhyme_id"],
                page_index=page_index,
                image_path=rel_path,
                width=PAGE_W,
                height=PAGE_H,
                split=split,
                illustration_prompt=", ".join(o["label"] for o in rhyme["objects"]),
            )
            meta_cache[page_id] = {"tokens": tokens, "objects": objects}
            slot += 1

    conn.commit()
    (pages_dir / "_layout_gt.json").write_text(json.dumps(meta_cache, indent=2), encoding="utf-8")
    n = conn.execute("SELECT COUNT(*) AS n FROM pages").fetchone()["n"]
    conn.close()
    if missing:
        print(
            "WARNING: no real art for:",
            ", ".join(missing),
            "(used placeholder shapes). Run: python research/dataset/fetch_illustrations.py",
        )
    else:
        print("All rhymes use real illustration assets.")
    return int(n)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--pages-dir", type=Path, default=PAGES_DIR)
    args = parser.parse_args()
    n = build(args.db, args.pages_dir)
    print(f"Built {n} pages under {args.pages_dir}")


if __name__ == "__main__":
    main()
