/**
 * Lightweight input checks. These are NOT comprehensive detection; they only
 * catch obvious cases so the UI can interrupt or warn.
 */

const SSN_PATTERNS = [/\b\d{3}-\d{2}-\d{4}\b/, /\b\d{3} \d{2} \d{4}\b/, /(?<!\d)\d{9}(?!\d)/];

export function containsLikelySSN(text: string): boolean {
  return SSN_PATTERNS.some((re) => re.test(text));
}

const EMERGENCY_PATTERNS = [
  /\b(not|isn'?t|stopped) breathing\b/i,
  /\bcan'?t breathe\b/i,
  /\bunconscious\b/i,
  /\bunresponsive\b/i,
  /\bchest pain\b/i,
  /\b(having|had) a (stroke|heart attack|seizure)\b/i,
  /\bsuicid/i,
  /\bkill (my|him|her|them)sel(f|ves)\b/i,
  /\bin (immediate )?danger\b/i,
  /\b(hitting|beating|attacking|threatening) (her|him|them|me)\b/i,
  /\bfell and can'?t get up\b/i,
  /\bbleeding (badly|heavily|a lot)\b/i,
  /\boverdos/i,
];

/** True when the story explicitly describes immediate danger (keyword check only). */
export function mentionsImmediateDanger(text: string): boolean {
  return EMERGENCY_PATTERNS.some((re) => re.test(text));
}

export const EMERGENCY_NOTICE =
  "CareLift is not an emergency service. For immediate danger or a medical emergency, call 911.";

export const DISCLAIMER =
  "This is preliminary guidance, not an eligibility decision. The program or agency determines eligibility.";
