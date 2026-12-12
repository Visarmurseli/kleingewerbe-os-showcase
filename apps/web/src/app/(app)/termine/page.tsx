import type { Metadata } from "next";
import { and, asc, eq, gte, lt } from "@kos/db";
import { addDays, localToUtc, mondayOf, todayLocal, utcToLocal } from "@kos/core";
import { appointments, customers } from "@kos/db/schema";
import Link from "next/link";
import { LinkButton } from "@/components/form";
import { IconChevronLeft, IconChevronRight } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requireOrganization } from "@/lib/session";
import { route } from "@/lib/text";
import type { WeekDay } from "./week";
import { WeekGrid } from "./week-grid";
import { WeekStrip } from "./week-strip";

export const metadata: Metadata = { title: "Termine" };

const longFmt = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const shortFmt = new Intl.DateTimeFormat("de-DE", { weekday: "short", timeZone: "UTC" });
const monthName = new Intl.DateTimeFormat("de-DE", { month: "long", timeZone: "UTC" });

/** „8.–14. Dezember 2026“, über Monats- und Jahresgrenzen „29. Dezember 2026 – 4. Januar 2027“. */
function weekRange(from: string, to: string) {
  const [a, b] = [new Date(from), new Date(to)];
  const m = (d: Date) => monthName.format(d);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${a.getUTCDate()}.–${b.getUTCDate()}. ${m(b)} ${b.getUTCFullYear()}`;
  if (from.slice(0, 4) === to.slice(0, 4)) return `${a.getUTCDate()}. ${m(a)} – ${b.getUTCDate()}. ${m(b)} ${b.getUTCFullYear()}`;
  return `${a.getUTCDate()}. ${m(a)} ${a.getUTCFullYear()} – ${b.getUTCDate()}. ${m(b)} ${b.getUTCFullYear()}`;
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Termine einer Woche: am Desktop als Wochenraster, auf dem iPhone als Wochenstreifen mit der Liste des Tages (Konzept v3, E3). */
export default async function Termine({ searchParams }: { searchParams: Promise<{ woche?: string }> }) {
  const { woche } = await searchParams;
  const { organization } = await requireOrganization();
  const today = todayLocal();
  const monday = mondayOf(woche && /^\d{4}-\d{2}-\d{2}$/.test(woche) ? woche : today);
  const nextMonday = addDays(monday, 7);
  const thisWeek = monday <= today && today < nextMonday;

  const rows = await db
    .select({
      id: appointments.id,
      title: appointments.title,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      location: appointments.location,
      toLocation: appointments.toLocation,
      status: appointments.status,
      customer: customers.name,
    })
    .from(appointments)
    .leftJoin(customers, eq(appointments.customerId, customers.id))
    .where(
      and(
        eq(appointments.organizationId, organization.id),
        gte(appointments.startsAt, localToUtc(monday, "00:00")),
        lt(appointments.startsAt, localToUtc(nextMonday, "00:00")),
      ),
    )
    .orderBy(asc(appointments.startsAt));

  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const d = new Date(date);
    return { date, short: shortFmt.format(d).replace(".", ""), long: longFmt.format(d), num: d.getUTCDate(), today: date === today, items: [] };
  });
  for (const r of rows) {
    const s = utcToLocal(r.startsAt);
    const e = utcToLocal(r.endsAt);
    const start = minutes(s.time);
    // Endet ein Termin erst an einem späteren Tag, reicht sein Block bis Mitternacht.
    const end = e.date > s.date ? 24 * 60 : Math.max(minutes(e.time), start + 15);
    days.find((d) => d.date === s.date)?.items.push({
      id: r.id, title: r.title, customer: r.customer, status: r.status, from: s.time, to: e.time, start, end,
      place: r.location || r.toLocation ? route(r.location, r.toLocation) : null, transfer: Boolean(r.toLocation),
    });
  }

  const now = utcToLocal(new Date());
  const nowMinute = thisWeek ? minutes(now.time) : null;
  // Auf dem iPhone: heute, sonst der erste Tag mit Terminen
  const initial = thisWeek ? days.findIndex((d) => d.today) : Math.max(0, days.findIndex((d) => d.items.length > 0));
  const range = weekRange(monday, addDays(monday, 6));
  const count = rows.length;

  return (
    <main className="mx-auto max-w-6xl p-6">
      <PageHeader title="Termine" action={<LinkButton href={`/termine/neu?datum=${thisWeek ? today : monday}`} primary>Neuer Termin</LinkButton>}
        menu={[{ href: "/einstellungen/kalender", label: "Im iPhone-Kalender anzeigen", sub: "Termine als Kalender-Abo" }]} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Link href={`/termine?woche=${addDays(monday, -7)}`} aria-label="Vorige Woche" className="btn-secondary size-9 px-0"><IconChevronLeft width={18} height={18} /></Link>
          <Link href={`/termine?woche=${nextMonday}`} aria-label="Nächste Woche" className="btn-secondary size-9 px-0"><IconChevronRight width={18} height={18} /></Link>
        </div>
        {!thisWeek && <Link href="/termine" className="btn-secondary">Diese Woche</Link>}
        <h2 className="ml-1 font-semibold">{range}</h2>
        <span className="text-sm text-muted">· {count === 0 ? "keine Termine" : count === 1 ? "1 Termin" : `${count} Termine`}</span>
      </div>

      <div className="mt-4 max-lg:hidden"><WeekGrid days={days} nowMinute={nowMinute} /></div>
      <div className="mt-4 lg:hidden"><WeekStrip key={monday} days={days} initial={initial} /></div>
    </main>
  );
}
