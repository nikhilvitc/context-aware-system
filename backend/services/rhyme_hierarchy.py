"""Hierarchical rhyme representation: word, line, couplet, and rhyme."""

from __future__ import annotations

import re
from typing import Optional

# Closed classes and small lexicons for the bundled nursery rhymes.
# These describe a word. They are not the ranking weights.
FUNCTION = {
    "a", "an", "the", "and", "of", "to", "in", "on", "you", "your", "have",
    "any", "yes", "sir", "no", "more", "who", "what", "how", "so", "but",
    "is", "was", "were", "are", "that", "its", "it", "with", "her", "his",
    "all", "again", "together", "couldn't", "up", "down", "came", "went",
    "i", "me", "my", "he", "she", "we", "they", "them", "this", "there",
    "here", "from", "for", "as", "or", "be", "been", "do", "did", "not",
    "out", "away", "such", "over", "under", "into", "after", "before",
    "where", "when", "which", "our", "their", "him", "just", "like", "than",
}
COLOURS = {"black", "white", "red", "blue", "green", "brown", "golden", "yellow"}
ATTRIBUTES = {"wool", "fleece", "water", "snow", "crown", "whey", "curds"}
SOUNDS = {"baa", "twinkle", "diddle", "moo", "quack"}
NUMBERS = {"one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"}
VERBS = {
    "sat", "fall", "fell", "fetch", "broke", "tumbling", "wonder", "jumped",
    "laughed", "ran", "climbed", "washed", "row", "struck", "eating",
    "frightened", "jumping", "bumped", "called", "said", "put", "had",
}
PLACES = {"wall", "hill", "sky", "moon", "waterspout", "stream", "farm", "bed", "tuffet", "clock"}
CHARACTERS = {
    "humpty", "dumpty", "jack", "jill", "mary", "muffet", "macdonald", "mama",
    "doctor", "king", "sheep", "lamb", "cat", "cow", "dog", "spider", "mouse",
    "monkey", "farmer",
}
NAMES = {"humpty", "dumpty", "jack", "jill", "mary", "muffet", "macdonald"}
OBJECTS = {
    "sheep", "wool", "bag", "bags", "egg", "wall", "pail", "hill", "star",
    "lamb", "fleece", "cat", "fiddle", "cow", "moon", "dog", "dish", "spoon",
    "spider", "waterspout", "rain", "boat", "stream", "mouse", "clock",
    "tuffet", "bowl", "farm", "monkey", "bed", "crown", "world", "diamond",
}

GLOSS = {
    "sheep": ("a farm animal covered in wool", "noun", ["animal", "woolly"]),
    "wool": ("the soft hair that grows on a sheep", "noun", ["soft", "fluffy"]),
    "black": ("a very dark colour", "adjective", ["colour", "dark"]),
    "white": ("the colour of snow", "adjective", ["colour", "light"]),
    "bag": ("a sack that can hold wool", "noun", ["container"]),
    "bags": ("sacks that can hold wool", "noun", ["container"]),
    "baa": ("the sound a sheep makes", "noun", ["sound"]),
    "humpty": ("the egg character in the rhyme", "noun", ["egg", "character"]),
    "dumpty": ("the egg character's other name", "noun", ["egg", "character"]),
    "wall": ("a tall brick structure", "noun", ["place"]),
    "fall": ("to drop down", "verb", ["motion"]),
    "jack": ("a boy in the rhyme", "noun", ["character"]),
    "jill": ("a girl in the rhyme", "noun", ["character"]),
    "hill": ("a high piece of ground", "noun", ["place"]),
    "pail": ("a bucket", "noun", ["container"]),
    "water": ("what you drink and wash with", "noun", ["liquid"]),
    "star": ("a light in the night sky", "noun", ["sky"]),
    "sky": ("the space above the world", "noun", ["place"]),
    "twinkle": ("to shine with a flickering light", "verb", ["light"]),
    "lamb": ("a young sheep", "noun", ["animal", "woolly"]),
    "fleece": ("a lamb's woolly coat", "noun", ["soft"]),
    "snow": ("soft white flakes that fall when it is cold", "noun", ["white", "cold"]),
    "mary": ("the girl who owns the lamb", "noun", ["character"]),
    "cat": ("a small pet animal", "noun", ["animal"]),
    "fiddle": ("a violin", "noun", ["instrument"]),
    "cow": ("a large farm animal", "noun", ["animal"]),
    "moon": ("the bright circle in the night sky", "noun", ["sky", "place"]),
    "dog": ("a pet animal that can laugh in this rhyme", "noun", ["animal"]),
    "dish": ("a plate", "noun", ["object"]),
    "spoon": ("a utensil you eat with", "noun", ["object"]),
    "spider": ("a small animal with eight legs", "noun", ["animal"]),
    "waterspout": ("a pipe that rain runs down", "noun", ["place"]),
    "rain": ("water that falls from clouds", "noun", ["weather"]),
    "boat": ("something that floats on water", "noun", ["object"]),
    "stream": ("a small river", "noun", ["place", "water"]),
    "mouse": ("a small animal", "noun", ["animal"]),
    "clock": ("a machine that tells the time", "noun", ["object"]),
    "muffet": ("the girl who sat on a tuffet", "noun", ["character"]),
    "tuffet": ("a little seat", "noun", ["place"]),
    "monkey": ("an animal that jumps and climbs", "noun", ["animal"]),
    "bed": ("a place for sleeping", "noun", ["place"]),
    "farm": ("land where animals are kept", "noun", ["place"]),
    "three": ("the number 3", "numeral", ["number"]),
    "five": ("the number 5", "numeral", ["number"]),
}

