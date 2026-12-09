import 'dart:math' as math;

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import 'app_controller.dart';
import 'kids_theme.dart';
import 'models.dart';
import 'widgets/context_panel.dart';
import 'widgets/page_stage.dart';

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.controller});

  final AppController controller;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  @override
  void initState() {
    super.initState();
    widget.controller.init();
  }

  AppController get controller => widget.controller;

  Future<void> _pickPhoto(ImageSource source) async {
    try {
      final file = await ImagePicker().pickImage(
        source: source,
        imageQuality: 90,
      );
      if (file == null) return;
      final name = _jpegName(file.name, file.path);
      await controller.uploadPath(file.path, filename: name);
    } on PlatformException catch (error) {
      controller.setUploadWarning(error.message ?? 'Could not open the photo.');
    }
  }

  Future<void> _pickFile() async {
    try {
      final result = await FilePicker.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['pdf', 'png', 'jpg', 'jpeg'],
      );
      final file = result?.files.single;
      final path = file?.path;
      if (file == null || path == null) {
        if (file != null && path == null) {
          controller.setUploadWarning(
            'That file could not be read on this phone.',
          );
        }
        return;
      }
      await controller.uploadPath(path, filename: file.name);
    } on PlatformException catch (error) {
      controller.setUploadWarning(error.message ?? 'Could not open that file.');
    }
  }

  String _pageSummary(PageData page) {
    final pictures = page.objects.isEmpty
        ? ''
        : ' · ${page.objects.length} pictures';
    final source = page.source == 'text_layer' ? 'text layer' : 'OCR';
    return '${page.results.length} tokens$pictures · $source';
  }

  String _jpegName(String name, String path) {
    final lowerPath = path.toLowerCase();
    if (lowerPath.endsWith('.jpg') ||
        lowerPath.endsWith('.jpeg') ||
        lowerPath.endsWith('.png')) {
      return name;
    }
    final stem = name.contains('.')
        ? name.substring(0, name.lastIndexOf('.'))
        : name;
    return '$stem.jpg';
  }

  void _openServerSheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) {
        return Padding(
          padding: EdgeInsets.only(
            bottom: MediaQuery.viewInsetsOf(context).bottom,
          ),
          child: ServerForm(controller: controller),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        return Scaffold(
          backgroundColor: Kids.paper,
          body: GridBackdrop(
            child: LayoutBuilder(
              builder: (context, constraints) {
                final wide = constraints.maxWidth >= 860;
                final sidebar = _Sidebar(
                  controller: controller,
                  fillHeight: wide,
                  onPickPhoto: () => _pickPhoto(ImageSource.gallery),
                  onTakePhoto: () => _pickPhoto(ImageSource.camera),
                  onPickFile: _pickFile,
                  onServer: _openServerSheet,
                );
                final main = _MainPane(
                  controller: controller,
                  pageSummary: _pageSummary,
                  onServer: _openServerSheet,
                  onPickPhoto: () => _pickPhoto(ImageSource.gallery),
                  onTakePhoto: () => _pickPhoto(ImageSource.camera),
                  onPickFile: _pickFile,
                );
                if (!wide) {
                  final contentHeight = math.max(
                    constraints.maxHeight * 0.8,
                    560.0,
                  );
                  return ListView(
                    children: [
                      sidebar,
                      const Divider(height: 4, thickness: 4, color: Kids.ink),
                      SizedBox(height: contentHeight, child: main),
                    ],
                  );
                }
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    SizedBox(width: 300, child: sidebar),
                    Expanded(child: main),
                  ],
                );
              },
            ),
          ),
        );
      },
    );
  }
}

class _Sidebar extends StatelessWidget {
  const _Sidebar({
    required this.controller,
    required this.fillHeight,
    required this.onPickPhoto,
    required this.onTakePhoto,
    required this.onPickFile,
    required this.onServer,
  });

