import { formatDate } from "./invoices";

/** Anzeige der Aufbewahrungsfrist einer Unterlage. */
export function retentionText(r: { retainUntil: string | null; keepForever: boolean }, today: string) {
  if (r.keepForever) return { text: "dauerhaft aufbewahren", tone: "text-muted" };
  if (!r.retainUntil) return { text: "keine Aufbewahrungsfrist", tone: "text-muted" };
  if (r.retainUntil < today) return { text: `Frist abgelaufen am ${formatDate(r.retainUntil)}, darf vernichtet werden`, tone: "text-amber-700" };
  return { text: `aufbewahren bis ${formatDate(r.retainUntil)}`, tone: "text-muted" };
}
