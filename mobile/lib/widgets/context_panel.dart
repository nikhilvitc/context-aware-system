import 'package:flutter/material.dart';

import '../kids_theme.dart';
import '../models.dart';

class ContextPanel extends StatelessWidget {
  const ContextPanel({
    super.key,
    required this.kidsMode,
    required this.selection,
    required this.explanation,
    this.activityTitle,
    required this.explanationLoading,
    required this.explanationError,
    required this.showRelations,
    required this.onToggleRelations,
    required this.speaking,
    required this.onSpeakWord,
    required this.onSpeakExplanation,
  });

  final bool kidsMode;
  final Selection? selection;
  final String? explanation;
  final String? activityTitle;
  final bool explanationLoading;
  final String? explanationError;
  final bool showRelations;
  final ValueChanged<bool> onToggleRelations;
  final bool speaking;
  final VoidCallback onSpeakWord;
  final VoidCallback onSpeakExplanation;

  @override
  Widget build(BuildContext context) {
    final selection = this.selection;
    return DecoratedBox(
      decoration: Kids.card(
        fill: selection == null ? Kids.yellow : Kids.white,
        radius: 14,
        border: 4,
        shadow: 8,
      ),
      child: selection == null
          ? Padding(
              padding: const EdgeInsets.all(22),
              child: Center(
                child: Text(
                  kidsMode
                      ? 'Tap a rhyme word or a picture to hear it — then Play rhyme to listen to the whole verse.'
                      : 'Tap a word or line on the image to see its spatial context.',
                  textAlign: TextAlign.center,
                  style: Kids.body(18),
                ),
              ),
            )
          : _FilledPanel(
              kidsMode: kidsMode,
              selection: selection,
              explanation: explanation,
              activityTitle: activityTitle,
              explanationLoading: explanationLoading,
              explanationError: explanationError,
              showRelations: showRelations,
              onToggleRelations: onToggleRelations,
              speaking: speaking,
              onSpeakWord: onSpeakWord,
              onSpeakExplanation: onSpeakExplanation,
            ),
    );
  }
}

class _FilledPanel extends StatelessWidget {
  const _FilledPanel({
    required this.kidsMode,
    required this.selection,
    required this.explanation,
    required this.activityTitle,
    required this.explanationLoading,
    required this.explanationError,
    required this.showRelations,
    required this.onToggleRelations,
    required this.speaking,
    required this.onSpeakWord,
    required this.onSpeakExplanation,
  });

  final bool kidsMode;
  final Selection selection;
  final String? explanation;
  final String? activityTitle;
  final bool explanationLoading;
  final String? explanationError;
  final bool showRelations;
  final ValueChanged<bool> onToggleRelations;
  final bool speaking;
  final VoidCallback onSpeakWord;
  final VoidCallback onSpeakExplanation;

