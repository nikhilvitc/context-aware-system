import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:tap2explain/api.dart';
import 'package:tap2explain/app_controller.dart';
import 'package:tap2explain/main.dart';

void main() {
  testWidgets('asks for a server address on first launch', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final controller = AppController(
      api: Tap2ExplainApi(client: _OkClient(), baseUrl: ''),
    );

    await tester.pumpWidget(Tap2ExplainApp(controller: controller));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.text('Set server address'), findsWidgets);
  });
}

class _OkClient extends http.BaseClient {
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    return http.StreamedResponse(
      Stream<List<int>>.value('{"status":"ok"}'.codeUnits),
      200,
    );
  }
}
