import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { DEMO_CHIPS, DEMO_PROFILE, DEMO_STORY } from "@/lib/demo";
import { buildPlan } from "@/lib/match";
import { mergeProfile } from "@/lib/profile";
import { buildPlanText } from "@/lib/report";
import { UNKNOWN_PROFILE } from "@/lib/schema";

const profile = mergeProfile({
  aiProfile: DEMO_PROFILE,
  chips: DEMO_CHIPS,
  answers: {},
  overrides: {},
  needEdits: { added: [], removed: [] },
});

describe("buildPlanText", () => {
  const plan = buildPlan(profile, CATALOG, "demo");
  const text = buildPlanText(profile, plan, CATALOG, { date: new Date("2026-12-20T12:00:00Z"), fictional: true, basis: "demo" });

  it("includes title, date, fictional label, needs, statuses, sources and disclaimer", () => {
    expect(text).toMatch(/^CareLift AI - Care plan/);
    expect(text).toContain("December 20, 2026");
    expect(text).toContain("FICTIONAL EXAMPLE");
    expect(text).toContain("Selected needs: Personal care, Meal preparation, Daytime care");
    expect(text).toContain("[Start here] In-home caregiving");
    expect(text).toContain("Status: Assessment required");
    expect(text).toContain("https://www.cdss.ca.gov/in-home-supportive-services");
    expect(text).toContain("not an eligibility decision");
    expect(text).toContain("Need a person to help?");
  });

  it("never includes the raw story or internal score", () => {
    expect(text).not.toContain(DEMO_STORY);
    expect(text).not.toContain("San Jose");
    expect(text).not.toMatch(/score/i);
  });

  it("labels manual mode as based on answers", () => {
    const t = buildPlanText(profile, plan, CATALOG, { date: new Date(), fictional: false, basis: "manual" });
    expect(t).toContain("Based on your answers.");
    expect(t).not.toMatch(/AI analyzed|FICTIONAL/);
  });

  it("renders the out-of-scope notice", () => {
    const p = { ...UNKNOWN_PROFILE, county: "other" as const, needs: ["food_cost" as const] };
    const t = buildPlanText(p, buildPlan(p, CATALOG), CATALOG, { date: new Date(), fictional: false, basis: "manual" });
    expect(t).toContain("This prototype covers California");
    expect(t).toContain("https://eldercare.acl.gov/home");
    expect(t).toContain("1-800-677-1116");
  });
});
