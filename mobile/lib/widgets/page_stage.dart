import 'package:flutter/material.dart';

import '../geometry.dart';
import '../kids_theme.dart';
import '../models.dart';

class PageStage extends StatelessWidget {
  const PageStage({
    super.key,
    required this.imageUrl,
    required this.page,
    required this.selection,
    required this.showRelations,
    required this.clickPoint,
    required this.onTapImage,
  });

  final String imageUrl;
  final PageData page;
  final Selection? selection;
  final bool showRelations;
  final List<double>? clickPoint;
  final void Function(double x, double y) onTapImage;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final imageWidth = page.width.toDouble();
        final imageHeight = page.height.toDouble();
        final aspect = imageWidth > 0 && imageHeight > 0
            ? imageWidth / imageHeight
            : 3 / 4;
        var width = constraints.maxWidth;
        var height = width / aspect;
        if (height > constraints.maxHeight && constraints.maxHeight.isFinite) {
          height = constraints.maxHeight;
          width = height * aspect;
        }

        return InteractiveViewer(
          minScale: 1,
          maxScale: 6,
          child: Center(
            child: DecoratedBox(
              decoration: Kids.card(
                fill: Kids.white,
                radius: 14,
                border: 4,
                shadow: 8,
              ),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: SizedBox(
                  width: width,
                  height: height,
                  child: _TappablePage(
                    imageUrl: imageUrl,
                    imageWidth: imageWidth,
                    imageHeight: imageHeight,
                    page: page,
                    selection: selection,
                    showRelations: showRelations,
                    clickPoint: clickPoint,
                    onTapImage: onTapImage,
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class _TappablePage extends StatelessWidget {
  const _TappablePage({
    required this.imageUrl,
    required this.imageWidth,
    required this.imageHeight,
    required this.page,
    required this.selection,
    required this.showRelations,
    required this.clickPoint,
    required this.onTapImage,
  });

  final String imageUrl;
  final double imageWidth;
  final double imageHeight;
  final PageData page;
  final Selection? selection;
  final bool showRelations;
  final List<double>? clickPoint;
  final void Function(double x, double y) onTapImage;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTapUp: (details) {
        final box = context.findRenderObject() as RenderBox?;
        if (box == null || imageWidth <= 0 || imageHeight <= 0) return;
        final size = box.size;
        final point = imagePointForTap(
          localX: details.localPosition.dx,
          localY: details.localPosition.dy,
          viewWidth: size.width,
          viewHeight: size.height,
          imageWidth: imageWidth,
          imageHeight: imageHeight,
        );
        onTapImage(point.x, point.y);
      },
      child: Stack(
        fit: StackFit.expand,
        children: [
          Image.network(
            imageUrl,
            fit: BoxFit.fill,
            gaplessPlayback: true,
            errorBuilder: (context, error, stack) => const ColoredBox(
              color: Color(0xFFEFE7D5),
              child: Center(
                child: Padding(
                  padding: EdgeInsets.all(16),
                  child: Text(
                    'Could not load this page. Check that the phone can reach the server.',
                    textAlign: TextAlign.center,
                  ),
                ),
              ),
            ),
          ),
          CustomPaint(
            painter: _OverlayPainter(
              imageWidth: imageWidth,
              imageHeight: imageHeight,
              page: page,
              selection: selection,
              showRelations: showRelations,
              clickPoint: clickPoint,
            ),
          ),
        ],
      ),
    );
  }
}

class _OverlayPainter extends CustomPainter {
  _OverlayPainter({
    required this.imageWidth,
    required this.imageHeight,
    required this.page,
    required this.selection,
    required this.showRelations,
    required this.clickPoint,
  });

  final double imageWidth;
  final double imageHeight;
  final PageData page;
  final Selection? selection;
  final bool showRelations;
  final List<double>? clickPoint;

  @override
  void paint(Canvas canvas, Size size) {
    if (imageWidth <= 0 || imageHeight <= 0) return;
    canvas.save();
    canvas.scale(size.width / imageWidth, size.height / imageHeight);

    for (final item in page.results) {
      final selected = sameBox(item.bbox, selection?.bbox);
      final neighbor =
          !selected &&
          (selection?.context.any(
                (entry) =>
                    sameBox(entry.bbox, item.bbox) && entry.text == item.text,
              ) ??
              false);
      _polygon(
        canvas,
        item.bbox,
        fill: selected
            ? const Color(0x47FF4D8D)
            : neighbor
            ? const Color(0x383EC6FF)
            : const Color(0x14000000),
        stroke: selected
            ? Kids.ink
            : neighbor
            ? const Color(0xFF0B6F99)
            : const Color(0x73111111),
        width: selected ? 4 : 2,
      );
    }

    for (final object in page.objects) {
      final selected = sameBox(object.bbox, selection?.bbox);
      _polygon(
        canvas,
        object.bbox,
        fill: selected ? const Color(0x47C6FF4A) : const Color(0x47C6FF4A),
        stroke: Kids.ink,
        width: selected ? 4 : 3,
      );
    }

    final selectedBox = selection?.bbox;
    if (showRelations && selectedBox != null && selectedBox.isNotEmpty) {
      final start = bboxCenter(selectedBox);
      final line = Paint()
        ..color = Kids.ink
        ..strokeWidth = 2.5
        ..style = PaintingStyle.stroke;
      for (final item in selection!.context) {
        if (sameBox(item.bbox, selectedBox) || item.bbox.isEmpty) continue;
        final end = bboxCenter(item.bbox);
        canvas.drawLine(
          Offset(start[0], start[1]),
          Offset(end[0], end[1]),
          line,
        );
      }
    }

    if (clickPoint != null && clickPoint!.length >= 2) {
      final radius =
          (imageWidth > imageHeight ? imageWidth : imageHeight) * 0.008;
      canvas.drawCircle(
        Offset(clickPoint![0], clickPoint![1]),
        radius,
        Paint()
          ..color = Kids.pink
          ..style = PaintingStyle.fill,
      );
    }

    canvas.restore();
  }

  void _polygon(
    Canvas canvas,
    List<List<double>> bbox, {
    required Color fill,
    required Color stroke,
    required double width,
  }) {
    if (bbox.length < 3) return;
    final path = Path()..moveTo(bbox.first[0], bbox.first[1]);
    for (final point in bbox.skip(1)) {
      path.lineTo(point[0], point[1]);
    }
    path.close();
    canvas.drawPath(path, Paint()..color = fill);
    canvas.drawPath(
      path,
      Paint()
        ..color = stroke
        ..style = PaintingStyle.stroke
        ..strokeWidth = width,
    );
  }

  @override
  bool shouldRepaint(covariant _OverlayPainter oldDelegate) {
    return oldDelegate.selection != selection ||
        oldDelegate.showRelations != showRelations ||
        oldDelegate.clickPoint != clickPoint ||
        oldDelegate.page != page;
  }
}
