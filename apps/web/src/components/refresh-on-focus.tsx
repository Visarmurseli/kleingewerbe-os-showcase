"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Lädt die Seite frisch, sobald die App wieder in den Vordergrund kommt. In der Home-Bildschirm-App gibt es kein
 * Neuladen per Ziehen; so stimmen Heute und Start auch nach Stunden im Hintergrund.
 */
export function RefreshOnFocus() {
  const router = useRouter();
  useEffect(() => {
    let hiddenAt = 0;
    const onChange = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      // Kurz weggeschaut (z. B. Navi geöffnet und zurück): nicht neu laden, erst nach einer halben Minute
      else if (hiddenAt && Date.now() - hiddenAt > 30_000) router.refresh();
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [router]);
  return null;
}
