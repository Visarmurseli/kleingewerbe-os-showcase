"use server";
import { addDays, checkInvoice, KLEINUNTERNEHMER_HINWEIS, takeNextNumber, todayLocal } from "@kos/core";
import { and, desc, eq, inArray, sql } from "@kos/db";
import { customers, documentLines, documents, dunningNotices, expenses, jobs, ledgerEntries, numberSequences, organizations, payments } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { isUuid } from "@/lib/ids";
import { recordPayment } from "@/lib/ledger";
import {
  billingAddress, buyerSnapshot, DUNNING_DAYS, DUNNING_LEVELS, expenseLine, formatDate, QUOTE_VALID_DAYS, type InvoiceSnapshot,
  jobLineDescription, openExpensesForCustomer, openExpensesForJobs, openJobsForCustomer, recalc, sellerSnapshot,
} from "@/lib/invoices";
import { requireOrganization } from "@/lib/session";
import { draftInput, paymentInput } from "./schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function refresh(id?: string) {
  revalidatePath("/rechnungen");
  revalidatePath("/angebote");
  revalidatePath("/einsaetze");
  revalidatePath("/");
  if (id) {
    revalidatePath(`/rechnungen/${id}`);
    revalidatePath(`/angebote/${id}`);
  }
}

/**
 * Legt einen Rechnungsentwurf an, auf Wunsch mit allen offenen Einsätzen des Kunden.
 * Ausgaben, die dem Kunden weiterberechnet werden (z. B. das Rückfahrt-Ticket), stehen direkt unter ihrem Einsatz.
 */
