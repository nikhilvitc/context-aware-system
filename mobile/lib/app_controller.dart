import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'models.dart';
import 'speech.dart';

class AppController extends ChangeNotifier {
  AppController({
    Tap2ExplainApi? api,
    SpeechService? speech,
    SharedPreferences? preferences,
  }) : api = api ?? Tap2ExplainApi(),
       speech = speech ?? SpeechService(),
       _preferences = preferences;

  static const _urlKey = 'api_base_url';

  final Tap2ExplainApi api;
  final SpeechService speech;
  SharedPreferences? _preferences;

  final List<LibraryDoc> documents = [];
  final List<RhymeSummary> rhymes = [];

  String? activeDocumentId;
  bool kidsMode = false;
  bool showRelations = true;
  bool speaking = false;
  bool rhymesLoading = false;
  bool serverOk = false;
  bool checkingServer = false;
  String? uploadWarning;
  String? serverError;

  List<double>? clickPoint;
  Selection? selection;
  String? contextError;
  String? explanation;
  String? activityTitle;
  bool explanationLoading = false;
  String? explanationError;

  int _localSeq = 0;
  int _tapGen = 0;
  int _speakGen = 0;

  String get baseUrl => api.baseUrl;

  LibraryDoc? get activeDocument {
    for (final doc in documents) {
      if (doc.localId == activeDocumentId) return doc;
    }
    return null;
  }

  bool get effectiveKidsMode =>
      kidsMode || activeDocument?.mode == 'rhyme_kids';

  bool get isUploading => documents.any((doc) => doc.status == 'uploading');

  Future<void> init() async {
    _preferences ??= await SharedPreferences.getInstance();
    final saved = _preferences?.getString(_urlKey);
    if (saved != null && saved.isNotEmpty) {
      api.setBaseUrl(saved);
      notifyListeners();
      await checkServer();
    }
  }

  Future<bool> saveServer(String raw) async {
    final normalized = normalizeBaseUrl(raw);
    if (normalized.isEmpty) {
      serverError = 'Enter the server address, like http://192.168.1.20:8000';
      serverOk = false;
      notifyListeners();
      return false;
    }
    api.setBaseUrl(normalized);
    _preferences ??= await SharedPreferences.getInstance();
    await _preferences!.setString(_urlKey, normalized);
    return checkServer();
  }

  Future<bool> checkServer() async {
    if (api.baseUrl.isEmpty) {
      serverOk = false;
      serverError = 'Enter the server address.';
      notifyListeners();
      return false;
    }
    checkingServer = true;
    serverError = null;
    notifyListeners();
    try {
      await api.checkHealth();
      serverOk = true;
      serverError = null;
      if (kidsMode) {
        unawaited(loadRhymes());
      }
      return true;
    } on ApiException catch (error) {
      serverOk = false;
      serverError = error.message;
      return false;
    } finally {
      checkingServer = false;
      notifyListeners();
    }
  }

  Future<void> setKidsMode(bool value) async {
    kidsMode = value;
    notifyListeners();
    if (value) await loadRhymes();
  }

  Future<void> loadRhymes() async {
    rhymesLoading = true;
    notifyListeners();
    try {
      final list = await api.listRhymes();
      rhymes
        ..clear()
        ..addAll(list);
    } catch (_) {
      rhymes.clear();
    } finally {
      rhymesLoading = false;
      notifyListeners();
    }
  }

  Future<void> uploadPath(String path, {String? filename}) async {
    uploadWarning = null;
    final localId = _nextId();
    documents.add(
      LibraryDoc(
        localId: localId,
        filename: filename ?? path.split('/').last,
        docType: _guessType(filename ?? path),
      ),
    );
    notifyListeners();
    try {
      final data = await api.uploadFile(path, filename: filename);
      _doc(localId)?.applyPayload(data);
      activeDocumentId = localId;
      _resetSelection();
    } on ApiException catch (error) {
      final doc = _doc(localId);
      if (doc != null) {
        doc.status = 'error';
        doc.error = error.message;
      }
    } catch (error) {
      final doc = _doc(localId);
      if (doc != null) {
        doc.status = 'error';
        doc.error = error.toString();
      }
    }
    notifyListeners();
  }

  void setUploadWarning(String? message) {
    uploadWarning = message;
    notifyListeners();
  }

