"use server";
import { formatEuro, splitGross, todayLocal } from "@kos/core";
import { and, eq } from "@kos/db";
import { bankTransactions, customers, expenses, incomes, jobs, payments } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { checkUpload, storeFile } from "@/lib/files";
import { type FormState, formObject, toFieldErrors } from "@/lib/form";
import { isUuid } from "@/lib/ids";
import { INCOME_KINDS } from "@/lib/income-labels";
import { setIncomeJobs } from "@/lib/incomes";
import { bookIncome, reverseIncome } from "@/lib/ledger";
import { requireOrganization } from "@/lib/session";
import { incomeInput } from "./schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Bricht die Transaktion ab (alles wird zurückgerollt) und liefert die Meldung für das Formular. */
class Abort extends Error {}
const abortMessage = (e: unknown) => {
  if (e instanceof Abort) return e.message;
  throw e;
};

/** Eingaben für die Antwort bei Fehlern; die gewählten Einsätze als Liste mit Kommas. */
function rawValues(form: FormData) {
  return { ...formObject(form), jobIds: form.getAll("jobIds").map(String).join(",") };
}

const fail = (field: string, message: string, values: Record<string, string>): { error: FormState } => ({
  error: { fieldErrors: { [field]: message }, error: message, values },
});

function parse(form: FormData, taxMode: "kleinunternehmer" | "regel") {
  const raw = rawValues(form);
  const parsed = incomeInput.safeParse(raw);
  if (!parsed.success) return { error: toFieldErrors(parsed.error, raw) };
  const d = parsed.data;
  const today = todayLocal();
  if (d.date > today) return fail("date", "Das Datum liegt in der Zukunft.", raw);
  if (d.receivedOn && d.receivedOn > today) return fail("receivedOn", "Das Eingangsdatum liegt in der Zukunft.", raw);
  const file = form.get("file");
  const upload = file instanceof File && file.size > 0 ? file : null;
  const fileError = checkUpload(upload);
  if (fileError) return fail("file", fileError, raw);
  const vatRate = taxMode === "kleinunternehmer" ? 0 : d.vatRate;
  const { net, vat } = splitGross(d.gross, vatRate, taxMode);
  const { gross, ...rest } = d;
  // Sonstige Einnahmen (z. B. Schadensersatz) rechnen keine Einsätze ab.
  const jobIds = d.kind === "other" ? [] : [...new Set(form.getAll("jobIds").map(String))].filter(isUuid);
  return {
    values: { ...rest, vatRate, grossCents: gross, netCents: net, vatCents: vat, euerCategory: INCOME_KINDS[d.kind].category },
    jobIds, upload, raw,
  };
}

/** Kunde aus dem Formular, nur aus der eigenen Firma. Leer oder fremd: kein Kunde. */
async function formCustomer(tx: Tx, organizationId: string, raw: FormDataEntryValue | null): Promise<string | null> {
  const id = String(raw ?? "");
  if (!isUuid(id)) return null;
  const [c] = await tx.select({ id: customers.id }).from(customers).where(and(eq(customers.id, id), eq(customers.organizationId, organizationId)));
  return c?.id ?? null;
}

function refresh() {
  revalidatePath("/einnahmen");
  revalidatePath("/einsaetze");
  revalidatePath("/buchhaltung");
  revalidatePath("/kunden");
  revalidatePath("/");
}

export async function createIncome(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const p = parse(form, organization.taxMode);
  if ("error" in p) return p.error;
  const bankId = String(form.get("bankTransactionId") ?? "");
  const result = await db.transaction(async (tx) => {
    let bankTransactionId: string | null = null;
    if (isUuid(bankId)) {
      const [t] = await tx.select().from(bankTransactions)
        .where(and(eq(bankTransactions.id, bankId), eq(bankTransactions.organizationId, organization.id))).for("update");
      if (!t || t.amountCents <= 0) throw new Abort("Der Kontoumsatz wurde nicht gefunden.");
      if (t.amountCents !== p.values.grossCents) throw new Abort(`Der Betrag muss zum Kontoumsatz passen (${formatEuro(t.amountCents)}).`);
      if (!p.values.receivedOn) throw new Abort("Das Geld ist laut Kontoauszug eingegangen: Bitte das Eingangsdatum angeben.");
      const [takenPay] = await tx.select({ id: payments.id }).from(payments).where(eq(payments.bankTransactionId, t.id));
      const [takenExp] = await tx.select({ id: expenses.id }).from(expenses).where(eq(expenses.bankTransactionId, t.id));
      const [takenInc] = await tx.select({ id: incomes.id }).from(incomes).where(eq(incomes.bankTransactionId, t.id));
      if (takenPay || takenExp || takenInc || t.ignoredAt) throw new Abort("Dieser Kontoumsatz ist schon zugeordnet oder ausgeblendet.");
      bankTransactionId = t.id;
    }
    const customerId = await formCustomer(tx, organization.id, form.get("customerId"));
    const [row] = await tx.insert(incomes).values({ ...p.values, organizationId: organization.id, customerId, bankTransactionId }).returning();
    const jobError = await setIncomeJobs(tx, organization.id, row!.id, customerId, p.jobIds);
    if (jobError) throw new Abort(jobError);
    if (p.upload) await storeFile(tx, organization.id, p.upload, { incomeId: row!.id });
    await bookIncome(tx, row!);
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "create", entity: "income", entityId: row!.id, after: { ...row, jobIds: p.jobIds } });
    return { jobs: customerId ? p.jobIds.length : 0 };
  }).catch(abortMessage);
  if (typeof result === "string") return { error: result, values: p.raw };
  refresh();
  if (isUuid(bankId)) {
    revalidatePath("/buchhaltung/bank");
    redirect("/buchhaltung/bank");
  }
  redirect(`/einnahmen?gespeichert=${result.jobs}`);
}