TYPE_PHRASE = {
    "object_attribute": "an object–attribute relation",
    "object_colour": "an object–colour relation",
    "character_action": "a character–action relation",
    "object_action": "an object–action relation",
    "character_place": "a character–place relation",
    "sound_of": "the sound a character makes",
    "objects_together": "two things that belong together",
    "characters_together": "characters in the same story",
    "couplet_rhyme": "the end of a rhyming couplet",
    "rhyme_repetition": "something this rhyme keeps repeating",
    "quantity": "a number and the thing it counts",
    "spatial_proximity": "only nearby on the page",
    "unrelated": "not a meaningful link",
}


def kid_sentence(word: str, partner: str, relation_type: str) -> str:
    """One short line a young child can understand. No relation labels."""
    w = (word or "").strip()
    p = (partner or "").strip()
    # The thing being described is the subject, whichever of the two words was tapped.
    describer = {
        "object_colour": COLOURS,
        "object_attribute": ATTRIBUTES,
        "sound_of": SOUNDS,
        "character_action": VERBS,
        "object_action": VERBS,
        "character_place": PLACES,
    }.get(relation_type)
    if describer and p and normalize(w) in describer and normalize(p) not in describer:
        w, p = p, w
    if relation_type == "quantity" and p and normalize(p) in NUMBERS:
        w, p = p, w
    if normalize(p) in NAMES:
        p = p[:1].upper() + p[1:]
    shown = w[:1].upper() + w[1:] if w else "This"
    if not p:
        return f"{shown} is a word in this rhyme."
    lines = {
        "object_attribute": f"The {w} has {p}.",
        "object_colour": f"The {w} is {p}.",
        "character_action": f"{shown} {p}.",
        "object_action": f"The {w} {p}.",
        "character_place": f"{shown} is at the {p}.",
        "sound_of": f"{shown} goes “{p}”.",
        "objects_together": f"The {w} is with the {p}.",
        "characters_together": f"{shown} and {p} are together.",
        "couplet_rhyme": f"{shown} sounds like {p}.",
        "rhyme_repetition": f"The rhyme says {w} again and again.",
        "quantity": f"{shown} tells us how many {p}.",
        "spatial_proximity": f"{shown} is close to {p} on the page.",
        "unrelated": f"{shown} and {p} are different things.",
    }
    return lines.get(relation_type, f"{shown} goes with {p}.")


def normalize(text: str) -> str:
    return re.sub(r"[^a-z]", "", (text or "").lower())


def tokens_of(line: str) -> list[str]:
    return re.findall(r"[A-Za-z']+", line)


def rhyme_key(word: str) -> str:
    """Ending key so wall/fall, head/bed, and high/sky share a key."""
    vowels = "aeiouy"
    w = normalize(word)
    if not w:
        return ""
    w = w.replace("ph", "f").replace("ck", "k").replace("igh", "y")
    w = w.replace("ea", "e").replace("ai", "e")
    if w.endswith("e") and len(w) > 2 and any(ch in vowels for ch in w[:-1]):
        w = w[:-1]
    w = re.sub(r"(.)\1+", r"\1", w)
    i = len(w) - 1
    while i >= 0 and w[i] not in vowels:
        i -= 1
    if i < 0:
        return w[-3:]
    j = i
    while j >= 0 and w[j] in vowels:
        j -= 1
    return w[j + 1 :]


