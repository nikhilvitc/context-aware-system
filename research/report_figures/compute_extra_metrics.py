#!/usr/bin/env python3
"""Metrics beyond accuracy for Chapter 6 of the project report.

    backend/venv/bin/python research/report_figures/compute_extra_metrics.py

Reads   research/report_figures/ablation_results.json   (per-seed ablation runs)
        backend/services/*                              (ranker, hierarchy, tap resolution)
        data/rhyme_textvqa.db                           (pages served by the application)
Writes  research/report_figures/extra_metrics.json
"""

from __future__ import annotations

import json
import math
import re
import sqlite3
import sys
from pathlib import Path

import numpy as np
from scipy import stats

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from services import relation_ranker as rr  # noqa: E402
from services.relations import find_tap_target  # noqa: E402
from services.rhyme_hierarchy import (  # noqa: E402
    TYPE_PHRASE,
    build_hierarchy,
    kid_sentence,
    normalize,
    same_line,
)

FIG = ROOT / "research" / "report_figures"
ORDER = ["none", "tss", "scp", "va", "tss_scp", "full"]
TYPES = ["text", "object", "relation"]
N_TYPE = {"text": 54, "object": 56, "relation": 31}
N_TEST = sum(N_TYPE.values())


# ---------------------------------------------------------------- 1. seed statistics
def seed_statistics() -> dict:
    raw = json.loads((FIG / "ablation_results.json").read_text())
    out = {}
    base = np.array([r["test_vqa_acc"] for r in raw["runs"]["none"]]) * 100
    for key in ORDER:
        runs = raw["runs"][key]
        test = np.array([r["test_vqa_acc"] for r in runs]) * 100
        anls = np.array([r["test_anls"] for r in runs]) * 100
        val = np.array([r["val_vqa_acc"] for r in runs]) * 100
        by_type = {t: np.array([r["test_by_type"][t] for r in runs]) * 100 for t in TYPES}
        macro = np.mean([by_type[t] for t in TYPES], axis=0)
        worst = np.min([by_type[t] for t in TYPES], axis=0)
        correct = np.rint(test / 100 * N_TEST).astype(int)
        n = len(test)
        s = test.std(ddof=1)
        half = stats.t.ppf(0.975, n - 1) * s / math.sqrt(n)
        welch = stats.ttest_ind(test, base, equal_var=False) if key != "none" else None
        pooled = math.sqrt((test.var(ddof=1) + base.var(ddof=1)) / 2)
        err_k, err_0 = 100 - test.mean(), 100 - base.mean()
        out[key] = {
            "test_mean": test.mean(),
            "test_sd": s,
            "ci95": [test.mean() - half, test.mean() + half],
            "cv": 100 * s / test.mean(),
            "correct_per_seed": correct.tolist(),
            "anls_mean": anls.mean(),
            "anls_minus_acc": (anls - test).mean(),
            "val_minus_test": (val - test).mean(),
            "macro_type_mean": macro.mean(),
            "macro_type_sd": macro.std(ddof=1),
            "worst_type_mean": worst.mean(),
            "delta_vs_none": test.mean() - base.mean(),
            "rel_error_reduction": 100 * (err_0 - err_k) / err_0,
            "welch_t": None if welch is None else float(welch.statistic),
            "welch_p": None if welch is None else float(welch.pvalue),
            "cohen_d": None if key == "none" else (test.mean() - base.mean()) / pooled,
        }
    return out


# ---------------------------------------------------------------- 2. relation ranker
def rhyme_group(snippet: str) -> str:
    s = snippet.lower()
    for key, words in [
        ("baa", ["baa", "yes sir"]),
        ("mary", ["mary"]),
        ("jack", ["jack"]),
        ("humpty", ["humpty"]),
        ("diddle", ["cow jumped", "dish ran", "cat and the fiddle"]),
        ("twinkle", ["twinkle", "up above"]),
        ("row", ["row, row"]),
        ("hickory", ["hickory"]),
        ("itsy", ["itsy"]),
        ("monkeys", ["five little"]),
    ]:
        if any(w in s for w in words):
            return key
    raise ValueError(snippet)


