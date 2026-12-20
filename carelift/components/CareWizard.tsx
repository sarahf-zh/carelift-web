"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { CATALOG } from "@/lib/catalog";
import { DEMO_CHIPS, DEMO_PROFILE, DEMO_STORY } from "@/lib/demo";
import { buildPlan } from "@/lib/match";
import { mergeProfile, toggleNeed, type FieldValues, type NeedEdits } from "@/lib/profile";
import { getQuestions } from "@/lib/questions";
import { containsLikelySSN, mentionsImmediateDanger } from "@/lib/safety";
import {
  ExtractResponseSchema,
  normalizeProfile,
  type ErrorCode,
  type Need,
  type Profile,
  type ProfileField,
  UNKNOWN_PROFILE,
} from "@/lib/schema";
import CarePlan from "./CarePlan";
import ReviewQuestions from "./ReviewQuestions";
import StoryInput from "./StoryInput";

export type Stage = "intake" | "extracting" | "review" | "plan";
export type Mode = "ai" | "manual" | "demo";
export type Role = "myself" | "loved_one" | null;
export type IntakeError = { code: ErrorCode | "NETWORK" | "PII" };

const CLIENT_TIMEOUT_MS = 12_000;
const NO_EDITS: NeedEdits = { added: [], removed: [] };

/**
 * State machine (React state only; no localStorage or URL profile):
 *   intake -> extracting -> review -> plan
 *   intake -> review (manual or fictional demo)
 *   review -> intake; plan -> review; reset -> intake
 */
