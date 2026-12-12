import { eq } from "@kos/db";
import { calendarFeeds, organizations } from "@kos/db/schema";
import { calendarIcs, originFrom } from "@/lib/calendar-feed";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Kalender-Abo ohne Anmeldung: Der geheime Link selbst ist der Schlüssel (Kalender-Apps können sich nicht anmelden).
 * Aufruf: /kalender/<token>.ics
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/i, "");
  if (!/^[A-Za-z0-9_-]{32,}$/.test(token)) return new Response("Nicht gefunden", { status: 404 });
  const [row] = await db
    .select({ feed: calendarFeeds, org: organizations })
    .from(calendarFeeds)
    .innerJoin(organizations, eq(calendarFeeds.organizationId, organizations.id))
    .where(eq(calendarFeeds.token, token));
  if (!row) return new Response("Nicht gefunden", { status: 404 });

  const ics = await calendarIcs(row.org, originFrom(req.headers));
  // Abrufzeit höchstens alle 5 Minuten speichern
  const now = new Date();
  if (!row.feed.lastFetchedAt || now.getTime() - row.feed.lastFetchedAt.getTime() > 5 * 60 * 1000) {
    await db.update(calendarFeeds).set({ lastFetchedAt: now }).where(eq(calendarFeeds.id, row.feed.id));
  }
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="termine.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
