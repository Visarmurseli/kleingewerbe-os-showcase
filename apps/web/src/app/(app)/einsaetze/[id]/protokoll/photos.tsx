"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { IconCamera } from "@/components/icons";
import { MAX_PHOTOS, PHOTO_HINT } from "@/lib/handover-labels";
import { shrinkImage } from "@/lib/shrink-image";
import { addHandoverPhotos, readOdometerPhoto, removeHandoverPhoto } from "./actions";

/**
 * Fotos zum Protokoll: Auf dem Handy öffnet der Knopf Kamera oder Galerie, mehrere auf einmal gehen auch.
 * Jedes Foto wird im Browser verkleinert und gleich einzeln hochgeladen, damit bei schlechtem Netz nichts verloren geht.
 */
export function HandoverPhotos({ handoverId, photos, editable }: {
  handoverId: string;
  photos: { id: string; name: string }[];
  editable: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const busy = progress !== null || refreshing;

  const upload = async () => {
    const picked = [...(input.current?.files ?? [])];
    if (input.current) input.current.value = "";
    if (picked.length === 0) return;
    setError(null);
    if (photos.length + picked.length > MAX_PHOTOS) {
      setError(`Höchstens ${MAX_PHOTOS} Fotos je Protokoll. Es ist noch Platz für ${Math.max(0, MAX_PHOTOS - photos.length)}.`);
      return;
    }
    let done = 0;
    for (const [i, file] of picked.entries()) {
      setProgress(picked.length > 1 ? `Foto ${i + 1} von ${picked.length} wird hochgeladen …` : "Foto wird hochgeladen …");
      const small = await shrinkImage(file, { maxEdge: 1600, quality: 0.8, fromBytes: 300_000, fallbackName: "Foto" });
      const fd = new FormData();
      fd.append("photos", small);
      try {
        const res = await addHandoverPhotos(handoverId, fd);
        if (res.error) { setError(res.error); break; }
        done += 1;
      } catch {
        setError(`Foto ${i + 1} ließ sich nicht hochladen. Bitte die Verbindung prüfen und es noch einmal versuchen.`);
        break;
      }
    }
    setProgress(null);
    if (done > 0) startRefresh(() => router.refresh());
  };

  const remove = async (fileId: string) => {
    setError(null);
    setProgress("Foto wird entfernt …");
    try {
      const res = await removeHandoverPhoto(handoverId, fileId);
      if (res.error) setError(res.error);
    } catch {
      setError("Das Foto ließ sich nicht entfernen. Bitte noch einmal versuchen.");
    }
    setProgress(null);
    startRefresh(() => router.refresh());
  };

  return (
    <div className="space-y-3 text-sm">
      {photos.length > 0 ? (
        <ol className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {photos.map((p, i) => (
            <li key={p.id} className="relative">
              <a href={`/belege/${p.id}`} target="_blank" rel="noopener" className="block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/belege/${p.id}`} alt={`Foto ${i + 1}`} loading="lazy" className="aspect-square w-full rounded-md border border-neutral-200 bg-neutral-100 object-cover" />
              </a>
              <span className="absolute top-1 left-1 rounded bg-black/70 px-1.5 text-xs font-medium text-white">{i + 1}</span>
              {editable && (
                <button type="button" onClick={() => remove(p.id)} disabled={busy} aria-label={`Foto ${i + 1} entfernen`}
                  className="absolute top-1 right-1 flex size-7 items-center justify-center rounded-full bg-surface/90 text-base leading-none text-neutral-700 shadow hover:bg-surface disabled:opacity-50">
                  ×
                </button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted">{editable ? "Noch keine Fotos." : "Keine Fotos."}</p>
      )}
      {editable && (
        <>
          <label className={`flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-neutral-300 bg-surface p-3 focus-within:border-focus hover:border-neutral-500 ${busy ? "pointer-events-none opacity-60" : ""}`}>
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-700"><IconCamera width={22} height={22} /></span>
            <span className="min-w-0">
              <span className="block font-medium">{progress ?? (refreshing ? "Fotos werden geladen …" : "Fotos aufnehmen oder auswählen")}</span>
              <span className="block text-xs text-muted">{PHOTO_HINT}</span>
            </span>
            <input ref={input} type="file" accept="image/*" multiple onChange={upload} disabled={busy} className="sr-only" aria-label="Fotos hinzufügen" />
          </label>
          {photos.length > 0 && photos.length < 4 && !busy && (
            <p className="text-xs text-amber-700">Erst {photos.length} {photos.length === 1 ? "Foto" : "Fotos"}. Für einen Nachweis besser rundum fotografieren.</p>
          )}
        </>
      )}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

export type OdometerResult = { km: number | null; fuel: string | null; charge: number | null; source: "ki" | "text"; photo: number; note?: string };

/**
 * „Tacho fotografieren“: Das Foto kommt zu den Protokollfotos, die App liest den km-Stand ab (mit KI auch Tank oder Akku)
 * und gibt ihn ans Formular weiter.
 */
export function OdometerPhoto({ handoverId, onRead }: { handoverId: string; onRead: (r: OdometerResult) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const small = await shrinkImage(file, { maxEdge: 1600, quality: 0.85, fromBytes: 300_000, fallbackName: "Tacho" });
      const ext = small.name.match(/\.[a-z0-9]+$/i)?.[0] ?? ".jpg";
      const fd = new FormData();
      fd.append("photo", new File([small], `Tacho${ext}`, { type: small.type }));
      const r = await readOdometerPhoto(handoverId, fd);
      if ("error" in r) setError(r.error);
      else onRead(r);
    } catch {
      setError("Das Foto ließ sich nicht hochladen. Bitte die Verbindung prüfen und es noch einmal versuchen.");
    }
    setBusy(false);
    router.refresh();
  };

  return (
    <div className="text-sm">
      <label className={`btn-secondary cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
        <IconCamera width={18} height={18} />
        {busy ? "Liest den km-Stand …" : "Tacho fotografieren"}
        <input type="file" accept="image/*" capture="environment" onChange={pick} disabled={busy} className="sr-only" aria-label="Tacho fotografieren" />
      </label>
      {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
