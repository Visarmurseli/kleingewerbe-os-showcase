import { describe, expect, it } from "vitest";
import { buildFacturXCII, buildXRechnungCII, epcPayload, type OutgoingEInvoice, parseEInvoice, xrechnungIssues, zugferdIssues } from "./index";

const inv: OutgoingEInvoice = {
  number: "RE-2026-0001", typeCode: "380", issueDate: "2026-12-04", dueDate: "2026-12-18",
  serviceFrom: "2026-12-01", serviceTo: "2026-12-03", buyerReference: "K-0001", taxMode: "kleinunternehmer",
  seller: { name: "Vismuv", contactName: "Visar Murseli", street: "Musterstr. 1", postalCode: "71634", city: "Ludwigsburg", taxNumber: "71/123/45678", email: "info@example.com", phone: "+49 157 1234567" },
  buyer: { name: "Autohaus Süd & Co. <GmbH>", street: "Hauptstr. 2", postalCode: "70173", city: "Stuttgart", vatId: "DE123456789" },
  iban: "DE89370400440532013000", notes: ["Gemäß § 19 UStG wird keine Umsatzsteuer berechnet."], paymentTerms: "Zahlbar bis 18.12.2026",
  lines: [
    { name: "Überführung VW Golf", description: "LB-AB 123", quantity: 1, unit: "Pauschale", unitPriceNet: 180_00, vatRate: 0, lineNet: 180_00 },
    { name: "Fahrtkosten", quantity: 289, unit: "km", unitPriceNet: 30, vatRate: 0, lineNet: 86_70 },
  ],
};

describe("XRechnung CII", () => {
  it("erzeugt Kleinunternehmer-Rechnung mit Kategorie E und Befreiungsgrund", () => {
    const xml = buildXRechnungCII(inv);
    expect(xml).toContain("urn:xeinkauf.de:kosit:xrechnung_3.0");
    expect(xml).toContain("<ram:CategoryCode>E</ram:CategoryCode>");
    expect(xml).toContain("<ram:ExemptionReason>Kleinunternehmer gemäß § 19 UStG</ram:ExemptionReason>");
    expect(xml).toContain('<ram:BilledQuantity unitCode="KMT">289</ram:BilledQuantity>');
    expect(xml).toContain("Autohaus Süd &amp; Co. &lt;GmbH&gt;");
    expect(xml).toContain('<ram:ID schemeID="FC">71/123/45678</ram:ID>');
    expect(xml).toContain("<ram:GrandTotalAmount>266.70</ram:GrandTotalAmount>");
    expect(xml).toContain("<ram:BillingSpecifiedPeriod>");
    // BR-CO-26: ohne USt-IdNr. steht die Steuernummer als Verkäuferkennung (BT-29) vorn
    expect(xml).toContain("<ram:SellerTradeParty><ram:ID>71/123/45678</ram:ID><ram:Name>Vismuv</ram:Name>");
    // Leistungsdatum nie leer (PEPPOL-EN16931-R008)
    expect(xml).toContain('<ram:ApplicableHeaderTradeDelivery><ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime><udt:DateTimeString format="102">20261203</udt:DateTimeString>');
    expect(buildXRechnungCII({ ...inv, seller: { ...inv.seller, vatId: "DE111111111" } })).toContain("<ram:SellerTradeParty><ram:Name>");
    expect(buildXRechnungCII({ ...inv, serviceFrom: null, serviceTo: null })).toContain('<udt:DateTimeString format="102">20261204</udt:DateTimeString></ram:OccurrenceDateTime>');
  });

  it("liest die eigene XRechnung wieder ein", () => {
    const p = parseEInvoice(buildXRechnungCII(inv));
    expect(p.syntax).toBe("CII");
    expect(p.number).toBe("RE-2026-0001");
    expect(p.issueDate).toBe("2026-12-04");
    expect(p.dueDate).toBe("2026-12-18");
    expect(p.seller).toMatchObject({ name: "Vismuv", taxNumber: "71/123/45678", email: "info@example.com", city: "Ludwigsburg" });
    expect(p.buyer.vatId).toBe("DE123456789");
    expect(p.iban).toBe("DE89370400440532013000");
    expect([p.netCents, p.vatCents, p.grossCents, p.payableCents]).toEqual([266_70, 0, 266_70, 266_70]);
    expect(p.lines).toHaveLength(2);
    expect(p.lines[1]).toMatchObject({ name: "Fahrtkosten", quantity: 289, unit: "km", netCents: 86_70 });
    expect(p.vatBreakdown[0]).toMatchObject({ category: "E", reason: "Kleinunternehmer gemäß § 19 UStG" });
  });

  it("rechnet bei Regelbesteuerung die Steuer je Satz", () => {
    const xml = buildXRechnungCII({ ...inv, taxMode: "regel", lines: [
      { name: "A", quantity: 1, unit: "Std", unitPriceNet: 100_00, vatRate: 19, lineNet: 100_00 },
      { name: "B", quantity: 1, unit: "Stk", unitPriceNet: 10_00, vatRate: 7, lineNet: 10_00 },
    ] });
    const p = parseEInvoice(xml);
    expect([p.netCents, p.vatCents, p.grossCents]).toEqual([110_00, 19_70, 129_70]);
    expect(p.vatBreakdown.map((v) => `${v.category}${v.rate}`)).toEqual(["S19", "S7"]);
  });

  it("meldet fehlende XRechnung-Angaben", () => {
    expect(xrechnungIssues(inv)).toEqual([]);
    expect(xrechnungIssues({ ...inv, seller: { name: "X" }, iban: null })).toHaveLength(5);
  });
});

