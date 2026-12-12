import { z } from "zod";
import { requiredText } from "@/lib/form";

export const mailboxInput = z.object({
  host: requiredText("Server fehlt").regex(/^[a-z0-9.-]+$/i, "Nur den Servernamen eingeben, z. B. imap.gmx.net"),
  port: z.coerce.number().int().min(1, "Ungültiger Port").max(65535, "Ungültiger Port"),
  secure: z.enum(["starttls", "tls"]).transform((v) => v === "tls"),
  username: requiredText("Benutzername fehlt"),
  /** Leer lassen = bisheriges Passwort behalten. */
  password: z.string().optional().transform((v) => (v ? v : null)),
  folder: requiredText("Ordner fehlt").max(200, "Ordnername zu lang"),
});

export const IMAP_PRESETS = [
  { name: "GMX", host: "imap.gmx.net", port: 993, secure: "tls", hint: "In den GMX-Einstellungen muss „POP3/IMAP Abruf“ eingeschaltet sein. Eigene Ordner heißen bei GMX oft einfach wie angelegt, z. B. Belege." },
  { name: "WEB.DE", host: "imap.web.de", port: 993, secure: "tls", hint: "In den WEB.DE-Einstellungen muss „POP3/IMAP Abruf“ eingeschaltet sein." },
  { name: "IONOS", host: "imap.ionos.de", port: 993, secure: "tls", hint: "Benutzername ist die volle E-Mail-Adresse." },
  { name: "Strato", host: "imap.strato.de", port: 993, secure: "tls", hint: "Benutzername ist die volle E-Mail-Adresse." },
  { name: "Gmail", host: "imap.gmail.com", port: 993, secure: "tls", hint: "Gmail braucht ein App-Passwort (Google-Konto → Sicherheit → App-Passwörter). Labels sind Ordner, z. B. Belege." },
  { name: "Outlook", host: "outlook.office365.com", port: 993, secure: "tls", hint: "Benutzername ist die volle E-Mail-Adresse." },
] as const;
