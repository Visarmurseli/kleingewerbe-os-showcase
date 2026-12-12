import type { Metadata } from "next";
import { SubmitButton } from "@/components/submit-button";
import { formatEuro, formatIban, KLEINUNTERNEHMER_HINWEIS, takeNextNumber, todayLocal, xrechnungIssues } from "@kos/core";
import { documents, dunningNotices, files, numberSequences, recurringInvoices, sentEmails, services } from "@kos/db/schema";
import { and, desc, eq, inArray, sql } from "@kos/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink, Panel, SecondaryButton } from "@/components/form";
import { docMorph, FORWARD, Morph, morphName } from "@/components/motion";
import { InvoicePaper } from "@/components/invoice-paper";
import type { MenuLink } from "@/components/menu";
import { Timeline } from "@/components/timeline";
import { db } from "@/lib/db";
import { documentHistory } from "@/lib/document-history";
import { documentInput, zugferdFor } from "@/lib/document-pdf";
import { isUuid } from "@/lib/ids";
import {
  billingAddress, buyerSnapshot, DOC_STATUS_LABEL, DUNNING_DAYS, DUNNING_LEVELS, expenseLine, formatDate, QUOTE_STATUS_LABEL, type InvoiceSnapshot, jobLineDescription, loadDocument,
  openExpensesForJobs, openJobsForCustomer, sellerSnapshot, toOutgoingEInvoice,
} from "@/lib/invoices";
import { completedHandovers } from "@/lib/handover-document";
import { loadSmtp } from "@/lib/mail";
import { documentMail, dunningMail } from "@/lib/mail-templates";
import { requireOrganization } from "@/lib/session";
import { UNITS } from "../../leistungen/schema";
import { addPayment, cancelInvoice, createDunning, declineQuote, deleteDraft, quoteToInvoice, saveDraft } from "../actions";
import { DraftEditor } from "../draft-editor";
import { DocumentActions } from "../document-actions";
import { ActionButton } from "../invoice-controls";
import { finalizeAndSend, sendDocumentMail } from "../mail-actions";
import { type MailOption, SendMail } from "../send-mail";
import { adoptLinesFromDraft, createRecurringFromDocument } from "../abos/actions";
import { RecurringForm } from "../abos/recurring-form";
import { Callout, StatusPill } from "@/components/states";
import { Flash } from "@/components/flash";

export const metadata: Metadata = { title: "Rechnung" };

