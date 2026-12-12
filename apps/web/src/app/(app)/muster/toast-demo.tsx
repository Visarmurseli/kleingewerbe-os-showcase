"use client";
import { useState } from "react";
import { toast } from "sonner";
import { SetupDone } from "@/components/setup-row";

export function ToastDemo() {
  const [done, setDone] = useState(0);
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-secondary" onClick={() => toast.success("Einnahme gespeichert.")}>Toast: Erfolg</button>
      <button type="button" className="btn-secondary" onClick={() => toast.error("Die E-Mail konnte nicht verschickt werden.")}>Toast: Fehler</button>
      <button type="button" className="btn-secondary" onClick={() => setDone((n) => n + 1)}>Einrichtung fertig</button>
      {done > 0 && <div className="basis-full"><SetupDone key={done} from={0.75} onGone={() => setDone(0)} /></div>}
    </div>
  );
}
