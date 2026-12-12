"use client";
import { useState } from "react";
import { Sheet } from "@/components/sheet";

export function SheetDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>Sheet öffnen</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Zahlung erfassen">
        <p className="card mt-2 p-4 text-sm text-neutral-600">RE-2026-0014 · Autohaus Berger GmbH · offen 249,90 €. Am Griff nach unten ziehen, daneben tippen oder Esc schließt.</p>
      </Sheet>
    </>
  );
}
