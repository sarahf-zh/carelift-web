import { COUNTY_DIRECTORY } from "./counties";
import { planName, plansForCounty } from "./plans";
import type { Catalog, Need, Profile, ProfileField } from "./schema";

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

/** Labels and choices for every profile field (also used by the Edit details panel). */
export const FIELD_META: Record<
  ProfileField,
  { label: string; summaryLabel: string; choices: Choice[] }
> = {
  county: {
    label: "Which California county does the person live in?",
    summaryLabel: "County",
    choices: [
      ...COUNTY_DIRECTORY.counties.map((c) => ({ value: c.id, label: c.name })),
      { value: "other", label: "Outside California" },
      { value: "unknown", label: "Not sure" },
    ],
  },
  mediCal: {
    label: "Do they currently have Medi-Cal?",
    summaryLabel: "Medi-Cal",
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
    label: "Do they already receive IHSS?",
    summaryLabel: "Already receives IHSS",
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
    label: "Which Medi-Cal plan do they have?",
    summaryLabel: "Medi-Cal plan",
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

/** Choices for a field given the current profile (plan choices depend on the county). */
export function fieldChoices(field: ProfileField, profile: Pick<Profile, "county">): Choice[] {
  if (field !== "plan") return FIELD_META[field].choices;
  return [
    ...plansForCounty(profile.county).map((e) => ({ value: e.planId, label: e.planName })),
    ...FIELD_META.plan.choices,
  ];
}

export function choiceLabel(field: ProfileField, value: string): string {
  if (field === "plan" && value !== "other" && value !== "unknown") return planName(value);
  return FIELD_META[field].choices.find((c) => c.value === value)?.label ?? value;
}

type Rule = {
  id: ProfileField;
  priority: number;
  /** Program IDs whose screening depends on this field. Empty = always relevant. */
  programs: string[];
  reason: string;
  extra?: (p: Profile) => boolean;
};

/** Fixed order = table order in the spec (used as tie-breaker). */
const RULES: Rule[] = [
  { id: "county", priority: 100, programs: [], reason: "This prototype covers California, and contacts differ by county." },
  { id: "mediCal", priority: 90, programs: ["ihss", "cbas", "ecm", "rides", "supports"], reason: "Several care programs are part of Medi-Cal." },
  { id: "living", priority: 85, programs: ["ihss", "supports"], reason: "In-home programs depend on where the person lives." },
  { id: "ageGroup", priority: 80, programs: ["ihss", "cbas", "ecm", "rides", "supports"], reason: "Some programs and local help are for older adults." },
  { id: "currentIHSS", priority: 75, programs: ["ihss"], reason: "If IHSS is already in place, the next step is a reassessment instead of a new application." },
  { id: "ongoingConditions", priority: 70, programs: ["cbas", "ecm"], reason: "Daytime health and coordination programs are for people with ongoing health needs." },
  { id: "repeatedHospitalUse", priority: 68, programs: ["ecm"], reason: "Care coordination programs focus on people with frequent hospital or ER use." },
  { id: "medicare", priority: 65, programs: ["msp"], reason: "Medicare Savings Programs are for people with Medicare." },
  { id: "plan", priority: 60, programs: ["ecm", "supports", "rides", "cbas"], reason: "Your plan arranges these services; knowing it lets us show its member services number.", extra: (p) => p.mediCal === "yes" && plansForCounty(p.county).length > 0 },
  { id: "financialStrain", priority: 50, programs: ["calfresh", "msp"], reason: "Cost programs are most relevant when costs are hard to afford." },
];

/** Programs that intersect the profile's explicit needs. */
function relevantProgramIds(profile: Profile, catalog: Catalog): Set<string> {
  const needs = new Set<Need>(profile.needs);
  return new Set(
    catalog.programs.filter((p) => p.needs.some((n) => needs.has(n))).map((p) => p.id),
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
  const relevant = relevantProgramIds(profile, catalog);
  const outOfScope = profile.county === "other";
  const seen = new Set<ProfileField>();
  const out: (Question & { order: number })[] = [];
  RULES.forEach((rule, order) => {
    if (seen.has(rule.id) || alreadyAsked.has(rule.id)) return;
    if (profile[rule.id] !== "unknown") return;
    const isCounty = rule.id === "county";
    if (!isCounty) {
      if (outOfScope) return; // no matching outside California
      if (!rule.programs.some((id) => relevant.has(id))) return;
      if (rule.extra && !rule.extra(profile)) return;
    }
    seen.add(rule.id);
    out.push({
      id: rule.id,
      label: FIELD_META[rule.id].label,
      choices: fieldChoices(rule.id, profile),
      priority: rule.priority,
      reason: rule.reason,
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
