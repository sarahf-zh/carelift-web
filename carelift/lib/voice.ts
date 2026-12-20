/** Pure helpers for browser speech-to-text (no audio is recorded or uploaded by CareLift). */

/** Append a recognized phrase to the existing story with sensible spacing. */
export function appendTranscript(existing: string, transcript: string): string {
  const add = transcript.replace(/\s+/g, " ").trim();
  if (!add) return existing;
  if (!existing.trim()) return add.charAt(0).toUpperCase() + add.slice(1);
  const sep = /\s$/.test(existing) ? "" : " ";
  return `${existing}${sep}${add}`;
}

export type VoiceErrorCode =
  | "not-allowed"
  | "service-not-allowed"
  | "no-speech"
  | "audio-capture"
  | "network"
  | "aborted"
  | string;

/** User-facing message for a SpeechRecognition error (always offers typing as fallback). */
export function voiceErrorMessage(code: VoiceErrorCode): string | null {
  switch (code) {
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was blocked. You can allow it in your browser settings, or type instead.";
    case "no-speech":
      return "We didn't hear anything. Try again, or type instead.";
    case "audio-capture":
      return "No microphone was found. Please type instead.";
    case "network":
      return "The browser's speech service isn't reachable right now. Please type instead.";
    default:
      return "Voice input stopped unexpectedly. Please type instead.";
  }
}
