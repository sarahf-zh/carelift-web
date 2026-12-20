"use client";

import { LoaderCircle, ShieldCheck, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { CONCERN_CHIPS, STORY_MAX, type Need } from "@/lib/schema";
import { EMERGENCY_NOTICE } from "@/lib/safety";
import { appendTranscript } from "@/lib/voice";
import VoiceInput from "./VoiceInput";
import type { IntakeError, Role } from "./CareWizard";
import { btnLink, btnPrimary, btnSecondary, StepHeader } from "./ui";

type Props = {
  role: Role;
  onRole: (r: Role) => void;
  story: string;
  onStory: (s: string) => void;
  chips: Need[];
  onChips: (c: Need[]) => void;
  consent: boolean;
  onConsent: (c: boolean) => void;
  extracting: boolean;
  error: IntakeError | null;
  retryAvailable: boolean;
  emergency: boolean;
  onSubmit: () => void;
  onRetry: () => void;
  onCancel: () => void;
  onManual: () => void;
  onDemo: () => void;
};

export default function StoryInput(p: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const storyId = useId();
  const counterId = useId();
  const noticeId = useId();
  useEffect(() => headingRef.current?.focus(), []);

  const length = p.story.trim().length;
  const tooLong = p.story.length > STORY_MAX;
  const canSubmit = p.consent && length >= 1 && !tooLong && !p.extracting;

  const toggleChip = (need: Need) =>
    p.onChips(p.chips.includes(need) ? p.chips.filter((n) => n !== need) : [...p.chips, need]);

  return (
    <section aria-labelledby="intake-heading">
      <StepHeader step={1} />
      <h1
        id="intake-heading"
        ref={headingRef}
        tabIndex={-1}
        className="text-[28px] font-bold leading-tight sm:text-[32px]"
      >
        Affordable care exists. We will lift the barrier to reach it.
      </h1>
      <p className="mt-2 text-muted">
        Tell us your situation in your own words. We will map your needs to the right care programs
        and build the plan to reach them.
      </p>

      <fieldset className="mt-6">
        <legend className="mb-2 font-semibold">Who needs care?</legend>
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ["myself", "Myself"],
              ["loved_one", "A loved one"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={p.role === value}
              onClick={() => p.onRole(p.role === value ? null : value)}
              className={`min-h-12 rounded-xl border px-4 py-3 font-semibold ${
                p.role === value
                  ? "border-brand bg-brand text-white"
                  : "border-line bg-white text-ink hover:border-brand"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="mt-6">
        <label htmlFor={storyId} className="mb-2 block font-semibold">
          What help do you need?
        </label>
        <textarea
          id={storyId}
          value={p.story}
          onChange={(e) => p.onStory(e.target.value)}
          rows={5}
          maxLength={STORY_MAX + 200}
          aria-describedby={`${counterId} ${noticeId}`}
          aria-invalid={tooLong}
          disabled={p.extracting}
          placeholder="My mother needs help bathing and cooking, and I can't afford a caregiver."
          className="w-full rounded-xl border border-line bg-white p-4 text-base shadow-inner focus:border-brand disabled:bg-gray-50"
        />
        <p id={counterId} className={`mt-1 text-right text-sm ${tooLong ? "font-semibold text-red-700" : "text-muted"}`}>
          {p.story.length} / {STORY_MAX} characters{tooLong ? " (too long)" : ""}
        </p>
        <VoiceInput
          disabled={p.extracting}
          onTranscript={(text) => p.onStory(appendTranscript(p.story, text))}
        />
      </div>

      <fieldset className="mt-4">
        <legend className="mb-2 font-semibold">
          Any of these concerns? <span className="font-normal text-muted">(optional)</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {CONCERN_CHIPS.map(({ need, label }) => {
            const on = p.chips.includes(need);
            return (
              <button
                key={need}
                type="button"
                aria-pressed={on}
                onClick={() => toggleChip(need)}
                disabled={p.extracting}
                className={`min-h-11 rounded-full border px-4 py-2 text-sm font-semibold ${
                  on ? "border-brand bg-brand-soft text-brand" : "border-line bg-white text-ink hover:border-brand"
                }`}
              >
                {on ? "✓ " : ""}
                {label}
              </button>
            );
          })}
        </div>
      </fieldset>

      {p.emergency && (
        <div role="alert" className="mt-6 rounded-xl border-2 border-red-700 bg-red-50 p-4 text-red-900">
          <p className="flex items-start gap-2 font-bold">
            <TriangleAlert aria-hidden="true" className="mt-1 h-5 w-5 shrink-0" />
            {EMERGENCY_NOTICE}
          </p>
          <p className="mt-2">
            Your description was not sent. If this is not an emergency, you can continue with quick
            questions or edit your description.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <a href="tel:911" className={btnPrimary + " bg-red-700 hover:bg-red-800"}>
              Call 911
            </a>
            <button type="button" className={btnSecondary} onClick={p.onManual}>
              Continue with quick questions
            </button>
          </div>
        </div>
      )}

      {p.error && (
        <div role="alert" className="mt-6 rounded-xl border border-amber-600 bg-amber-50 p-4 text-amber-950">
          {p.error.code === "PII" ? (
            <p>
              It looks like your description may include an ID number. Please remove names, addresses
              and ID numbers before sending.
            </p>
          ) : (
            <>
              <p className="font-semibold">
                We couldn&apos;t read your description. You can still find support using quick
                questions.
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <button type="button" className={btnPrimary} onClick={p.onManual}>
                  Use quick questions
                </button>
                {p.retryAvailable && p.error.code !== "INVALID_INPUT" && (
                  <button type="button" className={btnSecondary} onClick={p.onRetry}>
                    Try again once
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      <div id={noticeId} className="mt-6 rounded-xl border border-line bg-brand-soft/60 p-4 text-[15px]">
        <p className="flex items-start gap-2">
          <ShieldCheck aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
          <span>
            AI helps identify possible programs. Please do not enter names, addresses, ID numbers or
            medical records. Your description is sent to our AI provider to identify care needs.
          </span>
        </p>
        <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
          <input
            type="checkbox"
            checked={p.consent}
            onChange={(e) => p.onConsent(e.target.checked)}
            disabled={p.extracting}
            className="h-6 w-6 shrink-0 accent-brand"
          />
          I agree to send this description for AI processing.
        </label>
      </div>

      {p.extracting ? (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <p className="flex items-center gap-2 font-semibold text-brand">
            <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin motion-reduce:animate-none" />
            Finding relevant support…
          </p>
          <button type="button" className={btnSecondary + " sm:ml-auto"} onClick={p.onCancel}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-3">
          <button type="button" className={btnPrimary} disabled={!canSubmit} onClick={p.onSubmit}>
            Find support
          </button>
          {!p.consent && length > 0 && (
            <p className="text-sm text-muted">Check the box above to send your description, or use quick questions.</p>
          )}
          <button type="button" className={btnSecondary} onClick={p.onManual}>
            Use quick questions instead
          </button>
          <button type="button" className={btnLink + " self-center"} onClick={p.onDemo}>
            Try a fictional example
          </button>
        </div>
      )}
    </section>
  );
}
