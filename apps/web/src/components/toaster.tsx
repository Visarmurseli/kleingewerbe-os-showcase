"use client";
import { Toaster as Sonner } from "sonner";

/** Toasts (Sonner von Emil Kowalski) im Stil von Klar: weiße Fläche, große Ecken, weicher Schatten. */
export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      theme="light"
      gap={10}
      containerAriaLabel="Mitteilungen"
      // Auf dem iPhone über der Tab-Leiste (52 px)
      mobileOffset={{ bottom: "calc(64px + env(safe-area-inset-bottom))" }}
      toastOptions={{
        duration: 6000,
        style: {
          fontFamily: "inherit",
          fontSize: "0.875rem",
          color: "var(--color-fg)",
          background: "var(--color-surface-raised)",
          border: "none",
          borderRadius: "var(--radius-lg)",
          boxShadow: "var(--shadow-raised)",
        },
      }}
    />
  );
}
