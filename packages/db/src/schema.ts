/**
 * Datenbankschema Kleingewerbe OS (Phase 0).
 * Regeln: Geld in Cent (integer), jede Tabelle hängt an organization_id,
 * festgeschriebene Belege und Buchungen werden nie geändert, nur ergänzt.
 */
import {
  type AnyPgColumn,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export * from "./auth-schema";

/** Binärdaten (Belege). Liegen in der Datenbank, damit das tägliche Backup sie mitsichert. */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

const id = () => uuid("id").primaryKey().defaultRandom();
const orgId = () => uuid("organization_id").notNull().references(() => organizations.id);
const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const taxModeEnum = pgEnum("tax_mode", ["kleinunternehmer", "regel"]);
export const customerTypeEnum = pgEnum("customer_type", ["company", "person"]);
export const addressKindEnum = pgEnum("address_kind", ["billing", "site"]);
export const einvoiceFormatEnum = pgEnum("einvoice_format", ["zugferd", "xrechnung", "pdf"]);
export const appointmentStatusEnum = pgEnum("appointment_status", ["planned", "done", "cancelled"]);
export const jobStatusEnum = pgEnum("job_status", ["open", "done", "invoiced"]);
export const documentKindEnum = pgEnum("document_kind", ["quote", "invoice", "credit_note", "cancellation"]);
export const documentStatusEnum = pgEnum("document_status", ["draft", "finalized", "sent", "paid", "cancelled", "accepted", "declined"]);
export const ledgerDirectionEnum = pgEnum("ledger_direction", ["income", "expense"]);
/** Übergabeprotokoll: bei der Abholung des Fahrzeugs oder bei der Übergabe am Ziel. */
export const handoverKindEnum = pgEnum("handover_kind", ["pickup", "delivery"]);
/**
 * Einnahme ohne eigene Rechnung: Gutschrift eines Auftraggebers (er rechnet ab, § 14 Abs. 2 UStG),
 * Zahlung ohne Rechnung (z. B. bar von einer Privatperson) oder sonstige Einnahme, die nicht zum Umsatz zählt.
 */
export const incomeKindEnum = pgEnum("income_kind", ["self_billing", "no_invoice", "other"]);

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  /** Inhaber bei Einzelunternehmen, erscheint auf Rechnungen ("Inhaber: …"). */
  ownerName: text("owner_name"),
  street: text("street"),
  postalCode: text("postal_code"),
  city: text("city"),
  country: text("country").notNull().default("DE"),
  taxNumber: text("tax_number"),
  vatId: text("vat_id"),
  email: text("email"),
  phone: text("phone"),
  website: text("website"),
  bankName: text("bank_name"),
  iban: text("iban"),
  bic: text("bic"),
  taxMode: taxModeEnum("tax_mode").notNull().default("kleinunternehmer"),
  taxModeSince: date("tax_mode_since"),
  /** Tätigkeitsbeginn laut Gewerbeanmeldung: Im Gründungsjahr gilt die Kleinunternehmergrenze von 25.000 €. */
  businessStartedOn: date("business_started_on"),
  /** Vom Finanzamt festgesetzte Einkommensteuer-Vorauszahlungen (Steuerkalender: 10.3., 10.6., 10.9., 10.12.). */
  incomeTaxPrepayments: boolean("income_tax_prepayments").notNull().default(false),
  /** Von der Gemeinde festgesetzte Gewerbesteuer-Vorauszahlungen (15.2., 15.5., 15.8., 15.11.). */
  tradeTaxPrepayments: boolean("trade_tax_prepayments").notNull().default(false),
  // Für die Steuer-Rücklage (core tax-reserve): übriges zu versteuerndes Einkommen im Jahr, Kirchensteuer, Hebesatz
  otherIncomeCents: integer("other_income_cents").notNull().default(0),
  churchTaxRate: integer("church_tax_rate").notNull().default(0),
  tradeTaxRate: integer("trade_tax_rate").notNull().default(400),
  ...timestamps(),
});

