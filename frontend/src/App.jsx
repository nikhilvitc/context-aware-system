import { useEffect, useRef, useState } from "react";
import Sidebar from "./components/Sidebar.jsx";
import ImageStage from "./components/ImageStage.jsx";
import PageNav from "./components/PageNav.jsx";
import ContextPanel from "./components/ContextPanel.jsx";
import RelationLegend from "./components/RelationLegend.jsx";
import EmptyState from "./components/EmptyState.jsx";
import SoundBar from "./components/SoundBar.jsx";
import {
  uploadDocument,
  documentPageUrl,
  getContext,
  getExplanation,
  listRhymes,
  openRhyme,
} from "./api.js";
import { speak, speakRhyme, speakTap, speechSupported, stopSpeech } from "./speech.js";

let localIdCounter = 0;
function makeLocalId() {
  localIdCounter += 1;
  return `doc-${Date.now()}-${localIdCounter}`;
}

export default function App() {
  const [documents, setDocuments] = useState([]);
  const [activeDocumentId, setActiveDocumentId] = useState(null);
  const [uploadWarning, setUploadWarning] = useState(null);

  const [clickPoint, setClickPoint] = useState(null);
  const [selection, setSelection] = useState(null);
  const [contextError, setContextError] = useState(null);

  const [explanation, setExplanation] = useState(null);
  const [explanationLoading, setExplanationLoading] = useState(false);
  const [explanationError, setExplanationError] = useState(null);
  const [activity, setActivity] = useState(null);

  const [showRelations, setShowRelations] = useState(true);
  const [kidsMode, setKidsMode] = useState(false);
  const [rhymes, setRhymes] = useState([]);
  const [rhymesLoading, setRhymesLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const speakGen = useRef(0);

  const apiMode = kidsMode ? "rhyme_kids" : "default";

  const runSpeak = async (fn) => {
    const gen = ++speakGen.current;
    setSpeaking(true);
    try {
      await fn();
    } finally {
      if (speakGen.current === gen) setSpeaking(false);
    }
  };

  const handleStopSound = () => {
    speakGen.current += 1;
    stopSpeech();
    setSpeaking(false);
  };

  const patchDocument = (localId, patch) => {
    setDocuments((prev) =>
      prev.map((doc) => (doc.id === localId ? { ...doc, ...patch } : doc))
    );
  };

  const resetSelectionState = () => {
    handleStopSound();
    setClickPoint(null);
    setSelection(null);
    setContextError(null);
    setExplanation(null);
    setExplanationError(null);
    setActivity(null);
  };

  useEffect(() => {
    if (!kidsMode) return;
    setRhymesLoading(true);
    listRhymes()
      .then(setRhymes)
      .catch(() => setRhymes([]))
      .finally(() => setRhymesLoading(false));
  }, [kidsMode]);

  const handleFilesSelected = (accepted, rejected) => {
    if (rejected.length > 0) {
      setUploadWarning(
        `Skipped unsupported file${rejected.length === 1 ? "" : "s"}: ${rejected.join(", ")}`
      );
    } else {
      setUploadWarning(null);
    }

    accepted.forEach((file) => {
      const localId = makeLocalId();

      setDocuments((prev) => [
        ...prev,
        {
          id: localId,
          documentId: null,
          filename: file.name,
          docType: file.type === "application/pdf" ? "pdf" : "image",
          status: "uploading",
          pageCount: 0,
          pages: [],
          page: 0,
        },
      ]);

      uploadDocument(file)
        .then((data) => {
          patchDocument(localId, {
            documentId: data.document_id,
            filename: data.filename,
            docType: data.doc_type,
            pageCount: data.page_count,
            pages: data.pages,
            page: 0,
            status: "ready",
            mode: data.mode,
          });
          setActiveDocumentId(localId);
          resetSelectionState();
        })
        .catch((err) => {
          patchDocument(localId, {
            status: "error",
            error: err.message || "Upload failed.",
          });
        });
    });
  };

  const handleOpenRhyme = (rhymeId) => {
    const localId = makeLocalId();
    setDocuments((prev) => [
      ...prev,
      {
        id: localId,
        documentId: null,
        filename: rhymeId,
        docType: "image",
        status: "uploading",
        pageCount: 0,
        pages: [],
        page: 0,
        mode: "rhyme_kids",
      },
    ]);
    setKidsMode(true);

    openRhyme(rhymeId)
      .then((data) => {
        patchDocument(localId, {
          documentId: data.document_id,
          filename: data.filename,
          docType: data.doc_type,
          pageCount: data.page_count,
          pages: data.pages,
          page: 0,
          status: "ready",
          mode: data.mode || "rhyme_kids",
          rhymeId: data.rhyme_id,
          rhymeTitle: data.rhyme_title,
          rhymeText: data.rhyme_text,
        });
        setActiveDocumentId(localId);
        resetSelectionState();
      })
      .catch((err) => {
        patchDocument(localId, {
          status: "error",
          error: err.message || "Could not open rhyme.",
        });
      });
  };

  const handleSelectDocument = (localId) => {
    if (localId === activeDocumentId) return;
    setActiveDocumentId(localId);
    resetSelectionState();
  };

  const handlePageChange = (nextPage) => {
    if (!activeDocumentId) return;
    patchDocument(activeDocumentId, { page: nextPage });
    resetSelectionState();
  };

  const activeDocument = documents.find((doc) => doc.id === activeDocumentId) || null;
  const activePageData = activeDocument?.pages?.[activeDocument.page] || null;
  const effectiveKidsMode = kidsMode || activeDocument?.mode === "rhyme_kids";

  const handleImageClick = (x, y) => {
    if (!activeDocument?.documentId) return;
    const documentId = activeDocument.documentId;
    const page = activeDocument.page;
    const mode = effectiveKidsMode ? "rhyme_kids" : apiMode;

    setClickPoint([x, y]);
    setContextError(null);
    setExplanation(null);
    setExplanationError(null);
    setActivity(null);
    setExplanationLoading(true);

    const kids = effectiveKidsMode;

    getContext(documentId, page, x, y, mode)
      .then((data) => {
        if (!data.selected_text) {
          setSelection(null);
          setContextError(
            kids
              ? "Nothing found there — try a word or a picture."
              : "No text found near that point."
          );
          return;
        }
        setSelection({
          selectedText: data.selected_text,
          selectedType: data.selected_type || "text",
          bbox: data.bbox,
          context: data.context,
          objectMeta: data.object_meta,
          hierarchy: data.hierarchy,
        });
      })
      .catch((err) => {
        setSelection(null);
        setContextError(err.message || "Could not resolve context.");
      });

    getExplanation(documentId, page, x, y, mode)
      .then((data) => {
        setExplanation(data.explanation);
        setActivity(data.activity || null);
      })
      .catch((err) => setExplanationError(err.message || "Could not generate explanation."))
      .finally(() => setExplanationLoading(false));
  };

  // Speak the tapped word, then the explanation, for rhymes and uploaded pages.
  useEffect(() => {
    if (!explanation || !selection?.selectedText) return;
    if (!speechSupported()) return;
    runSpeak(() => speakTap(selection.selectedText, explanation));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [explanation]);

  const handlePlayRhyme = () => {
    if (!activeDocument) return;
    const title = activeDocument.rhymeTitle || activeDocument.filename;
    const body =
      activeDocument.rhymeText ||
      activePageData?.results?.map((t) => t.text).join(" ") ||
      "";
    runSpeak(() => speakRhyme(title, body));
  };

  const handlePlayPage = () => {
    const body = activePageData?.results?.map((token) => token.text).filter(Boolean).join(" ") || "";
    if (!body) return;
    runSpeak(() => speak(body, { rate: 1.05, pitch: 0.96 }));
  };

  const handleReplayTap = () => {
    if (!selection?.selectedText) return;
    runSpeak(() => speakTap(selection.selectedText, explanation));
  };

  const handleSpeakExplanation = () => {
    if (!explanation) return;
    runSpeak(() => speak(explanation));
  };

  const isUploading = documents.some((doc) => doc.status === "uploading");

  return (
    <div className="app-shell kids-shell">
      <Sidebar
        documents={documents}
        activeDocumentId={activeDocumentId}
        onSelectDocument={handleSelectDocument}
        onFilesSelected={handleFilesSelected}
        uploading={isUploading}
        kidsMode={kidsMode}
        onToggleKidsMode={setKidsMode}
        rhymes={rhymes}
        onOpenRhyme={handleOpenRhyme}
        rhymesLoading={rhymesLoading}
      />

      <div className="app-content">
        <header className="content-header">
          <div>
            <h1>
              {effectiveKidsMode
                ? "Rhyme book explorer"
                : "Context-aware document reasoning"}
            </h1>
            <p className="subtitle">
              {effectiveKidsMode
                ? "Tap a word or picture to hear it — or press Play rhyme for the full verse."
                : "Tap a word to hear it, then read the explanation aloud."}
            </p>
          </div>
          <RelationLegend kidsMode={effectiveKidsMode} />
        </header>

        {uploadWarning && <p className="error-text warning-banner">{uploadWarning}</p>}

        {!activeDocument && !kidsMode && <EmptyState onFilesSelected={handleFilesSelected} />}
        {!activeDocument && kidsMode && (
          <div className="status-stage">
            <p className="muted">Pick a rhyme from the sidebar to start.</p>
          </div>
        )}

        {activeDocument && activeDocument.status === "uploading" && (
          <div className="status-stage">
            <p className="muted">Processing "{activeDocument.filename}"…</p>
          </div>
        )}

        {activeDocument && activeDocument.status === "error" && (
          <div className="status-stage">
            <p className="error-text">{activeDocument.error}</p>
          </div>
        )}

        {activeDocument && activeDocument.status === "ready" && activePageData && (
          <div className="workspace">
            <div className="stage-column">
              <div className="stage-toolbar">
                <span className="token-count">
                  {activePageData.results.length} token
                  {activePageData.results.length === 1 ? "" : "s"}
                  {activePageData.objects?.length
                    ? ` · ${activePageData.objects.length} picture cues`
                    : ""}{" "}
                  ·{" "}
                  <span className={`source-tag ${activePageData.source}`}>
                    {activePageData.source === "text_layer" ? "text layer" : "OCR"}
                  </span>
                </span>
                <PageNav
                  page={activeDocument.page}
                  pageCount={activeDocument.pageCount}
                  onChange={handlePageChange}
                />
              </div>

              <SoundBar
                speaking={speaking}
                onPlayRhyme={effectiveKidsMode ? handlePlayRhyme : handlePlayPage}
                onStop={handleStopSound}
                onReplayTap={handleReplayTap}
                canReplayTap={Boolean(selection?.selectedText)}
                playLabel={effectiveKidsMode ? "Play rhyme" : "Play page"}
              />

              <ImageStage
                imageUrl={documentPageUrl(activeDocument.documentId, activeDocument.page)}
                ocrResults={activePageData.results}
                objects={activePageData.objects || []}
                selection={selection}
                showRelations={showRelations}
                clickPoint={clickPoint}
                onImageClick={handleImageClick}
                isBusy={false}
              />
              {contextError && <p className="error-text">{contextError}</p>}
            </div>

            <ContextPanel
              selection={selection}
              explanation={explanation}
              explanationLoading={explanationLoading}
              explanationError={explanationError}
              showRelations={showRelations}
              onToggleRelations={setShowRelations}
              kidsMode={effectiveKidsMode}
              activity={activity}
              onSpeakWord={() =>
                selection?.selectedText &&
                runSpeak(() => speak(selection.selectedText))
              }
              onSpeakExplanation={handleSpeakExplanation}
              speaking={speaking}
            />
          </div>
        )}
      </div>
    </div>
  );
}
