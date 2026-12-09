import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:tap2explain/api.dart';
import 'package:tap2explain/geometry.dart';
import 'package:tap2explain/models.dart';
import 'package:test/test.dart';

void main() {
  test('maps a screen tap into image pixels', () {
    final point = imagePointForTap(
      localX: 50,
      localY: 25,
      viewWidth: 100,
      viewHeight: 200,
      imageWidth: 1000,
      imageHeight: 800,
    );
    expect(point.x, 500);
    expect(point.y, 100);
  });

  test('clamps taps that land outside the page', () {
    final point = imagePointForTap(
      localX: -10,
      localY: 500,
      viewWidth: 100,
      viewHeight: 100,
      imageWidth: 200,
      imageHeight: 200,
    );
    expect(point.x, 0);
    expect(point.y, 200);
  });

  test('normalizes a server address', () {
    expect(
      normalizeBaseUrl(' 192.168.1.20:8000/ '),
      'http://192.168.1.20:8000',
    );
    expect(normalizeBaseUrl('http://127.0.0.1:8000/'), 'http://127.0.0.1:8000');
    expect(normalizeBaseUrl(''), '');
  });

  test('reads a document payload', () {
    final doc = DocumentPayload.fromJson({
      'document_id': 'abc',
      'filename': 'cow.png',
      'doc_type': 'image',
      'page_count': 1,
      'mode': 'rhyme_kids',
      'rhyme_title': 'The Cow',
      'pages': [
        {
          'page_number': 0,
          'width': 800,
          'height': 600,
          'source': 'ocr',
          'results': [
            {
              'text': 'moo',
              'bbox': [
                [1, 2],
                [3, 2],
                [3, 4],
              ],
              'confidence': 0.9,
            },
          ],
          'objects': [
            {
              'label': 'cow',
              'bbox': [
                [10, 10],
                [20, 10],
                [20, 30],
              ],
            },
          ],
        },
      ],
    });

    expect(doc.rhymeTitle, 'The Cow');
    expect(doc.pages.single.results.single.text, 'moo');
    expect(doc.pages.single.objects.single.text, 'cow');
    expect(
      sameBox(doc.pages.single.results.single.bbox, [
        [1, 2],
        [3, 2],
        [3, 4],
      ]),
      isTrue,
    );
  });

  test('surfaces the server error detail', () async {
    final api = Tap2ExplainApi(
      baseUrl: 'http://example.test',
      client: _ScriptedClient(
        status: 400,
        body: '{"detail":"Only JPG, PNG, and PDF files are supported."}',
      ),
    );

    expect(
      () => api.checkHealth(),
      throwsA(
        isA<ApiException>().having(
          (error) => error.message,
          'message',
          'Only JPG, PNG, and PDF files are supported.',
        ),
      ),
    );
  });
}

class _ScriptedClient extends http.BaseClient {
  _ScriptedClient({required this.status, required this.body});

  final int status;
  final String body;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    return http.StreamedResponse(
      Stream<List<int>>.value(utf8.encode(body)),
      status,
      headers: {'content-type': 'application/json'},
    );
  }
}