/** Verknüpft einen Login (auth_user) mit einer Firma. */
export const memberships = pgTable("memberships", {
  id: id(),
  organizationId: orgId(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("owner"),
  ...timestamps(),
}, (t) => [uniqueIndex("memberships_org_user_uq").on(t.organizationId, t.userId), index("memberships_user_idx").on(t.userId)]);

export const customers = pgTable("customers", {
  id: id(),
  organizationId: orgId(),
  type: customerTypeEnum("type").notNull().default("company"),
  name: text("name").notNull(),
  customerNumber: text("customer_number"),
  vatId: text("vat_id"),
  leitwegId: text("leitweg_id"),
  einvoiceFormat: einvoiceFormatEnum("einvoice_format").notNull().default("zugferd"),
  paymentTermDays: integer("payment_term_days").notNull().default(14),
  email: text("email"),
  phone: text("phone"),
  hourlyRateCents: integer("hourly_rate_cents"),
  notes: text("notes"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  ...timestamps(),
}, (t) => [
  index("customers_org_idx").on(t.organizationId),
  uniqueIndex("customers_number_uq").on(t.organizationId, t.customerNumber),
]);

export const contacts = pgTable("contacts", {
  id: id(),
  organizationId: orgId(),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  name: text("name").notNull(),
  role: text("role"),
  email: text("email"),
  phone: text("phone"),
  ...timestamps(),
});

export const addresses = pgTable("addresses", {
  id: id(),
  organizationId: orgId(),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  kind: addressKindEnum("kind").notNull().default("billing"),
  label: text("label"),
  street: text("street").notNull(),
  postalCode: text("postal_code").notNull(),
  city: text("city").notNull(),
  country: text("country").notNull().default("DE"),
  ...timestamps(),
});

export const services = pgTable("services", {
  id: id(),
  organizationId: orgId(),
  name: text("name").notNull(),
  description: text("description"),
  unit: text("unit").notNull(), // Std, km, Pauschale
  priceNetCents: integer("price_net_cents").notNull(),
  vatRate: integer("vat_rate").notNull().default(19),
  active: boolean("active").notNull().default(true),
  ...timestamps(),
});

export const appointments = pgTable("appointments", {
  id: id(),
  organizationId: orgId(),
  customerId: uuid("customer_id").references(() => customers.id),
  title: text("title").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  location: text("location"),
  /** Zielort bei Überführungen; location ist dann der Abholort. */
  toLocation: text("to_location"),
  addressId: uuid("address_id").references(() => addresses.id),
  serviceId: uuid("service_id").references(() => services.id),
  notes: text("notes"),
  status: appointmentStatusEnum("status").notNull().default("planned"),
  ...timestamps(),
}, (t) => [index("appointments_org_start_idx").on(t.organizationId, t.startsAt)]);

export const jobs = pgTable("jobs", {
  id: id(),
  organizationId: orgId(),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  appointmentId: uuid("appointment_id").references(() => appointments.id),
  serviceId: uuid("service_id").references(() => services.id),
  date: date("date").notNull(),
  description: text("description").notNull(),
  timeFrom: text("time_from"), // "HH:MM" Ortszeit
  timeTo: text("time_to"),
  minutes: integer("minutes"),
  breakMinutes: integer("break_minutes").notNull().default(0),
  kilometers: numeric("kilometers", { precision: 10, scale: 1 }),
  // Fahrzeugüberführung
  fromLocation: text("from_location"),
  toLocation: text("to_location"),
  licensePlate: text("license_plate"),
  odometerStart: integer("odometer_start"),
  odometerEnd: integer("odometer_end"),
  note: text("note"),
  // Abrechnung: Menge und Einzelpreis werden beim Erfassen festgehalten
  unit: text("unit").notNull().default("Std"),
  quantity: numeric("quantity", { precision: 12, scale: 3, mode: "number" }).notNull().default(1),
  unitPriceNetCents: integer("unit_price_net_cents").notNull().default(0),
  status: jobStatusEnum("status").notNull().default("open"),
  /** Per Gutschrift des Auftraggebers abgerechnet (statt mit eigener Rechnung); der Einsatz ist dann "invoiced". */
  incomeId: uuid("income_id").references(() => incomes.id, { onDelete: "set null" }),
  ...timestamps(),
}, (t) => [index("jobs_org_date_idx").on(t.organizationId, t.date), index("jobs_customer_idx").on(t.customerId), index("jobs_income_idx").on(t.incomeId)]);

export const numberSequences = pgTable("number_sequences", {
  id: id(),
  organizationId: orgId(),
  kind: documentKindEnum("kind").notNull(),
  prefix: text("prefix").notNull(),
  year: integer("year").notNull(),
  next: integer("next").notNull().default(1),
}, (t) => [uniqueIndex("number_sequences_uq").on(t.organizationId, t.kind)]);

export const documents = pgTable("documents", {
  id: id(),
  organizationId: orgId(),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  kind: documentKindEnum("kind").notNull(),
  number: text("number"), // erst beim Festschreiben vergeben
  status: documentStatusEnum("status").notNull().default("draft"),
  issueDate: date("issue_date"),
  serviceFrom: date("service_from"),
  serviceTo: date("service_to"),
  dueDate: date("due_date"),
  taxMode: taxModeEnum("tax_mode").notNull(),
  netCents: integer("net_cents").notNull().default(0),
  vatCents: integer("vat_cents").notNull().default(0),
  grossCents: integer("gross_cents").notNull().default(0),
  // Snapshot von Absender und Empfänger zum Zeitpunkt des Festschreibens
  snapshot: jsonb("snapshot"),
  /** Freitext unter den Positionen, z. B. Dank oder Hinweise. */
  note: text("note"),
  referencesDocumentId: uuid("references_document_id"),
  /** Entwurf aus einer wiederkehrenden Rechnung (Abo) */
  recurringId: uuid("recurring_id").references((): AnyPgColumn => recurringInvoices.id, { onDelete: "set null" }),
  finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  ...timestamps(),
}, (t) => [
  uniqueIndex("documents_number_uq").on(t.organizationId, t.kind, t.number),
  index("documents_org_customer_idx").on(t.organizationId, t.customerId),
]);

export const documentLines = pgTable("document_lines", {
  id: id(),
  organizationId: orgId(),
  documentId: uuid("document_id").notNull().references(() => documents.id),
  position: integer("position").notNull(),
  serviceId: uuid("service_id").references(() => services.id),
  jobId: uuid("job_id").references(() => jobs.id),
  /** Weiterberechnete Auslage, z. B. das Rückfahrt-Ticket nach einer Überführung. */
  expenseId: uuid("expense_id").references(() => expenses.id),
  description: text("description").notNull(),
  quantity: numeric("quantity", { precision: 12, scale: 3, mode: "number" }).notNull(),
  unit: text("unit").notNull(),
  unitPriceNetCents: integer("unit_price_net_cents").notNull(),
  vatRate: integer("vat_rate").notNull(),
  lineNetCents: integer("line_net_cents").notNull(),
}, (t) => [index("document_lines_doc_idx").on(t.documentId), index("document_lines_job_idx").on(t.jobId), index("document_lines_expense_idx").on(t.expenseId)]);

/**
 * Wiederkehrende Rechnung (Abo): Am Stichtag entsteht ein Rechnungsentwurf mit diesen Positionen und dem passenden
 * Leistungszeitraum. Festschreiben und Versenden bleibt beim Nutzer.
 */
export const recurringInvoices = pgTable("recurring_invoices", {
  id: id(),
  organizationId: orgId(),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  title: text("title").notNull(),
  intervalMonths: integer("interval_months").notNull(),
  /** Erster Stichtag; alle weiteren werden von ihm aus gerechnet (Monatsende bleibt Monatsende) */
  startDate: date("start_date").notNull(),
  nextDate: date("next_date").notNull(),
  endDate: date("end_date"),
  /** Leistungszeitraum ab dem Stichtag (im Voraus) oder bis zum Tag davor (im Nachhinein) */
  inAdvance: boolean("in_advance").notNull().default(false),
  active: boolean("active").notNull().default(true),
  lines: jsonb("lines").$type<{ description: string; quantity: number; unit: string; unitPriceNetCents: number; vatRate: number; serviceId?: string | null }[]>().notNull(),
  note: text("note"),
  ...timestamps(),
}, (t) => [index("recurring_invoices_org_next_idx").on(t.organizationId, t.nextDate)]);

/** Zahlungserinnerungen und Mahnungen zu einer Rechnung. Stufe 0 = Zahlungserinnerung. */
export const dunningNotices = pgTable("dunning_notices", {
  id: id(),
  organizationId: orgId(),
  documentId: uuid("document_id").notNull().references(() => documents.id),
  level: integer("level").notNull(),
  issuedOn: date("issued_on").notNull(),
  dueDate: date("due_date").notNull(),
  openCents: integer("open_cents").notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("dunning_doc_idx").on(t.documentId)]);

/** SMTP-Zugang für den Versand von Rechnungen. Das Passwort liegt verschlüsselt (AES-GCM) in der Datenbank. */
export const smtpSettings = pgTable("smtp_settings", {
  id: id(),
  organizationId: orgId().unique(),
  host: text("host").notNull(),
  port: integer("port").notNull(),
  /** true: TLS ab Verbindungsbeginn (Port 465), false: STARTTLS (Port 587). */
  secure: boolean("secure").notNull(),
  username: text("username").notNull(),
  passwordEnc: text("password_enc").notNull(),
  fromName: text("from_name"),
  fromEmail: text("from_email").notNull(),
  /** Kopie jeder Mail an die eigene Adresse. */
  bccSelf: boolean("bcc_self").notNull().default(true),
  ...timestamps(),
});

/**
 * Belege-Postfach: Die App liest per IMAP neue Mails mit Anhängen (PDF, XML, Fotos) und legt sie in den Belegeingang.
 * Sie liest nur; sie löscht, verschiebt oder markiert keine Mails.
 */
export const mailboxSettings = pgTable("mailbox_settings", {
  id: id(),
  organizationId: orgId().unique(),
  host: text("host").notNull(),
  port: integer("port").notNull().default(993),
  /** true: TLS ab Verbindungsbeginn (Port 993), false: STARTTLS (Port 143). */
  secure: boolean("secure").notNull().default(true),
  username: text("username").notNull(),
  passwordEnc: text("password_enc").notNull(),
  folder: text("folder").notNull().default("INBOX"),
  enabled: boolean("enabled").notNull().default(true),
  /** Bis zu welcher Mail (UID) schon gelesen wurde; gilt nur zur gespeicherten UIDVALIDITY des Ordners. */
  lastUid: integer("last_uid"),
  uidValidity: text("uid_validity"),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  /** Läuft gerade ein Abruf (Sperre gegen doppelte Abrufe, verfällt nach einigen Minuten). */
  runningSince: timestamp("running_since", { withTimezone: true }),
  lastError: text("last_error"),
  ...timestamps(),
});

/**
 * Belegerkennung per KI (Claude über die Anthropic-API). Standardmäßig aus: Belegbilder gehen dabei an einen Anbieter in den USA.
 * Ohne KI liest die App E-Rechnungen, PDF-Text und Fotos (Texterkennung) lokal.
 */
/** Routenplaner (openrouteservice) für „Strecke berechnen“: eigener kostenloser Schlüssel, verschlüsselt. */
export const routeSettings = pgTable("route_settings", {
  id: id(),
  organizationId: orgId().unique(),
  apiKeyEnc: text("api_key_enc"),
  apiKeyHint: text("api_key_hint"),
  lastError: text("last_error"),
  ...timestamps(),
});

export const receiptAiSettings = pgTable("receipt_ai_settings", {
  id: id(),
  organizationId: orgId().unique(),
  enabled: boolean("enabled").notNull().default(false),
  apiKeyEnc: text("api_key_enc"),
  /** Letzte vier Zeichen des Schlüssels, zum Wiedererkennen in den Einstellungen. */
  apiKeyHint: text("api_key_hint"),
  model: text("model").notNull().default("claude-haiku-5-5"),
  /** Auch Auftragsmails per KI lesen (eigener Schalter: Sie enthalten Namen und Adressen von Kunden). */
  ordersEnabled: boolean("orders_enabled").notNull().default(false),
  /** Verbrauch im laufenden Monat (JJJJ-MM), für die Kostenanzeige. */
  usageMonth: text("usage_month"),
  usageCount: integer("usage_count").notNull().default(0),
  usageInputTokens: integer("usage_input_tokens").notNull().default(0),
  usageOutputTokens: integer("usage_output_tokens").notNull().default(0),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  lastError: text("last_error"),
  ...timestamps(),
});

/** Belegeingang: eine Mail mit Anhängen aus dem Belege-Postfach, bis sie als Ausgabe erfasst oder verworfen ist. */
export const inboxItems = pgTable("inbox_items", {
  id: id(),
  organizationId: orgId(),
  messageId: text("message_id").notNull(),
  fromName: text("from_name"),
  fromAddress: text("from_address"),
  subject: text("subject"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  /** new = noch zu erledigen, done = als Ausgabe erfasst, dismissed = verworfen (kein Beleg). */
  status: text("status").notNull().default("new"),
  expenseId: uuid("expense_id").references(() => expenses.id, { onDelete: "set null" }),
  /** Aus einer angehängten E-Rechnung gelesen: Lieferant, Nummer, Datum, Beträge. */
  einvoice: jsonb("einvoice"),
  /** Ergebnis der Belegerkennung des Anhangs (Betrag, Datum, Händler …), damit sie nur einmal läuft. */
  recognized: jsonb("recognized"),
  ...timestamps(),
}, (t) => [uniqueIndex("inbox_items_msg_uq").on(t.organizationId, t.messageId), index("inbox_items_org_status_idx").on(t.organizationId, t.status)]);

/**
 * Kalender-Abo: geheimer Link, über den Handy- oder PC-Kalender die Termine als iCalendar abholen.
 * Wer den Link kennt, sieht die Termine; deshalb lässt er sich jederzeit neu erzeugen oder abschalten.
 */
export const calendarFeeds = pgTable("calendar_feeds", {
  id: id(),
  organizationId: orgId().unique(),
  token: text("token").notNull().unique(),
  /** Wann ein Kalender den Link zuletzt abgerufen hat (zeigt, ob das Abo funktioniert). */
  lastFetchedAt: timestamp("last_fetched_at", { withTimezone: true }),
  ...timestamps(),
});

/**
 * Monatsabschluss: Wer hat einen Monat wann durchgesehen und abgeschlossen (Monat als "JJJJ-MM").
 * Sperrt nichts; summary hält fest, was beim Abschluss noch offen war.
 */
export const monthClosings = pgTable("month_closings", {
  id: id(),
  organizationId: orgId(),
  month: text("month").notNull(),
  closedAt: timestamp("closed_at", { withTimezone: true }).notNull().defaultNow(),
  closedBy: text("closed_by").references(() => user.id),
  summary: jsonb("summary"),
}, (t) => [uniqueIndex("month_closings_org_month_uq").on(t.organizationId, t.month)]);

/** Protokoll versendeter E-Mails (Handelsbriefe, GoBD). */
export const sentEmails = pgTable("sent_emails", {
  id: id(),
  organizationId: orgId(),
  documentId: uuid("document_id").references(() => documents.id),
  dunningNoticeId: uuid("dunning_notice_id").references(() => dunningNotices.id),
  /** Übergabeprotokoll, das per Mail an den Kunden ging */
  handoverId: uuid("handover_id").references(() => handovers.id, { onDelete: "set null" }),
  toAddress: text("to_address").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  attachments: jsonb("attachments").$type<string[]>().notNull(),
  messageId: text("message_id"),
  sentBy: text("sent_by").references(() => user.id),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("sent_emails_doc_idx").on(t.documentId)]);

export const bankTransactions = pgTable("bank_transactions", {
  id: id(),
  organizationId: orgId(),
  bookingDate: date("booking_date").notNull(),
  amountCents: integer("amount_cents").notNull(),
  purpose: text("purpose"),
  counterparty: text("counterparty"),
  counterpartyIban: text("counterparty_iban"),
  importHash: text("import_hash").notNull(),
  /** Dateiformat und Dateiname des Imports, z. B. "CSV: umsaetze.csv". */
  source: text("source"),
  /** Privat oder nicht zuordenbar: bewusst ausgeblendet. */
  ignoredAt: timestamp("ignored_at", { withTimezone: true }),
  ...timestamps(),
}, (t) => [uniqueIndex("bank_tx_import_uq").on(t.organizationId, t.importHash), index("bank_tx_org_date_idx").on(t.organizationId, t.bookingDate)]);

export const payments = pgTable("payments", {
  id: id(),
  organizationId: orgId(),
  documentId: uuid("document_id").notNull().references(() => documents.id),
  bankTransactionId: uuid("bank_transaction_id").references(() => bankTransactions.id),
  paidOn: date("paid_on").notNull(),
  amountCents: integer("amount_cents").notNull(),
  note: text("note"),
  ...timestamps(),
}, (t) => [index("payments_doc_idx").on(t.documentId), uniqueIndex("payments_bank_tx_uq").on(t.bankTransactionId)]);

export const expenses = pgTable("expenses", {
  id: id(),
  organizationId: orgId(),
  date: date("date").notNull(),
  supplier: text("supplier").notNull(),
  description: text("description"),
  grossCents: integer("gross_cents").notNull(),
  vatRate: integer("vat_rate").notNull().default(19),
  /** Netto und Vorsteuer; bei Kleinunternehmern ist vatCents 0 und netCents = grossCents. */
  netCents: integer("net_cents").notNull().default(0),
  vatCents: integer("vat_cents").notNull().default(0),
  euerCategory: text("euer_category").notNull(),
  /** Rechnungs- oder Belegnummer des Lieferanten. */
  supplierReference: text("supplier_reference"),
  paidOn: date("paid_on"),
  bankTransactionId: uuid("bank_transaction_id").references(() => bankTransactions.id),
  /** Einsatz, zu dem die Ausgabe gehört, z. B. die Rückfahrt nach einer Überführung. */
  jobId: uuid("job_id").references(() => jobs.id, { onDelete: "set null" }),
  /** Dem Kunden des Einsatzes weiterberechnen: kommt beim Abrechnen mit dem Einsatz als eigene Position auf die Rechnung. */
  rebill: boolean("rebill").notNull().default(false),
  /** Storniert statt gelöscht (GoBD); die Buchung wird per Gegenbuchung aufgehoben. */
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  ...timestamps(),
}, (t) => [index("expenses_org_date_idx").on(t.organizationId, t.date), uniqueIndex("expenses_bank_tx_uq").on(t.bankTransactionId), index("expenses_job_idx").on(t.jobId)]);

/** Buchungen für die EÜR. Werden nur angelegt (Storno per Gegenbuchung), nie geändert. */
/**
 * Einnahmen ohne eigene Rechnung, z. B. die Gutschrift eines Auftraggebers oder eine Barzahlung.
 * Wie bei Ausgaben: gebucht wird am Tag des Zahlungseingangs (received_on), storniert statt gelöscht (GoBD).
 */
export const incomes = pgTable("incomes", {
  id: id(),
  organizationId: orgId(),
  kind: incomeKindEnum("kind").notNull(),
  /** Kunde, wenn der Zahler einer ist (dann lassen sich seine Einsätze als abgerechnet markieren). */
  customerId: uuid("customer_id").references(() => customers.id),
  /** Von wem das Geld kommt, wie auf dem Beleg oder Kontoauszug. */
  payer: text("payer").notNull(),
  /** Datum der Gutschrift bzw. des Belegs. */
  date: date("date").notNull(),
  description: text("description"),
  /** Gutschrift- oder Belegnummer des Auftraggebers. */
  reference: text("reference"),
  grossCents: integer("gross_cents").notNull(),
  vatRate: integer("vat_rate").notNull().default(0),
  netCents: integer("net_cents").notNull(),
  vatCents: integer("vat_cents").notNull().default(0),
  euerCategory: text("euer_category").notNull(),
  /** Zahlungseingang; leer, solange das Geld noch nicht da ist. */
  receivedOn: date("received_on"),
  bankTransactionId: uuid("bank_transaction_id").references(() => bankTransactions.id),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  ...timestamps(),
}, (t) => [index("incomes_org_date_idx").on(t.organizationId, t.date), index("incomes_customer_idx").on(t.customerId)]);

export const ledgerEntries = pgTable("ledger_entries", {
  id: id(),
  organizationId: orgId(),
  date: date("date").notNull(),
  direction: ledgerDirectionEnum("direction").notNull(),
  netCents: integer("net_cents").notNull(),
  vatCents: integer("vat_cents").notNull(),
  vatRate: integer("vat_rate").notNull(),
  euerCategory: text("euer_category").notNull(),
  paymentId: uuid("payment_id").references(() => payments.id),
  expenseId: uuid("expense_id").references(() => expenses.id),
  incomeId: uuid("income_id").references(() => incomes.id),
  reversesEntryId: uuid("reverses_entry_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("ledger_org_date_idx").on(t.organizationId, t.date)]);

/** Unterlagen des Gewerbes (Verträge, Finanzamt-Post, Versicherungen …), Dateien liegen in files.recordId. */
export const records = pgTable("records", {
  id: id(),
  organizationId: orgId(),
  title: text("title").notNull(),
  /** Schlüssel aus RECORD_CATEGORIES in @kos/core. */
  category: text("category").notNull(),
  customerId: uuid("customer_id").references(() => customers.id),
  documentDate: date("document_date").notNull(),
  /** Aufbewahren bis (einschließlich); null = keine Frist oder dauerhaft. */
  retainUntil: date("retain_until"),
  keepForever: boolean("keep_forever").notNull().default(false),
  note: text("note"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  ...timestamps(),
}, (t) => [index("records_org_idx").on(t.organizationId, t.documentDate), index("records_customer_idx").on(t.customerId)]);

/**
 * Fristen-Cockpit: Ablauf- und Kündigungstermine (Versicherungen, Verträge, Führerschein, HU, Beiträge).
 * Wiederkehrende Fristen rücken beim Erledigen um repeat_months weiter; einmalige werden archiviert.
 */
export const deadlines = pgTable("deadlines", {
  id: id(),
  organizationId: orgId(),
  title: text("title").notNull(),
  /** Schlüssel aus DEADLINE_KINDS in @kos/core. */
  kind: text("kind").notNull(),
  /** Ablauf, Fälligkeit oder Vertragsende. */
  dueOn: date("due_on").notNull(),
  /** Kündigungsfrist in Monaten vor due_on; 0 = keine. */
  noticeMonths: integer("notice_months").notNull().default(0),
  /** Wiederholung in Monaten (12 = jährlich); 0 = einmalig. */
  repeatMonths: integer("repeat_months").notNull().default(0),
  remindDays: integer("remind_days").notNull().default(30),
  /** Zugehörige Unterlage, z. B. der Versicherungsschein. */
  recordId: uuid("record_id").references(() => records.id, { onDelete: "set null" }),
  note: text("note"),
  lastDoneOn: date("last_done_on"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  ...timestamps(),
}, (t) => [index("deadlines_org_due_idx").on(t.organizationId, t.dueOn)]);

/**
 * Eingang auf der Startseite: zurückgestellte („Später“) und von Hand erledigte Aufgaben.
 * Die Aufgaben selbst leitet die App jedes Mal aus den Daten ab. Der Schlüssel enthält, was sich
 * ändern muss, damit eine erledigte Aufgabe wiederkommt (z. B. "belege:3" bei einem vierten Beleg).
 */
export const taskSnoozes = pgTable("task_snoozes", {
  organizationId: orgId(),
  key: text("key").notNull(),
  /** Ausgeblendet bis einschließlich diesem Tag; null = erledigt. */
  until: date("until"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.key] })]);

export const files = pgTable("files", {
  id: id(),
  organizationId: orgId(),
  name: text("name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  sha256: text("sha256").notNull(),
  storageKey: text("storage_key"),
  content: bytea("content"),
  documentId: uuid("document_id").references(() => documents.id),
  expenseId: uuid("expense_id").references(() => expenses.id),
  customerId: uuid("customer_id").references(() => customers.id),
  recordId: uuid("record_id").references(() => records.id),
  /** Foto zu einem Übergabeprotokoll (Fahrzeugzustand). */
  handoverId: uuid("handover_id").references(() => handovers.id, { onDelete: "cascade" }),
  /** Beleg zu einer Einnahme ohne eigene Rechnung, z. B. die Gutschrift als PDF. */
  incomeId: uuid("income_id").references(() => incomes.id),
  /** Anhang einer Mail aus dem Belege-Postfach; bleibt gesetzt, wenn die Datei später zur Ausgabe wird. */
  inboxItemId: uuid("inbox_item_id").references(() => inboxItems.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("files_expense_idx").on(t.expenseId), index("files_record_idx").on(t.recordId), index("files_handover_idx").on(t.handoverId), index("files_income_idx").on(t.incomeId), index("files_inbox_idx").on(t.inboxItemId)]);

/**
 * Übergabeprotokoll einer Fahrzeugüberführung: Zustand bei der Abholung und bei der Übergabe am Ziel, mit Fotos
 * (files.handover_id) und Unterschriften. Ein abgeschlossenes Protokoll (completed_at) wird nicht mehr geändert.
 */
export const handovers = pgTable("handovers", {
  id: id(),
  organizationId: orgId(),
  jobId: uuid("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  kind: handoverKindEnum("kind").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull(),
  place: text("place"),
  /** Marke und Modell */
  vehicle: text("vehicle"),
  licensePlate: text("license_plate"),
  /** Fahrzeug-Identifizierungsnummer */
  vin: text("vin"),
  odometerKm: integer("odometer_km"),
  /** "Reserve", "1/4" … "Voll" oder bei E-Autos "Akku 80 %" */
  fuel: text("fuel"),
  keys: integer("keys"),
  /** Was beim Fahrzeug ist: Fahrzeugschein, Warndreieck, Ladekabel … */
  items: jsonb("items").$type<string[]>().notNull().default([]),
  /** Was die Sichtprüfung erschwert hat: nass, verschmutzt, dunkel */
  conditions: jsonb("conditions").$type<string[]>().notNull().default([]),
  noDamage: boolean("no_damage").notNull().default(false),
  damages: text("damages"),
  /** Markierungen in der Fahrzeugskizze (Koordinaten siehe core vehicle-sketch) */
  damageMarks: jsonb("damage_marks").$type<{ x: number; y: number; type: string; note?: string; before?: boolean }[]>().notNull().default([]),
  notes: text("notes"),
  /** Wer das Fahrzeug übergibt (Abholung) oder entgegennimmt (Übergabe) */
  counterpartName: text("counterpart_name"),
  /** Unterschriften als PNG (data:-URL) */
  counterpartSignature: text("counterpart_signature"),
  driverName: text("driver_name"),
  driverSignature: text("driver_signature"),
  /** Auf einem Papierprotokoll unterschrieben; das Foto davon liegt bei den Fotos. */
  signedOnPaper: boolean("signed_on_paper").notNull().default(false),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  ...timestamps(),
}, (t) => [uniqueIndex("handovers_job_kind_uq").on(t.jobId, t.kind), index("handovers_org_idx").on(t.organizationId)]);

export const auditLog = pgTable("audit_log", {
  id: id(),
  organizationId: orgId(),
  userId: text("user_id").references(() => user.id),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: uuid("entity_id"),
  before: jsonb("before"),
  after: jsonb("after"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("audit_org_at_idx").on(t.organizationId, t.at)]);
