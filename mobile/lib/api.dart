import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';

import 'models.dart';

class ApiException implements Exception {
  ApiException(this.message);

  final String message;

  @override
  String toString() => message;
}

class Tap2ExplainApi {
  Tap2ExplainApi({http.Client? client, String? baseUrl})
    : _client = client ?? http.Client(),
      baseUrl = normalizeBaseUrl(baseUrl ?? '');

  final http.Client _client;
  String baseUrl;

  void setBaseUrl(String value) {
    baseUrl = normalizeBaseUrl(value);
  }

  Uri _uri(String path) {
    if (baseUrl.isEmpty) {
      throw ApiException('Set the server address first.');
    }
    return Uri.parse('$baseUrl$path');
  }

  Future<void> checkHealth() async {
    final response = await _send(() => _client.get(_uri('/health')));
    _decode(response);
  }

  Future<DocumentPayload> uploadFile(String path, {String? filename}) async {
    final name = filename ?? path.split(Platform.pathSeparator).last;
    final request = http.MultipartRequest('POST', _uri('/api/document'));
    request.files.add(
      await http.MultipartFile.fromPath(
        'file',
        path,
        filename: name,
        contentType: _contentTypeFor(name),
      ),
    );
    final streamed = await _send(() => _client.send(request));
    final response = await http.Response.fromStream(streamed);
    return DocumentPayload.fromJson(_decodeObject(response));
  }

  Future<List<RhymeSummary>> listRhymes() async {
    final response = await _send(() => _client.get(_uri('/api/rhymes')));
    final data = _decode(response);
    if (data is! List) {
      throw ApiException('Unexpected rhyme list from the server.');
    }
    return data
        .whereType<Map>()
        .map((item) => RhymeSummary.fromJson(Map<String, dynamic>.from(item)))
        .toList();
  }

  Future<DocumentPayload> openRhyme(String rhymeId) async {
    final response = await _send(
      () => _client.post(_uri('/api/rhymes/$rhymeId/open')),
    );
    return DocumentPayload.fromJson(_decodeObject(response));
  }

  Future<Selection?> getContext({
    required String documentId,
    required int page,
    required double x,
    required double y,
    required String mode,
  }) async {
    final response = await _send(
      () => _client.post(
        _uri('/api/context'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'document_id': documentId,
          'page': page,
          'x': x.round(),
          'y': y.round(),
          'mode': mode,
        }),
      ),
    );
    final data = _decodeObject(response);
    final text = data['selected_text']?.toString();
    if (text == null || text.isEmpty) return null;
    return Selection(
      selectedText: text,
      selectedType: data['selected_type']?.toString() ?? 'text',
      bbox: parseBbox(data['bbox']),
      context: (data['context'] as List<dynamic>? ?? [])
          .whereType<Map>()
          .map((item) => TokenBox.fromJson(Map<String, dynamic>.from(item)))
          .toList(),
      objectMeta: data['object_meta'] is Map
          ? Map<String, dynamic>.from(data['object_meta'] as Map)
          : null,
    );
  }

  Future<ExplanationPayload> getExplanation({
    required String documentId,
    required int page,
    required double x,
    required double y,
    required String mode,
  }) async {
    final response = await _send(
      () => _client.post(
        _uri('/api/explain'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'document_id': documentId,
          'page': page,
          'x': x.round(),
          'y': y.round(),
          'mode': mode,
        }),
      ),
    );
    final data = _decodeObject(response);
    final activity = data['activity'];
    return ExplanationPayload(
      text: data['explanation']?.toString() ?? '',
      activityTitle: activity is Map ? activity['title']?.toString() : null,
    );
  }

  String pageUrl(String documentId, int page) {
    return '$baseUrl/api/document/$documentId/page/$page';
  }

  Future<T> _send<T>(Future<T> Function() call) async {
    try {
      return await call().timeout(const Duration(seconds: 90));
    } on ApiException {
      rethrow;
    } on SocketException {
      throw ApiException(
        'Cannot reach the server. Use your computer’s Wi‑Fi address, and keep the phone on the same network.',
      );
    } catch (error) {
      throw ApiException(error.toString());
    }
  }

  dynamic _decode(http.Response response) {
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(_errorDetail(response));
    }
    if (response.body.isEmpty) return null;
    try {
      return jsonDecode(response.body);
    } catch (_) {
      throw ApiException('The server returned something that was not JSON.');
    }
  }

  Map<String, dynamic> _decodeObject(http.Response response) {
    final data = _decode(response);
    if (data is Map) return Map<String, dynamic>.from(data);
    throw ApiException('Unexpected response from the server.');
  }

  String _errorDetail(http.Response response) {
    try {
      final data = jsonDecode(response.body);
      if (data is Map && data['detail'] != null) {
        final detail = data['detail'];
        if (detail is String) return detail;
        return detail.toString();
      }
    } catch (_) {}
    if (response.reasonPhrase != null && response.reasonPhrase!.isNotEmpty) {
      return response.reasonPhrase!;
    }
    return 'Request failed (${response.statusCode}).';
  }

  MediaType _contentTypeFor(String filename) {
    final lower = filename.toLowerCase();
    if (lower.endsWith('.png')) return MediaType('image', 'png');
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
      return MediaType('image', 'jpeg');
    }
    if (lower.endsWith('.pdf')) return MediaType('application', 'pdf');
    throw ApiException('Only JPG, PNG, and PDF files are supported.');
  }
}

String normalizeBaseUrl(String raw) {
  var value = raw.trim();
  if (value.isEmpty) return '';
  if (!value.startsWith('http://') && !value.startsWith('https://')) {
    value = 'http://$value';
  }
  while (value.endsWith('/')) {
    value = value.substring(0, value.length - 1);
  }
  return value;
}
