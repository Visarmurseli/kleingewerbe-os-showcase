import { describe, expect, it } from "vitest";
import { bankRowKey, matchTransaction, type MatchCandidate, parseAmount, parseBankStatement, parseDate, purposeMentions, splitCsv } from "./bank";

const SPARKASSE = `"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"
"DE89370400440532013000";"03.12.26";"03.12.26";"GUTSCHR. UEBERWEISUNG";"RE-2026-0001 Danke";"";"";"";"";"";"";"Autohaus Sued GmbH";"DE02120300000000202051";"BYLADEM1001";"330,00";"EUR";"Umsatz gebucht"
"DE89370400440532013000";"02.12.26";"02.12.26";"KARTENZAHLUNG";"ARAL Tankstelle Ludwigsburg";"";"";"";"";"";"";"ARAL AG";"";"";"-65,40";"EUR";"Umsatz gebucht"
`;

const DKB = `"Konto";"Girokonto DE89370400440532013000"
""
"Kontostand vom 04.12.2026:";"1.234,56 €"
""
"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"
"03.12.26";"03.12.26";"Gebucht";"Autohaus Süd GmbH";"Visar Murseli";"Rechnung RE 2026 0001";"Eingang";"DE02 1203 0000 0000 2020 51";"1.330,5";"";"";""
"02.12.26";"02.12.26";"Gebucht";"Visar Murseli";"Telekom Deutschland GmbH";"Rechnung 4711";"Ausgang";"DE12500105170648489890";"-39,95";"";"";""
`;

const ING = `Umsatzanzeige;Datei erstellt am: 04.12.2026 10:00
;Letztes Update: aktuell

IBAN;DE89 3704 0044 0532 0130 00
Kontoname;Girokonto

Buchung;Wertstellungsdatum;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung
03.12.2026;03.12.2026;Autohaus Süd GmbH;Gutschrift;RE-2026-0001;1.234,00;EUR;330,00;EUR
`;

const VOLKSBANK = `Bezeichnung Auftragskonto;IBAN Auftragskonto;BIC Auftragskonto;Bankname Auftragskonto;Buchungstag;Valutadatum;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;BIC (SWIFT-Code) Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag;Waehrung;Saldo nach Buchung;Bemerkung
Girokonto;DE89370400440532013000;GENODES1VBL;Volksbank;03.12.2026;03.12.2026;Autohaus Süd GmbH;DE02120300000000202051;BYLADEM1001;Gutschrift;"RE-2026-0001; Überführung";330,00;EUR;1.000,00;
`;

const N26 = `"Booking Date","Value Date","Partner Name","Partner Iban","Type","Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"
"2026-12-03","2026-12-03","Autohaus Süd GmbH","DE02120300000000202051","Credit Transfer","RE-2026-0001","Main Account","330.0","","",""
"2026-12-02","2026-12-02","Shell","","Debit Card Payment","-","Main Account","-52.1","","",""
`;

