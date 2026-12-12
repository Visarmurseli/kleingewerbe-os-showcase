/** Datum JJJJ-MM-TT als TT.MM.JJJJ. Eigene Datei ohne Datenbank, damit auch Client-Komponenten (Vorschau) sie nutzen können. */
const dateFmt = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
export const formatDate = (d: string | null | undefined) => (d ? dateFmt.format(new Date(d)) : "");
