/**
 * Demo-Konto mit Beispieldaten für die Oberflächen-Tests (und zum Ausprobieren auf einer leeren Datenbank).
 * Aufruf: DATABASE_URL=… pnpm --filter @kos/web demo-daten
 * Legt nichts doppelt an: Gibt es das Konto schon, passiert nichts.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { addDays, addMonths, KLEINUNTERNEHMER_HINWEIS, monthOf, localToUtc, type NumberSequence, takeNextNumber, todayLocal } from "@kos/core";
import { eq } from "@kos/db";
import {
  account, addresses, appointments, bankTransactions, customers, documentLines, documents, expenses, files, inboxItems, incomes, jobs, memberships,
  numberSequences, organizations, user,
} from "@kos/db/schema";
import { hashPassword } from "better-auth/crypto";
import { db } from "../src/lib/db";
import { buyerSnapshot, type InvoiceSnapshot, recalc, sellerSnapshot } from "../src/lib/invoices";
import { bookExpense, bookIncome, recordPayment } from "../src/lib/ledger";
import { DEMO, ENTWURF_ID } from "./konto";

const today = todayLocal();
const day = (offset: number) => addDays(today, offset);
const at = (offset: number, time: string) => localToUtc(day(offset), time);
/** Tag im Vormonat (für den Monatsabschluss, der immer einen vergangenen Monat zeigt) */
const prev = (d: number) => `${addMonths(monthOf(today), -1)}-${String(d).padStart(2, "0")}`;

