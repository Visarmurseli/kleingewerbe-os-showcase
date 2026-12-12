import type { ComponentType, SVGProps } from "react";
import {
  IconBank, IconCalendar, IconCamera, IconCar, IconChart, IconClock, IconFolder, IconGrid, IconInbox, IconIncome, IconInvoice, IconQuote, IconReceipt,
  IconRepeat, IconSliders, IconSun, IconTag, IconUsers, IconBuilding, IconPercent, IconMail, IconSparkle, IconNavigate, IconShield, IconArchive, IconInfo,
} from "@/components/icons";
import type { MenuLink } from "@/components/menu";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;
/**
 * Ein Reiter eines Bereichs. match: Pfad, unter dem er aktiv ist, wenn er nicht href ist. tint: Farbe der Icon-Kachel.
 * neu: wohin die Taste N führt (Neu im aktuellen Bereich). page: Breite und Rand der Seite wie in ihrem <main>,
 * damit der Platzhalter beim Laden (app/(app)/loading.tsx) genau dort steht und der Reiter nicht springt.
 */
export type AreaTab = { href: string; label: string; match?: string; icon: Icon; tint: string; neu?: string; page?: string };
export type Area = { key: string; label: string; href: string; icon: Icon; tabs: AreaTab[] };

/**
 * Die 6 Bereiche der App (Konzept v3). Die Adressen bleiben, nur die Gruppierung ist neu:
 * Seitenleiste und Tab-Leiste zeigen die Bereiche, oben auf jeder Seite stehen die Reiter des Bereichs.
 */
export const AREAS: Area[] = [
  { key: "start", label: "Start", href: "/", icon: IconGrid, tabs: [{ href: "/", label: "Start", icon: IconGrid, tint: "bg-tint-gray" }] },
  {
    key: "planen", label: "Planen", href: "/heute", icon: IconCalendar, tabs: [
      { href: "/heute", label: "Heute", icon: IconSun, tint: "bg-tint-orange", neu: "/termine/neu", page: "max-w-2xl p-4 sm:p-6" },
      { href: "/termine", label: "Termine", icon: IconCalendar, tint: "bg-tint-pink", neu: "/termine/neu", page: "max-w-6xl p-6" },
      { href: "/einsaetze", label: "Einsätze", icon: IconCar, tint: "bg-tint-blue", neu: "/einsaetze/neu", page: "max-w-4xl p-6" },
    ],
  },
  {
    key: "verkauf", label: "Verkauf", href: "/rechnungen", icon: IconInvoice, tabs: [
      { href: "/rechnungen", label: "Rechnungen", icon: IconInvoice, tint: "bg-tint-green", neu: "/rechnungen/neu", page: "max-w-6xl p-6" },
      { href: "/angebote", label: "Angebote", icon: IconQuote, tint: "bg-tint-teal", neu: "/angebote/neu", page: "max-w-6xl p-6" },
      { href: "/rechnungen/abos", label: "Abos", icon: IconRepeat, tint: "bg-tint-indigo", page: "max-w-3xl p-6" },
      { href: "/einnahmen", label: "Einnahmen", icon: IconIncome, tint: "bg-tint-green", neu: "/einnahmen/neu", page: "max-w-6xl p-6" },
    ],
  },
  {
    key: "geld", label: "Geld", href: "/ausgaben", icon: IconBank, tabs: [
      { href: "/ausgaben", label: "Ausgaben", icon: IconReceipt, tint: "bg-tint-orange", neu: "/ausgaben/neu", page: "max-w-6xl p-6" },
      { href: "/ausgaben/eingang", label: "Belegeingang", icon: IconInbox, tint: "bg-tint-blue", page: "max-w-6xl p-4 sm:p-6" },
      { href: "/buchhaltung/bank", label: "Bank", icon: IconBank, tint: "bg-tint-teal", page: "max-w-4xl p-6" },
      { href: "/buchhaltung", label: "Buchhaltung", icon: IconChart, tint: "bg-tint-indigo", page: "max-w-4xl p-6" },
    ],
  },
  {
    key: "kunden", label: "Kunden", href: "/kunden", icon: IconUsers, tabs: [
      { href: "/kunden", label: "Kunden", icon: IconUsers, tint: "bg-tint-blue", neu: "/kunden/neu", page: "max-w-6xl p-6" },
      { href: "/leistungen", label: "Leistungen", icon: IconTag, tint: "bg-tint-orange", page: "max-w-4xl p-6" },
    ],
  },
  {
    key: "buero", label: "Büro", href: "/unterlagen", icon: IconFolder, tabs: [
      { href: "/unterlagen", label: "Unterlagen", icon: IconFolder, tint: "bg-tint-teal", neu: "/unterlagen?neu=1#hochladen", page: "max-w-4xl p-6" },
      { href: "/fristen", label: "Fristen", icon: IconClock, tint: "bg-tint-pink", neu: "/fristen/neu", page: "max-w-3xl p-4 sm:p-6" },
      { href: "/einstellungen", label: "Einstellungen", icon: IconSliders, tint: "bg-tint-gray", page: "max-w-5xl p-6" },
    ],
  },
];

