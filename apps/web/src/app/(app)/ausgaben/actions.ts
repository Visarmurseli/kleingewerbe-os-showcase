"use server";
import { EXPENSE_CATEGORIES, type ExpenseCategory, formatEuro, splitGross, todayLocal } from "@kos/core";
import { and, eq, sql } from "@kos/db";
import { bankTransactions, documentLines, documents, expenses, files, inboxItems, jobs, payments } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { readEInvoice } from "@/lib/einvoice";
import { checkUpload, storeFile } from "@/lib/files";
import { isUuid } from "@/lib/ids";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { addExpenseToDraft } from "@/lib/invoices";
import { bookExpense, reverseExpense } from "@/lib/ledger";
import { requireOrganization } from "@/lib/session";
import { expenseInput } from "./schema";

const fail = (field: string, message: string, values: Record<string, string>): { error: FormState } => ({
  error: { fieldErrors: { [field]: message }, error: message, values },
});

function parse(form: FormData, taxMode: "kleinunternehmer" | "regel") {
  const raw = formObject(form);
  const parsed = expenseInput.safeParse(raw);
  if (!parsed.success) return { error: toFieldErrors(parsed.error, raw) };
  const d = parsed.data;
  const today = todayLocal();
  if (d.date > today) return fail("date", "Das Belegdatum liegt in der Zukunft.", raw);
  if (d.paidOn && d.paidOn > today) return fail("paidOn", "Das Zahldatum liegt in der Zukunft.", raw);
  const file = form.get("file");
  const upload = file instanceof File && file.size > 0 ? file : null;
  const fileError = checkUpload(upload);
  if (fileError) return fail("file", fileError, raw);
  const vatRate = taxMode === "kleinunternehmer" ? 0 : d.vatRate;
  const { net, vat } = splitGross(d.gross, vatRate, taxMode);
  const { gross, ...rest } = d;
  return { values: { ...rest, vatRate, grossCents: gross, netCents: net, vatCents: vat }, upload, raw };
}

function refresh() {
  revalidatePath("/ausgaben");
  revalidatePath("/buchhaltung");
  revalidatePath("/");
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Einsatz aus dem Formular, nur aus der eigenen Firma. "" heißt: keiner. */
async function formJob(tx: Tx, organizationId: string, raw: string): Promise<{ jobId: string | null; error?: string }> {
  if (!isUuid(raw)) return { jobId: null };
  const [j] = await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, raw), eq(jobs.organizationId, organizationId)));
  return j ? { jobId: j.id } : { jobId: null, error: "Der Einsatz wurde nicht gefunden." };
}

/** Rechnung oder Entwurf, auf dem die Ausgabe weiterberechnet wird (stornierte Rechnungen zählen nicht). */
async function billedOn(tx: Tx, expenseId: string) {
  const [d] = await tx.select({ id: documents.id, status: documents.status }).from(documentLines)
    .innerJoin(documents, eq(documents.id, documentLines.documentId))
    .where(and(eq(documentLines.expenseId, expenseId), sql`${documents.status} <> 'cancelled'`)).limit(1);
  return d ?? null;
}

