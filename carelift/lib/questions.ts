import { planName, plansForCounty } from "./plans";
import { countiesOfState, countyRecord, medicaidName, stateOfCounty, stateRecord, STATES } from "./regions";
import type { Catalog, Need, Profile, ProfileField, Program } from "./schema";

export type Choice = { value: string; label: string };

export type Question = {
  id: ProfileField;
  label: string;
  choices: Choice[];
  priority: number;
  reason: string;
};

const TRI_CHOICES: Choice[] = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "unknown", label: "Not sure" },
];

/**
 * Base labels and choices for every profile field (also used by the Edit details panel).
 * State-specific wording (Medicaid / home-care program names, county lists) comes from
 * fieldLabel() and fieldChoices().
 */
export const FIELD_META: Record<
  ProfileField,
  { label: string; summaryLabel: string; choices: Choice[] }
> = {
  state: {
    label: "Which state does the person live in?",
    summaryLabel: "State",
    choices: [
      // No "Not sure": it would behave exactly like "Another state".
      ...STATES.map((s) => ({ value: s.id, label: s.name })),
      { value: "other", label: "Another state" },
    ],
  },
  county: {
    label: "Which county does the person live in?",
    summaryLabel: "County",
    choices: [
      ...STATES.flatMap((s) => s.counties.map((c) => ({ value: c.id, label: `${c.name}, ${s.name}` }))),
      { value: "other", label: "Another county" },
      { value: "unknown", label: "Not sure" },
    ],
  },
  mediCal: {
    label: "Do they currently have Medicaid?",
    summaryLabel: "Medicaid",
    choices: TRI_CHOICES,
  },
  living: {
    label: "Do they live at home or in a care facility?",
    summaryLabel: "Living setting",
    choices: [
      { value: "home", label: "At home" },
      { value: "facility", label: "Care facility" },
      { value: "unknown", label: "Not sure" },
    ],
  },
  ageGroup: {
    label: "How old are they?",
    summaryLabel: "Age group",
    choices: [
      { value: "under50", label: "Under 50" },
      { value: "50to64", label: "50–64" },
      { value: "65plus", label: "65+" },
      { value: "unknown", label: "Not sure" },
    ],
  },
  currentIHSS: {
    label: "Do they already get in-home care through Medicaid?",
    summaryLabel: "Already gets Medicaid home care",
    choices: TRI_CHOICES,
  },
  ongoingConditions: {
    label: "Do they have ongoing health conditions needing regular care?",
    summaryLabel: "Ongoing health conditions",
    choices: TRI_CHOICES,
  },
  repeatedHospitalUse: {
    label: "Have they had repeated hospital or ER visits recently?",
    summaryLabel: "Repeated hospital/ER visits",
    choices: TRI_CHOICES,
  },
  medicare: {
    label: "Do they have Medicare?",
    summaryLabel: "Medicare",
    choices: TRI_CHOICES,
  },
  plan: {
    label: "Which Medicaid health plan do they have?",
    summaryLabel: "Medicaid plan",
    // County-specific plans are added by fieldChoices() from data/plans.json.
    choices: [
      { value: "other", label: "Other" },
      { value: "unknown", label: "Not sure" },
    ],
  },
  financialStrain: {
    label: "Are costs difficult to afford?",
    summaryLabel: "Costs hard to afford",
    choices: TRI_CHOICES,
  },
  caregiverLimited: {
    label: "Is the family caregiver's time limited (for example, by work)?",
    summaryLabel: "Caregiver time limited",
    choices: TRI_CHOICES,
  },
};

type ProfileContext = Pick<Profile, "state" | "county">;

/** State in effect for wording: the county's state if known, else the chosen state. */
export function effectiveState(p: ProfileContext): string {
  return stateOfCounty(p.county) ?? p.state;
}

/** Question/edit label with the state's own program names. */
export function fieldLabel(field: ProfileField, p: ProfileContext): string {
  const st = stateRecord(effectiveState(p));
  if (!st) return FIELD_META[field].label;
  switch (field) {
    case "mediCal":
      return st.medicaidName === "Medicaid"
        ? "Do they currently have Medicaid?"
        : `Do they currently have ${st.medicaidName}?`;
    case "currentIHSS":
      return `Do they already receive ${st.homeCareName}?`;
    case "plan":
      return `Which ${st.medicaidName} plan do they have?`;
    case "county":
      return `Which ${st.name} county does the person live in?`;
    default:
      return FIELD_META[field].label;
  }
}

/** Short summary label with the state's own program names. */
export function fieldSummaryLabel(field: ProfileField, p: ProfileContext): string {
  const st = stateRecord(effectiveState(p));
  if (!st) return FIELD_META[field].summaryLabel;
  if (field === "mediCal") return st.medicaidName;
  if (field === "currentIHSS") return `Already receives ${st.homeCareName}`;
  if (field === "plan") return `${st.medicaidName} plan`;
  return FIELD_META[field].summaryLabel;
}

