#!/usr/bin/env python3
"""Generate the BCSE497J report figures for Tap2Explain / RhymeTextVQA.

Diagrams are drawn as SVG and rasterised with headless Chrome (Playwright);
heatmaps and charts use matplotlib. Every figure is built from this
repository's own data (data/pages, data/exports, research checkpoints) so the
report contains no third-party artwork.

    python research/report_figures/make_figures.py [--ablations results.json]
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

# Module colours (validated categorical slots 1-3) and neutrals.
TSS, TSS_T = "#2a78d6", "#e4eefb"
SCP, SCP_T = "#eb6834", "#fde9df"
VA, VA_T, VA_INK = "#1baf7a", "#ddf3ea", "#0d7351"
INK, INK2, MUTED = "#1d1d1b", "#52514e", "#8a8a85"
BOX, BOX_S = "#f4f4f1", "#9a9993"
FONT = "Helvetica Neue, Helvetica, Arial, sans-serif"


# ---------------------------------------------------------------- SVG helpers
def esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def rect(x, y, w, h, fill=BOX, stroke=BOX_S, rx=8, sw=1.6, dash=None):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" '
            f'fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')


def text(x, y, s, size=18, anchor="middle", weight=400, fill=INK, italic=False, rotate=None):
    st = ' font-style="italic"' if italic else ""
    rot = f' transform="rotate({rotate} {x} {y})"' if rotate is not None else ""
    return (f'<text x="{x}" y="{y}" font-size="{size}" text-anchor="{anchor}" '
            f'font-weight="{weight}" fill="{fill}"{st}{rot}>{esc(s)}</text>')


def lines(x, y, rows, size=18, gap=None, **kw):
    gap = gap or size * 1.3
    return "".join(text(x, y + i * gap, r, size=size, **kw) for i, r in enumerate(rows))


def arrow(x1, y1, x2, y2, color=INK2, sw=1.8, dash=None):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    return (f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" '
            f'stroke-width="{sw}" marker-end="url(#ah)"{d}/>')


def path(d, color=INK2, sw=1.8, head=True, dash=None):
    m = ' marker-end="url(#ah)"' if head else ""
    da = f' stroke-dasharray="{dash}"' if dash else ""
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{sw}"{m}{da}/>'


def svg(w, h, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" '
            f'viewBox="0 0 {w} {h}" font-family="{FONT}">'
            '<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" '
            'markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
            f'<path d="M0,0 L10,5 L0,10 z" fill="{INK2}"/></marker></defs>'
            f'<rect width="{w}" height="{h}" fill="#ffffff"/>{body}</svg>')


def page_thumb(name: str, crop=(0, 120, 768, 660)) -> tuple[str, tuple]:
    from PIL import Image

    im = Image.open(ROOT / "data" / "pages" / f"{name}.png").convert("RGB").crop(crop)
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode(), im.size


def layout(name: str) -> dict:
    return json.loads((ROOT / "data" / "pages" / "_layout_gt.json").read_text())[name]


def render_svgs(figs: dict[str, str]) -> None:
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(device_scale_factor=3)
        for name, markup in figs.items():
            page.set_content(f"<html><body style='margin:0;background:#fff'>{markup}</body></html>")
            page.locator("svg").first.screenshot(path=str(OUT / f"{name}.png"))
            print("wrote", name)
        browser.close()


# ------------------------------------------------------------------ figures
def fig_overview() -> str:
    """Fig 1.1 - what happens when a child taps a word."""
    uri, (iw, ih) = page_thumb("baa_baa_black_sheep_0")
    sc = 300 / iw
    b = []
    cols = [(20, "1  Tap a word or picture"), (420, "2  Find related context"), (840, "3  Explain it for a child")]
    for x, title in cols:
        b.append(rect(x, 20, 360, 330, fill="#fafaf8", stroke=BOX_S, rx=12))
        b.append(text(x + 20, 54, title, size=21, anchor="start", weight=700))
    # panel 1: real page + tap marker on "sheep" (bbox 345,436,453,468)
    b.append(f'<image href="{uri}" x="50" y="76" width="300" height="{ih * sc:.0f}"/>')
    tx, ty = 50 + 399 * sc, 76 + (452 - 120) * sc
    b.append(rect(50 + 345 * sc, 76 + (436 - 120) * sc, 108 * sc, 32 * sc, fill="none", stroke=SCP, rx=2, sw=2.4))
    b.append(f'<circle cx="{tx}" cy="{ty}" r="13" fill="none" stroke="{INK}" stroke-width="2.2"/>')
    b.append(f'<circle cx="{tx}" cy="{ty}" r="4" fill="{INK}"/>')
    b.append(text(200, 326, "Tap on “sheep” → (x, y) in page pixels", size=16, fill=INK2))
    # panel 2: three relation cues + ranked neighbours (real scores from the app)
    cues = [(TSS, TSS_T, TSS, "TSS", "same verse line"), (SCP, SCP_T, SCP, "SCP", "close on the page"),
            (VA, VA_T, VA_INK, "VA", "similar print colour")]
    for i, (c, t, ink, code, desc) in enumerate(cues):
        y = 78 + i * 46
        b.append(rect(440, y, 70, 34, fill=t, stroke=c, rx=17, sw=2))
        b.append(text(475, y + 23, code, size=17, weight=700, fill=ink))
        b.append(text(524, y + 23, desc, size=17, anchor="start", fill=INK))
    b.append(text(440, 236, "Top neighbours of “sheep”", size=16, anchor="start", fill=INK2, weight=700))
    for i, (w, s) in enumerate([("black", "0.92"), ("baa", "0.90"), ("Baa", "0.87"), ("wool", "0.75")]):
        y = 252 + i * 22
        b.append(text(452, y + 14, f"{i + 1}.  {w}", size=16, anchor="start"))
        b.append(text(760, y + 14, f"combined {s}", size=15, anchor="end", fill=INK2))
    # panel 3: explanation bubble (fallback text produced by the running app)
    b.append(rect(862, 84, 316, 140, fill="#fff7e6", stroke="#d7b46a", rx=16, sw=1.6))
    b.append(lines(882, 116, ["In Baa Baa Black Sheep, the word", "“sheep” is part of the rhyme. Say", "it out loud and look at the picture", "to understand the story."], size=17, anchor="start"))
    b.append(text(1020, 296, "Model when available; offline", size=15, fill=INK2))
    b.append(text(1020, 316, "template otherwise (shown here)", size=15, fill=INK2))
    b.append(arrow(382, 185, 416, 185))
    b.append(arrow(782, 185, 836, 185))
    # offline band
    b.append(rect(20, 372, 1180, 52, fill="#f1f1ee", stroke=BOX_S, rx=10, dash="6 5"))
    b.append(text(610, 404, "Offline research track:  RhymeTextVQA dataset  →  RhymeSLA model with TSS / SCP / VA ablations  →  VQA accuracy and ANLS", size=17, fill=INK2))
    return svg(1220, 440, "".join(b))


def fig_pipeline() -> str:
    """Fig 3.1 - RhymeSLA model pipeline (mirrors research/sla/model.py)."""
    uri, (iw, ih) = page_thumb("baa_baa_black_sheep_0")
    W, H = 1500, 640
    b = []
    for x in (360, 800):
        b.append(f'<line x1="{x}" y1="16" x2="{x}" y2="{H - 16}" stroke="{MUTED}" stroke-width="1.4" stroke-dasharray="6 6"/>')
    b.append(text(180, 40, "(a) Rhyme page and question", size=21, weight=700))
    b.append(text(580, 40, "(b) Uni-modal encoding", size=21, weight=700))
    b.append(text(1150, 40, "(c) Relation-aware fusion and prediction", size=21, weight=700))

    # (a) page with OCR boxes coloured by verse line, objects dashed
    sc = 320 / iw
    ox, oy = 20, 64
    b.append(f'<image href="{uri}" x="{ox}" y="{oy}" width="320" height="{ih * sc:.0f}"/>')
    lay = layout("baa_baa_black_sheep_0")
    line_col = [TSS, SCP, VA, "#6250d6"]
    for t in lay["tokens"]:
        x1, y1 = ox + t["x1"] * sc, oy + (t["y1"] - 120) * sc
        b.append(rect(x1, y1, (t["x2"] - t["x1"]) * sc, (t["y2"] - t["y1"]) * sc, fill="none",
                      stroke=line_col[t["line_index"]], rx=1, sw=1.6))
    for li in range(4):
        b.append(text(ox + 14, oy + (452 + 54 * li - 120) * sc + 5, f"ℓ{li}", size=13, weight=700, fill=line_col[li]))
    for o in lay["objects"]:
        b.append(rect(ox + o["x1"] * sc, oy + (o["y1"] - 120) * sc, (o["x2"] - o["x1"]) * sc,
                      (o["y2"] - o["y1"]) * sc, fill="none", stroke=INK, rx=2, sw=1.6, dash="5 4"))
    qy = oy + ih * sc + 34
    b.append(text(20, qy, "Question:", size=18, anchor="start", weight=700, fill=TSS))
    b.append(lines(20, qy + 26, ["What is the first word of the", "second line?"], size=18, anchor="start", italic=True))
    b.append(text(20, qy + 90, "Ground truth: “Have”", size=17, anchor="start", fill=INK2))
    b.append(text(20, qy + 118, "solid boxes = OCR tokens (colour = verse", size=14, anchor="start", fill=INK2))
    b.append(text(20, qy + 136, "line ℓ); dashed = illustration objects", size=14, anchor="start", fill=INK2))

    # (b) three input streams
    def chips(x, y, words, stroke, fill):
        out, cx = [], x
        for w in words:
            wd = 13 + 9.2 * len(w)
            out.append(rect(cx, y, wd, 30, fill=fill, stroke=stroke, rx=5, sw=1.4))
            out.append(text(cx + wd / 2, y + 21, w, size=15))
            cx += wd + 6
        return "".join(out), cx

    b.append(text(380, 84, "Question tokens", size=17, anchor="start", weight=700))
    c, _ = chips(380, 96, ["What", "is", "the", "first", "…", "line", "?"], BOX_S, "#ffffff")
    b.append(c)
    b.append(rect(380, 138, 400, 40, fill=BOX))
    b.append(text(580, 164, "word embedding  →  mean-pool  →  q", size=16))

    b.append(text(380, 214, "OCR tokens (text, box, line ℓ, 16×16 crop)", size=17, anchor="start", weight=700))
    c, _ = chips(380, 226, ["Baa", "baa", "black", "sheep", "Have", "you", "…"], TSS, TSS_T)
    b.append(c)
    for i, (lab, sub) in enumerate([("E(word)", "shared table"), ("W_b · box", "x₁y₁x₂y₂ / W,H"), ("W_p · crop", "16×16×3 RGB")]):
        x = 380 + i * 136
        b.append(rect(x, 270, 128, 54, fill=BOX))
        b.append(text(x + 64, 292, lab, size=16, weight=700))
        b.append(text(x + 64, 313, sub, size=13, fill=INK2))
    b.append(rect(380, 340, 400, 42, fill="#ffffff", stroke=INK2, rx=6))
    b.append(text(580, 367, "xᵢ = E(wᵢ) + 0.25·W_b bᵢ + 0.15·W_p pᵢ", size=17, weight=700))

    b.append(text(380, 420, "Object labels", size=17, anchor="start", weight=700))
    c, _ = chips(380, 432, ["sheep", "bag"], INK, "#ffffff")
    b.append(c)
    b.append(rect(380, 474, 400, 40, fill=BOX))
    b.append(text(580, 500, "same word embedding  →  oⱼ", size=16))
    b.append(text(580, 556, "d_model = 256 for every stream", size=15, fill=INK2))
    b.append(text(580, 576, "padded to ≤ 64 OCR tokens · ≤ 16 objects per page", size=15, fill=INK2))

    # (c) relation-aware fusion
    yq, yo, yb = 158, 361, 494
    b.append(arrow(782, yq, 1150, yq))                        # q straight to fusion
    b.append(path(f"M782,{yb} L1150,{yb}", head=False))      # objects straight to fusion
    # SCP + VA bias block
    b.append(rect(822, 196, 150, 70, fill=SCP_T, stroke=SCP, sw=2))
    b.append(text(897, 224, "SCP", size=19, weight=700, fill=SCP))
    b.append(text(897, 248, "distance bins", size=14))
    b.append(rect(822, 278, 150, 70, fill=VA_T, stroke=VA, sw=2))
    b.append(text(897, 306, "VA", size=19, weight=700, fill=VA_INK))
    b.append(text(897, 330, "RGB-KL affinity", size=14))
    b.append(rect(1000, 196, 124, 230, fill="#ffffff", stroke=INK2, sw=1.6))
    b.append(lines(1062, 262, ["relation-", "aware", "attention", "(+ residual)"], size=15))
    b.append(text(1062, 386, "bias added", size=13, fill=INK2))
    b.append(text(1062, 403, "to logits", size=13, fill=INK2))
    b.append(arrow(972, 231, 998, 231))
    b.append(arrow(972, 313, 998, 313))
    b.append(path(f"M782,{yo} L998,{yo}"))
    # TSS block
    b.append(rect(1150, 196, 74, 250, fill=TSS_T, stroke=TSS, sw=2))
    b.append(text(1187, 321, "TSS  ⟨ctx⟩ + verse prior", size=17, weight=700, fill=TSS, rotate=-90))
    b.append(arrow(1124, yo, 1148, yo))
    # fusion + classifier (question and object streams bypass the OCR modules)
    b.append(rect(1250, 96, 96, 460, fill=BOX, stroke=INK2, sw=1.6))
    b.append(text(1298, 326, "question-guided pooling + 2-layer Transformer encoder", size=16, weight=700, rotate=-90))
    b.append(path(f"M1150,{yq} L1248,{yq}"))
    b.append(arrow(1224, yo, 1248, yo))
    b.append(path(f"M1150,{yb} L1248,{yb}"))
    b.append(rect(1370, 96, 56, 460, fill="#ffffff", stroke=INK2, sw=1.6))
    b.append(text(1398, 326, "concat [q, OCR, obj, seq]  →  MLP", size=16, weight=700, rotate=-90))
    b.append(arrow(1346, 326, 1368, 326))
    b.append(arrow(1426, 326, 1448, 326))
    b.append(text(1474, 326, "Answer: “Have”", size=19, weight=700, rotate=-90))
    # legend for our contribution
    b.append(rect(822, 572, 660, 60, fill="#fafaf8", stroke=BOX_S, rx=8))
    b.append(text(838, 597, "Rhyme-specific changes vs. SLA [1]: verse-line prior inside TSS,", size=15, anchor="start", fill=INK))
    b.append(text(838, 619, "object-label stream, closed-vocabulary classifier instead of a T5 decoder", size=15, anchor="start", fill=INK))
    return svg(W, H, "".join(b))


def fig_tss() -> str:
    """Fig 3.2 - verse-line-aware TSS (mirrors TSSModule.forward)."""
    toks = ["Baa", "baa", "black", "sheep", "Have", "you", "any", "wool"]
    line = [0, 0, 0, 0, 1, 1, 1, 1]
    same = [0] + [int(line[i] == line[i - 1]) for i in range(1, len(line))]
    W, H = 1500, 600
    b = []
    b.append(text(30, 40, "Input: OCR features xᵢ in reading order, with verse-line index ℓᵢ from the page layout", size=19, anchor="start", weight=700))
    step = 86
    x0 = 40
    for i, (t, l) in enumerate(zip(toks, line)):
        x = x0 + i * 2 * step
        b.append(rect(x, 64, 132, 40, fill="#ffffff", stroke=INK2, rx=6))
        b.append(text(x + 66, 90, t, size=18, weight=700))
        b.append(text(x + 66, 128, f"ℓ = {l}", size=16, fill=TSS if l == 0 else SCP, weight=700))
    b.append(f'<line x1="{x0 + 8 * step - 20}" y1="58" x2="{x0 + 8 * step - 20}" y2="140" stroke="{MUTED}" stroke-width="2" stroke-dasharray="5 5"/>')
    b.append(text(x0 + 8 * step - 20, 156, "line break", size=14, fill=MUTED))

    b.append(text(30, 206, "Output: 2N interleaved sequence  x₀ c₀ x₁ c₁ … — one ⟨context⟩ slot cᵢ after every token", size=19, anchor="start", weight=700))
    yb = 232
    for i in range(len(toks)):
        xt = x0 + i * 2 * step
        xc = xt + step
        b.append(rect(xt, yb, 70, 46, fill=BOX, stroke=INK2, rx=6))
        b.append(text(xt + 35, yb + 30, f"x{i}", size=18, weight=700))
        if same[i]:
            b.append(rect(xc, yb, 70, 46, fill=TSS_T, stroke=TSS, rx=6, sw=2.2))
            b.append(text(xc + 35, yb + 30, f"c{i}", size=18, weight=700, fill=TSS))
            b.append(path(f"M{xt + 35},{yb + 48} C{xt + 35},{yb + 92} {xc + 35},{yb + 92} {xc + 35},{yb + 50}", color=TSS, sw=1.8))
        else:
            b.append(rect(xc, yb, 70, 46, fill="#ffffff", stroke=MUTED, rx=6, sw=1.6, dash="5 4"))
            b.append(text(xc + 35, yb + 30, f"c{i}", size=18, fill=INK2))
        b.append(text(xc + 35, yb + 122, f"s{i} = {same[i]}", size=16, fill=TSS if same[i] else INK2, weight=700 if same[i] else 400))
    b.append(text(30, yb + 122, "sᵢ", size=16, anchor="start", fill=INK2))

    # formula + legend
    fy = 410
    b.append(rect(30, fy, 760, 168, fill="#fafaf8", stroke=BOX_S, rx=10))
    b.append(text(52, fy + 40, "cᵢ = c + sᵢ · λ · xᵢ ,     sᵢ = 1 if ℓᵢ = ℓᵢ₋₁ else 0", size=21, anchor="start", weight=700))
    b.append(text(52, fy + 78, "c ∈ ℝ²⁵⁶ : learnable ⟨context⟩ vector (initialised from N(0, 0.02²))", size=17, anchor="start"))
    b.append(text(52, fy + 106, "λ : learnable scalar line_bias (initialised to 0.5)", size=17, anchor="start"))
    b.append(text(52, fy + 134, "padding mask is repeated per slot, so length N → 2N", size=17, anchor="start"))
    b.append(text(52, fy + 158, "(research/sla/modules.py, TSSModule)", size=14, anchor="start", fill=INK2))
    lx = 820
    b.append(rect(lx, fy, 650, 168, fill="#fafaf8", stroke=BOX_S, rx=10))
    b.append(rect(lx + 22, fy + 22, 46, 32, fill=TSS_T, stroke=TSS, rx=5, sw=2.2))
    b.append(lines(lx + 82, fy + 36, ["linked slot: same verse line, carries λ·xᵢ so the", "couplet stays connected"], size=16, anchor="start", gap=20))
    b.append(rect(lx + 22, fy + 88, 46, 32, fill="#ffffff", stroke=MUTED, rx=5, sw=1.6, dash="5 4"))
    b.append(lines(lx + 82, fy + 102, ["separator slot: first token or new verse line,", "plain ⟨context⟩ vector only"], size=16, anchor="start", gap=20))
    b.append(text(lx + 22, fy + 156, "SLA [1] learns separators from data alone; here the page layout supplies ℓ.", size=15, anchor="start", fill=INK2))
    return svg(W, H, "".join(b))


def fig_architecture() -> str:
    """Fig 4.1 - deployed system and offline research pipeline."""
    W, H = 1500, 760
    b = []

    def panel(x, y, w, h, title, sub=None):
        out = rect(x, y, w, h, fill="#fafaf8", stroke=BOX_S, rx=12)
        out += text(x + 18, y + 32, title, size=20, anchor="start", weight=700)
        if sub:
            out += text(x + 18, y + 54, sub, size=15, anchor="start", fill=INK2)
        return out

    def item(x, y, w, title, rows, stroke=BOX_S, fill="#ffffff", title_fill=INK):
        h = 34 + 21 * len(rows)
        out = rect(x, y, w, h, fill=fill, stroke=stroke, rx=7)
        out += text(x + 14, y + 25, title, size=17, anchor="start", weight=700, fill=title_fill)
        for i, r in enumerate(rows):
            out += text(x + 14, y + 47 + 21 * i, r, size=15, anchor="start", fill=INK2)
        return out

    # browser
    b.append(panel(20, 20, 400, 500, "Browser client", "React 18 + Vite (frontend/src)"))
    b.append(item(40, 92, 360, "Sidebar.jsx", ["kids-mode toggle, rhyme library"]))
    b.append(item(40, 162, 360, "ImageStage.jsx", ["page image, OCR / object overlays,", "tap → natural-pixel (x, y)"]))
    b.append(item(40, 253, 360, "ContextPanel.jsx", ["ranked neighbours with TSS · SCP · VA", "chips, kid explanation"]))
    b.append(item(40, 344, 360, "RelationLegend.jsx · PageNav.jsx", ["colour key, page paging"]))
    b.append(item(40, 414, 360, "api.js", ["fetch wrappers for the REST API"]))
    # API
    b.append(panel(470, 20, 330, 500, "FastAPI service", "backend/main.py"))
    eps = [("POST", "/api/document"), ("GET", "/api/rhymes"), ("POST", "/api/rhymes/{id}/open"),
           ("GET", "/api/document/{id}/page/{n}"), ("POST", "/api/context"), ("POST", "/api/explain")]
    for i, (m, p) in enumerate(eps):
        y = 92 + i * 60
        b.append(rect(490, y, 290, 46, fill="#ffffff", stroke=BOX_S, rx=7))
        b.append(text(506, y + 29, m, size=14, anchor="start", weight=700, fill=INK2))
        b.append(text(560, y + 29, p, size=15, anchor="start"))
    b.append(text(635, 470, "CORS: localhost:5173 / 5174", size=14, fill=INK2))
    # services
    b.append(panel(850, 20, 630, 500, "Domain services", "backend/services"))
    b.append(item(870, 92, 290, "DocumentStore + OCRService", ["EasyOCR for images,", "PyMuPDF text layer for PDFs"]))
    b.append(item(1172, 92, 290, "RhymeStore", ["reads annotated pages, tokens,", "objects from SQLite"]))
    b.append(item(870, 210, 592, "Relations  (relations.py)", ["find_tap_target: object box → OCR box → nearest centre",
                                                                "score_relations: 0.40·SCP + 0.35·TSS + 0.25·VA, top-6 neighbours"],
                  stroke=TSS, fill=TSS_T))
    b.append(item(870, 328, 592, "Explain  (explain.py)", ["child-safe prompt with rhyme text, selection, neighbours, relation hint",
                                                            "Explain call with 3 s timeout → offline template on any failure"]))
    b.append(rect(1172, 440, 290, 56, fill="#ffffff", stroke=MUTED, rx=7, dash="6 5"))
    b.append(text(1317, 474, "Explanation service (optional)", size=16, fill=INK2))
    b.append(arrow(1317, 406, 1317, 438, dash="5 4"))
    # arrows browser <-> api <-> services
    b.append(arrow(420, 250, 468, 250))
    b.append(arrow(468, 290, 422, 290))
    b.append(text(444, 238, "JSON", size=13, fill=INK2))
    b.append(arrow(800, 250, 848, 250))
    b.append(arrow(848, 290, 802, 290))
    # data
    b.append(panel(20, 560, 780, 180, "Data (data/)"))
    b.append(item(40, 606, 230, "rhyme_textvqa.db", ["licenses · rhymes · pages", "ocr_tokens · objects · qa_pairs"]))
    b.append(item(290, 606, 230, "pages/*.png", ["60 rendered pages,", "_layout_gt.json"]))
    b.append(item(540, 606, 240, "exports/*.jsonl", ["train 1124 · val 140 ·", "test 141 QA records"]))
    b.append(path("M1020,520 L1020,540 L700,540 L700,558"))
    b.append(text(860, 532, "RhymeStore reads SQLite + pages", size=13, fill=INK2))
    # research
    b.append(panel(850, 560, 630, 180, "Offline research pipeline (research/)"))
    steps = [("build_dataset.py", "ingest → pages → QA"), ("sla/train.py", "6 ablations"), ("sla/eval.py", "VQA acc, ANLS")]
    for i, (t, s) in enumerate(steps):
        x = 870 + i * 205
        b.append(rect(x, 606, 185, 66, fill="#ffffff", stroke=BOX_S, rx=7))
        b.append(text(x + 92, 632, t, size=16, weight=700))
        b.append(text(x + 92, 655, s, size=14, fill=INK2))
        if i < 2:
            b.append(arrow(x + 186, 639, x + 203, 639))
    b.append(text(1165, 708, "writes checkpoints/{ablation}_best.pt and *_metrics.json", size=14, fill=INK2))
    b.append(arrow(868, 680, 782, 680, dash="5 4"))
    return svg(W, H, "".join(b))


def fig_tap_flow() -> str:
    """Fig 4.2 - tap resolution and scoring (mirrors _resolve_selection)."""
    W, H = 1500, 560
    b = []

    def node(x, y, w, h, rows, fill="#ffffff", stroke=INK2, bold_first=True, diamond=False):
        if diamond:
            cx, cy = x + w / 2, y + h / 2
            out = (f'<polygon points="{cx},{y} {x + w},{cy} {cx},{y + h} {x},{cy}" fill="{fill}" '
                   f'stroke="{stroke}" stroke-width="1.8"/>')
            out += lines(cx, cy - (len(rows) - 1) * 10 + 6, rows, size=16, gap=20)
            return out
        out = rect(x, y, w, h, fill=fill, stroke=stroke, rx=8, sw=1.8)
        top = y + h / 2 - (len(rows) - 1) * 11 + 6
        for i, r in enumerate(rows):
            out += text(x + w / 2, top + i * 22, r, size=16, weight=700 if (i == 0 and bold_first) else 400)
        return out

    b.append(node(20, 200, 170, 80, ["Tap (x, y)", "page pixels"], fill=BOX))
    b.append(node(230, 160, 190, 160, ["inside an", "object box?"], diamond=True))
    b.append(node(470, 160, 190, 160, ["inside an", "OCR box?"], diamond=True))
    b.append(node(710, 200, 200, 80, ["nearest centre", "over tokens ∪ objects"]))
    b.append(node(230, 30, 190, 70, ["select object", "label + relation_hint"], fill=VA_T, stroke=VA))
    b.append(node(470, 30, 190, 70, ["select token", "text + line ℓ"], fill=TSS_T, stroke=TSS))
    b.append(arrow(190, 240, 228, 240))
    b.append(arrow(420, 240, 468, 240)); b.append(text(444, 230, "no", size=14, fill=INK2))
    b.append(arrow(660, 240, 708, 240)); b.append(text(684, 230, "no", size=14, fill=INK2))
    b.append(arrow(325, 160, 325, 102)); b.append(text(340, 136, "yes", size=14, anchor="start", fill=INK2))
    b.append(arrow(565, 160, 565, 102)); b.append(text(580, 136, "yes", size=14, anchor="start", fill=INK2))
    # merge to scoring: both selections route above the boxes, nearest-centre enters from the left
    b.append(path("M325,30 L325,12 L1220,12 L1220,148"))
    b.append(path("M565,30 L565,12", head=False))
    b.append(arrow(910, 240, 958, 240))
    b.append(rect(960, 150, 520, 180, fill="#fafaf8", stroke=BOX_S, rx=8, sw=1.8))
    b.append(text(980, 180, "score every other token and object label", size=16, anchor="start", weight=700))
    rows = [(SCP, SCP_T, SCP, "SCP", "1 − (centre distance / page diagonal)"),
            (TSS, TSS_T, TSS, "TSS", "0.9 if same line, else 0.35 + 0.5 · word Jaccard"),
            (VA, VA_T, VA_INK, "VA", "8×8×8 colour-histogram correlation, mapped to [0, 1]")]
    for i, (c, t, ink, code, desc) in enumerate(rows):
        y = 198 + i * 42
        b.append(rect(980, y, 62, 30, fill=t, stroke=c, rx=15, sw=2))
        b.append(text(1011, y + 21, code, size=15, weight=700, fill=ink))
        b.append(text(1054, y + 21, desc, size=15, anchor="start"))
    b.append(arrow(1220, 330, 1220, 368))
    b.append(node(960, 370, 520, 60, ["combined = 0.40·SCP + 0.35·TSS + 0.25·VA  →  top-6 neighbours"]))
    b.append(arrow(1220, 430, 1220, 458))
    b.append(node(760, 460, 340, 74, ["/api/explain: explanation prompt", "rhyme text + selection + neighbours"]))
    b.append(node(1140, 460, 340, 74, ["timeout or error?", "→ offline kid-friendly template"], fill=BOX))
    b.append(arrow(1102, 497, 1138, 497, dash="5 4"))
    b.append(node(20, 400, 640, 120, ["Default (document) mode skips this path:", "find_context returns the 6 nearest OCR boxes by centre distance,",
                                       "with no TSS / VA scoring and no object grounding."], fill="#ffffff", stroke=MUTED))
    return svg(W, H, "".join(b))


def fig_er() -> str:
    """Fig 4.3 - RhymeTextVQA schema (research/schema.sql)."""
    W, H = 1500, 560
    b = []

    def entity(x, y, name, cols, accent=INK2):
        w = 300
        h = 58 + 24 * len(cols)
        out = rect(x, y, w, h, fill="#ffffff", stroke=accent, rx=8, sw=1.8)
        out += f'<rect x="{x}" y="{y}" width="{w}" height="40" rx="8" fill="{BOX}" stroke="{accent}" stroke-width="1.8"/>'
        out += text(x + w / 2, y + 27, name, size=18, weight=700)
        for i, (c, k) in enumerate(cols):
            out += text(x + 16, y + 66 + 24 * i, c, size=15, anchor="start", weight=700 if k else 400,
                        fill=INK if k else INK2)
            if k:
                out += text(x + w - 16, y + 66 + 24 * i, k, size=13, anchor="end", fill=INK2)
        return out, (x, y, w, h)

    e1, L = entity(20, 40, "licenses", [("license_id", "PK"), ("name", ""), ("url", ""), ("notes", "")])
    e2, R = entity(400, 40, "rhymes", [("rhyme_id", "PK"), ("title", ""), ("full_text", ""), ("source_name / source_url", ""), ("license_id", "FK")])
    e3, P = entity(780, 40, "pages", [("page_id", "PK"), ("rhyme_id", "FK"), ("page_index", ""), ("image_path, width, height", ""), ("split", ""), ("illustration_prompt", "")])
    e4, T = entity(40, 330, "ocr_tokens", [("token_id", "PK"), ("page_id", "FK"), ("token_index, text", ""), ("x1, y1, x2, y2, confidence", ""), ("line_index", "TSS")], accent=TSS)
    e5, O = entity(560, 330, "objects", [("object_id", "PK"), ("page_id", "FK"), ("label, x1 … y2", ""), ("attributes_json", ""), ("relation_hint", "")], accent=VA)
    e6, Q = entity(1100, 330, "qa_pairs", [("qa_id", "PK"), ("page_id", "FK"), ("question, answers_json", ""), ("answer_type", ""), ("reviewed", "")])
    b += [e1, e2, e3, e4, e5, e6]

    def rel(x1, y1, x2, y2, label):
        return arrow(x1, y1, x2, y2) + text((x1 + x2) / 2, (y1 + y2) / 2 - 8, label, size=14, fill=INK2)

    b.append(rel(320, 100, 398, 100, "1 : N"))
    b.append(rel(700, 100, 778, 100, "1 : N"))
    px = 930
    b.append(path(f"M{px},{40 + P[3]} L{px},300 L190,300 L190,328"))
    b.append(path(f"M{px},300 L710,300 L710,328"))
    b.append(path(f"M{px},300 L1250,300 L1250,328"))
    b.append(text(px + 12, 292, "1 : N each", size=14, anchor="start", fill=INK2))
    b.append(text(1100, 210, "answer_type ∈ {text, object, relation}", size=15, anchor="start", fill=INK2))
    b.append(text(1100, 234, "split ∈ {train, val, test}", size=15, anchor="start", fill=INK2))
    b.append(text(1100, 258, "ON DELETE CASCADE from pages", size=15, anchor="start", fill=INK2))
    return svg(W, H, "".join(b))


def actor(x, y, name):
    return (f'<circle cx="{x}" cy="{y - 46}" r="14" fill="#fff" stroke="{INK}" stroke-width="2"/>'
            f'<line x1="{x}" y1="{y - 32}" x2="{x}" y2="{y + 4}" stroke="{INK}" stroke-width="2"/>'
            f'<line x1="{x - 22}" y1="{y - 20}" x2="{x + 22}" y2="{y - 20}" stroke="{INK}" stroke-width="2"/>'
            f'<line x1="{x}" y1="{y + 4}" x2="{x - 18}" y2="{y + 32}" stroke="{INK}" stroke-width="2"/>'
            f'<line x1="{x}" y1="{y + 4}" x2="{x + 18}" y2="{y + 32}" stroke="{INK}" stroke-width="2"/>'
            + text(x, y + 58, name, size=18, weight=700))


def ellipse(cx, cy, label, rx=128, ry=34, fill="#ffffff", stroke=INK2):
    rows = label.split("\n")
    out = f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{fill}" stroke="{stroke}" stroke-width="1.8"/>'
    return out + lines(cx, cy - (len(rows) - 1) * 10 + 6, rows, size=16, gap=20)


def fig_usecase() -> str:
    """Fig 4.2 - UML use case diagram."""
    W, H = 1500, 700
    b = [rect(290, 20, 960, 660, fill="#fafaf8", stroke=INK2, rx=6, sw=1.8),
         text(770, 52, "Tap2Explain", size=20, weight=700)]
    A = {"uc1": (470, 120, "Open a rhyme book"), "uc2": (470, 230, "Tap a word\nor picture"),
         "uc3": (470, 340, "View ranked context\nand relation graph"), "uc4": (470, 450, "Read the explanation"),
         "uc5": (470, 590, "Upload an image\nor PDF"),
         "uc7": (790, 230, "Resolve tap and\nscore TSS / SCP / VA"), "uc8": (790, 450, "Generate explanation"),
         "uc9": (790, 590, "Use offline template"),
         "uc10": (1090, 200, "Build RhymeTextVQA"), "uc11": (1090, 330, "Train module\nablations"),
         "uc12": (1090, 460, "Evaluate on\nval / test")}
    fills = {"uc7": TSS_T, "uc8": "#fff7e6", "uc9": "#f1f1ee"}
    strokes = {"uc7": TSS, "uc8": "#d7b46a"}
    for k, (x, y, lab) in A.items():
        b.append(ellipse(x, y, lab, rx=125 if k not in ("uc10", "uc11", "uc12") else 118,
                         fill=fills.get(k, "#ffffff"), stroke=strokes.get(k, INK2)))
    b.append(actor(140, 250, "Child"))
    b.append(actor(140, 520, "Teacher"))
    b.append(actor(1380, 330, "Researcher"))
    for k in ("uc1", "uc2", "uc3", "uc4"):
        x, y, _ = A[k]
        b.append(f'<line x1="166" y1="240" x2="{x - 125}" y2="{y}" stroke="{INK2}" stroke-width="1.5"/>')
    for k in ("uc1", "uc2", "uc5"):
        x, y, _ = A[k]
        b.append(f'<line x1="166" y1="510" x2="{x - 125}" y2="{y}" stroke="{INK2}" stroke-width="1.5"/>')
    for k in ("uc10", "uc11", "uc12"):
        x, y, _ = A[k]
        b.append(f'<line x1="1354" y1="320" x2="{x + 118}" y2="{y}" stroke="{INK2}" stroke-width="1.5"/>')

    def stereo(x1, y1, x2, y2, label):
        return arrow(x1, y1, x2, y2, dash="7 5") + text((x1 + x2) / 2, (y1 + y2) / 2 - 8, label, size=14, fill=INK2, italic=True)

    b.append(stereo(595, 230, 663, 230, "«include»"))
    b.append(stereo(595, 450, 663, 450, "«include»"))
    b.append(stereo(790, 556, 790, 486, "«extend»"))
    b.append(text(560, 668, "Explanations are written from the page. No outside API.", size=14, anchor="start", fill=INK2))
    return svg(W, H, "".join(b))


def fig_sequence() -> str:
    """Fig 4.6 - UML sequence diagram for one kids-mode tap."""
    W, H = 1500, 900
    names = [("Child", 110), ("React client", 345), ("FastAPI main.py", 610), ("relations.py", 870), ("explain.py", 1120), ("Explain service", 1375)]
    b = []
    for n, x in names:
        b.append(rect(x - 95, 20, 190, 46, fill=BOX, stroke=INK2, rx=6))
        b.append(text(x, 49, n, size=17, weight=700))
        b.append(f'<line x1="{x}" y1="66" x2="{x}" y2="{H - 20}" stroke="{MUTED}" stroke-width="1.4" stroke-dasharray="6 6"/>')
    X = dict(names)

    def msg(a, c, y, label, ret=False):
        x1, x2 = X[a], X[c]
        out = arrow(x1, y, x2 + (-4 if x2 > x1 else 4), y, dash="7 5" if ret else None)
        return out + text((x1 + x2) / 2, y - 8, label, size=15, fill=INK if not ret else INK2)

    def self_msg(a, y, label):
        x = X[a]
        return (path(f"M{x},{y} L{x + 46},{y} L{x + 46},{y + 26} L{x + 4},{y + 26}")
                + text(x + 56, y + 18, label, size=15, anchor="start"))

    b.append(msg("Child", "React client", 110, "tap at (clientX, clientY)"))
    b.append(self_msg("React client", 128, "scale to page pixels"))
    b.append(msg("React client", "FastAPI main.py", 200, "POST /api/context {x, y, mode}"))
    b.append(msg("FastAPI main.py", "relations.py", 240, "find_tap_target(tokens, objects, x, y)"))
    b.append(msg("relations.py", "FastAPI main.py", 280, "selection, type", ret=True))
    b.append(msg("FastAPI main.py", "relations.py", 320, "score_relations(selection, pool, image)"))
    b.append(msg("relations.py", "FastAPI main.py", 360, "top-6 neighbours with SCP / TSS / VA", ret=True))
    b.append(msg("FastAPI main.py", "React client", 400, "200 ContextResponse", ret=True))
    b.append(msg("React client", "Child", 440, "highlight + relation chips", ret=True))
    b.append(msg("React client", "FastAPI main.py", 490, "POST /api/explain {same body}"))
    b.append(msg("FastAPI main.py", "explain.py", 530, "generate_rhyme_kids_explanation(...)"))
    # alt frame
    b.append(rect(700, 556, 760, 210, fill="none", stroke=INK2, rx=2, sw=1.6))
    b.append(rect(700, 556, 60, 26, fill=BOX, stroke=INK2, rx=0, sw=1.6))
    b.append(text(730, 575, "alt", size=15, weight=700))
    b.append(text(772, 576, "[word, picture, or title on the page]", size=14, anchor="start", fill=INK2, italic=True))
    b.append(msg("explain.py", "Explain service", 612, "local sentence from the page"))
    b.append(msg("Explain service", "explain.py", 646, "one or two short sentences", ret=True))
    b.append(f'<line x1="700" y1="672" x2="1460" y2="672" stroke="{INK2}" stroke-width="1.4" stroke-dasharray="8 5"/>')
    b.append(text(712, 692, "[else: use the words printed nearby]", size=14, anchor="start", fill=INK2, italic=True))
    b.append(msg("explain.py", "FastAPI main.py", 718, "local explanation", ret=True))
    b.append(self_msg("FastAPI main.py", 732, "fallback_rhyme_kids_explanation()"))
    b.append(msg("FastAPI main.py", "React client", 812, "200 ExplainResponse", ret=True))
    b.append(msg("React client", "Child", 852, "show explanation", ret=True))
    return svg(W, H, "".join(b))


def fig_class() -> str:
    """Fig 4.3 - UML class diagram of the research model code."""
    W, H = 1500, 820
    b = []

    def cls(x, y, w, name, attrs, ops, stereo=None, accent=INK2):
        hdr = 48 if stereo else 34
        h = hdr + 10 + 21 * len(attrs) + 10 + 21 * len(ops) + 8
        out = rect(x, y, w, h, fill="#ffffff", stroke=accent, rx=4, sw=1.8)
        out += f'<rect x="{x}" y="{y}" width="{w}" height="{hdr}" fill="{BOX}" stroke="{accent}" stroke-width="1.8"/>'
        if stereo:
            out += text(x + w / 2, y + 18, stereo, size=13, fill=INK2, italic=True)
        out += text(x + w / 2, y + hdr - 11, name, size=17, weight=700)
        yy = y + hdr + 22
        for a in attrs:
            out += text(x + 12, yy, a, size=14, anchor="start", fill=INK)
            yy += 21
        out += f'<line x1="{x}" y1="{yy - 12}" x2="{x + w}" y2="{yy - 12}" stroke="{accent}" stroke-width="1.2"/>'
        yy += 8
        for o in ops:
            out += text(x + 12, yy, o, size=14, anchor="start", fill=INK2)
            yy += 21
        return out, (x, y, w, h)

    m, M = cls(540, 20, 420, "RhymeSLAModel", ["token_embed: Embedding(V, 256)", "box_proj: Linear(4, 256)", "patch_proj: Linear(768, 256)",
                                                "use_tss, use_scp, use_va: bool", "layers: 2 × TransformerEncoderLayer", "classifier: MLP(1024 → 512 → |A|)"],
                ["encode_ocr(ids, boxes, patches, n)", "_relation_bias(batch)", "forward(batch) → logits"], stereo="«nn.Module»")
    t, T = cls(20, 360, 340, "TSSModule", ["context_embed: Parameter[256]", "line_bias: Parameter (0.5)"],
                ["forward(ocr_feats, line_index)", "  → [B, 2N, D]"], stereo="«nn.Module»", accent=TSS)
    s, Sx = cls(390, 360, 340, "SCPModule", ["num_bins = 32", "distance_embed: Embedding(32, H)"],
                ["relative_bins(boxes)", "attention_bias(boxes) → [B, H, N, N]"], stereo="«nn.Module»", accent=SCP)
    v, Vx = cls(760, 360, 340, "VAModule", ["hist_bins = 16", "sim_embed: Linear(1, H)"],
                ["color_histograms(patches)", "kl_pairwise(hist)", "attention_bias(patches)"], stereo="«nn.Module»", accent=VA)
    r, R = cls(1130, 360, 350, "RelationAwareAttention", ["qkv: Linear(256, 768)", "out: Linear(256, 256)"],
               ["forward(x, bias)"], stereo="«nn.Module»")
    d, D = cls(20, 610, 420, "RhymeTextVQADataset", ["records: list[dict]", "max_ocr = 64, max_objects = 16", "patch_size = 16", "word_stoi: dict"],
               ["__getitem__(i) → tensors", "_crop_patch(image, bbox)"], stereo="«Dataset»")
    vo, VO = cls(560, 640, 300, "Vocabulary", ["itos: list[str]  (96 answers)", "stoi: dict"], ["encode_class(answers)", "decode(idx)"])
    f, F = cls(1000, 620, 480, "train.py / eval.py / metrics.py", ["parse_flags(name) → use_tss, use_scp, use_va"],
               ["train_one(ablation, epochs, …)", "evaluate(model, loader, vocab)", "vqa_accuracy(), anls()"], stereo="«module»")
    b += [m, t, s, v, r, d, vo, f]

    def diamond_link(child, parent_pt, label):
        cx, cy = child[0] + child[2] / 2, child[1]
        px, py = parent_pt
        out = f'<line x1="{cx}" y1="{cy}" x2="{px}" y2="{py + 12}" stroke="{INK2}" stroke-width="1.6"/>'
        out += f'<polygon points="{px},{py} {px - 7},{py + 6} {px},{py + 12} {px + 7},{py + 6}" fill="{INK2}"/>'
        return out + text((cx + px) / 2 + 8, (cy + py) / 2, label, size=13, anchor="start", fill=INK2)

    bottom = M[1] + M[3]
    b.append(diamond_link(T, (620, bottom), "0..1"))
    b.append(diamond_link(Sx, (700, bottom), "0..1"))
    b.append(diamond_link(Vx, (800, bottom), "0..1"))
    b.append(diamond_link(R, (880, bottom), "1"))
    b.append(arrow(D[0] + D[2], 690, VO[0] - 2, 690, dash="6 4"))
    b.append(text((D[0] + D[2] + VO[0]) / 2, 680, "uses", size=13, fill=INK2))
    b.append(arrow(F[0], 700, VO[0] + VO[2] + 2, 700, dash="6 4"))
    b.append(text((F[0] + VO[0] + VO[2]) / 2, 690, "uses", size=13, fill=INK2))
    gap_x = (Vx[0] + Vx[2] + R[0]) / 2  # vertical channel between VAModule and RelationAwareAttention
    b.append(path(f"M{gap_x},{F[1]} L{gap_x},{M[1] + 120} L{M[0] + M[2] + 2},{M[1] + 120}", dash="6 4"))
    b.append(text(gap_x + 10, M[1] + 112, "builds and trains", size=13, anchor="start", fill=INK2))
    return svg(W, H, "".join(b))


def fig_activity() -> str:
    """Fig 4.7 - UML activity diagram: dataset build and training loop."""
    W, H = 1500, 740
    b = []

    def act(cx, y, rows, w=380, fill="#ffffff", stroke=INK2):
        h = 22 + 22 * len(rows)
        out = rect(cx - w / 2, y, w, h, fill=fill, stroke=stroke, rx=20, sw=1.8)
        out += lines(cx, y + 30, rows, size=16, gap=22)
        return out, y + h

    def dia(cx, cy, label, side=None):
        out = f'<polygon points="{cx},{cy - 34} {cx + 50},{cy} {cx},{cy + 34} {cx - 50},{cy}" fill="#ffffff" stroke="{INK2}" stroke-width="1.8"/>'
        return out + (text(cx + 62, cy + 6, label, size=15, anchor="start", fill=INK2, italic=True) if label else "")

    L, Rx = 380, 1090
    b.append(text(L, 34, "Dataset construction (research/dataset)", size=19, weight=700))
    b.append(text(Rx, 34, "Training and evaluation (research/sla)", size=19, weight=700))
    b.append(f'<circle cx="{L}" cy="70" r="13" fill="{INK}"/>')
    a1, e1 = act(L, 100, ["ingest_rhymes.py: 12 rhymes + licence rows"])
    a2, e2 = act(L, e1 + 30, ["build_pages.py: 5 variants per rhyme", "→ 60 PNG pages + layout ground truth"])
    b += [arrow(L, 83, L, 98), a1, arrow(L, e1, L, e1 + 28), a2]
    dy = e2 + 70
    b.append(arrow(L, e2, L, dy - 36))
    b.append(dia(L, dy, ""))
    b.append(text(L, dy + 6, "OCR?", size=15, weight=700))
    a3, _ = act(L - 190, dy + 70, ["layout boxes", "(default)"], w=230, fill=TSS_T, stroke=TSS)
    a4, _ = act(L + 190, dy + 70, ["EasyOCR boxes", "(--use-easyocr)"], w=230)
    b += [path(f"M{L - 50},{dy} L{L - 190},{dy} L{L - 190},{dy + 68}"), path(f"M{L + 50},{dy} L{L + 190},{dy} L{L + 190},{dy + 68}"), a3, a4]
    my = dy + 190
    b.append(f'<polygon points="{L},{my - 22} {L + 30},{my} {L},{my + 22} {L - 30},{my}" fill="#ffffff" stroke="{INK2}" stroke-width="1.8"/>')
    b += [path(f"M{L - 190},{dy + 136} L{L - 190},{my} L{L - 32},{my}"), path(f"M{L + 190},{dy + 136} L{L + 190},{my} L{L + 32},{my}")]
    a5, e5 = act(L, my + 50, ["annotate_qa.py: text, object and", "relation questions from templates"])
    a6, e6 = act(L, e5 + 30, ["export_splits.py: stratified 80 / 10 / 10", "→ train / val / test JSONL"])
    b += [arrow(L, my + 22, L, my + 48), a5, arrow(L, e5, L, e5 + 28), a6]
    # right column
    b.append(path(f"M{L + 190},{e6 - 30} L{(L + Rx) / 2},{e6 - 30} L{(L + Rx) / 2},{80} L{Rx - 190},{80}"))
    r1, f1 = act(Rx, 60, ["build vocabulary, datasets, model", "(flags from ablation name)"])
    r2, f2 = act(Rx, f1 + 40, ["train one epoch (AdamW, cosine,", "label smoothing, clip 1.0)"])
    r3, f3 = act(Rx, f2 + 30, ["evaluate validation VQA accuracy;", "save checkpoint if best so far"])
    b += [r1, arrow(Rx, f1, Rx, f1 + 38), r2, arrow(Rx, f2, Rx, f2 + 28), r3]
    cy = f3 + 70
    b += [arrow(Rx, f3, Rx, cy - 36), dia(Rx, cy, "val ≥ 0.70 or epoch = 60?")]
    b.append(path(f"M{Rx - 50},{cy} L{Rx - 260},{cy} L{Rx - 260},{f1 + 60} L{Rx - 192},{f1 + 60}"))
    b.append(text(Rx - 250, cy - 10, "no", size=15, anchor="start", fill=INK2))
    r4, f4 = act(Rx, cy + 80, ["eval.py: best checkpoint on test", "→ VQA accuracy and ANLS"])
    b += [arrow(Rx, cy + 34, Rx, cy + 78), text(Rx + 12, cy + 60, "yes", size=15, anchor="start", fill=INK2), r4]
    b.append(arrow(Rx, f4, Rx, f4 + 30))
    b.append(f'<circle cx="{Rx}" cy="{f4 + 46}" r="15" fill="none" stroke="{INK}" stroke-width="2"/><circle cx="{Rx}" cy="{f4 + 46}" r="9" fill="{INK}"/>')
    b.append(text(Rx + 30, f4 + 52, "repeated for 6 ablations × 3 seeds", size=15, anchor="start", fill=INK2))
    return svg(W, H, "".join(b))


# ------------------------------------------------------------- matplotlib figs
def mpl_setup():
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update({
        "font.family": "Arial", "font.size": 9, "axes.edgecolor": MUTED, "axes.labelcolor": INK,
        "xtick.color": INK2, "ytick.color": INK2, "axes.titlesize": 10, "axes.titleweight": "bold",
        "savefig.dpi": 300, "figure.dpi": 300,
    })
    return plt


def fig_bias_maps(mats_path: Path) -> None:
    """Fig 3.3 - SCP distance bins and VA affinity for one real page."""
    import numpy as np
    from matplotlib.colors import LinearSegmentedColormap

    plt = mpl_setup()
    d = json.loads(mats_path.read_text())
    toks, lines_ = d["tokens"], d["lines"]
    blue = LinearSegmentedColormap.from_list("seqblue", ["#f4f8fd", "#9ec5f4", "#3987e5", "#1c5cab", "#0d366b"])
    fig, axes = plt.subplots(1, 2, figsize=(6.4, 3.3))
    panels = [("(a) SCP: relative distance bin", np.array(d["scp_bins"]), "bin (0 = same position)", 0, 31),
              ("(b) VA: gated colour affinity", np.array(d["va_affinity"]), "affinity (1 = identical histograms)", None, None)]
    breaks = [i - 0.5 for i in range(1, len(lines_)) if lines_[i] != lines_[i - 1]]
    for ax, (title, m, cb, vmin, vmax) in zip(axes, panels):
        im = ax.imshow(m, cmap=blue, vmin=vmin, vmax=vmax)
        ax.set_title(title, loc="left", pad=6)
        ax.set_xticks(range(len(toks)), toks, rotation=90, fontsize=6.5)
        ax.set_yticks(range(len(toks)), toks, fontsize=6.5)
        for b_ in breaks:
            ax.axhline(b_, color="white", lw=1.2)
            ax.axvline(b_, color="white", lw=1.2)
        ax.tick_params(length=0)
        for s in ax.spines.values():
            s.set_visible(False)
        c = fig.colorbar(im, ax=ax, fraction=0.046, pad=0.03)
        c.set_label(cb, fontsize=7, color=INK2)
        c.ax.tick_params(labelsize=6.5, length=2)
        c.outline.set_visible(False)
    fig.tight_layout()
    fig.savefig(OUT / "fig3_3_bias_maps.png", facecolor="white")
    print("wrote fig3_3_bias_maps")


def fig_ablation(results_path: Path) -> None:
    """Fig 6.2 - test VQA accuracy per ablation, mean ± std over seeds."""
    import numpy as np

    plt = mpl_setup()
    data = json.loads(results_path.read_text())["runs"]
    order = ["none", "tss", "scp", "va", "tss_scp", "full"]
    labels = {"none": "none", "tss": "TSS", "scp": "SCP", "va": "VA", "tss_scp": "TSS+SCP", "full": "full (TSS+SCP+VA)"}
    fig, ax = plt.subplots(figsize=(6.2, 2.9))
    ys = np.arange(len(order))[::-1]
    lo = min(100 * r["test_vqa_acc"] for v in data.values() for r in v)
    hi = max(100 * r["test_vqa_acc"] for v in data.values() for r in v)
    for y, name in zip(ys, order):
        runs = [100 * r["test_vqa_acc"] for r in data[name]]
        mu, sd = float(np.mean(runs)), float(np.std(runs))
        ax.plot([min(runs), max(runs)], [y, y], color=TSS, lw=2, solid_capstyle="round", zorder=2)
        ax.scatter(runs, [y] * len(runs), s=16, color="white", edgecolors=TSS, linewidths=1.1, zorder=3)
        ax.scatter([mu], [y], s=46, color=TSS, edgecolors="white", linewidths=1.5, zorder=4)
        ax.text(hi + 1.6, y, f"{mu:.1f} ± {sd:.1f}", va="center", fontsize=8, color=INK)
    ax.text(hi + 1.6, ys[0] + 0.62, "mean ± std", va="center", fontsize=7.5, color=INK2)
    ax.set_yticks(ys, [labels[n] for n in order])
    ax.set_xlabel("Test VQA accuracy (%) — filled dot: mean; line: range of seeds; open dots: individual seeds")
    ax.grid(axis="x", color="#e6e6e3", lw=0.8)
    ax.set_axisbelow(True)
    for s in ("top", "right", "left"):
        ax.spines[s].set_visible(False)
    ax.tick_params(axis="y", length=0)
    ax.set_xlim(lo - 2, hi + 7.5)
    ax.set_xticks([t for t in range(60, 100, 5) if lo - 2 <= t <= hi + 0.5])
    ax.set_ylim(-0.5, ys[0] + 0.9)
    fig.tight_layout()
    fig.savefig(OUT / "fig6_2_ablation.png", facecolor="white")
    print("wrote fig6_2_ablation")


def fig_dataset_grid() -> None:
    """Fig 3.2 - six real RhymeTextVQA pages from different rhymes."""
    from PIL import Image

    plt = mpl_setup()
    pages = [("humpty_dumpty_0", "Humpty Dumpty"), ("jack_and_jill_1", "Jack and Jill"),
             ("hey_diddle_diddle_2", "Hey Diddle Diddle"), ("itsy_bitsy_spider_3", "Itsy Bitsy Spider"),
             ("little_miss_muffet_4", "Little Miss Muffet"), ("twinkle_twinkle_1", "Twinkle Twinkle Little Star")]
    fig, axes = plt.subplots(2, 3, figsize=(6.4, 4.5))
    for ax, (name, title) in zip(axes.flat, pages):
        # Crop the empty margin below the verse so the figure fits under its section text.
        im = Image.open(ROOT / "data" / "pages" / f"{name}.png").convert("RGB").crop((0, 110, 768, 690))
        ax.imshow(im)
        ax.set_title(f"{title}\n({name}.png)", fontsize=7.5, pad=4)
        ax.set_xticks([]); ax.set_yticks([])
        for s in ax.spines.values():
            s.set_edgecolor(MUTED)
    fig.tight_layout()
    fig.savefig(OUT / "fig3_2_dataset_pages.png", facecolor="white")
    print("wrote fig3_2_dataset_pages")


def fig_training_curves(extra_path: Path) -> None:
    """Fig 6.2 - validation accuracy per epoch for every ablation and seed."""
    plt = mpl_setup()
    hist = json.loads(extra_path.read_text())["histories"]
    order = ["none", "tss", "scp", "va", "tss_scp", "full"]
    labels = {"none": "none", "tss": "TSS only", "scp": "SCP only", "va": "VA only", "tss_scp": "TSS + SCP", "full": "full (TSS + SCP + VA)"}
    colors = {"42": TSS, "7": SCP, "123": VA}
    fig, axes = plt.subplots(2, 3, figsize=(6.4, 3.9), sharex=True, sharey=True)
    for ax, name in zip(axes.flat, order):
        for seed, ys in hist[name].items():
            xs = list(range(1, len(ys) + 1))
            ax.plot(xs, [100 * y for y in ys], color=colors[seed], lw=1.6, marker="o", ms=3, label=f"seed {seed}")
        ax.axhline(70, color=INK2, lw=0.8, ls="--")
        ax.set_title(labels[name], fontsize=8.5, loc="left")
        ax.grid(color="#ececea", lw=0.6)
        for s in ("top", "right"):
            ax.spines[s].set_visible(False)
    for ax in axes[1]:
        ax.set_xlabel("epoch", fontsize=8)
    for ax in axes[:, 0]:
        ax.set_ylabel("val VQA acc. (%)", fontsize=8)
    axes[0, 0].text(1.05, 71.5, "stop at 70%", fontsize=6.5, color=INK2)
    handles, labs = axes[0, 0].get_legend_handles_labels()
    fig.legend(handles, labs, loc="lower center", ncol=3, frameon=False, fontsize=7.5, bbox_to_anchor=(0.5, -0.01))
    fig.tight_layout(rect=(0, 0.05, 1, 1))
    fig.savefig(OUT / "fig6_2_training_curves.png", facecolor="white")
    print("wrote fig6_2_training_curves")


def fig_metrics(metrics_path: Path) -> None:
    """Fig 6.5 - relation ranking quality per method, and tap grounding under finger noise."""
    import numpy as np

    plt = mpl_setup()
    d = json.loads(metrics_path.read_text())
    rank = d["ranker"]["ranking"]
    methods = [("nearest_word", "nearest word"), ("fixed_blend", "fixed blend (Eq. 3.13)"),
               ("rule_flags", "pattern rules"), ("learned_loro", "learned ranker (LORO)")]
    metrics = [("p_at_1", "P@1"), ("mrr", "MRR"), ("ndcg_at_3", "nDCG@3"), ("hit_at_3", "Hit@3")]
    colors = [MUTED, SCP, VA, TSS]
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(6.4, 2.9), gridspec_kw={"width_ratios": [1.45, 1]})
    x = np.arange(len(metrics))
    w = 0.2
    for i, ((key, name), c) in enumerate(zip(methods, colors)):
        vals = [rank[key][m] for m, _ in metrics]
        ax1.bar(x + (i - 1.5) * w, vals, w, color=c, label=name)
    ax1.set_xticks(x, [lab for _, lab in metrics])
    ax1.set_ylim(0, 1.05)
    ax1.set_ylabel("score")
    ax1.set_title("(a) Partner ranking, held-out rhymes", loc="left")
    ax1.legend(fontsize=6.5, frameon=False, loc="upper left", ncol=2)
    cond = d["tap_grounding"]["conditions"]
    sig = [0, 4, 8, 12, 16]
    keys = ["centre"] + [f"noise_{s}px" for s in sig[1:]]
    ax2.plot(sig, [cond[k]["word"] for k in keys], color=TSS, marker="o", ms=3.5, lw=1.6, label="word taps")
    ax2.plot(sig, [cond[k]["object"] for k in keys], color=VA, marker="s", ms=3.5, lw=1.6, label="picture taps")
    ax2.set_xlabel("finger noise σ (px)")
    ax2.set_ylabel("correct target (%)")
    ax2.set_ylim(85, 101)
    ax2.set_xticks(sig)
    ax2.set_title("(b) Tap grounding", loc="left")
    ax2.legend(fontsize=7, frameon=False, loc="lower left")
    for ax in (ax1, ax2):
        ax.grid(axis="y", color="#ececea", lw=0.6)
        ax.set_axisbelow(True)
        for s in ("top", "right"):
            ax.spines[s].set_visible(False)
    fig.tight_layout()
    fig.savefig(OUT / "fig6_5_metrics.png", facecolor="white")
    print("wrote fig6_5_metrics")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--matrices", type=Path, help="JSON with SCP/VA matrices for one page")
    ap.add_argument("--ablations", type=Path, help="ablation_results.json ({'runs': {ablation: [per-seed results]}})")
    ap.add_argument("--skip-svg", action="store_true")
    args = ap.parse_args()
    if not args.skip_svg:
        render_svgs({
            "fig1_1_overview": fig_overview(),
            "fig3_1_pipeline": fig_pipeline(),
            "fig3_2_tss": fig_tss(),
            "fig4_1_architecture": fig_architecture(),
            "fig4_2_tap_flow": fig_tap_flow(),
            "fig4_3_schema": fig_er(),
            "fig4_usecase": fig_usecase(),
            "fig4_sequence": fig_sequence(),
            "fig4_class": fig_class(),
            "fig4_activity": fig_activity(),
        })
        fig_dataset_grid()
    extra = OUT / "report_extra.json"
    if extra.exists():
        fig_training_curves(extra)
    metrics = OUT / "extra_metrics.json"
    if metrics.exists():
        fig_metrics(metrics)
    if args.matrices:
        fig_bias_maps(args.matrices)
    if args.ablations:
        fig_ablation(args.ablations)


if __name__ == "__main__":
    main()
