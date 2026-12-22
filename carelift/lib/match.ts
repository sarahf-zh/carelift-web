import { usablePrograms, type CatalogMode } from "./catalog";
import { contactFor } from "./contacts";
import { planEntry } from "./plans";
import { countyName, countyRecord, isCountyId, medicaidName, stateOfCounty, stateRecord } from "./regions";
import {
  NEED_LABELS,
  NEED_VALUES,
  type Catalog,
  type Need,
  type Profile,
  type ProfileField,
  type Program,
  type Referral,
  type StateResource,
} from "./schema";

export type MatchStatus =
  | "potential_match"
  | "more_info_needed"
  | "assessment_required"
  | "existing_service";

export type MatchNote = { text: string; url?: string };

/** Resolved action: catalog strings, optionally overridden by verified county contacts. */
export type MatchAction = { label: string; url: string; phone?: string; phoneLabel?: string };

export function planCardHint(stateId: string): string {
  return `Your ${medicaidName(stateId)} plan's member services number is on the plan ID card.`;
}

export type Match = {
  programId: string;
  status: MatchStatus;
  /** Internal ranking only; never shown to users or included in reports. */
  score: number;
  why: string;
  unknownFactors: string[];
  nextAction: string;
  action: MatchAction;
  matchedNeeds: Need[];
  notes: MatchNote[];
  /** Optional first-call tip written by the AI planning step (plain text). */
  tip?: string;
  /** Who ranked and explained this match. Rule engine when absent. */
  source?: "ai" | "rules";
};

export type ConditionalGuidance = {
  programId: string;
  title: string;
  text: string;
  url: string;
};

export const STATUS_LABELS: Record<MatchStatus, string> = {
  potential_match: "Potential match",
  more_info_needed: "More information needed",
  assessment_required: "Assessment required",
  existing_service: "Already receiving",
};

/** State the person's county belongs to (matching only runs for supported counties). */
function stateOf(p: Profile): string {
  return stateOfCounty(p.county) ?? p.state;
}

/** Fixed phrasing for unresolved screening factors. */
function unknownFactorText(f: ProfileField, p: Profile): string | undefined {
  const mn = medicaidName(stateOf(p));
  const table: Partial<Record<ProfileField, string>> = {
    mediCal: `Whether they currently have ${mn}`,
    living: "Whether they live at home or in a care facility",
    ageGroup: "Their age group (or, if under 65, disability status)",
    ongoingConditions: "Whether they have ongoing health conditions needing regular care",
    repeatedHospitalUse: "Whether they have had repeated hospital or ER visits",
    medicare: "Whether they have Medicare",
    plan: `Which ${mn} health plan they have`,
    financialStrain: "Whether costs are hard to afford",
  };
  return table[f];
}

type Screen =
  | {
      kind: "candidate";
      status: MatchStatus;
      /** S: 1 supported, 0.5 material unknowns, 0 conditional mismatch. */
      support: number;
      unknown: ProfileField[];
      extraFactors?: string[];
      facts: string[];
      nextAction?: string;
      notes?: MatchNote[];
    }
  | { kind: "suppressed"; guidance?: string; guidanceUrl?: string };

function unknowns(profile: Profile, fields: ProfileField[]): ProfileField[] {
  return fields.filter((f) => profile[f] === "unknown");
}

function referral(catalog: Catalog, id: string): Referral | undefined {
  return catalog.referrals.find((r) => r.id === id);
}

function homeCareName(p: Profile): string {
  return stateRecord(stateOf(p))?.homeCareName ?? "home care";
}

/**
 * Home-care contact: the verified county page if we have one, else the program's official page.
 * Phone: a verified county home-care line, else the county social services office (which takes
 * applications), else the program's statewide number.
 */
