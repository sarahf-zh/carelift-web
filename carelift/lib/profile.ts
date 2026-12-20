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
  const removed = new Set(inputs.needEdits.removed);
  const needs = normalizeNeeds([
    ...base.needs,
    ...inputs.chips,
    ...inputs.needEdits.added,
  ]).filter((n) => !removed.has(n));
  return { ...(merged as unknown as Omit<Profile, "needs">), needs };
}

/** Toggle a need as an explicit user correction. */
export function toggleNeed(edits: NeedEdits, need: Need, on: boolean): NeedEdits {
  const added = edits.added.filter((n) => n !== need);
  const removed = edits.removed.filter((n) => n !== need);
  return on
    ? { added: [...added, need], removed }
    : { added, removed: [...removed, need] };
}
