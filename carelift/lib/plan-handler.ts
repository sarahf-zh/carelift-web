import { planCandidates, PlanRequestSchema, validateAiPlan, type PlanCandidate } from "./ai-plan";
import { CATALOG } from "./catalog";
import { ExtractError, errorResponse, isForeignOrigin, jsonResponse, readLimited } from "./extract-handler";
import { normalizeProfile, type Profile } from "./schema";
import { containsLikelySSN } from "./safety";

export type PlanDeps = {
  /** True when GEMINI_API_KEY and GEMINI_MODEL are set. */
  configured: boolean;
  /** Calls the model with server-computed candidates; returns raw JSON (validated here). */
  plan: (input: { profile: Profile; candidates: PlanCandidate[]; story?: string }) => Promise<unknown>;
  /** Optional best-effort limiter; returns false when over the limit. */
  allow?: () => boolean;
};

/**
 * POST /api/plan: second AI step. Same guards as /api/extract (origin, JSON, 8 KB, consent,
 * no-store, no echo). Candidates are recomputed HERE from the profile, so a client can't
 * inject programs; the response contains only candidate ids and validated text.
 */
export async function handlePlan(req: Request, deps: PlanDeps): Promise<Response> {
  if (isForeignOrigin(req)) return errorResponse("FORBIDDEN_ORIGIN");
  const type = req.headers.get("content-type") ?? "";
  if (!/^application\/json(\s*;|$)/i.test(type)) return errorResponse("INVALID_INPUT");

  const raw = await readLimited(req);
  if (raw === null) return errorResponse("INVALID_INPUT");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return errorResponse("INVALID_INPUT");
  }
  const parsed = PlanRequestSchema.safeParse(body);
  if (!parsed.success) return errorResponse("INVALID_INPUT");
  const story = parsed.data.story || undefined;
  if (story && containsLikelySSN(story)) return errorResponse("INVALID_INPUT");
  const profile = normalizeProfile(parsed.data.profile);

  const candidates = planCandidates(profile, CATALOG, "live");
  if (candidates.length === 0) return jsonResponse({ items: [] }, 200);

  if (!deps.configured) return errorResponse("AI_UNAVAILABLE");
  if (deps.allow && !deps.allow()) return errorResponse("RATE_LIMITED");

  let output: unknown;
  try {
    output = await deps.plan({ profile, candidates, story });
  } catch (err) {
    if (err instanceof ExtractError) return errorResponse(err.code);
    return errorResponse("AI_UNAVAILABLE");
  }
  const items = validateAiPlan(output, candidates);
  if (!items) return errorResponse("AI_UNAVAILABLE");
  return jsonResponse({ items }, 200);
}
