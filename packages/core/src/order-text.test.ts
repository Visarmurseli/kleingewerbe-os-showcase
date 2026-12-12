import { describe, expect, it } from "vitest";
import { parseOrderText } from "./index";

const today = "2026-12-06";

describe("parseOrderText", () => {
  it("Auftragsmail mit Stichworten (weitergeleitet)", () => {
    const text = `Von: Disposition Autohaus Müller <dispo@autohaus-mueller.de>
Gesendet: Freitag, 4. Dezember 2026 10:12
An: info@vismuv.example
Betreff: Überführungsauftrag 2026-1187

Hallo Herr Murseli,

bitte übernehmen Sie folgenden Auftrag:

Auftragsnummer: 2026-1187
Fahrzeug: VW Golf 8 Variant, weiß
Kennzeichen: LB-AM 4711
FIN: WVWZZZCDZMW123456

Abholung:
Autohaus Müller GmbH
Stuttgarter Str. 100
71638 Ludwigsburg

Abholtermin: 08.12.2026 ab 08:00 Uhr

Zieladresse:
Leasing Rückgabe Center
Industriestraße 7
80939 München

Entfernung ca. 230 km
Vergütung: 180,00 € pauschal

Viele Grüße`;
    expect(parseOrderText(text, { today, customers: [{ id: "c1", name: "Autohaus Müller", email: "dispo@autohaus-mueller.de" }, { id: "c2", name: "Mietwagen Schulz" }] })).toEqual({
      fromLocation: "Autohaus Müller GmbH, Stuttgarter Str. 100, 71638 Ludwigsburg",
      toLocation: "Leasing Rückgabe Center, Industriestraße 7, 80939 München",
      date: "2026-12-08", time: "08:00", licensePlate: "LB-AM 4711", vehicle: "VW Golf 8 Variant, weiß", vin: "WVWZZZCDZMW123456",
      orderNumber: "2026-1187", priceCents: 18000, kilometers: 230, customerId: "c1",
    });
  });

  it("kurze Nachricht ohne Stichworte", () => {
    const text = "Hi Visar, kannst du am Mittwoch 9.12. den BMW X3 (S-XY 123) von Stuttgart nach Frankfurt am Main bringen? Gruß Tom von Mietwagen Schulz";
    expect(parseOrderText(text, { today, customers: [{ id: "c2", name: "Mietwagen Schulz" }] })).toEqual({
      fromLocation: "Stuttgart", toLocation: "Frankfurt am Main", date: "2026-12-09", licensePlate: "S-XY 123", customerId: "c2",
    });
  });

  it("Adresse in einer Zeile mit Termin davor", () => {
    const text = `Abholung am 10.12.2026 um 9 Uhr bei Autohaus Weber, Hauptstr. 5, 70173 Stuttgart
Anlieferung: Kunde Meier, Bahnhofstr. 2, 89073 Ulm`;
    expect(parseOrderText(text, { today })).toMatchObject({
      fromLocation: "Autohaus Weber, Hauptstr. 5, 70173 Stuttgart", toLocation: "Kunde Meier, Bahnhofstr. 2, 89073 Ulm",
      date: "2026-12-10", time: "09:00",
    });
  });

  it("„Von:“ als Mail-Kopf ist kein Abholort, „von 8 bis 10 Uhr“ auch nicht", () => {
    const text = `Von: Max Muster <max@example.com>
Bitte das Fahrzeug von 8 bis 10 Uhr abholen.
Nach: Leipzig`;
    const r = parseOrderText(text, { today });
    expect(r.fromLocation).toBeUndefined();
    expect(r.toLocation).toBe("Leipzig");
  });

  it("km-Stand und Erstzulassung werden nicht verwechselt", () => {
    const text = `Erstzulassung: 03.05.2021
km-Stand: 45.000 km
Überführung am 15.12.2026`;
    const r = parseOrderText(text, { today });
    expect(r.date).toBe("2026-12-15");
    expect(r.kilometers).toBeUndefined();
  });

  it("Datum ohne Jahr, schon vorbei: nächstes Jahr", () => {
    expect(parseOrderText("Termin: 3.1.", { today }).date).toBe("2027-01-03");
  });
});