describe("ZUGFeRD / Factur-X (EN 16931)", () => {
  it("nutzt die EN-16931-Kennung ohne XRechnung-Geschäftsprozess", () => {
    const xml = buildFacturXCII(inv);
    expect(xml).toContain("<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID>");
    expect(xml).not.toContain("xrechnung");
    expect(xml).not.toContain("BusinessProcessSpecifiedDocumentContextParameter");
    expect(xml).toContain("<ram:CategoryCode>E</ram:CategoryCode>");
  });

  it("liest die eigene ZUGFeRD-XML wieder ein", () => {
    const p = parseEInvoice(buildFacturXCII(inv));
    expect(p.syntax).toBe("CII");
    expect(p.number).toBe("RE-2026-0001");
    expect([p.netCents, p.vatCents, p.grossCents, p.payableCents]).toEqual([266_70, 0, 266_70, 266_70]);
    expect(p.lines).toHaveLength(2);
  });

  it("Storno als Gutschrift-Typ 381 mit positiven Beträgen", () => {
    const xml = buildFacturXCII({ ...inv, number: "ST-2026-0001", typeCode: "381" });
    expect(xml).toContain("<ram:TypeCode>381</ram:TypeCode>");
    expect(xml).toContain("<ram:GrandTotalAmount>266.70</ram:GrandTotalAmount>");
  });

  it("braucht weniger Angaben als XRechnung, aber Steuernummer und Anschrift", () => {
    expect(zugferdIssues(inv)).toEqual([]);
    // Ohne Leitweg-ID, E-Mail und IBAN geht ZUGFeRD trotzdem
    expect(zugferdIssues({ ...inv, seller: { ...inv.seller, email: null }, buyer: { ...inv.buyer } })).toEqual([]);
    expect(zugferdIssues({ ...inv, seller: { ...inv.seller, taxNumber: null, vatId: null } })).toEqual(["Steuernummer oder USt-IdNr. fehlt in den Firmendaten."]);
    expect(zugferdIssues({ ...inv, seller: { name: "X" }, buyer: { name: " " } })).toHaveLength(3);
  });
});

