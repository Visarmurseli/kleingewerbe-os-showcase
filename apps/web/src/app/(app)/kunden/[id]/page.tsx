import type { Metadata } from "next";
import { ConfirmButton } from "@/components/confirm-button";
import { and, asc, desc, eq, gte, lt, sql } from "@kos/db";
import { formatEuro, jobValue, todayLocal, localToUtc, utcToLocal } from "@kos/core";
import { addresses, appointments, contacts, customers, documents, jobs, payments, records } from "@kos/db/schema";
import { RECORD_CATEGORIES, type RecordCategory } from "@kos/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DataTable } from "@/components/data-table";
import { BackLink, LinkButton, Panel, SecondaryButton } from "@/components/form";
import { docMorph, Morph, morphName } from "@/components/motion";
import { IconMail, IconMore, IconNavigate, IconPhone } from "@/components/icons";
import { Menu, type MenuLink } from "@/components/menu";
import { NavigateLink } from "@/components/navigate";
import { EmptyState, StatusPill } from "@/components/states";
import { Tabs } from "@/components/tabs";
import { Timeline, type TimelineItem } from "@/components/timeline";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { DOC_STATUS_LABEL, formatDate, QUOTE_STATUS_LABEL } from "@/lib/invoices";
import { INCOME_KINDS } from "@/lib/income-labels";
import { customerIncomes } from "@/lib/incomes";
import { requireOrganization } from "@/lib/session";
import { removeAddress, removeContact, setArchived } from "../actions";
import { AddAddressForm, AddContactForm } from "./sub-forms";

export const metadata: Metadata = { title: "Kunde" };

const formatLabel = { zugferd: "ZUGFeRD", xrechnung: "XRechnung", pdf: "Nur PDF" } as const;
const kindLabel = { invoice: "Rechnung", quote: "Angebot", cancellation: "Storno", credit_note: "Gutschrift" } as const;
const TABS = { uebersicht: "Überblick", verlauf: "Verlauf", dokumente: "Dokumente", kontakt: "Kontakte und Adressen" } as const;
type Tab = keyof typeof TABS;