def pair_features(rhyme: str, left: str, right: str) -> np.ndarray:
    hierarchy = build_hierarchy(rhyme, left)
    close = same_line(left, right, hierarchy) or normalize(left) == normalize(right)
    return rr._feature_vector(left, right, hierarchy, scp=0.9 if close else 0.45, va=0.55)


def blend_score(rhyme: str, left: str, right: str) -> float:
    """The earlier fixed blend 0.40·SCP + 0.35·TSS + 0.25·VA on the same inputs."""
    hierarchy = build_hierarchy(rhyme, left)
    line = same_line(left, right, hierarchy)
    scp = 0.9 if line or normalize(left) == normalize(right) else 0.45
    tss = 0.9 if line else 0.35 + 0.5 * (1.0 if normalize(left) == normalize(right) else 0.0)
    return 0.40 * scp + 0.35 * tss + 0.25 * 0.55


def decide(weights, bias, x) -> tuple[str, bool, float]:
    logits = weights @ x + bias
    p = np.exp(logits - logits.max())
    p /= p.sum()
    kind = rr.RELATION_TYPES[int(np.argmax(p))]
    conf = float(p.max())
    relatedness = 1.0 - float(p[rr.RELATION_TYPES.index("unrelated")])
    related = kind != "unrelated" and relatedness >= 0.45 and conf >= 0.3
    score = relatedness * conf * (1.0 if related else 0.25)
    return kind, related, score


RULE_ORDER = [
    ("colour_pattern", "object_colour"),
    ("attribute_pattern", "object_attribute"),
    ("sound_pattern", "sound_of"),
    ("quantity_pattern", "quantity"),
    ("place_pattern", "character_place"),
    ("character_action_pattern", "character_action"),
    ("object_action_pattern", "object_action"),
    ("characters_pattern", "characters_together"),
    ("objects_pattern", "objects_together"),
    ("end_rhyme", "couplet_rhyme"),
    ("repetition", "rhyme_repetition"),
]


def rule_type(x: np.ndarray) -> str:
    f = dict(zip(rr.FEATURE_NAMES, x))
    for name, kind in RULE_ORDER:
        if f[name] >= 0.5:
            return kind
    return "unrelated"


def prf(gold: list, pred: list, positive) -> dict:
    tp = sum(g == positive and p == positive for g, p in zip(gold, pred))
    fp = sum(g != positive and p == positive for g, p in zip(gold, pred))
    fn = sum(g == positive and p != positive for g, p in zip(gold, pred))
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {"precision": precision, "recall": recall, "f1": f1, "tp": tp, "fp": fp, "fn": fn}


def type_metrics(gold: list[str], pred: list[str]) -> dict:
    classes = sorted(set(gold))
    per = {c: prf(gold, pred, c) for c in classes}
    return {
        "accuracy": float(np.mean([g == p for g, p in zip(gold, pred)])),
        "macro_precision": float(np.mean([per[c]["precision"] for c in classes])),
        "macro_recall": float(np.mean([per[c]["recall"] for c in classes])),
        "macro_f1": float(np.mean([per[c]["f1"] for c in classes])),
        "per_class": per,
    }


def kappa(gold: list[str], pred: list[str]) -> float:
    labels = sorted(set(gold) | set(pred))
    n = len(gold)
    po = np.mean([g == p for g, p in zip(gold, pred)])
    pe = sum((gold.count(c) / n) * (pred.count(c) / n) for c in labels)
    return float((po - pe) / (1 - pe)) if pe < 1 else 0.0


