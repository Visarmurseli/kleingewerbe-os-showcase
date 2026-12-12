/** Bezeichnungen und Auswahllisten fürs Übergabeprotokoll. Ohne Datenbank, damit auch Formulare im Browser sie nutzen. */

export type HandoverKind = "pickup" | "delivery";

/** Teil der Adresse: /einsaetze/<id>/protokoll/abholung bzw. /uebergabe */
export const KIND_SLUG: Record<HandoverKind, string> = { pickup: "abholung", delivery: "uebergabe" };
export const kindFromSlug = (slug: string): HandoverKind | null => (slug === "abholung" ? "pickup" : slug === "uebergabe" ? "delivery" : null);

export const kindLabel = (k: HandoverKind) => (k === "pickup" ? "Abholung" : "Übergabe");
/** Wer auf der anderen Seite unterschreibt */
export const counterpartLabel = (k: HandoverKind) => (k === "pickup" ? "Übergeben von" : "Entgegengenommen von");

export const FUEL_LEVELS = ["Reserve", "1/4", "1/2", "3/4", "Voll"] as const;

/** Was beim Fahrzeug sein kann. Gespeichert wird der Text, damit alte Protokolle lesbar bleiben, wenn die Liste wächst. */
export const HANDOVER_ITEMS = [
  "Fahrzeugschein",
  "Serviceheft",
  "Warndreieck",
  "Warnweste",
  "Verbandkasten",
  "Ladekabel",
  "Reserverad oder Pannenset",
  "Tank- oder Ladekarte",
] as const;

/** Umstände, unter denen kleine Schäden leicht übersehen werden */
export const HANDOVER_CONDITIONS = ["Fahrzeug nass", "Fahrzeug verschmutzt", "Dunkelheit oder schlechtes Licht"] as const;

/** Bei der Übergabe vorbelegt: die Schäden aus der Abholung. Ihre Fotonummern beziehen sich auf das Abholprotokoll. */
export const pickupDamages = (damages: string) => `Schon bei der Abholung:\n${damages}`;

/** So viele Fotos passen in ein Protokoll (und noch in eine E-Mail mit dem PDF). */
export const MAX_PHOTOS = 30;

/** Fotos rundum, wie man sie bei Streit um einen Schaden braucht */
export const PHOTO_HINT = "Vorne, hinten, beide Seiten, Felgen, Innenraum, Tacho mit km-Stand und Tankanzeige, und jeden Schaden aus der Nähe.";

/** Unterschrift als PNG-data:-URL, höchstens 300 KB */
export const isSignature = (v: string | null | undefined): v is string =>
  Boolean(v && v.length < 400_000 && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(v));