/** Choices for a field given the current profile (county list and plans depend on the state/county). */
export function fieldChoices(field: ProfileField, p: ProfileContext): Choice[] {
  if (field === "plan") {
    return [
      ...plansForCounty(p.county).map((e) => ({ value: e.planId, label: e.planName })),
      ...FIELD_META.plan.choices,
    ];
  }
  if (field === "county") {
    const st = stateRecord(p.state);
    if (!st) return FIELD_META.county.choices;
    return [
      ...countiesOfState(st.id).map((c) => ({ value: c.id, label: c.name })),
      { value: "other", label: `Another ${st.name} county` },
      { value: "unknown", label: "Not sure" },
    ];
  }
  return FIELD_META[field].choices;
}

export function choiceLabel(field: ProfileField, value: string): string {
  if (field === "plan" && value !== "other" && value !== "unknown") return planName(value);
  if (field === "county") {
    const c = countyRecord(value);
    if (c) return c.name;
  }
  return FIELD_META[field].choices.find((c) => c.value === value)?.label ?? value;
}

type Rule = {
  id: ProfileField;
  priority: number;
  /** Program kinds whose screening depends on this field. Empty = always relevant. */
  kinds: Program["kind"][];
  reason: (p: Profile) => string;
  extra?: (p: Profile) => boolean;
};

const MEDICAID_KINDS: Program["kind"][] = ["home_care", "adult_day", "care_coordination", "rides", "home_supports"];

/** Fixed order = table order in the spec (used as tie-breaker). */
const RULES: Rule[] = [
  { id: "state", priority: 101, kinds: [], reason: () => "CareLift covers selected counties in a few states.", extra: (p) => p.county === "unknown" },
  { id: "county", priority: 100, kinds: [], reason: () => "Local contacts differ by county.", extra: (p) => p.state !== "other" },
  { id: "mediCal", priority: 90, kinds: MEDICAID_KINDS, reason: (p) => `Several care programs are part of ${medicaidName(effectiveState(p))}.` },
  { id: "living", priority: 85, kinds: ["home_care", "home_supports"], reason: () => "In-home programs depend on where the person lives." },
  { id: "ageGroup", priority: 80, kinds: MEDICAID_KINDS, reason: () => "Some programs and local help are for older adults." },
  { id: "currentIHSS", priority: 75, kinds: ["home_care"], reason: () => "If home care is already in place, the next step is a reassessment instead of a new application." },
  { id: "ongoingConditions", priority: 70, kinds: ["adult_day", "care_coordination"], reason: () => "Daytime health and coordination programs are for people with ongoing health needs." },
  { id: "repeatedHospitalUse", priority: 68, kinds: ["care_coordination"], reason: () => "Care coordination programs focus on people with frequent hospital or ER use." },
  { id: "medicare", priority: 65, kinds: ["medicare_savings"], reason: () => "Medicare Savings Programs are for people with Medicare." },
  { id: "plan", priority: 60, kinds: ["care_coordination", "home_supports", "rides", "adult_day"], reason: () => "Your plan arranges these services; knowing it lets us show its member services number.", extra: (p) => p.mediCal === "yes" && plansForCounty(p.county).length > 0 },
  { id: "financialStrain", priority: 50, kinds: ["food", "medicare_savings"], reason: () => "Cost programs are most relevant when costs are hard to afford." },
];

/** Program kinds (in the person's state, if known) that intersect the explicit needs. */
function relevantKinds(profile: Profile, catalog: Catalog): Set<Program["kind"]> {
  const needs = new Set<Need>(profile.needs);
  const st = effectiveState(profile);
  return new Set(
    catalog.programs
      .filter((p) => (stateRecord(st) ? p.state === st : true))
      .filter((p) => p.needs.some((n) => needs.has(n)))
      .map((p) => p.kind),
  );
}

/**
 * Deterministic question selection: only unknown fields that a relevant
 * program depends on, excluding fields already asked this session.
 * Sorted by priority desc, then fixed order; at most three.
 */
export function getQuestions(
  profile: Profile,
  catalog: Catalog,
  alreadyAsked: ReadonlySet<ProfileField> = new Set(),
): Question[] {
  const relevant = relevantKinds(profile, catalog);
  // No local matching outside supported states or in counties we don't cover yet.
  const outOfScope = profile.state === "other" || profile.county === "other";
  const seen = new Set<ProfileField>();
  const out: (Question & { order: number })[] = [];
  RULES.forEach((rule, order) => {
    if (seen.has(rule.id) || alreadyAsked.has(rule.id)) return;
    if (profile[rule.id] !== "unknown") return;
    const isLocation = rule.id === "state" || rule.id === "county";
    if (!isLocation) {
      if (outOfScope) return;
      if (!rule.kinds.some((k) => relevant.has(k))) return;
    }
    if (rule.extra && !rule.extra(profile)) return;
    seen.add(rule.id);
    out.push({
      id: rule.id,
      label: fieldLabel(rule.id, profile),
      choices: fieldChoices(rule.id, profile),
      priority: rule.priority,
      reason: rule.reason(profile),
      order,
    });
  });
  return out
    .sort((a, b) => b.priority - a.priority || a.order - b.order)
    .slice(0, 3)
    .map((q): Question => ({
      id: q.id,
      label: q.label,
      choices: q.choices,
      priority: q.priority,
      reason: q.reason,
    }));
}
