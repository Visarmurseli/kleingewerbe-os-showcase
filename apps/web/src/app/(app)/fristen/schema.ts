import { DEADLINE_KINDS } from "@kos/core";
import { z } from "zod";
import { optionalText, requiredText } from "@/lib/form";

const months = (max: number) => z.coerce.number().int().min(0, "Ungültig").max(max, "Zu groß");

export const deadlineInput = z.object({
  title: requiredText("Bezeichnung fehlt").max(200, "Zu lang"),
  kind: z.enum(Object.keys(DEADLINE_KINDS) as [keyof typeof DEADLINE_KINDS, ...(keyof typeof DEADLINE_KINDS)[]], "Art wählen"),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum fehlt"),
  noticeMonths: months(36),
  repeatMonths: months(120),
  remindDays: z.coerce.number().int().min(0, "Ungültig").max(365, "Höchstens 365 Tage"),
  note: optionalText,
});

/** Schnellvorlagen für typische Fristen eines kleinen Fahrdienstes. */
export const DEADLINE_PRESETS = [
  { label: "Kfz-Versicherung", title: "Kfz-Versicherung", kind: "versicherung", noticeMonths: 1, repeatMonths: 12, hint: "Läuft meist bis 31.12.; Kündigung bis 30.11." },
  { label: "Betriebshaftpflicht", title: "Betriebshaftpflicht", kind: "versicherung", noticeMonths: 3, repeatMonths: 12 },
  { label: "BG-Beitrag", title: "Beitrag BG Verkehr", kind: "beitrag", noticeMonths: 0, repeatMonths: 12, hint: "Fälligkeit steht im Beitragsbescheid." },
  { label: "Führerschein", title: "Führerschein", kind: "fuehrerschein", noticeMonths: 0, repeatMonths: 0, hint: "Ablaufdatum steht auf der Karte (Feld 4b)." },
  { label: "HU (TÜV)", title: "Hauptuntersuchung", kind: "fahrzeug", noticeMonths: 0, repeatMonths: 24 },
  { label: "Handyvertrag", title: "Handyvertrag", kind: "vertrag", noticeMonths: 1, repeatMonths: 1, hint: "Nach der Mindestlaufzeit meist monatlich kündbar." },
] as const;
