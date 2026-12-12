"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ComponentType, type SVGProps, useState } from "react";
import { AREAS, CAPTURE, locate } from "@/lib/areas";
import { holdReceipt } from "@/lib/pending-receipt";
import { openSearch } from "./command-search";
import { IconChevronRight, IconMore, IconPlus, IconSearch, IconSliders } from "./icons";
import { useNavCounts } from "./nav-counts";
import { Sheet } from "./sheet";
import { SignOutButton } from "./sign-out-button";

const byKey = (key: string) => AREAS.find((a) => a.key === key)!;
/** Bereiche, die nicht in der Tab-Leiste stehen, sondern unter „Mehr“ */
const MORE = [
  { area: byKey("geld"), tint: "bg-tint-teal" },
  { area: byKey("kunden"), tint: "bg-tint-indigo" },
  { area: byKey("buero"), tint: "bg-tint-orange" },
];

/**
 * iPhone (unter 768 px): Tab-Leiste unten mit Start · Planen · ＋ · Verkauf · Mehr.
 * „＋“ öffnet das Erfassen-Sheet mit sechs Kacheln, „Mehr“ ein Sheet mit Geld, Kunden, Büro und Einstellungen.
 */
export function TabBar({ email }: { email: string }) {
  const path = usePathname();
  const current = locate(path)?.area.key;
  const counts = useNavCounts();
  const [sheet, setSheet] = useState<"erfassen" | "mehr" | null>(null);
  const close = () => setSheet(null);
  const router = useRouter();

  const areaCount = (key: string) => {
    const tabs = byKey(key).tabs;
    const hits = counts.filter((c) => c.n > 0 && tabs.some((t) => t.href === c.href));
    return hits.length ? hits.map((c) => c.text).join(", ") : null;
  };
  const moreActive = MORE.some((m) => m.area.key === current);
  const moreCount = MORE.map((m) => areaCount(m.area.key)).filter(Boolean).join(", ");

  const tab = (key: string) => {
    const area = byKey(key);
    return <TabItem href={area.href} label={area.label} icon={area.icon} active={current === area.key} hint={areaCount(key)} />;
  };

  return (
    <>
      <nav aria-label="Hauptnavigation" data-tab-bar
        className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200/70 bg-surface/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden print:hidden">
        <ul className="mx-auto grid h-[52px] max-w-md grid-cols-5 items-center">
          <li>{tab("start")}</li>
          <li>{tab("planen")}</li>
          <li className="flex justify-center">
            <button type="button" onClick={() => setSheet("erfassen")} aria-haspopup="dialog"
              className="grid size-11 place-items-center rounded-full bg-accent text-on-accent shadow-sm transition-[background-color,scale] duration-(--dur-press) ease-out active:scale-[0.94]">
              <IconPlus width={22} height={22} strokeWidth={2} />
              <span className="sr-only">Erfassen</span>
            </button>
          </li>
          <li>{tab("verkauf")}</li>
          <li>
            <button type="button" onClick={() => setSheet("mehr")} aria-haspopup="dialog" aria-current={moreActive ? "page" : undefined}
              className={`relative flex w-full flex-col items-center gap-0.5 pt-1 text-[10px] font-medium ${moreActive ? "text-fg" : "text-neutral-600"}`}>
              <IconMore width={24} height={24} />
              Mehr
              {moreCount && <><span aria-hidden="true" className="absolute right-[calc(50%-16px)] top-1 size-2 rounded-full bg-fg ring-2 ring-surface" /><span className="sr-only">, {moreCount}</span></>}
            </button>
          </li>
        </ul>
      </nav>

      <Sheet open={sheet === "erfassen"} onClose={close} title="Erfassen">
        <ul className="mt-2 grid grid-cols-2 gap-3">
          {CAPTURE.map(({ href, label, sub, icon: Icon, tint }) => {
            const tile = "card flex h-full flex-col gap-2.5 p-3.5 transition-[background-color,scale] duration-(--dur-press) ease-out active:scale-[0.98] active:bg-neutral-50";
            const inner = (
              <>
                {Icon && <span className={`grid size-8 place-items-center rounded-[9px] text-white ${tint}`}><Icon width={18} height={18} strokeWidth={2} /></span>}
                <span>
                  <span className="block text-sm font-semibold leading-tight">{label}</span>
                  <span className="mt-0.5 block text-xs text-neutral-600">{sub}</span>
                </span>
              </>
            );
            return (
              <li key={href}>
                {href === "/ausgaben/neu" ? (
                  // Beleg: Kamera sofort. Das Foto wartet in pending-receipt, bis „Ausgabe erfassen“ es übernimmt.
                  <label className={`${tile} cursor-pointer focus-within:outline-2 focus-within:outline-focus`}>
                    {inner}
                    <input type="file" accept="image/*" capture="environment" className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        holdReceipt(file);
                        close();
                        router.push("/ausgaben/neu?foto=1");
                      }} />
                  </label>
                ) : (
                  <Link href={href} onClick={close} className={tile}>{inner}</Link>
                )}
              </li>
            );
          })}
        </ul>
      </Sheet>

      <Sheet open={sheet === "mehr"} onClose={close} title="Mehr">
        <button type="button" onClick={() => { close(); openSearch(); }}
          className="card mt-2 flex w-full items-center gap-2 px-3 py-2.5 text-left text-[15px] text-neutral-600">
          <IconSearch width={18} height={18} /> Suchen …
        </button>
        <ul className="card mt-4 divide-y divide-neutral-100 overflow-hidden">
          {MORE.map(({ area, tint }) => {
            const hint = areaCount(area.key);
            return (
              <li key={area.key}>
                <MoreRow href={area.href} label={area.label} icon={area.icon} tint={tint} hint={hint} active={current === area.key} onClick={close} />
              </li>
            );
          })}
        </ul>
        <ul className="card mt-4 overflow-hidden">
          <li><MoreRow href="/einstellungen" label="Einstellungen" icon={IconSliders} tint="bg-tint-gray" active={path.startsWith("/einstellungen")} onClick={close} /></li>
        </ul>
        <div className="card mt-4 flex items-center justify-between gap-3 px-4 py-3 text-sm">
          <span className="min-w-0 truncate text-neutral-600">{email}</span>
          <SignOutButton className="font-medium text-accent-text" />
        </div>
      </Sheet>
    </>
  );
}

