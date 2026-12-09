/// Map a tap on the on-screen page into the image's pixel coordinates.
///
/// The backend expects x/y in the same space as OCR boxes, which match the
/// rendered page image, not the phone screen.
({double x, double y}) imagePointForTap({
  required double localX,
  required double localY,
  required double viewWidth,
  required double viewHeight,
  required double imageWidth,
  required double imageHeight,
}) {
  if (viewWidth <= 0 ||
      viewHeight <= 0 ||
      imageWidth <= 0 ||
      imageHeight <= 0) {
    return (x: 0, y: 0);
  }
  final x = (localX / viewWidth) * imageWidth;
  final y = (localY / viewHeight) * imageHeight;
  return (x: x.clamp(0, imageWidth), y: y.clamp(0, imageHeight));
}