def ranking(rows, scorer) -> dict:
    """Rank every distinct word of the snippet for each labelled focus word."""
    queries: dict[tuple[str, str], set[str]] = {}
    for rhyme, left, right, label in rows:
        if label in {"unrelated", "rhyme_repetition"}:
            continue
        queries.setdefault((rhyme, normalize(left)), set()).add(normalize(right))
    rr_scores, p1, hit3, ndcg3, pool = [], [], [], [], []
    for (rhyme, focus), relevant in queries.items():
        words = []
        for w in re.findall(r"[A-Za-z']+", rhyme):
            t = normalize(w)
            if t and t != focus and t not in words:
                words.append(t)
        pool.append(len(words))
        ranked = sorted(words, key=lambda w: -scorer(rhyme, focus, w, words))
        ranks = [i + 1 for i, w in enumerate(ranked) if w in relevant]
        rr_scores.append(1.0 / ranks[0] if ranks else 0.0)
        p1.append(1.0 if ranked and ranked[0] in relevant else 0.0)
        hit3.append(1.0 if any(r <= 3 for r in ranks) else 0.0)
        dcg = sum(1 / math.log2(r + 1) for r in ranks if r <= 3)
        ideal = sum(1 / math.log2(i + 2) for i in range(min(3, len(relevant))))
        ndcg3.append(dcg / ideal if ideal else 0.0)
    return {
        "queries": len(queries),
        "mrr": float(np.mean(rr_scores)),
        "p_at_1": float(np.mean(p1)),
        "hit_at_3": float(np.mean(hit3)),
        "ndcg_at_3": float(np.mean(ndcg3)),
        "mean_candidates": float(np.mean(pool)),
    }


def ranker_evaluation() -> dict:
    rows = rr._LABELED
    groups = [rhyme_group(r[0]) for r in rows]
    X = np.vstack([pair_features(r, a, b) for r, a, b, _ in rows])
    y = np.array([rr.RELATION_TYPES.index(t) for *_, t in rows])
    gold_type = [t for *_, t in rows]
    gold_rel = ["related" if t != "unrelated" else "unrelated" for t in gold_type]

    fold_weights = {}
    loro_type, loro_rel, blend_rel = [], [None] * len(rows), [None] * len(rows)
    loro_type = [None] * len(rows)
    blend = np.array([blend_score(r, a, b) for r, a, b, _ in rows])
    for g in sorted(set(groups)):
        train = [i for i, gg in enumerate(groups) if gg != g]
        test = [i for i, gg in enumerate(groups) if gg == g]
        w, b = rr._fit_softmax(X[train], y[train])
        fold_weights[g] = (w, b)
        for i in test:
            kind, related, _ = decide(w, b, X[i])
            loro_type[i] = kind
            loro_rel[i] = "related" if related else "unrelated"
        # blend threshold tuned on the training folds only (best F1 for "related")
        best_tau, best_f1 = 0.5, -1.0
        for tau in sorted(set(blend[train])):
            pred = ["related" if blend[i] >= tau else "unrelated" for i in train]
            f1 = prf([gold_rel[i] for i in train], pred, "related")["f1"]
            if f1 > best_f1:
                best_tau, best_f1 = tau, f1
        for i in test:
            blend_rel[i] = "related" if blend[i] >= best_tau else "unrelated"

    w_all, b_all = rr._fit_softmax(X, y)
    resub_type = [decide(w_all, b_all, x)[0] for x in X]
    rule = [rule_type(x) for x in X]
    rule_rel = ["related" if t != "unrelated" else "unrelated" for t in rule]
    majority = max(set(gold_type), key=gold_type.count)
    same_line_rel = ["related" if X[i][rr.FEATURE_NAMES.index("same_line")] >= 0.5 else "unrelated" for i in range(len(rows))]

    def learned_scorer(rhyme, focus, word, _words):
        w, b = fold_weights[rhyme_group(rhyme)]
        return decide(w, b, pair_features(rhyme, focus, word))[2]

    def blend_scorer(rhyme, focus, word, _words):
        return blend_score(rhyme, focus, word)

    def nearest_scorer(rhyme, focus, word, words):
        toks = [normalize(t) for t in re.findall(r"[A-Za-z']+", rhyme)]
        if focus not in toks or word not in toks:
            return -99.0
        fi = toks.index(focus)
        return -min(abs(fi - j) for j, t in enumerate(toks) if t == word) - 1e-3 * toks.index(word)

    def rule_scorer(rhyme, focus, word, _words):
        return 0.0 if rule_type(pair_features(rhyme, focus, word)) == "unrelated" else 1.0 - 1e-3 * _words.index(word)

    return {
        "pairs": len(rows),
        "related_pairs": sum(t != "unrelated" for t in gold_type),
        "rhymes": len(set(groups)),
        "types_used": len(set(gold_type)),
        "type": {
            "learned_loro": type_metrics(gold_type, loro_type) | {"kappa": kappa(gold_type, loro_type)},
            "learned_resubstitution": type_metrics(gold_type, resub_type) | {"kappa": kappa(gold_type, resub_type)},
            "rule_flags": type_metrics(gold_type, rule) | {"kappa": kappa(gold_type, rule)},
            "majority": type_metrics(gold_type, [majority] * len(rows)) | {"kappa": 0.0, "label": majority},
        },
        "relatedness": {
            "learned_loro": prf(gold_rel, loro_rel, "related") | {"accuracy": float(np.mean([g == p for g, p in zip(gold_rel, loro_rel)]))},
            "fixed_blend": prf(gold_rel, blend_rel, "related") | {"accuracy": float(np.mean([g == p for g, p in zip(gold_rel, blend_rel)]))},
            "same_line": prf(gold_rel, same_line_rel, "related") | {"accuracy": float(np.mean([g == p for g, p in zip(gold_rel, same_line_rel)]))},
            "rule_flags": prf(gold_rel, rule_rel, "related") | {"accuracy": float(np.mean([g == p for g, p in zip(gold_rel, rule_rel)]))},
        },
        "ranking": {
            "learned_loro": ranking(rows, learned_scorer),
            "rule_flags": ranking(rows, rule_scorer),
            "fixed_blend": ranking(rows, blend_scorer),
            "nearest_word": ranking(rows, nearest_scorer),
        },
    }