/** „Autohaus Berger GmbH“ → „AB“, „Anna Weber“ → „AW“ */
const monogram = (name: string) =>
  name.replace(/\b(GmbH|UG|AG|KG|OHG|GbR|e\.?\s?K\.?|mbH|Co\.?)\b/gi, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

export default async function Kundenakte({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ reiter?: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { reiter } = await searchParams;
  const tab: Tab = reiter && reiter in TABS ? (reiter as Tab) : "uebersicht";
  const { organization } = await requireOrganization();
  const [c] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, id), eq(customers.organizationId, organization.id)))
    .limit(1);
  if (!c) notFound();
  const today = todayLocal();
  const year = today.slice(0, 4);
  const paidSum = sql<number>`coalesce((select sum(p.amount_cents) from ${payments} p where p.document_id = "documents"."id"), 0)::int`;
  const openInvoice = sql`${documents.kind} = 'invoice' and ${documents.status} in ('finalized', 'sent')`;

  const [contactRows, addressRows, upcoming, jobRows, recordRows, docRows, [sums], [paidThisYear], payRows, pastAppointments, incomeRows] = await Promise.all([
    db.select().from(contacts).where(eq(contacts.customerId, c.id)).orderBy(asc(contacts.createdAt)),
    db.select().from(addresses).where(eq(addresses.customerId, c.id)).orderBy(asc(addresses.kind), asc(addresses.createdAt)),
    db.select().from(appointments)
      .where(and(eq(appointments.customerId, c.id), gte(appointments.startsAt, localToUtc(today, "00:00"))))
      .orderBy(asc(appointments.startsAt)).limit(10),
    db.select().from(jobs).where(and(eq(jobs.customerId, c.id), eq(jobs.organizationId, organization.id))).orderBy(desc(jobs.date)).limit(100),
    db.select().from(records).where(and(eq(records.customerId, c.id), eq(records.organizationId, organization.id), sql`${records.deletedAt} is null`))
      .orderBy(desc(records.documentDate)).limit(50),
    db.select({ id: documents.id, kind: documents.kind, number: documents.number, status: documents.status, issueDate: documents.issueDate, dueDate: documents.dueDate, grossCents: documents.grossCents, paid: paidSum })
      .from(documents)
      .where(and(eq(documents.customerId, c.id), eq(documents.organizationId, organization.id)))
      .orderBy(desc(sql`coalesce(${documents.issueDate}, ${documents.createdAt}::date)`), desc(documents.createdAt))
      .limit(100),
    // Offen und überfällig über alle Rechnungen, nicht nur über die angezeigten
    db.select({
      open: sql<number>`(coalesce(sum(${documents.grossCents} - ${paidSum}) filter (where ${openInvoice}), 0))::int`,
      overdue: sql<number>`(coalesce(sum(${documents.grossCents} - ${paidSum}) filter (where ${openInvoice} and ${documents.dueDate} < ${today}), 0))::int`,
    }).from(documents).where(and(eq(documents.customerId, c.id), eq(documents.organizationId, organization.id))),
    db.select({ sum: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int` })
      .from(payments)
      .innerJoin(documents, eq(payments.documentId, documents.id))
      .where(and(eq(documents.customerId, c.id), eq(payments.organizationId, organization.id), gte(payments.paidOn, `${year}-01-01`))),
    tab === "verlauf"
      ? db.select({ id: payments.id, paidOn: payments.paidOn, amountCents: payments.amountCents, documentId: documents.id, number: documents.number })
        .from(payments).innerJoin(documents, eq(payments.documentId, documents.id))
        .where(and(eq(documents.customerId, c.id), eq(payments.organizationId, organization.id))).orderBy(desc(payments.paidOn)).limit(50)
      : [],
    tab === "verlauf"
      ? db.select().from(appointments)
        .where(and(eq(appointments.customerId, c.id), lt(appointments.startsAt, localToUtc(today, "00:00")), sql`${appointments.status} <> 'cancelled'`))
        .orderBy(desc(appointments.startsAt)).limit(50)
      : [],
    customerIncomes(organization.id, c.id),
  ]);
  const openJobs = jobRows.filter((j) => j.status === "done");
  const openJobSum = openJobs.reduce((s, j) => s + jobValue(j.quantity, j.unitPriceNetCents), 0);
  const receivedThisYear = incomeRows.filter((i) => !i.cancelledAt && i.receivedOn && i.receivedOn >= `${year}-01-01`).reduce((s, i) => s + i.grossCents, 0);
  const openDocs = docRows.filter((d) => d.kind === "invoice" && (d.status === "finalized" || d.status === "sent"));
  const billing = addressRows.find((a) => a.kind === "billing") ?? addressRows[0];
  const place = billing ? `${billing.street}, ${billing.postalCode} ${billing.city}` : null;
  const docPath = (d: { id: string; kind: string }) => `${d.kind === "quote" ? "/angebote" : "/rechnungen"}/${d.id}`;
  const tabHref = (t: Tab) => (t === "uebersicht" ? `/kunden/${c.id}` : `/kunden/${c.id}?reiter=${t}`);

  const primary = openJobs.length > 0
    ? <LinkButton href={`/rechnungen/neu?kunde=${c.id}`} primary>Rechnung schreiben</LinkButton>
    : <LinkButton href={`/einsaetze/neu?kunde=${c.id}`} primary>Einsatz erfassen</LinkButton>;
  const menu: MenuLink[] = [
    { href: `/kunden/${c.id}/bearbeiten`, label: "Bearbeiten" },
    openJobs.length > 0 ? { href: `/einsaetze/neu?kunde=${c.id}`, label: "Einsatz erfassen" } : { href: `/rechnungen/neu?kunde=${c.id}`, label: "Rechnung schreiben" },
    { href: `/angebote/neu?kunde=${c.id}`, label: "Angebot schreiben" },
    { href: `/termine/neu?kunde=${c.id}`, label: "Termin anlegen" },
    { href: `/einnahmen/neu?kunde=${c.id}`, label: "Gutschrift erfassen", sub: `Wenn ${c.name} selbst abrechnet` },
    { href: `/unterlagen?kunde=${c.id}`, label: "Unterlage hinzufügen" },
  ];

  return (
    <main className="mx-auto max-w-4xl p-6">
      <BackLink href="/kunden">Kunden</BackLink>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-neutral-200 text-lg font-semibold text-neutral-700">{monogram(c.name)}</span>
          <div className="min-w-0">
            <h1 className="page-title"><Morph name={morphName("kunde", c.id)}>{c.name}</Morph></h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-neutral-600">
              {[billing?.city, c.customerNumber, c.type === "company" ? "Firma" : "Privat"].filter(Boolean).join(" · ")}
              {c.archivedAt && <StatusPill tone="warning">Archiviert</StatusPill>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {primary}
          <Menu items={menu} label="Weitere Aktionen" className="btn-secondary size-9 px-0"><IconMore width={18} height={18} /></Menu>
        </div>
      </header>

      {(c.phone || c.email || place) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="btn-secondary"><IconPhone width={16} height={16} />Anrufen</a>}
          {c.email && <a href={`mailto:${c.email}`} className="btn-secondary"><IconMail width={16} height={16} />E-Mail</a>}
          {place && <NavigateLink address={place} className="btn-secondary"><IconNavigate width={16} height={16} />Navi</NavigateLink>}
        </div>
      )}

      <dl className="mt-6 grid grid-cols-3 gap-3">
        <Figure label={`Umsatz ${year}`} value={formatEuro((paidThisYear?.sum ?? 0) + receivedThisYear)} />
        <Figure label="Offen" value={formatEuro(sums?.open ?? 0)} />
        <Figure label="Überfällig" value={formatEuro(sums?.overdue ?? 0)} danger={(sums?.overdue ?? 0) > 0} />
      </dl>

      <Tabs className="mt-6" name="akte" label={`Akte ${c.name}`} items={(Object.keys(TABS) as Tab[]).map((t) => ({
        href: tabHref(t), label: TABS[t], short: t === "kontakt" ? "Kontakte" : undefined, active: t === tab, count: t === "dokumente" ? docRows.length + incomeRows.length + recordRows.length : undefined,
      }))} />

      <div className="mt-4">
        {tab === "uebersicht" && (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title={`Noch abzurechnen${openJobs.length ? `: ${formatEuro(openJobSum)}` : ""}`}>
              {openJobs.length === 0 ? (
                <p className="text-sm text-neutral-600">Keine offenen Einsätze.</p>
              ) : (
                <>
                  <ul className="space-y-2 text-sm">
                    {openJobs.map((j) => (
                      <li key={j.id} className="flex justify-between gap-3">
                        <Link href={`/einsaetze/${j.id}`} className="min-w-0 hover:underline">
                          <span className="tabular-nums text-neutral-600">{formatDate(j.date)}</span> · {j.description}
                        </Link>
                        <span className="tabular-nums">{formatEuro(jobValue(j.quantity, j.unitPriceNetCents))}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-sm text-neutral-600">
                    Rechnet {c.name} selbst ab? Dann <Link href={`/einnahmen/neu?kunde=${c.id}`} className="link">Gutschrift erfassen</Link>.
                  </p>
                </>
              )}
            </Panel>

            <Panel title="Offene Rechnungen">
              {openDocs.length === 0 ? (
                <p className="text-sm text-neutral-600">Keine offenen Rechnungen.</p>
              ) : (
                <ul className="divide-y divide-neutral-100 text-sm">
                  {openDocs.map((d) => {
                    const overdue = d.dueDate && d.dueDate < today;
                    return (
                      <li key={d.id}>
                        <Link href={docPath(d)} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 hover:underline">
                          <span className="font-medium tabular-nums">{d.number}</span>
                          {overdue ? <StatusPill tone="danger">Überfällig</StatusPill> : <span className="text-xs text-muted tabular-nums">fällig {formatDate(d.dueDate)}</span>}
                          <span className="ml-auto tabular-nums">{formatEuro(d.grossCents - d.paid)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            <Panel title="Nächste Termine" action={<Link href={`/termine/neu?kunde=${c.id}`} className="text-sm link">+ Termin</Link>}>
              {upcoming.length === 0 ? (
                <p className="text-sm text-neutral-600">Keine anstehenden Termine.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {upcoming.map((a) => {
                    const l = utcToLocal(a.startsAt);
                    return (
                      <li key={a.id}>
                        <Link href={`/termine/${a.id}`} className="hover:underline">
                          <span className="tabular-nums text-neutral-600">{formatDate(l.date)} {l.time}</span> · {a.title}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            {c.notes && (
              <Panel title="Notiz">
                <p className="whitespace-pre-wrap text-sm text-neutral-700">{c.notes}</p>
              </Panel>
            )}
          </div>
        )}

        {tab === "verlauf" && (
          <Panel title="Verlauf">
            {(() => {
              const items: TimelineItem[] = [
                ...jobRows.map((j): TimelineItem => ({
                  key: `j${j.id}`, date: j.date,
                  title: <Link href={`/einsaetze/${j.id}`} className="hover:underline">Einsatz: {j.description}</Link>,
                  detail: `${formatEuro(jobValue(j.quantity, j.unitPriceNetCents))} · ${j.status === "invoiced" ? "abgerechnet" : j.status === "done" ? "noch abzurechnen" : "geplant"}`,
                })),
                ...pastAppointments.map((a): TimelineItem => ({
                  key: `a${a.id}`, ...utcToLocal(a.startsAt),
                  title: <Link href={`/termine/${a.id}`} className="hover:underline">Termin: {a.title}</Link>,
                })),
                ...docRows.filter((d) => d.issueDate).map((d): TimelineItem => ({
                  key: `d${d.id}`, date: d.issueDate!,
                  title: <Link href={docPath(d)} className="hover:underline">{kindLabel[d.kind]} {d.number} über {formatEuro(d.grossCents)}</Link>,
                  detail: d.kind === "quote" ? QUOTE_STATUS_LABEL[d.status] : d.kind === "invoice" ? DOC_STATUS_LABEL[d.status] : undefined,
                })),
                ...payRows.map((p): TimelineItem => ({
                  key: `p${p.id}`, date: p.paidOn, tone: "success",
                  title: <Link href={`/rechnungen/${p.documentId}`} className="hover:underline">Zahlung über {formatEuro(p.amountCents)} auf {p.number}</Link>,
                })),
                ...incomeRows.map((i): TimelineItem => ({
                  key: `i${i.id}`, date: i.date, tone: i.cancelledAt ? "neutral" : "success",
                  title: <Link href={`/einnahmen/${i.id}`} className="hover:underline">{INCOME_KINDS[i.kind].short}{i.reference ? ` ${i.reference}` : ""} über {formatEuro(i.grossCents)}</Link>,
                  detail: i.cancelledAt ? "storniert" : i.receivedOn ? `eingegangen ${formatDate(i.receivedOn)}` : "noch nicht eingegangen",
                })),
                ...recordRows.map((r): TimelineItem => ({
                  key: `r${r.id}`, date: r.documentDate,
                  title: <Link href={`/unterlagen/${r.id}`} className="hover:underline">Unterlage: {r.title}</Link>,
                  detail: RECORD_CATEGORIES[r.category as RecordCategory]?.label,
                })),
              ].sort((a, b) => -`${a.date} ${a.time ?? "12:00"}`.localeCompare(`${b.date} ${b.time ?? "12:00"}`)).slice(0, 60);
              return items.length === 0
                ? <p className="text-sm text-neutral-600">Noch nichts passiert. Einsätze, Rechnungen, Zahlungen und Termine erscheinen hier in zeitlicher Folge.</p>
                : <Timeline items={items} />;
            })()}
          </Panel>
        )}

        {tab === "dokumente" && (
          <div className="space-y-6">
            <section>
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="text-[1.0625rem] font-semibold">Rechnungen und Angebote</h2>
                <Link href={`/rechnungen/neu?kunde=${c.id}`} className="text-sm link">+ Rechnung</Link>
              </div>
              {docRows.length === 0 ? (
                <EmptyState title="Noch keine Rechnungen oder Angebote." />
              ) : (
                <DataTable
                  label={`Rechnungen und Angebote von ${c.name}`}
                  rows={docRows}
                  rowKey={(d) => d.id}
                  href={docPath}
                  columns={[
                    { key: "nummer", label: "Nummer", className: "whitespace-nowrap", cell: (d) => <span className="font-medium tabular-nums"><Morph name={docMorph(d).nr} at="lg">{d.number ?? "Entwurf"}</Morph></span> },
                    { key: "art", label: "Art", className: "w-full", cell: (d) => kindLabel[d.kind] },
                    { key: "datum", label: "Datum", className: "whitespace-nowrap tabular-nums", cell: (d) => formatDate(d.issueDate) || "–" },
                    { key: "status", label: "Status", className: "whitespace-nowrap", cell: (d) => <DocStatus d={d} today={today} /> },
                    { key: "betrag", label: "Betrag", numeric: true, className: "whitespace-nowrap", cell: (d) => <Morph name={docMorph(d).betrag} at="lg">{formatEuro(d.grossCents)}</Morph> },
                  ]}
                  mobile={(d) => ({
                    title: <span className="tabular-nums"><Morph name={docMorph(d).nr} at="mobile">{d.number ?? "Entwurf"}</Morph></span>,
                    amount: <Morph name={docMorph(d).betrag} at="mobile">{formatEuro(d.grossCents)}</Morph>,
                    meta: <><DocStatus d={d} today={today} /><span>{kindLabel[d.kind]}</span>{d.issueDate && <span className="tabular-nums">{formatDate(d.issueDate)}</span>}</>,
                  })}
                />
              )}
            </section>

            {incomeRows.length > 0 && (
              <section>
                <h2 className="mb-2 text-[1.0625rem] font-semibold">Gutschriften und Zahlungen ohne Rechnung</h2>
                <DataTable
                  label={`Gutschriften von ${c.name}`}
                  rows={incomeRows}
                  rowKey={(i) => i.id}
                  href={(i) => `/einnahmen/${i.id}`}
                  rowClassName={(i) => (i.cancelledAt ? "text-muted" : "")}
                  columns={[
                    { key: "beleg", label: "Beleg", className: "whitespace-nowrap", cell: (i) => <span className="font-medium tabular-nums">{i.reference ?? formatDate(i.date)}</span> },
                    { key: "art", label: "Art", className: "w-full", cell: (i) => INCOME_KINDS[i.kind].short },
                    { key: "datum", label: "Datum", className: "whitespace-nowrap tabular-nums", cell: (i) => formatDate(i.date) },
                    { key: "status", label: "Status", className: "whitespace-nowrap", cell: (i) => (i.cancelledAt ? "storniert" : i.receivedOn ? `eingegangen ${formatDate(i.receivedOn)}` : <StatusPill tone="warning">Noch offen</StatusPill>) },
                    { key: "betrag", label: "Betrag", numeric: true, className: "whitespace-nowrap", cell: (i) => formatEuro(i.grossCents) },
                  ]}
                  mobile={(i) => ({
                    title: <span className="tabular-nums">{i.reference ?? INCOME_KINDS[i.kind].short}</span>,
                    amount: formatEuro(i.grossCents),
                    meta: <><span className="tabular-nums">{formatDate(i.date)}</span><span>{i.cancelledAt ? "storniert" : i.receivedOn ? "eingegangen" : "noch offen"}</span></>,
                  })}
                />
              </section>
            )}

            <section>
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="text-[1.0625rem] font-semibold">Unterlagen</h2>
                <Link href={`/unterlagen?kunde=${c.id}`} className="text-sm link">+ Unterlage</Link>
              </div>
              {recordRows.length === 0 ? (
                <EmptyState title="Noch keine Verträge oder Schreiben zu diesem Kunden." />
              ) : (
                <DataTable
                  label={`Unterlagen zu ${c.name}`}
                  rows={recordRows}
                  rowKey={(r) => r.id}
                  href={(r) => `/unterlagen/${r.id}`}
                  columns={[
                    { key: "titel", label: "Titel", className: "w-full", cell: (r) => <span className="font-medium">{r.title}</span> },
                    { key: "art", label: "Art", className: "whitespace-nowrap", cell: (r) => RECORD_CATEGORIES[r.category as RecordCategory]?.label },
                    { key: "datum", label: "Datum", className: "whitespace-nowrap tabular-nums", cell: (r) => formatDate(r.documentDate) },
                  ]}
                  mobile={(r) => ({
                    title: r.title,
                    meta: <><span>{RECORD_CATEGORIES[r.category as RecordCategory]?.label}</span><span className="tabular-nums">{formatDate(r.documentDate)}</span></>,
                  })}
                />
              )}
            </section>
          </div>
        )}

        {tab === "kontakt" && (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Stammdaten" action={<Link href={`/kunden/${c.id}/bearbeiten`} className="text-sm link">Bearbeiten</Link>}>
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <Item label="E-Mail" value={c.email} />
                <Item label="Telefon" value={c.phone} />
                <Item label={organization.taxMode === "regel" ? "Stundensatz netto" : "Stundensatz"} value={c.hourlyRateCents != null ? formatEuro(c.hourlyRateCents) : null} />
                <Item label="Zahlungsziel" value={`${c.paymentTermDays} Tage`} />
                <Item label="USt-IdNr." value={c.vatId} />
                <Item label="Rechnungsformat" value={formatLabel[c.einvoiceFormat]} />
                {c.leitwegId && <Item label="Leitweg-ID" value={c.leitwegId} />}
              </dl>
              {c.notes && <p className="mt-4 whitespace-pre-wrap text-sm text-neutral-700">{c.notes}</p>}
            </Panel>

            <Panel title="Adressen">
              {addressRows.length === 0 && <p className="text-sm text-neutral-600">Noch keine Adresse. Für Rechnungen wird eine Rechnungsadresse gebraucht.</p>}
              <ul className="space-y-3">
                {addressRows.map((a) => (
                  <li key={a.id} className="flex items-start justify-between gap-3 text-sm">
                    <span>
                      <span className="text-xs font-medium uppercase text-muted">
                        {a.kind === "billing" ? "Rechnungsadresse" : "Einsatzort"}{a.label ? ` · ${a.label}` : ""}
                      </span>
                      <br />
                      {a.street}, {a.postalCode} {a.city}
                    </span>
                    <ConfirmButton variant="link" action={removeAddress.bind(null, c.id, a.id)} label="Entfernen" question="Adresse entfernen?" confirmLabel="Entfernen" />
                  </li>
                ))}
              </ul>
              <AddAddressForm customerId={c.id} />
            </Panel>

            <Panel title="Ansprechpartner">
              {contactRows.length === 0 && <p className="text-sm text-neutral-600">Noch keine Ansprechpartner.</p>}
              <ul className="space-y-3">
                {contactRows.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 text-sm">
                    <span>
                      <span className="font-medium">{p.name}</span>
                      {p.role && <span className="text-muted"> · {p.role}</span>}
                      <br />
                      <span className="text-neutral-600">{[p.email, p.phone].filter(Boolean).join(" · ")}</span>
                    </span>
                    <ConfirmButton variant="link" action={removeContact.bind(null, c.id, p.id)} label="Entfernen" question="Ansprechpartner entfernen?" confirmLabel="Entfernen" />
                  </li>
                ))}
              </ul>
              <AddContactForm customerId={c.id} />
            </Panel>

            <Panel title={c.archivedAt ? "Archiviert" : "Archivieren"}>
              <p className="mb-3 text-sm text-neutral-600">
                {c.archivedAt
                  ? "Der Kunde erscheint nicht mehr in Auswahllisten. Rechnungen und Verlauf bleiben erhalten."
                  : `Arbeitest du nicht mehr mit ${c.name}? Archivierte Kunden verschwinden aus den Auswahllisten; Rechnungen und Verlauf bleiben erhalten.`}
              </p>
              <form action={setArchived.bind(null, c.id, !c.archivedAt)}>
                <SecondaryButton>{c.archivedAt ? "Wiederherstellen" : "Archivieren"}</SecondaryButton>
              </form>
            </Panel>
          </div>
        )}
      </div>
    </main>
  );
}

function Figure({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="card px-4 py-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`mt-0.5 text-lg font-semibold tabular-nums sm:text-xl ${danger ? "text-red-700" : ""}`}>{value}</dd>
    </div>
  );
}

function DocStatus({ d, today }: { d: { kind: string; status: string; dueDate: string | null }; today: string }) {
  const overdue = d.kind === "invoice" && (d.status === "finalized" || d.status === "sent") && d.dueDate && d.dueDate < today;
  if (overdue) return <StatusPill tone="danger">Überfällig</StatusPill>;
  const label = d.kind === "quote" ? QUOTE_STATUS_LABEL[d.status] : d.kind === "cancellation" ? null : DOC_STATUS_LABEL[d.status];
  return label ? <StatusPill tone={d.status === "paid" || d.status === "accepted" ? "success" : "neutral"}>{label}</StatusPill> : null;
}

function Item({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd>{value || "–"}</dd>
    </div>
  );
}

