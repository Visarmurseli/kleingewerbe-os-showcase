/**
 * E-Rechnung nach EN 16931.
 * - Ausgang: XRechnung 3.0 und ZUGFeRD/Factur-X (Profil EN 16931) in CII-Syntax (UN/CEFACT Cross Industry Invoice).
 * - Eingang: XRechnung/ZUGFeRD/Factur-X in CII- oder UBL-Syntax lesen.
 */
import { XMLParser } from "fast-xml-parser";
import type { Cents } from "./money";
import type { TaxMode } from "./tax";

export const XRECHNUNG_GUIDELINE = "urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0";
/** ZUGFeRD 2.x / Factur-X 1.0, Profil EN 16931 (COMFORT). */
export const EN16931_GUIDELINE = "urn:cen.eu:en16931:2017";
export const PEPPOL_BILLING = "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0";
export const KLEINUNTERNEHMER_BEFREIUNG = "Kleinunternehmer gemäß § 19 UStG";

/** Einheiten der App → UN/ECE Recommendation 20. */
const UNIT_CODES: Record<string, string> = {
  Std: "HUR", km: "KMT", Tag: "DAY", Stk: "H87", Pauschale: "LS", Monat: "MON",
};
export const unitCode = (unit: string) => UNIT_CODES[unit] ?? "C62";
const UNIT_NAMES: Record<string, string> = Object.fromEntries(Object.entries(UNIT_CODES).map(([k, v]) => [v, k]));
export const unitName = (code: string) => UNIT_NAMES[code] ?? (code === "C62" ? "Stk" : code);

export type EParty = {
  name: string;
  street?: string | null;
  postalCode?: string | null;
  city?: string | null;
  country?: string | null;
  vatId?: string | null;
  taxNumber?: string | null;
  email?: string | null;
  phone?: string | null;
  contactName?: string | null;
};

