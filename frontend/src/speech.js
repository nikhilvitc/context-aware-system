/** Browser text-to-speech helpers for kids rhyme mode. */

let preferredVoice = null;

const MALE_VOICES = [
  "daniel",
  "alex",
  "aaron",
  "arthur",
  "nathan",
  "oliver",
  "tom",
  "rishi",
  "google uk english male",
  "google us english male",
  "david",
  "mark",
  "fred",
];

const SKIP_VOICE =
  /albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|jester|organ|superstar|trinoids|whisper|zarvox|wobble|samantha|karen|moira|victoria|fiona|kate|serena|veena|tessa|allison|female|zira|aria|jenny|susan/i;

function voiceScore(voice) {
  const name = (voice.name || "").toLowerCase();
  const lang = (voice.lang || "").toLowerCase();
  if (!lang.startsWith("en") || SKIP_VOICE.test(name)) return -1;
  const rank = MALE_VOICES.findIndex((candidate) => name.includes(candidate));
  if (rank >= 0) return 100 - rank + (voice.localService ? 3 : 0);
  if (/\bmale\b/.test(name)) return 40;
  return -1;
}

function pickVoice() {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return preferredVoice;

  let best = null;
  let bestScore = -1;
  for (const voice of voices) {
    const score = voiceScore(voice);
    if (score > bestScore) {
      best = voice;
      bestScore = score;
    }
  }

  preferredVoice =
    best ||
    voices.find((voice) => voice.lang.toLowerCase().startsWith("en") && !SKIP_VOICE.test(voice.name)) ||
    voices.find((voice) => voice.lang.toLowerCase().startsWith("en")) ||
    voices[0] ||
    null;
  return preferredVoice;
}

if (typeof window !== "undefined" && window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = () => {
    pickVoice();
  };
  pickVoice();
}

export function speechSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function stopSpeech() {
  if (!speechSupported()) return;
  window.speechSynthesis.cancel();
}

/**
 * Speak text aloud. Cancels any current utterance unless `queue` is true.
 * @returns {Promise<void>}
 */
export function speak(text, { rate = 1.12, pitch = 0.96, queue = false } = {}) {
  const cleaned = (text || "").replace(/\s+/g, " ").trim();
  if (!cleaned || !speechSupported()) {
    return Promise.resolve();
  }

  if (!queue) stopSpeech();

  return new Promise((resolve) => {
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.rate = rate;
    utter.pitch = pitch;
    const voice = pickVoice();
    if (voice) utter.voice = voice;
    utter.onend = () => resolve();
    utter.onerror = () => resolve();
    window.speechSynthesis.speak(utter);
  });
}

/** Speak a tapped word, then the kid explanation. */
export async function speakTap(word, explanation) {
  if (!word) return;
  await speak(`"${word}"`, { rate: 1.08, pitch: 0.96 });
  if (explanation) {
    await speak(explanation, { rate: 1.12, pitch: 0.96, queue: true });
  }
}

/** Read the full rhyme slowly for sing-along style listening. */
export function speakRhyme(title, body) {
  const parts = [];
  if (title) parts.push(title);
  if (body) parts.push(body);
  return speak(parts.join(". "), { rate: 1.05, pitch: 0.96 });
}
