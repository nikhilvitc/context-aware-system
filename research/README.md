# Children’s Rhyme SLA Research

Domain-adapted SLA-style **TSS / SCP / VA** training on a public-domain children’s rhyme TextVQA dataset (**RhymeTextVQA**).

## Novelty framing

Compare module ablations **on RhymeTextVQA**, not by claiming TextVQA/ST-VQA SOTA unless you later evaluate there.

Train and test rhymes do not overlap. The answer head can also point at a word printed on the page, so a rhyme that was never in training can still be answered from its own text.

## Quick start

```bash
# from repo root
python research/build_dataset.py
python research/dataset/export_splits.py
python research/sla/train.py --epochs 20 --ablations none full --target-acc 0.99
python research/sla/eval.py --checkpoint research/checkpoints/full_best.pt --split test
```

Artifacts:
- SQLite: `data/rhyme_textvqa.db`
- Pages: `data/pages/`
- Splits: `data/exports/{train,val,test}.jsonl`
- Checkpoints / ablation tables: `research/checkpoints/`

## Modules

| Flag | Module |
|------|--------|
| TSS | Text Semantic Separate (`<context>` tokens + same-line prior) |
| SCP | Spatial Circle Position (2D distance attention bias) |
| VA | Visual Align (RGB histogram KL + gating) |