export async function updateIncome(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const p = parse(form, organization.taxMode);
  if ("error" in p) return p.error;
  const result = await db.transaction(async (tx) => {
    const where = and(eq(incomes.id, id), eq(incomes.organizationId, organization.id));
    const [before] = await tx.select().from(incomes).where(where).for("update");
    if (!before) throw new Abort("Einnahme nicht gefunden");
    if (before.cancelledAt) throw new Abort("Stornierte Einnahmen können nicht geändert werden.");
    // Passt die Einnahme nicht mehr zum verknüpften Kontoumsatz, wird die Verknüpfung gelöst.
    const keepBank = before.bankTransactionId && p.values.grossCents === before.grossCents ? before.bankTransactionId : null;
    if (keepBank && !p.values.receivedOn) throw new Abort("Das Geld ist laut Kontoauszug eingegangen: Bitte das Eingangsdatum angeben.");
    const customerId = await formCustomer(tx, organization.id, form.get("customerId"));
    const [after] = await tx.update(incomes).set({ ...p.values, customerId, bankTransactionId: keepBank, updatedAt: new Date() }).where(where).returning();
    const jobError = await setIncomeJobs(tx, organization.id, id, customerId, p.jobIds);
    if (jobError) throw new Abort(jobError);
    const bookingChanged = (["receivedOn", "netCents", "vatCents", "euerCategory", "vatRate"] as const).some((k) => before[k] !== after![k]);
    if (bookingChanged) {
      await reverseIncome(tx, organization.id, id);
      await bookIncome(tx, after!);
    }
    if (p.upload) await storeFile(tx, organization.id, p.upload, { incomeId: id });
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "update", entity: "income", entityId: id, before, after: { ...after, jobIds: p.jobIds } });
    return null;
  }).catch(abortMessage);
  if (typeof result === "string") return { error: result, values: p.raw };
  refresh();
  revalidatePath(`/einnahmen/${id}`);
  redirect(`/einnahmen/${id}?gespeichert=1`);
}

/** Storniert eine Einnahme (GoBD: Gegenbuchung statt Löschen). Ihre Einsätze sind danach wieder abzurechnen. */
export async function cancelIncome(id: string) {
  const { user, organization } = await requireOrganization();
  if (!isUuid(id)) return;
  const reopened = await db.transaction(async (tx) => {
    const where = and(eq(incomes.id, id), eq(incomes.organizationId, organization.id));
    const [before] = await tx.select().from(incomes).where(where).for("update");
    if (!before || before.cancelledAt) return 0;
    await reverseIncome(tx, organization.id, id);
    const freed = await tx.update(jobs).set({ status: "done", incomeId: null, updatedAt: new Date() })
      .where(and(eq(jobs.organizationId, organization.id), eq(jobs.incomeId, id))).returning({ id: jobs.id });
    // Ein verknüpfter Kontoumsatz wird wieder frei und kann neu zugeordnet werden.
    const [after] = await tx.update(incomes).set({ cancelledAt: new Date(), bankTransactionId: null, updatedAt: new Date() }).where(where).returning();
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "cancel", entity: "income", entityId: id, before, after: { ...after, reopenedJobIds: freed.map((j) => j.id) } });
    return freed.length;
  });
  refresh();
  revalidatePath("/buchhaltung/bank");
  redirect(`/einnahmen/${id}?storniert=${reopened}`);
}
