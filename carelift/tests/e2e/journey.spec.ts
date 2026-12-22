import { expect, test, type Page } from "@playwright/test";
import regions from "../../data/regions.json";

const DEMO_STORY =
  "My 78-year-old mother lives alone in San Jose. She has Medi-Cal and needs help bathing and cooking. I work full-time and can't afford a caregiver.";

const DEMO_PROFILE = {
  ageGroup: "65plus",
  state: "CA",
  county: "ca_santa_clara",
  living: "home",
  mediCal: "yes",
  medicare: "unknown",
  plan: "unknown",
  ongoingConditions: "unknown",
  repeatedHospitalUse: "unknown",
  currentIHSS: "unknown",
  financialStrain: "yes",
  caregiverLimited: "yes",
  needs: ["personal_care", "meal_prep"],
};

function countApiCalls(page: Page) {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/extract")) calls.push(r.method());
  });
  return calls;
}

test("fictional demo: review, answer, plan, edit coverage, copy, reset", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const calls = countApiCalls(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Affordable care exists. We will lift the barrier to reach it." })).toBeFocused();

  await page.getByRole("button", { name: "Try a fictional example" }).click();
  await expect(page.getByText(/Fictional example/).first()).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: /A few details help us/ })).toBeFocused();

  // Only unknown, relevant questions; never repeats known facts.
  await expect(page.getByRole("group", { name: /Do they already receive IHSS/ })).toBeVisible();
  await expect(page.getByRole("group", { name: /ongoing health conditions/ })).toBeVisible();
  await expect(page.getByRole("group", { name: /currently have Medi-Cal/ })).toHaveCount(0);

  await page.getByRole("group", { name: /already receive IHSS/ }).getByLabel("No", { exact: true }).check();
  await page.getByRole("group", { name: /ongoing health conditions/ }).getByLabel("Not sure").check();
  await page.getByRole("button", { name: "See my care plan" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Your personalized care plan." })).toBeFocused();
  const cards = page.locator('ol[aria-label="Recommended programs"] > li');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText("Start here");
  await expect(cards.nth(0)).toContainText("In-home caregiving");
  await expect(cards.nth(0)).toContainText("Assessment required");
  await expect(cards.nth(1)).toContainText("Daytime health support");
  await expect(cards.nth(1)).toContainText("More information needed");
  await expect(page.getByText("Care coordination", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Need a person to help?" })).toBeVisible();
  await expect(page.getByText(/not an eligibility decision/)).toBeVisible();

  // Disclosure: first expanded, second collapsed.
  const toggles = page.getByRole("button", { expanded: true }).filter({ hasText: "In-home caregiving" });
  await expect(toggles).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Daytime health support/ })).toHaveAttribute("aria-expanded", "false");

  // External links are safe.
  const action = page.getByRole("link", { name: /Contact Santa Clara County IHSS/ });
  await expect(action).toHaveAttribute("rel", "noopener noreferrer");
  await expect(action).toHaveAttribute("href", "https://pascc.org/services/ihss/");

  // Copy omits the raw story.
  await page.getByRole("button", { name: "Copy care plan" }).click();
  await expect(page.getByText("Care plan copied to your clipboard.")).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain("FICTIONAL EXAMPLE");
  expect(clip).toContain("In-home caregiving");
  expect(clip).not.toContain("San Jose");
  expect(clip).not.toContain(DEMO_STORY);

  // Edit coverage after plan: recompute, no API call.
  await page.getByRole("button", { name: "Edit answers" }).click();
  await page.getByText("Edit details").click();
  await page.getByLabel("Medi-Cal", { exact: true }).selectOption("no");
  await page.getByRole("button", { name: "See my care plan" }).click();
  // Medicaid "No": Medicaid programs move to "If things change"; applying is the first step.
  await expect(page.getByRole("heading", { name: "No current program match" })).toHaveCount(0);
  await expect(page.locator('ol[aria-label="Recommended programs"] > li').first()).toContainText("Apply for Medi-Cal");
  await expect(page.getByRole("link", { name: /Apply on BenefitsCal/ }).first()).toHaveAttribute("href", "https://benefitscal.com/");
  await expect(page.getByRole("heading", { name: "If things change" })).toBeVisible();

  // Start over clears everything.
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByLabel("What help do you need?")).toHaveValue("");
  expect(calls).toEqual([]);
});

