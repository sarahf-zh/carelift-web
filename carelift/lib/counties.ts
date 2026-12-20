import raw from "@/data/counties.json";
import { z } from "zod";

/** All 58 California counties (ids are stable slugs used in the profile schema). */
export const CA_COUNTY_IDS = [
  "alameda", "alpine", "amador", "butte", "calaveras", "colusa", "contra_costa", "del_norte",
  "el_dorado", "fresno", "glenn", "humboldt", "imperial", "inyo", "kern", "kings", "lake",
  "lassen", "los_angeles", "madera", "marin", "mariposa", "mendocino", "merced", "modoc", "mono",
  "monterey", "napa", "nevada", "orange", "placer", "plumas", "riverside", "sacramento",
  "san_benito", "san_bernardino", "san_diego", "san_francisco", "san_joaquin", "san_luis_obispo",
  "san_mateo", "santa_barbara", "santa_clara", "santa_cruz", "shasta", "sierra", "siskiyou",
  "solano", "sonoma", "stanislaus", "sutter", "tehama", "trinity", "tulare", "tuolumne", "ventura",
  "yolo", "yuba",
] as const;
export type CaCountyId = (typeof CA_COUNTY_IDS)[number];

const CountyRecordSchema = z.strictObject({
  id: z.enum(CA_COUNTY_IDS),
  name: z.string().min(1),
  ihssUrl: z.url({ protocol: /^https$/ }).optional(),
  ihssPhone: z.string().optional(),
  /** verified = automated HTTPS check returned 200; others are never rendered as links. */
  ihssLinkStatus: z.enum(["verified", "needs_manual_check", "broken"]),
  ihssListedUrl: z.string().optional(),
});
export type CountyRecord = z.infer<typeof CountyRecordSchema>;

const CountyDirectorySchema = z.strictObject({
  source: z.url(),
  checkedOn: z.iso.date(),
  note: z.string(),
  counties: z.array(CountyRecordSchema).length(CA_COUNTY_IDS.length),
});

export const COUNTY_DIRECTORY = CountyDirectorySchema.parse(raw);

const BY_ID = new Map(COUNTY_DIRECTORY.counties.map((c) => [c.id, c]));

export function isCaCounty(id: string): id is CaCountyId {
  return BY_ID.has(id as CaCountyId);
}

export function countyRecord(id: string): CountyRecord | undefined {
  return BY_ID.get(id as CaCountyId);
}

export function countyName(id: string): string {
  return countyRecord(id)?.name ?? id;
}

/** Official statewide list of county IHSS offices (fallback when a county link is unverified). */
export const IHSS_COUNTY_OFFICES_URL = COUNTY_DIRECTORY.source;
