"""Relation types must survive ranking. Proximity alone must not win."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from services.adaptive_policy import decide_activity, reset_session
from services.relation_ranker import classify_pair
from services.rhyme_hierarchy import build_hierarchy, rhyme_key


RHYME = "\n".join(
    [
        "Baa, baa, black sheep,",
        "Have you any wool?",
        "Yes sir, yes sir,",
        "Three bags full.",
    ]
)


def test_rhyme_keys_match_the_bundled_couplets():
    assert rhyme_key("wall") == rhyme_key("fall")
    assert rhyme_key("star") == rhyme_key("are")
    assert rhyme_key("high") == rhyme_key("sky")
    assert rhyme_key("stream") == rhyme_key("dream")
    assert rhyme_key("dock") == rhyme_key("clock")
    assert rhyme_key("bed") == rhyme_key("head")
    assert rhyme_key("sheep") != rhyme_key("wool")


def test_sheep_relations_are_typed_not_just_nearby():
    hierarchy = build_hierarchy(RHYME, "sheep")
    colour = classify_pair("sheep", "black", hierarchy, scp=0.4)
    attribute = classify_pair("sheep", "wool", hierarchy, scp=0.95)
    function = classify_pair("sheep", "yes", hierarchy, scp=0.99)

    assert colour["relation_type"] == "object_colour"
    assert colour["related"] is True
    assert attribute["relation_type"] == "object_attribute"
    assert attribute["related"] is True
    assert function["relation_type"] in {"unrelated", "spatial_proximity"}
    assert function["related"] is False
    assert attribute["score"] > function["score"]
    assert colour["score"] > function["score"]


def test_word_on_the_next_line_still_ranks():
    hierarchy = build_hierarchy(RHYME, "sheep")
    wool = classify_pair("sheep", "wool", hierarchy, scp=0.5)
    black = classify_pair("sheep", "black", hierarchy, scp=0.8)
    assert wool["relation_level"] == "couplet"
    assert black["relation_level"] == "line"
    assert wool["related"] and black["related"]


def test_adaptive_policy_changes_after_repeat_taps():
    reset_session("doc")
    hierarchy = build_hierarchy(RHYME, "sheep")
    from services.relation_ranker import typed_links

    links = typed_links("sheep", hierarchy)
    first = decide_activity("doc", "sheep", hierarchy, links, record=True)
    second = decide_activity("doc", "sheep", hierarchy, links, record=True)
    third = decide_activity("doc", "sheep", hierarchy, links, record=True)
    assert first["kind"] == "visual_hint"
    assert "object–colour" not in first["prompt"]
    assert "object–attribute" not in first["prompt"]
    lowered = first["prompt"].lower()
    assert "wool" in lowered
    assert "black" in lowered
    assert second["kind"] == "comprehension_question"
    assert third["kind"] == "matching_task"
    assert first["kind"] != second["kind"] != third["kind"]
