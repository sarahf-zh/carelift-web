import { describe, expect, it, vi } from "vitest";
import {
  applyAiPlan,
  guardStatus,
  planCandidates,
  planProfileKey,
  planUserMessage,
  validateAiPlan,
} from "@/lib/ai-plan";
import { CATALOG } from "@/lib/catalog";
import { DEMO_CHIPS, DEMO_PROFILE, DEMO_STORY } from "@/lib/demo";
import { ExtractError } from "@/lib/extract-handler";
import { buildPlan } from "@/lib/match";
import { handlePlan, type PlanDeps } from "@/lib/plan-handler";
import { mergeProfile } from "@/lib/profile";
import { UNKNOWN_PROFILE, type Profile } from "@/lib/schema";

const demo = (): Profile =>
  mergeProfile({ aiProfile: DEMO_PROFILE, chips: DEMO_CHIPS, answers: {}, overrides: {}, needEdits: { added: [], removed: [] } });

const item = (programId: string, o: Record<string, unknown> = {}) => ({
  programId,
  status: "assessment_required",
  why: "Your mother needs help bathing and cooking at home, and this program may pay for a helper.",
  toConfirm: ["Whether she already has an in-home helper"],
  tip: "Have her Medi-Cal card ready when you call.",
  ...o,
});

describe("planCandidates", () => {
  it("returns every rule-engine candidate for the demo (IHSS and CBAS)", () => {
    expect(planCandidates(demo(), CATALOG).map((c) => c.program.id)).toEqual(["ihss", "cbas"]);
  });

  it("hard gates stay deterministic: known Medicaid 'no' removes Medicaid programs (only 'apply' remains)", () => {
    const p = { ...demo(), mediCal: "no" as const };
    expect(planCandidates(p, CATALOG).map((c) => c.program.id)).toEqual(["ca_medicaid_apply"]);
  });

  it("lists facts still unknown for a program", () => {
    const cbas = planCandidates(demo(), CATALOG).find((c) => c.program.id === "cbas")!;
    expect(cbas.requiredUnknowns).toEqual(["ongoingConditions"]);
  });
});

describe("validateAiPlan guardrails", () => {
  const cands = () => planCandidates(demo(), CATALOG);

  it("accepts a clean plan and keeps the model's order", () => {
    const out = validateAiPlan({ items: [item("cbas", { status: "more_info_needed" }), item("ihss")] }, cands());
    expect(out?.map((i) => i.programId)).toEqual(["cbas", "ihss"]);
  });

  it("rejects programs that aren't candidates (no invented programs)", () => {
    expect(validateAiPlan({ items: [item("ecm")] }, cands())).toBeNull();
    expect(validateAiPlan({ items: [item("made_up")] }, cands())).toBeNull();
  });

  it("drops items with URLs, phone numbers, dollar amounts or eligibility promises", () => {
    const bad = [
      "Call 1-800-555-1234 to apply.",
      "Visit www.example.com to apply.",
      "You could get $1,200 a month.",
      "She will qualify for 20 hours of care.",
      "Your mother is eligible for this program.",
      "This is guaranteed to help.",
    ];
    for (const why of bad) {
      expect(validateAiPlan({ items: [item("ihss", { why })] }, cands()), why).toBeNull();
    }
    expect(validateAiPlan({ items: [item("ihss", { why: "She may be eligible; the county decides." })] }, cands())).not.toBeNull();
  });

  it("can't call a program a potential match while a required fact is unknown", () => {
    const out = validateAiPlan({ items: [item("cbas", { status: "potential_match" })] }, cands());
    expect(out?.[0].status).toBe("more_info_needed");
  });

  it("existing_service only when the person already receives it", () => {
    const c = cands().find((x) => x.program.id === "ihss")!;
    expect(guardStatus("existing_service", c)).toBe(c.rule.status);
    const already = planCandidates({ ...demo(), currentIHSS: "yes" }, CATALOG).find((x) => x.program.id === "ihss")!;
    expect(guardStatus("potential_match", already)).toBe("existing_service");
  });

  it("rejects malformed output and duplicate ids", () => {
    expect(validateAiPlan(null, cands())).toBeNull();
    expect(validateAiPlan({ items: [item("ihss", { extra: 1 })] }, cands())).toBeNull();
    const out = validateAiPlan({ items: [item("ihss"), item("ihss")] }, cands());
    expect(out).toHaveLength(1);
  });
});

