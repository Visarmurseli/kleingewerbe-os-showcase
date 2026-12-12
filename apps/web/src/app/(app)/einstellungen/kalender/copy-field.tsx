"use client";
import { useRef, useState } from "react";

/** Link zum Kopieren. Über http (außer localhost) gibt es keine Zwischenablage-API, dann hilft das Markieren. */
export function CopyField({ value, label }: { value: string; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    ref.current?.select();
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(value);
      else document.execCommand("copy");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* Text bleibt markiert, dann von Hand kopieren */ }
  };
  return (
    <div>
      <span className="block text-sm font-medium text-neutral-600">{label}</span>
      <div className="mt-1 flex gap-2">
        <input ref={ref} readOnly value={value} onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-neutral-50 px-3 py-2 font-mono text-xs" />
        <button type="button" onClick={copy} className="btn-secondary shrink-0">{copied ? "Kopiert" : "Kopieren"}</button>
      </div>
    </div>
  );
}
