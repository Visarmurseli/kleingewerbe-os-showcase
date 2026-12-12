import { sql } from "@kos/db";
import { user } from "@kos/db/schema";
import { db } from "./db";

/**
 * Neue Konten gibt es nur, solange noch keins existiert (Ersteinrichtung). Danach ist die Registrierung zu,
 * damit sich niemand, der die App im Heimnetz erreicht, ein eigenes Konto anlegen kann (Sicherheitskonzept K2).
 * Mit KOS_REGISTRIERUNG=offen in .env ist sie wieder offen, etwa für ein Konto für einen Mitarbeiter.
 */
export async function registrationOpen(): Promise<boolean> {
  if (process.env.KOS_REGISTRIERUNG === "offen") return true;
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(user);
  return (row?.n ?? 0) === 0;
}
