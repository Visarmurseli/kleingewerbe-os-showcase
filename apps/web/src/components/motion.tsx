import type { CSSProperties, ReactNode } from "react";

/**
 * Bewegung beim Seitenwechsel (Konzept v3, C4). Links geben mit `transitionTypes` an, welche Art Wechsel es ist;
 * app/(app)/layout.tsx blendet dann den Inhalt über (CSS in globals.css). Wechsel ohne Typ (Speichern, Filter,
 * Bereich in der Seitenleiste) bewegen sich nicht.
 */
export const FORWARD = ["nav-forward"];
export const BACK = ["nav-back"];
export const TAB = ["tab"];

/**
 * Dasselbe Ding auf zwei Seiten, z. B. Nummer und Betrag einer Rechnung in der Liste und im Titel der Detailseite:
 * Beim Wechsel wandert es an seinen neuen Platz. `name` muss auf beiden Seiten gleich und auf einer Seite einmalig sein.
 * `at` setzt den Namen nur ab 1024 px (Tabelle) bzw. nur darunter (Liste fürs iPhone), weil beide Fassungen im HTML stehen.
 */
export function Morph({ name, at, className = "", children }: { name?: string; at?: "lg" | "mobile"; className?: string; children: ReactNode }) {
  if (!name) return children;
  // Der Name gilt nur während eines Wechsels Liste ↔ Detail (globals.css), sonst nimmt das Element an keinem Übergang teil.
  return (
    <span data-morph={at ?? ""} style={{ "--vt": name } as CSSProperties} className={`inline-block ${className}`}>
      {children}
    </span>
  );
}

/** Name für Morph aus einer Id (UUID): Buchstaben, Ziffern und Bindestriche sind als CSS-Name erlaubt. */
export const morphName = (kind: string, id: string) => `${kind}-${id.replace(/[^a-zA-Z0-9-]/g, "")}`;

/** Nummer und Betrag eines festgeschriebenen Dokuments (Entwürfe haben noch keinen Titel mit Betrag). */
export const docMorph = (doc: { id: string; number: string | null }) =>
  doc.number ? { nr: morphName("nr", doc.id), betrag: morphName("betrag", doc.id) } : { nr: undefined, betrag: undefined };