describe("GiroCode (EPC-QR)", () => {
  const base = { name: "Vismuv, Inh. Visar Murseli", iban: "DE89 3704 0044 0532 0130 00", amountCents: 266_70, reference: "RE-2026-0001" };

  it("baut den Inhalt nach EPC069-12 Version 002", () => {
    expect(epcPayload(base)).toBe(["BCD", "002", "1", "SCT", "", "Vismuv, Inh. Visar Murseli", "DE89370400440532013000", "EUR266.70", "", "", "RE-2026-0001"].join("\n"));
    expect(epcPayload({ ...base, bic: "cobadeffxxx" })?.split("\n")[4]).toBe("COBADEFFXXX");
  });

  it("liefert nichts bei ungültigen Angaben", () => {
    expect(epcPayload({ ...base, iban: "kein iban" })).toBeNull();
    expect(epcPayload({ ...base, amountCents: 0 })).toBeNull();
    expect(epcPayload({ ...base, amountCents: -5_00 })).toBeNull();
    expect(epcPayload({ ...base, name: "" })).toBeNull();
  });

  it("kürzt zu lange Namen und Verwendungszwecke", () => {
    const p = epcPayload({ ...base, name: "A".repeat(90), reference: "R".repeat(200) })!.split("\n");
    expect(p[5]).toHaveLength(70);
    expect(p[10]).toHaveLength(140);
  });
});

describe("Eingang", () => {
  it("liest XRechnung in UBL-Syntax", () => {
    const ubl = `<?xml version="1.0" encoding="UTF-8"?>
<ubl:Invoice xmlns:ubl="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</cbc:CustomizationID>
  <cbc:ID>4711</cbc:ID><cbc:IssueDate>2026-11-30</cbc:IssueDate><cbc:DueDate>2026-12-14</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode><cbc:Note>Danke</cbc:Note><cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
  <cbc:BuyerReference>04011000-12345-67</cbc:BuyerReference>
  <cac:AccountingSupplierParty><cac:Party><cbc:EndpointID schemeID="EM">rechnung@telko.example</cbc:EndpointID>
    <cac:PostalAddress><cbc:StreetName>Netzweg 1</cbc:StreetName><cbc:CityName>Bonn</cbc:CityName><cbc:PostalZone>53113</cbc:PostalZone><cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
    <cac:PartyTaxScheme><cbc:CompanyID>DE999999999</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>
    <cac:PartyLegalEntity><cbc:RegistrationName>Telko AG</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party><cac:PartyLegalEntity><cbc:RegistrationName>Vismuv</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingCustomerParty>
  <cac:PaymentMeans><cbc:PaymentMeansCode>58</cbc:PaymentMeansCode><cbc:PaymentID>4711</cbc:PaymentID><cac:PayeeFinancialAccount><cbc:ID>DE02120300000000202051</cbc:ID></cac:PayeeFinancialAccount></cac:PaymentMeans>
  <cac:TaxTotal><cbc:TaxAmount currencyID="EUR">4.78</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">25.12</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">4.78</cbc:TaxAmount><cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>
  <cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="EUR">25.12</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="EUR">25.12</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="EUR">29.90</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="EUR">29.90</cbc:PayableAmount></cac:LegalMonetaryTotal>
  <cac:InvoiceLine><cbc:ID>1</cbc:ID><cbc:InvoicedQuantity unitCode="MON">1</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="EUR">25.12</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>Mobilfunk Tarif M</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="EUR">25.12</cbc:PriceAmount></cac:Price></cac:InvoiceLine>
</ubl:Invoice>`;
    const p = parseEInvoice(ubl);
    expect(p).toMatchObject({ syntax: "UBL", number: "4711", issueDate: "2026-11-30", dueDate: "2026-12-14", buyerReference: "04011000-12345-67", paymentReference: "4711", iban: "DE02120300000000202051" });
    expect(p.seller).toMatchObject({ name: "Telko AG", vatId: "DE999999999", email: "rechnung@telko.example", city: "Bonn" });
    expect([p.netCents, p.vatCents, p.grossCents]).toEqual([25_12, 4_78, 29_90]);
    expect(p.lines[0]).toMatchObject({ name: "Mobilfunk Tarif M", unit: "Monat", quantity: 1, vatRate: 19 });
    expect(p.notes).toEqual(["Danke"]);
  });

  it("lehnt DOCTYPE und fremde XML-Dateien ab", () => {
    expect(() => parseEInvoice('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><x>&a;</x>')).toThrow(/DOCTYPE/);
    expect(() => parseEInvoice("<foo/>")).toThrow(/Keine E-Rechnung/);
  });
});
