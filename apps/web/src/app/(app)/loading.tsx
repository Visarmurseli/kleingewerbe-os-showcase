"use client";
import { usePathname } from "next/navigation";
import { ViewTransition } from "react";
import { AreaTabs, isTabPage } from "@/components/area-tabs";
import { Skeleton } from "@/components/states";
import { locate } from "@/lib/areas";

/**
 * Erscheint sofort beim Wechsel der Seite, bis die Daten da sind. Auf den Seiten der Bereichsreiter steht er
 * so breit wie die Seite und zeigt die Reiter schon an, damit der Kopf beim Laden nicht springt.
 */
export default function Loading() {
  const path = usePathname();
  const here = locate(path);
  const tab = here && isTabPage(path, here.tab) ? here.tab : null;
  return (
    // Sind die Daten da, blendet der Platzhalter aus (globals.css), statt hart zu verschwinden.
    <ViewTransition exit="skeleton-out" default="none">
      <main className={`mx-auto ${tab?.page ?? "max-w-4xl p-6"}`} aria-busy="true">
        <p className="sr-only" role="status">Lädt …</p>
        {tab && <div className="mb-4"><AreaTabs onlyOnTabPage /></div>}
        <Skeleton className="h-8 w-48" />
        <Skeleton className="mt-3 h-4 w-72 max-w-full" />
        <div className="card mt-8 divide-y divide-neutral-100 overflow-hidden">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-4 px-4 py-3.5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      </main>
    </ViewTransition>
  );
}
