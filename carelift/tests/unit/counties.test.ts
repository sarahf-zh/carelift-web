import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import { CA_COUNTY_IDS, COUNTY_DIRECTORY, countyRecord } from "@/lib/counties";
import { buildPlan, ihssAction, match } from "@/lib/match";
import { FIELD_META, getQuestions } from "@/lib/questions";
import { ProfileSchema, UNKNOWN_PROFILE, type Profile } from "@/lib/schema";

const at = (county: string, o: Partial<Profile> = {}): Profile =>
  ({ ...UNKNOWN_PROFILE, county, ...o }) as Profile;

describe("county directory", () => {
  it("covers all 58 California counties exactly once", () => {
    const ids = COUNTY_DIRECTORY.counties.map((c) => c.id);
    expect(new Set(ids).size).toBe(58);
    expect([...ids].sort()).toEqual([...CA_COUNTY_IDS].sort());
  });

  it("only verified records carry a renderable https IHSS link", () => {
    for (const c of COUNTY_DIRECTORY.counties) {
      if (c.ihssLinkStatus === "verified") expect(c.ihssUrl).toMatch(/^https:\/\//);
      else expect(c.ihssUrl).toBeUndefined();
    }
  });

  it("profile schema accepts county ids, other and unknown only", () => {
    expect(ProfileSchema.safeParse(at("fresno")).success).toBe(true);
    expect(ProfileSchema.safeParse(at("other")).success).toBe(true);
    expect(ProfileSchema.safeParse(at("cook_county")).success).toBe(false);
  });
});

describe("county-aware matching", () => {
  const care = { needs: ["personal_care" as const], mediCal: "yes" as const, living: "home" as const, ageGroup: "65plus" as const };

  it("matches statewide programs in any California county", () => {
    for (const id of ["los_angeles", "fresno", "alpine", "san_diego"]) {
      expect(match(at(id, care), CATALOG)[0]).toMatchObject({ programId: "ihss", status: "assessment_required" });
    }
  });

  it("uses a verified county IHSS link, else the official CDSS county list", () => {
    const verified = COUNTY_DIRECTORY.counties.find((c) => c.ihssLinkStatus === "verified" && c.id !== "santa_clara")!;
    expect(ihssAction(at(verified.id)).url).toBe(verified.ihssUrl);
    const unverified = COUNTY_DIRECTORY.counties.find((c) => c.ihssLinkStatus !== "verified")!;
    expect(ihssAction(at(unverified.id)).url).toBe(COUNTY_DIRECTORY.source);
    expect(ihssAction(at("santa_clara"))).toMatchObject({ url: "https://pascc.org/services/ihss/", phone: "408-792-1600" });
  });

  it("names the county in the IHSS next step", () => {
    expect(match(at("alameda", care), CATALOG)[0].nextAction).toContain("Alameda County IHSS");
  });

  it("human help: Avenidas only in Santa Clara; statewide AAA everywhere in California", () => {
    const sc = buildPlan(at("santa_clara", care), CATALOG);
    const al = buildPlan(at("alameda", care), CATALOG);
    const ids = (p: typeof sc) => (p.kind === "results" ? p.humanHelp?.referrals.map((r) => r.id) : []);
    expect(ids(sc)).toEqual(["avenidas_social_work", "avenidas_case_management", "ca_aaa"]);
    expect(ids(al)).toEqual(["ca_aaa"]);
  });

  it("outside California: national referral only, no matches", () => {
    const plan = buildPlan(at("other", care), CATALOG);
    expect(plan.kind).toBe("out_of_scope");
    if (plan.kind === "out_of_scope") expect(plan.national.map((r) => r.id)).toEqual(["eldercare_locator"]);
    expect(match(at("other", care), CATALOG)).toEqual([]);
  });

  it("Avenidas ECM note only in Santa Clara / San Mateo", () => {
    const ecm = { needs: ["care_coordination" as const], mediCal: "yes" as const, ongoingConditions: "yes" as const, plan: "scfhp" as const };
    const avenidas = (p: Profile) => match(p, CATALOG)[0].notes.filter((n) => /Avenidas/.test(n.text));
    expect(avenidas(at("santa_clara", ecm))).toHaveLength(1);
    expect(avenidas(at("alameda", ecm))).toHaveLength(0);
  });
});

describe("county questions", () => {
  it("offers all counties plus Outside California and Not sure", () => {
    const values = FIELD_META.county.choices.map((c) => c.value);
    expect(values).toHaveLength(60);
    expect(values).toContain("other");
    expect(countyRecord("los_angeles")?.name).toBe("Los Angeles County");
  });

  it("asks the Medi-Cal plan question only where the directory has verified plans", () => {
    const base = { needs: ["care_coordination" as const], mediCal: "yes" as const, ongoingConditions: "yes" as const, repeatedHospitalUse: "yes" as const, ageGroup: "65plus" as const };
    expect(getQuestions(at("san_mateo", base), CATALOG).map((q) => q.id)).toEqual(["plan"]);
    expect(getQuestions(at("alameda", base), CATALOG).map((q) => q.id)).toEqual(["plan"]);
  });
});
