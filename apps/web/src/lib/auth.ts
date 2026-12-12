import { account, session, twoFactor as twoFactorTable, user, verification } from "@kos/db/schema";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { db } from "./db";
import { registrationOpen } from "./registration";

/**
 * Weitere Adressen, unter denen die App aufgerufen wird, kommagetrennt, mit Platzhaltern
 * (z. B. "http://localhost:3001" für den SSH-Tunnel zum Server). Ohne Eintrag lehnt Better Auth
 * Anmeldungen von anderen Adressen als BETTER_AUTH_URL ab (Schutz vor Cross-Site-Anfragen).
 * Beginnt BETTER_AUTH_URL mit https, gehen die Anmelde-Cookies nur über HTTPS (Better Auth, Standard).
 */
const extraOrigins = (process.env.KOS_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);

export const auth = betterAuth({
  appName: "Kleingewerbe OS",
  trustedOrigins: extraOrigins,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user, session, account, verification, twoFactor: twoFactorTable },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 Tage
    updateAge: 60 * 60 * 24,
  },
  // Versuche je IP-Adresse; die Adresse kommt aus X-Forwarded-For. Lokal verwirft app/api/auth den Kopf,
  // weil ihn jeder Absender fälschen kann; dann teilen sich alle Geräte einen Zähler (Sicherheitskonzept H1).
  rateLimit: { enabled: true, window: 60, max: 30 },
  databaseHooks: {
    user: {
      create: {
        // Registrierung nach dem ersten Konto zu (lib/registration.ts); gilt für jeden Weg, der ein Konto anlegt.
        async before() {
          if (!(await registrationOpen())) {
            throw APIError.from("FORBIDDEN", { code: "REGISTRATION_CLOSED", message: "Die Registrierung ist geschlossen." });
          }
        },
      },
    },
  },
  plugins: [twoFactor({ issuer: "Kleingewerbe OS" }), nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
