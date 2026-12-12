import { z } from "zod";
import { optionalText, requiredText } from "@/lib/form";

export const smtpInput = z.object({
  host: requiredText("Mailserver fehlt").regex(/^[a-z0-9.-]+$/i, "Nur den Servernamen eingeben, z. B. mail.gmx.net"),
  port: z.coerce.number().int().min(1, "Ungültiger Port").max(65535, "Ungültiger Port"),
  secure: z.enum(["starttls", "tls"]).transform((v) => v === "tls"),
  username: requiredText("Benutzername fehlt"),
  /** Leer lassen = bisheriges Passwort behalten. */
  password: z.string().optional().transform((v) => (v ? v : null)),
  fromName: optionalText,
  fromEmail: z.email("Bitte eine gültige E-Mail-Adresse eingeben"),
  bccSelf: z.string().optional().transform((v) => v === "on"),
});

export const PRESETS = [
  { name: "GMX", host: "mail.gmx.net", port: 587, secure: "starttls", hint: "In den GMX-Einstellungen muss „POP3/IMAP Abruf“ eingeschaltet sein." },
  { name: "WEB.DE", host: "smtp.web.de", port: 587, secure: "starttls", hint: "In den WEB.DE-Einstellungen muss „POP3/IMAP Abruf“ eingeschaltet sein." },
  { name: "IONOS", host: "smtp.ionos.de", port: 587, secure: "starttls", hint: "Benutzername ist die volle E-Mail-Adresse." },
  { name: "Strato", host: "smtp.strato.de", port: 465, secure: "tls", hint: "Benutzername ist die volle E-Mail-Adresse." },
  { name: "Gmail", host: "smtp.gmail.com", port: 587, secure: "starttls", hint: "Gmail braucht ein App-Passwort (Google-Konto → Sicherheit → App-Passwörter)." },
] as const;