test("real extraction mode (mocked provider response) goes to review", async ({ page }) => {
  await page.route("**/api/extract", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile: DEMO_PROFILE }) }),
  );
  await page.goto("/");
  const submit = page.getByRole("button", { name: "Find support" });
  await page.getByLabel("What help do you need?").fill(DEMO_STORY);
  await expect(submit).toBeDisabled(); // consent required
  await page.getByLabel("I agree to send this description for AI processing.").check();
  await submit.click();
  await expect(page.getByText(/Here is what we understood from your description/)).toBeVisible();
  await expect(page.getByText(/Fictional example/)).toHaveCount(0);
  // No key on the e2e server: /api/plan returns 503, so the plan falls back to rule ranking.
  await page.getByRole("button", { name: "See my care plan" }).click();
  await expect(page.getByText(/AI helped read your description/)).toBeVisible();
  await expect(page.getByText(/AI planning step wasn.t available/)).toBeVisible();
  await expect(page.locator('ol[aria-label="Recommended programs"] > li').first()).toContainText("In-home caregiving");
});

test("second AI call: AI-ranked plan with personal explanation, catalog links kept", async ({ page }) => {
  const planBodies: unknown[] = [];
  await page.route("**/api/extract", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile: DEMO_PROFILE }) }),
  );
  await page.route("**/api/plan", async (route) => {
    planBodies.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          { programId: "ihss", status: "assessment_required", why: "Your mother lives alone and needs help bathing and cooking; IHSS may pay for a helper at home.", toConfirm: ["Who could be her paid helper"], tip: "Have her Medi-Cal card ready." },
          { programId: "cbas", status: "more_info_needed", why: "Daytime care could cover the hours you work.", toConfirm: [] },
        ],
      }),
    });
  });
  await page.goto("/");
  await page.getByLabel("What help do you need?").fill(DEMO_STORY);
  await page.getByLabel("I agree to send this description for AI processing.").check();
  await page.getByRole("button", { name: "Find support" }).click();
  await page.getByRole("button", { name: "Add Daytime care" }).click();
  await page.getByRole("button", { name: "See my care plan" }).click();
  await expect(page.getByText(/ranked these programs from our reviewed list/)).toBeVisible();
  const first = page.locator('ol[aria-label="Recommended programs"] > li').first();
  await expect(first).toContainText("IHSS may pay for a helper at home");
  await expect(first).toContainText("Tip for your first call: Have her Medi-Cal card ready.");
  await expect(first).toContainText("Who could be her paid helper");
  await expect(first.getByRole("link", { name: /Contact Santa Clara County IHSS/ })).toHaveAttribute("href", "https://pascc.org/services/ihss/");
  // Request carried the story, the confirmed profile and consent.
  expect(planBodies).toHaveLength(1);
  expect(planBodies[0]).toMatchObject({ story: DEMO_STORY, consent: true, profile: { county: "ca_santa_clara" } });
  // Edit answers without changes -> no second planning call.
  await page.getByRole("button", { name: "Edit answers" }).click();
  await page.getByRole("button", { name: "See my care plan" }).click();
  await expect(first).toContainText("IHSS may pay for a helper at home");
  expect(planBodies).toHaveLength(1);
});

