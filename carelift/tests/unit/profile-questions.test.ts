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
  it("keeps California's seven programs and gives every program official https URLs", () => {
    expect(CATALOG.programs.filter((p) => p.state === "CA").map((p) => p.id).sort()).toEqual(
      ["ca_medicaid_apply", "calfresh", "cbas", "ecm", "ihss", "msp", "rides", "supports"],
    );
    for (const p of CATALOG.programs) {
      expect(p.actionUrl).toMatch(/^https:\/\//);
      expect(p.sourceUrl).toMatch(/^https:\/\//);
    }
  });

  it("flags records older than 30 days for review", () => {
    expect(staleRecords(CATALOG, new Date("2026-12-22"))).toHaveLength(0);
    expect(staleRecords(CATALOG, new Date("2027-03-01"))).toHaveLength(CATALOG.programs.length);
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

  it("asks state, then county, when the location is unknown (capped at three)", () => {
    const qs = getQuestions({ ...UNKNOWN_PROFILE, needs: ["personal_care", "care_coordination"] }, CATALOG);
    expect(qs.map((q) => q.id)).toEqual(["state", "county", "mediCal"]);
    expect(qs.map((q) => q.priority)).toEqual([101, 100, 90]);
  });

  it("skips the state question when the county is known", () => {
    const qs = getQuestions({ ...UNKNOWN_PROFILE, state: "CA", county: "ca_fresno", needs: ["personal_care"] }, CATALOG);
    expect(qs.map((q) => q.id)).toEqual(["mediCal", "living", "ageGroup"]);
  });

  it("skips fields already asked this session", () => {
    const qs = getQuestions(
      { ...UNKNOWN_PROFILE, needs: ["personal_care"] },
      CATALOG,
      new Set(["state", "county", "mediCal"] as const),
    );
    expect(qs.map((q) => q.id)).toEqual(["living", "ageGroup", "currentIHSS"]);
  });

  it("asks plan only when Medi-Cal is yes and coordination/home support is needed", () => {
    const base = { ...UNKNOWN_PROFILE, county: "ca_santa_clara" as const, living: "home" as const, ageGroup: "65plus" as const, ongoingConditions: "yes" as const, repeatedHospitalUse: "yes" as const };
    expect(getQuestions({ ...base, needs: ["care_coordination"], mediCal: "yes" }, CATALOG).map((q) => q.id)).toEqual(["plan"]);
    expect(getQuestions({ ...base, needs: ["care_coordination"], mediCal: "no" }, CATALOG).map((q) => q.id)).toEqual([]);
  });

  it("asks nothing more for another state or a county we don't cover", () => {
    expect(getQuestions({ ...UNKNOWN_PROFILE, state: "other", needs: ["personal_care"] }, CATALOG)).toEqual([]);
    expect(getQuestions({ ...UNKNOWN_PROFILE, state: "CA", county: "other", needs: ["personal_care"] }, CATALOG)).toEqual([]);
  });

  it("asks financial strain and medicare for health costs", () => {
    const qs = getQuestions({ ...UNKNOWN_PROFILE, county: "ca_santa_clara", needs: ["health_cost"] }, CATALOG);
    expect(qs.map((q) => q.id)).toEqual(["medicare", "financialStrain"]);
  });
});

describe("picking a Medicaid plan on a card", async () => {
  const { applyPlanPick } = await import("@/lib/profile");
  const base = (mediCal: "yes" | "no" | "unknown"): Profile => ({ ...UNKNOWN_PROFILE, state: "CA", county: "ca_orange", mediCal, needs: ["care_coordination"] });
  const merge = (ai: Profile, e: { answers: Record<string, string>; overrides: Record<string, string> }) =>
    mergeProfile({ aiProfile: ai, chips: [], answers: e.answers, overrides: e.overrides, needEdits: NO_EDITS });

  it("'Not sure' Medicaid becomes yes and the plan is set", () => {
    const ai = base("unknown");
    expect(merge(ai, applyPlanPick({ mediCal: "unknown" }, {}, "kaiser_permanente", ai))).toMatchObject({ mediCal: "yes", plan: "kaiser_permanente" });
  });

  it("an explicit 'no' is never changed", () => {
    const ai = base("no");
    expect(merge(ai, applyPlanPick({}, {}, "kaiser_permanente", ai)).mediCal).toBe("no");
  });

  it("'yes' stays yes", () => {
    const ai = base("yes");
    expect(merge(ai, applyPlanPick({}, {}, "caloptima", ai))).toMatchObject({ mediCal: "yes", plan: "caloptima" });
  });
});

describe("state/county edits (most recent wins)", async () => {
  const { applyFieldEdit } = await import("@/lib/profile");
  const ai: Profile = { ...UNKNOWN_PROFILE, state: "CA", county: "ca_santa_clara", needs: ["personal_care"] };
  const merge = (answers: Record<string, string>, overrides: Record<string, string>) =>
    mergeProfile({ aiProfile: ai, chips: [], answers, overrides, needEdits: NO_EDITS });

  it("changing the state in Edit details after a county was chosen sticks and clears the county", () => {
    // County chosen explicitly first (Edit details), then the state is changed.
    let e = applyFieldEdit({}, {}, "county", "ca_alameda", "override", merge({}, {}));
    e = applyFieldEdit(e.answers, e.overrides, "state", "NY", "override", merge(e.answers, e.overrides));
    const p = merge(e.answers, e.overrides);
    expect(p.state).toBe("NY");
    expect(p.county).toBe("unknown");
  });

  it("changing the state answer after answering a county also sticks", () => {
    let e = applyFieldEdit({}, {}, "county", "ca_fresno", "answer", merge({}, {}));
    e = applyFieldEdit(e.answers, e.overrides, "state", "PA", "answer", merge(e.answers, e.overrides));
    expect(merge(e.answers, e.overrides)).toMatchObject({ state: "PA", county: "unknown" });
  });

  it("picking a county sets its state", () => {
    const e = applyFieldEdit({}, { state: "NY" }, "county", "pa_allegheny", "override", merge({}, { state: "NY" }));
    expect(merge(e.answers, e.overrides)).toMatchObject({ state: "PA", county: "pa_allegheny" });
  });

  it("re-picking the same state keeps the county", () => {
    const e = applyFieldEdit({}, {}, "state", "CA", "override", merge({}, {}));
    expect(merge(e.answers, e.overrides)).toMatchObject({ state: "CA", county: "ca_santa_clara" });
  });
});