/** Bereich und Reiter zu einer Adresse: der Reiter mit dem längsten passenden Pfad (/rechnungen/abos/… gehört zu „Abos“, nicht zu „Rechnungen“). */
export function locate(path: string): { area: Area; tab: AreaTab } | null {
  let best: { area: Area; tab: AreaTab; len: number } | null = null;
  for (const area of AREAS) {
    for (const tab of area.tabs) {
      const base = tab.match ?? tab.href;
      const hit = base === "/" ? path === "/" : path === base || path.startsWith(`${base}/`);
      if (hit && (!best || base.length > best.len)) best = { area, tab, len: base.length };
    }
  }
  return best && { area: best.area, tab: best.tab };
}

/** Zahl an einem Reiter (und damit an seinem Bereich): nur, wo etwas zu tun ist. text ist der ausgeschriebene Hinweis, z. B. „2 neue Belege“. */
export type NavCount = { href: string; n: number; text: string };

/** „Erfassen“: die sechs häufigsten Anfänge, von überall erreichbar. */
export const CAPTURE: MenuLink[] = [
  { href: "/ausgaben/neu", label: "Beleg fotografieren", sub: "Foto machen, Felder füllen sich", icon: IconCamera, tint: "bg-tint-orange" },
  { href: "/einsaetze/neu", label: "Einsatz erfassen", sub: "Überführung, Fahrt, Stunden", icon: IconCar, tint: "bg-tint-blue" },
  { href: "/termine/neu", label: "Termin anlegen", sub: "mit Kunde und Ort", icon: IconCalendar, tint: "bg-tint-pink" },
  { href: "/rechnungen/neu", label: "Rechnung schreiben", sub: "aus Einsätzen oder frei", icon: IconInvoice, tint: "bg-tint-green" },
  { href: "/kunden/neu", label: "Kunde anlegen", sub: "Firma oder Person", icon: IconUsers, tint: "bg-tint-indigo" },
  { href: "/einsaetze/neu?auftrag=1", label: "Auftrag aus Text", sub: "Auftrags-E-Mail einfügen", icon: IconQuote, tint: "bg-tint-teal" },
];

/** Eine Zeile der Einstellungen. key: Schlüssel für ihren Zustand (lib/settings-status.ts). */
export type SettingsItem = { key: string; href: string; label: string; hint: string; icon: Icon; tint: string };

/** Einstellungen als gruppierte Liste (Konzept v3, E2): auf /einstellungen, am Desktop links neben dem Inhalt, auch in der Befehlssuche. */
export const SETTINGS_GROUPS: { label: string; items: SettingsItem[] }[] = [
  {
    label: "Firma", items: [
      { key: "firma", href: "/einstellungen/firma", label: "Firmendaten", hint: "Name, Anschrift, Kontakt", icon: IconBuilding, tint: "bg-tint-blue" },
      { key: "steuer", href: "/einstellungen/steuer", label: "Steuer", hint: "Steuernummer, Umsatzsteuer, Rücklage", icon: IconPercent, tint: "bg-tint-green" },
      { key: "bank", href: "/einstellungen/bank", label: "Bankverbindung", hint: "IBAN auf Rechnungen", icon: IconBank, tint: "bg-tint-indigo" },
    ],
  },
  {
    label: "Versand", items: [
      { key: "mail", href: "/einstellungen/e-mail", label: "E-Mail-Versand", hint: "Rechnungen direkt verschicken (SMTP)", icon: IconMail, tint: "bg-tint-blue" },
      { key: "postfach", href: "/einstellungen/belege-postfach", label: "Belege-Postfach", hint: "Rechnungen per E-Mail abholen (IMAP)", icon: IconInbox, tint: "bg-tint-teal" },
    ],
  },
  {
    label: "Automatik", items: [
      { key: "ki", href: "/einstellungen/belegerkennung", label: "Belegerkennung", hint: "Felder aus dem Foto lesen (KI)", icon: IconSparkle, tint: "bg-tint-orange" },
      { key: "strecke", href: "/einstellungen/strecke", label: "Strecke", hint: "Kilometer und Fahrzeit (openrouteservice)", icon: IconNavigate, tint: "bg-tint-green" },
      { key: "kalender", href: "/einstellungen/kalender", label: "Kalender-Abo", hint: "Termine im iPhone-Kalender", icon: IconCalendar, tint: "bg-tint-pink" },
    ],
  },
  {
    label: "Sicherheit und Daten", items: [
      { key: "sicherheit", href: "/einstellungen/sicherheit", label: "Sicherheit", hint: "Zwei-Faktor, Passwort", icon: IconShield, tint: "bg-tint-gray" },
      { key: "backup", href: "/einstellungen/datensicherung", label: "Datensicherung", hint: "Sicherungen auf deinem PC", icon: IconArchive, tint: "bg-tint-gray" },
      { key: "version", href: "/einstellungen/version", label: "Version", hint: "Installiert und Update", icon: IconInfo, tint: "bg-tint-gray" },
    ],
  },
];

export const SETTINGS: SettingsItem[] = SETTINGS_GROUPS.flatMap((g) => g.items);