test("fictional demo runs the planning AI step; quick questions never call AI", async ({ page }) => {
  const calls: { url: string; body: unknown }[] = [];
  page.on("request", (r) => {
    if (/\/api\/(extract|plan)/.test(r.url())) calls.push({ url: r.url(), body: r.postDataJSON() });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Try a fictional example" }).click();
  await page.getByRole("button", { name: "See my care plan" }).click();
  await expect(page.getByRole("heading", { name: "Your personalized care plan." })).toBeVisible();
  // Demo: no extraction call (prepared facts), one planning call with the fictional story.
  expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/api/plan"]);
  expect(calls[0].body).toMatchObject({ story: DEMO_STORY, consent: true, profile: { county: "ca_santa_clara" } });
  // No key on the e2e server -> readable fallback note, rule ranking still shown.
  await expect(page.getByText(/AI planning step wasn.t available/)).toBeVisible();
  calls.length = 0;
  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("button", { name: "Use quick questions instead" }).click();
  await page.getByRole("button", { name: "Add Food costs" }).click();
  await page.getByRole("button", { name: "See my care plan" }).click();
  expect(calls).toEqual([]);
});

test("state picker has no 'Not sure' option", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use quick questions instead" }).click();
  const group = page.getByRole("group", { name: /Which state/ });
  await expect(group.getByLabel("Another state")).toBeVisible();
  await expect(group.getByLabel("Not sure")).toHaveCount(0);
});

test("AI unavailable: readable fallback, preserved text, manual path", async ({ page }) => {
  // No API key in the e2e server -> real 503 from the route.
  await page.goto("/");
  await page.getByLabel("What help do you need?").fill("My dad needs rides to the doctor.");
  await page.getByRole("button", { name: "Medical rides" }).click();
  await page.getByLabel("I agree to send this description for AI processing.").check();
  await page.getByRole("button", { name: "Find support" }).click();
  await expect(page.locator("main [role=alert]")).toContainText("We couldn't read your description.");
  await expect(page.getByLabel("What help do you need?")).toHaveValue("My dad needs rides to the doctor.");
  await expect(page.getByRole("button", { name: "Try again once" })).toBeVisible();
  await page.getByRole("button", { name: "Use quick questions" }).first().click();
  // Chip-selected need preserved.
  await expect(page.getByRole("button", { name: "Remove Medical rides" })).toBeVisible();
  await page.getByLabel(/Which (\w+ )*county does the person live in/).selectOption("ca_santa_clara");
  await page.getByRole("group", { name: /currently have Medi-Cal/ }).getByLabel("No", { exact: true }).check();
  await page.getByRole("button", { name: "See my care plan" }).click();
  await expect(page.getByText("Based on your answers.")).toBeVisible();
  // Medicaid "No": Medicaid programs move to "If things change"; applying is the first step.
  await expect(page.getByRole("heading", { name: "No current program match" })).toHaveCount(0);
  await expect(page.locator('ol[aria-label="Recommended programs"] > li').first()).toContainText("Apply for Medi-Cal");
  await expect(page.getByRole("link", { name: /Apply on BenefitsCal/ }).first()).toHaveAttribute("href", "https://benefitscal.com/");
  await expect(page.getByText(/If they enroll in Medi-Cal later/)).toBeVisible();
});

test("429 shows fallback and offers exactly one explicit retry", async ({ page }) => {
  let n = 0;
  await page.route("**/api/extract", (route) => {
    n++;
    return route.fulfill({ status: 429, contentType: "application/json", body: '{"error":{"code":"RATE_LIMITED"}}' });
  });
  await page.goto("/");
  await page.getByLabel("What help do you need?").fill("Need help with food costs");
  await page.getByLabel("I agree to send this description for AI processing.").check();
  await page.getByRole("button", { name: "Find support" }).click();
  await page.getByRole("button", { name: "Try again once" }).click();
  await expect(page.locator("main [role=alert]")).toContainText("We couldn't read your description.");
  await expect(page.getByRole("button", { name: "Try again once" })).toHaveCount(0);
  expect(n).toBe(2);
});

test("manual path: needs required; other county shows scope notice", async ({ page }) => {
  const calls = countApiCalls(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Use quick questions instead" }).click();
  await expect(page.getByRole("button", { name: "See my care plan" })).toBeDisabled();
  await page.getByRole("button", { name: "Add Food costs" }).click();
  await page.getByRole("group", { name: /Which state/ }).getByLabel("Another state").check();
  await page.getByRole("button", { name: "See my care plan" }).click();
  await expect(page.getByRole("heading", { name: /This prototype covers California/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Eldercare Locator/ })).toBeVisible();
  expect(calls).toEqual([]);
});

test("explicit emergency interrupts flow and sends nothing", async ({ page }) => {
  const calls = countApiCalls(page);
  await page.goto("/");
  await page.getByLabel("What help do you need?").fill("My mom is not breathing right now");
  await page.getByLabel("I agree to send this description for AI processing.").check();
  await page.getByRole("button", { name: "Find support" }).click();
  await expect(page.locator("main [role=alert]")).toContainText("call 911");
  expect(calls).toEqual([]);
});

test("320px width: no horizontal overflow; keyboard reachable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try a fictional example" }).click();
  await page.getByRole("button", { name: "See my care plan" }).click();
  // The demo now runs the planning step first; wait for the plan screen.
  await expect(page.getByRole("heading", { name: "Your personalized care plan." })).toBeFocused();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => document.activeElement?.tagName);
  expect(["BUTTON", "A"]).toContain(focused);
});

