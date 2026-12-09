"""Learned relation ranker.

Replaces the fixed blend score = 0.40·SCP + 0.35·TSS + 0.25·VA.
Each candidate pair is scored by a logistic model that predicts

1. whether the two entities are meaningfully related, and
2. which relation type they have.

Weights are fit from labeled nursery-rhyme pairs at import time.
SCP and colour affinity stay available as features. They are not the rank.
"""

from __future__ import annotations

import math
from typing import Any, Optional

import numpy as np

from services.rhyme_hierarchy import (
    build_hierarchy,
    end_rhyme_pair,
    kid_sentence,
    normalize,
    pattern_flags,
    same_couplet,
    same_line,
)

FEATURE_NAMES = [
    "scp",
    "same_line",
    "same_couplet",
    "end_rhyme",
    "repetition",
    "va",
    "colour_pattern",
    "attribute_pattern",
    "character_action_pattern",
    "object_action_pattern",
    "place_pattern",
    "sound_pattern",
    "quantity_pattern",
    "characters_pattern",
    "objects_pattern",
]

RELATION_TYPES = [
    "object_attribute",
    "object_colour",
    "character_action",
    "object_action",
    "character_place",
    "sound_of",
    "objects_together",
    "characters_together",
    "couplet_rhyme",
    "rhyme_repetition",
    "quantity",
    "unrelated",
]

# (rhyme, left, right, type). Negatives keep a high spatial score on purpose,
# so the fit cannot treat "nearby" as a meaningful relation.
_LABELED: list[tuple[str, str, str, str]] = [
    ("Baa, baa, black sheep,\nHave you any wool?", "sheep", "black", "object_colour"),
    ("Baa, baa, black sheep,\nHave you any wool?", "sheep", "wool", "object_attribute"),
    ("Baa, baa, black sheep,\nThree bags full.", "bag", "wool", "object_attribute"),
    ("Baa, baa, black sheep,\nHave you any wool?", "sheep", "baa", "sound_of"),
    ("Yes sir, yes sir,\nThree bags full.", "three", "bags", "quantity"),
    ("Baa, baa, black sheep,\nHave you any wool?", "sheep", "yes", "unrelated"),
    ("Baa, baa, black sheep,\nHave you any wool?", "sheep", "sir", "unrelated"),
    ("Baa, baa, black sheep,\nHave you any wool?", "black", "have", "unrelated"),
    ("Mary had a little lamb,\nIts fleece was white as snow;", "lamb", "white", "object_colour"),
    ("Mary had a little lamb,\nIts fleece was white as snow;", "lamb", "fleece", "object_attribute"),
    ("Jack and Jill went up the hill\nTo fetch a pail of water.", "pail", "water", "object_attribute"),
    ("Jack and Jill went up the hill\nTo fetch a pail of water.", "jack", "hill", "character_place"),
    ("Jack and Jill went up the hill\nTo fetch a pail of water.", "jack", "jill", "characters_together"),
    ("Humpty Dumpty sat on a wall,\nHumpty Dumpty had a great fall.", "humpty", "wall", "character_place"),
    ("Humpty Dumpty sat on a wall,\nHumpty Dumpty had a great fall.", "humpty", "fall", "character_action"),
    ("Humpty Dumpty sat on a wall,\nHumpty Dumpty had a great fall.", "wall", "fall", "couplet_rhyme"),
    ("The cow jumped over the moon;\nThe little dog laughed", "cow", "jumped", "character_action"),
    ("The cow jumped over the moon;", "cow", "moon", "character_place"),
    ("The dish ran away with the spoon.", "dish", "spoon", "objects_together"),
    ("The dish ran away with the spoon.", "dish", "ran", "object_action"),
    ("The cat and the fiddle,", "cat", "fiddle", "objects_together"),
    ("Twinkle, twinkle, little star,\nHow I wonder what you are!", "star", "twinkle", "sound_of"),
    ("Twinkle, twinkle, little star,\nHow I wonder what you are!", "star", "are", "couplet_rhyme"),
    ("Up above the world so high,\nLike a diamond in the sky.", "high", "sky", "couplet_rhyme"),
    ("Row, row, row your boat,\nGently down the stream.\nMerrily, merrily, merrily, merrily,\nLife is but a dream.", "boat", "stream", "character_place"),
    ("Row, row, row your boat,\nGently down the stream.\nMerrily, merrily, merrily, merrily,\nLife is but a dream.", "stream", "dream", "couplet_rhyme"),
    ("Hickory dickory dock,\nThe mouse ran up the clock.", "mouse", "clock", "character_place"),
    ("Hickory dickory dock,\nThe mouse ran up the clock.", "dock", "clock", "couplet_rhyme"),
    ("The itsy bitsy spider\nClimbed up the waterspout.", "spider", "waterspout", "character_place"),
    ("The itsy bitsy spider\nClimbed up the waterspout.", "spider", "climbed", "character_action"),
    ("Five little monkeys jumping on the bed,\nOne fell off and bumped his head.", "monkey", "bed", "character_place"),
    ("Five little monkeys jumping on the bed,\nOne fell off and bumped his head.", "bed", "head", "couplet_rhyme"),
    ("Humpty Dumpty sat on a wall,\nHumpty Dumpty had a great fall.", "humpty", "humpty", "rhyme_repetition"),
    ("Baa, baa, black sheep,\nHave you any wool?", "baa", "baa", "rhyme_repetition"),
    ("Baa, baa, black sheep,\nHave you any wool?", "black", "yes", "unrelated"),
    ("Baa, baa, black sheep,\nHave you any wool?", "wool", "yes", "unrelated"),
    ("Jack and Jill went up the hill\nTo fetch a pail of water.", "jack", "fetch", "character_action"),
]