export function homeCareAction(p: Profile, program?: Program): MatchAction {
  const c = countyRecord(p.county);
  const st = stateRecord(stateOf(p));
  const hc = homeCareName(p);
  const base: MatchAction =
    c && c.homeCareLinkStatus === "verified" && c.homeCareUrl
      ? { label: `Contact ${c.name} ${hc}`, url: c.homeCareUrl }
      : program
        ? { label: program.actionLabel, url: program.actionUrl }
        : { label: `Find your county ${hc} office`, url: st?.homeCareListUrl ?? "https://eldercare.acl.gov/home" };
  // Programs whose next step names a statewide line (NY assessor, NV fiscal agent, PA Consumer
  // Service Center): the button must match the next-step text, so use that line.
  if (program?.phone) {
    return { ...base, phone: program.phone, phoneLabel: `Call the statewide line for ${program.title.toLowerCase()}` };
  }
  const line = contactFor(p.county, "home_care");
  if (line) return { ...base, phone: line.phone, phoneLabel: `Call ${line.label}` };
  const soc = contactFor(p.county, "social_services");
  if (soc) return { ...base, phone: soc.phone, phoneLabel: `Call ${soc.label} (ask about ${hc})` };
  return program?.phone ? { ...base, phone: program.phone } : base;
}

/** County social services line for programs the county handles (food help, Medicare Savings Programs). */
function countyOfficeAction(program: Program, p: Profile): MatchAction {
  const base: MatchAction = { label: program.actionLabel, url: program.actionUrl, phone: program.phone };
  const soc = contactFor(p.county, "social_services");
  return soc ? { ...base, phone: soc.phone, phoneLabel: `Call ${soc.label}` } : base;
}

/** Plan-assessment programs: add the plan's verified member services number when known. */
export function planAction(program: Program, p: Profile): MatchAction {
  const base: MatchAction = { label: program.actionLabel, url: program.actionUrl, phone: program.phone };
  // Picking a Medicaid plan implies Medicaid coverage (a known "no" is suppressed earlier).
  const entry = planEntry(p.county, p.plan);
  return entry
    ? { ...base, phone: entry.phone, phoneLabel: `Call ${entry.planName} member services` }
    : base;
}

function homeCareNextAction(program: Program, p: Profile): string {
  // California's IHSS is county-run, so name the county; other states use their own wording.
  if (program.state === "CA") {
    const name = isCountyId(p.county) ? countyName(p.county) : "your county";
    return `Contact ${name} IHSS and ask how to apply. A county social worker does an in-home assessment.`;
  }
  return program.actionText;
}

