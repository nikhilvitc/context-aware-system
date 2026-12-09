#!/usr/bin/env python3
"""Evaluate a RhymeSLA checkpoint on val/test JSONL."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import torch
from torch.utils.data import DataLoader

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from research.sla.data import MAX_OBJECTS, MAX_OCR, RhymeTextVQADataset, Vocabulary, collate_batch
from research.sla.metrics import aggregate, anls, vqa_accuracy
from research.sla.model import RhymeSLAModel

EXPORT_DIR = ROOT / "data" / "exports"
CKPT_DIR = ROOT / "research" / "checkpoints"


def decode_prediction(
    pred_id: int,
    vocab: Vocabulary,
    ocr_texts: list[str],
    obj_texts: list[str],
    title: str,
    max_ocr: int = MAX_OCR,
    max_objects: int = MAX_OBJECTS,
    cat_texts: list[str] | None = None,
    rel_texts: list[str] | None = None,
) -> str:
    """Read the string that sits in the chosen page slot."""
    del vocab
    if pred_id < 0:
        return ""
    if pred_id < max_ocr:
        return ocr_texts[pred_id] if pred_id < len(ocr_texts) else ""
    slot = pred_id - max_ocr
    if slot < max_objects:
        return obj_texts[slot] if slot < len(obj_texts) else ""
    slot -= max_objects
    cats = cat_texts or []
    if slot < max_objects:
        return cats[slot] if slot < len(cats) else ""
    slot -= max_objects
    rels = rel_texts or []
    if slot < max_objects:
        return rels[slot] if slot < len(rels) else ""
    return title or ""


@torch.no_grad()
def evaluate(model, loader, vocab: Vocabulary, device: torch.device) -> dict:
    model.eval()
    accs = []
    anls_scores = []
    by_type: dict[str, list[float]] = {}
    for batch in loader:
        batch_t = {
            k: v.to(device) if torch.is_tensor(v) else v for k, v in batch.items()
        }
        logits = model(batch_t)
        pred_ids = logits.argmax(dim=-1).tolist()
        ocr_texts = batch.get("ocr_texts")
        obj_texts = batch.get("obj_texts")
        cat_texts = batch.get("cat_texts")
        rel_texts = batch.get("rel_texts")
        titles = batch.get("titles")
        types = batch.get("answer_types")
        for i, pred_id in enumerate(pred_ids):
            if ocr_texts is None:
                pred = vocab.decode(pred_id)
            else:
                pred = decode_prediction(
                    pred_id,
                    vocab,
                    ocr_texts[i],
                    obj_texts[i],
                    titles[i],
                    cat_texts=None if cat_texts is None else cat_texts[i],
                    rel_texts=None if rel_texts is None else rel_texts[i],
                )
            answers = batch["answers"][i]
            acc = vqa_accuracy(pred, answers)
            accs.append(acc)
            anls_scores.append(anls(pred, answers))
            if types is not None:
                by_type.setdefault(types[i] or "other", []).append(acc)
    metrics = {
        "vqa_acc": aggregate(accs),
        "anls": aggregate(anls_scores),
        "n": len(accs),
    }
    if by_type:
        metrics["by_type"] = {name: aggregate(scores) for name, scores in sorted(by_type.items())}
    return metrics


def load_checkpoint(path: Path, device: torch.device):
    ckpt = torch.load(path, map_location=device, weights_only=False)
    vocab = Vocabulary([])
    vocab.itos = ckpt["vocab_itos"]
    vocab.stoi = {a: i for i, a in enumerate(vocab.itos)}
    word_stoi = ckpt["word_stoi"]
    model = RhymeSLAModel(
        vocab_size_words=len(word_stoi),
        num_answers=len(vocab),
        d_model=ckpt.get("d_model", 256),
        n_heads=ckpt.get("n_heads", 4),
        n_layers=ckpt.get("n_layers", 2),
        **ckpt["flags"],
    ).to(device)
    state = ckpt["model"]
    if ckpt.get("slot_layout") != "page_v2" or "type_head.weight" not in state:
        raise SystemExit(
            f"{path} cannot answer a rhyme it has not seen. "
            "Train again with research/sla/train.py."
        )
    model.load_state_dict(state)
    return model, vocab, word_stoi, ckpt


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--split", choices=["val", "test"], default="test")
    parser.add_argument("--batch-size", type=int, default=4)
    parser.add_argument("--device", default="cpu")
    args = parser.parse_args()

    device = torch.device(args.device)
    model, vocab, word_stoi, ckpt = load_checkpoint(args.checkpoint, device)
    ds = RhymeTextVQADataset(EXPORT_DIR / f"{args.split}.jsonl", vocab)
    ds.word_stoi = word_stoi
    loader = DataLoader(ds, batch_size=args.batch_size, collate_fn=collate_batch)
    metrics = evaluate(model, loader, vocab, device)
    metrics["ablation"] = ckpt.get("ablation")
    metrics["split"] = args.split
    print(json.dumps(metrics, indent=2))
    out = CKPT_DIR / f"{args.checkpoint.stem}_{args.split}_metrics.json"
    out.write_text(json.dumps(metrics, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
