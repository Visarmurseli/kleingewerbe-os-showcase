"use client";
import { type ReactNode, useEffect, useRef } from "react";
import { toast } from "sonner";

/**
 * Rückmeldung nach einer Aktion, die per Adresse kommt (z. B. ?gespeichert=1):
 * zeigt sie einmal als Toast und nimmt den Parameter aus der Adresse, damit Neu laden sie nicht wiederholt.
 */
export function Flash({ param, children }: { param: string; children: ReactNode }) {
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    toast.success(children);
    const url = new URL(window.location.href);
    url.searchParams.delete(param);
    window.history.replaceState(window.history.state, "", url);
  }, [param, children]);
  return null;
}
