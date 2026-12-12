"use client";
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { takeReceipt } from "@/lib/pending-receipt";
import { shrinkImage } from "@/lib/shrink-image";
import { IconCamera } from "./icons";

const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`);

/**
 * Großes Feld für den Beleg: Auf dem Handy öffnet es Kamera oder Fotos, am PC die Dateiauswahl.
 * Zeigt eine Vorschau und verkleinert Fotos. onBusy meldet, solange noch verkleinert wird; onPicked liefert die fertige Datei.
 * large: das Foto groß über dem Feld, zum Prüfen der Werte. takePending: ein Foto aus „Beleg fotografieren“ (Tab-Leiste) übernehmen.
 * pickerRef: öffnet die Auswahl von außen, z. B. „Noch einen Beleg“ im Toast.
 */
export function ReceiptPicker({ name = "file", label, error, onBusy, onPicked, large, takePending, pickerRef }: {
  name?: string; label: string; error?: string; onBusy?: (busy: boolean) => void; onPicked?: (file: File) => void;
  large?: boolean; takePending?: boolean; pickerRef?: Ref<{ open: () => void }>;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useImperativeHandle(pickerRef, () => ({ open: () => ref.current?.click() }), []);
  const [picked, setPicked] = useState<{ name: string; bytes: number; original: number; preview: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => { if (picked?.preview) URL.revokeObjectURL(picked.preview); }, [picked]);
  useEffect(() => {
    const file = takePending ? takeReceipt() : null;
    if (!file || !ref.current) return;
    try {
      const dt = new DataTransfer();
      dt.items.add(file);
      ref.current.files = dt.files;
      void onChange();
    } catch { /* sehr alter Browser: Foto bitte noch einmal wählen */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [takePending]);

  const onChange = async () => {
    const input = ref.current;
    const file = input?.files?.[0];
    if (!input || !file) { setPicked(null); return; }
    setBusy(true); onBusy?.(true);
    const small = await shrinkImage(file);
    if (small !== file) {
      try {
        const dt = new DataTransfer();
        dt.items.add(small);
        input.files = dt.files;
      } catch { /* sehr alter Browser: dann eben das Original */ }
    }
    const final = input.files?.[0] ?? file;
    const preview = final.type.startsWith("image/") && !/hei[cf]/i.test(final.type) ? URL.createObjectURL(final) : null;
    setPicked({ name: final.name, bytes: final.size, original: file.size, preview });
    setBusy(false); onBusy?.(false);
    onPicked?.(final);
  };

  return (
    <div>
      {large && picked?.preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picked.preview} alt="Gewählter Beleg" className="mb-3 max-h-[45vh] w-full rounded-lg bg-neutral-100 object-contain" />
      )}
      <label className={`flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed bg-surface p-4 text-sm focus-within:border-focus hover:border-neutral-500 ${error ? "border-red-400" : "border-neutral-300"}`}>
        {picked?.preview && !large ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picked.preview} alt="" className="size-14 shrink-0 rounded border border-neutral-200 object-cover" />
        ) : (
          <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-700"><IconCamera width={26} height={26} /></span>
        )}
        <span className="min-w-0">
          <span className="block font-medium">{picked ? (busy ? "Foto wird verkleinert …" : "Anderen Beleg wählen") : label}</span>
          {picked ? (
            <span className="block truncate text-xs text-muted">
              {picked.name} · {size(picked.bytes)}{picked.bytes < picked.original ? ` (verkleinert von ${size(picked.original)})` : ""}
            </span>
          ) : (
            <span className="block text-xs text-muted">Foto, PDF oder E-Rechnung (XML). Auf dem Handy auch direkt mit der Kamera.</span>
          )}
        </span>
        <input ref={ref} type="file" name={name} accept="image/*,application/pdf,.xml,text/xml,application/xml" onChange={onChange}
          aria-invalid={error ? true : undefined} className="sr-only" />
      </label>
      {error && <span data-field-error className="mt-1 block text-xs text-red-600">{error}</span>}
    </div>
  );
}
