"use server";
import { createHash } from "node:crypto";
import { bankRowKey, type MatchCandidate, parseBankStatement, suggestMatches } from "@kos/core";
import { and, eq, inArray, sql } from "@kos/db";
import { bankTransactions } from "@kos/db/schema";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { applyMatch, loadBankTransactions, loadCandidates, unlinkedBankTx } from "@/lib/bank";
import { createExpenseLikeLastTime, expenseHistory, expenseTemplateFor } from "@/lib/bank-rules";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/form";
import { isUuid } from "@/lib/ids";
import { requireOrganization } from "@/lib/session";
import { plural } from "@/lib/text";

const MAX_BYTES = 5 * 1024 * 1024;
const KINDS = ["invoice", "payment", "expense", "income"] as const;

function refresh() {
  revalidatePath("/buchhaltung/bank");
  revalidatePath("/buchhaltung");
  revalidatePath("/buchhaltung/monatsabschluss");
  revalidatePath("/rechnungen");
  revalidatePath("/ausgaben");
  revalidatePath("/einnahmen");
  revalidatePath("/");
}

/** Banken liefern CSV oft in Windows-1252; UTF-8 wird bevorzugt, wenn es gültig ist. */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export async function importStatement(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Bitte eine Datei auswählen." };
  if (file.size > MAX_BYTES) return { error: "Die Datei ist größer als 5 MB." };
  let parsed;
  try {
    parsed = parseBankStatement(decode(new Uint8Array(await file.arrayBuffer())));
  } catch (e) {
    return { error: `Die Datei konnte nicht gelesen werden: ${(e as Error).message}` };
  }
  if (parsed.rows.length === 0) return { error: "In der Datei wurden keine Umsätze gefunden." };

  const seen = new Map<string, number>();
  const values = parsed.rows.map((r) => {
    const base = bankRowKey(r, 0);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return {
      organizationId: organization.id, ...r, source: `${parsed.format}: ${file.name.slice(0, 120)}`,
      importHash: createHash("sha256").update(bankRowKey(r, n)).digest("hex"),
    };
  });
  const inserted = await db.transaction(async (tx) => {
    const rows = await tx.insert(bankTransactions).values(values).onConflictDoNothing().returning({ id: bankTransactions.id });
    await audit(tx, { organizationId: organization.id, userId: user.id, action: "import", entity: "bank_statement", after: { file: file.name, format: parsed.format, rows: values.length, inserted: rows.length } });
    return rows.length;
  });
  refresh();
  const dup = values.length - inserted;
  const parts = [`${plural(inserted, "neuer Umsatz", "neue Umsätze")} übernommen (${parsed.format})`];
  if (dup) parts.push(dup === 1 ? "1 war schon da" : `${dup} waren schon da`);
  if (parsed.skipped) parts.push(`${plural(parsed.skipped, "Zeile", "Zeilen")} übersprungen (z. B. vorgemerkt oder ohne Betrag)`);
  return { ok: Date.now(), message: `${parts.join(", ")}.` };
}

export async function confirmMatch(txId: string, kind: string, targetId: string, _: FormState): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  if (!isUuid(txId) || !isUuid(targetId) || !KINDS.includes(kind as MatchCandidate["kind"])) return { error: "Ungültige Auswahl." };
  const error = await db.transaction((tx) => applyMatch(tx, {
    organizationId: organization.id, userId: user.id, bankTransactionId: txId, kind: kind as MatchCandidate["kind"], targetId,
  }));
  if (error) return { error };
  refresh();
  return { ok: Date.now() };
}

/** Auswahl aus der Liste: Wert "invoice:<id>", "payment:<id>", "expense:<id>" oder "income:<id>". */
export async function assignManually(txId: string, state: FormState, form: FormData): Promise<FormState> {
  const [kind, id] = String(form.get("target") ?? "").split(":");
  if (!kind || !id) return { error: "Bitte etwas auswählen." };
  return confirmMatch(txId, kind, id, state);
}