export type OutgoingEInvoice = {
  number: string;
  /** 380 Rechnung, 381 Gutschrift/Storno. */
  typeCode: "380" | "381";
  issueDate: string;
  dueDate?: string | null;
  serviceFrom?: string | null;
  serviceTo?: string | null;
  buyerReference: string;
  taxMode: TaxMode;
  seller: EParty;
  buyer: EParty;
  iban?: string | null;
  bic?: string | null;
  accountName?: string | null;
  notes: string[];
  paymentTerms?: string | null;
  precedingInvoice?: { number: string; issueDate?: string | null } | null;
  lines: { name: string; description?: string | null; quantity: number; unit: string; unitPriceNet: Cents; vatRate: number; lineNet: Cents }[];
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const amt = (c: Cents) => (c / 100).toFixed(2);
const qty = (n: number) => String(Math.round(n * 10000) / 10000);
const d102 = (iso: string) => iso.replace(/-/g, "");
const el = (tag: string, value: string | null | undefined, attrs = "") =>
  value == null || value === "" ? "" : `<${tag}${attrs}>${esc(value)}</${tag}>`;
const dt = (tag: string, iso: string | null | undefined, ns = "udt") =>
  iso ? `<${tag}><${ns}:DateTimeString format="102">${d102(iso)}</${ns}:DateTimeString></${tag}>` : "";

function vatCategory(mode: TaxMode, rate: number) {
  if (mode === "kleinunternehmer") return "E";
  return rate > 0 ? "S" : "Z";
}

function party(p: EParty, role: "seller" | "buyer") {
  const contact = role === "seller" && (p.contactName || p.phone || p.email)
    ? `<ram:DefinedTradeContact>${el("ram:PersonName", p.contactName ?? p.name)}${p.phone ? `<ram:TelephoneUniversalCommunication>${el("ram:CompleteNumber", p.phone)}</ram:TelephoneUniversalCommunication>` : ""}${p.email ? `<ram:EmailURIUniversalCommunication>${el("ram:URIID", p.email)}</ram:EmailURIUniversalCommunication>` : ""}</ram:DefinedTradeContact>`
    : "";
  const address = `<ram:PostalTradeAddress>${el("ram:PostcodeCode", p.postalCode)}${el("ram:LineOne", p.street)}${el("ram:CityName", p.city)}${el("ram:CountryID", p.country || "DE")}</ram:PostalTradeAddress>`;
  const uri = p.email ? `<ram:URIUniversalCommunication>${el("ram:URIID", p.email, ' schemeID="EM"')}</ram:URIUniversalCommunication>` : "";
  const tax = [
    p.vatId ? `<ram:SpecifiedTaxRegistration>${el("ram:ID", p.vatId, ' schemeID="VA"')}</ram:SpecifiedTaxRegistration>` : "",
    role === "seller" && p.taxNumber ? `<ram:SpecifiedTaxRegistration>${el("ram:ID", p.taxNumber, ' schemeID="FC"')}</ram:SpecifiedTaxRegistration>` : "",
  ].join("");
  // BR-CO-26: Ohne USt-IdNr. braucht der Verkäufer eine Kennung (BT-29). Kleinunternehmer haben oft nur die Steuernummer.
  const id = role === "seller" && !p.vatId ? el("ram:ID", p.taxNumber) : "";
  return `${id}${el("ram:Name", p.name)}${contact}${address}${uri}${tax}`;
}

/** Erzeugt eine XRechnung 3.0 (CII). Beträge in Cent, Datumsangaben als YYYY-MM-DD. */
export function buildXRechnungCII(inv: OutgoingEInvoice): string {
  return buildCII(inv, "xrechnung");
}

/** Erzeugt die XML für eine ZUGFeRD-/Factur-X-Rechnung im Profil EN 16931 (wird ins PDF eingebettet). */
export function buildFacturXCII(inv: OutgoingEInvoice): string {
  return buildCII(inv, "en16931");
}

function buildCII(inv: OutgoingEInvoice, profile: "xrechnung" | "en16931"): string {
  const groups = new Map<string, { category: string; rate: number; basis: Cents }>();
  for (const l of inv.lines) {
    const category = vatCategory(inv.taxMode, l.vatRate);
    const rate = inv.taxMode === "kleinunternehmer" ? 0 : l.vatRate;
    const key = `${category}:${rate}`;
    const g = groups.get(key) ?? { category, rate, basis: 0 };
    g.basis += l.lineNet;
    groups.set(key, g);
  }
  const taxes = [...groups.values()].map((g) => ({ ...g, tax: Math.round((g.basis * g.rate) / 100) }));
  const lineTotal = inv.lines.reduce((s, l) => s + l.lineNet, 0);
  const taxTotal = taxes.reduce((s, t) => s + t.tax, 0);
  const grand = lineTotal + taxTotal;

  const lines = inv.lines.map((l, i) => {
    const category = vatCategory(inv.taxMode, l.vatRate);
    const rate = inv.taxMode === "kleinunternehmer" ? 0 : l.vatRate;
    return `<ram:IncludedSupplyChainTradeLineItem>`
      + `<ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>`
      + `<ram:SpecifiedTradeProduct>${el("ram:Name", l.name)}${el("ram:Description", l.description)}</ram:SpecifiedTradeProduct>`
      + `<ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${amt(l.unitPriceNet)}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>`
      + `<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${unitCode(l.unit)}">${qty(l.quantity)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>`
      + `<ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${category}</ram:CategoryCode><ram:RateApplicablePercent>${rate}</ram:RateApplicablePercent></ram:ApplicableTradeTax>`
      + `<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${amt(l.lineNet)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement>`
      + `</ram:IncludedSupplyChainTradeLineItem>`;
  }).join("");

  // Leistungsdatum (BT-72): Ende des Leistungszeitraums, sonst Rechnungsdatum. Ein leeres Element wäre ein Fehler (PEPPOL-EN16931-R008).
  const delivery = `<ram:ActualDeliverySupplyChainEvent>${dt("ram:OccurrenceDateTime", inv.serviceTo ?? inv.serviceFrom ?? inv.issueDate)}</ram:ActualDeliverySupplyChainEvent>`;
  const period = inv.serviceFrom && inv.serviceTo && inv.serviceTo !== inv.serviceFrom
    ? `<ram:BillingSpecifiedPeriod>${dt("ram:StartDateTime", inv.serviceFrom)}${dt("ram:EndDateTime", inv.serviceTo)}</ram:BillingSpecifiedPeriod>`
    : "";
  const paymentMeans = inv.iban
    ? `<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>58</ram:TypeCode><ram:PayeePartyCreditorFinancialAccount>${el("ram:IBANID", inv.iban)}${el("ram:AccountName", inv.accountName)}</ram:PayeePartyCreditorFinancialAccount>${inv.bic ? `<ram:PayeeSpecifiedCreditorFinancialInstitution>${el("ram:BICID", inv.bic)}</ram:PayeeSpecifiedCreditorFinancialInstitution>` : ""}</ram:SpecifiedTradeSettlementPaymentMeans>`
    : `<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>1</ram:TypeCode></ram:SpecifiedTradeSettlementPaymentMeans>`;
  const taxXml = taxes.map((t) =>
    `<ram:ApplicableTradeTax><ram:CalculatedAmount>${amt(t.tax)}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode>`
    + (t.category === "E" ? `<ram:ExemptionReason>${esc(KLEINUNTERNEHMER_BEFREIUNG)}</ram:ExemptionReason>` : "")
    + `<ram:BasisAmount>${amt(t.basis)}</ram:BasisAmount><ram:CategoryCode>${t.category}</ram:CategoryCode><ram:RateApplicablePercent>${t.rate}</ram:RateApplicablePercent></ram:ApplicableTradeTax>`,
  ).join("");
  const terms = inv.paymentTerms || inv.dueDate
    ? `<ram:SpecifiedTradePaymentTerms>${el("ram:Description", inv.paymentTerms)}${dt("ram:DueDateDateTime", inv.dueDate)}</ram:SpecifiedTradePaymentTerms>`
    : "";
  const preceding = inv.precedingInvoice
    ? `<ram:InvoiceReferencedDocument>${el("ram:IssuerAssignedID", inv.precedingInvoice.number)}${dt("ram:FormattedIssueDateTime", inv.precedingInvoice.issueDate, "qdt")}</ram:InvoiceReferencedDocument>`
    : "";

  return `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">`
    + `<rsm:ExchangedDocumentContext>${profile === "xrechnung" ? `<ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>${PEPPOL_BILLING}</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter>` : ""}<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${profile === "xrechnung" ? XRECHNUNG_GUIDELINE : EN16931_GUIDELINE}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>`
    + `<rsm:ExchangedDocument>${el("ram:ID", inv.number)}<ram:TypeCode>${inv.typeCode}</ram:TypeCode>${dt("ram:IssueDateTime", inv.issueDate)}${inv.notes.map((n) => `<ram:IncludedNote>${el("ram:Content", n)}</ram:IncludedNote>`).join("")}</rsm:ExchangedDocument>`
    + `<rsm:SupplyChainTradeTransaction>${lines}`
    + `<ram:ApplicableHeaderTradeAgreement>${el("ram:BuyerReference", inv.buyerReference)}<ram:SellerTradeParty>${party(inv.seller, "seller")}</ram:SellerTradeParty><ram:BuyerTradeParty>${party(inv.buyer, "buyer")}</ram:BuyerTradeParty></ram:ApplicableHeaderTradeAgreement>`
    + `<ram:ApplicableHeaderTradeDelivery>${delivery}</ram:ApplicableHeaderTradeDelivery>`
    + `<ram:ApplicableHeaderTradeSettlement>${el("ram:PaymentReference", inv.number)}<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>${paymentMeans}${taxXml}${period}${terms}`
    + `<ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:LineTotalAmount>${amt(lineTotal)}</ram:LineTotalAmount><ram:TaxBasisTotalAmount>${amt(lineTotal)}</ram:TaxBasisTotalAmount><ram:TaxTotalAmount currencyID="EUR">${amt(taxTotal)}</ram:TaxTotalAmount><ram:GrandTotalAmount>${amt(grand)}</ram:GrandTotalAmount><ram:DuePayableAmount>${amt(grand)}</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation>`
    + `${preceding}</ram:ApplicableHeaderTradeSettlement></rsm:SupplyChainTradeTransaction></rsm:CrossIndustryInvoice>\n`;
}

/** Fehlende Pflichtangaben für eine XRechnung (zusätzlich zu den normalen Rechnungsangaben). */
export function xrechnungIssues(inv: Pick<OutgoingEInvoice, "seller" | "buyer" | "iban">): string[] {
  const out: string[] = [];
  if (!inv.seller.email) out.push("Deine E-Mail-Adresse fehlt in den Firmendaten (Pflicht in der XRechnung).");
  if (!inv.seller.phone) out.push("Deine Telefonnummer fehlt in den Firmendaten (Pflicht in der XRechnung).");
  if (!inv.seller.street || !inv.seller.postalCode || !inv.seller.city) out.push("Deine Anschrift ist unvollständig.");
  if (!inv.buyer.street || !inv.buyer.postalCode || !inv.buyer.city) out.push("Die Rechnungsadresse des Kunden ist unvollständig.");
  if (!inv.seller.vatId && !inv.seller.taxNumber) out.push("Steuernummer oder USt-IdNr. fehlt.");
  if (!inv.iban) out.push("Deine IBAN fehlt in den Firmendaten.");
  return out;
}

/**
 * Fehlende Angaben für eine ZUGFeRD-Rechnung (Profil EN 16931). Weniger streng als die XRechnung:
 * Telefon und E-Mail sind keine Pflicht, wohl aber eine Steuernummer oder USt-IdNr. (BR-CO-26, BR-E-2).
 */
export function zugferdIssues(inv: Pick<OutgoingEInvoice, "seller" | "buyer">): string[] {
  const out: string[] = [];
  if (!inv.seller.vatId && !inv.seller.taxNumber) out.push("Steuernummer oder USt-IdNr. fehlt in den Firmendaten.");
  if (!inv.seller.street || !inv.seller.postalCode || !inv.seller.city) out.push("Deine Anschrift ist unvollständig.");
  if (!inv.buyer.name.trim()) out.push("Der Kunde hat keinen Namen.");
  return out;
}

// ---------------------------------------------------------------------------
// Eingang
// ---------------------------------------------------------------------------

export type IncomingEInvoice = {
  syntax: "CII" | "UBL";
  profile: string | null;
  typeCode: string | null;
  number: string | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string | null;
  seller: EParty;
  buyer: EParty;
  buyerReference: string | null;
  paymentReference: string | null;
  iban: string | null;
  bic: string | null;
  netCents: Cents | null;
  vatCents: Cents | null;
  grossCents: Cents | null;
  payableCents: Cents | null;
  vatBreakdown: { category: string; rate: number; basisCents: Cents; vatCents: Cents; reason: string | null }[];
  notes: string[];
  lines: { name: string; description: string | null; quantity: number | null; unit: string | null; netCents: Cents | null; vatRate: number | null }[];
};

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
  processEntities: true,
  // XXE und Entitäten-Bomben: keine DOCTYPE-Entitäten
  htmlEntities: false,
});

