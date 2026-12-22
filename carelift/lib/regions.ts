import raw from "@/data/regions.json";
import { z } from "zod";

const CountySchema = z.strictObject({
  id: z.string().regex(/^[a-z]{2}_[a-z_]+$/),
  name: z.string().min(1),
  population: z.number().int().positive(),
  /** verified = official county home-care page that loaded over HTTPS; others are never linked. */
  homeCareLinkStatus: z.enum(["verified", "needs_manual_check", "broken", "none"]),
  homeCareUrl: z.url({ protocol: /^https$/ }).optional(),
  homeCareListedUrl: z.string().optional(),
});
export type CountyRecord = z.infer<typeof CountySchema>;

const StateSchema = z.strictObject({
  id: z.string().regex(/^[A-Z]{2}$/),
  name: z.string().min(1),
  /** Official Medicaid program name, e.g. "Medi-Cal" or "Iowa Medicaid". */
  medicaidName: z.string().min(1),
  /** Short name of the state's Medicaid in-home care program, e.g. "IHSS". */
  homeCareName: z.string().min(1),
  /** Statewide benefits application portal. */
  applyName: z.string().min(1),
  applyUrl: z.url({ protocol: /^https$/ }),
  /** Official list of county home-care offices (fallback link). */
  homeCareListUrl: z.url({ protocol: /^https$/ }),
  populationSource: z.url(),
  checkedOn: z.iso.date(),
  counties: z.array(CountySchema).min(1),
});
export type StateRecord = z.infer<typeof StateSchema>;

export const REGIONS = z
  .strictObject({ note: z.string(), states: z.array(StateSchema).min(1) })
  .parse(raw);

export const STATES: StateRecord[] = REGIONS.states;
export const STATE_IDS = STATES.map((s) => s.id) as [string, ...string[]];
export const COUNTY_IDS = STATES.flatMap((s) => s.counties.map((c) => c.id)) as [string, ...string[]];

const COUNTY_BY_ID = new Map(STATES.flatMap((s) => s.counties.map((c) => [c.id, c] as const)));
const STATE_BY_ID = new Map(STATES.map((s) => [s.id, s] as const));

export function isCountyId(id: string): boolean {
  return COUNTY_BY_ID.has(id);
}

export function countyRecord(id: string): CountyRecord | undefined {
  return COUNTY_BY_ID.get(id);
}

export function countyName(id: string): string {
  return countyRecord(id)?.name ?? id;
}

export function stateRecord(id: string): StateRecord | undefined {
  return STATE_BY_ID.get(id);
}

/** State id for a supported county id (prefix "ca_" -> "CA"). */
export function stateOfCounty(countyId: string): string | undefined {
  if (!isCountyId(countyId)) return undefined;
  return countyId.slice(0, 2).toUpperCase();
}

export function countiesOfState(stateId: string): CountyRecord[] {
  return stateRecord(stateId)?.counties ?? [];
}

/** Medicaid program name for a state (falls back to "Medicaid"). */
export function medicaidName(stateId: string): string {
  return stateRecord(stateId)?.medicaidName ?? "Medicaid";
}

export function supportedStatesText(): string {
  const names = STATES.map((s) => s.name);
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
