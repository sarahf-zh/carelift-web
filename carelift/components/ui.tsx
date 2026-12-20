import { HeartHandshake } from "lucide-react";
import type { ReactNode } from "react";

export const btnPrimary =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-base font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50";
export const btnSecondary =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-brand bg-white px-5 py-3 text-base font-semibold text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50";
export const btnLink =
  "inline-flex min-h-12 items-center gap-1 px-1 text-base font-semibold text-brand underline underline-offset-4 hover:text-brand-dark";
export const card = "card rounded-2xl border border-line bg-white p-5 shadow-sm";

export function StepHeader({ step }: { step: 1 | 2 | 3 }) {
  return (
    <header className="flex items-center justify-between py-5">
      <span className="flex items-center gap-2 text-2xl font-bold text-brand">
        <HeartHandshake aria-hidden="true" className="h-9 w-9" />
        CareLift AI
      </span>
      <span className="rounded-full bg-brand-soft px-3 py-1 text-sm font-semibold text-brand">
        {step} of 3
      </span>
    </header>
  );
}

export function FictionalBadge() {
  return (
    <p className="mb-4 inline-block rounded-lg border-2 border-dashed border-amber-600 bg-amber-50 px-3 py-1 text-sm font-bold text-amber-900">
      Fictional example: not a real person and not live AI output
    </p>
  );
}

export function ExternalLink({
  href,
  children,
  className = "",
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`print-url break-words text-brand underline underline-offset-4 ${className}`}
    >
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
