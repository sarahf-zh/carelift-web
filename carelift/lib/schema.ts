import { z } from "zod";
import { COUNTY_IDS, STATE_IDS } from "./regions";
import { PLAN_IDS } from "./plans";

/** Shared enums (browser + server). */
export const TRI_VALUES = ["yes", "no", "unknown"] as const;
export const TriSchema = z.enum(TRI_VALUES);
export type Tri = z.infer<typeof TriSchema>;

export const NEED_VALUES = [
  "personal_care",
  "meal_prep",
  "daytime_support",
  "medical_rides",
  "food_cost",
  "care_coordination",
  "health_cost",
  "housing_or_home_support",
] as const;
export const NeedSchema = z.enum(NEED_VALUES);
export type Need = z.infer<typeof NeedSchema>;

export const AGE_VALUES = ["under50", "50to64", "65plus", "unknown"] as const;
/** A supported US state code, "other" (a state we don't cover yet) or "unknown". */
export const STATE_VALUES: [string, ...string[]] = [...STATE_IDS, "other", "unknown"];
/** A supported county id (e.g. "ca_santa_clara"), "other" (a county we don't cover) or "unknown". */
export const COUNTY_VALUES: [string, ...string[]] = [...COUNTY_IDS, "other", "unknown"];
export const LIVING_VALUES = ["home", "facility", "unknown"] as const;
/** Medi-Cal plan ids from data/plans.json, plus "other" and "unknown". */
export const PLAN_VALUES: [string, ...string[]] = [...PLAN_IDS, "other", "unknown"];

/**
 * Profile extracted by the model or built from answers. Every field is
 * required and uses an explicit "unknown" value. Strict: extra keys rejected.
 * Kept free of transforms so it converts cleanly to a JSON schema for
 * Structured Outputs; use normalizeProfile() to deduplicate needs.
 */
export const ProfileSchema = z.strictObject({
  ageGroup: z.enum(AGE_VALUES),
  state: z.enum(STATE_VALUES),
  county: z.enum(COUNTY_VALUES),
  living: z.enum(LIVING_VALUES),
  mediCal: TriSchema,
  medicare: TriSchema,
  plan: z.enum(PLAN_VALUES),
  ongoingConditions: TriSchema,
  repeatedHospitalUse: TriSchema,
  currentIHSS: TriSchema,
  financialStrain: TriSchema,
  caregiverLimited: TriSchema,
  needs: z.array(NeedSchema).max(NEED_VALUES.length),
});
export type Profile = z.infer<typeof ProfileSchema>;
export type ProfileField = Exclude<keyof Profile, "needs">;

export const UNKNOWN_PROFILE: Profile = {
  ageGroup: "unknown",
  state: "unknown",
  county: "unknown",
  living: "unknown",
  mediCal: "unknown",
  medicare: "unknown",
  plan: "unknown",
  ongoingConditions: "unknown",
  repeatedHospitalUse: "unknown",
  currentIHSS: "unknown",
  financialStrain: "unknown",
  caregiverLimited: "unknown",
  needs: [],
};

/** Deduplicate needs, keep canonical enum order, cap at enum size. */
export function normalizeNeeds(needs: readonly Need[]): Need[] {
  const set = new Set(needs);
  return NEED_VALUES.filter((n) => set.has(n));
}

export function normalizeProfile(profile: Profile): Profile {
  return { ...profile, needs: normalizeNeeds(profile.needs) };
}

/** POST /api/extract request body. */
export const STORY_MAX = 1000;
export const ExtractRequestSchema = z.strictObject({
  story: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1).max(STORY_MAX)),
  consent: z.literal(true),
});

export const ERROR_CODES = [
  "INVALID_INPUT",
  "FORBIDDEN_ORIGIN",
  "RATE_LIMITED",
  "AI_UNAVAILABLE",
  "AI_TIMEOUT",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const ExtractResponseSchema = z.strictObject({ profile: ProfileSchema });

/** Catalog record (data/programs.json). */
export const ProgramSchema = z.strictObject({
  id: z.string().regex(/^[a-z_]+$/),
  name: z.string().min(1),
  title: z.string().min(1),
  needs: z.array(NeedSchema).min(1),
  /** State the program belongs to (e.g. "CA"). */
  state: z.string().regex(/^[A-Z]{2}$/),
  /** Screening rule family shared across states. */
  kind: z.enum([
    "home_care",
    "adult_day",
    "care_coordination",
    "rides",
    "home_supports",
    "food",
    "medicare_savings",
    /** Shown only when Medicaid is a known "no": the first step to the Medicaid programs. */
    "medicaid_apply",
  ]),
  requiresMedicaid: z.boolean(),
  benefitDescription: z.string().min(1),
  actionLabel: z.string().min(1),
  actionText: z.string().min(1),
  actionUrl: z.url({ protocol: /^https$/ }),
  sourceUrl: z.url({ protocol: /^https$/ }),
  verifiedOn: z.iso.date(),
  reviewStatus: z.enum(["draft", "verified"]),
  remainingFactors: z.array(z.string().min(1)).min(1),
  phone: z.string().optional(),
  /** direct = verified application/contact path (A=1); plan = ask health plan (A=0.5). */
  pathType: z.enum(["direct", "plan_assessment"]),
});
export type Program = z.infer<typeof ProgramSchema>;

export const ReferralSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  url: z.url({ protocol: /^https$/ }),
  phone: z.string().optional(),
  /** Where the referral applies: a county id (e.g. "ca_santa_clara"), a state code (e.g. "CA") or "national". */
  scope: z.string(),
  verifiedOn: z.iso.date(),
});
export type Referral = z.infer<typeof ReferralSchema>;

export const StateResourceSchema = z.strictObject({
  id: z.string(),
  state: z.string().regex(/^[A-Z]{2}$/),
  title: z.string(),
  needs: z.array(NeedSchema),
  url: z.url({ protocol: /^https$/ }),
});
export type StateResource = z.infer<typeof StateResourceSchema>;

export const CatalogSchema = z.strictObject({
  version: z.string(),
  updatedOn: z.iso.date(),
  programs: z.array(ProgramSchema),
  referrals: z.array(ReferralSchema),
  stateResources: z.array(StateResourceSchema),
});
export type Catalog = z.infer<typeof CatalogSchema>;

/** Human-readable labels (fixed strings, never model output). */
export const NEED_LABELS: Record<Need, string> = {
  personal_care: "help with personal care like bathing",
  meal_prep: "help with meals or groceries",
  daytime_support: "daytime care or supervision",
  medical_rides: "rides to medical appointments",
  food_cost: "help with food costs",
  care_coordination: "help coordinating care",
  health_cost: "help with health care costs",
  housing_or_home_support: "home or housing support",
};

/** Short labels used for chips and the review panel. */
export const NEED_SHORT_LABELS: Record<Need, string> = {
  personal_care: "Personal care",
  meal_prep: "Meals & groceries",
  daytime_support: "Daytime care",
  medical_rides: "Medical rides",
  food_cost: "Food costs",
  care_coordination: "Care coordination",
  health_cost: "Health costs",
  housing_or_home_support: "Home / housing support",
};

/** Optional concern chips on screen 1 (they set needs, never eligibility). */
export const CONCERN_CHIPS: { need: Need; label: string }[] = [
  { need: "personal_care", label: "Help at home" },
  { need: "daytime_support", label: "Daytime care" },
  { need: "medical_rides", label: "Medical rides" },
  { need: "food_cost", label: "Food costs" },
  { need: "care_coordination", label: "Care coordination" },
  { need: "health_cost", label: "Health costs" },
];