async function main() {
  const [exists] = await db.select({ id: user.id }).from(user).where(eq(user.email, DEMO.email));
  if (exists) {
    console.log(`Konto ${DEMO.email} gibt es schon, nichts zu tun.`);
    return;
  }

  await db.transaction(async (tx) => {
    const userId = crypto.randomUUID();
    await tx.insert(user).values({ id: userId, name: DEMO.name, email: DEMO.email, emailVerified: true });
    await tx.insert(account).values({
      id: crypto.randomUUID(), accountId: userId, providerId: "credential", userId, password: await hashPassword(DEMO.password),
    });

    const [org] = await tx.insert(organizations).values({
      name: "Vismuv Fahrzeugüberführungen", ownerName: "Visar Demo", street: "Schillerstraße 12", postalCode: "71638",
      city: "Ludwigsburg", taxNumber: "71/123/45678", email: "kontakt@example.com", bankName: "Beispielbank",
      iban: "DE02120300000000202051", taxMode: "kleinunternehmer",
    }).returning();
    const o = org!;
    const organizationId = o.id;
    await tx.insert(memberships).values({ organizationId, userId, role: "owner" });

    const customer = async (c: Omit<typeof customers.$inferInsert, "organizationId">, street: string, postalCode: string, city: string) => {
      const [row] = await tx.insert(customers).values({ ...c, organizationId }).returning();
      const [address] = await tx.insert(addresses).values({ organizationId, customerId: row!.id, street, postalCode, city }).returning();
      return { row: row!, address: address! };
    };
    const berger = await customer({ name: "Autohaus Berger GmbH", customerNumber: "K-1001", email: "buchhaltung@example.com", phone: "07141 123456" }, "Stuttgarter Straße 40", "71638", "Ludwigsburg");
    const schulz = await customer({ name: "Mietwagen Schulz", customerNumber: "K-1002", paymentTermDays: 7 }, "Königstraße 1", "70173", "Stuttgart");
    const weber = await customer({ name: "Anna Weber", type: "person", customerNumber: "K-1003", email: "anna.weber@example.com" }, "Lindenweg 3", "71634", "Ludwigsburg");

    const [heute] = await tx.insert(appointments).values([
      { organizationId, customerId: berger.row.id, title: "Überführung BMW 320d", startsAt: at(0, "08:00"), endsAt: at(0, "12:00"), location: "Ludwigsburg", toLocation: "München" },
      { organizationId, customerId: schulz.row.id, title: "Überführung VW Golf", startsAt: at(1, "09:00"), endsAt: at(1, "11:30"), location: "Stuttgart", toLocation: "Heilbronn" },
      { organizationId, customerId: weber.row.id, title: "Laptop einrichten", startsAt: at(3, "14:00"), endsAt: at(3, "15:00"), location: "Lindenweg 3, Ludwigsburg" },
      // Heute als Zeitachse: einer schon erledigt, einer am Nachmittag
      { organizationId, customerId: schulz.row.id, title: "Fahrzeugpapiere abholen", startsAt: at(0, "07:15"), endsAt: at(0, "07:30"), location: "Stuttgart", status: "done" },
      { organizationId, customerId: weber.row.id, title: "Drucker einrichten", startsAt: at(0, "15:30"), endsAt: at(0, "16:30"), location: "Lindenweg 3, Ludwigsburg" },
    ]).returning();

    await tx.insert(jobs).values([
      { organizationId, customerId: berger.row.id, appointmentId: heute!.id, date: day(0), description: "Überführung BMW 320d", fromLocation: "Ludwigsburg", toLocation: "München", licensePlate: "LB-AB 123", unit: "Pauschale", quantity: 1, unitPriceNetCents: 18000 },
      { organizationId, customerId: berger.row.id, date: day(-2), description: "Überführung Audi A4", fromLocation: "Ludwigsburg", toLocation: "Karlsruhe", licensePlate: "LB-CD 456", kilometers: "82", unit: "Pauschale", quantity: 1, unitPriceNetCents: 9500, status: "done" },
      { organizationId, customerId: weber.row.id, date: day(-5), description: "Drucker eingerichtet", timeFrom: "10:00", timeTo: "11:30", minutes: 90, unit: "Std", quantity: 1.5, unitPriceNetCents: 4500, status: "done" },
    ]);

    // Rechnungen: ein Entwurf, eine überfällige, eine bezahlte; dazu ein Angebot
    const seqs: Record<"invoice" | "quote", NumberSequence> = {
      invoice: { prefix: "RE", year: Number(today.slice(0, 4)), next: 1 },
      quote: { prefix: "AN", year: Number(today.slice(0, 4)), next: 1 },
    };
    const doc = async (kind: "invoice" | "quote", c: typeof berger, lines: [string, number, string, number][], fixed?: { id?: string; issued?: number }) => {
      const [d] = await tx.insert(documents).values({ id: fixed?.id, organizationId, customerId: c.row.id, kind, taxMode: o.taxMode }).returning();
      await tx.insert(documentLines).values(lines.map(([description, quantity, unit, cents], i) => ({
        organizationId, documentId: d!.id, position: i + 1, description, quantity, unit, unitPriceNetCents: cents, vatRate: 0, lineNetCents: 0,
      })));
      await recalc(tx, d!.id, o.taxMode);
      if (fixed?.issued === undefined) return d!.id;
      const { number, seq } = takeNextNumber(seqs[kind], seqs[kind].year);
      seqs[kind] = seq;
      const issueDate = day(fixed.issued);
      const snapshot: InvoiceSnapshot = { seller: sellerSnapshot(o), buyer: buyerSnapshot(c.row, c.address), paymentTermDays: c.row.paymentTermDays, notes: [KLEINUNTERNEHMER_HINWEIS] };
      await tx.update(documents).set({
        number, status: kind === "quote" ? "finalized" : "sent", issueDate, dueDate: addDays(issueDate, kind === "quote" ? 30 : c.row.paymentTermDays),
        // Angelegt und festgeschrieben am Rechnungsdatum, damit der Verlauf stimmt
        snapshot, createdAt: at(fixed.issued, "09:12"), finalizedAt: at(fixed.issued, "09:20"),
      }).where(eq(documents.id, d!.id));
      return d!.id;
    };
    await doc("invoice", schulz, [["Überführung Mercedes C-Klasse, Stuttgart → Ulm", 1, "Pauschale", 14000]], { id: ENTWURF_ID });
    await doc("invoice", berger, [["Überführung Skoda Octavia, Ludwigsburg → Freiburg", 1, "Pauschale", 21000], ["Rückfahrt Bahn", 1, "Pauschale", 3990]], { issued: -24 });
    const paid = await doc("invoice", weber, [["Einrichtung WLAN und Drucker", 2, "Std", 4500]], { issued: -12 });
    await doc("quote", weber, [["Laptop einrichten und Daten übertragen", 3, "Std", 4500]], { issued: -1 });
    const error = await recordPayment(tx, { organizationId, userId, documentId: paid, paidOn: day(-6), amountCents: 9000, note: null });
    if (error) throw new Error(error);
    await tx.insert(numberSequences).values([
      { organizationId, kind: "invoice", ...seqs.invoice },
      { organizationId, kind: "quote", ...seqs.quote },
      { organizationId, kind: "credit_note", prefix: "GS", year: seqs.invoice.year },
      { organizationId, kind: "cancellation", prefix: "ST", year: seqs.invoice.year },
    ]);

    const spent = await tx.insert(expenses).values([
      { organizationId, date: day(-2), supplier: "Deutsche Bahn", description: "Rückfahrt Karlsruhe → Ludwigsburg", grossCents: 2490, netCents: 2490, vatRate: 0, euerCategory: "reisekosten", paidOn: day(-2) },
      { organizationId, date: day(-9), supplier: "Aral", description: "Tanken", grossCents: 6240, netCents: 6240, vatRate: 0, euerCategory: "kfz", paidOn: day(-9) },
      { organizationId, date: day(-3), supplier: "Telekom", description: "Mobilfunk", grossCents: 1995, netCents: 1995, vatRate: 0, euerCategory: "telekommunikation" },
    ]).returning();
    for (const e of spent) await bookExpense(tx, e);

    // Monatsabschluss im Vormonat: zwei Kontoumsätze mit sicherem Vorschlag (Betrag und Name), einer ohne
    const forBank = await tx.insert(expenses).values([
      { organizationId, date: prev(12), supplier: "Shell", description: "Tanken", grossCents: 5480, netCents: 5480, vatRate: 0, euerCategory: "kfz", paidOn: prev(12) },
      { organizationId, date: prev(20), supplier: "Hornbach", description: "Kabelbinder und Klebeband", grossCents: 1749, netCents: 1749, vatRate: 0, euerCategory: "buero", paidOn: prev(20) },
    ]).returning();
    for (const e of forBank) await bookExpense(tx, e);
    await tx.insert(bankTransactions).values([
      { organizationId, bookingDate: prev(13), amountCents: -5480, counterparty: "Shell Deutschland GmbH", purpose: "Kartenzahlung Shell Stuttgart", importHash: "demo-1", source: "Demo" },
      { organizationId, bookingDate: prev(21), amountCents: -1749, counterparty: "Hornbach Baumarkt AG", purpose: "Kartenzahlung Hornbach Ludwigsburg", importHash: "demo-2", source: "Demo" },
      { organizationId, bookingDate: prev(25), amountCents: -1290, counterparty: "Amazon EU S.a.r.l.", purpose: "302-4458812-1123345", importHash: "demo-3", source: "Demo" },
    ]);

    const [income] = await tx.insert(incomes).values({
      organizationId, kind: "self_billing", customerId: schulz.row.id, payer: "Mietwagen Schulz", date: day(-15), reference: "GS-778",
      description: "Gutschrift Überführungen", grossCents: 15000, netCents: 15000, euerCategory: "betriebseinnahmen", receivedOn: day(-13),
    }).returning();
    await bookIncome(tx, income!);

    // Belegeingang: eine E-Rechnung (ohne Anhang, Werte schon gelesen) und ein Kassenbon als Foto (Erkennung vorbelegt, damit kein OCR läuft)
    const [, bon] = await tx.insert(inboxItems).values([
      {
        organizationId, messageId: "<demo-rechnung@buero-boettcher.example>", fromName: "Büromarkt Böttcher", fromAddress: "rechnung@buero-boettcher.example",
        subject: "Ihre Rechnung 2026-4711", receivedAt: at(-1, "08:14"),
        einvoice: { supplier: "Büromarkt Böttcher", number: "2026-4711", issueDate: day(-1), grossCents: 4990, netCents: 4193, vatCents: 797, vatRates: [19] },
      },
      {
        organizationId, messageId: "<demo-tankbeleg@example>", fromName: "Mein iPhone", fromAddress: "beleg@example.com",
        subject: "Tankbeleg", receivedAt: at(-1, "18:40"),
        recognized: { source: "ocr", fields: { gross: "62,40", supplier: "Aral", supplierFrom: "brand", supplierReference: "0815-2231", date: day(-1), paidOn: day(-1) } },
      },
    ]).returning();
    const png = readFileSync(new URL("./beleg-tankstelle.png", import.meta.url));
    await tx.insert(files).values({
      organizationId, inboxItemId: bon!.id, name: "IMG_2231.png", mimeType: "image/png", sizeBytes: png.length,
      sha256: createHash("sha256").update(png).digest("hex"), content: png,
    });
  });
  console.log(`Demo-Konto ${DEMO.email} angelegt (Passwort ${DEMO.password}).`);
}

await main();
process.exit(0);
