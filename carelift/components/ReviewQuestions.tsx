"use client";

import { ArrowLeft, LoaderCircle, Pencil, Plus, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { CATALOG } from "@/lib/catalog";
import { stateOfCounty } from "@/lib/regions";
import { choiceLabel, FIELD_META, fieldChoices, fieldLabel, fieldSummaryLabel } from "@/lib/questions";
import {
  NEED_SHORT_LABELS,
  NEED_VALUES,
  type Need,
  type Profile,
  type ProfileField,
} from "@/lib/schema";
import type { Mode } from "./CareWizard";
import { btnPrimary, btnSecondary, card, ExternalLink, FictionalBadge, StepHeader } from "./ui";

type Props = {
  profile: Profile;
  mode: Mode;
  questionIds: ProfileField[];
  /** Fields the user has explicitly answered or corrected (unanswered radios start empty). */
  answered: ReadonlySet<ProfileField>;
  onField: (field: ProfileField, value: string, source: "answer" | "override") => void;
  onNeed: (need: Need, on: boolean) => void;
  onBack: () => void;
  onContinue: () => void;
  /** True while the second AI call is building the plan. */
  planning?: boolean;
  onCancelPlanning?: () => void;
};

const SUMMARY_FIELDS: ProfileField[] = ["ageGroup", "state", "county", "mediCal", "medicare", "living"];
const EDIT_FIELDS: ProfileField[] = [
  "state",
  "county",
  "ageGroup",
  "living",
  "mediCal",
  "medicare",
  "plan",
  "currentIHSS",
  "ongoingConditions",
  "repeatedHospitalUse",
  "financialStrain",
  "caregiverLimited",
];

export default function ReviewQuestions(p: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const baseId = useId();
  useEffect(() => headingRef.current?.focus(), []);

  const hasNeeds = p.profile.needs.length > 0;
  const missingNeeds = NEED_VALUES.filter((n) => !p.profile.needs.includes(n));
  const socialWork = CATALOG.referrals.find((r) => r.id === "avenidas_social_work");

  return (
    <section aria-labelledby="review-heading">
      <StepHeader step={2} />
      {p.mode === "demo" && <FictionalBadge />}
      <p className="text-sm font-semibold uppercase tracking-wide text-muted">Confirm your situation</p>
      <h1
        id="review-heading"
        ref={headingRef}
        tabIndex={-1}
        className="mt-1 text-[28px] font-bold leading-tight sm:text-[32px]"
      >
        A few details help us find the right support.
      </h1>
      <p className="mt-2 text-muted">
        {p.mode === "ai"
          ? "Here is what we understood from your description. Please check it; you can fix anything that's wrong."
          : p.mode === "demo"
            ? "These details come from a prepared fictional example, not from live AI."
            : "Based on your answers. Choose the kinds of help needed and answer what you can."}
      </p>

      <div className={`${card} mt-6`}>
        <h2 className="text-xl font-bold">What we understood</h2>

        <h3 className="mt-4 font-semibold">Help needed</h3>
        {hasNeeds ? (
          <ul className="mt-2 flex flex-wrap gap-2" aria-label="Selected needs">
            {p.profile.needs.map((n) => (
              <li key={n}>
                <button
                  type="button"
                  onClick={() => p.onNeed(n, false)}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full border border-brand bg-brand-soft px-4 py-2 text-sm font-semibold text-brand hover:bg-white"
                  aria-label={`Remove ${NEED_SHORT_LABELS[n]}`}
                >
                  {NEED_SHORT_LABELS[n]}
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div role="alert" className="mt-2 rounded-lg border border-amber-600 bg-amber-50 p-3 text-amber-950">
            <p>Choose at least one kind of help below to see a care plan.</p>
            {socialWork && (
              <p className="mt-1">
                Not sure what you need? A person can help:{" "}
                <ExternalLink href={socialWork.url}>{socialWork.name}</ExternalLink>
              </p>
            )}
          </div>
        )}

        {missingNeeds.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold text-muted">Add another kind of help</h3>
            <ul className="mt-2 flex flex-wrap gap-2" aria-label="Needs you can add">
              {missingNeeds.map((n) => (
                <li key={n}>
                  <button
                    type="button"
                    onClick={() => p.onNeed(n, true)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:border-brand"
                    aria-label={`Add ${NEED_SHORT_LABELS[n]}`}
                  >
                    <Plus aria-hidden="true" className="h-4 w-4" />
                    {NEED_SHORT_LABELS[n]}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        <h3 className="mt-5 font-semibold">Known facts</h3>
        <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
          {SUMMARY_FIELDS.map((f) => (
            <div key={f} className="flex justify-between gap-2 border-b border-line py-1 sm:block sm:border-0">
              <dt className="text-sm text-muted">{fieldSummaryLabel(f, p.profile)}</dt>
              <dd className="font-semibold">
                {p.profile[f] === "unknown" ? "Not sure yet" : choiceLabel(f, p.profile[f])}
              </dd>
            </div>
          ))}
        </dl>

        <details className="group mt-4 rounded-lg border border-line">
          <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-3 font-semibold text-brand">
            <Pencil aria-hidden="true" className="h-4 w-4" />
            Edit details
          </summary>
          <div className="grid gap-3 p-3 pt-0 sm:grid-cols-2">
            {EDIT_FIELDS.map((f) => {
              const id = `${baseId}-edit-${f}`;
              return (
                <div key={f}>
                  <label htmlFor={id} className="block text-sm font-semibold">
                    {fieldSummaryLabel(f, p.profile)}
                  </label>
                  <select
                    id={id}
                    value={p.profile[f]}
                    onChange={(e) => p.onField(f, e.target.value, "override")}
                    className="mt-1 min-h-12 w-full rounded-lg border border-line bg-white px-3"
                  >
                    {!fieldChoices(f, p.profile).some((c) => c.value === p.profile[f]) && (
                      <option value={p.profile[f]} disabled>
                        Choose…
                      </option>
                    )}
                    {fieldChoices(f, p.profile).map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </details>
      </div>

      {p.questionIds.length > 0 ? (
        <div className="mt-6 space-y-4">
          {p.questionIds.map((qid, i) => {
            const meta = { ...FIELD_META[qid], label: fieldLabel(qid, p.profile), choices: fieldChoices(qid, p.profile) };
            const legend = (
              <>
                <span className="text-muted">Question {i + 1}: </span>
                {meta.label}
              </>
            );
            // Long lists (e.g. 58 counties) use a native select instead of radios.
            if (meta.choices.length > 6) {
              const id = `${baseId}-q-${qid}`;
              return (
                <div key={qid} className={card}>
                  <label htmlFor={id} className="block text-lg font-bold">
                    {legend}
                  </label>
                  <select
                    id={id}
                    value={p.answered.has(qid) ? p.profile[qid] : ""}
                    onChange={(e) => p.onField(qid, e.target.value, "answer")}
                    className="mt-3 min-h-12 w-full rounded-lg border border-line bg-white px-3"
                  >
                    <option value="" disabled>
                      Choose one…
                    </option>
                    {meta.choices.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              );
            }
            return (
              <fieldset key={qid} className={card}>
                <legend className="float-left w-full text-lg font-bold">{legend}</legend>
                <div className="clear-both grid gap-2 pt-3">
                  {meta.choices.map((c) => {
                    const id = `${baseId}-${qid}-${c.value}`;
                    // A chosen county implies its state, so show the state as answered too.
                    const implied = qid === "state" && stateOfCounty(p.profile.county) !== undefined;
                    const checked = (p.answered.has(qid) || implied) && p.profile[qid] === c.value;
                    return (
                      <label
                        key={c.value}
                        htmlFor={id}
                        className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4 py-2 ${
                          checked ? "border-brand bg-brand-soft" : "border-line bg-white hover:border-brand"
                        }`}
                      >
                        <input
                          id={id}
                          type="radio"
                          name={`${baseId}-${qid}`}
                          value={c.value}
                          checked={checked}
                          onChange={() => p.onField(qid, c.value, "answer")}
                          className="h-5 w-5 accent-brand"
                        />
                        {c.label}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>
      ) : (
        <p className="mt-6 rounded-xl border border-line bg-white p-4">
          No more questions needed. Check the summary above and continue.
        </p>
      )}

      {p.planning ? (
        <div className="mt-8 flex flex-col gap-3 rounded-xl border border-line bg-white p-4 sm:flex-row sm:items-center">
          <p className="flex items-center gap-2 font-semibold text-brand">
            <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin motion-reduce:animate-none" />
            Building your personalized plan…
          </p>
          <button type="button" className={btnSecondary + " sm:ml-auto"} onClick={p.onCancelPlanning}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <button type="button" className={btnSecondary} onClick={p.onBack}>
            <ArrowLeft aria-hidden="true" className="h-5 w-5" />
            Back
          </button>
          <button type="button" className={btnPrimary} onClick={p.onContinue} disabled={!hasNeeds}>
            See my care plan
          </button>
        </div>
      )}
    </section>
  );
}
