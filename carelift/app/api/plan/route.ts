import { isConfigured, planWithGemini } from "@/lib/ai";
import { createInstanceLimiter } from "@/lib/extract-handler";
import { handlePlan } from "@/lib/plan-handler";

export const runtime = "nodejs";
export const maxDuration = 15;

// Defense in depth only; configure platform rate limiting before public rollout.
const allow = createInstanceLimiter(30, 60_000);

export async function POST(request: Request): Promise<Response> {
  const configured = isConfigured();
  if (!configured) {
    console.warn("plan skipped: GEMINI_API_KEY and/or GEMINI_MODEL not set (the app falls back to rule ranking)");
  }
  return handlePlan(request, { configured, plan: planWithGemini, allow });
}
