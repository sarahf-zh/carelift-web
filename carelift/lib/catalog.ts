import raw from "@/data/programs.json";
import { CatalogSchema, type Catalog, type Program } from "./schema";

/** Parsed and validated at module load; a bad catalog fails fast in tests/build. */
export const CATALOG: Catalog = CatalogSchema.parse(raw);

export type CatalogMode = "live" | "demo";

/** Records allowed to render: live mode requires reviewed records with official URLs. */
export function usablePrograms(catalog: Catalog, mode: CatalogMode): Program[] {
  return catalog.programs.filter(
    (p) =>
      mode === "demo" ||
      (p.reviewStatus === "verified" && Boolean(p.sourceUrl) && Boolean(p.actionUrl)),
  );
}

/** Flag records older than `days` for review (not proof of invalidity). */
export function staleRecords(catalog: Catalog, today: Date, days = 30): Program[] {
  const limit = days * 24 * 60 * 60 * 1000;
  return catalog.programs.filter(
    (p) => today.getTime() - new Date(`${p.verifiedOn}T00:00:00Z`).getTime() > limit,
  );
}

export function formatVerifiedDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
