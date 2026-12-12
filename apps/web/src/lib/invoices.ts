import { calculateInvoice, type OutgoingEInvoice, type VatRate } from "@kos/core";
import { and, asc, eq, inArray, sql } from "@kos/db";
import { addresses, customers, documentLines, documents, expenses, jobs, organizations, payments } from "@kos/db/schema";
import { db } from "./db";
import { formatDate } from "./format-date";

type Org = typeof organizations.$inferSelect;
type Customer = typeof customers.$inferSelect;
type Address = typeof addresses.$inferSelect;
type Job = typeof jobs.$inferSelect;
type Expense = typeof expenses.$inferSelect;

/** Absender und Empfänger, wie sie beim Festschreiben auf der Rechnung standen. */
export type InvoiceSnapshot = {
  seller: {
    name: string;
    ownerName: string | null;
    street: string | null;
    postalCode: string | null;
    city: string | null;
    email: string | null;
    phone: string | null;
    website: string | null;
    taxNumber: string | null;
    vatId: string | null;
    bankName: string | null;
    iban: string | null;
    bic: string | null;
  };
  buyer: {
    name: string;
    customerNumber: string | null;
    street: string | null;
    postalCode: string | null;
    city: string | null;
    country: string | null;
    vatId: string | null;
  };
  notes: string[];
  paymentTermDays: number;
  /** Bei Stornorechnungen: Nummer und Datum der stornierten Rechnung. */
  cancels?: { number: string; issueDate: string | null };
};

export const QUOTE_VALID_DAYS = 30;
export const DUNNING_LEVELS = ["Zahlungserinnerung", "1. Mahnung", "2. Mahnung", "Letzte Mahnung"] as const;
export const DUNNING_DAYS = 10;

export const QUOTE_STATUS_LABEL: Record<string, string> = {
  draft: "Entwurf",
  finalized: "Offen",
  sent: "Versendet",
  accepted: "Angenommen",
  declined: "Abgelehnt",
};

export const DOC_STATUS_LABEL: Record<string, string> = {
  draft: "Entwurf",
  finalized: "Offen",
  sent: "Versendet",
  paid: "Bezahlt",
  cancelled: "Storniert",
};

export function sellerSnapshot(o: Org): InvoiceSnapshot["seller"] {
  return {
    name: o.name, ownerName: o.ownerName, street: o.street, postalCode: o.postalCode, city: o.city,
    email: o.email, phone: o.phone, website: o.website, taxNumber: o.taxNumber, vatId: o.vatId,
    bankName: o.bankName, iban: o.iban, bic: o.bic,
  };
}

export function buyerSnapshot(c: Customer, a: Address | null | undefined): InvoiceSnapshot["buyer"] {
  return {
    name: c.name, customerNumber: c.customerNumber, street: a?.street ?? null, postalCode: a?.postalCode ?? null,
    city: a?.city ?? null, country: a?.country ?? null, vatId: c.vatId,
  };
}

/** Rechnungsadresse eines Kunden: erste Rechnungsadresse, sonst erste Adresse überhaupt. */
export async function billingAddress(organizationId: string, customerId: string) {
  const rows = await db
    .select()
    .from(addresses)
    .where(and(eq(addresses.organizationId, organizationId), eq(addresses.customerId, customerId)))
    .orderBy(sql`case when ${addresses.kind} = 'billing' then 0 else 1 end`, asc(addresses.createdAt));
  return rows[0] ?? null;
}

export { formatDate };

