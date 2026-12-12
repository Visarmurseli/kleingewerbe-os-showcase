/** Ein Termin in der Woche, aufbereitet für Raster und Wochenstreifen (Minuten ab Mitternacht des Tages). */
export type WeekItem = {
  id: string; title: string; customer: string | null; place: string | null; status: "planned" | "done" | "cancelled";
  from: string; to: string; start: number; end: number; transfer: boolean;
};
export type WeekDay = { date: string; short: string; long: string; num: number; today: boolean; items: WeekItem[] };

/** Nebeneinander statt übereinander: jedem Termin eine Spur geben, die keiner gleichzeitig laufende hat. */
export function lanes(items: WeekItem[]): { item: WeekItem; lane: number; of: number }[] {
  const out: { item: WeekItem; lane: number; of: number }[] = [];
  let group: typeof out = [];
  let groupEnd = -1;
  const flush = () => {
    const of = Math.max(1, ...group.map((g) => g.lane + 1));
    for (const g of group) out.push({ ...g, of });
    group = [];
  };
  for (const item of [...items].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (item.start >= groupEnd) { flush(); groupEnd = -1; }
    const busy = new Set(group.filter((g) => g.item.end > item.start).map((g) => g.lane));
    let lane = 0;
    while (busy.has(lane)) lane++;
    group.push({ item, lane, of: 1 });
    groupEnd = Math.max(groupEnd, item.end);
  }
  flush();
  return out;
}
