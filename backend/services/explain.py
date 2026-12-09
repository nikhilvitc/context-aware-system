"""Local explanations. No external language-model API."""


class ExplanationServiceUnavailable(RuntimeError):
    pass


def generate_picture_explanation(
    image_path: str,
    tap_x: int,
    tap_y: int,
    width: int,
    height: int,
    verse: str,
):
    """Explain a tap on the drawing from the words printed on the page."""
    del image_path, tap_x, tap_y, width, height
    words = [word.strip(".,!?;:\"'") for word in (verse or "").split() if word.strip(".,!?;:\"'")]
    nearby = ", ".join(words[:8])
    if not nearby:
        return "You tapped the picture. Look at the drawing and the words around it."
    return (
        f"You tapped the picture. The words on this page say: {nearby}. "
        "Look at the drawing next to those words."
    )


def generate_explanation(
    selected_text: str,
    context: list,
):
    """Explain a selected word from the words around it."""
    return fallback_text_explanation(selected_text, context)


def generate_rhyme_kids_explanation(
    selected_text: str,
    selected_type: str,
    context: list,
    rhyme_title: str | None = None,
    rhyme_text: str | None = None,
    object_meta: dict | None = None,
    activity: dict | None = None,
):
    """Child-friendly rhyme explanation from the page, not from an outside model."""
    del context, rhyme_text
    return fallback_rhyme_kids_explanation(
        selected_text,
        selected_type,
        object_meta=object_meta,
        rhyme_title=rhyme_title,
        activity=activity,
    )


def fallback_rhyme_kids_explanation(
    selected_text: str,
    selected_type: str,
    object_meta: dict | None = None,
    rhyme_title: str | None = None,
    activity: dict | None = None,
) -> str:
    """Explanation for a rhyme the child tapped, including one this app has not seen before."""
    if activity and activity.get("prompt"):
        return activity["prompt"]
    title = rhyme_title or "this rhyme"
    if selected_type == "object":
        meta = object_meta or {}
        category = (meta.get("attributes") or {}).get("category", "thing")
        hint = meta.get("relation_hint") or "in the picture"
        pretty = {
            "animal": "an animal",
            "character": "a character in the rhyme",
            "place": "a place",
            "object": "a thing",
            "sky": "something in the sky",
            "weather": "weather",
        }.get(category, "something in the picture")
        return (
            f"This is a {selected_text}. It is {pretty}. "
            f"In {title}, you can see it {hint}. "
            f"Tap words in the rhyme to learn what they mean!"
        )
    return (
        f'In {title}, the word "{selected_text}" is part of the rhyme. '
        f"Say it out loud and look at the picture to understand the story."
    )


def fallback_text_explanation(selected_text: str, context: list) -> str:
    """Explanation built only from words on the page."""
    neighbors = [
        item.get("text", "").strip()
        for item in context
        if item.get("text") and item.get("text") != selected_text
    ][:6]
    nearby = ", ".join(neighbors) if neighbors else "the surrounding text"
    return (
        f'The selected word is "{selected_text}". '
        f"Nearby words on the page include: {nearby}. "
        f"Read those words together to understand what this part of the page means."
    )
