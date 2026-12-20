import { describe, expect, it } from "vitest";
import { CATALOG, staleRecords } from "@/lib/catalog";
import { DEMO_CHIPS, DEMO_PROFILE } from "@/lib/demo";
import { mergeProfile, toggleNeed } from "@/lib/profile";
import { getQuestions } from "@/lib/questions";
import { NEED_VALUES, normalizeProfile, ProfileSchema, UNKNOWN_PROFILE, type Profile } from "@/lib/schema";

const NO_EDITS = { added: [], removed: [] };

describe("ProfileSchema", () => {
  it("rejects extra keys and invalid enums", () => {
    expect(ProfileSchema.safeParse({ ...UNKNOWN_PROFILE, extra: 1 }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...UNKNOWN_PROFILE, mediCal: "maybe" }).success).toBe(false);
    const missing: Partial<Profile> = { ...UNKNOWN_PROFILE };
    delete missing.needs;
    expect(ProfileSchema.safeParse(missing).success).toBe(false);
  });

  it("caps needs at enum size and dedupes via normalizeProfile", () => {
    const tooMany = [...NEED_VALUES, "meal_prep"];
    expect(ProfileSchema.safeParse({ ...UNKNOWN_PROFILE, needs: tooMany }).success).toBe(false);
    const p = normalizeProfile({ ...UNKNOWN_PROFILE, needs: ["meal_prep", "personal_care", "meal_prep"] });
    expect(p.needs).toEqual(["personal_care", "meal_prep"]);
  });
});

describe("catalog", () => {
  it("has exactly seven validated programs with official https URLs", () => {
    expect(CATALOG.programs.map((p) => p.id).sort()).toEqual(
      ["calfresh", "cbas", "ecm", "ihss", "msp", "rides", "supports"],
    );
    for (const p of CATALOG.programs) {
      expect(p.actionUrl).toMatch(/^https:\/\//);
      expect(p.sourceUrl).toMatch(/^https:\/\//);
    }
  });

  it("flags records older than 30 days for review", () => {
    expect(staleRecords(CATALOG, new Date("2026-12-20"))).toHaveLength(0);
    expect(staleRecords(CATALOG, new Date("2027-02-01"))).toHaveLength(7);
  });
});

describe("mergeProfile precedence", () => {
  it("corrections > answers > chips > AI > unknown", () => {
    const ai: Profile = { ...UNKNOWN_PROFILE, mediCal: "yes", needs: ["personal_care"] };
    const merged = mergeProfile({
      aiProfile: ai,
      chips: ["food_cost"],
      answers: { mediCal: "no", ageGroup: "65plus" },
      overrides: { mediCal: "unknown" },
      needEdits: { added: ["medical_rides"], removed: ["personal_care"] },
    });
    expect(merged.mediCal).toBe("unknown");
    expect(merged.ageGroup).toBe("65plus");
    expect(merged.needs).toEqual(["medical_rides", "food_cost"]);
  });

  it("toggleNeed records explicit corrections", () => {
    let e = toggleNeed(NO_EDITS, "meal_prep", false);
    expect(e).toEqual({ added: [], removed: ["meal_prep"] });
    e = toggleNeed(e, "meal_prep", true);
    expect(e).toEqual({ added: ["meal_prep"], removed: [] });
  });
});

describe("getQuestions", () => {
  it("demo: asks only unknown relevant fields, never known ones, max 3", () => {
    const p = mergeProfile({ aiProfile: DEMO_PROFILE, chips: DEMO_CHIPS, answers: {}, overrides: {}, needEdits: NO_EDITS });
    const qs = getQuestions(p, CATALOG);
    expect(qs.map((q) => q.id)).toEqual(["currentIHSS", "ongoingConditions", "plan"]);
    for (const q of qs) expect(p[q.id]).toBe("unknown");
    expect(qs.every((q) => q.choices.some((c) => c.label === "Not sure"))).toBe(true);
  });

  it("asks county first when unknown, then by priority, capped at three", () => {
    const qs = getQuestions({ ...UNKNOWN_PROFILE, needs: ["personal_care", "care_coordination"] }, CATALOG);
    expect(qs.map((q) => q.id)).toEqual(["county", "mediCal", "living"]);
    expect(qs.map((q) => q.priority)).toEqual([100, 90, 85]);
  });

  it("skips fields already asked this session", () => {
    const qs = getQuestions(
      { ...UNKNOWN_PROFILE, needs: ["personal_care"] },
      CATALOG,
      new Set(["county", "mediCal"] as const),
    );
    expect(qs.map((q) => q.id)).toEqual(["living", "ageGroup", "currentIHSS"]);
  });

  it("asks plan only when Medi-Cal is yes and coordination/home support is needed", () => {
    const base = { ...UNKNOWN_PROFILE, county: "santa_clara" as const, living: "home" as const, ageGroup: "65plus" as const, ongoingConditions: "yes" as const, repeatedHospitalUse: "yes" as const };
    expect(getQuestions({ ...base, needs: ["care_coordination"], mediCal: "yes" }, CATALOG).map((q) => q.id)).toEqual(["plan"]);
    expect(getQuestions({ ...base, needs: ["care_coordination"], mediCal: "no" }, CATALOG).map((q) => q.id)).toEqual([]);
  });

  it("asks nothing beyond county for out-of-scope county", () => {
    expect(getQuestions({ ...UNKNOWN_PROFILE, county: "other", needs: ["personal_care"] }, CATALOG)).toEqual([]);
  });

  it("asks financial strain and medicare for health costs", () => {
    const qs = getQuestions({ ...UNKNOWN_PROFILE, county: "santa_clara", needs: ["health_cost"] }, CATALOG);
    expect(qs.map((q) => q.id)).toEqual(["medicare", "financialStrain"]);
  });
});
