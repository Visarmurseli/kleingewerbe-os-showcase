import { eq } from "@kos/db";
import { calendarFeeds, mailboxSettings, organizations, receiptAiSettings, routeSettings, smtpSettings } from "@kos/db/schema";
import type { Tone } from "@/components/states";
import { backupStatus } from "./backup";
import { db } from "./db";
import { appVersion } from "./version";

type Organization = typeof organizations.$inferSelect;

/** Zustand einer Zeile der Einstellungen: ein Wort plus Farbe (success = eingerichtet, warning = sollte man tun). */
export type SettingState = { text: string; tone: Tone };

const ON: SettingState = { text: "Eingerichtet", tone: "success" };
const OFF: SettingState = { text: "Nicht eingerichtet", tone: "neutral" };

/** Zustand jeder Zeile der Einstellungen, nach SettingsItem.key (lib/areas.ts). */
export async function settingsStatus(org: Organization, twoFactorEnabled: boolean): Promise<Record<string, SettingState>> {
  const one = <T,>(rows: T[]) => rows[0] ?? null;
  const [smtp, mailbox, ai, route, feed, backup] = await Promise.all([
    db.select({ id: smtpSettings.organizationId }).from(smtpSettings).where(eq(smtpSettings.organizationId, org.id)).then(one),
    db.select({ enabled: mailboxSettings.enabled }).from(mailboxSettings).where(eq(mailboxSettings.organizationId, org.id)).then(one),
    db.select({ enabled: receiptAiSettings.enabled, key: receiptAiSettings.apiKeyEnc }).from(receiptAiSettings).where(eq(receiptAiSettings.organizationId, org.id)).then(one),
    db.select({ key: routeSettings.apiKeyEnc }).from(routeSettings).where(eq(routeSettings.organizationId, org.id)).then(one),
    db.select({ id: calendarFeeds.organizationId }).from(calendarFeeds).where(eq(calendarFeeds.organizationId, org.id)).then(one),
    backupStatus(),
  ]);
  const version = appVersion();

  return {
    firma: org.street && org.postalCode && org.city ? ON : { text: "Anschrift fehlt", tone: "warning" },
    steuer: org.taxNumber || org.vatId
      ? { text: org.taxMode === "kleinunternehmer" ? "Kleinunternehmer" : "Regelbesteuerung", tone: "success" }
      : { text: "Steuernummer fehlt", tone: "warning" },
    bank: org.iban ? ON : { text: "Nicht eingerichtet", tone: "warning" },
    mail: smtp ? ON : OFF,
    postfach: !mailbox ? OFF : mailbox.enabled ? { text: "Ruft ab", tone: "success" } : { text: "Aus", tone: "neutral" },
    ki: ai?.key && ai.enabled ? { text: "An", tone: "success" } : ai?.key ? { text: "Aus", tone: "neutral" } : OFF,
    strecke: route?.key ? ON : OFF,
    kalender: feed ? ON : OFF,
    sicherheit: twoFactorEnabled ? { text: "Zwei-Faktor an", tone: "success" } : { text: "Zwei-Faktor aus", tone: "warning" },
    backup: {
      ok: { text: "Aktuell", tone: "success" },
      stale: { text: "Veraltet", tone: "warning" },
      none: { text: "Noch keine", tone: "warning" },
      broken: { text: "Beschädigt", tone: "danger" },
      failed: { text: "Fehlgeschlagen", tone: "danger" },
      unreadable: { text: "Nicht erreichbar", tone: "danger" },
      unknown: { text: "Unbekannt", tone: "neutral" },
    }[backup.state] as SettingState,
    version: { text: version.commit ? version.commit.slice(0, 7) : "Unbekannt", tone: "neutral" },
  };
}
