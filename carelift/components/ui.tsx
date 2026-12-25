import type { ReactNode } from "react";

export const btnPrimary =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-base font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50";
export const btnSecondary =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-brand bg-white px-5 py-3 text-base font-semibold text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50";
export const btnLink =
  "inline-flex min-h-12 items-center gap-1 px-1 text-base font-semibold text-brand underline underline-offset-4 hover:text-brand-dark";
export const card = "card rounded-2xl border border-line bg-white p-5 shadow-sm";

/** CareLift logo: white heart-handshake on a teal tile (same artwork as app/icon.svg and images/applogo.png). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={className}>
      <rect width="100" height="100" rx="22" fill="#145C58" />
      <g
        transform="translate(15.5 15.5) scale(2.875)"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        <path d="M12 5 9.04 7.96a2.17 2.17 0 0 0 0 3.08c.82.82 2.13.85 3 .07l2.07-1.9a2.82 2.82 0 0 1 3.79 0l2.96 2.66" />
        <path d="m18 15-2-2" />
        <path d="m15 18-2-2" />
      </g>
    </svg>
  );
}

export function StepHeader({ step }: { step: 1 | 2 | 3 }) {
  return (
    <header className="flex items-center justify-between py-5">
      <span className="flex items-center gap-2 text-2xl font-bold text-brand">
        <LogoMark className="h-9 w-9" />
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
      Fictional example: not a real person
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
