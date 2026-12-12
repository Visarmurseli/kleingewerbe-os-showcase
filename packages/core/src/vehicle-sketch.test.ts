import { describe, expect, it } from "vitest";
import { damageLine, damageZone, parseDamageMarks, SKETCH_VIEWS } from "./index";

const at = (view: "right" | "top" | "left", lx: number, ly: number) => {
  const v = SKETCH_VIEWS.find((x) => x.key === view)!;
  return [v.dx + lx, v.dy + ly] as const;
};

describe("Fahrzeugskizze", () => {
  it("benennt die Stelle eines Schadens", () => {
    expect(damageZone(...at("left", 220, 35))).toBe("Fahrerseite hinten");
    expect(damageZone(...at("right", 60, 35))).toBe("Beifahrerseite vorne");
    expect(damageZone(...at("right", 120, 20))).toBe("Beifahrerseite Mitte");
    expect(damageZone(...at("left", 50, 55))).toBe("Rad vorne links");
    expect(damageZone(...at("top", 40, 45))).toBe("Motorhaube");
    expect(damageZone(...at("top", 88, 45))).toBe("Frontscheibe");
    expect(damageZone(...at("top", 140, 45))).toBe("Dach");
    expect(damageZone(...at("top", 230, 45))).toBe("Heckklappe");
    expect(damageZone(...at("top", 5, 45))).toBe("Front");
    expect(damageZone(...at("left", 255, 45))).toBe("Heck");
    expect(damageZone(...at("top", 90, 0))).toBe("Außenspiegel rechts");
    expect(damageZone(140, 100)).toBe("");
  });

  it("schreibt eine Zeile je Markierung", () => {
    const [x, y] = at("left", 220, 35);
    expect(damageLine({ x, y, type: "Kratzer", note: "ca. 10 cm (Foto 4)" }, 0)).toBe("1. Kratzer, Fahrerseite hinten: ca. 10 cm (Foto 4)");
    expect(damageLine({ x, y, type: "Delle", before: true }, 2)).toBe("3. Delle, Fahrerseite hinten (schon bei der Abholung)");
  });

  it("prüft Markierungen aus dem Formular", () => {
    expect(parseDamageMarks("")).toEqual([]);
    expect(parseDamageMarks('[{"x":12.345,"y":50,"type":"Delle","note":"  klein  "}]')).toEqual([{ x: 12.3, y: 50, type: "Delle", note: "klein" }]);
    expect(parseDamageMarks('[{"x":12,"y":50,"type":"Beule"}]')).toBeNull();
    expect(parseDamageMarks('[{"x":-1,"y":50,"type":"Delle"}]')).toBeNull();
    expect(parseDamageMarks("kein json")).toBeNull();
    expect(parseDamageMarks(JSON.stringify(Array.from({ length: 41 }, () => ({ x: 1, y: 1, type: "Delle" }))))).toBeNull();
    expect(parseDamageMarks([{ x: 1, y: 1, type: "Fehlt", before: true, extra: 1 }])).toEqual([{ x: 1, y: 1, type: "Fehlt", before: true }]);
  });
});
