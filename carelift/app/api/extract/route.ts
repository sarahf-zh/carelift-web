import { extractWithGemini, isConfigured } from "@/lib/ai";
import { createInstanceLimiter, handleExtract } from "@/lib/extract-handler";

export const runtime = "nodejs";
export const maxDuration = 15;

// Defense in depth only; configure platform rate limiting before public rollout.
const allow = createInstanceLimiter(30, 60_000);

export async function POST(request: Request): Promise<Response> {
  const configured = isConfigured();
  if (!configured) {
    console.warn(
      "extract skipped: GEMINI_API_KEY and/or GEMINI_MODEL not set (add them to .env.local and restart the server)",
    );
  }
  return handleExtract(request, {
    configured,
    extract: extractWithGemini,
    allow,
  });
}
