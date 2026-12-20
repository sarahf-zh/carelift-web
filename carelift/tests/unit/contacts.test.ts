import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { CONTACTS, contactFor } from "@/lib/contacts";
import { CA_COUNTY_IDS } from "@/lib/counties";
import { buildPlan, ihssAction, match } from "@/lib/match";
import { UNKNOWN_PROFILE, type Profile } from "@/lib/schema";

const at = (county: string, o: Partial<Profile> = {}): Profile =>
  ({ ...UNKNOWN_PROFILE, county, ...o }) as Profile;

describe("county contacts data", () => {
  it("has an Area Agency on Aging line for all 58 counties", () => {
    for (const id of CA_COUNTY_IDS) expect(contactFor(id, "aaa"), id).toBeDefined();
  });

  it("has a social services line for every county the state lists one for", () => {
    const missing = CA_COUNTY_IDS.filter((id) => !contactFor(id, "social_services"));
    expect(missing).toEqual(["contra_costa"]);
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
    expect(ihssAction(at("san_diego"))).toMatchObject({ phone: "800-339-4661", phoneLabel: "Call San Diego County IHSS" });
    expect(ihssAction(at("santa_clara")).phone).toBe("408-792-1600");
  });

  it("IHSS falls back to county social services, labeled to ask about IHSS", () => {
    expect(ihssAction(at("alameda"))).toMatchObject({
      phone: "888-999-4772",
      phoneLabel: "Call Alameda County social services (ask about IHSS)",
    });
  });

  it("CalFresh and Medicare Savings Programs get the county social services line", () => {
    const m = match(at("fresno", { needs: ["food_cost", "health_cost"], medicare: "yes" }), CATALOG);
    for (const x of m) expect(x.action).toMatchObject({ phone: "855-832-8082", phoneLabel: "Call Fresno County social services" });
  });

  it("human help uses the county's own Area Agency on Aging number", () => {
    const plan = buildPlan(at("alameda", care), CATALOG);
    const aaa = plan.kind === "results" ? plan.humanHelp?.referrals.find((r) => r.id === "ca_aaa") : undefined;
    expect(aaa?.phone).toBe("510-577-1900");
    expect(aaa?.description).toContain("Local line for Alameda County: 510-577-1900. Statewide: 800-510-2020.");
  });
});