def phonetic_form(word: str) -> str:
    """A readable sound form, not a dictionary pronunciation."""
    key = rhyme_key(word)
    clean = normalize(word)
    if not clean:
        return ""
    return f"{clean} (ends like {key})" if key else clean


def part_of_speech(word: str) -> str:
    token = normalize(word)
    if token in GLOSS:
        return GLOSS[token][1]
    if token in COLOURS:
        return "adjective"
    if token in NUMBERS:
        return "numeral"
    if token in VERBS:
        return "verb"
    if token in SOUNDS:
        return "noun"
    if token in FUNCTION:
        return "function"
    return "noun"


def visual_attributes(word: str) -> list[str]:
    token = normalize(word)
    attrs = list(GLOSS.get(token, ("", "", []))[2])
    if token in COLOURS and "colour" not in attrs:
        attrs.append("colour")
    if token in CHARACTERS and "character" not in attrs:
        attrs.append("character")
    if token in PLACES and "place" not in attrs:
        attrs.append("place")
    return attrs


def meaning_of(word: str) -> str:
    token = normalize(word)
    if token in GLOSS:
        return GLOSS[token][0]
    pos = part_of_speech(token)
    if pos == "function":
        return "a small grammar word that holds the line together"
    return "a word in this rhyme"


def content_token(word: str) -> bool:
    token = normalize(word)
    return bool(token) and token not in FUNCTION and part_of_speech(token) != "function"


def word_record(word: str) -> dict:
    token = normalize(word) or word
    return {
        "text": word,
        "token": token,
        "meaning": meaning_of(word),
        "phonetic": phonetic_form(word),
        "rhyme_key": rhyme_key(word),
        "part_of_speech": part_of_speech(word),
        "visual": visual_attributes(word),
    }


def _lines(rhyme_text: str) -> list[str]:
    return [line.strip() for line in (rhyme_text or "").splitlines() if line.strip()]


def _couple_index(line_index: int) -> int:
    return line_index // 2


def line_of(token: str, lines: list[list[str]]) -> Optional[int]:
    for index, words in enumerate(lines):
        if token in words:
            return index
    return None


def build_hierarchy(rhyme_text: str, focus: str | None = None) -> dict:
    """Word, line, couplet, and rhyme layers for one nursery rhyme."""
    raw_lines = _lines(rhyme_text)
    parsed = [tokens_of(line) for line in raw_lines]
    norm_lines = [[normalize(word) for word in words] for words in parsed]
    focus_token = normalize(focus or "")
    focus_line = line_of(focus_token, norm_lines) if focus_token else None

    counts: dict[str, int] = {}
    for words in norm_lines:
        for word in words:
            if word:
                counts[word] = counts.get(word, 0) + 1

    couplets = []
    for start in range(0, len(raw_lines), 2):
        pair = raw_lines[start : start + 2]
        ends = []
        for words in norm_lines[start : start + 2]:
            ends.append(words[-1] if words else "")
        keys = [rhyme_key(word) for word in ends if word]
        rhymes = len(keys) == 2 and keys[0] == keys[1] and len(keys[0]) > 0
        couplets.append(
            {
                "index": start // 2,
                "line_indexes": list(range(start, start + len(pair))),
                "lines": pair,
                "end_words": ends,
                "rhymes": rhymes,
                "joint_idea": _joint_idea(pair),
            }
        )

    focus_couplet = None
    if focus_line is not None and couplets:
        focus_couplet = couplets[min(_couple_index(focus_line), len(couplets) - 1)]

    repeated = [
        word for word, count in counts.items() if count >= 2 and content_token(word)
    ]
    characters = _unique(word for words in norm_lines for word in words if word in CHARACTERS)
    objects = _unique(
        word for words in norm_lines for word in words
        if word in OBJECTS or word in ATTRIBUTES
    )
    actions = _unique(word for words in norm_lines for word in words if word in VERBS)
    themes = []
    if characters:
        themes.append("characters")
    if any(word in COLOURS for words in norm_lines for word in words):
        themes.append("colour")
    if any(word in PLACES for words in norm_lines for word in words):
        themes.append("places")
    if any(word in NUMBERS for words in norm_lines for word in words):
        themes.append("counting")
    if any(word in {"sheep", "lamb", "cow", "cat", "dog", "spider", "mouse", "monkey"} for words in norm_lines for word in words):
        themes.append("animals")

    return {
        "lines": raw_lines,
        "parsed": norm_lines,
        "focus": word_record(focus) if focus else None,
        "focus_line": None
        if focus_line is None
        else {
            "index": focus_line,
            "text": raw_lines[focus_line],
            "words": [word_record(word) for word in parsed[focus_line]],
        },
        "focus_couplet": focus_couplet,
        "couplets": couplets,
        "rhyme": {
            "repeated": repeated,
            "characters": characters,
            "objects": objects,
            "actions": actions,
            "themes": themes,
            "sequence": [couplet["joint_idea"] for couplet in couplets],
        },
    }


