import raw from "@/data/contacts.json";
import { z } from "zod";
import { CA_COUNTY_IDS } from "./counties";

const ContactSchema = z.strictObject({
  county: z.enum(CA_COUNTY_IDS),
  type: z.enum(["ihss", "social_services", "aaa"]),
  label: z.string().min(1),
  phone: z.string().regex(/^(1-)?\d{3}-\d{3}-\d{4}( ext\. \d+)?$/),
  sourceUrl: z.url({ protocol: /^https$/ }),
  verifiedOn: z.iso.date(),
});
export type CountyContact = z.infer<typeof ContactSchema>;
export type ContactType = CountyContact["type"];

export const CONTACTS = z.strictObject({ note: z.string(), contacts: z.array(ContactSchema) }).parse(raw).contacts;

/** Verified phone contact of a given type for a county (only verified rows are in contacts.json). */
export function contactFor(county: string, type: ContactType): CountyContact | undefined {
  return CONTACTS.find((c) => c.county === county && c.type === type);
}
