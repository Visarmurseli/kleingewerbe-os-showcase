import { formatEuro, utcToLocal } from "@kos/core";
import type { documents, dunningNotices, payments, sentEmails } from "@kos/db/schema";
import { type TimelineItem, timelineOrder } from "@/components/timeline";
import { DUNNING_LEVELS, formatDate } from "./invoices";

type Doc = typeof documents.$inferSelect;

/**
 * Verlauf einer Rechnung oder eines Angebots aus dem, was ohnehin gespeichert ist:
 * angelegt, festgeschrieben, E-Mails, Mahnstufen, Zahlungen, Storno, Fälligkeit.
 */
export function documentHistory({ doc, pays, mails, notices, related, today }: {
  doc: Doc;
  pays: (typeof payments.$inferSelect)[];
  mails: (typeof sentEmails.$inferSelect)[];
  notices: (typeof dunningNotices.$inferSelect)[];
  /** Dokumente, die auf dieses verweisen: Stornorechnung, Rechnung aus dem Angebot */
  related: { id: string; number: string | null; kind: Doc["kind"]; createdAt: Date }[];
  today: string;
}): TimelineItem[] {
  const isQuote = doc.kind === "quote";
  const noun = isQuote ? "Angebot" : doc.kind === "cancellation" ? "Stornorechnung" : "Rechnung";
  const items: TimelineItem[] = [{ key: "angelegt", ...utcToLocal(doc.createdAt), title: `${noun} angelegt` }];
  if (doc.finalizedAt) {
    items.push({ key: "fest", ...utcToLocal(doc.finalizedAt), title: `Festgeschrieben als ${doc.number}`, detail: "Ab jetzt nicht mehr änderbar" });
  }
  for (const m of mails) {
    items.push({ key: m.id, ...utcToLocal(m.sentAt), title: `Per E-Mail an ${m.toAddress}`, detail: m.attachments.join(", ") });
  }
  for (const n of notices) {
    items.push({
      key: n.id, date: n.issuedOn, time: utcToLocal(n.createdAt).time, tone: "warning",
      title: `${DUNNING_LEVELS[n.level]} erstellt`,
      detail: <>Neue Frist bis {formatDate(n.dueDate)} · <a href={`/rechnungen/${doc.id}/mahnung/${n.id}`} target="_blank" rel="noopener" className="link">PDF</a></>,
    });
  }
  let paid = 0;
  pays.forEach((p, i) => {
    paid += p.amountCents;
    const full = doc.status === "paid" && i === pays.length - 1;
    items.push({
      key: p.id, date: p.paidOn, tone: full ? "success" : "neutral",
      title: `Zahlung über ${formatEuro(p.amountCents)}${p.bankTransactionId ? " per Bank" : ""}`,
      detail: [p.note, full ? "Vollständig bezahlt" : doc.grossCents > paid ? `Noch offen ${formatEuro(doc.grossCents - paid)}` : null].filter(Boolean).join(" · ") || undefined,
    });
  });
  for (const r of related) {
    items.push({
      key: r.id, ...utcToLocal(r.createdAt),
      title: r.kind === "cancellation" ? `Storniert durch ${r.number ?? "Stornorechnung"}` : `Angenommen, ${r.number ? `Rechnung ${r.number}` : "Rechnungsentwurf"} erstellt`,
      tone: r.kind === "cancellation" ? "neutral" : "success",
    });
  }
  if (isQuote && related.length === 0 && (doc.status === "accepted" || doc.status === "declined")) {
    items.push({ key: "entschieden", ...utcToLocal(doc.updatedAt), title: doc.status === "accepted" ? "Angenommen" : "Abgelehnt", tone: doc.status === "accepted" ? "success" : "neutral" });
  }
  // Was noch bevorsteht: Fälligkeit der Rechnung oder Gültigkeit des Angebots
  if ((doc.status === "finalized" || doc.status === "sent") && doc.dueDate) {
    const past = doc.dueDate < today;
    items.push(isQuote
      ? { key: "frist", date: doc.dueDate, title: past ? "Abgelaufen" : "Gültig bis hier", tone: past ? "warning" : undefined, upcoming: !past }
      : { key: "frist", date: doc.dueDate, title: past ? "Fällig, noch nicht bezahlt" : "Fällig", tone: past ? "danger" : undefined, upcoming: !past });
  }
  return items.sort(timelineOrder);
}