def _joint_idea(pair: list[str]) -> str:
    if len(pair) == 1:
        return pair[0]
    return f"{pair[0].rstrip(',;')} — {pair[1].rstrip(',;')}"


def _unique(words) -> list[str]:
    seen = []
    for word in words:
        if word and word not in seen:
            seen.append(word)
    return seen


def same_line(a: str, b: str, hierarchy: dict) -> bool:
    token_a, token_b = normalize(a), normalize(b)
    for words in hierarchy.get("parsed") or []:
        if token_a in words and token_b in words:
            return True
    return False


def same_couplet(a: str, b: str, hierarchy: dict) -> bool:
    token_a, token_b = normalize(a), normalize(b)
    if token_a == token_b:
        return False
    for couplet in hierarchy.get("couplets") or []:
        words = []
        for index in couplet["line_indexes"]:
            parsed = hierarchy["parsed"]
            if index < len(parsed):
                words.extend(parsed[index])
        if token_a in words and token_b in words:
            return True
    return False


def end_rhyme_pair(a: str, b: str, hierarchy: dict) -> bool:
    """Lines that rhyme with the next line, or with the line two below (lines 2 and 4)."""
    token_a, token_b = normalize(a), normalize(b)
    if token_a == token_b or rhyme_key(token_a) != rhyme_key(token_b) or not rhyme_key(token_a):
        return False
    ends = {}
    for index, words in enumerate(hierarchy.get("parsed") or []):
        if words:
            ends[index] = words[-1]
    for index, word in ends.items():
        for gap in (1, 2):
            other = ends.get(index + gap)
            if other and {word, other} == {token_a, token_b}:
                return True
    return False


def _spans(left: str, right: str, role_a: set[str], role_b: set[str]) -> bool:
    """True when the two words fill two different roles."""
    return (left in role_a and right in role_b and left != right) or (
        right in role_a and left in role_b and left != right
    )


def pattern_flags(a: str, b: str) -> dict[str, float]:
    """Detectable relation cues. The ranker learns how much each cue matters."""
    left, right = normalize(a), normalize(b)
    nominal = (CHARACTERS | OBJECTS | PLACES | ATTRIBUTES) - COLOURS
    colour = _spans(left, right, COLOURS, nominal)
    attribute = _spans(left, right, ATTRIBUTES, (CHARACTERS | OBJECTS | PLACES) - ATTRIBUTES)
    if colour:
        attribute = False
    character_action = _spans(left, right, VERBS, CHARACTERS)
    object_action = _spans(left, right, VERBS, OBJECTS - CHARACTERS)
    place = _spans(left, right, PLACES, (CHARACTERS | OBJECTS | ATTRIBUTES) - PLACES)
    sound = _spans(left, right, SOUNDS, CHARACTERS | OBJECTS)
    quantity = _spans(left, right, NUMBERS, OBJECTS | ATTRIBUTES | CHARACTERS)
    both_characters = left in CHARACTERS and right in CHARACTERS and left != right
    both_objects = (
        left in OBJECTS
        and right in OBJECTS
        and left != right
        and not colour
        and not attribute
        and not place
    )
    return {
        "colour_pattern": 1.0 if colour else 0.0,
        "attribute_pattern": 1.0 if attribute else 0.0,
        "character_action_pattern": 1.0 if character_action else 0.0,
        "object_action_pattern": 1.0 if object_action else 0.0,
        "place_pattern": 1.0 if place else 0.0,
        "sound_pattern": 1.0 if sound else 0.0,
        "quantity_pattern": 1.0 if quantity else 0.0,
        "characters_pattern": 1.0 if both_characters else 0.0,
        "objects_pattern": 1.0 if both_objects else 0.0,
    }