/** Positionstext aus einem Einsatz, z. B. "Überführung VW Golf" plus Datum, Kennzeichen und Strecke. */
export function jobLineDescription(j: Pick<Job, "description" | "date" | "licensePlate" | "fromLocation" | "toLocation">): string {
  const route = j.fromLocation && j.toLocation ? `${j.fromLocation} – ${j.toLocation}` : j.fromLocation || j.toLocation;
  const details = [formatDate(j.date), j.licensePlate, route].filter(Boolean).join(" · ");
  return details ? `${j.description}\n${details}` : j.description;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Einsätze eines Kunden, die abgerechnet werden können und auf keinem anderen Entwurf stehen. */
export async function openJobsForCustomer(organizationId: string, customerId: string, exceptDocumentId?: string, conn: Tx | typeof db = db) {
  const rows = await conn
    .select()
    .from(jobs)
    .where(and(
      eq(jobs.organizationId, organizationId),
      eq(jobs.customerId, customerId),
      eq(jobs.status, "done"),
      sql`not exists (
        select 1 from ${documentLines} dl join ${documents} d on d.id = dl.document_id
        where dl.job_id = ${jobs.id} and d.status = 'draft'
        ${exceptDocumentId ? sql`and d.id <> ${exceptDocumentId}` : sql``}
      )`,
    ))
    .orderBy(asc(jobs.date), asc(jobs.createdAt));
  return rows;
}

/**
 * Positionstext für eine weiterberechnete Ausgabe, z. B.
 * "Rückfahrt Berlin → Ludwigsburg nach Überführung LB-AB 123" plus Händler und Belegdatum.
 * Ohne Beschreibung steht der Händler oben.
 */
export function expenseLineDescription(e: Pick<Expense, "description" | "supplier" | "date" | "supplierReference">): string {
  const title = e.description?.trim();
  const details = [title ? e.supplier : null, `Beleg vom ${formatDate(e.date)}`, e.supplierReference ? `Nr. ${e.supplierReference}` : null].filter(Boolean).join(" · ");
  return `${title || e.supplier}\n${details}`;
}

/**
 * Betrag, der für eine Auslage in Rechnung gestellt wird: Kleinunternehmer geben den bezahlten Bruttobetrag weiter,
 * bei Regelbesteuerung zählt der Nettobetrag (die Vorsteuer holt man sich zurück) und es kommen 19 % darauf.
 */
export function expenseBillCents(e: Pick<Expense, "grossCents" | "netCents">, taxMode: "kleinunternehmer" | "regel"): number {
  return taxMode === "kleinunternehmer" ? e.grossCents : e.netCents;
}

/** Rechnungsposition für eine weiterberechnete Ausgabe: einmal der Betrag laut Beleg. */
export function expenseLine(e: Pick<Expense, "id" | "description" | "supplier" | "date" | "supplierReference" | "grossCents" | "netCents">, taxMode: "kleinunternehmer" | "regel") {
  return { expenseId: e.id, description: expenseLineDescription(e), quantity: 1, unit: "Stk", unitPriceNetCents: expenseBillCents(e, taxMode) };
}

/**
 * Ausgaben zu Einsätzen (Rückfahrt-Tickets und andere Auslagen), die nicht storniert sind und auf keiner anderen
 * Rechnung stehen. Auslagen folgen ihrem Einsatz: Ist der Einsatz abgerechnet, wird die Auslage nicht mehr vorgeschlagen.
 */
export async function openExpensesForJobs(organizationId: string, jobIds: string[], exceptDocumentId?: string, conn: Tx | typeof db = db) {
  if (jobIds.length === 0) return [];
  return conn
    .select()
    .from(expenses)
    .where(and(
      eq(expenses.organizationId, organizationId),
      inArray(expenses.jobId, jobIds),
      sql`${expenses.cancelledAt} is null`,
      sql`not exists (
        select 1 from ${documentLines} dl join ${documents} d on d.id = dl.document_id
        where dl.expense_id = ${expenses.id} and d.status <> 'cancelled'
        ${exceptDocumentId ? sql`and d.id <> ${exceptDocumentId}` : sql``}
      )`,
    ))
    .orderBy(asc(expenses.date), asc(expenses.createdAt));
}

/** Auslagen zu den Einsätzen eines Kunden, die auf diesen Entwurf (oder einen neuen) können. */
export async function openExpensesForCustomer(organizationId: string, customerId: string, exceptDocumentId?: string, conn: Tx | typeof db = db) {
  const open = await openJobsForCustomer(organizationId, customerId, exceptDocumentId, conn);
  return openExpensesForJobs(organizationId, open.map((j) => j.id), exceptDocumentId, conn);
}

/** Berechnet Positions- und Belegsummen neu und speichert sie. */
export async function recalc(tx: Tx, documentId: string, taxMode: "kleinunternehmer" | "regel") {
  const lines = await tx.select().from(documentLines).where(eq(documentLines.documentId, documentId));
  const totals = calculateInvoice(
    lines.map((l) => ({ description: l.description, quantity: l.quantity, unit: l.unit, unitPriceNet: l.unitPriceNetCents, vatRate: l.vatRate as VatRate })),
    taxMode,
  );
  for (const [i, l] of lines.entries()) {
    const t = totals.lines[i]!;
    if (l.lineNetCents !== t.lineNet || l.vatRate !== t.vatRate) {
      await tx.update(documentLines).set({ lineNetCents: t.lineNet, vatRate: t.vatRate }).where(eq(documentLines.id, l.id));
    }
  }
  await tx.update(documents).set({ netCents: totals.net, vatCents: totals.vat, grossCents: totals.gross, taxMode, updatedAt: new Date() })
    .where(eq(documents.id, documentId));
  return totals;
}

/**
 * Steht der Einsatz einer weiterberechneten Ausgabe schon in einem Rechnungsentwurf (Rechnung erstellt, Ticket erst danach
 * erfasst), kommt die Ausgabe dort gleich als Position unter den Einsatz. Gibt die Id des Entwurfs zurück.
 */
export async function addExpenseToDraft(tx: Tx, organizationId: string, e: Expense, taxMode: "kleinunternehmer" | "regel") {
  if (!e.jobId || !e.rebill || e.cancelledAt) return null;
  const [draft] = await tx.select({ id: documents.id }).from(documentLines)
    .innerJoin(documents, eq(documents.id, documentLines.documentId))
    .where(and(eq(documentLines.jobId, e.jobId), eq(documents.organizationId, organizationId), eq(documents.kind, "invoice"), eq(documents.status, "draft")))
    .limit(1);
  if (!draft) return null;
  // Sperren; wurde der Entwurf inzwischen festgeschrieben, bleibt die Ausgabe offen
  const [locked] = await tx.select({ id: documents.id }).from(documents)
    .where(and(eq(documents.id, draft.id), eq(documents.status, "draft"))).for("update");
  if (!locked) return null;
  const [elsewhere] = await tx.select({ id: documentLines.id }).from(documentLines)
    .innerJoin(documents, eq(documents.id, documentLines.documentId))
    .where(and(eq(documentLines.expenseId, e.id), sql`${documents.status} <> 'cancelled'`)).limit(1);
  if (elsewhere) return null;
  // Hinter den Einsatz und die Ausgaben, die schon unter ihm stehen
  const lines = await tx.select({ jobId: documentLines.jobId, expenseId: documentLines.expenseId, position: documentLines.position })
    .from(documentLines).where(eq(documentLines.documentId, draft.id)).orderBy(asc(documentLines.position));
  const at = lines.findIndex((l) => l.jobId === e.jobId);
  if (at < 0) return null;
  let end = at;
  while (lines[end + 1]?.expenseId) end += 1;
  const after = lines[end]!.position;
  await tx.update(documentLines).set({ position: sql`${documentLines.position} + 1` })
    .where(and(eq(documentLines.documentId, draft.id), sql`${documentLines.position} > ${after}`));
  await tx.insert(documentLines).values({
    organizationId, documentId: draft.id, position: after + 1, vatRate: taxMode === "kleinunternehmer" ? 0 : 19, lineNetCents: 0,
    ...expenseLine(e, taxMode),
  });
  await recalc(tx, draft.id, taxMode);
  return draft.id;
}

/** Lädt einen Beleg mit Positionen, Kunde und Zahlungen. */
export async function loadDocument(organizationId: string, id: string) {
  const [row] = await db
    .select({ doc: documents, customer: customers })
    .from(documents)
    .innerJoin(customers, eq(documents.customerId, customers.id))
    .where(and(eq(documents.id, id), eq(documents.organizationId, organizationId)));
  if (!row) return null;
  const [lines, pays] = await Promise.all([
    db.select().from(documentLines).where(eq(documentLines.documentId, id)).orderBy(asc(documentLines.position)),
    db.select().from(payments).where(eq(payments.documentId, id)).orderBy(asc(payments.paidOn), asc(payments.createdAt)),
  ]);
  const paid = pays.reduce((s, p) => s + p.amountCents, 0);
  return { ...row, lines, payments: pays, paid, open: row.doc.grossCents - paid };
}

/** Baut die Daten für die XRechnung aus einem festgeschriebenen Beleg. */
export function toOutgoingEInvoice(
  doc: typeof documents.$inferSelect,
  lines: (typeof documentLines.$inferSelect)[],
  customer: Pick<Customer, "email" | "leitwegId" | "customerNumber">,
): OutgoingEInvoice {
  const s = doc.snapshot as InvoiceSnapshot;
  const sign = doc.kind === "cancellation" ? -1 : 1;
  return {
    number: doc.number!,
    typeCode: doc.kind === "cancellation" ? "381" : "380",
    issueDate: doc.issueDate!,
    dueDate: doc.kind === "invoice" ? doc.dueDate : null,
    serviceFrom: doc.serviceFrom,
    serviceTo: doc.serviceTo,
    buyerReference: customer.leitwegId || customer.customerNumber || s.buyer.customerNumber || "-",
    taxMode: doc.taxMode,
    seller: {
      name: s.seller.name, contactName: s.seller.ownerName, street: s.seller.street, postalCode: s.seller.postalCode, city: s.seller.city,
      country: "DE", vatId: s.seller.vatId, taxNumber: s.seller.taxNumber, email: s.seller.email, phone: s.seller.phone,
    },
    buyer: { name: s.buyer.name, street: s.buyer.street, postalCode: s.buyer.postalCode, city: s.buyer.city, country: s.buyer.country, vatId: s.buyer.vatId, email: customer.email },
    iban: s.seller.iban, bic: s.seller.bic, accountName: s.seller.ownerName ?? s.seller.name,
    notes: [...s.notes, ...(doc.note ? [doc.note] : [])],
    paymentTerms: doc.kind === "invoice" && doc.dueDate ? `Zahlbar ohne Abzug bis ${formatDate(doc.dueDate)}.` : null,
    precedingInvoice: s.cancels ? { number: s.cancels.number, issueDate: s.cancels.issueDate } : null,
    lines: lines.map((l) => {
      const [name, ...rest] = l.description.split("\n");
      return {
        name: name || l.description, description: rest.join(" ").trim() || null, quantity: sign * l.quantity, unit: l.unit,
        unitPriceNet: l.unitPriceNetCents, vatRate: l.vatRate, lineNet: sign * l.lineNetCents,
      };
    }),
  };
}