function TabItem({ href, label, icon: Icon, active, hint }: { href: string; label: string; icon: ComponentType<SVGProps<SVGSVGElement>>; active: boolean; hint?: string | null }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined}
      className={`relative flex flex-col items-center gap-0.5 pt-1 text-[10px] font-medium ${active ? "text-fg" : "text-neutral-600"}`}>
      <Icon width={24} height={24} strokeWidth={active ? 2.1 : 1.8} />
      {label}
      {hint && <><span aria-hidden="true" className="absolute right-[calc(50%-16px)] top-1 size-2 rounded-full bg-fg ring-2 ring-surface" /><span className="sr-only">, {hint}</span></>}
    </Link>
  );
}

function MoreRow({ href, label, icon: Icon, tint, hint, active, onClick }: {
  href: string; label: string; icon: ComponentType<SVGProps<SVGSVGElement>>; tint: string; hint?: string | null; active: boolean; onClick: () => void;
}) {
  return (
    <Link href={href} onClick={onClick} aria-current={active ? "page" : undefined}
      className="flex items-center gap-3 px-4 py-3 text-[15px] active:bg-neutral-50">
      <span className={`grid size-7 shrink-0 place-items-center rounded-[8px] text-white ${tint}`}><Icon width={17} height={17} strokeWidth={2} /></span>
      <span className={active ? "font-medium" : undefined}>{label}</span>
      {hint && <span className="ml-auto text-sm text-neutral-600">{hint}</span>}
      <IconChevronRight width={16} height={16} className={`${hint ? "" : "ml-auto"} text-neutral-400`} />
    </Link>
  );
}