type Node = Record<string, unknown> | string | undefined;
const arr = <T,>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
function get(n: unknown, ...path: string[]): Node {
  let cur: unknown = n;
  for (const p of path) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[p];
    if (Array.isArray(cur)) cur = cur[0];
  }
  return cur as Node;
}
function txt(n: unknown, ...path: string[]): string | null {
  const v = get(n, ...path);
  if (v == null) return null;
  if (typeof v === "string") return v || null;
  if (typeof v === "number") return String(v);
  const t = (v as Record<string, unknown>)["#text"];
  return t == null ? null : String(t);
}
const cents = (s: string | null) => {
  if (s == null) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
const num = (s: string | null) => (s == null || !Number.isFinite(Number(s)) ? null : Number(s));
const isoFrom102 = (s: string | null) => (s && /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

function ciiParty(p: unknown): EParty {
  const regs = arr(get(p, "SpecifiedTaxRegistration") ? (p as Record<string, unknown>)["SpecifiedTaxRegistration"] : undefined);
  let vatId: string | null = null, taxNumber: string | null = null;
  for (const r of regs) {
    const id = get(r, "ID") as Record<string, unknown> | string | undefined;
    const scheme = typeof id === "object" ? String(id["@schemeID"] ?? "") : "";
    const value = typeof id === "object" ? String(id["#text"] ?? "") : String(id ?? "");
    if (scheme === "VA") vatId = value;
    else if (scheme === "FC") taxNumber = value;
  }
  return {
    name: txt(p, "Name") ?? "",
    street: txt(p, "PostalTradeAddress", "LineOne"),
    postalCode: txt(p, "PostalTradeAddress", "PostcodeCode"),
    city: txt(p, "PostalTradeAddress", "CityName"),
    country: txt(p, "PostalTradeAddress", "CountryID"),
    vatId, taxNumber,
    email: txt(p, "URIUniversalCommunication", "URIID") ?? txt(p, "DefinedTradeContact", "EmailURIUniversalCommunication", "URIID"),
    phone: txt(p, "DefinedTradeContact", "TelephoneUniversalCommunication", "CompleteNumber"),
    contactName: txt(p, "DefinedTradeContact", "PersonName"),
  };
}

function parseCII(root: unknown): IncomingEInvoice {
  const doc = get(root, "ExchangedDocument");
  const tx = get(root, "SupplyChainTradeTransaction");
  const agr = get(tx, "ApplicableHeaderTradeAgreement");
  const set = get(tx, "ApplicableHeaderTradeSettlement");
  const sum = get(set, "SpecifiedTradeSettlementHeaderMonetarySummation");
  const items = arr((tx as Record<string, unknown> | undefined)?.["IncludedSupplyChainTradeLineItem"] as unknown[]);
  const taxes = arr((set as Record<string, unknown> | undefined)?.["ApplicableTradeTax"] as unknown[]);
  const notes = arr((doc as Record<string, unknown> | undefined)?.["IncludedNote"] as unknown[]).map((n) => txt(n, "Content")).filter((x): x is string => Boolean(x));
  return {
    syntax: "CII",
    profile: txt(root, "ExchangedDocumentContext", "GuidelineSpecifiedDocumentContextParameter", "ID"),
    typeCode: txt(doc, "TypeCode"),
    number: txt(doc, "ID"),
    issueDate: isoFrom102(txt(doc, "IssueDateTime", "DateTimeString")),
    dueDate: isoFrom102(txt(set, "SpecifiedTradePaymentTerms", "DueDateDateTime", "DateTimeString")),
    currency: txt(set, "InvoiceCurrencyCode"),
    seller: ciiParty(get(agr, "SellerTradeParty")),
    buyer: ciiParty(get(agr, "BuyerTradeParty")),
    buyerReference: txt(agr, "BuyerReference"),
    paymentReference: txt(set, "PaymentReference"),
    iban: txt(set, "SpecifiedTradeSettlementPaymentMeans", "PayeePartyCreditorFinancialAccount", "IBANID"),
    bic: txt(set, "SpecifiedTradeSettlementPaymentMeans", "PayeeSpecifiedCreditorFinancialInstitution", "BICID"),
    netCents: cents(txt(sum, "TaxBasisTotalAmount")),
    vatCents: cents(txt(sum, "TaxTotalAmount")),
    grossCents: cents(txt(sum, "GrandTotalAmount")),
    payableCents: cents(txt(sum, "DuePayableAmount")),
    vatBreakdown: taxes.map((t) => ({
      category: txt(t, "CategoryCode") ?? "",
      rate: num(txt(t, "RateApplicablePercent")) ?? 0,
      basisCents: cents(txt(t, "BasisAmount")) ?? 0,
      vatCents: cents(txt(t, "CalculatedAmount")) ?? 0,
      reason: txt(t, "ExemptionReason"),
    })),
    notes,
    lines: items.map((it) => {
      const q = get(it, "SpecifiedLineTradeDelivery", "BilledQuantity") as Record<string, unknown> | string | undefined;
      return {
        name: txt(it, "SpecifiedTradeProduct", "Name") ?? "",
        description: txt(it, "SpecifiedTradeProduct", "Description"),
        quantity: num(typeof q === "object" ? String(q["#text"] ?? "") : (q ?? null)),
        unit: typeof q === "object" && q["@unitCode"] ? unitName(String(q["@unitCode"])) : null,
        netCents: cents(txt(it, "SpecifiedLineTradeSettlement", "SpecifiedTradeSettlementLineMonetarySummation", "LineTotalAmount")),
        vatRate: num(txt(it, "SpecifiedLineTradeSettlement", "ApplicableTradeTax", "RateApplicablePercent")),
      };
    }),
  };
}

function ublParty(p: unknown): EParty {
  const party = get(p, "Party");
  const schemes = arr((party as Record<string, unknown> | undefined)?.["PartyTaxScheme"] as unknown[]);
  let vatId: string | null = null, taxNumber: string | null = null;
  for (const s of schemes) {
    const id = txt(s, "CompanyID");
    if (txt(s, "TaxScheme", "ID") === "VAT") vatId = id;
    else taxNumber = id;
  }
  const endpoint = get(party, "EndpointID") as Record<string, unknown> | string | undefined;
  const endpointMail = typeof endpoint === "object" && endpoint["@schemeID"] === "EM" ? String(endpoint["#text"]) : null;
  return {
    name: txt(party, "PartyLegalEntity", "RegistrationName") ?? txt(party, "PartyName", "Name") ?? "",
    street: txt(party, "PostalAddress", "StreetName"),
    postalCode: txt(party, "PostalAddress", "PostalZone"),
    city: txt(party, "PostalAddress", "CityName"),
    country: txt(party, "PostalAddress", "Country", "IdentificationCode"),
    vatId, taxNumber,
    email: txt(party, "Contact", "ElectronicMail") ?? endpointMail,
    phone: txt(party, "Contact", "Telephone"),
    contactName: txt(party, "Contact", "Name"),
  };
}

function parseUBL(root: unknown, isCreditNote: boolean): IncomingEInvoice {
  const totals = get(root, "LegalMonetaryTotal");
  const taxTotal = get(root, "TaxTotal");
  const subs = arr((taxTotal as Record<string, unknown> | undefined)?.["TaxSubtotal"] as unknown[]);
  const lineKey = isCreditNote ? "CreditNoteLine" : "InvoiceLine";
  const qtyKey = isCreditNote ? "CreditedQuantity" : "InvoicedQuantity";
  const items = arr((root as Record<string, unknown>)[lineKey] as unknown[]);
  return {
    syntax: "UBL",
    profile: txt(root, "CustomizationID"),
    typeCode: txt(root, isCreditNote ? "CreditNoteTypeCode" : "InvoiceTypeCode"),
    number: txt(root, "ID"),
    issueDate: isoFrom102(txt(root, "IssueDate")),
    dueDate: isoFrom102(txt(root, "DueDate") ?? txt(root, "PaymentMeans", "PaymentDueDate")),
    currency: txt(root, "DocumentCurrencyCode"),
    seller: ublParty(get(root, "AccountingSupplierParty")),
    buyer: ublParty(get(root, "AccountingCustomerParty")),
    buyerReference: txt(root, "BuyerReference"),
    paymentReference: txt(root, "PaymentMeans", "PaymentID"),
    iban: txt(root, "PaymentMeans", "PayeeFinancialAccount", "ID"),
    bic: txt(root, "PaymentMeans", "PayeeFinancialAccount", "FinancialInstitutionBranch", "ID"),
    netCents: cents(txt(totals, "TaxExclusiveAmount")),
    vatCents: cents(txt(taxTotal, "TaxAmount")),
    grossCents: cents(txt(totals, "TaxInclusiveAmount")),
    payableCents: cents(txt(totals, "PayableAmount")),
    vatBreakdown: subs.map((s) => ({
      category: txt(s, "TaxCategory", "ID") ?? "",
      rate: num(txt(s, "TaxCategory", "Percent")) ?? 0,
      basisCents: cents(txt(s, "TaxableAmount")) ?? 0,
      vatCents: cents(txt(s, "TaxAmount")) ?? 0,
      reason: txt(s, "TaxCategory", "TaxExemptionReason"),
    })),
    notes: arr((root as Record<string, unknown>)["Note"] as unknown[]).map((n) => (typeof n === "string" ? n : txt({ n }, "n"))).filter((x): x is string => Boolean(x)),
    lines: items.map((it) => {
      const q = get(it, qtyKey) as Record<string, unknown> | string | undefined;
      return {
        name: txt(it, "Item", "Name") ?? "",
        description: txt(it, "Item", "Description"),
        quantity: num(typeof q === "object" ? String(q["#text"] ?? "") : (q ?? null)),
        unit: typeof q === "object" && q["@unitCode"] ? unitName(String(q["@unitCode"])) : null,
        netCents: cents(txt(it, "LineExtensionAmount")),
        vatRate: num(txt(it, "Item", "ClassifiedTaxCategory", "Percent")),
      };
    }),
  };
}

/** Liest eine E-Rechnung (XRechnung, ZUGFeRD/Factur-X-XML) in CII- oder UBL-Syntax. */
export function parseEInvoice(xml: string): IncomingEInvoice {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("XML mit DOCTYPE wird aus Sicherheitsgründen nicht gelesen.");
  const doc = parser.parse(xml) as Record<string, unknown>;
  if (doc.CrossIndustryInvoice) return parseCII(doc.CrossIndustryInvoice);
  if (doc.Invoice) return parseUBL(doc.Invoice, false);
  if (doc.CreditNote) return parseUBL(doc.CreditNote, true);
  throw new Error("Keine E-Rechnung erkannt (erwartet XRechnung oder ZUGFeRD in CII- oder UBL-Syntax).");
}
