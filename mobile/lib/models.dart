class RelationScore {
  const RelationScore({required this.code, required this.score});

  final String code;
  final double score;

  factory RelationScore.fromJson(Map<String, dynamic> json) {
    return RelationScore(
      code: json['code']?.toString() ?? '',
      score: (json['score'] as num?)?.toDouble() ?? 0,
    );
  }
}

class TokenBox {
  const TokenBox({
    required this.text,
    required this.bbox,
    this.confidence = 1,
    this.relations = const [],
    this.score,
    this.relationType,
    this.phrase,
    this.related = false,
  });

  final String text;
  final List<List<double>> bbox;
  final double confidence;
  final List<RelationScore> relations;
  final double? score;
  final String? relationType;
  final String? phrase;
  final bool related;

  factory TokenBox.fromJson(Map<String, dynamic> json) {
    return TokenBox(
      text: json['text']?.toString() ?? json['label']?.toString() ?? '',
      bbox: parseBbox(json['bbox']),
      confidence: (json['confidence'] as num?)?.toDouble() ?? 1,
      relations: (json['relations'] as List<dynamic>? ?? [])
          .whereType<Map>()
          .map(
            (item) => RelationScore.fromJson(Map<String, dynamic>.from(item)),
          )
          .toList(),
      score: (json['score'] as num?)?.toDouble(),
      relationType: json['relation_type']?.toString(),
      phrase: json['phrase']?.toString(),
      related: json['related'] == true,
    );
  }
}

class PageData {
  const PageData({
    required this.pageNumber,
    required this.width,
    required this.height,
    required this.source,
    required this.results,
    required this.objects,
  });

  final int pageNumber;
  final int width;
  final int height;
  final String source;
  final List<TokenBox> results;
  final List<TokenBox> objects;

  factory PageData.fromJson(Map<String, dynamic> json) {
    return PageData(
      pageNumber: (json['page_number'] as num?)?.toInt() ?? 0,
      width: (json['width'] as num?)?.toInt() ?? 0,
      height: (json['height'] as num?)?.toInt() ?? 0,
      source: json['source']?.toString() ?? 'ocr',
      results: (json['results'] as List<dynamic>? ?? [])
          .whereType<Map>()
          .map((item) => TokenBox.fromJson(Map<String, dynamic>.from(item)))
          .toList(),
      objects: (json['objects'] as List<dynamic>? ?? [])
          .whereType<Map>()
          .map((item) => TokenBox.fromJson(Map<String, dynamic>.from(item)))
          .toList(),
    );
  }
}

class DocumentPayload {
  const DocumentPayload({
    required this.documentId,
    required this.filename,
    required this.docType,
    required this.pageCount,
    required this.pages,
    this.mode,
    this.rhymeId,
    this.rhymeTitle,
    this.rhymeText,
  });

  final String documentId;
  final String filename;
  final String docType;
  final int pageCount;
  final List<PageData> pages;
  final String? mode;
  final String? rhymeId;
  final String? rhymeTitle;
  final String? rhymeText;

  factory DocumentPayload.fromJson(Map<String, dynamic> json) {
    return DocumentPayload(
      documentId: json['document_id']?.toString() ?? '',
      filename: json['filename']?.toString() ?? 'document',
      docType: json['doc_type']?.toString() ?? 'image',
      pageCount: (json['page_count'] as num?)?.toInt() ?? 0,
      pages: (json['pages'] as List<dynamic>? ?? [])
          .whereType<Map>()
          .map((item) => PageData.fromJson(Map<String, dynamic>.from(item)))
          .toList(),
      mode: json['mode']?.toString(),
      rhymeId: json['rhyme_id']?.toString(),
      rhymeTitle: json['rhyme_title']?.toString(),
      rhymeText: json['rhyme_text']?.toString(),
    );
  }
}

class RhymeSummary {
  const RhymeSummary({
    required this.rhymeId,
    required this.title,
    required this.pageCount,
  });

  final String rhymeId;
  final String title;
  final int pageCount;

  factory RhymeSummary.fromJson(Map<String, dynamic> json) {
    return RhymeSummary(
      rhymeId: json['rhyme_id']?.toString() ?? '',
      title: json['title']?.toString() ?? 'Rhyme',
      pageCount: (json['page_count'] as num?)?.toInt() ?? 0,
    );
  }
}

class ExplanationPayload {
  const ExplanationPayload({required this.text, this.activityTitle});

  final String text;
  final String? activityTitle;
}

class Selection {
  const Selection({
    required this.selectedText,
    required this.selectedType,
    required this.bbox,
    required this.context,
    this.objectMeta,
  });

  final String selectedText;
  final String selectedType;
  final List<List<double>>? bbox;
  final List<TokenBox> context;
  final Map<String, dynamic>? objectMeta;

  bool get isPicture => selectedType == 'object';
}

class LibraryDoc {
  LibraryDoc({
    required this.localId,
    required this.filename,
    this.documentId,
    this.docType = 'image',
    this.status = 'uploading',
    this.error,
    this.pageCount = 0,
    this.pages = const [],
    this.page = 0,
    this.mode,
    this.rhymeId,
    this.rhymeTitle,
    this.rhymeText,
  });

  final String localId;
  String? documentId;
  String filename;
  String docType;
  String status;
  String? error;
  int pageCount;
  List<PageData> pages;
  int page;
  String? mode;
  String? rhymeId;
  String? rhymeTitle;
  String? rhymeText;

  PageData? get activePage {
    if (page < 0 || page >= pages.length) return null;
    return pages[page];
  }

  String get displayName {
    final title = rhymeTitle?.trim();
    if (title != null && title.isNotEmpty) return title;
    return filename;
  }

  void applyPayload(DocumentPayload data) {
    documentId = data.documentId;
    filename = data.filename;
    docType = data.docType;
    pageCount = data.pageCount;
    pages = data.pages;
    page = 0;
    status = 'ready';
    error = null;
    mode = data.mode;
    rhymeId = data.rhymeId;
    rhymeTitle = data.rhymeTitle;
    rhymeText = data.rhymeText;
  }
}

List<List<double>> parseBbox(dynamic raw) {
  if (raw is! List) return const [];
  return raw
      .whereType<List>()
      .map((point) => point.map((value) => (value as num).toDouble()).toList())
      .where((point) => point.length >= 2)
      .toList();
}

bool sameBox(List<List<double>>? a, List<List<double>>? b) {
  if (a == null || b == null || a.length != b.length || a.isEmpty) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i].length < 2 || b[i].length < 2) return false;
    if (a[i][0] != b[i][0] || a[i][1] != b[i][1]) return false;
  }
  return true;
}

List<double> bboxCenter(List<List<double>> bbox) {
  var x = 0.0;
  var y = 0.0;
  for (final point in bbox) {
    x += point[0];
    y += point[1];
  }
  return [x / bbox.length, y / bbox.length];
}
