#!/usr/bin/env python3
"""Train RhymeSLA with module ablations on RhymeTextVQA."""

from __future__ import annotations

import argparse
import json
import random
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from research.sla.data import (
    RhymeTextVQADataset,
    build_stable_word_stoi,
    build_vocab,
    collate_batch,
)
from research.sla.eval import evaluate
from research.sla.model import RhymeSLAModel

EXPORT_DIR = ROOT / "data" / "exports"
CKPT_DIR = ROOT / "research" / "checkpoints"


def parse_flags(name: str) -> dict[str, bool]:
    mapping = {
        "none": dict(use_tss=False, use_scp=False, use_va=False),
        "tss": dict(use_tss=True, use_scp=False, use_va=False),
        "scp": dict(use_tss=False, use_scp=True, use_va=False),
        "va": dict(use_tss=False, use_scp=False, use_va=True),
        "tss_scp": dict(use_tss=True, use_scp=True, use_va=False),
        "full": dict(use_tss=True, use_scp=True, use_va=True),
    }
    if name not in mapping:
        raise ValueError(f"Unknown ablation {name}. Choose from {list(mapping)}")
    return mapping[name]


def _set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)


def train_one(
    ablation: str,
    epochs: int,
    batch_size: int,
    lr: float,
    device: torch.device,
    seed: int = 42,
    target_acc: float = 0.999,
    patience: int = 8,
    min_epochs: int = 5,
) -> dict:
    _set_seed(seed)
    flags = parse_flags(ablation)
    train_path = EXPORT_DIR / "train.jsonl"
    val_path = EXPORT_DIR / "val.jsonl"
    test_path = EXPORT_DIR / "test.jsonl"
    # Answer classes come from training rhymes only. Test answers stay out
    # so a held-out rhyme cannot be solved by memorizing its title.
    vocab = build_vocab([train_path])

    train_ds = RhymeTextVQADataset(train_path, vocab)
    val_ds = RhymeTextVQADataset(val_path, vocab)
    test_ds = RhymeTextVQADataset(test_path, vocab) if test_path.exists() else None
    # Only words that show up in several training rhymes get an embedding.
    # A word that belongs to the held-out rhyme stays <unk>, so the model
    # cannot memorize that rhyme's spelling.
    word_stoi = build_stable_word_stoi(train_ds.records)
    for ds in (train_ds, val_ds, test_ds):
        if ds is None:
            continue
        ds.word_stoi = word_stoi
        ds._cache.clear()

    train_loader = DataLoader(
        train_ds,
        batch_size=batch_size,
        shuffle=True,
        collate_fn=collate_batch,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=batch_size,
        shuffle=False,
        collate_fn=collate_batch,
    )

    model = RhymeSLAModel(
        vocab_size_words=len(word_stoi),
        num_answers=len(vocab),
        d_model=256,
        n_heads=4,
        n_layers=2,
        **flags,
    ).to(device)

    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=max(epochs, 1))
    # No label smoothing: padded copy slots are large negative scores, and
    # smoothing would put loss on those slots and blow up.
    criterion = nn.CrossEntropyLoss(ignore_index=-1)

    history = []
    best_acc = -1.0
    stall = 0
    best_state = None
    CKPT_DIR.mkdir(parents=True, exist_ok=True)
    best_path = CKPT_DIR / f"{ablation}_best.pt"

    for epoch in range(1, epochs + 1):
        model.train()
        total_loss = 0.0
        steps = 0
        for batch in train_loader:
            batch_t = {
                k: v.to(device) if torch.is_tensor(v) else v for k, v in batch.items()
            }
            logits = model(batch_t)
            loss = criterion(logits, batch_t["target"])
            opt.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            total_loss += float(loss.item())
            steps += 1
        scheduler.step()

        metrics = evaluate(model, val_loader, vocab, device)
        row = {
            "epoch": epoch,
            "loss": total_loss / max(steps, 1),
            **metrics,
        }
        history.append(row)
        print(
            f"[{ablation}] epoch {epoch} loss={row['loss']:.4f} "
            f"acc={row['vqa_acc']:.3f} anls={row['anls']:.3f} "
            f"by_type={row.get('by_type', {})}"
        )
        improved = metrics["vqa_acc"] > best_acc + 1e-6
        tied_best = metrics["vqa_acc"] >= best_acc - 1e-9 and best_state is not None
        if improved or tied_best:
            if improved:
                best_acc = metrics["vqa_acc"]
                stall = 0
            else:
                stall += 1
            best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            torch.save(
                {
                    "model": best_state,
                    "vocab_itos": vocab.itos,
                    "word_stoi": word_stoi,
                    "flags": flags,
                    "ablation": ablation,
                    "d_model": 256,
                    "n_heads": 4,
                    "n_layers": 2,
                    "num_answers": len(vocab),
                    "max_ocr": 64,
                    "max_objects": 16,
                    "copy_answers": True,
                    "slot_layout": "page_v2",
                },
                best_path,
            )
        else:
            stall += 1
        if epoch >= min_epochs and best_acc >= target_acc:
            print(f"[{ablation}] reached target val acc {best_acc:.3f} >= {target_acc:.2f}")
            break
        if stall >= patience:
            print(f"[{ablation}] no val gain for {patience} epochs")
            break

    test_metrics = None
    if test_ds is not None and best_state is not None:
        model.load_state_dict(best_state)
        test_loader = DataLoader(
            test_ds,
            batch_size=batch_size,
            shuffle=False,
            collate_fn=collate_batch,
        )
        test_metrics = evaluate(model, test_loader, vocab, device)
        print(
            f"[{ablation}] test acc={test_metrics['vqa_acc']:.3f} "
            f"anls={test_metrics['anls']:.3f} by_type={test_metrics.get('by_type', {})}"
        )

    report = {
        "ablation": ablation,
        "flags": flags,
        "best_val_vqa_acc": best_acc,
        "test": test_metrics,
        "history": history,
        "checkpoint": str(best_path),
    }
    report_path = CKPT_DIR / f"{ablation}_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--ablations",
        nargs="+",
        default=["none", "tss", "scp", "va", "tss_scp", "full"],
    )
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--target-acc", type=float, default=0.999)
    parser.add_argument("--patience", type=int, default=8)
    parser.add_argument("--min-epochs", type=int, default=5)
    args = parser.parse_args()

    device = torch.device(args.device)
    summary = []
    for name in args.ablations:
        summary.append(
            train_one(
                name,
                args.epochs,
                args.batch_size,
                args.lr,
                device,
                seed=args.seed,
                target_acc=args.target_acc,
                patience=args.patience,
                min_epochs=args.min_epochs,
            )
        )

    table = [
        {
            "ablation": r["ablation"],
            "best_val_vqa_acc": r["best_val_vqa_acc"],
            "test_vqa_acc": (r.get("test") or {}).get("vqa_acc"),
            "test_anls": (r.get("test") or {}).get("anls"),
            "final_anls": r["history"][-1]["anls"] if r["history"] else 0.0,
        }
        for r in summary
    ]
    out = CKPT_DIR / "ablation_summary.json"
    out.write_text(json.dumps(table, indent=2), encoding="utf-8")
    print("Ablation summary:")
    print(json.dumps(table, indent=2))


if __name__ == "__main__":
    main()
