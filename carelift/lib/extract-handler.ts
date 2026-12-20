import {
  ExtractRequestSchema,
  normalizeProfile,
  ProfileSchema,
  type ErrorCode,
  type Profile,
} from "./schema";
import { containsLikelySSN } from "./safety";

export const MAX_BODY_BYTES = 8 * 1024;

export class ExtractError extends Error {
  constructor(public code: Extract<ErrorCode, "AI_UNAVAILABLE" | "AI_TIMEOUT" | "RATE_LIMITED">) {
    super(code);
  }
}

export type ExtractDeps = {
  /** True when GEMINI_API_KEY and GEMINI_MODEL are set. */
  configured: boolean;
  /** Calls the model; returns the parsed output (validated again here). */
  extract: (story: string) => Promise<unknown>;
  /** Optional best-effort limiter; returns false when over the limit. */
  allow?: () => boolean;
};

const STATUS: Record<ErrorCode, number> = {
  INVALID_INPUT: 400,
  FORBIDDEN_ORIGIN: 403,
  RATE_LIMITED: 429,
  AI_UNAVAILABLE: 503,
  AI_TIMEOUT: 504,
};

const NO_STORE = { "Cache-Control": "no-store" };

export function jsonResponse(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/** Error responses never echo user input. */
export function errorResponse(code: ErrorCode): Response {
  return jsonResponse({ error: { code } }, STATUS[code]);
}

function requestHost(req: Request): string | null {
  return req.headers.get("x-forwarded-host") ?? req.headers.get("host");
}

/** Reject a foreign Origin when one is supplied (no CORS). */
export function isForeignOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== requestHost(req);
  } catch {
    return true;
  }
}

/** Read the body while enforcing the byte limit (not just Content-Length). */
export async function readLimited(req: Request, limit = MAX_BODY_BYTES): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > limit) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    buf.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(buf);
}

export async function handleExtract(req: Request, deps: ExtractDeps): Promise<Response> {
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
  const parsedReq = ExtractRequestSchema.safeParse(body);
  if (!parsedReq.success) return errorResponse("INVALID_INPUT");
  const story = parsedReq.data.story;
  if (containsLikelySSN(story)) return errorResponse("INVALID_INPUT");

  if (!deps.configured) return errorResponse("AI_UNAVAILABLE");
  if (deps.allow && !deps.allow()) return errorResponse("RATE_LIMITED");

  let output: unknown;
  try {
    output = await deps.extract(story);
  } catch (err) {
    if (err instanceof ExtractError) return errorResponse(err.code);
    return errorResponse("AI_UNAVAILABLE");
  }

  const parsed = ProfileSchema.safeParse(output);
  if (!parsed.success) return errorResponse("AI_UNAVAILABLE");
  const profile: Profile = normalizeProfile(parsed.data);
  return jsonResponse({ profile }, 200);
}

/**
 * Best-effort per-instance limiter (defense in depth only). In-memory limits
 * are NOT reliable across serverless instances; configure the platform
 * firewall / rate limiting before public rollout. Stores no client identifiers.
 */
export function createInstanceLimiter(maxPerWindow: number, windowMs: number, now = () => Date.now()) {
  let windowStart = now();
  let count = 0;
  return () => {
    const t = now();
    if (t - windowStart >= windowMs) {
      windowStart = t;
      count = 0;
    }
    count += 1;
    return count <= maxPerWindow;
  };
}