const CAMT = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt><GrpHdr><MsgId>1</MsgId></GrpHdr><Stmt><Id>1</Id>
<Ntry><Amt Ccy="EUR">330.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><Dt>2026-12-03</Dt></BookgDt>
<NtryDtls><TxDtls><RltdPties><Dbtr><Pty><Nm>Autohaus Süd GmbH</Nm></Pty></Dbtr><DbtrAcct><Id><IBAN>DE02120300000000202051</IBAN></Id></DbtrAcct></RltdPties>
<RmtInf><Ustrd>RE-2026-0001</Ustrd><Ustrd>Danke</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">65.40</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-12-02</Dt></BookgDt>
<NtryDtls><TxDtls><RltdPties><Cdtr><Nm>ARAL AG</Nm></Cdtr></RltdPties><RmtInf><Ustrd>Tanken</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">10.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts><Cd>PDNG</Cd></Sts><BookgDt><Dt>2026-12-04</Dt></BookgDt></Ntry>
</Stmt></BkToCstmrStmt></Document>`;

describe("Beträge und Daten", () => {
  it("liest deutsche und englische Schreibweisen", () => {
    expect(parseAmount("1.234,56")).toBe(123456);
    expect(parseAmount("-85,00 €")).toBe(-8500);
    expect(parseAmount("330.0")).toBe(33000);
    expect(parseAmount("1,234.56")).toBe(123456);
    expect(parseAmount("12,50-")).toBe(-1250);
    expect(parseAmount("abc")).toBeNull();
    expect(parseDate("03.12.26")).toBe("2026-12-03");
    expect(parseDate("3.1.2027")).toBe("2027-01-03");
    expect(parseDate("31.02.2026")).toBeNull();
  });
  it("CSV mit Anführungszeichen und Trennzeichen im Feld", () => {
    expect(splitCsv('a;"b;c";"d ""x"""\n1;2;3', ";")).toEqual([["a", "b;c", 'd "x"'], ["1", "2", "3"]]);
  });
});

describe("Bankformate", () => {
  it("Sparkasse", () => {
    const r = parseBankStatement(SPARKASSE);
    expect(r.rows).toEqual([
      { bookingDate: "2026-12-03", amountCents: 33000, purpose: "RE-2026-0001 Danke", counterparty: "Autohaus Sued GmbH", counterpartyIban: "DE02120300000000202051" },
      { bookingDate: "2026-12-02", amountCents: -6540, purpose: "ARAL Tankstelle Ludwigsburg", counterparty: "ARAL AG", counterpartyIban: null },
    ]);
  });
  it("DKB mit Vorspann und getrennten Spalten für Zahler und Empfänger", () => {
    const r = parseBankStatement(DKB);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ amountCents: 133050, counterparty: "Autohaus Süd GmbH", counterpartyIban: "DE02120300000000202051" });
    expect(r.rows[1]).toMatchObject({ amountCents: -3995, counterparty: "Telekom Deutschland GmbH" });
  });
  it("ING mit Saldo-Spalte vor dem Betrag", () => {
    const r = parseBankStatement(ING);
    expect(r.rows).toEqual([{ bookingDate: "2026-12-03", amountCents: 33000, purpose: "RE-2026-0001", counterparty: "Autohaus Süd GmbH", counterpartyIban: null }]);
  });
  it("Volksbank", () => {
    const r = parseBankStatement(VOLKSBANK);
    expect(r.rows[0]).toMatchObject({ amountCents: 33000, purpose: "RE-2026-0001; Überführung", counterparty: "Autohaus Süd GmbH", counterpartyIban: "DE02120300000000202051" });
  });
  it("N26", () => {
    const r = parseBankStatement(N26);
    expect(r.rows.map((x) => x.amountCents)).toEqual([33000, -5210]);
    expect(r.rows[0]!.counterpartyIban).toBe("DE02120300000000202051");
  });
  it("CAMT.053, vorgemerkte Umsätze werden übersprungen", () => {
    const r = parseBankStatement(CAMT);
    expect(r.format).toBe("CAMT.053");
    expect(r.skipped).toBe(1);
    expect(r.rows).toEqual([
      { bookingDate: "2026-12-03", amountCents: 33000, purpose: "RE-2026-0001 Danke", counterparty: "Autohaus Süd GmbH", counterpartyIban: "DE02120300000000202051" },
      { bookingDate: "2026-12-02", amountCents: -6540, purpose: "Tanken", counterparty: "ARAL AG", counterpartyIban: null },
    ]);
  });
  it("CAMT.053 mit Zeitstempel, Währungsattribut und ohne Einzelumsatz-Details", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
<Ntry><Amt Ccy="EUR">120.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><DtTm>2026-12-04T09:15:02.123Z</DtTm></BookgDt>
<NtryDtls><TxDtls><RltdPties><Dbtr><Nm>Mietwagen Schulz</Nm></Dbtr><DbtrAcct><Id><IBAN>DE02120300000000202051</IBAN></Id></DbtrAcct></RltdPties>
<RmtInf><Ustrd>RE-2026-0002</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">49.90</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><DtTm>2026-12-05T18:01:00Z</DtTm></BookgDt>
<AddtlNtryInf>Deutsche Bahn</AddtlNtryInf></Ntry>
</Stmt></BkToCstmrStmt></Document>`;
    expect(parseBankStatement(xml).rows).toEqual([
      { bookingDate: "2026-12-04", amountCents: 12000, purpose: "RE-2026-0002", counterparty: "Mietwagen Schulz", counterpartyIban: "DE02120300000000202051" },
      { bookingDate: "2026-12-05", amountCents: -4990, purpose: "Deutsche Bahn", counterparty: null, counterpartyIban: null },
    ]);
  });
  it("lehnt DOCTYPE und unbekannte Dateien ab", () => {
    expect(() => parseBankStatement('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><Document/>')).toThrow(/DOCTYPE/);
    expect(() => parseBankStatement("foo;bar\n1;2")).toThrow(/Kopfzeile/);
  });
  it("Dublettenschlüssel unterscheidet identische Zeilen nur über den Zähler", () => {
    const row = parseBankStatement(ING).rows[0]!;
    expect(bankRowKey(row, 0)).toBe(bankRowKey({ ...row }, 0));
    expect(bankRowKey(row, 0)).not.toBe(bankRowKey(row, 1));
  });
});