  final AppController controller;
  final bool fillHeight;
  final VoidCallback onPickPhoto;
  final VoidCallback onTakePhoto;
  final VoidCallback onPickFile;
  final VoidCallback onServer;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: Kids.yellow,
      child: DecoratedBox(
        decoration: const BoxDecoration(
          border: Border(right: BorderSide(color: Kids.ink, width: 4)),
        ),
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 22, 16, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text.rich(
                  TextSpan(
                    style: Kids.display(22),
                    children: const [
                      TextSpan(text: 'Tap'),
                      TextSpan(
                        text: '2',
                        style: TextStyle(color: Kids.pink),
                      ),
                      TextSpan(text: 'Explain'),
                    ],
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  controller.kidsMode
                      ? 'Rhyme book learning for kids'
                      : 'Context-aware document reasoning',
                  style: Kids.body(13),
                ),
                const SizedBox(height: 16),
                _ModeToggle(
                  value: controller.kidsMode,
                  onChanged: (value) => controller.setKidsMode(value),
                ),
                if (!controller.kidsMode) ...[
                  const SizedBox(height: 12),
                  BrutalButton(
                    label: 'Photo library',
                    onPressed: controller.isUploading ? null : onPickPhoto,
                  ),
                  const SizedBox(height: 8),
                  BrutalButton(
                    label: 'Take a photo',
                    fill: Kids.white,
                    onPressed: controller.isUploading ? null : onTakePhoto,
                  ),
                  const SizedBox(height: 8),
                  BrutalButton(
                    label: 'PDF or image file',
                    fill: Kids.white,
                    onPressed: controller.isUploading ? null : onPickFile,
                  ),
                ],
                const SizedBox(height: 16),
                if (fillHeight)
                  Expanded(child: _libraryList())
                else
                  _libraryList(),
                BrutalButton(
                  label: controller.serverOk
                      ? 'Server connected'
                      : 'Set server address',
                  fill: controller.serverOk ? Kids.lime : Kids.white,
                  onPressed: onServer,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _libraryList() {
    return ListView(
      shrinkWrap: !fillHeight,
      physics: fillHeight ? null : const NeverScrollableScrollPhysics(),
      children: [
        if (controller.kidsMode) ...[
          Text('RHYME BOOKS', style: Kids.body(12)),
          const SizedBox(height: 8),
          if (controller.rhymesLoading)
            Text('Loading rhymes…', style: Kids.body(14))
          else if (controller.rhymes.isEmpty)
            Text(
              'No rhymes yet. On your computer, run python research/build_dataset.py.',
              style: Kids.body(13, weight: FontWeight.w700),
            )
          else
            for (final rhyme in controller.rhymes)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _LibraryTile(
                  badge: 'RHY',
                  title: rhyme.title,
                  meta: '${rhyme.pageCount} page${rhyme.pageCount == 1 ? '' : 's'}',
                  active: false,
                  onTap: () => controller.openRhyme(rhyme.rhymeId),
                ),
              ),
          const SizedBox(height: 8),
        ],
        Text('LIBRARY', style: Kids.body(12)),
        const SizedBox(height: 8),
        if (controller.documents.isEmpty)
          Text('No documents yet.', style: Kids.body(13))
        else
          for (final doc in controller.documents)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _docTile(doc),
            ),
      ],
    );
  }

  Widget _docTile(LibraryDoc doc) {
    final ready = doc.status == 'ready';
    final subtitle = switch (doc.status) {
      'uploading' => 'Uploading…',
      'error' => doc.error ?? 'Failed',
      _ => '${doc.pageCount} page${doc.pageCount == 1 ? '' : 's'}',
    };
    final badge = doc.mode == 'rhyme_kids'
        ? 'RHY'
        : doc.docType == 'pdf'
        ? 'PDF'
        : 'IMG';
    return _LibraryTile(
      badge: badge,
      title: doc.displayName,
      meta: subtitle,
      active: doc.localId == controller.activeDocumentId,
      onTap: ready ? () => controller.selectDocument(doc.localId) : null,
    );
  }
}

class _ModeToggle extends StatelessWidget {
  const _ModeToggle({required this.value, required this.onChanged});

  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: Kids.card(radius: 10),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      child: Row(
        children: [
          Checkbox(
            value: value,
            activeColor: Kids.pink,
            onChanged: (next) => onChanged(next ?? false),
          ),
          Expanded(child: Text('Kids rhyme mode', style: Kids.body(15))),
        ],
      ),
    );
  }
}