# ---------------------------------------------------------------- 3. readability
def syllables(word: str) -> int:
    w = re.sub(r"[^a-z]", "", word.lower())
    if not w:
        return 0
    groups = re.findall(r"[aeiouy]+", w)
    count = len(groups)
    if w.endswith("e") and not w.endswith(("le", "ee")) and count > 1:
        count -= 1
    return max(1, count)


JARGON = {"relation", "attribute", "object", "character", "couplet", "proximity", "quantity", "colour"}


def readability(texts: list[str]) -> dict:
    sentences = sum(max(1, len(re.findall(r"[.!?]+", t))) for t in texts)
    words = [w for t in texts for w in re.findall(r"[A-Za-z']+", t)]
    syl = sum(syllables(w) for w in words)
    wps = len(words) / sentences
    spw = syl / len(words)
    return {
        "texts": len(texts),
        "words_per_sentence": wps,
        "syllables_per_word": spw,
        "flesch_reading_ease": 206.835 - 1.015 * wps - 84.6 * spw,
        "fk_grade": 0.39 * wps + 11.8 * spw - 15.59,
        "jargon_rate": 100 * float(np.mean([any(j in t.lower() for j in JARGON) for t in texts])),
        "polysyllable_rate": 100 * sum(syllables(w) >= 3 for w in words) / len(words),
    }


def explanation_readability() -> dict:
    related = [(a, b, t) for _, a, b, t in rr._LABELED if t != "unrelated"]
    old = [f"{a}–{b} is {TYPE_PHRASE[t]}." for a, b, t in related]
    new = [kid_sentence(a, b, t) for a, b, t in related]
    extra = json.loads((FIG / "report_extra.json").read_text())
    offline = [e["text"] for e in extra["object_explanations"]]
    return {
        "relation_label_wording": readability(old),
        "kid_sentence": readability(new),
        "offline_object_template": readability(offline),
        "examples": [{"old": o, "new": n} for o, n in list(zip(old, new))[:4]],
    }


