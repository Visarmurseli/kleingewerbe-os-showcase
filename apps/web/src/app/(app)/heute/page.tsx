import { addDays, todayLocal } from "@kos/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AreaTabs } from "@/components/area-tabs";
import { buttonClass } from "@/components/form";
import { IconCar, IconCheck, IconNavigate, IconPhone } from "@/components/icons";
import { NaviAppPicker, NavigateLink } from "@/components/navigate";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import { SubmitButton } from "@/components/submit-button";
import { KIND_SLUG } from "@/lib/handover-labels";
import { routeBetween, routeKey } from "@/lib/routing";
import { requireOrganization } from "@/lib/session";
import { longDate, plural } from "@/lib/text";
import { loadDay, type Stop, telHref } from "@/lib/today";
import { startHandover } from "../einsaetze/[id]/protokoll/actions";
import { setAppointmentStatus } from "../termine/actions";

export const metadata: Metadata = { title: "Heute" };

/**
 * Tagesansicht fürs Handy: was heute (oder morgen) ansteht, mit Navigation, Anruf und dem nächsten Schritt
 * (Einsatz anlegen, Abholung oder Übergabe protokollieren).
 */
export default async function Heute({ searchParams }: { searchParams: Promise<{ tag?: string }> }) {
  const { tag } = await searchParams;
  const { organization } = await requireOrganization();
  const today = todayLocal();
  const tomorrow = addDays(today, 1);
  const day = tag === "morgen" ? tomorrow : tag && /^\d{4}-\d{2}-\d{2}$/.test(tag) ? tag : today;
  const [stops, key] = await Promise.all([loadDay(organization.id, day), routeKey(organization.id)]);
  const open = stops.filter((s) => !s.done);
  const nextKey = day === today ? open[0]?.key : undefined;

  return (
    <main className="mx-auto max-w-2xl space-y-5 p-4 sm:p-6">
      <RefreshOnFocus />
      <AreaTabs />
      <div>
        <p className="eyebrow text-muted">{longDate(day)}</p>
        <h1 className="page-title mt-1">{day === today ? "Heute" : day === tomorrow ? "Morgen" : "Tagesplan"}</h1>
        <p className="mt-1 text-sm text-neutral-600">
          {stops.length === 0 ? "Nichts geplant." : open.length === 0 ? "Alles erledigt." : `${plural(open.length, "Punkt", "Punkte")} offen${stops.length > open.length ? `, ${stops.length - open.length} erledigt` : ""}.`}
        </p>
      </div>

      <nav aria-label="Tag wählen" className="flex flex-wrap gap-2">
        <Link href="/heute" className={day === today ? "chip-active" : "chip"} aria-current={day === today ? "page" : undefined}>Heute</Link>
        <Link href="/heute?tag=morgen" className={day === tomorrow ? "chip-active" : "chip"} aria-current={day === tomorrow ? "page" : undefined}>Morgen</Link>
      </nav>

      {stops.length === 0 ? (
        <div className="card space-y-3 p-5 text-sm">
          <p>{day === today ? "Für heute" : "Für diesen Tag"} stehen keine Termine oder Einsätze an.</p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/termine/neu?datum=${day}`} className={buttonClass.secondary}>Termin anlegen</Link>
            <Link href="/einsaetze/neu" className={buttonClass.secondary}>Einsatz erfassen</Link>
          </div>
        </div>
      ) : (
        // Zeitachse: Uhrzeit links, ein Punkt je Stopp auf der Linie, dazwischen die Fahrzeit
        <ol aria-label="Tagesplan" className="relative before:absolute before:top-3 before:bottom-3 before:left-[3.625rem] before:w-px before:bg-neutral-200">
          {stops.map((s, i) => {
            const prev = stops[i - 1];
            const leg = key && prev && !s.done ? [prev.to ?? prev.from, s.from ?? s.to] : null;
            return (
              <li key={s.key} className="relative">
                {leg?.[0] && leg[1] && leg[0] !== leg[1] && (
                  <Suspense fallback={<div className="h-3" />}>
                    <DriveTime apiKey={key!} from={leg[0]} to={leg[1]} />
                  </Suspense>
                )}
                <div className={`grid grid-cols-[3rem_1.25rem_minmax(0,1fr)] items-start gap-x-0 ${i ? "pt-3" : ""}`}>
                  <span className={`pt-4 pr-2 text-right text-sm tabular-nums ${s.done ? "text-muted" : "font-medium"}`}>{s.time ?? "–"}</span>
                  <span aria-hidden="true" className="flex justify-center pt-[1.3rem]">
                    <span className={`relative size-2.5 rounded-full ring-4 ring-canvas ${s.key === nextKey ? "bg-fg" : s.done ? "bg-green-600" : "bg-neutral-300"}`} />
                  </span>
                  {s.done ? <DoneRow s={s} /> : <StopCard s={s} next={s.key === nextKey} />}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4">
        <div className="flex flex-wrap gap-2">
          <Link href="/ausgaben/neu" className={buttonClass.secondary}>Beleg erfassen</Link>
          <Link href="/einsaetze/neu" className={buttonClass.secondary}>Einsatz erfassen</Link>
        </div>
        <NaviAppPicker />
      </div>
    </main>
  );
}

const big = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-[15px] font-medium transition-[background-color,transform] active:scale-[0.98]";
const bigPrimary = `${big} bg-accent text-on-accent shadow-sm hover:bg-accent-hover`;
const bigSecondary = `${big} border border-neutral-300 bg-surface text-neutral-900 shadow-sm hover:bg-neutral-50`;

function StopCard({ s, next }: { s: Stop; next: boolean }) {
  const pickedUp = s.job?.pickup === "done";
  const tel = s.customer?.phone ? telHref(s.customer.phone) : null;
  const places: { label: string; address: string; active: boolean }[] = [];
  // Abgeholt: nur noch das Ziel
  if (s.from && !(pickedUp && s.to)) places.push({ label: s.to ? "Abholung" : "Ort", address: s.from, active: !pickedUp });
  if (s.to) places.push({ label: "Ziel", address: s.to, active: pickedUp || !s.from });

  return (
    <div className={`card min-w-0 p-4 sm:p-5 ${next ? "ring-2 ring-focus" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`eyebrow ${next ? "text-accent-text" : "text-muted"}`}>
            {[s.time ? `${s.time}${s.timeTo ? `–${s.timeTo}` : ""} Uhr` : "ohne Uhrzeit", next ? "Als Nächstes" : null].filter(Boolean).join(" · ")}
          </p>
          <h2 className={`mt-0.5 text-[1.0625rem] font-semibold leading-snug ${s.done ? "line-through decoration-neutral-400" : ""}`}>{s.title}</h2>
          {(s.customer || s.plate) && (
            <p className="text-sm text-neutral-600">{[s.customer?.name, s.plate].filter(Boolean).join(" · ")}</p>
          )}
        </div>
        {s.done && (
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-green-100 text-green-700" title="Erledigt">
            <IconCheck width={18} height={18} strokeWidth={2.2} /><span className="sr-only">Erledigt</span>
          </span>
        )}
      </div>

      {places.length > 0 && (
        <ul className="mt-3 space-y-2">
          {places.map((p) => (
            <li key={p.label} className="flex items-center gap-3">
              <div className="min-w-0 flex-1 text-sm">
                <span className="block text-xs text-muted">{p.label}</span>
                <span className="block">{p.address}</span>
              </div>
              <NavigateLink address={p.address} className={p.active && !s.done ? bigPrimary : bigSecondary}>
                <IconNavigate width={18} height={18} /> Navi
              </NavigateLink>
            </li>
          ))}
        </ul>
      )}

      {s.notes && <p className="mt-3 line-clamp-3 whitespace-pre-line rounded-md bg-neutral-50 px-3 py-2 text-sm text-neutral-700">{s.notes}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        <NextStep s={s} />
        {tel && <a href={tel} className={bigSecondary}><IconPhone width={18} height={18} /> Anrufen</a>}
        {s.job ? (
          <Link href={`/einsaetze/${s.job.id}`} className={`${big} text-accent-text hover:bg-accent-soft`}>Einsatz</Link>
        ) : s.appointment && (
          <Link href={`/termine/${s.appointment.id}`} className={`${big} text-accent-text hover:bg-accent-soft`}>Termin</Link>
        )}
      </div>
    </div>
  );
}

/** Erledigt: eine Zeile, die sich zur ganzen Karte aufklappen lässt */
function DoneRow({ s }: { s: Stop }) {
  return (
    <details className="group min-w-0 rounded-xl">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-neutral-600 hover:bg-neutral-100 [&::-webkit-details-marker]:hidden">
        <IconCheck width={16} height={16} strokeWidth={2.2} className="shrink-0 text-green-700" />
        <span className="min-w-0 flex-1 truncate"><span className="text-fg">{s.title}</span>{s.customer ? ` · ${s.customer.name}` : ""}</span>
        <span className="sr-only">(erledigt)</span>
      </summary>
      <div className="mt-1"><StopCard s={s} next={false} /></div>
    </details>
  );
}

/** Fahrzeit vom letzten zum nächsten Stopp (braucht den Strecken-Schlüssel); ohne Ergebnis bleibt die Stelle leer. */
async function DriveTime({ apiKey, from, to }: { apiKey: string; from: string; to: string }) {
  const route = await routeBetween(apiKey, from, to).catch(() => null);
  if (!route) return <div className="h-3" />;
  const h = Math.floor(route.minutes / 60);
  const text = h ? `${h} h ${route.minutes % 60} min` : `${route.minutes} min`;
  return (
    <p className="grid grid-cols-[3rem_1.25rem_minmax(0,1fr)] pt-3 text-xs text-muted">
      <span />
      <span />
      <span className="flex items-center gap-1.5 pl-1"><IconCar width={14} height={14} /> {text} Fahrt · {route.km.toLocaleString("de-DE")} km</span>
    </p>
  );
}

/** Der nächste sinnvolle Schritt für diesen Punkt */
function NextStep({ s }: { s: Stop }) {
  const j = s.job;
  if (!j) {
    if (!s.appointment || s.appointment.status !== "planned") return null;
    return (
      <>
        {s.customer && <Link href={`/einsaetze/neu?termin=${s.appointment.id}&zurueck=heute`} className={bigPrimary}>Einsatz anlegen</Link>}
        <form action={setAppointmentStatus.bind(null, s.appointment.id, "done")}>
          <SubmitButton className={bigSecondary}>Erledigt</SubmitButton>
        </form>
      </>
    );
  }
  if (!j.transfer) return null;
  const protocol = `/einsaetze/${j.id}/protokoll`;
  if (j.pickup === "none") {
    return <form action={startHandover.bind(null, j.id, "pickup")}><SubmitButton className={bigPrimary}>Abholung protokollieren</SubmitButton></form>;
  }
  if (j.pickup === "open") return <Link href={`${protocol}/${KIND_SLUG.pickup}`} className={bigPrimary}>Abholung weiter ausfüllen</Link>;
  if (j.delivery === "none") {
    return <form action={startHandover.bind(null, j.id, "delivery")}><SubmitButton className={bigPrimary}>Übergabe protokollieren</SubmitButton></form>;
  }
  if (j.delivery === "open") return <Link href={`${protocol}/${KIND_SLUG.delivery}`} className={bigPrimary}>Übergabe weiter ausfüllen</Link>;
  return null;
}