export async function createExpense(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const p = parse(form, organization.taxMode);
  if ("error" in p) return p.error;
  const more = form.get("next") === "more";
  const bankId = String(form.get("bankTransactionId") ?? "");
  const inboxId = String(form.get("inboxItemId") ?? "");
  const rebill = form.get("rebill") === "1";
  let linkedJob: string | null = null;
  let draftId: string | null = null;
  let createdId: string | null = null;
  const error = await db.transaction(async (tx) => {
    const job = await formJob(tx, organization.id, String(form.get("jobId") ?? ""));
    if (job.error) return job.error;
    linkedJob = job.jobId;
    let bankTransactionId: string | null = null;
    if (isUuid(bankId)) {
      const [t] = await tx.select().from(bankTransactions)
        .where(and(eq(bankTransactions.id, bankId), eq(bankTransactions.organizationId, organization.id))).for("update");
      if (!t || t.amountCents >= 0) return "Der Kontoumsatz wurde nicht gefunden.";
      if (-t.amountCents !== p.values.grossCents) return `Der Betrag muss zum Kontoumsatz passen (${formatEuro(-t.amountCents)}).`;
      if (!p.values.paidOn) return "Eine Ausgabe aus dem Kontoauszug ist bezahlt: Bitte das Zahldatum angeben.";
      const [taken] = await tx.select({ id: expenses.id }).from(expenses).where(eq(expenses.bankTransactionId, t.id));
      const [takenPay] = await tx.select({ id: payments.id }).from(payments).where(eq(payments.bankTransactionId, t.id));
      if (taken || takenPay || t.ignoredAt) return "Dieser Kontoumsatz ist schon zugeordnet oder ausgeblendet.";
      bankTransactionId = t.id;
    }
    if (isUuid(inboxId)) {
      const [item] = await tx.select({ id: inboxItems.id }).from(inboxItems)
        .where(and(eq(inboxItems.id, inboxId), eq(inboxItems.organizationId, organization.id), eq(inboxItems.status, "new"))).for("update");
      if (!item) return "Dieser Beleg aus dem Postfach wurde schon erfasst oder verworfen.";
    }
    const [e] = await tx.insert(expenses).values({
      ...p.values, organizationId: organization.id, bankTransactionId, jobId: job.jobId, rebill: Boolean(job.jobId) && rebill,
    }).returning();
    createdId = e!.id;
    if (p.upload) await storeFile(tx, organization.id, p.upload, { expenseId: e!.id });
    if (isUuid(inboxId)) {
      // Aus dem Belegeingang: Anhänge werden Belege dieser Ausgabe, der Eintrag ist erledigt.
      await tx.update(inboxItems).set({ status: "done", expenseId: e!.id, updatedAt: new Date() }).where(eq(inboxItems.id, inboxId));
      await tx.update(files).set({ expenseId: e!.id })
        .where(and(eq(files.inboxItemId, inboxId), eq(files.organizationId, organization.id), sql`${files.expenseId} is null`));
    }
    await bookExpense(tx, e!);
    // Steht der Einsatz schon in einem Rechnungsentwurf, kommt die Rückfahrt gleich mit hinein.
    draftId = await addExpenseToDraft(tx, organization.id, e!, organization.taxMode);
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "expense", entityId: e!.id, after: e });
    return null;
  });
  if (error) return { error, values: formObject(form) };
  refresh();
  if (draftId) revalidatePath(`/rechnungen/${draftId}`);
  if (isUuid(bankId)) {
    revalidatePath("/buchhaltung/bank");
    redirect("/buchhaltung/bank");
  }
  if (isUuid(inboxId)) redirect("/ausgaben/eingang?erfasst=1");
  if (more) {
    return { ok: Date.now(), id: createdId ?? undefined, message: draftId ? "Gespeichert und gleich in den offenen Rechnungsentwurf übernommen" : `${formatEuro(p.values.grossCents)} gespeichert` };
  }
  // Rückfahrt aus einem Einsatz erfasst: zurück zum Einsatz
  const back = String(form.get("returnTo") ?? "");
  if (/^\/einsaetze\/[0-9a-f-]{36}$/.test(back)) redirect(`${back}?ausgabe=${draftId ? "entwurf" : linkedJob && rebill ? "weiter" : "1"}`);
  redirect(draftId ? `/ausgaben?entwurf=${draftId}` : "/ausgaben");
}

export async function updateExpense(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const p = parse(form, organization.taxMode);
  if ("error" in p) return p.error;
  const error = await db.transaction(async (tx) => {
    const where = and(eq(expenses.id, id), eq(expenses.organizationId, organization.id));
    const [before] = await tx.select().from(expenses).where(where).for("update");
    if (!before) return "Ausgabe nicht gefunden";
    if (before.cancelledAt) return "Stornierte Ausgaben können nicht geändert werden.";
    // Passt die Ausgabe nicht mehr zum verknüpften Kontoumsatz, wird die Verknüpfung gelöst.
    const keepBank = before.bankTransactionId && p.values.grossCents === before.grossCents && p.values.paidOn ? before.bankTransactionId : null;
    // Einsatz und Weiterberechnen: fest, sobald die Ausgabe auf einer Rechnung steht. Ohne Häkchen im Formular bleibt die bisherige Wahl.
    let link = { jobId: before.jobId, rebill: before.rebill };
    if (!(await billedOn(tx, id))) {
      const job = await formJob(tx, organization.id, String(form.get("jobId") ?? ""));
      if (job.error) return job.error;
      const rebill = form.get("rebill");
      link = { jobId: job.jobId, rebill: Boolean(job.jobId) && (rebill === null ? before.rebill : rebill === "1") };
    }
    const [after] = await tx.update(expenses).set({ ...p.values, ...link, bankTransactionId: keepBank, updatedAt: new Date() }).where(where).returning();
    // Neu zum Weiterberechnen markiert und der Einsatz steht schon in einem Entwurf: dort gleich unter den Einsatz
    if ((after!.rebill && !before.rebill) || after!.jobId !== before.jobId) await addExpenseToDraft(tx, organization.id, after!, organization.taxMode);
    const bookingChanged = ["paidOn", "netCents", "vatCents", "euerCategory", "vatRate"].some(
      (k) => before[k as keyof typeof before] !== after![k as keyof typeof after],
    );
    if (bookingChanged) {
      await reverseExpense(tx, organization.id, id);
      await bookExpense(tx, after!);
    }
    if (p.upload) await storeFile(tx, organization.id, p.upload, { expenseId: id });
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "update", entity: "expense", entityId: id, before, after });
    return null;
  });
  if (error) return { error, values: p.raw };
  refresh();
  redirect("/ausgaben");
}