export default async function Rechnung({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const { organization } = await requireOrganization();
  const data = await loadDocument(organization.id, id);
  if (!data) notFound();
  const { doc, customer, lines } = data;
  const isQuote = doc.kind === "quote";
  const base = isQuote ? "/angebote" : "/rechnungen";
  const [parent] = doc.referencesDocumentId
    ? await db.select({ id: documents.id, number: documents.number, kind: documents.kind }).from(documents)
      .where(and(eq(documents.id, doc.referencesDocumentId), eq(documents.organizationId, organization.id)))
    : [];
  const [abo] = doc.recurringId
    ? await db.select({ id: recurringInvoices.id, title: recurringInvoices.title }).from(recurringInvoices)
      .where(and(eq(recurringInvoices.id, doc.recurringId), eq(recurringInvoices.organizationId, organization.id)))
    : [];

  if (doc.status === "draft") {
    const today = todayLocal();
    const [jobs, svc, address, [seq]] = await Promise.all([
      openJobsForCustomer(organization.id, customer.id, doc.id),
      db.select().from(services).where(and(eq(services.organizationId, organization.id), eq(services.active, true))).orderBy(services.name),
      billingAddress(organization.id, customer.id),
      db.select().from(numberSequences).where(and(eq(numberSequences.organizationId, organization.id), eq(numberSequences.kind, isQuote ? "quote" : "invoice"))),
    ]);
    const vat = organization.taxMode === "kleinunternehmer" ? 0 : 19;
    // Rückfahrt-Tickets und andere Ausgaben zu den Einsätzen: als eigene Position weiterberechnen
    const [exp, smtp] = await Promise.all([isQuote ? [] : openExpensesForJobs(organization.id, jobs.map((j) => j.id), doc.id), loadSmtp(organization.id)]);
    const snapshot: InvoiceSnapshot = {
      seller: sellerSnapshot(organization), buyer: buyerSnapshot(customer, address), paymentTermDays: customer.paymentTermDays,
      notes: organization.taxMode === "kleinunternehmer" ? [KLEINUNTERNEHMER_HINWEIS] : [],
    };
    // Nummer, die beim Festschreiben vermutlich vergeben wird (für Betreff und Dateiname im Sheet)
    const preview = seq ? takeNextNumber(seq, Number(today.slice(0, 4))).number : null;
    const label = isQuote ? "Angebot" : "Rechnung";
    const addressText = address ? `${address.street}, ${address.postalCode} ${address.city}` : null;
    return (
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        <BackLink href={base}>{isQuote ? "Angebote" : "Rechnungen"}</BackLink>
        <DraftEditor
          action={saveDraft.bind(null, doc.id)}
          finalize={finalizeAndSend.bind(null, doc.id, preview)}
          remove={deleteDraft.bind(null, doc.id)}
          kind={isQuote ? "quote" : "invoice"}
          taxMode={organization.taxMode}
          today={today}
          head={{
            title: customer.name,
            sub: (
              <>
                {addressText ?? <span className="text-amber-700">Noch keine Adresse hinterlegt</span>}
                {!isQuote && ` · Zahlungsziel ${customer.paymentTermDays} Tage`}
                {" · "}<Link href={`/kunden/${customer.id}`} className="link">Kundenakte</Link>
              </>
            ),
          }}
          notice={(parent?.kind === "quote" || abo) ? (
            <>
              {parent?.kind === "quote" && <p className="text-sm text-neutral-600">Aus Angebot <Link href={`/angebote/${parent.id}`} className="link">{parent.number}</Link></p>}
              {abo && (
                <Callout>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p>
                      Aus dem Abo <Link href={`/rechnungen/abos/${abo.id}`} className="link">{abo.title}</Link>.
                      {" "}Preis oder Text geändert? Dann für alle weiteren Rechnungen übernehmen.
                    </p>
                    <form action={adoptLinesFromDraft.bind(null, doc.id)}><SubmitButton>Positionen fürs Abo übernehmen</SubmitButton></form>
                  </div>
                </Callout>
              )}
            </>
          ) : undefined}
          snapshot={snapshot}
          hints={!isQuote && !organization.iban ? [{ text: "Deine Bankverbindung fehlt, der Kunde weiß sonst nicht, wohin er zahlen soll.", href: "/einstellungen/bank" }] : []}
          send={{
            configured: !!smtp,
            to: customer.email ?? "",
            subject: documentMail({ kind: doc.kind, number: preview, issueDate: today, dueDate: null, grossCents: 0, snapshot }).subject,
            file: `${label}-${preview ?? "Entwurf"}.pdf`,
            fileKind: !isQuote && customer.einvoiceFormat === "zugferd" ? "PDF mit E-Rechnung (ZUGFeRD)" : "PDF",
          }}
          pdfHref={`${base}/${doc.id}/pdf`}
          initial={{
            serviceFrom: doc.serviceFrom ?? "", serviceTo: doc.serviceTo ?? "", note: doc.note ?? "",
            lines: lines.map((l) => ({
              description: l.description, quantity: l.quantity, unit: l.unit, unitPriceNetCents: l.unitPriceNetCents, vatRate: l.vatRate,
              jobId: l.jobId, serviceId: l.serviceId, expenseId: l.expenseId,
            })),
          }}
          openJobs={isQuote ? [] : jobs.map((j) => ({
            jobId: j.id, date: j.date, description: jobLineDescription(j), quantity: j.quantity, unit: j.unit,
            unitPriceNetCents: j.unitPriceNetCents, vatRate: vat, serviceId: j.serviceId, expenseId: null,
          }))}
          expenses={exp.map((e) => ({
            expenseId: e.id, jobId: e.jobId!, rebill: e.rebill, label: e.description?.trim() ? `${e.description.trim()} · ${e.supplier}` : e.supplier,
            line: { ...expenseLine(e, organization.taxMode), vatRate: vat, jobId: null, serviceId: null },
          }))}
          services={svc}
          units={UNITS}
        />
      </main>
    );
  }

  const snap = doc.snapshot as InvoiceSnapshot;
  const today = todayLocal();
  const isOpen = doc.status === "finalized" || doc.status === "sent";
  const overdue = doc.kind === "invoice" && isOpen && doc.dueDate != null && doc.dueDate < today;
  const related = await db.select({ id: documents.id, number: documents.number, kind: documents.kind, status: documents.status, createdAt: documents.createdAt }).from(documents)
    .where(and(eq(documents.referencesDocumentId, doc.id), eq(documents.organizationId, organization.id)));
  const docPath = (d: { id: string; kind: string }) => `${d.kind === "quote" ? "/angebote" : "/rechnungen"}/${d.id}`;
  const title = doc.kind === "cancellation" ? "Stornorechnung" : isQuote ? "Angebot" : "Rechnung";
  const eIssues = isQuote ? ["Für Angebote gibt es keine E-Rechnung."] : xrechnungIssues(toOutgoingEInvoice(doc, lines, customer));
  // ZUGFeRD steckt im PDF selbst; null heißt: Kunde will XRechnung oder nur PDF.
  const zugferd = isQuote ? null : zugferdFor(data);
  const notices = doc.kind === "invoice"
    ? await db.select().from(dunningNotices).where(eq(dunningNotices.documentId, doc.id)).orderBy(dunningNotices.level)
    : [];
  const quoteExpired = isQuote && isOpen && doc.dueDate != null && doc.dueDate < today;
  const expenseIds = lines.map((l) => l.expenseId).filter((x): x is string => Boolean(x));
  const jobIds = lines.map((l) => l.jobId).filter((x): x is string => Boolean(x));
  const [smtp, mails, [receipts], protocols, paper] = await Promise.all([
    loadSmtp(organization.id),
    db.select().from(sentEmails).where(and(eq(sentEmails.documentId, doc.id), eq(sentEmails.organizationId, organization.id))).orderBy(desc(sentEmails.sentAt)),
    doc.kind === "invoice" && expenseIds.length
      ? db.select({ count: sql<number>`count(*)::int` }).from(files).where(and(eq(files.organizationId, organization.id), inArray(files.expenseId, expenseIds)))
      : [{ count: 0 }],
    doc.kind === "invoice" ? completedHandovers(organization.id, jobIds) : [],
    documentInput(organization, data),
  ]);
  const history = documentHistory({ doc, pays: data.payments, mails, notices, related, today });
  const mailOptions: MailOption[] = [
    { value: "document", label: `${title} ${doc.number} (PDF)`, ...documentMail(doc, parent?.number) },
    ...notices.map((n) => ({ value: n.id, label: `${DUNNING_LEVELS[n.level]} vom ${formatDate(n.issuedOn)} (PDF)`, ...dunningMail(doc, n) })),
  ];
  const unsentNotice = [...notices].reverse().find((n) => !n.sentAt);
  const lastNotice = notices.at(-1);
  const nextLevel = notices.length < DUNNING_LEVELS.length ? DUNNING_LEVELS[notices.length] : null;
  const pdfHref = `${base}/${doc.id}/pdf`;
  const menu: MenuLink[] = [
    { href: pdfHref, label: "PDF ansehen", file: true },
    ...(eIssues.length === 0 ? [{ href: `/rechnungen/${doc.id}/xrechnung`, label: "E-Rechnung (XRechnung)", file: true }] : []),
    ...(isOpen ? [{ href: "#versand", label: "Per E-Mail senden" }] : []),
    ...(overdue && nextLevel ? [{ href: "#mahnwesen", label: `${nextLevel} erstellen` }] : []),
  ];
  const pill = doc.kind === "invoice"
    ? <StatusPill tone={overdue ? "danger" : doc.status === "paid" ? "success" : "neutral"}>{overdue ? "Überfällig" : DOC_STATUS_LABEL[doc.status]}</StatusPill>
    : isQuote
      ? <StatusPill tone={doc.status === "accepted" ? "success" : quoteExpired ? "warning" : "neutral"}>{quoteExpired ? "Abgelaufen" : QUOTE_STATUS_LABEL[doc.status]}</StatusPill>
      : null;
  const facts = [
    doc.issueDate ? `vom ${formatDate(doc.issueDate)}` : null,
    doc.dueDate && isOpen ? `${isQuote ? "gültig bis" : "fällig am"} ${formatDate(doc.dueDate)}` : null,
    doc.kind === "invoice" && isOpen && data.paid > 0 ? `offen ${formatEuro(data.open)}` : null,
  ].filter(Boolean);

  return (
    <main className="mx-auto max-w-6xl p-6">
      <BackLink href={base}>{isQuote ? "Angebote" : "Rechnungen"}</BackLink>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-neutral-600">
            <span className="tabular-nums">{title} <Morph name={docMorph(doc).nr}>{doc.number}</Morph></span>{pill}
          </p>
          <h1 className="page-title mt-1 tabular-nums"><Morph name={docMorph(doc).betrag}>{formatEuro(doc.grossCents)}</Morph></h1>
          <p className="mt-1 text-sm text-neutral-600">
            <Morph name={morphName("kunde", customer.id)}><Link href={`/kunden/${customer.id}`} transitionTypes={FORWARD} className="link">{snap.buyer.name}</Link></Morph>
            {facts.length > 0 && <span className="tabular-nums"> · {facts.join(" · ")}</span>}
          </p>
          {parent && (
            <p className="mt-1 text-sm text-neutral-600">
              {parent.kind === "quote" ? "Aus Angebot " : "Storniert Rechnung "}
              <Link href={docPath(parent)} className="link">{parent.number}</Link>
            </p>
          )}
          {abo && (
            <p className="mt-1 text-sm text-neutral-600">Gehört zum Abo <Link href={`/rechnungen/abos/${abo.id}`} className="link">{abo.title}</Link></p>
          )}
          {related.map((c) => (
            <p key={c.id} className="mt-1 text-sm text-neutral-600">
              {c.kind === "cancellation" ? "Storniert durch " : "Rechnung "}
              <Link href={docPath(c)} className="link">{c.number ?? "Entwurf"}</Link>
            </p>
          ))}
        </div>
        <DocumentActions
          menu={menu}
          payment={doc.kind === "invoice" && isOpen ? {
            action: addPayment.bind(null, doc.id),
            openAmount: (data.open / 100).toFixed(2).replace(".", ","),
            today,
            hint: `Offen ${formatEuro(data.open)}, fällig am ${formatDate(doc.dueDate)}.${snap.seller.iban ? ` Konto ${formatIban(snap.seller.iban)}.` : ""}`,
          } : undefined}
          cancel={doc.kind === "invoice" && isOpen && data.payments.length === 0 ? cancelInvoice.bind(null, doc.id) : undefined}
        />
      </header>

      {sp.festgeschrieben && <Flash param="festgeschrieben">{title} {doc.number} festgeschrieben</Flash>}
      {sp.gesendet && <Flash param="gesendet">{title} {doc.number} festgeschrieben und gesendet</Flash>}
      <div className="mt-4 space-y-3 empty:hidden">
        {sp["nicht-gesendet"] && isOpen && (
          <Callout tone="warning">
            {title} {doc.number} ist festgeschrieben, aber die E-Mail ging nicht raus. <a href="#versand" className="link">Unten erneut senden</a>, dann siehst du auch den Grund.
          </Callout>
        )}
        {zugferd && "xml" in zugferd && (
          <Callout tone="success">
            Das PDF enthält die E-Rechnung (ZUGFeRD). Firmenkunden können es direkt in ihre Buchhaltung übernehmen.
          </Callout>
        )}
        {zugferd && "reason" in zugferd && (
          <Callout tone="neutral">
            Das PDF enthält noch keine E-Rechnung (ZUGFeRD): {zugferd.reason}{" "}
            <Link href="/einstellungen" className="link">Einstellungen ergänzen</Link>. Als Kleinunternehmer darfst du ein normales PDF schicken; Firmenkunden müssen dem aber zustimmen.
          </Callout>
        )}
        {eIssues.length > 0 && !isQuote && customer.einvoiceFormat === "xrechnung" && (
          <Callout tone="neutral">
            E-Rechnung (XRechnung) ist für diese Rechnung nicht verfügbar: {eIssues.join(" ")} Als Kleinunternehmer musst du keine E-Rechnungen ausstellen; ein PDF reicht.
          </Callout>
        )}
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          {overdue && (
            <Panel title="Mahnwesen" id="mahnwesen">
              <p className="mb-3 text-sm text-neutral-600">
                Seit {formatDate(doc.dueDate)} überfällig, offen sind {formatEuro(data.open)}.
                {nextLevel && !(lastNotice && lastNotice.dueDate >= today) && ` Erstelle die ${nextLevel} mit einer neuen Zahlungsfrist von ${DUNNING_DAYS} Tagen.`}
              </p>
              {!nextLevel ? (
                <p className="text-sm text-neutral-600">Alle Mahnstufen sind ausgeschöpft. Als Nächstes bleiben das gerichtliche Mahnverfahren (online-mahnantrag.de) oder ein Inkassobüro.</p>
              ) : lastNotice && lastNotice.dueDate >= today ? (
                <p className="text-sm text-neutral-600">Die Frist der {DUNNING_LEVELS[lastNotice.level]} läuft noch bis {formatDate(lastNotice.dueDate)}. Danach kannst du die {nextLevel} erstellen.</p>
              ) : (
                <ActionButton action={createDunning.bind(null, doc.id)} label={`${nextLevel} erstellen`} primary />
              )}
            </Panel>
          )}

          {isQuote && isOpen && (
            <Panel title="Wie hat der Kunde entschieden?">
              <p className="mb-3 text-sm text-neutral-600">
                {quoteExpired ? "Das Angebot ist abgelaufen. Du kannst es trotzdem noch annehmen, wenn der Kunde zusagt." : `Gültig bis ${formatDate(doc.dueDate)}.`}
                {" "}Bei Zusage wird ein Rechnungsentwurf mit denselben Positionen angelegt.
              </p>
              <div className="flex flex-wrap gap-2">
                <form action={quoteToInvoice.bind(null, doc.id)}><SubmitButton variant="primary">Angenommen: Rechnung erstellen</SubmitButton></form>
                <form action={declineQuote.bind(null, doc.id)}><SecondaryButton>Abgelehnt</SecondaryButton></form>
              </div>
            </Panel>
          )}

          <Panel title="Positionen">
            <ul className="divide-y divide-neutral-100 text-sm">
              {lines.map((l) => (
                <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 py-2 sm:grid-cols-[minmax(0,1fr)_auto_6rem]">
                  <span className="whitespace-pre-line">{l.description}</span>
                  <span className="text-right tabular-nums sm:order-last">{formatEuro(l.lineNetCents)}</span>
                  <span className="text-xs tabular-nums text-neutral-600 sm:text-right sm:text-sm">{l.quantity.toLocaleString("de-DE")} {l.unit} × {formatEuro(l.unitPriceNetCents)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 border-t border-neutral-200 pt-3 text-right text-sm">
              {doc.vatCents !== 0 && <p>Netto {formatEuro(doc.netCents)} · USt. {formatEuro(doc.vatCents)}</p>}
              <p className="font-semibold">Gesamt {formatEuro(doc.grossCents)}</p>
              {snap.notes.map((n) => <p key={n} className="text-xs text-muted">{n}</p>)}
            </div>
          </Panel>

          {isOpen && (
            <Panel title="Per E-Mail senden" id="versand">
              <SendMail
                action={sendDocumentMail.bind(null, doc.id)}
                options={mailOptions}
                defaultTo={customer.email ?? ""}
                xmlAvailable={!isQuote && eIssues.length === 0}
                xmlDefault={customer.einvoiceFormat === "xrechnung"}
                configured={!!smtp}
                initialOpen={unsentNotice?.id}
                receiptCount={receipts?.count ?? 0}
                protocolCount={protocols.length}
              />
            </Panel>
          )}

          {doc.kind === "invoice" && doc.status !== "cancelled" && !abo && (
            <Panel title="Regelmäßig wiederholen" id="abo">
              <details>
                <summary className="cursor-pointer text-sm text-neutral-700">
                  Bekommt {customer.name} das jeden Monat (oder jedes Quartal, jedes Jahr)? Dann legt die App die nächsten Rechnungen als Entwurf an.
                </summary>
                <div className="mt-3">
                  <RecurringForm
                    action={createRecurringFromDocument.bind(null, doc.id)}
                    submitLabel="Abo anlegen"
                    values={{
                      title: (lines[0]?.description.split("\n")[0] ?? "").slice(0, 120), intervalMonths: "1", nextDate: firstOfNextMonth(today),
                      endDate: "", inAdvance: "nachhinein",
                    }}
                  />
                </div>
              </details>
            </Panel>
          )}
        </div>

        <aside className="space-y-4">
          <a href={pdfHref} target="_blank" rel="noopener" className="group hidden lg:block">
            {/* Die Vorschau ist Bild, nicht Text: der Name des Links ist die Zeile darunter */}
            <div aria-hidden="true">
              <InvoicePaper input={paper} className="rounded-lg shadow-card ring-1 ring-black/5 transition-transform duration-(--dur-fast) ease-out group-hover:-translate-y-0.5" />
            </div>
            <span className="mt-2 block text-center text-xs text-muted">{title} als PDF öffnen</span>
          </a>
          <Panel title="Verlauf"><Timeline items={history} /></Panel>
        </aside>
      </div>
    </main>
  );
}

function firstOfNextMonth(today: string) {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}
