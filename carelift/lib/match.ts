import { usablePrograms, type CatalogMode } from "./catalog";
import { countyName, countyRecord, IHSS_COUNTY_OFFICES_URL, isCaCounty } from "./counties";
import { contactFor } from "./contacts";
import { planEntry } from "./plans";
import {
  NEED_LABELS,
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

/** Resolved action: catalog strings, optionally overridden by the verified county directory. */
export type MatchAction = { label: string; url: string; phone?: string; phoneLabel?: string };

export const PLAN_CARD_HINT =
  "Your Medi-Cal plan's member services number is on the plan ID card.";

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

/** Fixed phrasing for unresolved screening factors. */
const UNKNOWN_FACTOR_TEXT: Partial<Record<ProfileField, string>> = {
  mediCal: "Whether they currently have Medi-Cal",
  living: "Whether they live at home or in a care facility",
  ageGroup: "Their age group (or, if under 65, disability status)",
  ongoingConditions: "Whether they have ongoing health conditions needing regular care",
  repeatedHospitalUse: "Whether they have had repeated hospital or ER visits",
  medicare: "Whether they have Medicare",
  plan: "Which Medi-Cal health plan they have",
  financialStrain: "Whether costs are hard to afford",
};

const MEDI_CAL_DEPENDENT = new Set(["ihss", "cbas", "ecm", "rides", "supports"]);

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

function benefitsCalUrl(catalog: Catalog): string {
  return (
    catalog.stateResources.find((r) => r.id === "state_benefitscal")?.url ??
    "https://benefitscal.com/"
  );
}

function referral(catalog: Catalog, id: string): Referral | undefined {
  return catalog.referrals.find((r) => r.id === id);
}

/** County IHSS contact: verified county link if available, else the official CDSS county list. */
export function ihssAction(p: Profile): MatchAction {
  const c = countyRecord(p.county);
  const base: MatchAction =
    c && c.ihssLinkStatus === "verified" && c.ihssUrl
      ? { label: `Contact ${c.name} IHSS`, url: c.ihssUrl }
      : { label: "Find your county IHSS office", url: IHSS_COUNTY_OFFICES_URL };
  // Prefer a verified IHSS line; otherwise the county social services office (which takes IHSS applications).
  const ihss = contactFor(p.county, "ihss");
  if (ihss) return { ...base, phone: ihss.phone, phoneLabel: `Call ${ihss.label}` };
  const soc = contactFor(p.county, "social_services");
  if (soc) return { ...base, phone: soc.phone, phoneLabel: `Call ${soc.label} (ask about IHSS)` };
  return base;
}

/** County social services line for programs the county handles (CalFresh, Medicare Savings Programs). */
function countyOfficeAction(program: Program, p: Profile): MatchAction {
  const base: MatchAction = { label: program.actionLabel, url: program.actionUrl, phone: program.phone };
  const soc = contactFor(p.county, "social_services");
  return soc ? { ...base, phone: soc.phone, phoneLabel: `Call ${soc.label}` } : base;
}

/** Plan-assessment programs: add the plan's verified member services number when known. */
export function planAction(program: Program, p: Profile): MatchAction {
  const base: MatchAction = { label: program.actionLabel, url: program.actionUrl };
  // Picking a Medi-Cal plan implies Medi-Cal coverage (a known "no" is suppressed earlier).
  const entry = planEntry(p.county, p.plan);
  return entry
    ? { ...base, phone: entry.phone, phoneLabel: `Call ${entry.planName} member services` }
    : base;
}

function ihssNextAction(p: Profile): string {
  const name = isCaCounty(p.county) ? countyName(p.county) : "your county";
  return `Contact ${name} IHSS and ask how to apply. A county social worker does an in-home assessment.`;
}

/** Program-specific screening gates (preliminary, not full eligibility). */
function screen(program: Program, p: Profile, catalog: Catalog): Screen {
  // Medi-Cal-dependent records: known "no" is never presented as a current match.
  if (MEDI_CAL_DEPENDENT.has(program.id) && p.mediCal === "no") {
    return {
      kind: "suppressed",
      guidance: `${program.title} (${program.name}) is a Medi-Cal benefit. If they enroll in Medi-Cal later, ask about it then. You can check Medi-Cal and other benefits on BenefitsCal or ask a local social worker for help.`,
      guidanceUrl: benefitsCalUrl(catalog),
    };
  }
  const mc = p.mediCal === "yes" ? ["has Medi-Cal"] : [];

  switch (program.id) {
    case "ihss": {
      if (p.currentIHSS === "yes") {
        return {
          kind: "candidate",
          status: "existing_service",
          support: 1,
          unknown: [],
          facts: ["already receives IHSS"],
          nextAction:
            "Contact the current county IHSS social worker and ask about a reassessment if needs have changed.",
        };
      }
      if (p.living === "facility") {
        return {
          kind: "suppressed",
          guidance:
            `IHSS supports people living at home. If they plan to move home from a care facility, ask ${countyName(p.county)} IHSS about support before the move.`,
          guidanceUrl: ihssAction(p).url,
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
          extraFactors: ["Under 65, IHSS may still be available based on disability; the county decides."],
          facts,
        };
      }
      return { kind: "candidate", status: "assessment_required", support: 1, unknown: [], facts };
    }

    case "cbas": {
      if (p.ongoingConditions === "no") {
        return {
          kind: "suppressed",
          guidance:
            "CBAS is for adults with ongoing health needs, so it may not fit right now. This is not a denial; if health needs change, ask the health plan about a CBAS assessment.",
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

    case "ecm": {
      if (p.repeatedHospitalUse === "no" && p.ongoingConditions === "no") {
        return {
          kind: "suppressed",
          guidance:
            "ECM is for specific groups of Medi-Cal members with complex needs. Based on your answers it may not fit right now; this is not a denial. Ask the health plan if the situation changes.",
          guidanceUrl: program.sourceUrl,
        };
      }
      const facts = [...mc];
      if (p.repeatedHospitalUse === "yes") facts.push("has had repeated hospital or ER visits");
      if (p.ongoingConditions === "yes") facts.push("has ongoing health conditions");
      const notes: MatchNote[] = [];
      const av = referral(catalog, "avenidas_ecm");
      if (
        av &&
        (p.county === "santa_clara" || p.county === "san_mateo") &&
        p.mediCal === "yes" &&
        (p.plan === "scfhp" || p.plan === "hpsm")
      ) {
        notes.push({
          text: "Avenidas is one ECM provider for some SCFHP or HPSM members. Ask the plan whether it is an option; eligibility and availability are not guaranteed.",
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
    case "supports": {
      if (p.mediCal === "unknown") {
        return { kind: "candidate", status: "more_info_needed", support: 0.5, unknown: ["mediCal"], facts: [] };
      }
      return {
        kind: "candidate",
        status: program.id === "rides" ? "potential_match" : "assessment_required",
        support: 1,
        unknown: program.id === "supports" ? unknowns(p, ["plan"]) : [],
        facts: mc,
      };
    }

    case "calfresh": {
      // Any coverage. Financial strain supports relevance but never confirms eligibility.
      return {
        kind: "candidate",
        status: "potential_match",
        support: p.financialStrain === "yes" ? 1 : 0.5,
        unknown: [],
        facts: p.financialStrain === "yes" ? ["said costs are hard to afford"] : [],
      };
    }

    case "msp": {
      if (p.medicare === "no") return { kind: "suppressed" };
      if (p.medicare === "unknown") {
        return { kind: "candidate", status: "more_info_needed", support: 0.5, unknown: ["medicare"], facts: [] };
      }
      return { kind: "candidate", status: "assessment_required", support: 1, unknown: [], facts: ["has Medicare"] };
    }

    default:
      // Unknown record IDs have no screening rules: never render them.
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

type Evaluation = { matches: Match[]; conditional: ConditionalGuidance[] };

/** Full evaluation over the catalog (all candidates, sorted). */
export function evaluate(profile: Profile, catalog: Catalog, mode: CatalogMode = "live"): Evaluation {
  const needs = new Set(profile.needs);
  const matches: Match[] = [];
  const conditional: ConditionalGuidance[] = [];

  // 1. Region + review status. Matching only runs for a known California county.
  if (!isCaCounty(profile.county)) return { matches, conditional };
  const programs = usablePrograms(catalog, mode).filter((p) => p.region === "california");

  for (const program of programs) {
    // 2. Explicit need intersection only.
    const matchedNeeds = program.needs.filter((n) => needs.has(n));
    if (matchedNeeds.length === 0) continue;

    // 3. Program-specific gates.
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

    const action: MatchAction =
      program.id === "ihss"
        ? ihssAction(profile)
        : program.pathType === "plan_assessment"
          ? planAction(program, profile)
          : program.id === "calfresh" || program.id === "msp"
            ? countyOfficeAction(program, profile)
            : { label: program.actionLabel, url: program.actionUrl, phone: program.phone };
    const notes: MatchNote[] = [...(s.notes ?? [])];
    if (program.pathType === "plan_assessment" && !action.phone) notes.push({ text: PLAN_CARD_HINT });

    const unknownFactors = [
      ...s.unknown.map((f) => UNKNOWN_FACTOR_TEXT[f]).filter((t): t is string => Boolean(t)),
      ...(s.extraFactors ?? []),
      ...program.remainingFactors,
    ];

    matches.push({
      programId: program.id,
      status: s.status,
      score,
      why,
      unknownFactors,
      nextAction: s.nextAction ?? (program.id === "ihss" ? ihssNextAction(profile) : program.actionText),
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
  | { kind: "county_unknown"; stateResources: StateResource[] }
  | {
      kind: "results";
      matches: Match[];
      conditional: ConditionalGuidance[];
      humanHelp: HumanHelp;
      stateResources: StateResource[];
    };

export function stateResourcesFor(needs: Need[], catalog: Catalog): StateResource[] {
  const set = new Set(needs);
  return catalog.stateResources.filter((r) => r.needs.some((n) => set.has(n)));
}

/** Human help box: in-scope (California) users age 50+ or unknown age (with confirm-age prompt). */
export function humanHelpFor(profile: Profile, catalog: Catalog): HumanHelp {
  if (!isCaCounty(profile.county)) return null;
  if (profile.ageGroup === "under50") return null;
  // County-specific partners first (e.g. Avenidas for Santa Clara), then statewide AAA line.
  const aaa = contactFor(profile.county, "aaa");
  const referrals = catalog.referrals
    .filter((r) => r.id !== "avenidas_ecm" && (r.scope === profile.county || r.scope === "california"))
    // Use the county's own Area Agency on Aging line when we have it.
    .map((r) =>
      r.id === "ca_aaa" && aaa
        ? {
            ...r,
            phone: aaa.phone,
            description: `${r.description.replace(/ Call 800-510-2020 or pick your county on the state's map\./, "")} Local line for ${countyName(profile.county)}: ${aaa.phone}. Statewide: 800-510-2020.`,
          }
        : r,
    );
  return { referrals, confirmAge: profile.ageGroup === "unknown" };
}

export function buildPlan(profile: Profile, catalog: Catalog, mode: CatalogMode = "live"): Plan {
  if (profile.county === "other") {
    return { kind: "out_of_scope", national: catalog.referrals.filter((r) => r.scope === "national") };
  }
  if (profile.needs.length === 0) {
    return {
      kind: "no_needs",
      humanHelp: humanHelpFor(profile, catalog),
      stateResources: catalog.stateResources.filter((r) => r.id === "state_benefitscal"),
    };
  }
  if (profile.county === "unknown") {
    return { kind: "county_unknown", stateResources: stateResourcesFor(profile.needs, catalog) };
  }
  const { matches, conditional } = evaluate(profile, catalog, mode);
  return {
    kind: "results",
    matches: matches.slice(0, 3),
    conditional,
    humanHelp: humanHelpFor(profile, catalog),
    stateResources: catalog.stateResources.filter((r) => r.id === "state_benefitscal"),
  };
}
