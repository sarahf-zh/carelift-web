#!/usr/bin/env node
/**
 * Medi-Cal plan directory tools.
 *
 *   node scripts/plans.mjs checklist   # (re)generate data/plan-checklist.csv from data/plans.json
 *   node scripts/plans.mjs import      # validate data/plan-checklist.csv -> data/plans.json
 *                                      #      and data/county-contacts.csv -> data/contacts.json
 *
 * Checklist rules (import fails loudly on any violation):
 *  - One row per (county, plan). Leave plan_name empty on rows you haven't filled.
 *  - A row becomes "verified" only when phone, source_url (https, official plan or state page)
 *    and verified_on (YYYY-MM-DD) are all filled. Otherwise it is kept as "unverified" and never shown.
 *  - plan_id is optional; it is derived from plan_name when empty (e.g. "Anthem Blue Cross" -> anthem_blue_cross).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PLANS = join(ROOT, "data/plans.json");
const REGIONS = join(ROOT, "data/regions.json");
const CSV = join(ROOT, "data/plan-checklist.csv");
const CONTACTS_CSV = join(ROOT, "data/county-contacts.csv");
const CONTACTS = join(ROOT, "data/contacts.json");
const CONTACT_HEADER = ["county_id", "county_name", "contact_type", "label", "phone", "source_url", "verified_on", "verified_by", "notes"];
const CONTACT_TYPES = new Set(["home_care", "social_services", "aaa"]);
const PHONE_RE = /^(1-)?\d{3}-\d{3}-\d{4}( ext\. \d+)?$/;
const HEADER = ["county_id", "county_name", "plan_id", "plan_name", "member_services_phone", "source_url", "verified_on", "verified_by", "notes"];

const counties = JSON.parse(readFileSync(REGIONS, "utf8")).states.flatMap((s) => s.counties);
const countyIds = new Set(counties.map((c) => c.id));

function csvEscape(v = "") {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

function checklist() {
  const plans = JSON.parse(readFileSync(PLANS, "utf8"));
  const lines = [HEADER.join(",")];
  for (const c of counties) {
    const entries = plans.entries.filter((e) => e.county === c.id);
    for (const e of entries) {
      lines.push([c.id, c.name, e.planId, e.planName, e.phone ?? "", e.sourceUrl ?? "", e.verifiedOn ?? "", e.status === "verified" ? "carelift-seed" : "", ""].map(csvEscape).join(","));
    }
    // Always leave one blank row per county for the next plan to add.
    lines.push([c.id, c.name, "", "", "", "", "", "", "add a plan here"].map(csvEscape).join(","));
  }
  writeFileSync(CSV, lines.join("\n") + "\n");
  console.log(`Wrote ${CSV} (${lines.length - 1} rows)`);
}

function importContacts() {
  const [header, ...rows] = parseCsv(readFileSync(CONTACTS_CSV, "utf8"));
  if (header.join(",") !== CONTACT_HEADER.join(",")) throw new Error(`Unexpected county-contacts header. Expected:\n${CONTACT_HEADER.join(",")}`);
  const errors = [];
  const contacts = [];
  const seen = new Set();
  rows.forEach((r, i) => {
    const line = i + 2;
    const [county, , type, label, phone, sourceUrl, verifiedOn] = r.map((x) => (x ?? "").trim());
    if (!countyIds.has(county)) return errors.push(`county-contacts line ${line}: unknown county_id "${county}"`);
    if (!CONTACT_TYPES.has(type)) return errors.push(`county-contacts line ${line}: contact_type must be home_care, social_services or aaa`);
    const key = `${county}/${type}`;
    if (seen.has(key)) errors.push(`county-contacts line ${line}: duplicate ${key}`);
    seen.add(key);
    if (!phone) return; // listed but no verified number yet
    if (!PHONE_RE.test(phone)) errors.push(`county-contacts line ${line}: phone must look like 408-555-1234 or 1-800-555-1234 ext. 5`);
    if (!/^https:\/\//.test(sourceUrl)) errors.push(`county-contacts line ${line}: source_url must start with https://`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(verifiedOn)) errors.push(`county-contacts line ${line}: verified_on must be YYYY-MM-DD`);
    if (!label) errors.push(`county-contacts line ${line}: label is required`);
    contacts.push({ county, type, label, phone, sourceUrl, verifiedOn });
  });
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  const out = {
    note: "County phone contacts (home care / IHSS, county social services, Area Agency on Aging). Generated from data/county-contacts.csv by `npm run plans:import`; edit the CSV, not this file.",
    contacts,
  };
  writeFileSync(CONTACTS, JSON.stringify(out, null, 2) + "\n");
  console.log(`Imported ${contacts.length} county contacts into ${CONTACTS}.`);
}

function importCsv() {
  const [header, ...rows] = parseCsv(readFileSync(CSV, "utf8"));
  if (header.join(",") !== HEADER.join(",")) throw new Error(`Unexpected header. Expected:\n${HEADER.join(",")}`);
  const errors = [];
  const entries = [];
  const seen = new Set();
  rows.forEach((r, i) => {
    const line = i + 2;
    const [county, , planIdRaw, planName, phone, sourceUrl, verifiedOn] = r.map((x) => (x ?? "").trim());
    if (!planName) return; // unfilled placeholder row
    if (!countyIds.has(county)) return errors.push(`line ${line}: unknown county_id "${county}"`);
    const planId = planIdRaw || slug(planName);
    if (!/^[a-z0-9_]+$/.test(planId)) errors.push(`line ${line}: plan_id must be lowercase letters, digits, _`);
    const key = `${county}/${planId}`;
    if (seen.has(key)) errors.push(`line ${line}: duplicate ${key}`);
    seen.add(key);
    const anyVerification = phone || sourceUrl || verifiedOn;
    const complete = phone && sourceUrl && verifiedOn;
    if (anyVerification && !complete) errors.push(`line ${line}: fill all of member_services_phone, source_url, verified_on (or none)`);
    if (phone && !/^(1-)?\d{3}-\d{3}-\d{4}( ext\. \d+)?$/.test(phone)) errors.push(`line ${line}: phone must look like 1-800-555-1234, 408-555-1234 or 1-800-555-1234 ext. 55`);
    if (sourceUrl && !/^https:\/\//.test(sourceUrl)) errors.push(`line ${line}: source_url must start with https://`);
    if (verifiedOn && !/^\d{4}-\d{2}-\d{2}$/.test(verifiedOn)) errors.push(`line ${line}: verified_on must be YYYY-MM-DD`);
    entries.push({
      county,
      planId,
      planName,
      ...(complete ? { phone, sourceUrl, verifiedOn } : {}),
      status: complete ? "verified" : "unverified",
    });
  });
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  const plans = JSON.parse(readFileSync(PLANS, "utf8"));
  plans.entries = entries;
  plans.updatedOn = new Date().toISOString().slice(0, 10);
  writeFileSync(PLANS, JSON.stringify(plans, null, 2) + "\n");
  const v = entries.filter((e) => e.status === "verified").length;
  console.log(`Imported ${entries.length} plan entries (${v} verified) into ${PLANS}. Run npm test to validate.`);
}

const cmd = process.argv[2];
if (cmd === "checklist") checklist();
else if (cmd === "import") {
  importCsv();
  importContacts();
}
else {
  console.error("Usage: node scripts/plans.mjs <checklist|import>");
  process.exit(2);
}
