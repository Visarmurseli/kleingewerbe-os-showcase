/**
 * Fahrzeugskizze für das Übergabeprotokoll: rechte Seite, Draufsicht und linke Seite übereinander, die Front zeigt nach links
 * (wie ein aufgeklapptes Auto: die rechte Seite liegt in der Draufsicht oben). Schäden werden als nummerierte Punkte
 * in Skizzen-Koordinaten gespeichert, damit Bildschirm und PDF dieselbe Zeichnung nutzen.
 */

export const SKETCH = { width: 280, height: 302 } as const;

export const DAMAGE_TYPES = ["Kratzer", "Delle", "Steinschlag", "Riss/Bruch", "Fehlt", "Sonstiges"] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export type DamageMark = {
  x: number;
  y: number;
  type: DamageType;
  note?: string;
  /** Schon bei der Abholung festgehalten (nur im Übergabeprotokoll) */
  before?: boolean;
};

export const MAX_DAMAGE_MARKS = 40;

type View = { key: "right" | "top" | "left"; label: string; dx: number; dy: number; height: number };

const SIDE_BODY =
  "M4 52 L4 40 Q4 32 14 30 L70 26 L100 8 Q104 5 112 5 L178 5 Q186 5 190 9 L214 28 L248 31 Q256 33 256 42 L256 52 L226 52 A16 16 0 0 0 194 52 L66 52 A16 16 0 0 0 34 52 Z";
const SIDE_DETAILS = [
  "M76 27 L102 11 Q105 9 112 9 L140 9 L140 27 Z",
  "M146 27 L146 9 L176 9 Q183 9 187 13 L205 27 Z",
  "M95 28 L95 50",
  "M143 27 L143 50",
  "M192 29 L192 42",
];
const SIDE_WHEELS = ["M62 52 A12 12 0 1 1 38 52 A12 12 0 1 1 62 52 Z", "M222 52 A12 12 0 1 1 198 52 A12 12 0 1 1 222 52 Z"];

const TOP_BODY = "M20 4 L236 4 Q256 4 257 24 L257 66 Q256 86 236 86 L20 86 Q3 86 3 66 L3 24 Q3 4 20 4 Z";
const TOP_DETAILS = [
  "M78 14 L98 20 L98 70 L78 76 Q72 45 78 14 Z",
  "M98 20 L180 20 L180 70 L98 70 Z",
  "M180 20 L200 16 Q206 45 200 74 L180 70 Z",
  "M22 22 Q48 13 78 14",
  "M22 68 Q48 77 78 76",
  "M88 4 L84 -2 L96 -2 L94 4",
  "M88 86 L84 92 L96 92 L94 86",
];

export const SKETCH_VIEWS: readonly View[] = [
  { key: "right", label: "Rechte Seite (Beifahrer)", dx: 10, dy: 18, height: 64 },
  { key: "top", label: "Von oben", dx: 10, dy: 116, height: 92 },
  { key: "left", label: "Linke Seite (Fahrer)", dx: 10, dy: 234, height: 64 },
];

/** Pfade je Ansicht in eigenen Koordinaten; gezeichnet wird mit Verschiebung um dx/dy. */
export function sketchShapes(view: View["key"]): { body: string; details: string[] } {
  return view === "top"
    ? { body: TOP_BODY, details: TOP_DETAILS }
    : { body: SIDE_BODY, details: [...SIDE_DETAILS, ...SIDE_WHEELS] };
}

/** Beschriftungen über den Ansichten */
export const SKETCH_LABELS = [
  ...SKETCH_VIEWS.map((v) => ({ text: v.label, x: 10, y: v.dy - 8, anchor: "start" as const })),
  { text: "Front zeigt nach links", x: 270, y: 10, anchor: "end" as const },
];

/** Welche Ansicht liegt an diesem Punkt? (null außerhalb aller Ansichten) */
function viewAt(y: number): View | null {
  return SKETCH_VIEWS.find((v) => y >= v.dy - 6 && y <= v.dy + v.height + 6) ?? null;
}

/** Ort eines Punktes in Worten, z. B. „Fahrerseite hinten“ oder „Motorhaube“. */
export function damageZone(x: number, y: number): string {
  const view = viewAt(y);
  if (!view) return "";
  const lx = x - view.dx;
  if (lx < 16) return "Front";
  if (lx > 250) return "Heck";
  if (view.key === "top") {
    const ly = y - view.dy;
    const mirror = lx >= 82 && lx <= 98;
    if (mirror && ly < 4) return "Außenspiegel rechts";
    if (mirror && ly > 86) return "Außenspiegel links";
    if (lx < 78) return "Motorhaube";
    if (lx < 98) return "Frontscheibe";
    if (lx < 180) return "Dach";
    if (lx < 202) return "Heckscheibe";
    return "Heckklappe";
  }
  const side = view.key === "left" ? "Fahrerseite" : "Beifahrerseite";
  const ly = y - view.dy;
  if (ly > 40 && (Math.hypot(lx - 50, ly - 52) <= 14 || Math.hypot(lx - 210, ly - 52) <= 14)) {
    return `${lx < 130 ? "Rad vorne" : "Rad hinten"} ${view.key === "left" ? "links" : "rechts"}`;
  }
  return `${side} ${lx < 95 ? "vorne" : lx < 192 ? "Mitte" : "hinten"}`;
}

/** Eine Zeile je Markierung: „1. Kratzer, Fahrerseite hinten: 10 cm (Foto 4)“ */
export function damageLine(m: DamageMark, i: number): string {
  const zone = damageZone(m.x, m.y);
  return `${i + 1}. ${m.type}${zone ? `, ${zone}` : ""}${m.note ? `: ${m.note}` : ""}${m.before ? " (schon bei der Abholung)" : ""}`;
}

/** Prüft gespeicherte oder gesendete Markierungen; null, wenn etwas nicht passt. */
export function parseDamageMarks(value: unknown): DamageMark[] | null {
  let data = value;
  if (typeof value === "string") {
    if (!value.trim()) return [];
    try {
      data = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(data) || data.length > MAX_DAMAGE_MARKS) return null;
  const out: DamageMark[] = [];
  for (const m of data) {
    if (!m || typeof m !== "object") return null;
    const { x, y, type, note, before } = m as Record<string, unknown>;
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (x < 0 || x > SKETCH.width || y < 0 || y > SKETCH.height) return null;
    if (typeof type !== "string" || !(DAMAGE_TYPES as readonly string[]).includes(type)) return null;
    if (note != null && typeof note !== "string") return null;
    const text = typeof note === "string" ? note.trim().slice(0, 120) : "";
    out.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, type: type as DamageType, ...(text ? { note: text } : {}), ...(before === true ? { before: true } : {}) });
  }
  return out;
}