test("another California county: county-specific IHSS link and statewide human help", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use quick questions instead" }).click();
  await page.getByRole("button", { name: "Add Personal care" }).click();
  await page.getByLabel(/Which (\w+ )*county does the person live in/).selectOption("ca_san_diego");
  await page.getByRole("group", { name: /currently have Medi-Cal/ }).getByLabel("Yes").check();
  await page.getByText("Edit details").click();
  await page.getByLabel("Living setting", { exact: true }).selectOption("home");
  await page.getByRole("button", { name: "See my care plan" }).click();
  const first = page.locator('ol[aria-label="Recommended programs"] > li').first();
  await expect(first).toContainText("In-home caregiving");
  await expect(first.getByRole("link", { name: /Contact San Diego County IHSS/ })).toHaveAttribute("href", /sandiegocounty\.gov/);
  await expect(page.getByRole("link", { name: /Area Agency on Aging/ })).toBeVisible();
  await expect(page.getByText(/Avenidas/)).toHaveCount(0);
  await expect(first.getByRole("link", { name: /Call San Diego County IHSS/ })).toHaveAttribute("href", "tel:8003394661");
});

test("plan directory: verified plan adds a member services Call button", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use quick questions instead" }).click();
  await page.getByRole("button", { name: "Add Medical rides" }).click();
  await page.getByLabel(/Which (\w+ )*county does the person live in/).selectOption("ca_santa_clara");
  await page.getByRole("group", { name: /currently have Medi-Cal/ }).getByLabel("Yes").check();
  // Plan isn't among the first 3 questions here, so set it in Edit details (county-filtered list).
  await page.getByText("Edit details").click();
  await page.getByLabel("Medi-Cal plan", { exact: true }).selectOption("scfhp");
  await page.getByRole("button", { name: "See my care plan" }).click();
  const call = page.getByRole("link", { name: /Call Santa Clara Family Health Plan member services/ });
  await expect(call).toHaveAttribute("href", "tel:18002602055");
});

test("inline plan picker on the ECM card reveals the plan's Call button", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use quick questions instead" }).click();
  await page.getByRole("button", { name: "Add Care coordination" }).click();
  await page.getByLabel(/Which (\w+ )*county does the person live in/).selectOption("ca_santa_clara");
  await page.getByRole("group", { name: /currently have Medi-Cal/ }).getByLabel("Yes").check();
  await page.getByRole("button", { name: "See my care plan" }).click();
  const card = page.locator('ol[aria-label="Recommended programs"] > li').first();
  await expect(card).toContainText("Care coordination");
  await expect(card.getByRole("link", { name: /member services/ })).toHaveCount(0);
  await card.getByLabel(/Which Medi-Cal plan do they have/).selectOption("scfhp");
  await expect(card.getByRole("link", { name: /Call Santa Clara Family Health Plan member services/ })).toHaveAttribute("href", "tel:18002602055");
});

test("Medicaid 'Not sure' + picking a plan: Medi-Cal becomes yes, AI text kept, no new AI call", async ({ page }) => {
  const profile = { ...DEMO_PROFILE, state: "unknown", county: "unknown", mediCal: "unknown", financialStrain: "unknown",
    ongoingConditions: "yes", repeatedHospitalUse: "yes", needs: ["care_coordination", "medical_rides"] };
  await page.route("**/api/extract", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profile }) }));
  let planCalls = 0;
  await page.route("**/api/plan", (r) => {
    planCalls++;
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [
      { programId: "ecm", status: "more_info_needed", why: "Robert's many ER visits and his wife's struggle to coordinate care point to a care manager.", toConfirm: ["Whether he has Medi-Cal"] },
      { programId: "rides", status: "more_info_needed", why: "Rides to his appointments could ease the load on his wife.", toConfirm: [] },
    ] }) });
  });
  await page.goto("/");
  await page.getByLabel("What help do you need?").fill("Robert is 76 with several chronic conditions and has visited the emergency room 5 times in 6 months.");
  await page.getByLabel("I agree to send this description for AI processing.").check();
  await page.getByRole("button", { name: "Find support" }).click();
  await page.getByRole("group", { name: /Which state/ }).getByLabel("California", { exact: true }).check();
  await page.getByLabel(/Which California county/).selectOption("ca_orange");
  await page.getByRole("group", { name: /currently have Medi-Cal/ }).getByLabel("Not sure", { exact: true }).check();
  await page.getByRole("button", { name: "See my care plan" }).click();
  const card = page.locator('ol[aria-label="Recommended programs"] > li').first();
  await expect(card).toContainText("Care coordination");
  await expect(card).toContainText("More information needed");
  await card.getByLabel(/Which Medi-Cal plan do they have/).selectOption("kaiser_permanente");
  await expect(card).toContainText("Assessment required");
  await expect(card).not.toContainText("More information needed");
  await expect(card).not.toContainText("Whether he has Medi-Cal");
  await expect(card).toContainText("Robert's many ER visits"); // AI explanation kept
  await expect(card.getByRole("link", { name: /Call Kaiser Permanente member services/ })).toBeVisible();
  expect(planCalls).toBe(1);
  // Edit details now shows Medi-Cal = Yes.
  await page.getByRole("button", { name: "Edit answers" }).click();
  await page.getByText("Edit details").click();
  await expect(page.getByLabel("Medi-Cal", { exact: true })).toHaveValue("yes");
});

