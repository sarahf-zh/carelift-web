import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { CONTACTS, contactFor } from "@/lib/contacts";
import { COUNTY_IDS as CA_COUNTY_IDS } from "@/lib/regions";
import { buildPlan, homeCareAction, match } from "@/lib/match";
import { UNKNOWN_PROFILE, type Profile } from "@/lib/schema";

const at = (county: string, o: Partial<Profile> = {}): Profile =>
  ({ ...UNKNOWN_PROFILE, county, ...o }) as Profile;

describe("county contacts data", () => {
  it("has an Area Agency on Aging line for all 58 counties", () => {
    for (const id of CA_COUNTY_IDS) expect(contactFor(id, "aaa"), id).toBeDefined();
  });

  it("has a social services line for every county the state lists one for", () => {
    const missing = CA_COUNTY_IDS.filter((id) => !contactFor(id, "social_services"));
    // Known gaps: no official number listed (Contra Costa) or county sites block automated access (NY).
    expect(missing.sort()).toEqual(["ca_contra_costa", "ny_broome", "ny_orange", "ny_rockland", "ny_suffolk", "ny_ulster"]);
  });

  it("every contact has an official https source and a date", () => {
    for (const c of CONTACTS) {
      expect(c.sourceUrl).toMatch(/^https:\/\//);
      expect(c.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("contacts in the plan", () => {
  const care = { needs: ["personal_care" as const], mediCal: "yes" as const, living: "home" as const, ageGroup: "65plus" as const };

  it("IHSS uses the county's IHSS line when verified", () => {
    expect(homeCareAction(at("ca_san_diego"))).toMatchObject({ phone: "800-339-4661", phoneLabel: "Call San Diego County IHSS" });
    expect(homeCareAction(at("ca_santa_clara")).phone).toBe("408-792-1600");
  });

  it("IHSS falls back to county social services, labeled to ask about IHSS", () => {
    expect(homeCareAction(at("ca_alameda"))).toMatchObject({
      phone: "888-999-4772",
      phoneLabel: "Call Alameda County social services (ask about IHSS)",
    });
  });

  it("CalFresh and Medicare Savings Programs get the county social services line", () => {
    const m = match(at("ca_fresno", { needs: ["food_cost", "health_cost"], medicare: "yes" }), CATALOG);
    for (const x of m) expect(x.action).toMatchObject({ phone: "855-832-8082", phoneLabel: "Call Fresno County social services" });
  });

  it("human help uses the county's own Area Agency on Aging number", () => {
    const plan = buildPlan(at("ca_alameda", care), CATALOG);
    const aaa = plan.kind === "results" ? plan.humanHelp?.referrals.find((r) => r.id === "ca_aaa") : undefined;
    expect(aaa?.phone).toBe("510-577-1900");
    expect(aaa?.description).toContain("Local line for Alameda County: 510-577-1900. Statewide: 800-510-2020.");
  });
});

describe("statewide assessor programs (New York)", () => {
  it("the Call button matches the next step (statewide assessor), local office as a note", () => {
    const m = match(at("ny_kings", { state: "NY", needs: ["personal_care"], mediCal: "yes" }), CATALOG)[0];
    expect(m.programId).toBe("ny_home_care");
    expect(m.nextAction).toMatch(/Independent Assessor/);
    expect(m.action.phone).toBe("1-855-222-8350");
    expect(m.notes.map((n) => n.text).join(" ")).toContain("718-557-1399");
  });
});

describe("five-state coverage", () => {
  it("covers the 20 most populous counties per state (all 17 in Nevada)", async () => {
    const { STATES } = await import("@/lib/regions");
    expect(Object.fromEntries(STATES.map((s) => [s.id, s.counties.length]))).toEqual({ CA: 20, NV: 17, IA: 20, NY: 20, PA: 20 });
  });

  it("every covered county has an aging-office line", async () => {
    const { COUNTY_IDS } = await import("@/lib/regions");
    for (const id of COUNTY_IDS) expect(contactFor(id, "aaa"), id).toBeDefined();
  });

  it("state picker offers the 5 states and 'Another state', with no 'Not sure'", async () => {
    const { FIELD_META } = await import("@/lib/questions");
    expect(FIELD_META.state.choices.map((c) => c.value)).toEqual(["CA", "NV", "IA", "NY", "PA", "other"]);
  });

  it("Pennsylvania matches its own programs", () => {
    const m = match(at("pa_philadelphia", { state: "PA", needs: ["personal_care", "food_cost"], mediCal: "yes", living: "home" }), CATALOG);
    expect(m.map((x) => x.programId).sort()).toEqual(["pa_food", "pa_home_care"]);
  });
});

describe("home-care Call button always matches the next step", () => {
  it.each([
    ["nv_clark", "NV", "800-525-2395"],
    ["pa_allegheny", "PA", "1-866-550-4355"],
    ["ny_kings", "NY", "1-855-222-8350"],
  ])("%s uses the statewide line named in the next step", (county, state, phone) => {
    const m = match(at(county, { state, needs: ["personal_care"], mediCal: "yes", living: "home" }), CATALOG)[0];
    expect(m.action.phone).toBe(phone);
    expect(m.notes.some((n) => n.text.startsWith("Local office:"))).toBe(true);
  });

  it("California and Iowa (no statewide line) keep the county office on the button", () => {
    expect(match(at("ca_alameda", { state: "CA", needs: ["personal_care"], mediCal: "yes", living: "home" }), CATALOG)[0].action.phone).toBe("888-999-4772");
    expect(match(at("ia_polk", { state: "IA", needs: ["personal_care"], mediCal: "yes", living: "home" }), CATALOG)[0].action.phoneLabel).toMatch(/Polk/);
  });
});

describe("Medicaid 'No': apply for Medicaid as the first step", () => {
  it.each([
    ["ca_alameda", "CA", "ca_medicaid_apply", "888-999-4772"],
    ["nv_clark", "NV", "nv_medicaid_apply", undefined],
    ["ia_polk", "IA", "ia_medicaid_apply", undefined],
    ["ny_kings", "NY", "ny_medicaid_apply", "1-888-692-6116"],
    ["pa_allegheny", "PA", "pa_medicaid_apply", "412-565-2146"],
  ])("%s: Start here = apply, with the county social services line", (county, state, id, phone) => {
    const plan = buildPlan(at(county, { state, needs: ["personal_care", "medical_rides"], mediCal: "no", living: "home" }), CATALOG);
    if (plan.kind !== "results") throw new Error("expected results");
    expect(plan.matches[0].programId).toBe(id);
    expect(plan.matches.every((m) => !CATALOG.programs.find((p) => p.id === m.programId)!.requiresMedicaid)).toBe(true);
    if (phone) expect(plan.matches[0].action.phone).toBe(phone);
    else expect(plan.matches[0].action.phoneLabel).toMatch(/Call /);
    expect(plan.conditional.length).toBeGreaterThan(0);
  });

  it("is never shown when Medicaid is yes or not sure", () => {
    for (const mediCal of ["yes", "unknown"] as const) {
      const ids = match(at("ca_alameda", { state: "CA", needs: ["personal_care"], mediCal, living: "home" }), CATALOG).map((m) => m.programId);
      expect(ids).not.toContain("ca_medicaid_apply");
    }
  });

  it("food-only needs don't trigger it", () => {
    const ids = match(at("ca_alameda", { state: "CA", needs: ["food_cost"], mediCal: "no" }), CATALOG).map((m) => m.programId);
    expect(ids).toEqual(["calfresh"]);
  });
});
