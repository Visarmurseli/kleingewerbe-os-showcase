import { describe, expect, it } from "vitest";
import { learnFromHistory, normalizeParty } from "./bank-rules";

type V = { supplier: string; category: string };
const same = (a: V, b: V) => a.supplier === b.supplier && a.category === b.category;
const telekom = { supplier: "Telekom", category: "telefon" };

describe("Wie letztes Mal", () => {
  it("vergleicht Namen ohne Rechtsform", () => {
    expect(normalizeParty("Telekom Deutschland GmbH")).toBe("telekom");
    expect(normalizeParty("TELEKOM DEUTSCHLAND GMBH")).toBe("telekom");
    expect(normalizeParty("PayPal (Europe) S.a.r.l. et Cie., S.C.A.")).toBe("paypal et cie s c a");
    expect(normalizeParty("Müller & Söhne e.K.")).toBe("mueller soehne");
    expect(normalizeParty(null)).toBe("");
  });

  it("erkennt an der IBAN, auch wenn der Name anders geschrieben ist", () => {
    const r = learnFromHistory(
      { counterpartyIban: "DE89 3704 0044 0532 0130 00", counterparty: "TELEKOM DT GMBH" },
      [{ iban: "DE89370400440532013000", counterparty: "Telekom Deutschland GmbH", value: telekom }],
      same,
    );
    expect(r).toEqual({ value: telekom, by: "iban", count: 1 });
  });

  it("nimmt sonst den Namen", () => {
    const r = learnFromHistory({ counterpartyIban: null, counterparty: "Telekom Deutschland GmbH" },
      [{ iban: null, counterparty: "TELEKOM DEUTSCHLAND GMBH", value: telekom }], same);
    expect(r?.by).toBe("name");
  });

  it("schlägt nichts vor, wenn die letzten Zuordnungen uneinig sind", () => {
    const paypal = "LU89751000135104200E";
    const history = [
      { iban: paypal, counterparty: "PayPal", value: { supplier: "Amazon", category: "buero" } },
      { iban: paypal, counterparty: "PayPal", value: { supplier: "Bahn", category: "reisekosten" } },
    ];
    expect(learnFromHistory({ counterpartyIban: paypal, counterparty: "PayPal" }, history, same)).toBeNull();
  });

  it("zählt nur die letzten Treffer, ältere Abweichungen stören nicht", () => {
    const old = { supplier: "Telekom", category: "sonstiges" };
    const history = [1, 2, 3].map(() => ({ iban: "DE1", counterparty: "Telekom", value: telekom }))
      .concat([{ iban: "DE1", counterparty: "Telekom", value: old }]);
    expect(learnFromHistory({ counterpartyIban: "DE1", counterparty: "Telekom" }, history, same)?.value).toEqual(telekom);
  });

  it("findet nichts ohne passende Geschichte", () => {
    expect(learnFromHistory({ counterpartyIban: "DE2", counterparty: "Vodafone" }, [{ iban: "DE1", counterparty: "Telekom", value: telekom }], same)).toBeNull();
  });
});
