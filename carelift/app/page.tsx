import CareWizard from "@/components/CareWizard";
import { supportedStatesText } from "@/lib/regions";
import { EMERGENCY_NOTICE } from "@/lib/safety";

/** Server shell: static chrome around the client-side wizard. */
export default function Home() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[640px] flex-col px-5 pb-8">
      <main className="flex-1">
        <CareWizard />
      </main>
      <footer className="mt-10 border-t border-line pt-4 text-sm text-muted">
        <p>
          <strong className="text-ink">{EMERGENCY_NOTICE}</strong>
        </p>
        <p className="mt-2">
          CareLift is a prototype for selected counties in {supportedStatesText()}. It does not give medical or
          legal advice, submit applications or guarantee coverage. No account; nothing you enter is
          saved by CareLift.
        </p>
      </footer>
    </div>
  );
}
