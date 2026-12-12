import { describe, expect, it } from "vitest";
import { parseOdometerText } from "./index";

describe("parseOdometerText", () => {
  it("nimmt den Gesamt-km-Stand, nicht Tageskilometer, Uhrzeit oder Temperatur", () => {
    expect(parseOdometerText("12:45  4°C\nTRIP A 123.4 km\n48250 km")).toBe(48250);
    expect(parseOdometerText("ODO 48.250 km  Reichweite 420 km")).toBe(48250);
    expect(parseOdometerText("048250")).toBe(48250);
    expect(parseOdometerText("Trip 123,4 km")).toBeNull();
  });

  it("bevorzugt Zahlen mit km dahinter", () => {
    expect(parseOdometerText("2500 U/min\n12345 km")).toBe(12345);
  });

  it("nutzt den km-Stand der Abholung als Grenze", () => {
    // Übergabe: mindestens der Stand der Abholung, höchstens ein paar Tausend mehr
    expect(parseOdometerText("98250 1234567", { min: 98000 })).toBe(98250);
    expect(parseOdometerText("48250", { min: 50000 })).toBeNull();
    // Abholung: höchstens der Stand der Übergabe
    expect(parseOdometerText("48250 99999", { max: 48600 })).toBe(48250);
  });
});
