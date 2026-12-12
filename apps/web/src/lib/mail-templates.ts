import { formatEuro } from "@kos/core";
import { DUNNING_LEVELS, formatDate, type InvoiceSnapshot } from "./invoices";

type Doc = { kind: string; number: string | null; issueDate: string | null; dueDate: string | null; grossCents: number; snapshot: unknown };
type Notice = { level: number; issuedOn: string; dueDate: string; openCents: number };

function signature(s: InvoiceSnapshot["seller"]) {
  return ["Mit freundlichen Grüßen", s.ownerName ?? s.name, ...(s.ownerName ? [s.name] : []), ...(s.phone ? [`Tel. ${s.phone}`] : [])].join("\n");
}

/** Betreff und Text für den Versand eines Belegs. */
export function documentMail(doc: Doc, parentNumber?: string | null): { subject: string; body: string } {
  const s = doc.snapshot as InvoiceSnapshot;
  const hello = "Sehr geehrte Damen und Herren,\n\n";
  if (doc.kind === "quote") {
    return {
      subject: `Angebot ${doc.number} – ${s.seller.name}`,
      body: `${hello}anbei erhalten Sie mein Angebot ${doc.number} über ${formatEuro(doc.grossCents)}. Es ist gültig bis zum ${formatDate(doc.dueDate)}.\n\nIch freue mich auf Ihre Rückmeldung.\n\n${signature(s.seller)}`,
    };
  }
  if (doc.kind === "cancellation") {
    return {
      subject: `Stornorechnung ${doc.number} – ${s.seller.name}`,
      body: `${hello}anbei erhalten Sie die Stornorechnung ${doc.number}${parentNumber ? ` zur Rechnung ${parentNumber}` : ""}. Die ursprüngliche Rechnung ist damit aufgehoben.\n\n${signature(s.seller)}`,
    };
  }
  return {
    subject: `Rechnung ${doc.number} – ${s.seller.name}`,
    body: `${hello}anbei erhalten Sie die Rechnung ${doc.number} vom ${formatDate(doc.issueDate)} über ${formatEuro(doc.grossCents)}. Bitte überweisen Sie den Betrag bis zum ${formatDate(doc.dueDate)} unter Angabe der Rechnungsnummer.\n\nVielen Dank für Ihren Auftrag.\n\n${signature(s.seller)}`,
  };
}

export function dunningMail(doc: Doc, n: Notice): { subject: string; body: string } {
  const s = doc.snapshot as InvoiceSnapshot;
  const name = DUNNING_LEVELS[n.level] ?? "Mahnung";
  const intro = n.level === 0
    ? `sicher ist es Ihrer Aufmerksamkeit entgangen: Die Rechnung ${doc.number} vom ${formatDate(doc.issueDate)} war am ${formatDate(doc.dueDate)} fällig und ist noch nicht vollständig bezahlt.`
    : `leider ist die Rechnung ${doc.number} vom ${formatDate(doc.issueDate)} trotz meiner bisherigen Erinnerung noch nicht vollständig bezahlt.`;
  return {
    subject: `${name} zur Rechnung ${doc.number} – ${s.seller.name}`,
    body: `Sehr geehrte Damen und Herren,\n\n${intro}\n\nOffen sind noch ${formatEuro(n.openCents)}. Bitte überweisen Sie den Betrag bis zum ${formatDate(n.dueDate)}. Die ${name} finden Sie im Anhang.\n\nSollten Sie inzwischen gezahlt haben, betrachten Sie diese Nachricht bitte als gegenstandslos.\n\n${signature(s.seller)}`,
  };
}
