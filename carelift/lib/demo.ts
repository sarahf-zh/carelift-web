import type { Need, Profile } from "./schema";

/** Fictional demo fixture. Always labeled "Fictional example"; never presented as live AI. */
export const DEMO_STORY =
  "My 78-year-old mother lives alone in San Jose. She has Medi-Cal and needs help bathing and cooking. I work full-time and can't afford a caregiver.";

/** Facts matching the extraction acceptance criteria; all unstated facts unknown. */
export const DEMO_PROFILE: Profile = {
  ageGroup: "65plus",
  state: "CA",
  county: "ca_santa_clara",
  living: "home",
  mediCal: "yes",
  medicare: "unknown",
  plan: "unknown",
  ongoingConditions: "unknown",
  repeatedHospitalUse: "unknown",
  currentIHSS: "unknown",
  financialStrain: "yes",
  caregiverLimited: "yes",
  needs: ["personal_care", "meal_prep"],
};

/** Daytime support is added as a user-selected chip, not an AI-inferred fact. */
export const DEMO_CHIPS: Need[] = ["daytime_support"];
