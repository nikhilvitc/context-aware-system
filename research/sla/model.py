"""Pointer model over a rhyme page, with optional TSS / SCP / VA cues.

The score for every answer is a slot on that page. Decoding reads the
string that is already printed there (a word, a label, a category, a
relation caption, or the title). Held-out rhymes stay answerable because
those strings are not a class list fit on the training rhymes.
"""

from __future__ import annotations

import torch
import torch.nn as nn

from research.sla.data import MAX_OBJECTS

from .modules import RelationAwareAttention, SCPModule, TSSModule, VAModule


class RhymeSLAModel(nn.Module):
    def __init__(
        self,
        vocab_size_words: int,
        num_answers: int = 0,
        d_model: int = 256,
        n_heads: int = 4,
        n_layers: int = 2,
        use_tss: bool = True,
        use_scp: bool = True,
        use_va: bool = True,
    ):
        super().__init__()
        del num_answers
        self.use_tss = use_tss
        self.use_scp = use_scp
        self.use_va = use_va
        self.d_model = d_model

        self.token_embed = nn.Embedding(vocab_size_words, d_model, padding_idx=0)
        self.box_proj = nn.Linear(4, d_model)
        self.patch_proj = nn.Sequential(
            nn.Flatten(),
            nn.Linear(3 * 16 * 16, d_model),
        )
        # line start, asked in the question, first token on the page,
        # line number, position inside the line, position on the page.
        self.ocr_struct = nn.Linear(6, d_model)
        self.index_proj = nn.Linear(1, d_model)
        self.flag_proj = nn.Linear(1, d_model)
        self.label_type = nn.Parameter(torch.zeros(d_model))
        self.cat_type = nn.Parameter(torch.zeros(d_model))
        self.rel_type = nn.Parameter(torch.zeros(d_model))
        self.title_type = nn.Parameter(torch.zeros(d_model))
        nn.init.normal_(self.label_type, std=0.02)
        nn.init.normal_(self.cat_type, std=0.02)
        nn.init.normal_(self.rel_type, std=0.02)
        nn.init.normal_(self.title_type, std=0.02)

        self.tss = TSSModule(d_model) if use_tss else None
        self.scp = SCPModule(n_heads=n_heads) if use_scp else None
        self.va = VAModule(n_heads=n_heads) if use_va else None
        self.ocr_attn = RelationAwareAttention(d_model, n_heads, dropout=0.0)
        self.q_layers = nn.ModuleList(
            [
                nn.TransformerEncoderLayer(
                    d_model=d_model,
                    nhead=n_heads,
                    dim_feedforward=d_model * 2,
                    batch_first=True,
                    activation="gelu",
                    dropout=0.1,
                )
                for _ in range(n_layers)
            ]
        )
        self.q_proj = nn.Linear(d_model, d_model)
        self.ocr_k = nn.Linear(d_model, d_model)
        self.obj_k = nn.Linear(d_model, d_model)
        # Which family of slot this question is asking for.
        self.type_head = nn.Linear(d_model, 5)
        # "object 3" should score the picture in position 3, including a
        # position that never appeared in training.
        self.index_bonus = nn.Linear(d_model, 1)
        # "first word" vs "second line" should score that line's first token.
        self.line_bonus = nn.Linear(d_model, 1)

    def _masked_mean(self, x: torch.Tensor, mask: torch.Tensor) -> torch.Tensor:
        mask = mask.unsqueeze(-1).float()
        return (x * mask).sum(dim=1) / mask.sum(dim=1).clamp_min(1.0)

    def _question(self, question_ids: torch.Tensor) -> torch.Tensor:
        mask = question_ids != 0
        hidden = self.token_embed(question_ids)
        pad = ~mask
        # Softmax over an all-masked row is NaN. Keep one position if that happens.
        fully_padded = ~mask.any(dim=1)
        if fully_padded.any():
            pad = pad.clone()
            pad[fully_padded, 0] = False
        for layer in self.q_layers:
            hidden = layer(hidden, src_key_padding_mask=pad)
        return self._masked_mean(hidden, mask)

    def encode_ocr(self, batch: dict) -> tuple[torch.Tensor, torch.Tensor]:
        n = batch["ocr_ids"].shape[1]
        n_ocr = batch["n_ocr"]
        mask = torch.arange(n, device=n_ocr.device).unsqueeze(0) < n_ocr.unsqueeze(1)
        text = self.token_embed(batch["ocr_ids"])
        geom = self.box_proj(batch["ocr_boxes"])
        patches = batch["ocr_patches"]
        b, length, _, _, _ = patches.shape
        vis = self.patch_proj(patches.reshape(b * length, 3, 16, 16)).reshape(b, length, -1)
        line_norm = batch["line_index"].clamp(min=0).float() / 8.0
        struct = self.ocr_struct(
            torch.stack(
                [
                    batch["line_start"],
                    batch["ocr_in_question"],
                    batch["is_page_first"],
                    line_norm,
                    batch["line_pos"],
                    batch["ocr_pos"],
                ],
                dim=-1,
            )
        )
        feats = text + 0.25 * geom + 0.15 * vis + struct
        return feats * mask.unsqueeze(-1).float(), mask

    def _relation_bias(self, batch: dict) -> torch.Tensor | None:
        bias = None
        if self.use_scp and self.scp is not None:
            bias = self.scp(batch["ocr_boxes"])
        if self.use_va and self.va is not None:
            va_bias = self.va(batch["ocr_patches"])
            bias = va_bias if bias is None else bias + va_bias
        return bias

    def _object_base(self, batch: dict) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        n = batch["obj_ids"].shape[1]
        obj_mask = torch.arange(n, device=batch["n_obj"].device).unsqueeze(0) < batch["n_obj"].unsqueeze(1)
        index = batch["obj_index"].clamp(min=0, max=MAX_OBJECTS - 1).float().unsqueeze(-1)
        index = index / max(MAX_OBJECTS - 1, 1)
        shared = self.index_proj(index) + self.flag_proj(batch["obj_in_question"].unsqueeze(-1))
        shared = shared * obj_mask.unsqueeze(-1).float()
        return shared, obj_mask, self.token_embed(batch["obj_ids"])

    def _score(self, query: torch.Tensor, feats: torch.Tensor, proj: nn.Linear) -> torch.Tensor:
        scale = self.d_model ** 0.5
        return (proj(feats) * query.unsqueeze(1)).sum(-1) / scale

    def forward(self, batch: dict) -> torch.Tensor:
        query = self.q_proj(self._question(batch["question_ids"]))
        ocr, ocr_mask = self.encode_ocr(batch)
        bias = self._relation_bias(batch)
        if bias is not None:
            ocr = ocr + self.ocr_attn(ocr, bias=bias, mask=ocr_mask)
        if self.use_tss and self.tss is not None:
            # TSS interleaves a context token after every OCR token.
            # Fold each pair back so the pointer still has one slot per word.
            doubled = self.tss(ocr, batch["line_index"])
            b, _, d = ocr.shape
            pair = doubled.view(b, ocr.shape[1], 2, d)
            ocr = (pair[:, :, 0, :] + pair[:, :, 1, :]) * ocr_mask.unsqueeze(-1).float()

        shared, obj_mask, label_embed = self._object_base(batch)
        cat_embed = self.token_embed(batch["obj_cat_ids"])
        label_feats = shared + self.label_type + label_embed
        cat_feats = shared + self.cat_type + cat_embed
        rel_feats = shared + self.rel_type
        title_feats = self.title_type.view(1, 1, -1).expand(query.shape[0], 1, -1)

        ocr_logits = self._score(query, ocr, self.ocr_k)
        label_logits = self._score(query, label_feats, self.obj_k)
        cat_logits = self._score(query, cat_feats, self.obj_k)
        rel_logits = self._score(query, rel_feats, self.obj_k)
        title_logits = self._score(query, title_feats, self.obj_k)

        asked = batch["asked_index"].view(-1, 1)
        numbers = batch["obj_index"] + 1
        index_hit = ((asked > 0) & (numbers == asked)).float()
        label_logits = label_logits + self.index_bonus(query) * index_hit

        asked_line = batch["asked_line"].view(-1, 1)
        line_hit = (
            (asked_line >= 0)
            & (batch["line_index"] == asked_line)
            & (batch["line_start"] > 0)
        ).float()
        ocr_logits = ocr_logits + self.line_bonus(query) * line_hit

        type_bias = self.type_head(query)
        ocr_logits = ocr_logits + type_bias[:, 0:1]
        label_logits = label_logits + type_bias[:, 1:2]
        cat_logits = cat_logits + type_bias[:, 2:3]
        rel_logits = rel_logits + type_bias[:, 3:4]
        title_logits = title_logits + type_bias[:, 4:5]

        cat_mask = obj_mask & (batch["obj_cat_ids"] != 0)
        rel_mask = obj_mask & (batch["rel_mask"] > 0)
        title_mask = torch.ones(query.shape[0], 1, dtype=torch.bool, device=query.device)
        logits = torch.cat([ocr_logits, label_logits, cat_logits, rel_logits, title_logits], dim=-1)
        slot_mask = torch.cat([ocr_mask, obj_mask, cat_mask, rel_mask, title_mask], dim=-1)
        return logits.masked_fill(~slot_mask, -1e4)


# Kept so older imports that mention the slot sizes still resolve.
__all__ = ["RhymeSLAModel"]
