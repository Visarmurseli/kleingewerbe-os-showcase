import { describe, expect, it } from "vitest";
import { amountsIn, datesIn, parseReceiptText } from "./index";

const today = "2026-12-05";

describe("amountsIn", () => {
  it("liest deutsche und englische Beträge", () => {
    expect(amountsIn("SUMME EUR 81,66")).toEqual([8166]);
    expect(amountsIn("Gesamt 1.234,56 €")).toEqual([123456]);
    expect(amountsIn("Total $9.99")).toEqual([999]);
    expect(amountsIn("Rabatt -2,00")).toEqual([-200]);
  });
  it("hält Datum, Uhrzeit, Prozent und Literpreise nicht für Beträge", () => {
    expect(amountsIn("Datum: 03.12.2026 14:32")).toEqual([]);
    expect(amountsIn("A 19% 65,93 12,53 78,46")).toEqual([6593, 1253, 7846]);
    expect(amountsIn("1,739 EUR/l 78,46 A")).toEqual([7846]);
    expect(amountsIn("Tel. 07141 123456")).toEqual([]);
  });
});

describe("datesIn", () => {
  it("kennt die üblichen Schreibweisen", () => {
    expect(datesIn("Datum: 03.12.2026")).toEqual(["2026-12-03"]);
    expect(datesIn("03.12.26 14:32")).toEqual(["2026-12-03"]);
    expect(datesIn("2026-11-30")).toEqual(["2026-11-30"]);
    expect(datesIn("Rechnungsdatum 3. Dezember 2026")).toEqual(["2026-12-03"]);
    expect(datesIn("Date of issue December 3, 2026")).toEqual(["2026-12-03"]);
    expect(datesIn("31.02.2026")).toEqual([]);
  });
});

describe("parseReceiptText", () => {
  it("Tankbeleg (Texterkennung eines Fotos)", () => {
    const text = `ARAL Tankstelle
Stuttgarter Str. 12
71638 Ludwigsburg
Tel. 07141 123456
Super E10 45,12 1
1,739 EUR/1L 78,46 A
Kaffee gross 3,20 B
SUMME EUR 81,66
EC-Karte 81,66
MwSt Netto Steuer Brutto
A 19% 65,93 12,53 78,46
B 7% 2,99 0,21 3,20
Datum: 03.12.2026 14:32
Beleg-Nr. 4711 Kasse 2
St-Nr. 71/123/45678`;
    expect(parseReceiptText(text, { today })).toEqual({
      grossCents: 8166, date: "2026-12-03", number: "4711", supplier: "Aral", supplierFrom: "brand", paid: true,
    });
  });

  it("Rechnung als PDF mit Betrag in der nächsten Zeile und Kleinunternehmer-Hinweis", () => {
    const text = `Muster IT GmbH · Hauptstr. 5 · 70173 Stuttgart
Vismuv – Inhaber: Visar Murseli
Musterweg 1
71634 Ludwigsburg
Rechnung
Rechnungsnummer: RE-2026-0042
Rechnungsdatum: 28.11.2026
Fällig am: 12.12.2026
Pos. Beschreibung Menge Preis
1 Website-Pflege November 1 150,00
Gesamtbetrag
150,00 €
Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.`;
    expect(parseReceiptText(text, { today, ownNames: ["Vismuv", "Visar Murseli"] })).toEqual({
      grossCents: 15000, date: "2026-11-28", number: "RE-2026-0042", vatRate: 0, supplier: "Muster IT GmbH", supplierFrom: "guess", paid: false,
    });
  });

  it("nimmt den Endbetrag, nicht Netto, Steuer oder Gegeben", () => {
    const text = `Bäckerei Schmid
Brezel 2x 1,20
Kaffee 2,90
Zwischensumme 4,10
Summe 4,10
Bar 10,00
Rückgeld 5,90
enthaltene MwSt 7% 0,27
26.11.2026`;
    const r = parseReceiptText(text, { today });
    expect(r.grossCents).toBe(410);
    expect(r.date).toBe("2026-11-26");
    expect(r.vatRate).toBe(7);
    expect(r.supplier).toBe("Bäckerei Schmid");
    expect(r.paid).toBe(true);
  });

  it("Gesamtbetrag inkl. MwSt zählt trotz MwSt im Text", () => {
    const text = `Rechnung Nr. 2026/118 vom 01.12.2026
Nettobetrag 100,00 EUR
zzgl. 19 % MwSt. 19,00 EUR
Gesamtbetrag inkl. MwSt. 119,00 EUR`;
    const r = parseReceiptText(text, { today });
    expect(r).toMatchObject({ grossCents: 11900, date: "2026-12-01", number: "2026/118", vatRate: 19 });
  });

  it("bevorzugt Händler aus deinen bisherigen Ausgaben", () => {
    const text = `ARAL Station Ludwigsburg-West
Summe 50,00
Datum 01.12.2026`;
    const r = parseReceiptText(text, { today, knownSuppliers: ["Aral", "Aral Station Ludwigsburg-West", "Deutsche Bahn"] });
    expect(r).toMatchObject({ supplier: "Aral Station Ludwigsburg-West", supplierFrom: "known" });
  });

  it("ignoriert Fälligkeitsdaten und Daten in der Zukunft", () => {
    const text = `Zahlbar bis 20.12.2026
Leistungsdatum 15.11.2026
Gesamt 12,00`;
    expect(parseReceiptText(text, { today }).date).toBe("2026-11-15");
    expect(parseReceiptText("Datum 24.12.2026\nSumme 3,00", { today }).date).toBeUndefined();
  });

  it("gemischte Steuersätze bleiben offen", () => {
    expect(parseReceiptText("A 19% 1,00\nB 7% 2,00\nSumme 3,00", { today }).vatRate).toBeUndefined();
  });

  it("ohne Stichwort nur bei genau einem Betrag", () => {
    expect(parseReceiptText("Parkschein\n4,50 EUR\n02.12.2026", { today }).grossCents).toBe(450);
    expect(parseReceiptText("Artikel A 4,50\nArtikel B 2,00", { today }).grossCents).toBeUndefined();
  });

  it("englische Rechnung (z. B. Software)", () => {
    const text = `Invoice number ABC12345-0001
Date of issue December 2, 2026
Anthropic, PBC
Bill to Vismuv
Subtotal $20.00
Total $20.00
Amount due $20.00`;
    expect(parseReceiptText(text, { today, ownNames: ["Vismuv"] })).toMatchObject({
      grossCents: 2000, date: "2026-12-02", number: "ABC12345-0001", supplier: "Anthropic", supplierFrom: "brand", paid: false,
    });
  });
});
