"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Tasten im Belegeingang, wenn gerade kein Eingabefeld den Fokus hat: Enter übernimmt den Beleg als Ausgabe,
 * Entf verwirft ihn, ↑ ↓ springen zum vorigen oder nächsten (auch nach einem Klick in die Liste).
 */
export function InboxKeys({ prev, next }: { prev: string | null; next: string | null }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest("input, textarea, select, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
      const go = e.key === "ArrowDown" ? next : e.key === "ArrowUp" ? prev : null;
      if (go) {
        e.preventDefault();
        router.push(go, { scroll: false });
      } else if (e.key === "Delete") {
        e.preventDefault();
        document.querySelector<HTMLFormElement>("form#verwerfen")?.requestSubmit();
      } else if (e.key === "Enter" && !t?.closest("a, button, summary")) {
        e.preventDefault();
        document.querySelector<HTMLFormElement>("[data-beleg-form] form")?.requestSubmit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, next, router]);
  return null;
}