def _fit_softmax(features: np.ndarray, class_index: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Multinomial logistic regression. One weight row per relation type."""
    count, width = features.shape
    n_classes = len(RELATION_TYPES)
    weights = np.zeros((n_classes, width))
    bias = np.zeros(n_classes)
    learning_rate = 0.85
    for _ in range(700):
        logits = features @ weights.T + bias
        logits -= logits.max(axis=1, keepdims=True)
        exp = np.exp(logits)
        predicted = exp / exp.sum(axis=1, keepdims=True)
        target = np.zeros_like(predicted)
        target[np.arange(count), class_index] = 1.0
        gradient = (predicted - target) / count
        weights -= learning_rate * (gradient.T @ features + 0.001 * weights)
        bias -= learning_rate * gradient.sum(axis=0)
    return weights, bias


def _feature_vector(
    left: str,
    right: str,
    hierarchy: dict,
    scp: float,
    va: float,
) -> np.ndarray:
    flags = pattern_flags(left, right)
    token = normalize(right)
    counts: dict[str, int] = {}
    for words in hierarchy.get("parsed") or []:
        for word in words:
            counts[word] = counts.get(word, 0) + 1
    repeated = normalize(left) == token and counts.get(token, 0) >= 2
    values = {
        "scp": float(scp),
        "same_line": 1.0 if same_line(left, right, hierarchy) else 0.0,
        "same_couplet": 1.0 if same_couplet(left, right, hierarchy) else 0.0,
        "end_rhyme": 1.0 if end_rhyme_pair(left, right, hierarchy) else 0.0,
        "repetition": 1.0 if repeated else 0.0,
        "va": float(va),
        **flags,
    }
    return np.array([values[name] for name in FEATURE_NAMES], dtype=float)


def _training_matrix() -> tuple[np.ndarray, np.ndarray]:
    rows = []
    class_index = []
    for rhyme, left, right, label in _LABELED:
        hierarchy = build_hierarchy(rhyme, left)
        close = same_line(left, right, hierarchy) or normalize(left) == normalize(right)
        scp = 0.9 if close else 0.45
        rows.append(_feature_vector(left, right, hierarchy, scp=scp, va=0.55))
        class_index.append(RELATION_TYPES.index(label))
    return np.vstack(rows), np.array(class_index)


def _train() -> tuple[np.ndarray, np.ndarray]:
    features, class_index = _training_matrix()
    return _fit_softmax(features, class_index)


_WEIGHTS, _BIAS = _train()


def _probabilities(features: np.ndarray) -> dict[str, float]:
    logits = _WEIGHTS @ features + _BIAS
    logits = logits - float(np.max(logits))
    exp = np.exp(logits)
    predicted = exp / float(np.sum(exp))
    return {name: float(predicted[index]) for index, name in enumerate(RELATION_TYPES)}


def classify_pair(
    left: str,
    right: str,
    hierarchy: dict,
    scp: float = 0.5,
    va: float = 0.5,
) -> dict[str, Any]:
    features = _feature_vector(left, right, hierarchy, scp=scp, va=va)
    probabilities = _probabilities(features)
    relation_type = max(probabilities, key=probabilities.get)
    type_confidence = probabilities[relation_type]
    relatedness = 1.0 - probabilities["unrelated"]
    # Nearby-only is reported, and it is not treated as a meaningful relation.
    if relation_type == "unrelated" and scp >= 0.6:
        relation_type = "spatial_proximity"
        type_confidence = probabilities["unrelated"]
    if relation_type in {"unrelated", "spatial_proximity"}:
        related = False
    else:
        related = relatedness >= 0.45 and type_confidence >= 0.3
    if relation_type == "couplet_rhyme":
        level = "couplet"
    elif relation_type == "rhyme_repetition":
        level = "rhyme"
    elif relation_type in {"spatial_proximity", "unrelated"}:
        level = "page"
    elif same_line(left, right, hierarchy):
        level = "line"
    elif same_couplet(left, right, hierarchy):
        level = "couplet"
    else:
        level = "rhyme"
    score = relatedness * type_confidence
    if not related:
        score *= 0.25
    return {
        "related": related,
        "relatedness": round(relatedness, 4),
        "relation_type": relation_type,
        "relation_level": level,
        "type_confidence": round(type_confidence, 4),
        "phrase": kid_sentence(left, right, relation_type),
        "score": round(float(score), 4),
        "probabilities": {key: round(value, 4) for key, value in probabilities.items()},
    }


def typed_links(focus: str, hierarchy: dict, limit: int = 4) -> list[dict]:
    """Meaningful partners for the tapped word, strongest type first."""
    tokens = []
    for words in hierarchy.get("parsed") or []:
        for word in words:
            if word and word not in tokens:
                tokens.append(word)
    found = []
    seen = set()
    for token in tokens:
        if token == normalize(focus):
            continue
        if token in seen:
            continue
        seen.add(token)
        decision = classify_pair(focus, token, hierarchy)
        if not decision["related"] or decision["relation_type"] in {"unrelated", "spatial_proximity"}:
            continue
        found.append(
            {
                "partner": token,
                "relation_type": decision["relation_type"],
                "relation_level": decision["relation_level"],
                "phrase": decision["phrase"],
                "score": decision["score"],
            }
        )
    found.sort(key=lambda item: item["score"], reverse=True)
    return found[:limit]


def rank_neighbors(
    selected: dict,
    neighbors: list[dict],
    image: Optional[np.ndarray],
    width: int,
    height: int,
    rhyme_text: str,
    top_k: int = 6,
) -> tuple[list[dict], dict]:
    """Rank neighbours by the learned relation model and attach the hierarchy."""
    from services.relations import scp_score, tss_score, va_score

    focus = selected.get("text") or selected.get("label") or ""
    hierarchy = build_hierarchy(rhyme_text, focus)
    diag = math.hypot(width or 1, height or 1)
    scored = []
    for item in neighbors:
        if item is selected:
            continue
        if item.get("bbox") == selected.get("bbox") and item.get("text") == selected.get("text"):
            continue
        other = item.get("text") or ""
        if not normalize(other):
            continue
        scp = scp_score(selected["bbox"], item["bbox"], diag) if selected.get("bbox") and item.get("bbox") else 0.5
        tss = tss_score(selected, item)
        va = va_score(image, selected.get("bbox"), item.get("bbox")) if selected.get("bbox") and item.get("bbox") else 0.5
        decision = classify_pair(focus, other, hierarchy, scp=scp, va=va)
        scored.append(
            {
                "text": other,
                "bbox": item.get("bbox"),
                "confidence": item.get("confidence", 1.0),
                "line_index": item.get("line_index"),
                "relations": [
                    {"code": "SCP", "score": round(scp, 4)},
                    {"code": "TSS", "score": round(tss, 4)},
                    {"code": "VA", "score": round(va, 4)},
                ],
                "relation_type": decision["relation_type"],
                "relation_level": decision["relation_level"],
                "related": decision["related"],
                "phrase": decision["phrase"],
                "score": decision["score"],
            }
        )
    scored.sort(key=lambda row: (row["related"], row["score"]), reverse=True)
    public = {
        "word": hierarchy.get("focus"),
        "line": hierarchy.get("focus_line"),
        "couplet": hierarchy.get("focus_couplet"),
        "rhyme": hierarchy.get("rhyme"),
        "links": typed_links(focus, hierarchy),
    }
    return scored[:top_k], public
