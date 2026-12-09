import 'package:flutter/foundation.dart';
import 'package:flutter_tts/flutter_tts.dart';

/// On-device speech for kids mode. iOS rates are 0–1, where 0.5 is normal.
class SpeechService {
  SpeechService({FlutterTts? tts}) : _tts = tts ?? FlutterTts();

  final FlutterTts _tts;
  var _ready = false;
  var _epoch = 0;

  Future<void> init() async {
    if (_ready) return;
    await _tts.setLanguage('en-US');
    if (!kIsWeb) {
      await _tts.setIosAudioCategory(
        IosTextToSpeechAudioCategory.playback,
        [
          IosTextToSpeechAudioCategoryOptions.allowBluetooth,
          IosTextToSpeechAudioCategoryOptions.allowBluetoothA2DP,
        ],
        IosTextToSpeechAudioMode.spokenAudio,
      );
    }
    await _tts.awaitSpeakCompletion(true);
    _ready = true;
  }

  Future<void> stop() {
    _epoch += 1;
    return _tts.stop();
  }

  Future<void> speak(String text, {double rate = 0.45, double pitch = 1.05}) {
    return _speak(text, rate: rate, pitch: pitch, cancelPrevious: true);
  }

  Future<void> speakTap(String word, String? explanation) async {
    _epoch += 1;
    final epoch = _epoch;
    await _speak('"$word"', rate: 0.42, pitch: 1.08, cancelPrevious: false);
    if (epoch != _epoch) return;
    if (explanation != null && explanation.trim().isNotEmpty) {
      await _speak(explanation, rate: 0.45, pitch: 1.05, cancelPrevious: false);
    }
  }

  Future<void> speakRhyme(String? title, String body) async {
    final parts = <String>[
      if (title != null && title.trim().isNotEmpty) title.trim(),
      if (body.trim().isNotEmpty) body.trim(),
    ];
    await speak(parts.join('. '), rate: 0.4, pitch: 1.08);
  }

  Future<void> _speak(
    String text, {
    required double rate,
    required double pitch,
    required bool cancelPrevious,
  }) async {
    if (cancelPrevious) _epoch += 1;
    final epoch = _epoch;
    final cleaned = text.replaceAll(RegExp(r'\s+'), ' ').trim();
    if (cleaned.isEmpty) return;
    await init();
    if (epoch != _epoch) return;
    await _tts.stop();
    if (epoch != _epoch) return;
    await _tts.setSpeechRate(rate);
    await _tts.setPitch(pitch);
    await _tts.speak(cleaned);
  }
}