export default function CareWizard() {
  const [stage, setStage] = useState<Stage>("intake");
  const [mode, setMode] = useState<Mode>("manual");
  const [role, setRole] = useState<Role>(null);
  const [story, setStory] = useState("");
  const [chips, setChips] = useState<Need[]>([]);
  const [consent, setConsent] = useState(false);
  const [aiProfile, setAiProfile] = useState<Profile | null>(null);
  const [extractedStory, setExtractedStory] = useState<string | null>(null);
  const [answers, setAnswers] = useState<FieldValues>({});
  const [overrides, setOverrides] = useState<FieldValues>({});
  const [needEdits, setNeedEdits] = useState<NeedEdits>(NO_EDITS);
  const [questionIds, setQuestionIds] = useState<ProfileField[]>([]);
  const [error, setError] = useState<IntakeError | null>(null);
  const [retryUsed, setRetryUsed] = useState(false);
  const [emergency, setEmergency] = useState(false);
  const [announce, setAnnounce] = useState("");

  const tokenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const profile = useMemo(
    () => mergeProfile({ aiProfile, chips, answers, overrides, needEdits }),
    [aiProfile, chips, answers, overrides, needEdits],
  );
  const plan = useMemo(
    () => buildPlan(profile, CATALOG, mode === "demo" ? "demo" : "live"),
    [profile, mode],
  );

  /** Enter review: select up to three questions once; never repeat asked fields. */
  const enterReview = useCallback(
    (base: Profile, chipList: Need[], askedBefore: ProfileField[]) => {
      const merged = mergeProfile({
        aiProfile: base,
        chips: chipList,
        answers: {},
        overrides: {},
        needEdits: NO_EDITS,
      });
      const qs = getQuestions(merged, CATALOG, new Set(askedBefore)).map((q) => q.id);
      setQuestionIds(qs);
      setStage("review");
    },
    [],
  );

  const clearDerived = () => {
    setAiProfile(null);
    setExtractedStory(null);
    setAnswers({});
    setOverrides({});
    setNeedEdits(NO_EDITS);
    setQuestionIds([]);
  };

  const onStoryChange = (value: string) => {
    setStory(value);
    setEmergency(false);
    if (error?.code === "PII") setError(null);
    // A correction to the story clears extraction and answers derived from it.
    if (extractedStory !== null && value !== extractedStory) clearDerived();
  };

  const submit = async (isRetry = false) => {
    const trimmed = story.trim();
    if (!consent || trimmed.length === 0 || trimmed.length > 1000) return;
    if (mentionsImmediateDanger(trimmed)) {
      setEmergency(true);
      return;
    }
    if (containsLikelySSN(trimmed)) {
      setError({ code: "PII" });
      return;
    }
    // Same story already extracted (user went Back): reuse it, no second AI call.
    if (aiProfile && mode === "ai" && extractedStory === story) {
      setStage("review");
      return;
    }
    if (isRetry) setRetryUsed(true);
    abortRef.current?.abort();
    const token = ++tokenRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    const timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);
    setError(null);
    setStage("extracting");
    setAnnounce("Finding relevant support…");

    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ story: trimmed, consent: true }),
        signal: controller.signal,
        cache: "no-store",
      });
      const data: unknown = await res.json().catch(() => null);
      if (token !== tokenRef.current) return; // stale response
      const parsed = res.ok ? ExtractResponseSchema.safeParse(data) : null;
      if (!parsed?.success) {
        const code =
          (data as { error?: { code?: ErrorCode } } | null)?.error?.code ?? "AI_UNAVAILABLE";
        throw Object.assign(new Error(code), { code });
      }
      const p = normalizeProfile(parsed.data.profile);
      setAiProfile(p);
      setExtractedStory(story);
      setAnswers({});
      setOverrides({});
      setNeedEdits(NO_EDITS);
      setMode("ai");
      setAnnounce("We found some details. Please confirm them.");
      enterReview(p, chips, []);
    } catch (err) {
      if (token !== tokenRef.current) return;
      const code =
        err instanceof DOMException && err.name === "AbortError"
          ? "AI_TIMEOUT"
          : ((err as { code?: IntakeError["code"] }).code ?? "NETWORK");
      setError({ code });
      setStage("intake");
      setAnnounce("We couldn't read your description. You can still find support using quick questions.");
    } finally {
      clearTimeout(timer);
    }
  };

  const cancel = () => {
    tokenRef.current++;
    abortRef.current?.abort();
    setStage("intake");
    setAnnounce("Cancelled. Your description is still here.");
  };

  const startManual = () => {
    tokenRef.current++;
    abortRef.current?.abort();
    clearDerived();
    setEmergency(false);
    setMode("manual");
    enterReview(UNKNOWN_PROFILE, chips, []);
  };

  const loadDemo = () => {
    tokenRef.current++;
    abortRef.current?.abort();
    clearDerived();
    setError(null);
    setEmergency(false);
    setRole("loved_one");
    setStory(DEMO_STORY);
    setExtractedStory(DEMO_STORY);
    setChips(DEMO_CHIPS);
    setAiProfile(DEMO_PROFILE);
    setMode("demo");
    enterReview(DEMO_PROFILE, DEMO_CHIPS, []);
  };

  const reset = () => {
    tokenRef.current++;
    abortRef.current?.abort();
    clearDerived();
    setRole(null);
    setStory("");
    setChips([]);
    setConsent(false);
    setError(null);
    setRetryUsed(false);
    setEmergency(false);
    setMode("manual");
    setStage("intake");
    setAnnounce("Started over. Nothing was saved.");
  };

  /**
   * Top up the question list (max 3) when an edit makes a new question relevant,
   * e.g. a need added on the manual path. Questions already shown are never removed
   * or repeated, so answering one never makes it disappear.
   */
  const topUpQuestions = (next: Profile) =>
    setQuestionIds((prev) =>
      prev.length >= 3
        ? prev
        : [
            ...prev,
            ...getQuestions(next, CATALOG, new Set(prev))
              .slice(0, 3 - prev.length)
              .map((q) => q.id),
          ],
    );

  const setField = (field: ProfileField, value: string, source: "answer" | "override") => {
    let nextAnswers = answers;
    let nextOverrides = overrides;
    if (source === "answer") {
      nextAnswers = { ...answers, [field]: value };
      // A newer answer replaces an earlier correction of the same field.
      nextOverrides = { ...overrides };
      delete nextOverrides[field];
    } else {
      nextOverrides = { ...overrides, [field]: value };
    }
    setAnswers(nextAnswers);
    setOverrides(nextOverrides);
    topUpQuestions(
      mergeProfile({ aiProfile, chips, answers: nextAnswers, overrides: nextOverrides, needEdits }),
    );
  };

  const setNeed = (need: Need, on: boolean) => {
    const nextEdits = toggleNeed(needEdits, need, on);
    setNeedEdits(nextEdits);
    topUpQuestions(mergeProfile({ aiProfile, chips, answers, overrides, needEdits: nextEdits }));
  };

  return (
    <>
      <div aria-live="polite" role="status" className="sr-only">
        {announce}
      </div>

      {(stage === "intake" || stage === "extracting") && (
        <StoryInput
          role={role}
          onRole={setRole}
          story={story}
          onStory={onStoryChange}
          chips={chips}
          onChips={setChips}
          consent={consent}
          onConsent={setConsent}
          extracting={stage === "extracting"}
          error={error}
          retryAvailable={!retryUsed}
          emergency={emergency}
          onSubmit={() => submit(false)}
          onRetry={() => submit(true)}
          onCancel={cancel}
          onManual={startManual}
          onDemo={loadDemo}
        />
      )}

      {stage === "review" && (
        <ReviewQuestions
          profile={profile}
          mode={mode}
          questionIds={questionIds}
          answered={new Set([...Object.keys(answers), ...Object.keys(overrides)] as ProfileField[])}
          onField={setField}
          onNeed={setNeed}
          onBack={() => setStage("intake")}
          onContinue={() => setStage("plan")}
        />
      )}

      {stage === "plan" && (
        <CarePlan
          profile={profile}
          plan={plan}
          mode={mode}
          onEdit={() => setStage("review")}
          onReset={reset}
          onPlanPick={(planId) => setField("plan", planId, "override")}
        />
      )}
    </>
  );
}
