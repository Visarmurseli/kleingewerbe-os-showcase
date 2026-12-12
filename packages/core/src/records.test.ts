import { describe, expect, it } from "vitest";
import { defaultRetention, mayDelete } from "./records";

describe("Aufbewahrungsfristen", () => {
  it("rechnet ab Jahresende", () => {
    expect(defaultRetention("bank", "2026-11-03")).toEqual({ retainUntil: "2034-12-31", keepForever: false });
    expect(defaultRetention("finanzamt", "2026-01-15")).toEqual({ retainUntil: "2036-12-31", keepForever: false });
    expect(defaultRetention("schriftverkehr", "2026-12-31").retainUntil).toBe("2032-12-31");
  });
  it("dauerhaft und ohne Frist", () => {
    expect(defaultRetention("gewerbe", "2026-11-01")).toEqual({ retainUntil: null, keepForever: true });
    expect(defaultRetention("sonstiges", "2026-11-01")).toEqual({ retainUntil: null, keepForever: false });
  });
  it("löschen erst nach Fristende", () => {
    expect(mayDelete({ retainUntil: "2034-12-31", keepForever: false }, "2034-12-31")).toBe(false);
    expect(mayDelete({ retainUntil: "2034-12-31", keepForever: false }, "2035-01-01")).toBe(true);
    expect(mayDelete({ retainUntil: null, keepForever: true }, "2099-01-01")).toBe(false);
    expect(mayDelete({ retainUntil: null, keepForever: false }, "2026-01-01")).toBe(true);
  });
});