describe("applyAiPlan", () => {
  it("uses AI order, status and text, but keeps catalog links, phones and requirements", () => {
    const p = demo();
    const rule = buildPlan(p, CATALOG);
    const items = validateAiPlan({ items: [item("cbas", { status: "more_info_needed" }), item("ihss")] }, planCandidates(p, CATALOG))!;
    const ai = applyAiPlan(rule, items, CATALOG, p);
    expect(ai.kind === "results" && ai.rankedBy).toBe("ai");
    if (ai.kind !== "results" || rule.kind !== "results") throw new Error("expected results");
    expect(ai.matches.map((m) => m.programId)).toEqual(["cbas", "ihss"]);
    const ihssRule = rule.matches.find((m) => m.programId === "ihss")!;
    const ihssAi = ai.matches.find((m) => m.programId === "ihss")!;
    expect(ihssAi.action).toEqual(ihssRule.action);
    expect(ihssAi.why).toContain("may pay for a helper");
    expect(ihssAi.tip).toContain("Medi-Cal card");
    expect(ihssAi.unknownFactors).toContain("A county IHSS assessment decides eligibility and any authorized services.");
  });

  it("statusFromRules: keeps AI order and text, takes status and to-confirm from the rules", () => {
    const p = { ...demo(), mediCal: "unknown" as const };
    const items = validateAiPlan({ items: [item("cbas", { status: "more_info_needed", toConfirm: ["Whether she has Medi-Cal"] }), item("ihss", { status: "more_info_needed" })] }, planCandidates(p, CATALOG))!;
    const after = { ...p, mediCal: "yes" as const, ongoingConditions: "yes" as const };
    const out = applyAiPlan(buildPlan(after, CATALOG), items, CATALOG, after, { statusFromRules: true });
    if (out.kind !== "results") throw new Error("expected results");
    expect(out.matches.map((m) => m.programId)).toEqual(["cbas", "ihss"]);
    expect(out.matches[0].status).toBe("assessment_required");
    expect(out.matches[0].unknownFactors).not.toContain("Whether she has Medi-Cal");
    expect(out.matches[0].why).toContain("may pay for a helper");
  });

  it("plan cache key ignores the Medicaid plan choice only", () => {
    const p = demo();
    expect(planProfileKey({ ...p, plan: "scfhp" })).toBe(planProfileKey(p));
    expect(planProfileKey({ ...p, mediCal: "no" })).not.toBe(planProfileKey(p));
  });

  it("sends the story and candidate facts, never URLs or phones, to the model", () => {
    const msg = planUserMessage(demo(), planCandidates(demo(), CATALOG), DEMO_STORY);
    expect(msg).toContain(DEMO_STORY);
    expect(msg).toContain('"id":"ihss"');
    expect(msg).not.toMatch(/https?:\/\//);
    expect(msg).not.toMatch(/\d{3}-\d{3}-\d{4}/);
  });
});

describe("POST /api/plan handler", () => {
  const URL_ = "http://localhost:3000/api/plan";
  const req = (body: unknown, headers: Record<string, string> = {}) =>
    new Request(URL_, {
      method: "POST",
      headers: { "content-type": "application/json", host: "localhost:3000", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const deps = (over: Partial<PlanDeps> = {}): PlanDeps => ({
    configured: true,
    plan: vi.fn(async () => ({ items: [item("ihss"), item("cbas", { status: "more_info_needed" })] })),
    ...over,
  });

  it("returns validated items with no-store", async () => {
    const res = await handlePlan(req({ profile: demo(), story: DEMO_STORY, consent: true }), deps());
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { items: { programId: string }[] };
    expect(body.items.map((i) => i.programId)).toEqual(["ihss", "cbas"]);
  });

  it("recomputes candidates on the server (client can't inject programs)", async () => {
    const d = deps();
    await handlePlan(req({ profile: demo(), consent: true }), d);
    const arg = (d.plan as ReturnType<typeof vi.fn>).mock.calls[0][0] as { candidates: { program: { id: string } }[] };
    expect(arg.candidates.map((c) => c.program.id)).toEqual(["ihss", "cbas"]);
  });

  it.each([
    ["no consent", { profile: DEMO_PROFILE }],
    ["consent false", { profile: DEMO_PROFILE, consent: false }],
    ["bad profile", { profile: { ...DEMO_PROFILE, county: "nowhere" }, consent: true }],
    ["extra keys", { profile: DEMO_PROFILE, consent: true, candidates: ["ecm"] }],
    ["SSN in story", { profile: DEMO_PROFILE, story: "SSN 123-45-6789", consent: true }],
  ])("rejects %s without calling the model", async (_n, body) => {
    const d = deps();
    const res = await handlePlan(req(body), d);
    expect(res.status).toBe(400);
    expect(d.plan).not.toHaveBeenCalled();
  });

  it("rejects a foreign origin", async () => {
    const res = await handlePlan(req({ profile: demo(), consent: true }, { origin: "https://evil.example" }), deps());
    expect(res.status).toBe(403);
  });

  it("returns empty items without calling the model when there are no candidates", async () => {
    const d = deps();
    const res = await handlePlan(req({ profile: { ...UNKNOWN_PROFILE, county: "ca_santa_clara", state: "CA" }, consent: true }), d);
    expect(await res.json()).toEqual({ items: [] });
    expect(d.plan).not.toHaveBeenCalled();
  });

  it.each([
    ["not configured", { configured: false }, 503],
    ["timeout", { plan: async () => { throw new ExtractError("AI_TIMEOUT"); } }, 504],
    ["rate limited", { plan: async () => { throw new ExtractError("RATE_LIMITED"); } }, 429],
    ["invented program", { plan: async () => ({ items: [item("ecm")] }) }, 503],
    ["eligibility promise", { plan: async () => ({ items: [item("ihss", { why: "She is eligible." })] }) }, 503],
  ] as const)("%s -> %i (client falls back to rules)", async (_n, over, status) => {
    const res = await handlePlan(req({ profile: demo(), consent: true }), deps(over as Partial<PlanDeps>));
    expect(res.status).toBe(status);
  });
});
