"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { CATALOG } from "@/lib/catalog";
import { DEMO_CHIPS, DEMO_PROFILE, DEMO_STORY } from "@/lib/demo";
import { applyAiPlan, planProfileKey, PlanResponseSchema, type AiPlanItem } from "@/lib/ai-plan";
import { buildPlan } from "@/lib/match";
import { applyFieldEdit, applyPlanPick, mergeProfile, toggleNeed, type FieldValues, type NeedEdits } from "@/lib/profile";
import { getQuestions } from "@/lib/questions";
import { medicaidName } from "@/lib/regions";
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

export type Stage = "intake" | "extracting" | "review" | "planning" | "plan";
export type Mode = "ai" | "manual" | "demo";
export type Role = "myself" | "loved_one" | null;
export type IntakeError = { code: ErrorCode | "NETWORK" | "PII" };

const CLIENT_TIMEOUT_MS = 12_000;
const NO_EDITS: NeedEdits = { added: [], removed: [] };

/**
 * State machine (React state only; no localStorage or URL profile):
 *   intake -> extracting -> review -> planning (2nd AI call) -> plan
 *   intake -> review -> planning -> plan (fictional demo: prepared facts, live planning step)
 *   intake -> review -> plan (quick questions: rules only, no AI)
 *   planning failure/timeout -> plan (rule-engine fallback)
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
  /** Second AI call result, keyed to the profile it was computed for. */
  const [aiPlan, setAiPlan] = useState<{ key: string; items: AiPlanItem[]; statusFromRules?: boolean } | null>(null);
  /** True when the AI planning step failed and the plan shows rule-engine ranking instead. */
  const [planFallback, setPlanFallback] = useState(false);

  const tokenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const profile = useMemo(
    () => mergeProfile({ aiProfile, chips, answers, overrides, needEdits }),
    [aiProfile, chips, answers, overrides, needEdits],
  );
  const rulePlan = useMemo(
    () => buildPlan(profile, CATALOG, mode === "demo" ? "demo" : "live"),
    [profile, mode],
  );
  // Use the AI plan only for the exact profile it was made for (plan choice excluded).
  const plan = useMemo(
    () =>
      (mode === "ai" || mode === "demo") && aiPlan && aiPlan.key === planProfileKey(profile)
        ? applyAiPlan(rulePlan, aiPlan.items, CATALOG, profile, { statusFromRules: aiPlan.statusFromRules })
        : rulePlan,
    [mode, aiPlan, profile, rulePlan],
  );

  /** Review -> plan. In AI mode this makes the second AI call; otherwise rules only. */
  const continueToPlan = async () => {
    // The fictional demo also runs the planning step (its story is fictional, so no personal data is sent).
    const needsAi =
      (mode === "ai" || mode === "demo") && rulePlan.kind === "results" && rulePlan.matches.length > 0;
    const key = planProfileKey(profile);
    if (!needsAi || (aiPlan && aiPlan.key === key)) {
      setStage("plan");
      return;
    }
    abortRef.current?.abort();
    const token = ++tokenRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    const timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);
    setStage("planning");
    setAnnounce("Building your personalized plan…");
    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, story: (extractedStory ?? story).trim() || undefined, consent: true }),
        signal: controller.signal,
        cache: "no-store",
      });
      const data: unknown = await res.json().catch(() => null);
      if (token !== tokenRef.current) return;
      const parsed = res.ok ? PlanResponseSchema.safeParse(data) : null;
      if (!parsed?.success || parsed.data.items.length === 0) throw new Error("plan unavailable");
      setAiPlan({ key, items: parsed.data.items });
      setPlanFallback(false);
      setAnnounce("Your plan is ready.");
    } catch {
      if (token !== tokenRef.current) return;
      setAiPlan(null);
      setPlanFallback(true);
      setAnnounce("Your plan is ready, using our standard ranking.");
    } finally {
      clearTimeout(timer);
    }
    if (token === tokenRef.current) setStage("plan");
  };

  const cancelPlanning = () => {
    tokenRef.current++;
    abortRef.current?.abort();
    setStage("review");
    setAnnounce("Cancelled. Your answers are still here.");
  };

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
    setAiPlan(null);
    setPlanFallback(false);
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
    const { answers: nextAnswers, overrides: nextOverrides } = applyFieldEdit(
      answers,
      overrides,
      field,
      value,
      source,
      profile,
    );
    setAnswers(nextAnswers);
    setOverrides(nextOverrides);
    topUpQuestions(
      mergeProfile({ aiProfile, chips, answers: nextAnswers, overrides: nextOverrides, needEdits }),
    );
  };

  /** Picking a Medicaid plan on a card: "Not sure" Medicaid becomes "yes"; no new AI call. */
  const pickPlan = (planId: string) => {
    const next = applyPlanPick(answers, overrides, planId, profile);
    const nextProfile = mergeProfile({ aiProfile, chips, answers: next.answers, overrides: next.overrides, needEdits });
    const prevKey = planProfileKey(profile);
    const nextKey = planProfileKey(nextProfile);
    // Keep the AI's order and explanation; status and "still to confirm" follow the updated facts.
    setAiPlan((cur) =>
      cur && cur.key === prevKey && nextKey !== prevKey ? { ...cur, key: nextKey, statusFromRules: true } : cur,
    );
    setAnswers(next.answers);
    setOverrides(next.overrides);
    if (nextProfile.mediCal !== profile.mediCal) {
      const mn = medicaidName(nextProfile.state);
      setAnnounce(`Plan updated: they have a ${mn} plan, so ${mn} is no longer listed as unknown.`);
    }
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

      {(stage === "review" || stage === "planning") && (
        <ReviewQuestions
          profile={profile}
          mode={mode}
          questionIds={questionIds}
          answered={new Set([...Object.keys(answers), ...Object.keys(overrides)] as ProfileField[])}
          onField={setField}
          onNeed={setNeed}
          onBack={() => setStage("intake")}
          onContinue={continueToPlan}
          planning={stage === "planning"}
          onCancelPlanning={cancelPlanning}
        />
      )}

      {stage === "plan" && (
        <CarePlan
          profile={profile}
          plan={plan}
          mode={mode}
          planFallback={mode !== "manual" && planFallback && plan.kind === "results" && plan.rankedBy !== "ai"}
          onEdit={() => setStage("review")}
          onReset={reset}
          onPlanPick={pickPlan}
        />
      )}
    </>
  );
}
