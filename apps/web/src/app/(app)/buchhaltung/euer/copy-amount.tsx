"use client";
import { useState } from "react";

/** Betrag zum Übertragen nach ELSTER: Tippen kopiert ihn (ohne Tausenderpunkt). Ohne Zwischenablage (http übers Handy) bleibt Abtippen. */
export function CopyAmount({ value, display }: { value: string; display: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(value);
      else {
        const t = document.createElement("textarea");
        t.value = value;
        document.body.appendChild(t);
        t.select();
        document.execCommand("copy");
        t.remove();
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* dann eben abtippen */ }
  };
  return (
    <button type="button" onClick={copy} title="Betrag kopieren" aria-label={`${display} kopieren`}
      className="rounded-md border border-neutral-300 px-2.5 py-1 text-right font-medium tabular-nums hover:bg-neutral-50">
      {copied ? "Kopiert" : display}
    </button>
  );
}
