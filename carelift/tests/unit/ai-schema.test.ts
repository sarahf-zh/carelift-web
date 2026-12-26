import { describe, expect, it } from "vitest";
import { PROFILE_JSON_SCHEMA, isConfigured } from "@/lib/ai";

describe("Gemini structured-output schema", () => {
  it("is a strict object with every profile field required", () => {
    expect(PROFILE_JSON_SCHEMA.type).toBe("object");
    expect(PROFILE_JSON_SCHEMA.additionalProperties).toBe(false);
    expect(PROFILE_JSON_SCHEMA.$schema).toBeUndefined();
    expect((PROFILE_JSON_SCHEMA.required as string[]).sort()).toEqual(
      ["ageGroup", "caregiverLimited", "county", "currentIHSS", "financialStrain", "living", "mediCal", "medicare", "needs", "ongoingConditions", "plan", "repeatedHospitalUse", "state"],
    );
    const needs = (PROFILE_JSON_SCHEMA.properties as Record<string, { maxItems?: number }>).needs;
    expect(needs.maxItems).toBe(8);
  });

  it("is unconfigured without GEMINI_API_KEY / GEMINI_MODEL", () => {
    const { GEMINI_API_KEY, GEMINI_MODEL } = process.env;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
    expect(isConfigured()).toBe(false);
    if (GEMINI_API_KEY !== undefined) process.env.GEMINI_API_KEY = GEMINI_API_KEY;
    if (GEMINI_MODEL !== undefined) process.env.GEMINI_MODEL = GEMINI_MODEL;
  });
});

describe("extraction prompt", () => {
  it("only infers medical rides from medical trips, not groceries or errands", async () => {
    const { SYSTEM_PROMPT } = await import("@/lib/ai");
    expect(SYSTEM_PROMPT).toContain("Add medical_rides only if the story mentions a medical appointment");
    expect(SYSTEM_PROMPT).toContain("trips to a store, friends or errands alone are not enough");
    // Grocery help still maps to a need (home-care programs cover shopping and errands).
    expect(SYSTEM_PROMPT).toContain("Help with grocery shopping, getting food or errands (including not being able to drive to the store) -> meal_prep");
  });
});