// Fake Web Speech API so voice input can be tested without a microphone.
const FAKE_SPEECH = `
  window.__speech = { started: 0 };
  class FakeRecognition {
    start() {
      window.__speech.started++;
      setTimeout(() => {
        this.onresult && this.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: window.__speech.say || "my dad needs rides to the doctor" } }] });
        if (window.__speech.error) this.onerror && this.onerror({ error: window.__speech.error });
        this.onend && this.onend();
      }, 50);
    }
    stop() { this.onend && this.onend(); }
    abort() {}
  }
  window.SpeechRecognition = FakeRecognition;
  window.webkitSpeechRecognition = FakeRecognition;
`;

test("voice input appends speech to the editable description", async ({ page }) => {
  await page.addInitScript(FAKE_SPEECH);
  await page.goto("/");
  const box = page.getByLabel("What help do you need?");
  await box.fill("I live in San Jose.");
  await page.getByRole("button", { name: "Speak instead" }).click();
  await expect(box).toHaveValue("I live in San Jose. my dad needs rides to the doctor");
  await expect(page.getByText(/doesn.t record or upload audio/)).toBeVisible();
  // Still editable after dictation.
  await box.fill("Edited text");
  await expect(box).toHaveValue("Edited text");
});

test("voice input shows a typing fallback when the mic is blocked", async ({ page }) => {
  await page.addInitScript(FAKE_SPEECH + "window.__speech.say = ' '; window.__speech.error = 'not-allowed';");
  await page.goto("/");
  await page.getByRole("button", { name: "Speak instead" }).click();
  await expect(page.getByText(/Microphone permission was blocked/)).toBeVisible();
});

test("voice button is hidden when the browser has no speech recognition", async ({ page }) => {
  await page.addInitScript("delete window.webkitSpeechRecognition; delete window.SpeechRecognition;");
  await page.goto("/");
  await expect(page.getByLabel("What help do you need?")).toBeVisible();
  await expect(page.getByRole("button", { name: "Speak instead" })).toHaveCount(0);
});

for (const [stateLabel, countyId, countyLabel] of [
  ["New York", "ny_kings", "Kings County"],
  ["Nevada", "nv_clark", "Clark County"],
  ["Iowa", "ia_polk", "Polk County"],
  ["Pennsylvania", "pa_philadelphia", "Philadelphia County"],
] as const) {
  test(`${stateLabel}: state picker, filtered county list and state programs`, async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Use quick questions instead" }).click();
    await page.getByRole("button", { name: "Add Personal care" }).click();
    await page.getByRole("group", { name: /Which state/ }).getByLabel(stateLabel, { exact: true }).check();
    const county = page.getByLabel(new RegExp(`Which ${stateLabel} county`));
    const options = (await county.locator("option").allTextContents()).filter((o) => / County$| City$/.test(o));
    const st = regions.states.find((x) => x.name === stateLabel)!;
    expect(options).toHaveLength(st.counties.length);
    expect(options).toContain(countyLabel);
    expect(await county.locator("option").allTextContents()).toContain(`Another ${stateLabel} county`);
    await county.selectOption(countyId);
    await page.getByRole("button", { name: "See my care plan" }).click();
    await expect(page.getByRole("heading", { name: "Your personalized care plan." })).toBeVisible();
    const first = page.locator('ol[aria-label="Recommended programs"] > li').first();
    await expect(first).toBeVisible();
    await expect(page.getByText(new RegExp(countyLabel)).first()).toBeVisible();
  });
}
