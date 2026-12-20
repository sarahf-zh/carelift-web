import raw from "@/data/plans.json";
import { z } from "zod";
import { CA_COUNTY_IDS } from "./counties";

const PlanEntrySchema = z
  .strictObject({
    county: z.enum(CA_COUNTY_IDS),
    planId: z.string().regex(/^[a-z0-9_]+$/),
    planName: z.string().min(1),
    phone: z
      .string()
      .regex(/^(1-)?\d{3}-\d{3}-\d{4}( ext\. \d+)?$/)
      .optional(),
    sourceUrl: z.url({ protocol: /^https$/ }).optional(),
    verifiedOn: z.iso.date().optional(),
    status: z.enum(["verified", "unverified"]),
  })
  .refine((e) => e.status !== "verified" || Boolean(e.phone && e.sourceUrl && e.verifiedOn), {
    message: "verified entries need phone, sourceUrl and verifiedOn",
  });
export type PlanEntry = z.infer<typeof PlanEntrySchema>;

const PlanDirectorySchema = z.strictObject({
  source: z.url(),
  updatedOn: z.iso.date(),
  note: z.string(),
  entries: z.array(PlanEntrySchema),
});

export const PLAN_DIRECTORY = PlanDirectorySchema.parse(raw);

/**
 * Plan ids allowed in the profile. scfhp/hpsm are always present (spec values);
 * the rest come from the directory. Built at load time, so the type is string.
 */
export const PLAN_IDS: [string, ...string[]] = Array.from(
  new Set(["scfhp", "hpsm", ...PLAN_DIRECTORY.entries.map((e) => e.planId)]),
) as [string, ...string[]];

/** Verified plans for a county (only these can drive questions and Call buttons). */
export function plansForCounty(county: string): PlanEntry[] {
  return PLAN_DIRECTORY.entries.filter((e) => e.county === county && e.status === "verified");
}

export function planEntry(county: string, planId: string): PlanEntry | undefined {
  return plansForCounty(county).find((e) => e.planId === planId);
}

/** tel: link for a phone like "1-800-700-3874 ext. 5505" (extension dialed after a pause). */
export function telHref(phone: string): string {
  const [main, ext] = phone.split(/\s*ext\.\s*/);
  return `tel:${main.replace(/[^0-9]/g, "")}${ext ? `,${ext.replace(/[^0-9]/g, "")}` : ""}`;
}

/** Display name for any known plan id (falls back to the id). */
export function planName(planId: string): string {
  return PLAN_DIRECTORY.entries.find((e) => e.planId === planId)?.planName ?? planId;
}