/** Übernimmt alle Vorschläge mit der Einstufung "sicher". */
export async function confirmAllSure(_: FormState): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const [all, candidates] = await Promise.all([loadBankTransactions(organization.id), loadCandidates(organization.id)]);
  const open = all.filter((r) => !r.payment && !r.expense && !r.income && !r.tx.ignoredAt).map((r) => r.tx);
  const sure = [...suggestMatches(open, candidates).entries()].filter(([, m]) => m.confidence === "sicher");
  let done = 0;
  const errors: string[] = [];
  for (const [txId, m] of sure) {
    // Jede Zuordnung in eigener Transaktion: ein Fehler stoppt nicht die übrigen.
    const err = await db.transaction((tx) => applyMatch(tx, { organizationId: organization.id, userId: user.id, bankTransactionId: txId, kind: m.candidate.kind, targetId: m.candidate.id }));
    if (err) errors.push(err); else done++;
  }
  refresh();
  if (errors.length) return { error: `${done} zugeordnet, ${errors.length} nicht: ${errors[0]}` };
  return { ok: Date.now(), message: `${plural(done, "Umsatz", "Umsätze")} zugeordnet.` };
}

export async function setIgnored(txId: string, ignored: boolean) {
  const { user, organization } = await requireOrganization();
  if (!isUuid(txId)) return;
  await db.transaction(async (tx) => {
    // Nur unverknüpfte Umsätze lassen sich ausblenden.
    const [row] = await tx.update(bankTransactions).set({ ignoredAt: ignored ? new Date() : null, updatedAt: new Date() })
      .where(and(eq(bankTransactions.id, txId), eq(bankTransactions.organizationId, organization.id), unlinkedBankTx(sql`${txId}::uuid`)))
      .returning({ id: bankTransactions.id });
    if (row) await audit(tx, { organizationId: organization.id, userId: user.id, action: ignored ? "ignore" : "unignore", entity: "bank_transaction", entityId: txId });
  });
  refresh();
}

/** Blendet mehrere Umsätze auf einmal aus, z. B. private Buchungen nach dem Einlesen eines auch privat genutzten Kontos. */
export async function hideSelected(_: FormState, form: FormData): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const ids = [...new Set(form.getAll("ids").map(String))].filter(isUuid).slice(0, 500);
  if (ids.length === 0) return { error: "Bitte zuerst Umsätze markieren." };
  const hidden = await db.transaction(async (tx) => {
    const rows = await tx.update(bankTransactions).set({ ignoredAt: new Date(), updatedAt: new Date() })
      .where(and(eq(bankTransactions.organizationId, organization.id), inArray(bankTransactions.id, ids), sql`${bankTransactions.ignoredAt} is null`,
        unlinkedBankTx(sql`"bank_transactions"."id"`)))
      .returning({ id: bankTransactions.id });
    if (rows.length) await audit(tx, { organizationId: organization.id, userId: user.id, action: "ignore", entity: "bank_transaction", after: { ids: rows.map((r) => r.id) } });
    return rows.length;
  });
  refresh();
  return { ok: Date.now(), message: `${plural(hidden, "Umsatz", "Umsätze")} ausgeblendet. Unter „Ausgeblendet“ kannst du sie wieder einblenden.` };
}

/** Erfasst eine Abbuchung so wie die letzten vom selben Empfänger (Händler, Kategorie, Steuersatz). */
export async function likeLastTime(txId: string, _: FormState): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  if (!isUuid(txId)) return { error: "Ungültige Auswahl." };
  const error = await db.transaction((tx) => createExpenseLikeLastTime(tx, {
    organizationId: organization.id, userId: user.id, taxMode: organization.taxMode, bankTransactionId: txId,
  }));
  if (error) return { error };
  refresh();
  return { ok: Date.now() };
}

/** "Wie letztes Mal" für alle offenen Abbuchungen ohne anderen Vorschlag. */
export async function allLikeLastTime(_: FormState): Promise<FormState> {
  const { user, organization } = await requireOrganization();
  const [all, candidates, history] = await Promise.all([loadBankTransactions(organization.id), loadCandidates(organization.id), expenseHistory(organization.id)]);
  const open = all.filter((r) => !r.payment && !r.expense && !r.income && !r.tx.ignoredAt).map((r) => r.tx);
  const suggested = suggestMatches(open, candidates);
  const todo = open.filter((t) => !suggested.has(t.id) && expenseTemplateFor(t, history));
  let done = 0;
  const errors: string[] = [];
  for (const t of todo) {
    const err = await db.transaction((tx) => createExpenseLikeLastTime(tx, { organizationId: organization.id, userId: user.id, taxMode: organization.taxMode, bankTransactionId: t.id }));
    if (err) errors.push(err); else done++;
  }
  refresh();
  if (errors.length) return { error: `${done} erfasst, ${errors.length} nicht: ${errors[0]}` };
  return { ok: Date.now(), message: `${plural(done, "Abbuchung", "Abbuchungen")} als Ausgabe erfasst. Lade die Belege dazu hoch, der Monatsabschluss erinnert dich daran.` };
}
