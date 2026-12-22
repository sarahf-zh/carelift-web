"use client";

import {
  ChevronDown,
  CircleCheck,
  CircleHelp,
  ClipboardList,
  Copy,
  Info,
  Pencil,
  Phone,
  Printer,
  RotateCcw,
  Users,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { CATALOG, formatVerifiedDate } from "@/lib/catalog";
import { STATUS_LABELS, type HumanHelp, type Match, type MatchStatus, type Plan } from "@/lib/match";
import { plansForCounty, telHref } from "@/lib/plans";
import { fieldLabel } from "@/lib/questions";
import { stateRecord, supportedStatesText } from "@/lib/regions";
import { buildPlanText } from "@/lib/report";
import { DISCLAIMER } from "@/lib/safety";
import { NEED_SHORT_LABELS, type Profile, type Referral, type StateResource } from "@/lib/schema";
import type { Mode } from "./CareWizard";
import { btnPrimary, btnSecondary, card, ExternalLink, FictionalBadge, StepHeader } from "./ui";

type Props = {
  profile: Profile;
  plan: Plan;
  mode: Mode;
  onEdit: () => void;
  onReset: () => void;
  /** True when the AI planning step failed and these results come from the rule engine. */
  planFallback?: boolean;
  /** Set the Medicaid plan inline (recomputes the plan; no API call). */
  onPlanPick: (planId: string) => void;
};

const STATUS_STYLE: Record<MatchStatus, string> = {
  assessment_required: "bg-sky-50 text-sky-900 border-sky-300",
  potential_match: "bg-emerald-50 text-emerald-900 border-emerald-300",
  more_info_needed: "bg-amber-50 text-amber-900 border-amber-300",
  existing_service: "bg-violet-50 text-violet-900 border-violet-300",
};

function StatusBadge({ status }: { status: MatchStatus }) {
  const Icon = status === "more_info_needed" ? CircleHelp : status === "potential_match" ? CircleCheck : Info;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-3 py-0.5 text-sm font-semibold ${STATUS_STYLE[status]}`}>
      <Icon aria-hidden="true" className="h-4 w-4" />
      {STATUS_LABELS[status]}
    </span>
  );
}

function MatchCard({
  match,
  index,
  profile,
  onPlanPick,
}: {
  match: Match;
  index: number;
  profile: Profile;
  onPlanPick: (planId: string) => void;
}) {
  const program = CATALOG.programs.find((p) => p.id === match.programId);
  const [open, setOpen] = useState(index === 0);
  const bodyId = useId();
  const pickerId = useId();
  // Offer an inline plan picker on "ask your plan" cards when the county has verified plans.
  const countyPlans = plansForCounty(profile.county);
  const showPlanPicker =
    program?.pathType === "plan_assessment" && !match.action.phone && countyPlans.length > 0;
  if (!program) return null;
  return (
    <li className={`${card} ${index === 0 ? "border-2 border-brand" : ""}`}>
      {index === 0 && (
        <p className="mb-2 inline-block rounded-full bg-brand px-3 py-0.5 text-sm font-bold text-white">Start here</p>
      )}
      <h2 className="text-xl font-bold leading-snug">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full min-h-12 items-start justify-between gap-3 text-left"
        >
          <span>
            <span className="block">{program.title}</span>
            <span className="block text-base font-semibold text-muted">{program.name}</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`no-print mt-1 h-6 w-6 shrink-0 text-brand transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h2>
      <div className="mt-2">
        <StatusBadge status={match.status} />
      </div>

      <div id={bodyId} className={`${open ? "" : "hidden"} mt-4 space-y-4 print:block`}>
        <p className="text-muted">{program.benefitDescription}</p>
        <div>
          <h3 className="font-semibold">Why it may fit</h3>
          <p>{match.why}</p>
        </div>
        <div>
          <h3 className="font-semibold">Still to confirm</h3>
          <ul className="ml-5 list-disc">
            {match.unknownFactors.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl bg-brand-soft p-4">
          <h3 className="font-semibold">Next step</h3>
          <p>{match.nextAction}</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <a
              href={match.action.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`${btnPrimary} print-url`}
            >
              {match.action.label}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            {match.action.phone && (
              <a
                href={telHref(match.action.phone)}
                className={btnSecondary}
                aria-label={
                  match.action.phoneLabel
                    ? `${match.action.phoneLabel}: ${match.action.phone}`
                    : `Call ${match.action.phone}`
                }
              >
                <Phone aria-hidden="true" className="h-5 w-5 shrink-0" />
                <span className="flex flex-col text-left leading-tight">
                  <span>Call {match.action.phone}</span>
                  {match.action.phoneLabel && (
                    <span className="text-sm font-normal">
                      {match.action.phoneLabel.replace(/^Call /, "")}
                    </span>
                  )}
                </span>
              </a>
            )}
          </div>
        </div>
        {showPlanPicker && (
          <div className="no-print rounded-xl border border-line p-3">
            <label htmlFor={pickerId} className="block text-[15px] font-semibold">
              {fieldLabel("plan", profile)} Pick it to see the member services number.
            </label>
            <select
              id={pickerId}
              defaultValue=""
              onChange={(e) => e.target.value && onPlanPick(e.target.value)}
              className="mt-2 min-h-12 w-full rounded-lg border border-line bg-white px-3"
            >
              <option value="" disabled>
                Choose a plan…
              </option>
              {countyPlans.map((pl) => (
                <option key={pl.planId} value={pl.planId}>
                  {pl.planName}
                </option>
              ))}
              <option value="other">Another plan</option>
            </select>
          </div>
        )}
        {match.tip && (
          <p className="text-[15px]">
            <strong>Tip for your first call:</strong> {match.tip}
          </p>
        )}
        {match.notes.map((n) => (
          <p key={n.text} className="text-[15px]">
            <strong>Note:</strong> {n.text}{" "}
            {n.url && <ExternalLink href={n.url}>Learn more</ExternalLink>}
          </p>
        ))}
        <p className="text-sm text-muted">
          Official source: <ExternalLink href={program.sourceUrl}>{new URL(program.sourceUrl).hostname}</ExternalLink>{" "}
          · Source checked {formatVerifiedDate(program.verifiedOn)}
        </p>
      </div>
    </li>
  );
}

function HumanHelpBox({ help }: { help: HumanHelp }) {
  if (!help) return null;
  return (
    <aside aria-labelledby="human-help" className={`${card} mt-6 border-brand/40`}>
      <h2 id="human-help" className="flex items-center gap-2 text-xl font-bold">
        <Users aria-hidden="true" className="h-6 w-6 text-brand" />
        Need a person to help?
      </h2>
      {help.confirmAge && (
        <p className="mt-2 text-[15px] text-muted">
          Some of these services are for adults 50 or 60 and older. Please confirm the person&apos;s age.
        </p>
      )}
      <ReferralList items={help.referrals} />
    </aside>
  );
}

function ReferralList({ items }: { items: Referral[] }) {
  return (
    <ul className="mt-3 space-y-3">
      {items.map((r) => (
        <li key={r.id}>
          <ExternalLink href={r.url} className="font-semibold">
            {r.name}
          </ExternalLink>
          <p className="text-[15px] text-muted">{r.description}</p>
          {r.phone && (
            <a href={telHref(r.phone)} className="no-print text-[15px] font-semibold text-brand underline">
              Call {r.phone}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

function StateResourceList({ items }: { items: StateResource[] }) {
  return (
    <ul className="mt-3 space-y-2">
      {items.map((r) => (
        <li key={r.id}>
          <ExternalLink href={r.url}>{r.title}</ExternalLink>
        </li>
      ))}
    </ul>
  );
}

export default function CarePlan({ profile, plan, mode, onEdit, onReset, onPlanPick, planFallback }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fallbackRef = useRef<HTMLTextAreaElement>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [fallbackText, setFallbackText] = useState<string | null>(null);
  useEffect(() => headingRef.current?.focus(), []);
  useEffect(() => {
    if (fallbackText !== null) fallbackRef.current?.select();
  }, [fallbackText]);

  const reportText = () =>
    buildPlanText(profile, plan, CATALOG, { date: new Date(), fictional: mode === "demo", basis: mode });

  const copy = async () => {
    const text = reportText();
    try {
      await navigator.clipboard.writeText(text);
      setCopyState("copied");
      setFallbackText(null);
    } catch {
      setCopyState("failed");
      setFallbackText(text);
    }
  };

  return (
    <section aria-labelledby="plan-heading">
      <div className="no-print">
        <StepHeader step={3} />
      </div>
      {mode === "demo" && <FictionalBadge />}
      <h1
        id="plan-heading"
        ref={headingRef}
        tabIndex={-1}
        className="text-[28px] font-bold leading-tight sm:text-[32px]"
      >
        Your personalized care plan.
      </h1>
      <p className="mt-2 text-muted">
        {mode === "ai"
          ? plan.kind === "results" && plan.rankedBy === "ai"
            ? "Based on your description and answers. AI read your description and ranked these programs from our reviewed list. Links and phone numbers come from official sources."
            : "Based on your description and answers. AI helped read your description; programs are matched with fixed rules."
          : mode === "demo"
            ? plan.kind === "results" && plan.rankedBy === "ai"
              ? "Based on a fictional example. AI ranked these programs from our reviewed list. Links and phone numbers come from official sources."
              : "Based on a fictional example. Programs are matched with fixed rules."
            : "Based on your answers."}
      </p>
      {planFallback && (
        <p className="mt-2 rounded-lg border border-line bg-white px-3 py-2 text-sm text-muted" role="note">
          Our AI planning step wasn&apos;t available, so these results use our standard ranking. You can
          try again later with Edit answers → See my care plan.
        </p>
      )}
      <p className="mt-1 text-sm text-muted">
        Needs: {profile.needs.map((n) => NEED_SHORT_LABELS[n]).join(", ") || "none selected"}
      </p>

      <p className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-white p-4 text-[15px] font-semibold">
        <Info aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
        {DISCLAIMER}
      </p>

      {plan.kind === "results" && plan.matches.length > 0 && (
        <ol className="mt-6 space-y-4" aria-label="Recommended programs">
          {plan.matches.map((m, i) => (
            <MatchCard key={m.programId} match={m} index={i} profile={profile} onPlanPick={onPlanPick} />
          ))}
        </ol>
      )}

      {plan.kind === "results" && plan.matches.length === 0 && (
        <div className={`${card} mt-6`}>
          <h2 className="text-xl font-bold">No current program match</h2>
          <p className="mt-2">
            Based on these answers, we didn&apos;t find a program in our list that fits right now. That
            is not a denial. You can edit your answers, talk with a person, or check statewide benefits.
          </p>
          <StateResourceList items={plan.stateResources} />
          <button type="button" className={`${btnSecondary} no-print mt-4`} onClick={onEdit}>
            <Pencil aria-hidden="true" className="h-5 w-5" />
            Edit answers
          </button>
        </div>
      )}

      {plan.kind === "results" && plan.conditional.length > 0 && (
        <div className={`${card} mt-6`}>
          <h2 className="text-xl font-bold">If things change</h2>
          <p className="mt-1 text-sm text-muted">
            These programs don&apos;t fit your current answers. A known answer is not a formal denial.
          </p>
          <ul className="mt-3 space-y-3">
            {plan.conditional.map((c) => (
              <li key={c.programId}>
                <p>
                  <strong>{c.title}:</strong> {c.text}
                </p>
                <ExternalLink href={c.url} className="text-[15px]">
                  Official information
                </ExternalLink>
              </li>
            ))}
          </ul>
        </div>
      )}

      {plan.kind === "out_of_scope" && (
        <div className={`${card} mt-6`}>
          <h2 className="text-xl font-bold">This prototype covers {supportedStatesText()}</h2>
          <p className="mt-2">
            We can&apos;t match programs in other states yet. This free national service can
            connect you with local help in every state:
          </p>
          <ReferralList items={plan.national} />
        </div>
      )}

      {plan.kind === "county_unknown" && (
        <div className={`${card} mt-6`}>
          <h2 className="text-xl font-bold">
            {plan.reason === "not_covered" ? "We don't cover this county yet" : "Please confirm the county"}
          </h2>
          <p className="mt-2">
            {plan.reason === "not_covered"
              ? `CareLift covers 10 counties in each of ${supportedStatesText()}. Your county isn't one of them yet.`
              : "Local matching needs a supported county."}{" "}
            {plan.state
              ? `Here are official statewide ${stateRecord(plan.state)?.name ?? ""} resources for the needs you selected:`
              : "Tell us the state and county, or use this free national service to find local help:"}
          </p>
          {plan.state ? <StateResourceList items={plan.stateResources} /> : <ReferralList items={plan.national} />}
          <button type="button" className={`${btnPrimary} no-print mt-4`} onClick={onEdit}>
            {plan.reason === "not_covered" ? "Edit answers" : "Confirm county"}
          </button>
        </div>
      )}

      {plan.kind === "no_needs" && (
        <div className={`${card} mt-6`}>
          <h2 className="text-xl font-bold">Tell us what kind of help is needed</h2>
          <p className="mt-2">Choose at least one need so we can look for programs.</p>
          <button type="button" className={`${btnPrimary} no-print mt-4`} onClick={onEdit}>
            Choose needs
          </button>
        </div>
      )}

      {(plan.kind === "results" || plan.kind === "no_needs") && <HumanHelpBox help={plan.humanHelp} />}

      <div className="no-print mt-8">
        <p className="flex items-start gap-2 text-[15px] text-muted">
          <ClipboardList aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
          Before sharing: the copied or printed plan leaves out your description, but check it
          before sending it to anyone.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button type="button" className={btnPrimary} onClick={copy}>
            <Copy aria-hidden="true" className="h-5 w-5" />
            {copyState === "copied" ? "Copied!" : "Copy care plan"}
          </button>
          <button type="button" className={btnSecondary} onClick={() => window.print()}>
            <Printer aria-hidden="true" className="h-5 w-5" />
            Print / save PDF
          </button>
          <button type="button" className={btnSecondary} onClick={onEdit}>
            <Pencil aria-hidden="true" className="h-5 w-5" />
            Edit answers
          </button>
          <button type="button" className={btnSecondary} onClick={onReset}>
            <RotateCcw aria-hidden="true" className="h-5 w-5" />
            Start over
          </button>
        </div>
        <p aria-live="polite" className="mt-2 text-sm">
          {copyState === "copied" && "Care plan copied to your clipboard."}
          {copyState === "failed" && "Copy didn't work. Select the text below and copy it."}
        </p>
        {fallbackText !== null && (
          <div className="mt-2">
            <label htmlFor="plan-text" className="text-sm font-semibold">
              Care plan text
            </label>
            <textarea
              id="plan-text"
              ref={fallbackRef}
              readOnly
              value={fallbackText}
              rows={12}
              className="mt-1 w-full rounded-lg border border-line bg-white p-3 font-mono text-sm"
            />
          </div>
        )}
      </div>
    </section>
  );
}