describe("Zuordnung", () => {
  const inv = (id: string, number: string, amount: number, name = "Autohaus Süd GmbH"): MatchCandidate => ({ kind: "invoice", id, amountCents: amount, reference: number, name });
  const tx = (amountCents: number, purpose: string, counterparty: string | null = null) => ({ amountCents, purpose, counterparty, counterpartyIban: null });

  it("erkennt Rechnungsnummern in verschiedenen Schreibweisen", () => {
    expect(purposeMentions("Rechnung RE 2026 0007", "RE-2026-0007")).toBe(true);
    expect(purposeMentions("RE20260007", "RE-2026-0007")).toBe(true);
    expect(purposeMentions("Re.Nr. 2026/7", "RE-2026-0007")).toBe(true);
    expect(purposeMentions("2026-0070", "RE-2026-0007")).toBe(false);
    expect(purposeMentions("Kundennr 12026 00071", "RE-2026-0007")).toBe(false);
  });
  it("Nummer und Betrag: sicher", () => {
    const m = matchTransaction(tx(33000, "RE-2026-0001"), [inv("a", "RE-2026-0001", 33000), inv("b", "RE-2026-0002", 33000)]);
    expect(m?.candidate.id).toBe("a");
    expect(m?.confidence).toBe("sicher");
  });
  it("nur Betrag bei einem Kandidaten: wahrscheinlich; bei zweien: kein Vorschlag", () => {
    expect(matchTransaction(tx(33000, "Danke"), [inv("a", "RE-2026-0001", 33000)])?.confidence).toBe("wahrscheinlich");
    expect(matchTransaction(tx(33000, "Danke"), [inv("a", "RE-2026-0001", 33000), inv("b", "RE-2026-0002", 33000)])).toBeNull();
  });
  it("Betrag und Name bei zwei gleich hohen Rechnungen entscheidet der Name", () => {
    const m = matchTransaction(tx(33000, "Danke", "Autohaus Süd GmbH"), [inv("a", "RE-2026-0001", 33000), inv("b", "RE-2026-0002", 33000, "Kanzlei Weber")]);
    expect(m?.candidate.id).toBe("a");
    expect(m?.confidence).toBe("wahrscheinlich");
  });
  it("Teilzahlung mit Nummer", () => {
    const m = matchTransaction(tx(10000, "RE-2026-0001 Anzahlung"), [inv("a", "RE-2026-0001", 33000)]);
    expect(m?.candidate.id).toBe("a");
  });
  it("falscher Betrag ohne Nummer: nichts", () => {
    expect(matchTransaction(tx(12300, "Danke", "Autohaus Süd GmbH"), [inv("a", "RE-2026-0001", 33000)])).toBeNull();
  });
  it("Eingänge nur gegen Rechnungen, Ausgänge nur gegen Ausgaben", () => {
    const exp: MatchCandidate = { kind: "expense", id: "e", amountCents: 3995, reference: "4711", name: "Telekom" };
    expect(matchTransaction(tx(3995, "Rechnung 4711"), [exp])).toBeNull();
    expect(matchTransaction(tx(-3995, "Rechnung 4711", "Telekom Deutschland GmbH"), [exp])?.confidence).toBe("sicher");
  });
  it("bereits erfasste Zahlung geht vor", () => {
    const pay: MatchCandidate = { kind: "payment", id: "p", amountCents: 33000, reference: "RE-2026-0001", name: "Autohaus Süd GmbH" };
    const m = matchTransaction(tx(33000, "RE-2026-0001"), [inv("a", "RE-2026-0001", 33000), pay]);
    expect(m?.candidate.kind).toBe("payment");
    expect(m?.confidence).toBe("sicher");
  });
});
