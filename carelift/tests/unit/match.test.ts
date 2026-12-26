import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { DEMO_CHIPS, DEMO_PROFILE } from "@/lib/demo";
import { buildPlan, evaluate, match } from "@/lib/match";
import { mergeProfile } from "@/lib/profile";
import { UNKNOWN_PROFILE, type Profile } from "@/lib/schema";

const sc = (o: Partial<Profile>): Profile => ({ ...UNKNOWN_PROFILE, county: "ca_santa_clara", ...o });
const demo = () =>
  mergeProfile({
    aiProfile: DEMO_PROFILE,
    chips: DEMO_CHIPS,
    answers: {},
    overrides: {},
    needEdits: { added: [], removed: [] },
  });

describe("spec section 12 scenarios", () => {
  it("demo mother: IHSS first (assessment required), CBAS second, no unsupported ECM", () => {
    const m = match(demo(), CATALOG);
    expect(m.map((x) => x.programId)).toEqual(["ihss", "cbas"]);
    expect(m[0].status).toBe("assessment_required");
    expect(m[1].status).toBe("more_info_needed");
    expect(m.some((x) => x.programId === "ecm")).toBe(false);
    expect(m[0].unknownFactors.join(" ")).toMatch(/county IHSS assessment/i);
    expect(m[0].why).toMatch(/^You mentioned help with personal care like bathing and help with meals or groceries\./);
    expect(m[0].why).toMatch(/has Medi-Cal/);
  });

  it("daytime care + ongoing condition + Medi-Cal: CBAS assessment, no promise", () => {
    const m = match(sc({ needs: ["daytime_support"], mediCal: "yes", ongoingConditions: "yes" }), CATALOG);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ programId: "cbas", status: "assessment_required" });
    expect(m[0].why + m[0].nextAction).not.toMatch(/eligible|qualif|guarantee/i);
  });

  it("CBAS is not recommended when ongoing conditions are known to be absent", () => {
    const e = evaluate(sc({ needs: ["daytime_support"], mediCal: "yes", ongoingConditions: "no" }), CATALOG);
    expect(e.matches).toHaveLength(0);
    expect(e.conditional.map((c) => c.programId)).toEqual(["cbas"]);
  });

  it("repeated hospital use + coordination + Medi-Cal: ECM assessment, referral not guaranteed", () => {
    const m = match(
      sc({ needs: ["care_coordination"], mediCal: "yes", repeatedHospitalUse: "yes" }),
      CATALOG,
    );
    expect(m[0]).toMatchObject({ programId: "ecm", status: "assessment_required" });
    expect(m[0].unknownFactors.join(" ")).toMatch(/population-of-focus/);
  });

  it("ECM Avenidas option appears only when plan fit is known", () => {
    const base = { needs: ["care_coordination" as const], mediCal: "yes" as const, ongoingConditions: "yes" as const };
    const avenidas = (p: Profile) => match(p, CATALOG)[0].notes.filter((n) => /Avenidas/.test(n.text));
    expect(avenidas(sc(base))).toHaveLength(0);
    expect(avenidas(sc({ ...base, plan: "scfhp" }))).toHaveLength(1);
  });

  it("medical rides, no Medi-Cal: no ride match; apply for Medi-Cal first; conditional guidance", () => {
    const e = evaluate(sc({ needs: ["medical_rides"], mediCal: "no" }), CATALOG);
    expect(e.matches.map((m) => m.programId)).toEqual(["ca_medicaid_apply"]);
    expect(e.matches[0].status).toBe("more_info_needed");
    expect(e.conditional).toHaveLength(1);
    expect(e.conditional[0].text).toMatch(/If they enroll in Medi-Cal later/);
  });

  it("medical rides, Medi-Cal unknown: conditional status", () => {
    const m = match(sc({ needs: ["medical_rides"] }), CATALOG);
    expect(m[0]).toMatchObject({ programId: "rides", status: "more_info_needed" });
  });

  it("food costs, insurance unknown: CalFresh candidate with income unknown", () => {
    const m = match(sc({ needs: ["food_cost"] }), CATALOG);
    expect(m[0].programId).toBe("calfresh");
    expect(m[0].unknownFactors.join(" ")).toMatch(/income/i);
  });

  it("health costs, Medicare no: no MSP match", () => {
    const e = evaluate(sc({ needs: ["health_cost"], medicare: "no" }), CATALOG);
    expect(e.matches).toHaveLength(0);
  });

  it("health costs, Medicare unknown: more info; yes: assessment", () => {
    expect(match(sc({ needs: ["health_cost"] }), CATALOG)[0].status).toBe("more_info_needed");
    expect(match(sc({ needs: ["health_cost"], medicare: "yes" }), CATALOG)[0].status).toBe(
      "assessment_required",
    );
  });

  it("already receives IHSS: existing-service reassessment branch", () => {
    const m = match(sc({ needs: ["personal_care"], currentIHSS: "yes", mediCal: "yes" }), CATALOG);
    expect(m[0].status).toBe("existing_service");
    expect(m[0].nextAction).toMatch(/reassessment/);
  });

  it("existing service ranks after newly identified options", () => {
    const m = match(
      sc({ needs: ["personal_care", "food_cost"], currentIHSS: "yes", mediCal: "yes" }),
      CATALOG,
    );
    expect(m.map((x) => x.programId)).toEqual(["calfresh", "ihss"]);
  });

  it("another state: scope notice, no local claims", () => {
    const plan = buildPlan({ ...UNKNOWN_PROFILE, state: "other", needs: ["personal_care"] }, CATALOG);
    expect(plan.kind).toBe("out_of_scope");
    expect(match({ ...UNKNOWN_PROFILE, state: "other", needs: ["personal_care"] }, CATALOG)).toEqual([]);
  });

  it("a county we don't cover: statewide guidance only", () => {
    const plan = buildPlan({ ...UNKNOWN_PROFILE, state: "CA", county: "other", needs: ["personal_care"] }, CATALOG);
    expect(plan).toMatchObject({ kind: "county_unknown", reason: "not_covered", state: "CA" });
    expect(match({ ...UNKNOWN_PROFILE, state: "CA", county: "other", needs: ["personal_care"] }, CATALOG)).toEqual([]);
  });

  it("unknown county in a known state: state-only guidance, no local matches", () => {
    const plan = buildPlan({ ...UNKNOWN_PROFILE, state: "CA", needs: ["personal_care"] }, CATALOG);
    expect(plan.kind).toBe("county_unknown");
    if (plan.kind === "county_unknown") {
      expect(plan.reason).toBe("unknown");
      expect(plan.stateResources.map((r) => r.id)).toContain("state_ihss");
    }
  });

  it("unknown state and county: national help, no state claims", () => {
    const plan = buildPlan({ ...UNKNOWN_PROFILE, needs: ["personal_care"] }, CATALOG);
    expect(plan).toMatchObject({ kind: "county_unknown", reason: "unknown", stateResources: [] });
    if (plan.kind === "county_unknown") expect(plan.national.map((r) => r.id)).toEqual(["eldercare_locator"]);
  });

  it("edit coverage after plan recomputes rankings", () => {
    const p = demo();
    expect(match(p, CATALOG)[0].programId).toBe("ihss");
    const edited = { ...p, mediCal: "no" as const };
    const e = evaluate(edited, CATALOG);
    expect(e.matches.map((m) => m.programId)).toEqual(["ca_medicaid_apply"]);
    expect(e.conditional.map((c) => c.programId).sort()).toEqual(["cbas", "ihss"]);
  });
});