export async function createDraft(form: FormData) {
  const { user, organization } = await requireOrganization();
  const customerId = String(form.get("customerId") ?? "");
  const kind = form.get("kind") === "quote" ? "quote" : "invoice";
  const base = kind === "quote" ? "/angebote" : "/rechnungen";
  const withJobs = kind === "invoice" && form.get("withJobs") === "1";
  if (!isUuid(customerId)) redirect(`${base}/neu`);
  const [customer] = await db.select().from(customers)
    .where(and(eq(customers.id, customerId), eq(customers.organizationId, organization.id)));
  if (!customer) redirect(`${base}/neu`);

  const id = await db.transaction(async (tx) => {
    // Doppelklick oder zwei Fenster: Anfragen für denselben Kunden nacheinander, damit kein Einsatz auf zwei Entwürfen landet
    if (withJobs) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`entwurf:${customerId}`}))`);
    const open = withJobs ? await openJobsForCustomer(organization.id, customerId, undefined, tx) : [];
    if (withJobs && open.length === 0) {
      // Einsätze stehen schon auf einem Entwurf (z. B. eben angelegt): dorthin statt eines leeren Entwurfs
      const [existing] = await tx.select({ id: documents.id }).from(documents)
        .where(and(
          eq(documents.organizationId, organization.id), eq(documents.customerId, customerId), eq(documents.kind, "invoice"), eq(documents.status, "draft"),
          sql`exists (select 1 from ${documentLines} dl where dl.document_id = ${documents.id} and dl.job_id is not null)`,
        ))
        .orderBy(desc(documents.createdAt)).limit(1);
      if (existing) return existing.id;
    }
    const rebilled = (await openExpensesForJobs(organization.id, open.map((j) => j.id), undefined, tx)).filter((e) => e.rebill);
    const dates = open.map((j) => j.date).sort();
    const [doc] = await tx.insert(documents).values({
      organizationId: organization.id,
      customerId,
      kind,
      status: "draft",
      taxMode: organization.taxMode,
      serviceFrom: dates[0] ?? null,
      serviceTo: dates.at(-1) ?? null,
    }).returning();
    if (!doc) throw new Error("Entwurf konnte nicht angelegt werden");
    if (open.length) {
      const lines = open.flatMap((j) => [
        { jobId: j.id, serviceId: j.serviceId, description: jobLineDescription(j), quantity: j.quantity, unit: j.unit, unitPriceNetCents: j.unitPriceNetCents },
        ...rebilled.filter((e) => e.jobId === j.id).map((e) => expenseLine(e, organization.taxMode)),
      ]);
      await tx.insert(documentLines).values(lines.map((l, i) => ({
        organizationId: organization.id,
        documentId: doc.id,
        position: i + 1,
        vatRate: organization.taxMode === "kleinunternehmer" ? 0 : 19,
        lineNetCents: 0,
        ...l,
      })));
      await recalc(tx, doc.id, organization.taxMode);
    }
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "document", entityId: doc.id, after: doc });
    return doc.id;
  });
  refresh();
  redirect(`${base}/${id}`);
}

export async function saveDraft(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = draftInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const d = parsed.data;

  const error = await db.transaction(async (tx) => {
    const [doc] = await tx.select().from(documents)
      .where(and(eq(documents.id, id), eq(documents.organizationId, organization.id))).for("update");
    if (!doc) return "Rechnung nicht gefunden";
    if (doc.status !== "draft") return "Festgeschriebene Rechnungen können nicht mehr geändert werden.";

    const jobIds = d.lines.map((l) => l.jobId).filter((x): x is string => Boolean(x));
    if (new Set(jobIds).size !== jobIds.length) return "Ein Einsatz steht doppelt auf der Rechnung.";
    if (jobIds.length) {
      const allowed = new Set((await openJobsForCustomer(organization.id, doc.customerId, doc.id)).map((j) => j.id));
      if (jobIds.some((j) => !allowed.has(j))) return "Ein Einsatz ist nicht mehr offen oder steht schon auf einem anderen Entwurf.";
    }
    const expenseIds = d.lines.map((l) => l.expenseId).filter((x): x is string => Boolean(x));
    if (new Set(expenseIds).size !== expenseIds.length) return "Eine Ausgabe steht doppelt auf der Rechnung.";
    if (expenseIds.length) {
      const allowed = new Set((await openExpensesForCustomer(organization.id, doc.customerId, doc.id, tx)).map((e) => e.id));
      if (doc.kind !== "invoice" || expenseIds.some((x) => !allowed.has(x))) {
        return "Eine weiterberechnete Ausgabe ist storniert, gehört zu keinem offenen Einsatz dieses Kunden mehr oder steht schon auf einer anderen Rechnung. Bitte nimm sie aus den Positionen.";
      }
    }

    const before = await tx.select().from(documentLines).where(eq(documentLines.documentId, id));
    await tx.delete(documentLines).where(eq(documentLines.documentId, id));
    if (d.lines.length) {
      await tx.insert(documentLines).values(d.lines.map((l, i) => ({
        organizationId: organization.id,
        documentId: id,
        position: i + 1,
        jobId: l.jobId,
        serviceId: l.serviceId,
        expenseId: l.expenseId,
        description: l.description,
        quantity: l.quantity,
        unit: l.unit,
        unitPriceNetCents: l.unitPriceNetCents,
        vatRate: l.vatRate,
        lineNetCents: 0,
      })));
    }
    await tx.update(documents).set({ serviceFrom: d.serviceFrom, serviceTo: d.serviceTo ?? d.serviceFrom, note: d.note })
      .where(eq(documents.id, id));
    const totals = await recalc(tx, id, organization.taxMode);
    await audit(tx, {
      organizationId: organization.id, userId: user.id, action: "update", entity: "document", entityId: id,
      before: { doc, lines: before }, after: { lines: d.lines, gross: totals.gross },
    });
    return null;
  });
  if (error) return { error, values: raw };
  refresh(id);
  return { ok: Date.now() };
}

export async function deleteDraft(id: string) {
  const { user, organization } = await requireOrganization();
  const kind = await db.transaction(async (tx) => {
    const [doc] = await tx.select().from(documents)
      .where(and(eq(documents.id, id), eq(documents.organizationId, organization.id))).for("update");
    if (!doc || doc.status !== "draft") return doc?.kind;
    await tx.delete(documentLines).where(eq(documentLines.documentId, id));
    await tx.delete(documents).where(eq(documents.id, id));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "delete", entity: "document", entityId: id, before: doc });
    return doc.kind;
  });
  refresh();
  redirect(kind === "quote" ? "/angebote" : "/rechnungen");
}

/** Vergibt die nächste Nummer eines Nummernkreises, gesperrt bis zum Ende der Transaktion (lückenlos). */
async function nextNumber(tx: Tx, organizationId: string, kind: "invoice" | "cancellation" | "quote", year: number) {
  const [seq] = await tx.select().from(numberSequences)
    .where(and(eq(numberSequences.organizationId, organizationId), eq(numberSequences.kind, kind))).for("update");
  if (!seq) throw new Error(`Nummernkreis ${kind} fehlt`);
  const { number, seq: next } = takeNextNumber(seq, year);
  await tx.update(numberSequences).set({ year: next.year, next: next.next }).where(eq(numberSequences.id, seq.id));
  return number;
}

/** Schreibt eine Rechnung fest: Nummer, Datum, Snapshot. Danach ist sie unveränderlich (GoBD). */
export async function finalizeInvoice(id: string, _: FormState): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const today = todayLocal();

  const result = await db.transaction(async (tx) => {
    const [doc] = await tx.select().from(documents)
      .where(and(eq(documents.id, id), eq(documents.organizationId, organization.id))).for("update");
    if (!doc) return { error: "Rechnung nicht gefunden" };
    if (doc.status !== "draft") return { error: "Diese Rechnung ist bereits festgeschrieben." };

    const [org] = await tx.select().from(organizations).where(eq(organizations.id, organization.id));
    const [customer] = await tx.select().from(customers).where(eq(customers.id, doc.customerId));
    if (!org || !customer) return { error: "Daten nicht gefunden" };
    const address = await billingAddress(organization.id, customer.id);
    const totals = await recalc(tx, id, org.taxMode);
    const lines = await tx.select().from(documentLines).where(eq(documentLines.documentId, id));

    const seller = sellerSnapshot(org);
    const buyer = buyerSnapshot(customer, address);
    const issues = checkInvoice({
      taxMode: org.taxMode, seller, buyer, gross: totals.gross, lineCount: lines.length,
      issueDate: today, serviceFrom: doc.serviceFrom, today,
    });
    if (issues.length) return { error: issues.map((i) => i.message).join(" ") };

    // Weiterberechnete Ausgaben: nicht storniert und auf keiner anderen gültigen Rechnung (zwei Entwürfe gleichzeitig)
    const expenseIds = lines.map((l) => l.expenseId).filter((x): x is string => Boolean(x));
    if (expenseIds.length) {
      const es = await tx.select({ id: expenses.id, cancelledAt: expenses.cancelledAt }).from(expenses)
        .where(and(inArray(expenses.id, expenseIds), eq(expenses.organizationId, organization.id))).for("update");
      const [elsewhere] = await tx.select({ id: documents.id }).from(documentLines).innerJoin(documents, eq(documents.id, documentLines.documentId))
        .where(and(inArray(documentLines.expenseId, expenseIds), sql`${documents.id} <> ${id}`, sql`${documents.status} not in ('draft', 'cancelled')`)).limit(1);
      if (es.length !== expenseIds.length || es.some((e) => e.cancelledAt) || elsewhere) {
        return { error: "Eine weiterberechnete Ausgabe auf dieser Rechnung ist storniert oder schon abgerechnet. Bitte die Positionen prüfen." };
      }
    }

    const jobIds = lines.map((l) => l.jobId).filter((x): x is string => Boolean(x));
    if (jobIds.length) {
      const js = await tx.select({ id: jobs.id, status: jobs.status }).from(jobs).where(inArray(jobs.id, jobIds)).for("update");
      if (js.length !== jobIds.length || js.some((j) => j.status !== "done")) {
        return { error: "Ein Einsatz auf dieser Rechnung ist schon abgerechnet. Bitte die Positionen prüfen." };
      }
      await tx.update(jobs).set({ status: "invoiced", updatedAt: new Date() }).where(inArray(jobs.id, jobIds));
    }

    const number = await nextNumber(tx, organization.id, "invoice", Number(today.slice(0, 4)));
    const snapshot: InvoiceSnapshot = {
      seller, buyer, paymentTermDays: customer.paymentTermDays,
      notes: org.taxMode === "kleinunternehmer" ? [KLEINUNTERNEHMER_HINWEIS] : [],
    };
    const [after] = await tx.update(documents).set({
      number, status: "finalized", issueDate: today, dueDate: addDays(today, customer.paymentTermDays),
      snapshot, finalizedAt: new Date(), updatedAt: new Date(),
    }).where(eq(documents.id, id)).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "finalize", entity: "document", entityId: id, before: doc, after });
    return null;
  });
  if (result) return result;
  refresh(id);
  return { ok: Date.now() };
}

/** Erfasst einen Zahlungseingang. Bei Ist-Versteuerung zählt er ab diesem Tag als Einnahme (EÜR). */
export async function addPayment(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const parsed = paymentInput.safeParse(raw);
  if (!parsed.success) return toFieldErrors(parsed.error, raw);
  const p = parsed.data;
  if (p.paidOn > todayLocal()) return { error: "Das Zahlungsdatum liegt in der Zukunft.", fieldErrors: { paidOn: "Datum prüfen" }, values: raw };

  const error = await db.transaction((tx) =>
    recordPayment(tx, { organizationId: organization.id, userId: user.id, documentId: id, paidOn: p.paidOn, amountCents: p.amount, note: p.note }));
  if (error) return { error, values: raw };
  refresh(id);
  return { ok: Date.now() };
}

/**
 * Storniert eine festgeschriebene Rechnung durch eine Stornorechnung mit negativen Beträgen.
 * Die Einsätze werden wieder als offen markiert und können neu abgerechnet werden.
 */
export async function cancelInvoice(id: string, _: FormState): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const today = todayLocal();
  const result = await db.transaction(async (tx) => {
    const [doc] = await tx.select().from(documents)
      .where(and(eq(documents.id, id), eq(documents.organizationId, organization.id))).for("update");
    if (!doc || doc.kind !== "invoice") return { error: "Rechnung nicht gefunden" };
    if (doc.status !== "finalized" && doc.status !== "sent") return { error: "Nur offene Rechnungen ohne Zahlung können storniert werden." };
    const paid = await tx.select({ id: payments.id }).from(payments).where(eq(payments.documentId, id)).limit(1);
    if (paid.length) return { error: "Zu dieser Rechnung gibt es schon eine Zahlung. Sie kann deshalb nicht storniert werden." };

    const lines = await tx.select().from(documentLines).where(eq(documentLines.documentId, id));
    const snap = doc.snapshot as InvoiceSnapshot;
    const number = await nextNumber(tx, organization.id, "cancellation", Number(today.slice(0, 4)));
    const [storno] = await tx.insert(documents).values({
      organizationId: organization.id, customerId: doc.customerId, kind: "cancellation", number, status: "finalized",
      issueDate: today, serviceFrom: doc.serviceFrom, serviceTo: doc.serviceTo, taxMode: doc.taxMode,
      netCents: -doc.netCents, vatCents: -doc.vatCents, grossCents: -doc.grossCents,
      snapshot: { ...snap, cancels: { number: doc.number!, issueDate: doc.issueDate } } satisfies InvoiceSnapshot,
      note: `Stornorechnung zur Rechnung ${doc.number} vom ${formatDate(doc.issueDate)}.`,
      referencesDocumentId: doc.id, finalizedAt: new Date(),
    }).returning();
    await tx.insert(documentLines).values(lines.map((l) => ({
      organizationId: organization.id, documentId: storno!.id, position: l.position, serviceId: l.serviceId, jobId: null,
      description: l.description, quantity: -l.quantity, unit: l.unit, unitPriceNetCents: l.unitPriceNetCents,
      vatRate: l.vatRate, lineNetCents: -l.lineNetCents,
    })));
    await tx.update(documents).set({ status: "cancelled", updatedAt: new Date() }).where(eq(documents.id, id));
    const jobIds = lines.map((l) => l.jobId).filter((x): x is string => Boolean(x));
    if (jobIds.length) await tx.update(jobs).set({ status: "done", updatedAt: new Date() }).where(inArray(jobs.id, jobIds));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "cancel", entity: "document", entityId: id, before: doc, after: storno });
    return { stornoId: storno!.id };
  });
  if ("error" in result) return result;
  refresh(id);
  redirect(`/rechnungen/${result.stornoId}`);
}

// ---------------------------------------------------------------------------
// Angebote
// ---------------------------------------------------------------------------


/** Schreibt ein Angebot fest: Nummer AN-JJJJ-NNNN, Datum heute, gültig 30 Tage. */
export async function finalizeQuote(id: string, _: FormState): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const today = todayLocal();
  const result = await db.transaction(async (tx) => {
    const [doc] = await tx.select().from(documents)
      .where(and(eq(documents.id, id), eq(documents.organizationId, organization.id))).for("update");
    if (!doc || doc.kind !== "quote") return { error: "Angebot nicht gefunden" };
    if (doc.status !== "draft") return { error: "Dieses Angebot ist bereits festgeschrieben." };
    const [org] = await tx.select().from(organizations).where(eq(organizations.id, organization.id));
    const [customer] = await tx.select().from(customers).where(eq(customers.id, doc.customerId));
    if (!org || !customer) return { error: "Daten nicht gefunden" };
    const totals = await recalc(tx, id, org.taxMode);
    const lineCount = (await tx.select({ id: documentLines.id }).from(documentLines).where(eq(documentLines.documentId, id))).length;
    if (lineCount === 0 || totals.gross <= 0) return { error: "Das Angebot braucht mindestens eine Position mit Betrag." };
    if (!org.street || !org.postalCode || !org.city) return { error: "Deine Firmenanschrift ist unvollständig (Firmendaten)." };
    const number = await nextNumber(tx, organization.id, "quote", Number(today.slice(0, 4)));
    const snapshot: InvoiceSnapshot = {
      seller: sellerSnapshot(org), buyer: buyerSnapshot(customer, await billingAddress(organization.id, customer.id)),
      paymentTermDays: customer.paymentTermDays,
      notes: org.taxMode === "kleinunternehmer" ? [KLEINUNTERNEHMER_HINWEIS] : [],
    };
    const [after] = await tx.update(documents).set({
      number, status: "finalized", issueDate: today, dueDate: addDays(today, QUOTE_VALID_DAYS), snapshot, finalizedAt: new Date(), updatedAt: new Date(),
    }).where(eq(documents.id, id)).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "finalize", entity: "document", entityId: id, before: doc, after });
    return null;
  });
  if (result) return result;
  refresh(id);
  return { ok: Date.now() };
}

/** Markiert ein Angebot als abgelehnt. */
export async function declineQuote(id: string) {
  const { user, organization } = await requireOrganization();
  await db.transaction(async (tx) => {
    const [doc] = await tx.select().from(documents)
      .where(and(eq(documents.id, id), eq(documents.organizationId, organization.id))).for("update");
    if (!doc || doc.kind !== "quote" || (doc.status !== "finalized" && doc.status !== "sent")) return;
    await tx.update(documents).set({ status: "declined", updatedAt: new Date() }).where(eq(documents.id, id));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "decline", entity: "document", entityId: id, before: doc });
  });
  refresh(id);
}

/** Nimmt ein Angebot an und erstellt daraus einen Rechnungsentwurf mit denselben Positionen. */
export async function quoteToInvoice(id: string) {
  const { user, organization } = await requireOrganization();
  const invoiceId = await db.transaction(async (tx) => {
    const [quote] = await tx.select().from(documents)
      .where(and(eq(documents.id, id), eq(documents.organizationId, organization.id))).for("update");
    if (!quote || quote.kind !== "quote" || (quote.status !== "finalized" && quote.status !== "sent" && quote.status !== "accepted")) return null;
    const lines = await tx.select().from(documentLines).where(eq(documentLines.documentId, id));
    const [inv] = await tx.insert(documents).values({
      organizationId: organization.id, customerId: quote.customerId, kind: "invoice", status: "draft", taxMode: organization.taxMode,
      note: quote.note, referencesDocumentId: quote.id,
    }).returning();
    if (lines.length) {
      await tx.insert(documentLines).values(lines.map((l) => ({
        organizationId: organization.id, documentId: inv!.id, position: l.position, serviceId: l.serviceId, jobId: null,
        description: l.description, quantity: l.quantity, unit: l.unit, unitPriceNetCents: l.unitPriceNetCents, vatRate: l.vatRate, lineNetCents: 0,
      })));
    }
    await recalc(tx, inv!.id, organization.taxMode);
    await tx.update(documents).set({ status: "accepted", updatedAt: new Date() }).where(eq(documents.id, id));
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "accept", entity: "document", entityId: id, before: quote, after: { invoiceId: inv!.id } });
    return inv!.id;
  });
  refresh(id);
  redirect(invoiceId ? `/rechnungen/${invoiceId}` : `/angebote/${id}`);
}

// ---------------------------------------------------------------------------
// Mahnwesen
// ---------------------------------------------------------------------------


/** Erstellt die nächste Mahnstufe für eine überfällige Rechnung. */
export async function createDunning(id: string, _: FormState): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const today = todayLocal();
  const error = await db.transaction(async (tx) => {
    const [doc] = await tx.select().from(documents)
      .where(and(eq(documents.id, id), eq(documents.organizationId, organization.id))).for("update");
    if (!doc || doc.kind !== "invoice") return "Rechnung nicht gefunden";
    if (doc.status !== "finalized" && doc.status !== "sent") return "Nur offene Rechnungen können gemahnt werden.";
    if (!doc.dueDate || doc.dueDate >= today) return "Die Rechnung ist noch nicht fällig.";
    const prev = await tx.select().from(dunningNotices).where(eq(dunningNotices.documentId, id));
    if (prev.length >= DUNNING_LEVELS.length) return "Alle Mahnstufen sind ausgeschöpft. Als Nächstes bleibt ein gerichtliches Mahnverfahren oder Inkasso.";
    const last = prev.sort((a, b) => b.level - a.level)[0];
    if (last && last.dueDate >= today) return `Die Frist der letzten ${DUNNING_LEVELS[last.level]} läuft noch bis ${formatDate(last.dueDate)}.`;
    const paid = (await tx.select({ a: payments.amountCents }).from(payments).where(eq(payments.documentId, id))).reduce((s, p) => s + p.a, 0);
    const [n] = await tx.insert(dunningNotices).values({
      organizationId: organization.id, documentId: id, level: prev.length, issuedOn: today,
      dueDate: addDays(today, DUNNING_DAYS), openCents: doc.grossCents - paid,
    }).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "dunning", entityId: n!.id, after: n });
    return null;
  });
  if (error) return { error };
  refresh(id);
  return { ok: Date.now() };
}
