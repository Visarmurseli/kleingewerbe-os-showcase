import { memberships, organizations } from "@kos/db/schema";
import { eq } from "@kos/db";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { db } from "./db";

/** Aktuelle Sitzung oder Weiterleitung zum Login. Je Anfrage nur einmal geladen (Layout und Seite teilen sich das Ergebnis). */
export const requireSession = cache(async () => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) redirect("/anmelden");
  return s;
});

/** Firma des angemeldeten Benutzers (erste Mitgliedschaft) oder null. */
export async function findOrganization(userId: string) {
  const rows = await db
    .select({ organization: organizations, role: memberships.role })
    .from(memberships)
    .innerJoin(organizations, eq(memberships.organizationId, organizations.id))
    .where(eq(memberships.userId, userId))
    .limit(1);
  return rows[0] ?? null;
}

/** Sitzung plus Firma; ohne Firma geht es zur Einrichtung. Je Anfrage nur einmal geladen. */
export const requireOrganization = cache(async () => {
  const s = await requireSession();
  const org = await findOrganization(s.user.id);
  if (!org) redirect("/einrichtung");
  return { ...s, ...org };
});
