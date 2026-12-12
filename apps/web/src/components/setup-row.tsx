"use client";
import Link from "next/link";
import { type CSSProperties, useEffect, useState } from "react";
import type { SetupStep } from "@/lib/cockpit";
import { IconCheck, IconChevronRight } from "./icons";
import { Sheet } from "./sheet";

/** Merkt sich auf diesem Gerät, wie weit die Einrichtung beim letzten Besuch war. */
const SEEN = "kos-einrichtung";

/** Schmale Zeile „Einrichtung 6 von 8 · Weiter: …“ auf der Startseite; öffnet die offenen Schritte im Sheet. */
export function SetupRow({ steps }: { steps: SetupStep[] }) {
  const [open, setOpen] = useState(false);
  const [finished, setFinished] = useState<number | null>(null);
  const todo = steps.filter((s) => !s.done);
  const done = steps.length - todo.length;

  // Ist die Einrichtung seit dem letzten Besuch fertig geworden, sagt die Zeile einmal kurz Danke.
  useEffect(() => {
    const before = Number(localStorage.getItem(SEEN) ?? steps.length);
    localStorage.setItem(SEEN, String(done));
    if (done === steps.length && before < steps.length) setFinished(before);
  }, [done, steps.length]);

  if (todo.length === 0) return finished == null ? null : <SetupDone from={finished / steps.length} onGone={() => setFinished(null)} />;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
        className="card flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-shadow duration-(--dur-fast) ease-out hover:shadow-raised">
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium">Einrichtung {done} von {steps.length}</span>
          <span className="text-muted"> · Weiter: {todo[0]?.label}</span>
        </span>
        <span className="h-1 w-24 shrink-0 rounded-full bg-neutral-200 max-sm:hidden" role="progressbar" aria-label="Fortschritt der Einrichtung"
          aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}>
          <span className="block h-1 rounded-full bg-accent" style={{ width: `${(done / steps.length) * 100}%` }} />
        </span>
        <IconChevronRight width={18} height={18} className="shrink-0 text-neutral-500" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Einrichtung abschließen">
        <p className="text-sm text-muted">{done} von {steps.length} Schritten erledigt. Jeder Schritt dauert nur eine Minute.</p>
        <ul className="card mt-3 divide-y divide-line overflow-hidden">
          {steps.map((s) => (
            <li key={s.key}>
              {s.done ? (
                <p className="flex items-center gap-3 px-4 py-3 text-sm text-muted">
                  <IconCheck width={18} height={18} className="shrink-0 text-success" /> {s.label}
                </p>
              ) : (
                <Link href={s.href} onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-neutral-50">
                  <span aria-hidden className="size-[18px] shrink-0 rounded-full border-[1.5px] border-neutral-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{s.label}</span>
                    {s.hint && <span className="block text-xs text-muted">{s.hint}</span>}
                  </span>
                  <IconChevronRight width={16} height={16} className="shrink-0 text-neutral-500" />
                </Link>
              )}
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}

/**
 * Einmaliger Moment „Einrichtung fertig“: die Zeile klappt auf, der Balken füllt sich, die Zeile dankt und klappt
 * wieder zu (Konzept v3: 600 ms Bewegung, dazwischen kurz Zeit zum Lesen).
 */
export function SetupDone({ from, onGone }: { from: number; onGone: () => void }) {
  const [phase, setPhase] = useState<"in" | "shown" | "out">("in");
  useEffect(() => {
    const show = requestAnimationFrame(() => requestAnimationFrame(() => setPhase("shown")));
    const hide = setTimeout(() => setPhase("out"), 1800);
    return () => { cancelAnimationFrame(show); clearTimeout(hide); };
  }, []);
  const visible = phase === "shown";
  return (
    <div role="status" onTransitionEnd={(e) => { if (phase === "out" && e.target === e.currentTarget) onGone(); }}
      className={`grid transition-[grid-template-rows,opacity,margin] duration-(--dur-base) ease-out ${visible ? "grid-rows-[1fr] opacity-100" : "mb-0 grid-rows-[0fr] opacity-0"}`}>
      <div className="overflow-hidden">
        <p className="card flex items-center gap-3 px-4 py-3 text-sm">
          <IconCheck width={18} height={18} className="shrink-0 text-success" />
          <span className="min-w-0 flex-1 font-medium">Einrichtung fertig. Danke!</span>
          <span aria-hidden="true" className="h-1 w-24 shrink-0 rounded-full bg-neutral-200 max-sm:hidden">
            <span style={{ "--from": `${from * 100}%` } as CSSProperties}
              className="block h-1 w-full rounded-full bg-success motion-safe:animate-[fill_300ms_var(--ease-out)_120ms_both]" />
          </span>
        </p>
      </div>
    </div>
  );
}