/** Program-kind screening gates (preliminary, not full eligibility). */
function screen(program: Program, p: Profile, catalog: Catalog): Screen {
  const st = stateRecord(program.state);
  const mn = st?.medicaidName ?? "Medicaid";
  // Medicaid-dependent records: known "no" is never presented as a current match.
  if (program.requiresMedicaid && p.mediCal === "no") {
    return {
      kind: "suppressed",
      guidance: `${program.title} (${program.name}) is a ${mn} benefit. If they enroll in ${mn} later, ask about it then. You can check ${mn} and other benefits on ${st?.applyName ?? "your state's benefits site"} or ask a local social worker for help.`,
      guidanceUrl: st?.applyUrl ?? program.sourceUrl,
    };
  }
  const mc = p.mediCal === "yes" ? [`has ${mn}`] : [];
  const hc = st?.homeCareName ?? "home care";

  switch (program.kind) {
    case "home_care": {
      if (p.currentIHSS === "yes") {
        return {
          kind: "candidate",
          status: "existing_service",
          support: 1,
          unknown: [],
          facts: [`already receives ${hc}`],
          nextAction: `Contact their current ${hc} case worker and ask about a reassessment if needs have changed.`,
        };
      }
      if (p.living === "facility") {
        return {
          kind: "suppressed",
          guidance: `${hc} supports people living at home. If they plan to move home from a care facility, ask about ${hc} before the move.`,
          guidanceUrl: homeCareAction(p, program).url,
        };
      }
      const missing = unknowns(p, ["mediCal", "living", "ageGroup"]);
      const facts = [...mc];
      if (p.living === "home") facts.push("lives at home");
      if (p.ageGroup === "65plus") facts.push("is 65 or older");
      if (missing.length > 0) {
        return { kind: "candidate", status: "more_info_needed", support: 0.5, unknown: missing, facts };
      }
      if (p.ageGroup !== "65plus") {
        // Never exclude by age alone: younger adults may qualify based on disability.
        return {
          kind: "candidate",
          status: "assessment_required",
          support: 0.5,
          unknown: [],
          extraFactors: [`Under 65, ${mn} home care may still be available based on disability; the program decides.`],
          facts,
        };
      }
      return { kind: "candidate", status: "assessment_required", support: 1, unknown: [], facts };
    }

    case "adult_day": {
      if (p.ongoingConditions === "no") {
        return {
          kind: "suppressed",
          guidance: `${program.title} is for adults with ongoing health needs, so it may not fit right now. This is not a denial; if health needs change, ask about an assessment.`,
          guidanceUrl: program.sourceUrl,
        };
      }
      const missing = unknowns(p, ["mediCal", "ongoingConditions"]);
      const facts = [...mc];
      if (p.ongoingConditions === "yes") facts.push("has ongoing health conditions");
      if (missing.length > 0) {
        return { kind: "candidate", status: "more_info_needed", support: 0.5, unknown: missing, facts };
      }
      return { kind: "candidate", status: "assessment_required", support: 1, unknown: [], facts };
    }

    case "care_coordination": {
      if (p.repeatedHospitalUse === "no" && p.ongoingConditions === "no") {
        return {
          kind: "suppressed",
          guidance: `${program.title} is for ${mn} members with complex needs. Based on your answers it may not fit right now; this is not a denial. Ask the health plan if the situation changes.`,
          guidanceUrl: program.sourceUrl,
        };
      }
      const facts = [...mc];
      if (p.repeatedHospitalUse === "yes") facts.push("has had repeated hospital or ER visits");
      if (p.ongoingConditions === "yes") facts.push("has ongoing health conditions");
      const notes: MatchNote[] = [];
      const av = referral(catalog, "avenidas_ecm");
      if (av && p.county === "ca_santa_clara" && p.mediCal === "yes" && p.plan === "scfhp") {
        notes.push({
          text: "Avenidas is one ECM provider for some SCFHP members. Ask the plan whether it is an option; eligibility and availability are not guaranteed.",
          url: av.url,
        });
      }
      const hasDriver = p.repeatedHospitalUse === "yes" || p.ongoingConditions === "yes";
      const missing = unknowns(p, ["mediCal"]);
      if (!hasDriver) missing.push(...unknowns(p, ["repeatedHospitalUse", "ongoingConditions"]));
      if (p.mediCal === "yes" && hasDriver) {
        return { kind: "candidate", status: "assessment_required", support: 1, unknown: [], facts, notes };
      }
      return { kind: "candidate", status: "more_info_needed", support: 0.5, unknown: missing, facts, notes };
    }

    case "rides":
    case "home_supports": {
      if (p.mediCal === "unknown") {
        return { kind: "candidate", status: "more_info_needed", support: 0.5, unknown: ["mediCal"], facts: [] };
      }
      return {
        kind: "candidate",
        status: program.kind === "rides" ? "potential_match" : "assessment_required",
        support: 1,
        unknown: program.kind === "home_supports" ? unknowns(p, ["plan"]) : [],
        facts: mc,
      };
    }

    case "food": {
      // Any coverage. Financial strain supports relevance but never confirms eligibility.
      return {
        kind: "candidate",
        status: "potential_match",
        support: p.financialStrain === "yes" ? 1 : 0.5,
        unknown: [],
        facts: p.financialStrain === "yes" ? ["said costs are hard to afford"] : [],
      };
    }

    case "medicaid_apply": {
      // Only when they don't have Medicaid today: applying is the first step to the Medicaid programs.
      if (p.mediCal !== "no") return { kind: "suppressed" };
      return {
        kind: "candidate",
        status: "more_info_needed",
        support: 1,
        unknown: [],
        facts: [`doesn't have ${mn} right now`],
      };
    }

    case "medicare_savings": {
      if (p.medicare === "no") return { kind: "suppressed" };
      if (p.medicare === "unknown") {
        return { kind: "candidate", status: "more_info_needed", support: 0.5, unknown: ["medicare"], facts: [] };
      }
      return { kind: "candidate", status: "assessment_required", support: 1, unknown: [], facts: ["has Medicare"] };
    }

    default:
      return { kind: "suppressed" };
  }
}