# ---------------------------------------------------------------- 4. tap grounding
def tap_grounding() -> dict:
    conn = sqlite3.connect(ROOT / "data" / "rhyme_textvqa.db")
    conn.row_factory = sqlite3.Row
    pages = conn.execute("SELECT page_id, width, height FROM pages").fetchall()
    rng = np.random.default_rng(0)
    out = {"pages": len(pages), "words": 0, "objects": 0, "conditions": {}}
    trials = {"centre": [], "uniform_inside": []}
    sigmas = [4, 8, 12, 16]
    for s in sigmas:
        trials[f"noise_{s}px"] = []
    by_kind = {k: {"word": [], "object": []} for k in trials}
    for page in pages:
        toks = conn.execute("SELECT text, x1, y1, x2, y2, line_index FROM ocr_tokens WHERE page_id=?", (page["page_id"],)).fetchall()
        objs = conn.execute("SELECT label, x1, y1, x2, y2 FROM objects WHERE page_id=?", (page["page_id"],)).fetchall()
        results = [{"text": t["text"], "bbox": [t["x1"], t["y1"], t["x2"], t["y2"]], "line_index": t["line_index"]} for t in toks]
        objects = [{"label": o["label"], "bbox": [o["x1"], o["y1"], o["x2"], o["y2"]]} for o in objs]
        out["words"] += len(results)
        out["objects"] += len(objects)
        targets = [("word", r) for r in results] + [("object", o) for o in objects]
        for kind, target in targets:
            x1, y1, x2, y2 = target["bbox"]
            cx, cy = (x1 + x2) / 2, (y1 + y2) / 2

            def hit(x, y):
                sel, sel_type = find_tap_target(results, objects, x, y)
                if sel is None:
                    return False
                if kind == "object":
                    return sel_type == "object" and sel.get("label") == target["label"]
                return sel_type == "text" and sel.get("bbox") == target["bbox"]

            points = {"centre": [(cx, cy)], "uniform_inside": [(rng.uniform(x1, x2), rng.uniform(y1, y2)) for _ in range(10)]}
            for s in sigmas:
                points[f"noise_{s}px"] = [(cx + rng.normal(0, s), cy + rng.normal(0, s)) for _ in range(10)]
            for cond, pts in points.items():
                ok = [hit(x, y) for x, y in pts]
                trials[cond].extend(ok)
                by_kind[cond][kind].extend(ok)
    for cond in trials:
        out["conditions"][cond] = {
            "all": 100 * float(np.mean(trials[cond])),
            "word": 100 * float(np.mean(by_kind[cond]["word"])),
            "object": 100 * float(np.mean(by_kind[cond]["object"])),
            "taps": len(trials[cond]),
        }
    heights = [r["y2"] - r["y1"] for r in conn.execute("SELECT y1, y2 FROM ocr_tokens")]
    widths = [r["x2"] - r["x1"] for r in conn.execute("SELECT x1, x2 FROM ocr_tokens")]
    out["median_word_box"] = [float(np.median(widths)), float(np.median(heights))]
    conn.close()
    return out


def main() -> None:
    result = {
        "seed_statistics": seed_statistics(),
        "ranker": ranker_evaluation(),
        "readability": explanation_readability(),
        "tap_grounding": tap_grounding(),
    }
    path = FIG / "extra_metrics.json"
    path.write_text(json.dumps(result, indent=2, default=float))
    print(json.dumps({k: v for k, v in result.items() if k != "seed_statistics"}, indent=1, default=float)[:6000])
    for k, v in result["seed_statistics"].items():
        print(k, {a: (round(b, 3) if isinstance(b, float) else b) for a, b in v.items()})


if __name__ == "__main__":
    main()
