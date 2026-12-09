import { speechSupported } from "../speech.js";

export default function SoundBar({
  supported = speechSupported(),
  speaking = false,
  onPlayRhyme,
  onStop,
  onReplayTap,
  canReplayTap = false,
  playLabel = "Play rhyme",
}) {
  if (!supported) {
    return (
      <div className="sound-bar muted">
        Sound needs a browser with speech (try Chrome or Safari).
      </div>
    );
  }

  return (
    <div className="sound-bar" role="group" aria-label="Sound controls">
      <button type="button" className="sound-btn primary" onClick={onPlayRhyme}>
        ▶ {playLabel}
      </button>
      <button
        type="button"
        className="sound-btn"
        onClick={onReplayTap}
        disabled={!canReplayTap}
        title="Hear the last word or picture again"
      >
        🔊 Hear tap
      </button>
      <button type="button" className="sound-btn" onClick={onStop} disabled={!speaking}>
        ■ Stop
      </button>
      {speaking && <span className="sound-live">Speaking…</span>}
    </div>
  );
}
