import { formatVerifiedDate } from "./catalog";
import { STATUS_LABELS, type Plan } from "./match";
import { NEED_SHORT_LABELS, type Catalog, type Profile } from "./schema";
import { supportedStatesText } from "./regions";
import { DISCLAIMER } from "./safety";

export type ReportOptions = {
  date: Date;
  fictional: boolean;
  basis: "ai" | "manual" | "demo";
};

/**
 * Plain-text care plan for copy/print. Never includes the raw story,
 * personal identifiers or the internal score.
 */
export function buildPlanText(
  profile: Profile,
  plan: Plan,
  catalog: Catalog,
  opts: ReportOptions,
): string {
  const lines: string[] = [];
  lines.push("CareLift AI - Care plan");
  lines.push(
    `Date: ${opts.date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`,
  );
  if (opts.fictional) lines.push("FICTIONAL EXAMPLE - not a real person");
  lines.push(
    opts.basis === "ai"
      ? plan.kind === "results" && plan.rankedBy === "ai"
        ? "Based on your description and answers. AI read the description and ranked these programs from a reviewed list; links and phone numbers come from official sources."
        : "Based on your description and answers (AI helped read the description; matching uses fixed rules)."
      : opts.basis === "demo"
        ? plan.kind === "results" && plan.rankedBy === "ai"
          ? "Based on a prepared fictional example; AI ranked these programs from a reviewed list."
          : "Based on a prepared fictional example and your answers."
        : "Based on your answers.",
  );
  lines.push("");
  lines.push(
    `Selected needs: ${profile.needs.map((n) => NEED_SHORT_LABELS[n]).join(", ") || "none"}`,
  );
  lines.push("");

  if (plan.kind === "results") {
    if (plan.matches.length === 0) {
      lines.push("No current program matches based on these answers.");
    }
    plan.matches.forEach((m, i) => {
      const program = catalog.programs.find((p) => p.id === m.programId);
      if (!program) return;
      lines.push(`${i + 1}. ${i === 0 ? "[Start here] " : ""}${program.title} - ${program.name}`);
      lines.push(`   Status: ${STATUS_LABELS[m.status]}`);
      lines.push(`   Why: ${m.why}`);
      lines.push("   Still to confirm:");
      m.unknownFactors.forEach((f) => lines.push(`   - ${f}`));
      lines.push(`   Next step: ${m.nextAction}`);
      if (m.tip) lines.push(`   Tip: ${m.tip}`);
      if (m.action.phone) lines.push(`   Phone: ${m.action.phone}${m.action.phoneLabel ? ` (${m.action.phoneLabel})` : ""}`);
      lines.push(`   Action link: ${m.action.url}`);
      lines.push(`   Official source: ${program.sourceUrl} (checked ${formatVerifiedDate(program.verifiedOn)})`);
      m.notes.forEach((n) => lines.push(`   Note: ${n.text}${n.url ? ` ${n.url}` : ""}`));
      lines.push("");
    });
    if (plan.conditional.length > 0) {
      lines.push("Conditional guidance:");
      plan.conditional.forEach((c) => lines.push(`- ${c.title}: ${c.text} ${c.url}`));
      lines.push("");
    }
    if (plan.humanHelp) {
      lines.push("Need a person to help?");
      plan.humanHelp.referrals.forEach((r) => lines.push(`- ${r.name}: ${r.url}${r.phone ? ` (${r.phone})` : ""}`));
      lines.push("");
    }
  } else if (plan.kind === "out_of_scope" || plan.kind === "county_unknown") {
    lines.push(
      plan.kind === "out_of_scope"
        ? `This prototype covers ${supportedStatesText()}. National resources for finding local help:`
        : plan.reason === "not_covered"
          ? "This county isn't covered yet. Statewide official resources:"
          : "County not confirmed. Official resources (confirm county for local matching):",
    );
    if (plan.kind === "out_of_scope" || (plan.kind === "county_unknown" && !plan.state)) {
      plan.national.forEach((r) => lines.push(`- ${r.name}: ${r.url}${r.phone ? ` (${r.phone})` : ""}`));
    } else {
      plan.stateResources.forEach((r) => lines.push(`- ${r.title}: ${r.url}`));
    }
    lines.push("");
  }

  lines.push(DISCLAIMER);
  return lines.join("\n");
}