export function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function actionFor(program: Program, p: Profile): MatchAction {
  if (program.kind === "home_care") return homeCareAction(p, program);
  if (program.pathType === "plan_assessment") return planAction(program, p);
  if (program.kind === "food" || program.kind === "medicare_savings" || program.kind === "medicaid_apply") {
    return countyOfficeAction(program, p);
  }
  return { label: program.actionLabel, url: program.actionUrl, phone: program.phone };
}

type Evaluation = { matches: Match[]; conditional: ConditionalGuidance[] };

/** Full evaluation over the catalog (all candidates, sorted). */
export function evaluate(profile: Profile, catalog: Catalog, mode: CatalogMode = "live"): Evaluation {
  const needs = new Set(profile.needs);
  const matches: Match[] = [];
  const conditional: ConditionalGuidance[] = [];

  // 1. Region + review status. Matching only runs for a supported county, with that state's programs.
  const state = stateOfCounty(profile.county);
  if (!state) return { matches, conditional };
  const programs = usablePrograms(catalog, mode).filter((p) => p.state === state);

  for (const program of programs) {
    // 2. Explicit need intersection only.
    const matchedNeeds = program.needs.filter((n) => needs.has(n));
    if (matchedNeeds.length === 0) continue;

    // 3. Program-kind gates.
    const s = screen(program, profile, catalog);
    if (s.kind === "suppressed") {
      if (s.guidance && s.guidanceUrl) {
        conditional.push({ programId: program.id, title: program.title, text: s.guidance, url: s.guidanceUrl });
      }
      continue;
    }

    // 4. Deterministic score (status is independent of score).
    const N = Math.min(1, matchedNeeds.length / 2);
    const A = s.status === "existing_service" || program.pathType === "direct" ? 1 : 0.5;
    const score = Math.round((0.5 * N + 0.3 * s.support + 0.2 * A) * 1000) / 1000;

    // 5. Fixed templates + catalog strings only.
    let why = `You mentioned ${joinList(matchedNeeds.map((n) => NEED_LABELS[n]))}. ${program.title} may help with these needs.`;
    if (s.facts.length > 0) why += ` ${capitalize("you told us the person " + joinList(s.facts))}.`;

    const action = actionFor(program, profile);
    const notes: MatchNote[] = [...(s.notes ?? [])];
    // Statewide line shown on the button: still mention a verified local office.
    const localHomeCare =
      program.kind === "home_care"
        ? (contactFor(profile.county, "home_care") ?? contactFor(profile.county, "social_services"))
        : undefined;
    if (localHomeCare && action.phone !== localHomeCare.phone) {
      notes.push({ text: `Local office: ${localHomeCare.label}, ${localHomeCare.phone}.` });
    }
    if (program.pathType === "plan_assessment" && !action.phone) notes.push({ text: planCardHint(state) });

    const unknownFactors = [
      ...s.unknown.map((f) => unknownFactorText(f, profile)).filter((t): t is string => Boolean(t)),
      ...(s.extraFactors ?? []),
      ...program.remainingFactors,
    ];

    matches.push({
      programId: program.id,
      status: s.status,
      score,
      why,
      unknownFactors,
      nextAction: s.nextAction ?? (program.kind === "home_care" ? homeCareNextAction(program, profile) : program.actionText),
      action,
      matchedNeeds,
      notes,
    });
  }

  // Sort: newly identified options before existing services, then score desc,
  // matched needs desc, catalog ID asc.
  matches.sort(
    (a, b) =>
      Number(a.status === "existing_service") - Number(b.status === "existing_service") ||
      b.score - a.score ||
      b.matchedNeeds.length - a.matchedNeeds.length ||
      a.programId.localeCompare(b.programId),
  );
  return { matches, conditional };
}