  @override
  Widget build(BuildContext context) {
    final typeLabel = selection.isPicture ? 'picture' : 'word';
    final hint = selection.objectMeta?['relation_hint']?.toString();

    return ListView(
      padding: const EdgeInsets.all(18),
      children: [
        Text('SELECTED ${typeLabel.toUpperCase()}', style: Kids.body(13)),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: Kids.card(fill: Kids.pink, radius: 0),
            child: Text('“${selection.selectedText}”', style: Kids.display(26)),
          ),
        ),
        if (hint != null && hint.isNotEmpty) ...[
          const SizedBox(height: 8),
          Text('Hint: $hint', style: Kids.body(14, weight: FontWeight.w700)),
        ],
        if (kidsMode) ...[
          const SizedBox(height: 10),
          Align(
            alignment: Alignment.centerLeft,
            child: BrutalButton(
              label: 'Hear this $typeLabel',
              fill: Kids.white,
              onPressed: speaking ? null : onSpeakWord,
            ),
          ),
        ],
        const SizedBox(height: 18),
        Row(
          children: [
            Expanded(
              child: Text(
                kidsMode ? 'RELATION TYPE' : 'SPATIAL NEIGHBORS (SCP)',
                style: Kids.body(13),
              ),
            ),
            Text('relation graph', style: Kids.body(13)),
            Checkbox(
              value: showRelations,
              activeColor: Kids.pink,
              onChanged: (value) => onToggleRelations(value ?? false),
            ),
          ],
        ),
        if (selection.context.isEmpty)
          Text('No neighbors for this tap.', style: Kids.body(14))
        else
          for (final entry in selection.context.asMap().entries)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 8,
                ),
                decoration: BoxDecoration(
                  color: Kids.paper,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Kids.ink, width: 2),
                ),
                child: Row(
                  children: [
                    SizedBox(
                      width: 28,
                      child: Text('#${entry.key + 1}', style: Kids.body(12)),
                    ),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(entry.value.text, style: Kids.body(15)),
                          if (kidsMode &&
                              entry.value.phrase != null &&
                              entry.value.phrase!.isNotEmpty)
                            Text(
                              entry.value.phrase!,
                              style: Kids.body(12, weight: FontWeight.w700),
                            ),
                        ],
                      ),
                    ),
                    if (!kidsMode)
                      Wrap(
                        spacing: 4,
                        children: [
                          for (final rel in entry.value.relations)
                            _Chip(code: rel.code, score: rel.score),
                        ],
                      ),
                  ],
                ),
              ),
            ),
        const SizedBox(height: 12),
        Text(
          kidsMode
              ? (activityTitle ?? 'KID EXPLANATION').toUpperCase()
              : 'EXPLANATION',
          style: Kids.body(13),
        ),
        const SizedBox(height: 8),
        if (explanationLoading)
          Text(
            'Generating explanation…',
            style: Kids.body(15, weight: FontWeight.w700),
          )
        else if (explanationError != null)
          Text(
            explanationError!,
            style: Kids.body(15, color: const Color(0xFFA3342A)),
          )
        else if (explanation != null && explanation!.trim().isNotEmpty) ...[
          _MarkdownText(explanation!),
          if (kidsMode) ...[
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerLeft,
              child: BrutalButton(
                label: 'Hear explanation',
                fill: Kids.white,
                onPressed: onSpeakExplanation,
              ),
            ),
          ],
        ] else
          Text(
            'No explanation yet.',
            style: Kids.body(15, weight: FontWeight.w700),
          ),
      ],
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({required this.code, required this.score});

  final String code;
  final double score;

  @override
  Widget build(BuildContext context) {
    final fill = switch (code.toUpperCase()) {
      'SCP' => Kids.blue,
      'TSS' => Kids.lime,
      'VA' => Kids.orange,
      _ => Kids.white,
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: fill,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: Kids.ink, width: 2),
      ),
      child: Text('$code ${(score * 100).round()}', style: Kids.body(11)),
    );
  }
}

class _MarkdownText extends StatelessWidget {
  const _MarkdownText(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    final paragraphs = text
        .split(RegExp(r'\n\s*\n'))
        .map((part) => part.trim())
        .where((part) => part.isNotEmpty);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final paragraph in paragraphs)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text.rich(
              TextSpan(
                style: Kids.body(17, weight: FontWeight.w700),
                children: _spans(paragraph),
              ),
            ),
          ),
      ],
    );
  }

  List<InlineSpan> _spans(String paragraph) {
    final pattern = RegExp(r'\*\*[^*]+\*\*|\*[^*]+\*');
    final spans = <InlineSpan>[];
    var cursor = 0;
    for (final match in pattern.allMatches(paragraph)) {
      if (match.start > cursor) {
        spans.add(TextSpan(text: paragraph.substring(cursor, match.start)));
      }
      final token = match.group(0)!;
      if (token.startsWith('**')) {
        spans.add(
          TextSpan(
            text: token.substring(2, token.length - 2),
            style: const TextStyle(fontWeight: FontWeight.w900),
          ),
        );
      } else {
        spans.add(
          TextSpan(
            text: token.substring(1, token.length - 1),
            style: const TextStyle(fontStyle: FontStyle.italic),
          ),
        );
      }
      cursor = match.end;
    }
    if (cursor < paragraph.length) {
      spans.add(TextSpan(text: paragraph.substring(cursor)));
    }
    return spans;
  }
}
