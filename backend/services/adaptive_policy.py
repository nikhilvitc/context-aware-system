"""Adaptive interaction policy for rhyme taps.

After each tap the learner receives one move, chosen from the relation that
was just resolved:

- direct answer
- visual hint
- simpler explanation
- vocabulary prompt
- rhyming-sound prompt
- comprehension question
- matching or pointing task
"""

from __future__ import annotations

import threading

from services.rhyme_hierarchy import kid_sentence, normalize, part_of_speech

TITLES = {
    "direct_answer": "Direct answer",
    "visual_hint": "Visual hint",
    "simpler_explanation": "Simpler explanation",
    "vocabulary_prompt": "Vocabulary",
    "rhyming_sound_prompt": "Rhyming sound",
    "comprehension_question": "Comprehension question",
    "matching_task": "Point and match",
}

_VISUAL = {"object_colour", "object_attribute"}
_lock = threading.Lock()
_sessions: dict[str, dict] = {}


def _session(document_id: str) -> dict:
    state = _sessions.get(document_id)
    if state is None:
        state = {"counts": {}, "last": None, "taps": 0}
        _sessions[document_id] = state
    return state


def reset_session(document_id: str) -> None:
    with _lock:
        _sessions.pop(document_id, None)


def decide_activity(
    document_id: str,
    word: str,
    hierarchy: dict | None,
    links: list[dict] | None,
    record: bool,
) -> dict:
    """Pick one teaching move. `record` is true only for the explanation call."""
    token = normalize(word)
    focus = (hierarchy or {}).get("word") or {}
    meaning = focus.get("meaning") or "a word in this rhyme"
    couplet = (hierarchy or {}).get("couplet") or {}
    rhyme = (hierarchy or {}).get("rhyme") or {}
    typed = [link for link in (links or []) if link.get("relation_type") not in {"unrelated", "spatial_proximity"}]
    visual = next((link for link in typed if link["relation_type"] in _VISUAL), None)
    rhyme_link = next((link for link in typed if link["relation_type"] == "couplet_rhyme"), None)
    top = typed[0] if typed else None

    with _lock:
        state = _session(document_id or "session")
        seen = int(state["counts"].get(token, 0))
        previous = state["last"]
        kind = _choose(seen, previous, token, top, visual, rhyme_link, focus)
        if record:
            state["counts"][token] = seen + 1
            state["last"] = token
            state["taps"] += 1

    return _render(kind, word, meaning, top, visual, typed, couplet, rhyme, focus)


def _choose(seen, previous, token, top, visual, rhyme_link, focus) -> str:
    if previous and top and previous == normalize(top.get("partner", "")) and seen == 0:
        return "comprehension_question"
    if seen == 0 and rhyme_link is not None:
        return "rhyming_sound_prompt"
    if seen == 0 and visual is not None:
        return "visual_hint"
    if seen == 0 and part_of_speech(token) in {"noun", "adjective", "verb", "numeral"}:
        return "vocabulary_prompt"
    if seen == 0:
        return "direct_answer"
    if seen == 1 and top is not None:
        return "comprehension_question"
    if seen == 2 and top is not None:
        return "matching_task"
    return "simpler_explanation"


def _kid_bits(word: str, typed: list[dict], limit: int = 2) -> str:
    lines = []
    seen = set()
    for link in typed:
        kind = link.get("relation_type")
        if not kind or kind in seen:
            continue
        seen.add(kind)
        lines.append(kid_sentence(word, link.get("partner") or "", kind))
        if len(lines) == limit:
            break
    return " ".join(lines)


def _render(kind, word, meaning, top, visual, typed, couplet, rhyme, focus) -> dict:
    partner = (visual or top or {}).get("partner")
    relation_type = (visual or top or {}).get("relation_type")
    level = (visual or top or {}).get("relation_level")
    line = kid_sentence(word, partner or "", relation_type or "")
    bits = _kid_bits(word, typed)

    if kind == "visual_hint":
        prompt = f"Look at the picture. {bits or line}"
    elif kind == "vocabulary_prompt":
        prompt = f"{word.capitalize()} means {meaning}."
    elif kind == "rhyming_sound_prompt":
        prompt = f"Say {word}. Now say {partner}. They sound the same at the end."
    elif kind == "comprehension_question":
        prompt = f"{line} Can you find {partner} in the picture?"
    elif kind == "matching_task":
        prompt = f"Point to {partner}. It goes with the {word}."
    elif kind == "simpler_explanation":
        prompt = f"{word.capitalize()} means {meaning}."
    else:
        if partner:
            prompt = line
        else:
            idea = ""
            sequence = rhyme.get("sequence") or []
            if couplet and couplet.get("joint_idea"):
                idea = f" {couplet['joint_idea']}"
            elif sequence:
                idea = f" {sequence[0]}"
            prompt = f"{word.capitalize()} means {meaning}.{idea}"

    return {
        "kind": kind,
        "title": TITLES[kind],
        "prompt": prompt,
        "relation_type": relation_type,
        "partner": partner,
        "level": level,
    }
