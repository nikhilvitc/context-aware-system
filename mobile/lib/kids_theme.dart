import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Visual system shared with the web app's yellow grid shell.
class Kids {
  static const ink = Color(0xFF111111);
  static const paper = Color(0xFFFFF4C2);
  static const yellow = Color(0xFFFFE14D);
  static const pink = Color(0xFFFF4D8D);
  static const blue = Color(0xFF3EC6FF);
  static const lime = Color(0xFFC6FF4A);
  static const white = Color(0xFFFFFFFF);
  static const orange = Color(0xFFFFB020);

  static TextStyle display(double size) => GoogleFonts.archivoBlack(
    fontSize: size,
    height: 1.15,
    color: ink,
    fontWeight: FontWeight.w400,
  );

  static TextStyle body(
    double size, {
    FontWeight weight = FontWeight.w800,
    Color? color,
  }) => GoogleFonts.nunito(
    fontSize: size,
    height: 1.35,
    color: color ?? ink,
    fontWeight: weight,
  );

  static BoxDecoration card({
    Color fill = white,
    double radius = 10,
    double border = 3,
    double shadow = 3,
  }) {
    return BoxDecoration(
      color: fill,
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(color: ink, width: border),
      boxShadow: [BoxShadow(color: ink, offset: Offset(shadow, shadow))],
    );
  }
}

class GridBackdrop extends StatelessWidget {
  const GridBackdrop({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return CustomPaint(painter: const _GridPainter(), child: child);
  }
}

class _GridPainter extends CustomPainter {
  const _GridPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = const Color(0x12111111)
      ..strokeWidth = 2;
    const step = 28.0;
    for (var x = 0.0; x <= size.width; x += step) {
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), paint);
    }
    for (var y = 0.0; y <= size.height; y += step) {
      canvas.drawLine(Offset(0, y), Offset(size.width, y), paint);
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class BrutalButton extends StatelessWidget {
  const BrutalButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.fill = Kids.yellow,
  });

  final String label;
  final VoidCallback? onPressed;
  final Color fill;

  @override
  Widget build(BuildContext context) {
    return Opacity(
      opacity: onPressed == null ? 0.45 : 1,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onPressed,
          child: Container(
            constraints: const BoxConstraints(minHeight: 40),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            alignment: Alignment.center,
            decoration: Kids.card(fill: fill, radius: 10),
            child: Text(label, style: Kids.body(14)),
          ),
        ),
      ),
    );
  }
}
