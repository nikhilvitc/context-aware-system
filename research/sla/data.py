"""JSONL dataset loader for RhymeTextVQA training.

Answers are pointers into the page: an OCR word, an object label, that
object's category, that object's relation caption, or the rhyme title.
A rhyme that was never in training can still be answered, because the
string is read off the page after the model picks a slot.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import torch
from PIL import Image
from torch.utils.data import Dataset

from research.sla.metrics import normalize_answer

ROOT = Path(__file__).resolve().parents[2]
MAX_OCR = 64
MAX_OBJECTS = 16
TITLE_SLOTS = 16

# Logit layout. Category and relation sit beside the label so a new
# rhyme can be answered without a class list learned from training.
SLOT_OCR = 0
SLOT_OBJ = MAX_OCR
SLOT_CAT = MAX_OCR + MAX_OBJECTS
SLOT_REL = MAX_OCR + 2 * MAX_OBJECTS
SLOT_TITLE = MAX_OCR + 3 * MAX_OBJECTS
N_SLOTS = SLOT_TITLE + 1

_WORD_RE = re.compile(r"[a-z0-9]+")
# Categories stored on objects, and the word the questions actually expect.
_CATEGORY_ANSWER = {
    "character": "person",
    "animal": "animal",
    "person": "person",
    "place": "place",
    "object": "object",
    "sky": "sky",
    "weather": "weather",
}
_CLOSED_WORDS = (
    "animal",
    "person",
    "place",
    "object",
    "sky",
    "weather",
    "character",
    *[str(i) for i in range(10)],
)


def tokenize(text: str) -> list[str]:
    return _WORD_RE.findall(text.lower())


def category_answer(category: str) -> str:
    return _CATEGORY_ANSWER.get((category or "").lower(), (category or "").lower())


class Vocabulary:
    """Closed answer list. The pointer model does not score these classes."""

    def __init__(self, answers: list[str], min_freq: int = 1):
        freq: dict[str, int] = {}
        for a in answers:
            key = a.lower().strip()
            freq[key] = freq.get(key, 0) + 1
        kept = sorted([a for a, c in freq.items() if c >= min_freq])
        self.itos = kept
        self.stoi = {a: i for i, a in enumerate(self.itos)}

    def __len__(self) -> int:
        return len(self.itos)

    def encode_multihot(self, answers: list[str]) -> torch.Tensor:
        y = torch.zeros(len(self), dtype=torch.float32)
        for a in answers:
            idx = self.stoi.get(a.lower().strip())
            if idx is not None:
                y[idx] = 1.0
        return y

    def encode_class(self, answers: list[str]) -> torch.Tensor:
        for a in answers:
            idx = self.stoi.get(a.lower().strip())
            if idx is not None:
                return torch.tensor(idx, dtype=torch.long)
        return torch.tensor(0, dtype=torch.long)

    def decode(self, idx: int) -> str:
        if 0 <= idx < len(self.itos):
            return self.itos[idx]
        return ""


def build_vocab(jsonl_paths: list[Path]) -> Vocabulary:
    answers: list[str] = []
    for path in jsonl_paths:
        if not path.exists():
            continue
        with path.open(encoding="utf-8") as fh:
            for line in fh:
                rec = json.loads(line)
                answers.extend(rec["answers"])
    return Vocabulary(answers)


def build_stable_word_stoi(records: list[dict[str, Any]]) -> dict[str, int]:
    """Words shared by several training rhymes, plus digits and categories.

    A word that belongs to one rhyme is stored as <unk>. The pointer then
    has to use line position, object index, and whether the word was asked
    about, which still works when the rhyme is new.
    """
    rhyme_ids_for_word: dict[str, set[str]] = {}
    for rec in records:
        rhyme_id = rec["rhyme_id"]
        for word in tokenize(rec["question"]):
            rhyme_ids_for_word.setdefault(word, set()).add(rhyme_id)
    words = {"<pad>": 0, "<unk>": 1}
    for word, rhyme_ids in sorted(rhyme_ids_for_word.items()):
        if len(rhyme_ids) >= 3:
            words.setdefault(word, len(words))
    for word in _CLOSED_WORDS:
        words.setdefault(word, len(words))
    return words


def _mentioned(label: str, question: str) -> bool:
    tokens = tokenize(label)
    if not tokens:
        return False
    qwords = set(tokenize(question))
    return all(tok in qwords for tok in tokens)


def _line_start_indexes(ocr: list[dict[str, Any]]) -> set[int]:
    seen: set[int] = set()
    starts: set[int] = set()
    for index, tok in enumerate(ocr):
        line_id = tok["line_index"] if tok["line_index"] is not None else -1
        if line_id not in seen:
            starts.add(index)
            seen.add(line_id)
    return starts


def resolve_answer_index(
    question: str,
    answer: str,
    ocr_tokens: list[dict[str, Any]],
    objects: list[dict[str, Any]],
    title: str,
    max_ocr: int = MAX_OCR,
    max_objects: int = MAX_OBJECTS,
) -> int:
    """Index of the page slot whose text is this answer.

    When the same word is printed more than once, the question decides
    which occurrence is the target (first line vs second line).
    """
    del max_ocr, max_objects
    wanted = normalize_answer(answer)
    if not wanted:
        return -1
    q = question.lower()
    ocr = ocr_tokens[:MAX_OCR]
    objs = objects[:MAX_OBJECTS]
    starts = _line_start_indexes(ocr)

    def ocr_at(line_id: int) -> int:
        for index, tok in enumerate(ocr):
            line = tok["line_index"] if tok["line_index"] is not None else -1
            if index in starts and line == line_id and normalize_answer(tok["text"]) == wanted:
                return SLOT_OCR + index
        return -1

    if any(
        phrase in q
        for phrase in (
            "title of this rhyme",
            "nursery rhyme is this",
            "rhyme are we reading",
            "name this nursery",
            "name of the poem",
        )
    ):
        if title and wanted == normalize_answer(title):
            return SLOT_TITLE

    if "second line" in q:
        hit = ocr_at(1)
        if hit >= 0:
            return hit

    if any(
        phrase in q
        for phrase in (
            "begins the rhyme",
            "first word of the rhyme",
            "starts the first line",
        )
    ):
        hit = ocr_at(0)
        if hit >= 0:
            return hit

    if "shown first" in q and objs and wanted == normalize_answer(objs[0]["label"]):
        return SLOT_OBJ

    drawn = re.search(r"object (\d+)", q)
    if drawn and "drawn" in q:
        index = int(drawn.group(1)) - 1
        if 0 <= index < len(objs) and wanted == normalize_answer(objs[index]["label"]):
            return SLOT_OBJ + index

    if "picture label" in q:
        for index, obj in enumerate(objs):
            if wanted == normalize_answer(obj["label"]):
                return SLOT_OBJ + index

    if "animal, a place" in q:
        for index, obj in enumerate(objs):
            if _mentioned(obj["label"], question) and wanted == category_answer(
                obj.get("attributes", {}).get("category", "")
            ):
                return SLOT_CAT + index

    if "where is the" in q or "related in the picture" in q:
        for index, obj in enumerate(objs):
            hint = obj.get("relation_hint") or ""
            if hint and _mentioned(obj["label"], question) and wanted == normalize_answer(hint):
                return SLOT_REL + index

    if title and wanted == normalize_answer(title):
        return SLOT_TITLE
    for index, tok in enumerate(ocr):
        if wanted == normalize_answer(tok["text"]):
            return SLOT_OCR + index
    for index, obj in enumerate(objs):
        if wanted == normalize_answer(obj["label"]):
            return SLOT_OBJ + index
    for index, obj in enumerate(objs):
        if wanted == category_answer(obj.get("attributes", {}).get("category", "")):
            return SLOT_CAT + index
    for index, obj in enumerate(objs):
        hint = obj.get("relation_hint") or ""
        if hint and wanted == normalize_answer(hint):
            return SLOT_REL + index
    return -1


class RhymeTextVQADataset(Dataset):
    def __init__(
        self,
        jsonl_path: Path,
        vocab: Vocabulary | None = None,
        max_ocr: int = MAX_OCR,
        max_objects: int = MAX_OBJECTS,
        patch_size: int = 16,
        data_root: Path = ROOT / "data",
        word_stoi: dict[str, int] | None = None,
    ):
        self.records: list[dict[str, Any]] = []
        with jsonl_path.open(encoding="utf-8") as fh:
            for line in fh:
                self.records.append(json.loads(line))
        self.vocab = vocab if vocab is not None else Vocabulary([])
        self.max_ocr = max_ocr
        self.max_objects = max_objects
        self.patch_size = patch_size
        self.data_root = data_root
        self.word_stoi = word_stoi or build_stable_word_stoi(self.records)
        self._cache: dict[int, dict[str, Any]] = {}

    def __len__(self) -> int:
        return len(self.records)

    def _encode_words(self, tokens: list[str], max_len: int) -> torch.Tensor:
        ids = [self.word_stoi.get(t, 1) for t in tokens][:max_len]
        ids += [0] * (max_len - len(ids))
        return torch.tensor(ids, dtype=torch.long)

    def _word_id(self, text: str) -> int:
        key = normalize_answer(text)
        if not key:
            return 1
        # Multi-word tokens such as "e i e i o" stay one id when seen whole,
        # otherwise the first word, otherwise <unk>.
        if key in self.word_stoi:
            return self.word_stoi[key]
        parts = key.split()
        if len(parts) == 1:
            return self.word_stoi.get(parts[0], 1)
        return 1

    def _crop_patch(self, image: Image.Image, bbox: list[float]) -> torch.Tensor:
        x1, y1, x2, y2 = [int(v) for v in bbox]
        x1, y1 = max(0, x1), max(0, y1)
        x2, y2 = min(image.width, max(x1 + 1, x2)), min(image.height, max(y1 + 1, y2))
        crop = image.crop((x1, y1, x2, y2)).resize((self.patch_size, self.patch_size))
        arr = torch.tensor(
            list(crop.convert("RGB").getdata()),
            dtype=torch.float32,
        ).reshape(self.patch_size, self.patch_size, 3)
        return (arr / 255.0).permute(2, 0, 1)

    def __getitem__(self, idx: int) -> dict[str, Any]:
        cached = self._cache.get(idx)
        if cached is not None:
            return cached
        item = self._load(idx)
        self._cache[idx] = item
        return item

    def _load(self, idx: int) -> dict[str, Any]:
        rec = self.records[idx]
        image = Image.open(self.data_root / rec["image_path"]).convert("RGB")
        w, h = rec["width"], rec["height"]

        ocr = rec["ocr_tokens"][: self.max_ocr]
        n_ocr = len(ocr)
        boxes = torch.zeros(self.max_ocr, 4)
        line_index = torch.full((self.max_ocr,), -1, dtype=torch.long)
        patches = torch.zeros(self.max_ocr, 3, self.patch_size, self.patch_size)
        ocr_ids = torch.zeros(self.max_ocr, dtype=torch.long)
        question = rec["question"]
        q_tokens = tokenize(question)
        qwords = set(q_tokens)
        ocr_texts = [tok["text"] for tok in ocr]
        in_question = torch.zeros(self.max_ocr)
        line_start = torch.zeros(self.max_ocr)
        is_page_first = torch.zeros(self.max_ocr)
        line_pos = torch.zeros(self.max_ocr)
        pos = torch.zeros(self.max_ocr)
        seen_lines: set[int] = set()
        count_in_line: dict[int, int] = {}
        for i, tok in enumerate(ocr):
            x1, y1, x2, y2 = tok["bbox"]
            boxes[i] = torch.tensor([x1 / w, y1 / h, x2 / w, y2 / h])
            line_id = int(tok["line_index"]) if tok["line_index"] is not None else -1
            line_index[i] = line_id
            patches[i] = self._crop_patch(image, tok["bbox"])
            ocr_ids[i] = self._word_id(tok["text"])
            key = normalize_answer(tok["text"])
            if key and (key in qwords or (key.split() and key.split()[0] in qwords)):
                in_question[i] = 1.0
            if line_id not in seen_lines:
                line_start[i] = 1.0
                seen_lines.add(line_id)
            order = count_in_line.get(line_id, 0)
            count_in_line[line_id] = order + 1
            line_pos[i] = order / 8.0
            pos[i] = i / max(self.max_ocr - 1, 1)
            if i == 0:
                is_page_first[i] = 1.0

        objs = rec["objects"][: self.max_objects]
        obj_ids = torch.zeros(self.max_objects, dtype=torch.long)
        obj_cat_ids = torch.zeros(self.max_objects, dtype=torch.long)
        obj_in_question = torch.zeros(self.max_objects)
        obj_index = torch.zeros(self.max_objects, dtype=torch.long)
        rel_mask = torch.zeros(self.max_objects)
        obj_texts: list[str] = []
        cat_texts: list[str] = []
        rel_texts: list[str] = []
        for i, obj in enumerate(objs):
            obj_ids[i] = self._word_id(obj["label"])
            cat = category_answer(obj.get("attributes", {}).get("category", ""))
            obj_cat_ids[i] = self.word_stoi.get(cat, 1) if cat else 0
            obj_in_question[i] = 1.0 if _mentioned(obj["label"], question) else 0.0
            obj_index[i] = i
            hint = obj.get("relation_hint") or ""
            rel_mask[i] = 1.0 if hint else 0.0
            obj_texts.append(obj["label"])
            cat_texts.append(cat)
            rel_texts.append(hint)

        title = rec.get("title") or ""
        target = resolve_answer_index(question, rec["answers"][0], ocr, objs, title)
        q_lower = question.lower()
        asked = re.search(r"object (\d+)", q_lower)
        if asked and "drawn" in q_lower:
            asked_index = int(asked.group(1))
        elif "shown first" in q_lower:
            asked_index = 1
        else:
            asked_index = 0
        # -1 means this question is not asking for the start of a verse line.
        if "second line" in q_lower:
            asked_line = 1
        elif any(
            phrase in q_lower
            for phrase in (
                "begins the rhyme",
                "first word of the rhyme",
                "starts the first line",
            )
        ):
            asked_line = 0
        else:
            asked_line = -1
        return {
            "question_ids": self._encode_words(q_tokens, 32),
            "title_ids": self._encode_words(tokenize(title), TITLE_SLOTS),
            "ocr_ids": ocr_ids,
            "ocr_boxes": boxes,
            "ocr_patches": patches,
            "line_index": line_index,
            "n_ocr": torch.tensor(n_ocr, dtype=torch.long),
            "ocr_in_question": in_question,
            "line_start": line_start,
            "is_page_first": is_page_first,
            "line_pos": line_pos,
            "ocr_pos": pos,
            "obj_ids": obj_ids,
            "obj_cat_ids": obj_cat_ids,
            "obj_in_question": obj_in_question,
            "obj_index": obj_index,
            "rel_mask": rel_mask,
            "n_obj": torch.tensor(len(objs), dtype=torch.long),
            "asked_index": torch.tensor(asked_index, dtype=torch.long),
            "asked_line": torch.tensor(asked_line, dtype=torch.long),
            "target": torch.tensor(target, dtype=torch.long),
            "answers": rec["answers"],
            "question_id": rec["question_id"],
            "questions": question,
            "answer_types": rec.get("answer_type") or "",
            "ocr_texts": ocr_texts,
            "obj_texts": obj_texts,
            "cat_texts": cat_texts,
            "rel_texts": rel_texts,
            "title": title,
        }


def collate_batch(batch: list[dict[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    tensor_keys = [
        "question_ids",
        "title_ids",
        "ocr_ids",
        "ocr_boxes",
        "ocr_patches",
        "line_index",
        "n_ocr",
        "ocr_in_question",
        "line_start",
        "is_page_first",
        "line_pos",
        "ocr_pos",
        "obj_ids",
        "obj_cat_ids",
        "obj_in_question",
        "obj_index",
        "rel_mask",
        "n_obj",
        "asked_index",
        "asked_line",
        "target",
    ]
    for key in tensor_keys:
        out[key] = torch.stack([b[key] for b in batch], dim=0)
    out["answers"] = [b["answers"] for b in batch]
    out["question_id"] = [b["question_id"] for b in batch]
    out["questions"] = [b["questions"] for b in batch]
    out["answer_types"] = [b["answer_types"] for b in batch]
    out["ocr_texts"] = [b["ocr_texts"] for b in batch]
    out["obj_texts"] = [b["obj_texts"] for b in batch]
    out["cat_texts"] = [b["cat_texts"] for b in batch]
    out["rel_texts"] = [b["rel_texts"] for b in batch]
    out["titles"] = [b["title"] for b in batch]
    return out
