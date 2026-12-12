"use client";
import { type PointerEvent, type ReactNode, useEffect, useRef } from "react";

/**
 * Sheet von unten (iPhone) auf dem nativen <dialog>: Fokus bleibt im Sheet, Esc und Tippen daneben schließen.
 * Am Griff nach unten ziehen schließt es ebenfalls. Bewegung mit der Kurve ease-drawer (wie Vaul) in --dur-sheet.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { y: e.clientY, t: e.timeStamp, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (ref.current) ref.current.style.transition = "none";
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !ref.current) return;
    // Nach oben nur zäh, nach unten frei
    const dy = e.clientY - drag.current.y;
    drag.current.dy = dy;
    ref.current.style.translate = `0 ${dy > 0 ? dy : dy / 6}px`;
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    drag.current = null;
    if (!g || !ref.current) return;
    ref.current.style.transition = "";
    ref.current.style.translate = "";
    const speed = g.dy / Math.max(1, e.timeStamp - g.t);
    if (g.dy > 90 || speed > 0.5) onClose();
  };

  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="inset-x-0 bottom-0 mx-0 mb-0 mt-auto max-h-[88dvh] w-full max-w-none md:mx-auto md:max-w-lg translate-y-full overflow-y-auto overscroll-contain rounded-t-[22px] bg-canvas p-0 text-fg shadow-raised transition-[translate,overlay,display] transition-discrete duration-(--dur-sheet) not-open:duration-240 ease-drawer open:translate-y-0 starting:open:translate-y-full backdrop:bg-black/0 backdrop:transition-[background-color,overlay,display] backdrop:transition-discrete backdrop:duration-(--dur-sheet) not-open:backdrop:duration-240 open:backdrop:bg-black/30 starting:open:backdrop:bg-black/0">
      <div className="px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="-mx-4 cursor-grab touch-none px-4 pb-2 pt-2 active:cursor-grabbing" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <span aria-hidden="true" className="mx-auto block h-[5px] w-9 rounded-full bg-neutral-300" />
          <h2 className="mt-3 text-[1.0625rem] font-semibold">{title}</h2>
        </div>
        {children}
      </div>
    </dialog>
  );
}
