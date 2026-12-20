"use client";

import { Mic, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { voiceErrorMessage } from "@/lib/voice";

/** Minimal Web Speech API typings (not in TypeScript's DOM lib everywhere). */
type RecognitionResultList = ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
type RecognitionEvent = { resultIndex: number; results: RecognitionResultList };
type RecognitionErrorEvent = { error: string };
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noopSubscribe = () => () => {};

type Props = {
  /** Called with each finalized phrase; parent appends it to the editable textarea. */
  onTranscript: (text: string) => void;
  disabled?: boolean;
};

/**
 * Optional voice input (spec §4): feature-detected, en-US, mic permission requested on click,
 * transcript appended to the editable textarea, stops on unmount/navigation or when disabled.
 */
export default function VoiceInput({ onTranscript, disabled }: Props) {
  // Feature detection without a hydration mismatch (server snapshot = unsupported).
  const supported = useSyncExternalStore(noopSubscribe, () => getCtor() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor) return;
    setError(null);
    setInterim("");
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let partial = "";
      let final = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) final += ` ${r[0].transcript}`;
        else partial += r[0].transcript;
      }
      if (final.trim()) onTranscriptRef.current(final);
      setInterim(partial);
    };
    rec.onerror = (e) => setError(voiceErrorMessage(e.error));
    rec.onend = () => {
      setListening(false);
      setInterim("");
      recRef.current = null;
    };
    recRef.current = rec;
    try {
      rec.start(); // Browser prompts for microphone permission on first use.
      setListening(true);
    } catch {
      setError(voiceErrorMessage("unknown"));
      recRef.current = null;
    }
  }, []);

  // Stop when the field is disabled (e.g. while sending) and on unmount (navigation).
  useEffect(() => {
    if (disabled) recRef.current?.stop();
  }, [disabled]);
  useEffect(() => () => recRef.current?.abort(), []);

  if (!supported) return null;

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={listening ? stop : start}
        disabled={disabled}
        aria-pressed={listening}
        className={`inline-flex min-h-12 items-center gap-2 rounded-xl border px-4 py-2 font-semibold disabled:opacity-50 ${
          listening ? "border-red-700 bg-red-50 text-red-800" : "border-brand bg-white text-brand hover:bg-brand-soft"
        }`}
      >
        {listening ? (
          <>
            <Square aria-hidden="true" className="h-4 w-4 fill-current" />
            Stop listening
          </>
        ) : (
          <>
            <Mic aria-hidden="true" className="h-5 w-5" />
            Speak instead
          </>
        )}
      </button>
      <p role="status" aria-live="polite" className="mt-1 min-h-6 text-sm">
        {listening && (
          <span className="flex items-center gap-2 font-semibold text-red-800">
            <span aria-hidden="true" className="inline-block h-2 w-2 animate-pulse rounded-full bg-red-700 motion-reduce:animate-none" />
            Listening… speak now{interim ? `: "${interim}"` : ""}
          </span>
        )}
        {!listening && error && <span className="text-amber-900">{error}</span>}
      </p>
      <p className="text-xs text-muted">
        Voice uses your browser&apos;s speech service, which may process audio on remote servers.
        CareLift doesn&apos;t record or upload audio. English only. You can edit the text before sending.
      </p>
    </div>
  );
}