  Future<void> openRhyme(String rhymeId) async {
    final localId = _nextId();
    documents.add(
      LibraryDoc(localId: localId, filename: rhymeId, mode: 'rhyme_kids'),
    );
    kidsMode = true;
    notifyListeners();
    try {
      final data = await api.openRhyme(rhymeId);
      _doc(localId)?.applyPayload(data);
      activeDocumentId = localId;
      _resetSelection();
    } on ApiException catch (error) {
      final doc = _doc(localId);
      if (doc != null) {
        doc.status = 'error';
        doc.error = error.message;
      }
    }
    notifyListeners();
  }

  void selectDocument(String localId) {
    if (localId == activeDocumentId) return;
    activeDocumentId = localId;
    _resetSelection();
    notifyListeners();
  }

  void setPage(int page) {
    final doc = activeDocument;
    if (doc == null) return;
    doc.page = page;
    _resetSelection();
    notifyListeners();
  }

  void toggleRelations(bool value) {
    showRelations = value;
    notifyListeners();
  }

  Future<void> tapAt(double x, double y) async {
    final doc = activeDocument;
    final documentId = doc?.documentId;
    if (doc == null || documentId == null) return;

    final gen = ++_tapGen;
    _speakGen += 1;
    unawaited(speech.stop());
    speaking = false;
    final page = doc.page;
    final mode = effectiveKidsMode ? 'rhyme_kids' : 'default';
    final kids = effectiveKidsMode;

    clickPoint = [x, y];
    contextError = null;
    explanation = null;
    explanationError = null;
    activityTitle = null;
    explanationLoading = true;
    selection = null;
    notifyListeners();

    try {
      final found = await api.getContext(
        documentId: documentId,
        page: page,
        x: x,
        y: y,
        mode: mode,
      );
      if (gen != _tapGen) return;
      if (found == null) {
        selection = null;
        contextError = kids
            ? 'Nothing found there — try a word or a picture.'
            : 'No text found near that point.';
      } else {
        selection = found;
      }
    } on ApiException catch (error) {
      if (gen != _tapGen) return;
      selection = null;
      contextError = error.message;
    }
    notifyListeners();

    try {
      final result = await api.getExplanation(
        documentId: documentId,
        page: page,
        x: x,
        y: y,
        mode: mode,
      );
      if (gen != _tapGen) return;
      explanation = result.text;
      activityTitle = result.activityTitle;
    } on ApiException catch (error) {
      if (gen != _tapGen) return;
      explanationError = error.message;
    } finally {
      if (gen == _tapGen) {
        explanationLoading = false;
        notifyListeners();
      }
    }

    final word = selection?.selectedText;
    final spoken = explanation;
    if (gen == _tapGen &&
        kids &&
        word != null &&
        spoken != null &&
        spoken.isNotEmpty) {
      await runSpeak(() => speech.speakTap(word, spoken));
    }
  }

  Future<void> playRhyme() async {
    final doc = activeDocument;
    if (doc == null) return;
    final body =
        doc.rhymeText ??
        doc.activePage?.results.map((token) => token.text).join(' ') ??
        '';
    await runSpeak(() => speech.speakRhyme(doc.displayName, body));
  }

  Future<void> replayTap() async {
    final word = selection?.selectedText;
    if (word == null) return;
    await runSpeak(() => speech.speakTap(word, explanation));
  }

  Future<void> speakWord() async {
    final word = selection?.selectedText;
    if (word == null) return;
    await runSpeak(() => speech.speak(word, rate: 0.42, pitch: 1.08));
  }

  Future<void> speakExplanation() async {
    final text = explanation;
    if (text == null || text.isEmpty) return;
    await runSpeak(() => speech.speak(text, rate: 0.45, pitch: 1.05));
  }

  Future<void> stopSound() async {
    _speakGen += 1;
    await speech.stop();
    speaking = false;
    notifyListeners();
  }

  Future<void> runSpeak(Future<void> Function() fn) async {
    final gen = ++_speakGen;
    speaking = true;
    notifyListeners();
    try {
      await fn();
    } finally {
      if (_speakGen == gen) {
        speaking = false;
        notifyListeners();
      }
    }
  }

  void _resetSelection() {
    _tapGen += 1;
    _speakGen += 1;
    unawaited(speech.stop());
    speaking = false;
    clickPoint = null;
    selection = null;
    contextError = null;
    explanation = null;
    explanationError = null;
    activityTitle = null;
    explanationLoading = false;
  }

  LibraryDoc? _doc(String localId) {
    for (final doc in documents) {
      if (doc.localId == localId) return doc;
    }
    return null;
  }

  String _nextId() {
    _localSeq += 1;
    return 'doc-${DateTime.now().millisecondsSinceEpoch}-$_localSeq';
  }

  String _guessType(String path) {
    return path.toLowerCase().endsWith('.pdf') ? 'pdf' : 'image';
  }
}
