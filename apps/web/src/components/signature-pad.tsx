"use client";
import { useEffect, useRef, useState } from "react";

/** Gespeichert wird die Unterschrift 600 Pixel breit als PNG: scharf genug fürs PDF, nur wenige KB groß. */
const OUT_W = 600;

/**
 * Unterschriftsfeld für Finger, Stift oder Maus. Schreibt die Unterschrift als PNG (data:-URL) in ein verstecktes Feld.
 * Eine schon gespeicherte Unterschrift wird angezeigt und lässt sich durch eine neue ersetzen.
 */
export function SignaturePad({ name, label, initial, error, onChange }: {
  name: string;
  label: string;
  initial?: string | null;
  error?: string;
  onChange?: (value: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [value, setValue] = useState(initial ?? "");
  const [editing, setEditing] = useState(!initial);

  const update = (v: string) => {
    setValue(v);
    onChange?.(v);
  };

  // Zeichenfläche an die Pixeldichte anpassen, sonst wirkt die Linie auf dem Handy unscharf.
  // Steht das Feld beim Laden noch verborgen (Schritt im Protokoll), passiert das beim ersten Strich.
  const sized = useRef(false);
  const setup = (c: HTMLCanvasElement) => {
    const ratio = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    sized.current = rect.width > 0;
    if (!rect.width) return;
    c.width = Math.round(rect.width * ratio);
    c.height = Math.round(rect.height * ratio);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = "#111827";
  };
  useEffect(() => {
    if (editing && canvas.current) setup(canvas.current);
  }, [editing]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (!sized.current) setup(e.currentTarget);
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
    const ctx = e.currentTarget.getContext("2d");
    if (ctx && last.current) {
      // Ein Tipp ohne Bewegung ergibt einen Punkt
      ctx.beginPath();
      ctx.arc(last.current.x, last.current.y, 1.1, 0, Math.PI * 2);
      ctx.fillStyle = "#111827";
      ctx.fill();
    }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };
  const onUp = () => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    const c = canvas.current;
    if (!c) return;
    const out = document.createElement("canvas");
    out.width = OUT_W;
    out.height = Math.max(1, Math.round((OUT_W * c.height) / c.width));
    out.getContext("2d")?.drawImage(c, 0, 0, out.width, out.height);
    update(out.toDataURL("image/png"));
  };

  const clear = () => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (c && ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.restore();
    }
    update("");
  };

  return (
    <div className="text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-neutral-700">{label}</span>
        {editing ? (
          <button type="button" onClick={clear} className="text-xs text-muted underline hover:text-neutral-900">Löschen</button>
        ) : (
          <button type="button" onClick={() => { setEditing(true); update(""); }} className="text-xs text-muted underline hover:text-neutral-900">
            Neu unterschreiben
          </button>
        )}
      </div>
      {editing ? (
        <canvas
          ref={canvas}
          role="img"
          aria-label={`${label}: hier mit dem Finger oder der Maus unterschreiben`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          className={`mt-1 block h-36 w-full touch-none rounded-md border bg-white ${error ? "border-red-500 ring-1 ring-red-500" : "border-neutral-300"}`}
          style={{ backgroundImage: "linear-gradient(to top, transparent 27px, #d4d4d4 27px, #d4d4d4 28px, transparent 28px)" }}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt={label} className="mt-1 block h-36 w-full rounded-md border border-neutral-300 bg-white object-contain" />
      )}
      <input type="hidden" name={name} value={value} />
      {error && <span data-field-error className="mt-1 block text-xs text-red-600">{error}</span>}
    </div>
  );
}
