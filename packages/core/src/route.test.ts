import { describe, expect, it } from "vitest";
import { formatDriveTime, geocodeQuery } from "./index";

describe("Strecke", () => {
  it("lässt Namen vor der Anschrift für die Ortssuche weg", () => {
    expect(geocodeQuery("Autohaus Müller GmbH, Stuttgarter Str. 100, 71638 Ludwigsburg")).toBe("Stuttgarter Str. 100, 71638 Ludwigsburg");
    expect(geocodeQuery("Leasing Rückgabe Center, Abteilung B, Industriestraße 7, 80939 München")).toBe("Industriestraße 7, 80939 München");
    expect(geocodeQuery("Bahnhofstr. 2, 89073 Ulm")).toBe("Bahnhofstr. 2, 89073 Ulm");
    expect(geocodeQuery("Frankfurt am Main")).toBe("Frankfurt am Main");
  });

  it("schreibt die Fahrzeit", () => {
    expect(formatDriveTime(45)).toBe("45 Min");
    expect(formatDriveTime(145.4)).toBe("2 Std 25 Min");
    expect(formatDriveTime(120)).toBe("2 Std");
  });
});
