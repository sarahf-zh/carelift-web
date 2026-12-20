import { describe, expect, it } from "vitest";
import { appendTranscript, voiceErrorMessage } from "@/lib/voice";

describe("appendTranscript", () => {
  it("starts an empty story with a capital letter", () => {
    expect(appendTranscript("", " my mom needs help bathing ")).toBe("My mom needs help bathing");
  });
  it("appends with a single space and collapses whitespace", () => {
    expect(appendTranscript("She lives alone.", "  she has   Medi-Cal")).toBe("She lives alone. she has Medi-Cal");
    expect(appendTranscript("She lives alone. ", "ok")).toBe("She lives alone. ok");
  });
  it("ignores empty transcripts", () => {
    expect(appendTranscript("text", "   ")).toBe("text");
  });
});

describe("voiceErrorMessage", () => {
  it("always offers typing as a fallback, and is silent on abort", () => {
    for (const code of ["not-allowed", "no-speech", "audio-capture", "network", "weird"]) {
      expect(voiceErrorMessage(code)).toMatch(/type instead/);
    }
    expect(voiceErrorMessage("aborted")).toBeNull();
  });
});