describe("IHSS gates", () => {
  it("never excludes younger adults by age alone", () => {
    const m = match(sc({ needs: ["personal_care"], mediCal: "yes", living: "home", ageGroup: "under50" }), CATALOG);
    expect(m[0]).toMatchObject({ programId: "ihss", status: "assessment_required" });
    expect(m[0].unknownFactors.join(" ")).toMatch(/disability/);
  });

  it("facility gives conditional transition advice only", () => {
    const e = evaluate(sc({ needs: ["personal_care"], mediCal: "yes", living: "facility" }), CATALOG);
    expect(e.matches).toHaveLength(0);
    expect(e.conditional[0].text).toMatch(/move home/);
  });
});

describe("ranking and limits", () => {
  it("never returns more than three and never manufactures results", () => {
    const all = sc({
      needs: ["personal_care", "daytime_support", "medical_rides", "food_cost", "care_coordination", "health_cost", "housing_or_home_support"],
      mediCal: "yes",
      medicare: "yes",
      living: "home",
      ageGroup: "65plus",
      ongoingConditions: "yes",
    });
    expect(match(all, CATALOG)).toHaveLength(3);
    expect(match(sc({ needs: [] }), CATALOG)).toHaveLength(0);
  });

  it("uses deterministic scores and tie-breaks by id", () => {
    const m = match(sc({ needs: ["food_cost", "health_cost"], medicare: "yes", financialStrain: "yes" }), CATALOG);
    // both: N=0.5, S=1, A=1 -> 0.75; tie -> id ascending
    expect(m.map((x) => [x.programId, x.score])).toEqual([
      ["calfresh", 0.75],
      ["msp", 0.75],
    ]);
  });

  it("only uses catalog URLs (no URLs in generated text)", () => {
    for (const m of match(demo(), CATALOG)) {
      expect(m.why + m.nextAction).not.toMatch(/https?:\/\//);
    }
  });

  it("matches seven records in well under 100 ms", () => {
    const start = performance.now();
    for (let i = 0; i < 100; i++) match(demo(), CATALOG);
    expect((performance.now() - start) / 100).toBeLessThan(100);
  });

  it("draft records are hidden in live mode but allowed in demo mode", () => {
    const draft = {
      ...CATALOG,
      programs: CATALOG.programs.map((p) => (p.id === "ihss" ? { ...p, reviewStatus: "draft" as const } : p)),
    };
    expect(match(demo(), draft, "live").map((m) => m.programId)).not.toContain("ihss");
    expect(match(demo(), draft, "demo").map((m) => m.programId)).toContain("ihss");
  });
});

describe("human help", () => {
  it("shows Avenidas for in-scope 50+ or unknown age (with confirm age)", () => {
    const plan = buildPlan(sc({ needs: ["food_cost"] }), CATALOG);
    expect(plan.kind === "results" && plan.humanHelp?.confirmAge).toBe(true);
    const older = buildPlan(sc({ needs: ["food_cost"], ageGroup: "65plus" }), CATALOG);
    expect(older.kind === "results" && older.humanHelp?.confirmAge).toBe(false);
    const young = buildPlan(sc({ needs: ["food_cost"], ageGroup: "under50" }), CATALOG);
    expect(young.kind === "results" && young.humanHelp).toBeNull();
  });
});
