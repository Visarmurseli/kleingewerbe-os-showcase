import { describe, expect, it } from "vitest";
import { checkInvoice, formatIban, type InvoiceCheckInput, isValidIban } from "./index";

const base: InvoiceCheckInput = {
  taxMode: "kleinunternehmer",
  seller: { name: "Vismuv", street: "Musterstr. 1", postalCode: "71634", city: "Ludwigsburg", taxNumber: null },
  buyer: { name: "Autohaus", street: "Hauptstr. 2", postalCode: "70173", city: "Stuttgart" },
  gross: 300_00,
  lineCount: 1,
  issueDate: "2026-12-04",
  today: "2026-12-04",
};
const fields = (i: InvoiceCheckInput) => checkInvoice(i).map((x) => x.field);

describe("checkInvoice", () => {
  it("verlangt über 250 € Steuernummer oder USt-IdNr.", () => {
    expect(fields(base)).toEqual(["taxNumber"]);
    expect(fields({ ...base, seller: { ...base.seller, taxNumber: "71/123/45678" } })).toEqual([]);
    expect(fields({ ...base, seller: { ...base.seller, vatId: "DE123456789" } })).toEqual([]);
  });

  it("erlaubt Kleinbetragsrechnungen bis 250 € ohne Steuernummer und Kundenadresse", () => {
    expect(fields({ ...base, gross: 250_00, buyer: { name: "Privat" } })).toEqual([]);
    expect(fields({ ...base, gross: 250_01, buyer: { name: "Privat" } })).toEqual(["taxNumber", "buyer"]);
  });

  it("prüft Firmenanschrift, Positionen und Datum", () => {
    const r = fields({ ...base, seller: { name: "Vismuv", taxNumber: "1" }, lineCount: 0, gross: 0, issueDate: "2026-12-05" });
    expect(r).toEqual(["lines", "seller", "issueDate"]);
    expect(fields({ ...base, seller: { ...base.seller, taxNumber: "1" }, issueDate: null })).toEqual(["issueDate"]);
  });

  it("verlangt bei Regelbesteuerung ein Leistungsdatum", () => {
    const ok = { ...base, seller: { ...base.seller, taxNumber: "1" } };
    expect(fields({ ...ok, taxMode: "regel" })).toEqual(["serviceFrom"]);
    expect(fields({ ...ok, taxMode: "regel", serviceFrom: "2026-12-01" })).toEqual([]);
  });
});

describe("iban", () => {
  it("prüft die Prüfziffer", () => {
    expect(isValidIban("DE89 3704 0044 0532 0130 00")).toBe(true);
    expect(isValidIban("DE89 3704 0044 0532 0130 01")).toBe(false);
    expect(isValidIban("DE89")).toBe(false);
    expect(formatIban("de89370400440532013000")).toBe("DE89 3704 0044 0532 0130 00");
  });
});
