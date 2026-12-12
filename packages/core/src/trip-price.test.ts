import { describe, expect, it } from "vitest";
import { suggestTripPrice } from "./index";

describe("suggestTripPrice", () => {
  it("rechnet mit dem mittleren Preis je km und rundet auf 5 €", () => {
    const trips = [
      { km: 230, priceCents: 18000, sameCustomer: false }, // 0,78 €/km
      { km: 100, priceCents: 9000, sameCustomer: false }, // 0,90 €/km
      { km: 50, priceCents: 6000, sameCustomer: false }, // 1,20 €/km
    ];
    expect(suggestTripPrice(150, trips)).toEqual({ priceCents: 13500, perKmCents: 90, basis: 3, sameCustomer: false });
  });

  it("nimmt die Fahrten desselben Kunden, wenn es mindestens zwei gibt", () => {
    const trips = [
      { km: 100, priceCents: 10000, sameCustomer: true },
      { km: 200, priceCents: 20000, sameCustomer: true },
      { km: 100, priceCents: 50000, sameCustomer: false },
    ];
    expect(suggestTripPrice(120, trips)).toMatchObject({ priceCents: 12000, sameCustomer: true, basis: 2 });
  });

  it("ohne Grundlage kein Vorschlag", () => {
    expect(suggestTripPrice(100, [])).toBeNull();
    expect(suggestTripPrice(0, [{ km: 100, priceCents: 9000, sameCustomer: true }])).toBeNull();
    expect(suggestTripPrice(100, [{ km: 2, priceCents: 9000, sameCustomer: true }])).toBeNull();
  });
});
