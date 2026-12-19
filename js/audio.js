/**
 * Audio playback wrapper using Web Speech API (de-DE) with optional MP3 overrides.
 */

let germanVoice = null;
const voiceListeners = [];

function pickGermanVoice() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  return (
    voices.find((v) => v.lang.toLowerCase() === "de-de") ||
    voices.find((v) => v.lang.toLowerCase().startsWith("de")) ||
    null
  );
}

export function getAudioStatus() {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  return {
    supported,
    hasGermanVoice: Boolean(germanVoice),
    voiceName: germanVoice ? `${germanVoice.name} (${germanVoice.lang})` : null
  };
}

export function hasAudioForWord(word) {
  if (word?.audio) return true;
  return Boolean(germanVoice);
}

export function initAudio(onVoiceUpdate) {
  if (typeof onVoiceUpdate === "function") {
    voiceListeners.push(onVoiceUpdate);
  }

  const refresh = () => {
    germanVoice = pickGermanVoice();
    const status = getAudioStatus();
    for (const cb of voiceListeners) cb(status);
  };

  refresh();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.addEventListener("voiceschanged", refresh);
  }
}

export async function speakGerman(text, { rate = 1.0, audioFile = null } = {}) {
  if (audioFile) {
    try {
      const audio = new Audio(audioFile);
      audio.playbackRate = rate;
      await audio.play();
      return true;
    } catch {
      // Fall back to speechSynthesis if MP3 fails
    }
  }

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = germanVoice?.lang || "de-DE";
  if (germanVoice) {
    utterance.voice = germanVoice;
  }
  utterance.rate = rate;
  window.speechSynthesis.speak(utterance);
  return true;
}