class _LibraryTile extends StatelessWidget {
  const _LibraryTile({
    required this.badge,
    required this.title,
    required this.meta,
    required this.active,
    required this.onTap,
  });

  final String badge;
  final String title;
  final String meta;
  final bool active;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: Kids.card(
            fill: active ? Kids.pink : Kids.white,
            radius: 10,
            shadow: active ? 5 : 3,
          ),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 26,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: Kids.lime,
                  borderRadius: BorderRadius.circular(6),
                  border: Border.all(color: Kids.ink, width: 2),
                ),
                child: Text(badge, style: Kids.body(11)),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Kids.body(15),
                    ),
                    Text(
                      meta,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: Kids.body(12, weight: FontWeight.w700),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MainPane extends StatelessWidget {
  const _MainPane({
    required this.controller,
    required this.pageSummary,
    required this.onServer,
    required this.onPickPhoto,
    required this.onTakePhoto,
    required this.onPickFile,
  });

  final AppController controller;
  final String Function(PageData page) pageSummary;
  final VoidCallback onServer;
  final VoidCallback onPickPhoto;
  final VoidCallback onTakePhoto;
  final VoidCallback onPickFile;

  @override
  Widget build(BuildContext context) {
    final kids = controller.effectiveKidsMode;
    return Padding(
      padding: const EdgeInsets.fromLTRB(28, 28, 32, 28),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _Header(kids: kids),
          if (controller.uploadWarning != null) ...[
            const SizedBox(height: 12),
            Text(
              controller.uploadWarning!,
              style: Kids.body(14, color: const Color(0xFFA3342A)),
            ),
          ],
          if (controller.baseUrl.isNotEmpty && !controller.serverOk) ...[
            const SizedBox(height: 12),
            Text(
              controller.checkingServer
                  ? 'Checking the server…'
                  : (controller.serverError ?? 'Server is not reachable.'),
              style: Kids.body(14),
            ),
          ],
          const SizedBox(height: 18),
          Container(height: 4, color: Kids.ink),
          const SizedBox(height: 22),
          Expanded(child: _body(kids)),
        ],
      ),
    );
  }

  Widget _body(bool kids) {
    if (controller.baseUrl.isEmpty) {
      return Align(
        alignment: Alignment.topLeft,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 520),
          child: Container(
            padding: const EdgeInsets.all(22),
            decoration: Kids.card(radius: 14, border: 3, shadow: 5),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Connect this app to the server on your computer.',
                  style: Kids.display(22),
                ),
                const SizedBox(height: 8),
                Text(
                  'Both need the same Wi‑Fi. The address looks like http://192.168.1.20:8000.',
                  style: Kids.body(15, weight: FontWeight.w700),
                ),
                const SizedBox(height: 16),
                BrutalButton(label: 'Set server address', onPressed: onServer),
              ],
            ),
          ),
        ),
      );
    }

    final doc = controller.activeDocument;
    if (doc == null) {
      return _EmptyLibrary(
        kidsMode: controller.kidsMode,
        onPickPhoto: onPickPhoto,
        onTakePhoto: onTakePhoto,
        onPickFile: onPickFile,
      );
    }
    if (doc.status == 'uploading') {
      return Align(
        alignment: Alignment.topLeft,
        child: Container(
          padding: const EdgeInsets.all(22),
          decoration: Kids.card(radius: 14, shadow: 5),
          child: Text('Processing “${doc.filename}”…', style: Kids.body(16)),
        ),
      );
    }
    if (doc.status == 'error') {
      return Align(
        alignment: Alignment.topLeft,
        child: Container(
          padding: const EdgeInsets.all(22),
          decoration: Kids.card(radius: 14, shadow: 5),
          child: Text(
            doc.error ?? 'Something went wrong.',
            style: Kids.body(16, color: const Color(0xFFA3342A)),
          ),
        ),
      );
    }

    final page = doc.activePage;
    final documentId = doc.documentId;
    if (page == null || documentId == null) {
      return Text('This document has no pages.', style: Kids.body(16));
    }

    return LayoutBuilder(
      builder: (context, constraints) {
        final pageColumn = Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    pageSummary(page),
                    style: Kids.body(15, weight: FontWeight.w700),
                  ),
                ),
                BrutalButton(
                  label: 'Prev',
                  fill: Kids.yellow,
                  onPressed: doc.page > 0
                      ? () => controller.setPage(doc.page - 1)
                      : null,
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  child: Text(
                    '${doc.page + 1} / ${doc.pageCount}',
                    style: Kids.body(14),
                  ),
                ),
                BrutalButton(
                  label: 'Next',
                  fill: Kids.yellow,
                  onPressed: doc.page + 1 < doc.pageCount
                      ? () => controller.setPage(doc.page + 1)
                      : null,
                ),
              ],
            ),
            if (kids) ...[
              const SizedBox(height: 10),
              _SoundBar(
                speaking: controller.speaking,
                canReplay: controller.selection?.selectedText != null,
                onPlay: controller.playRhyme,
                onReplay: controller.replayTap,
                onStop: controller.stopSound,
              ),
            ],
            const SizedBox(height: 12),
            Expanded(
              child: PageStage(
                imageUrl: controller.api.pageUrl(documentId, doc.page),
                page: page,
                selection: controller.selection,
                showRelations: controller.showRelations,
                clickPoint: controller.clickPoint,
                onTapImage: controller.tapAt,
              ),
            ),
            if (controller.contextError != null) ...[
              const SizedBox(height: 8),
              Text(
                controller.contextError!,
                style: Kids.body(14, color: const Color(0xFFA3342A)),
              ),
            ],
          ],
        );
        final panel = ContextPanel(
          kidsMode: kids,
          selection: controller.selection,
          explanation: controller.explanation,
          activityTitle: controller.activityTitle,
          explanationLoading: controller.explanationLoading,
          explanationError: controller.explanationError,
          showRelations: controller.showRelations,
          onToggleRelations: controller.toggleRelations,
          speaking: controller.speaking,
          onSpeakWord: controller.speakWord,
          onSpeakExplanation: controller.speakExplanation,
        );
        if (constraints.maxWidth < 780) {
          return Column(
            children: [
              Expanded(flex: 3, child: pageColumn),
              const SizedBox(height: 16),
              Expanded(flex: 2, child: panel),
            ],
          );
        }
        return Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(flex: 16, child: pageColumn),
            const SizedBox(width: 28),
            SizedBox(width: 340, child: panel),
          ],
        );
      },
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.kids});

  final bool kids;

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 24,
      runSpacing: 16,
      crossAxisAlignment: WrapCrossAlignment.start,
      children: [
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 6,
                ),
                decoration: Kids.card(fill: Kids.yellow, radius: 0),
                child: Text(
                  kids
                      ? 'Rhyme book explorer'
                      : 'Context-aware document reasoning',
                  style: Kids.display(28),
                ),
              ),
              const SizedBox(height: 10),
              Text(
                kids
                    ? 'Tap a word or picture to hear it — or press Play rhyme for the full verse.'
                    : 'Tap a word to see its spatial context, ahead of multimodal fusion.',
                style: Kids.body(16, weight: FontWeight.w700),
              ),
            ],
          ),
        ),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: Kids.card(radius: 12),
          child: Wrap(
            spacing: 16,
            runSpacing: 8,
            children: const [
              _LegendItem(
                color: Kids.blue,
                code: 'SCP',
                label: 'Spatial proximity',
              ),
              _LegendItem(
                color: Kids.lime,
                code: 'TSS',
                label: 'Semantic similarity',
              ),
              _LegendItem(
                color: Kids.orange,
                code: 'VA',
                label: 'Visual affinity',
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _LegendItem extends StatelessWidget {
  const _LegendItem({
    required this.color,
    required this.code,
    required this.label,
  });

  final Color color;
  final String code;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 12,
          height: 12,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(3),
            border: Border.all(color: Kids.ink, width: 2),
          ),
        ),
        const SizedBox(width: 6),
        Text(code, style: Kids.body(13)),
        const SizedBox(width: 4),
        Text(label, style: Kids.body(13)),
      ],
    );
  }
}