/** Storniert eine Ausgabe (Gegenbuchung, GoBD). false: steht noch in einem Rechnungsentwurf. */
async function cancel(id: string) {
  const { user, organization } = await requireOrganization();
  const done = await db.transaction(async (tx) => {
    const where = and(eq(expenses.id, id), eq(expenses.organizationId, organization.id));
    const [before] = await tx.select().from(expenses).where(where).for("update");
    if (!before || before.cancelledAt) return true;
    // Steht die Ausgabe in einem Rechnungsentwurf, muss sie dort zuerst heraus (die Seite zeigt dann keinen Storno-Knopf).
    if ((await billedOn(tx, id))?.status === "draft") return false;
    await reverseExpense(tx, organization.id, id);
    // Ein verknüpfter Kontoumsatz wird wieder frei und kann neu zugeordnet werden.
    const [after] = await tx.update(expenses).set({ cancelledAt: new Date(), bankTransactionId: null, updatedAt: new Date() }).where(where).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "cancel", entity: "expense", entityId: id, before, after });
    return true;
  });
  refresh();
  return done;
}

export async function cancelExpense(id: string) {
  await cancel(id);
  redirect("/ausgaben");
}

/** „Rückgängig“ im Toast direkt nach dem Speichern: storniert die eben erfasste Ausgabe, die Seite bleibt. */
export async function undoExpense(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!isUuid(id)) return { ok: false, error: "Ausgabe nicht gefunden" };
  return (await cancel(id))
    ? { ok: true }
    : { ok: false, error: "Die Ausgabe steht schon in einem Rechnungsentwurf. Nimm sie dort heraus und storniere sie dann." };
}

/**
 * Übernimmt eine E-Rechnung (XML oder ZUGFeRD-PDF) als unbezahlte Ausgabe.
 * Die Datei wird als Beleg gespeichert; Kategorie und Zahldatum ergänzt man danach.
 */
export async function importEInvoice(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const raw = formObject(form);
  const file = form.get("file");
  const upload = file instanceof File && file.size > 0 ? file : null;
  if (!upload) return fail("file", "Bitte eine Datei auswählen.", raw).error;
  const fileError = checkUpload(upload);
  if (fileError) return fail("file", fileError, raw).error;
  const category = EXPENSE_CATEGORIES[raw.euerCategory as ExpenseCategory] ? (raw.euerCategory as ExpenseCategory) : null;
  if (!category) return fail("euerCategory", "Kategorie wählen", raw).error;

  const content = new Uint8Array(await upload.arrayBuffer());
  const mime = upload.type || (upload.name.toLowerCase().endsWith(".xml") ? "application/xml" : "");
  const read = await readEInvoice(content, mime);
  if (!read) return fail("file", "In dieser Datei steckt keine E-Rechnung. Lade sie bitte über „Ausgabe erfassen“ als normalen Beleg hoch.", raw).error;
  if ("error" in read) return fail("file", read.error, raw).error;
  const e = read.data;
  const gross = e.payableCents ?? e.grossCents;
  if (gross == null || gross <= 0) return fail("file", "Die E-Rechnung enthält keinen positiven Rechnungsbetrag.", raw).error;

  const vatRates = [...new Set(e.vatBreakdown.filter((v) => v.vatCents > 0).map((v) => v.rate))];
  const vatRate = organization.taxMode === "kleinunternehmer" ? 0 : vatRates.length === 1 && [19, 7].includes(vatRates[0]!) ? vatRates[0]! : 19;
  const { net, vat } = organization.taxMode === "regel" && e.vatCents != null && e.netCents != null && e.netCents + e.vatCents === gross
    ? { net: e.netCents, vat: e.vatCents }
    : splitGross(gross, vatRate, organization.taxMode);
  const today = todayLocal();
  const date = e.issueDate && e.issueDate <= today ? e.issueDate : today;

  const id = await db.transaction(async (tx) => {
    const [row] = await tx.insert(expenses).values({
      organizationId: organization.id, date, supplier: e.seller.name || "Unbekannter Lieferant", supplierReference: e.number,
      description: e.lines.map((l) => l.name).filter(Boolean).slice(0, 3).join(", ").slice(0, 200) || null,
      grossCents: gross, netCents: net, vatCents: vat, vatRate, euerCategory: category, paidOn: null,
    }).returning();
    await storeFile(tx, organization.id, upload, { expenseId: row!.id });
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "import", entity: "expense", entityId: row!.id, after: row });
    return row!.id;
  });
  refresh();
  redirect(`/ausgaben/${id}?importiert=1`);
}
