function renderInlineMarkdown(text) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    return <span key={i}>{part}</span>;
  });
}

function ExplanationText({ text }) {
  return text
    .split(/\n\s*\n/)
    .filter((para) => para.trim())
    .map((para, i) => (
      <p className="explanation-text" key={i}>
        {renderInlineMarkdown(para)}
      </p>
    ));
}

function Hierarchy({ hierarchy }) {
  if (!hierarchy?.word) return null;
  const { word, line, couplet, rhyme } = hierarchy;
  const rhymeBits = [
    rhyme?.repeated?.length ? `repeats ${rhyme.repeated.slice(0, 4).join(", ")}` : null,
    rhyme?.characters?.length ? `characters ${rhyme.characters.slice(0, 4).join(", ")}` : null,
    rhyme?.themes?.length ? `themes ${rhyme.themes.join(", ")}` : null,
  ].filter(Boolean);

  return (
    <section className="panel-block hierarchy-block">
      <h3>Rhyme hierarchy</h3>
      <p>
        <strong>Word.</strong> {word.meaning} · {word.part_of_speech} · {word.phonetic}
      </p>
      {line?.text && (
        <p>
          <strong>Line.</strong> {line.text}
        </p>
      )}
      {couplet?.lines?.length > 0 && (
        <p>
          <strong>Couplet.</strong> {couplet.lines.join(" / ")}
          {couplet.rhymes ? " These two lines rhyme." : " These two lines share one idea."}
        </p>
      )}
      {rhymeBits.length > 0 && (
        <p>
          <strong>Rhyme.</strong> {rhymeBits.join(" · ")}
        </p>
      )}
    </section>
  );
}

function RelationChips({ relations }) {
  if (!relations?.length) return null;
  return (
    <span className="relation-chips">
      {relations.map((rel) => (
        <span key={rel.code} className={`rel-chip rel-${rel.code.toLowerCase()}`}>
          {rel.code} {(rel.score * 100).toFixed(0)}
        </span>
      ))}
    </span>
  );
}

export default function ContextPanel({
  selection,
  explanation,
  explanationLoading,
  explanationError,
  showRelations,
  onToggleRelations,
  kidsMode = false,
  onSpeakWord,
  onSpeakExplanation,
  speaking = false,
  activity = null,
}) {
  if (!selection) {
    return (
      <div className="context-panel empty">
        <p>
          {kidsMode
            ? "Tap a rhyme word or a picture to hear it — then Play rhyme to listen to the whole verse."
            : "Tap a word on the page to hear it and see its context."}
        </p>
      </div>
    );
  }

  const typeLabel = selection.selectedType === "object" ? "Picture" : "Word";

  return (
    <div className="context-panel">
      <section className="panel-block">
        <h3>Selected {typeLabel.toLowerCase()}</h3>
        <p className="selected-text">"{selection.selectedText}"</p>
        {selection.selectedType === "object" && selection.objectMeta?.relation_hint && (
          <p className="muted">Hint: {selection.objectMeta.relation_hint}</p>
        )}
        {onSpeakWord && (
          <button
            type="button"
            className="sound-btn compact"
            onClick={onSpeakWord}
            disabled={speaking}
          >
            🔊 Hear this {typeLabel.toLowerCase()}
          </button>
        )}
      </section>

      {kidsMode && <Hierarchy hierarchy={selection.hierarchy} />}

      <section className="panel-block">
        <div className="panel-block-header">
          <h3>{kidsMode ? "Words that go together" : "Spatial neighbors (SCP)"}</h3>
          <label className="toggle">
            <input
              type="checkbox"
              checked={showRelations}
              onChange={(e) => onToggleRelations(e.target.checked)}
            />
            relation graph
          </label>
        </div>
        <ol className="neighbor-list">
          {selection.context.map((item, idx) => (
            <li key={idx}>
              <span className="neighbor-rank">#{idx + 1}</span>
              <span className="neighbor-text">
                {item.text}
                {kidsMode && item.phrase && (
                  <span className={`rel-type ${item.related ? "" : "is-weak"}`}>
                    {item.phrase}
                  </span>
                )}
              </span>
              {!kidsMode && <RelationChips relations={item.relations} />}
            </li>
          ))}
        </ol>
      </section>

      <section className="panel-block">
        <h3>{kidsMode ? activity?.title || "Kid explanation" : "Explanation"}</h3>
        {explanationLoading && <p className="muted">Generating explanation…</p>}
        {explanationError && <p className="error-text">{explanationError}</p>}
        {!explanationLoading && !explanationError && explanation && (
          <>
            <ExplanationText text={explanation} />
            {onSpeakExplanation && (
              <button
                type="button"
                className="sound-btn compact"
                onClick={onSpeakExplanation}
              >
                🔊 Hear explanation
              </button>
            )}
          </>
        )}
        {!explanationLoading && !explanationError && !explanation && (
          <p className="muted">No explanation yet.</p>
        )}
      </section>
    </div>
  );
}