/** match(profile, catalog) -> Match[] (up to 3). */
export function match(profile: Profile, catalog: Catalog, mode: CatalogMode = "live"): Match[] {
  return evaluate(profile, catalog, mode).matches.slice(0, 3);
}

export type HumanHelp = { referrals: Referral[]; confirmAge: boolean } | null;

export type Plan =
  | { kind: "no_needs"; humanHelp: HumanHelp; stateResources: StateResource[] }
  | { kind: "out_of_scope"; national: Referral[] }
  | {
      /** County not chosen yet, or a county we don't cover yet: state-level guidance only. */
      kind: "county_unknown";
      reason: "unknown" | "not_covered";
      state?: string;
      stateResources: StateResource[];
      national: Referral[];
    }
  | {
      kind: "results";
      /** "ai" when the second AI call chose and explained the matches; rule engine otherwise. */
      rankedBy?: "ai" | "rules";
      matches: Match[];
      conditional: ConditionalGuidance[];
      humanHelp: HumanHelp;
      stateResources: StateResource[];
    };

/** The state's main benefits application portal, as a resource. */
export function applyResource(stateId: string): StateResource[] {
  const st = stateRecord(stateId);
  if (!st) return [];
  return [
    {
      id: `${st.id.toLowerCase()}_apply`,
      state: st.id,
      title: `${st.applyName}: apply for ${st.medicaidName} and other benefits`,
      needs: [...NEED_VALUES],
      url: st.applyUrl,
    },
  ];
}

export function stateResourcesFor(needs: Need[], catalog: Catalog, stateId: string): StateResource[] {
  const set = new Set(needs);
  return catalog.stateResources.filter((r) => r.state === stateId && r.needs.some((n) => set.has(n)));
}

/** Human help box: supported-county users age 50+ or unknown age (with confirm-age prompt). */
export function humanHelpFor(profile: Profile, catalog: Catalog): HumanHelp {
  const state = stateOfCounty(profile.county);
  if (!state) return null;
  if (profile.ageGroup === "under50") return null;
  // County-specific partners first (e.g. Avenidas for Santa Clara), then the statewide aging line.
  const aaa = contactFor(profile.county, "aaa");
  const referrals = catalog.referrals
    .filter((r) => r.id !== "avenidas_ecm" && (r.scope === profile.county || r.scope === state))
    // Use the county's own Area Agency on Aging line when we have it.
    .map((r) => {
      if (r.scope !== state || !aaa) return r;
      const statewide = r.phone ? ` Statewide: ${r.phone}.` : "";
      const base = r.description.replace(/ Call 800-510-2020 or pick your county on the state's map\./, "");
      return {
        ...r,
        phone: aaa.phone,
        description: `${base} Local line for ${countyName(profile.county)}: ${aaa.phone}.${statewide}`,
      };
    });
  return { referrals, confirmAge: profile.ageGroup === "unknown" };
}

export function buildPlan(profile: Profile, catalog: Catalog, mode: CatalogMode = "live"): Plan {
  const national = catalog.referrals.filter((r) => r.scope === "national");
  const countyState = stateOfCounty(profile.county);
  const state = countyState ?? (stateRecord(profile.state) ? profile.state : undefined);
  if (!countyState && profile.state === "other") {
    return { kind: "out_of_scope", national };
  }
  if (profile.needs.length === 0) {
    return {
      kind: "no_needs",
      humanHelp: humanHelpFor(profile, catalog),
      stateResources: state ? applyResource(state) : [],
    };
  }
  if (!countyState) {
    return {
      kind: "county_unknown",
      reason: profile.county === "other" ? "not_covered" : "unknown",
      state,
      stateResources: state ? stateResourcesFor(profile.needs, catalog, state) : [],
      national,
    };
  }
  const { matches, conditional } = evaluate(profile, catalog, mode);
  return {
    kind: "results",
    matches: matches.slice(0, 3),
    conditional,
    humanHelp: humanHelpFor(profile, catalog),
    stateResources: applyResource(countyState),
  };
}