class _SoundBar extends StatelessWidget {
  const _SoundBar({
    required this.speaking,
    required this.canReplay,
    required this.onPlay,
    required this.onReplay,
    required this.onStop,
  });

  final bool speaking;
  final bool canReplay;
  final VoidCallback onPlay;
  final VoidCallback onReplay;
  final VoidCallback onStop;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: Kids.card(radius: 12),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          BrutalButton(label: 'Play rhyme', onPressed: onPlay),
          BrutalButton(
            label: 'Hear tap',
            fill: Kids.white,
            onPressed: canReplay ? onReplay : null,
          ),
          BrutalButton(
            label: 'Stop',
            fill: Kids.white,
            onPressed: speaking ? onStop : null,
          ),
          if (speaking) Text('Speaking…', style: Kids.body(14)),
        ],
      ),
    );
  }
}

class _EmptyLibrary extends StatelessWidget {
  const _EmptyLibrary({
    required this.kidsMode,
    required this.onPickPhoto,
    required this.onTakePhoto,
    required this.onPickFile,
  });

  final bool kidsMode;
  final VoidCallback onPickPhoto;
  final VoidCallback onTakePhoto;
  final VoidCallback onPickFile;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topLeft,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 560),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              kidsMode ? 'Pick a rhyme' : 'Bring a document',
              style: Kids.display(28),
            ),
            const SizedBox(height: 8),
            Text(
              kidsMode
                  ? 'Choose a rhyme book from the yellow panel.'
                  : 'Add a scanned page, a photo, or a PDF. Then tap a word.',
              style: Kids.body(15, weight: FontWeight.w700),
            ),
            if (!kidsMode) ...[
              const SizedBox(height: 16),
              BrutalButton(label: 'Choose a photo', onPressed: onPickPhoto),
              const SizedBox(height: 8),
              BrutalButton(
                label: 'Take a photo',
                fill: Kids.white,
                onPressed: onTakePhoto,
              ),
              const SizedBox(height: 8),
              BrutalButton(
                label: 'Choose a PDF',
                fill: Kids.white,
                onPressed: onPickFile,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class ServerForm extends StatefulWidget {
  const ServerForm({super.key, required this.controller});

  final AppController controller;

  @override
  State<ServerForm> createState() => _ServerFormState();
}

class _ServerFormState extends State<ServerForm> {
  late final TextEditingController _url = TextEditingController(
    text: widget.controller.baseUrl,
  );
  var _saving = false;

  @override
  void dispose() {
    _url.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    final ok = await widget.controller.saveServer(_url.text);
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final error = widget.controller.serverError;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Server on your computer', style: Kids.display(22)),
          const SizedBox(height: 8),
          Text(
            'On this computer use http://127.0.0.1:8000. On a phone, use the computer’s Wi‑Fi address.',
            style: Kids.body(14, weight: FontWeight.w700),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _url,
            keyboardType: TextInputType.url,
            autocorrect: false,
            style: Kids.body(15),
            decoration: InputDecoration(
              labelText: 'Address',
              hintText: 'http://127.0.0.1:8000',
              labelStyle: Kids.body(13),
              filled: true,
              fillColor: Kids.white,
              enabledBorder: const OutlineInputBorder(
                borderSide: BorderSide(color: Kids.ink, width: 3),
              ),
              focusedBorder: const OutlineInputBorder(
                borderSide: BorderSide(color: Kids.ink, width: 3),
              ),
            ),
            onSubmitted: (_) => _save(),
          ),
          if (error != null && !widget.controller.serverOk) ...[
            const SizedBox(height: 8),
            Text(error, style: Kids.body(14, color: const Color(0xFFA3342A))),
          ],
          const SizedBox(height: 12),
          BrutalButton(
            label: _saving ? 'Checking…' : 'Save and test',
            onPressed: _saving ? null : _save,
          ),
        ],
      ),
    );
  }
}
