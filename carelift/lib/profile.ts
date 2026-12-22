import { stateOfCounty } from "./regions";
import {
  normalizeNeeds,
  UNKNOWN_PROFILE,
  type Need,
  type Profile,
  type ProfileField,
} from "./schema";

export type FieldValues = Partial<{ [K in ProfileField]: Profile[K] }>;

export type NeedEdits = { added: Need[]; removed: Need[] };

export type ProfileInputs = {
  aiProfile: Profile | null;
  chips: Need[];
  answers: FieldValues;
  overrides: FieldValues;
  needEdits: NeedEdits;
};

const FIELDS = Object.keys(UNKNOWN_PROFILE).filter(
  (k) => k !== "needs",
) as ProfileField[];

/**
 * Merge precedence: explicit user corrections > question answers >
 * selected chips > AI facts > unknown. Chips add needs unless later removed.
 */
export function mergeProfile(inputs: ProfileInputs): Profile {
  const base = inputs.aiProfile ?? UNKNOWN_PROFILE;
  const merged = { ...UNKNOWN_PROFILE } as Record<ProfileField, string>;
  for (const f of FIELDS) {
    merged[f] = inputs.overrides[f] ?? inputs.answers[f] ?? base[f];
  }
  reconcileStateAndCounty(merged, inputs);
  const removed = new Set(inputs.needEdits.removed);
  const needs = normalizeNeeds([
    ...base.needs,
    ...inputs.chips,
    ...inputs.needEdits.added,
  ]).filter((n) => !removed.has(n));
  return { ...(merged as unknown as Omit<Profile, "needs">), needs };
}

function sourceRank(field: ProfileField, inputs: ProfileInputs): number {
  if (inputs.overrides[field] !== undefined) return 3;
  if (inputs.answers[field] !== undefined) return 2;
  return inputs.aiProfile ? 1 : 0;
}

/**
 * Keep state and county consistent. A supported county implies its state. If the user
 * explicitly picked a different state than the county's, the county is reset to unknown
 * (unless the county was chosen at least as explicitly, in which case the county wins).
 */
function reconcileStateAndCounty(merged: Record<ProfileField, string>, inputs: ProfileInputs) {
  const countyState = stateOfCounty(merged.county);
  if (!countyState) return;
  if (merged.state === "unknown" || merged.state === countyState) {
    merged.state = countyState;
    return;
  }
  if (sourceRank("county", inputs) >= sourceRank("state", inputs)) merged.state = countyState;
  else merged.county = "unknown";
}

/**
 * Apply one user edit (question answer or Edit-details correction) and keep state/county
 * consistent: the most recent location edit wins. Picking a state clears a county from a
 * different state; picking a supported county sets its state.
 */
export function applyFieldEdit(
  answers: FieldValues,
  overrides: FieldValues,
  field: ProfileField,
  value: string,
  source: "answer" | "override",
  current: Pick<Profile, "state" | "county">,
): { answers: FieldValues; overrides: FieldValues } {
  const a: Record<string, string> = { ...answers };
  const o: Record<string, string> = { ...overrides };
  const set = (f: ProfileField, v: string) => {
    if (source === "answer") {
      a[f] = v;
      // A newer answer replaces an earlier correction of the same field.
      delete o[f];
    } else {
      o[f] = v;
    }
  };
  set(field, value);
  if (field === "state" && stateOfCounty(current.county) && stateOfCounty(current.county) !== value) {
    set("county", "unknown");
  }
  if (field === "county") {
    const st = stateOfCounty(value);
    if (st) set("state", st);
  }
  return { answers: a as FieldValues, overrides: o as FieldValues };
}

/**
 * Picking a Medicaid health plan on a plan card. Choosing a plan means the person has
 * Medicaid, so a "Not sure" Medicaid answer becomes "yes" (an explicit "no" is left alone).
 */
export function applyPlanPick(
  answers: FieldValues,
  overrides: FieldValues,
  planId: string,
  current: Profile,
): { answers: FieldValues; overrides: FieldValues } {
  let next = applyFieldEdit(answers, overrides, "plan", planId, "override", current);
  if (current.mediCal === "unknown") {
    next = applyFieldEdit(next.answers, next.overrides, "mediCal", "yes", "override", current);
  }
  return next;
}

/** Toggle a need as an explicit user correction. */
export function toggleNeed(edits: NeedEdits, need: Need, on: boolean): NeedEdits {
  const added = edits.added.filter((n) => n !== need);
  const removed = edits.removed.filter((n) => n !== need);
  return on
    ? { added: [...added, need], removed }
    : { added, removed: [...removed, need] };
}
