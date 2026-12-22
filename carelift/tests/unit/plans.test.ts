import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { match, planCardHint } from "@/lib/match";
import { PLAN_DIRECTORY, plansForCounty, telHref } from "@/lib/plans";
import { fieldChoices, getQuestions } from "@/lib/questions";
import { buildPlanText } from "@/lib/report";
import { buildPlan } from "@/lib/match";
import { ProfileSchema, UNKNOWN_PROFILE, type Profile } from "@/lib/schema";

const at = (county: string, o: Partial<Profile> = {}): Profile =>
  ({ ...UNKNOWN_PROFILE, county, ...o }) as Profile;
const rides = { needs: ["medical_rides" as const], mediCal: "yes" as const };

describe("plan directory", () => {
  it("every verified entry has an official https source, phone and date", () => {
    for (const e of PLAN_DIRECTORY.entries.filter((x) => x.status === "verified")) {
      expect(e.sourceUrl).toMatch(/^https:\/\//);
      expect(e.phone).toMatch(/^(1-)?\d{3}-\d{3}-\d{4}( ext\. \d+)?$/);
      expect(e.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("profile accepts directory plan ids, other and unknown only", () => {
    expect(ProfileSchema.safeParse(at("ca_santa_clara", { plan: "scfhp" })).success).toBe(true);
    expect(ProfileSchema.safeParse(at("ca_santa_clara", { plan: "made_up_plan" })).success).toBe(false);
  });

  it("plan choices are filtered by county", () => {
    expect(fieldChoices("plan", { state: "CA", county: "ca_santa_clara" }).map((c) => c.value)).toEqual([
      "anthem_blue_cross", "kaiser_permanente", "scfhp", "other", "unknown",
    ]);
    expect(fieldChoices("plan", { state: "CA", county: "ca_fresno" }).map((c) => c.value)).toEqual([
      "anthem_blue_cross", "calviva_health", "kaiser_permanente", "other", "unknown",
    ]);
  });
});

describe("plan member services on cards", () => {
  it("shows a Call button for a verified plan in that county", () => {
    const m = match(at("ca_santa_clara", { ...rides, plan: "scfhp" }), CATALOG)[0];
    expect(m.action).toMatchObject({ phone: "1-800-260-2055", phoneLabel: "Call Santa Clara Family Health Plan member services" });
    expect(m.notes.map((n) => n.text)).not.toContain(planCardHint("CA"));
  });

  it("never uses a plan number from another county", () => {
    const m = match(at("ca_alameda", { ...rides, plan: "scfhp" }), CATALOG)[0];
    expect(m.action.phone).toBeUndefined();
    expect(m.notes.map((n) => n.text)).toContain(planCardHint("CA"));
  });

  it("falls back to the ID-card hint when the plan is unknown", () => {
    const m = match(at("ca_santa_clara", rides), CATALOG)[0];
    expect(m.action.phone).toBeUndefined();
    expect(m.notes.map((n) => n.text)).toContain(planCardHint("CA"));
  });

  it("asks the plan question for rides when the county has verified plans", () => {
    expect(getQuestions(at("ca_santa_clara", rides), CATALOG).map((q) => q.id)).toContain("plan");
    expect(getQuestions(at("ca_santa_clara", { needs: ["food_cost"] }), CATALOG).map((q) => q.id)).not.toContain("plan");
  });

  it("includes the plan phone in the copied plan", () => {
    const p = at("ca_santa_clara", { ...rides, plan: "scfhp" });
    const text = buildPlanText(p, buildPlan(p, CATALOG), CATALOG, { date: new Date(), fictional: false, basis: "manual" });
    expect(text).toContain("Phone: 1-800-260-2055 (Call Santa Clara Family Health Plan member services)");
  });
});

describe("statewide plan coverage", () => {
  it("every California county has at least one verified Medi-Cal plan", async () => {
    const { CA_COUNTY_IDS } = await import("@/lib/regions").then((m) => ({ CA_COUNTY_IDS: m.COUNTY_IDS }));
    for (const id of CA_COUNTY_IDS) expect(plansForCounty(id).length, id).toBeGreaterThan(0);
  });

  it("dental plans are excluded", () => {
    expect(PLAN_DIRECTORY.entries.some((e) => /dental/i.test(e.planName))).toBe(false);
  });

  it("builds tel links with extensions", () => {
    expect(telHref("1-800-700-3874 ext. 5505")).toBe("tel:18007003874,5505");
    expect(telHref("1-510-747-4500")).toBe("tel:15107474500");
  });

  it("uses the county's own plan number (Alameda Alliance)", () => {
    const m = match(at("ca_alameda", { ...rides, plan: "alameda_alliance_for_health" }), CATALOG)[0];
    expect(m.action.phone).toBe("1-510-747-4500");
  });
});
