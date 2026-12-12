"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { type Area, AREAS, CAPTURE, locate } from "@/lib/areas";
import { CommandSearch, SearchButton } from "./command-search";
import { IconPlus } from "./icons";
import { Logo } from "./logo";
import { Menu } from "./menu";
import { useNavCounts } from "./nav-counts";
import { SignOutButton } from "./sign-out-button";
import { TabBar } from "./tab-bar";


/** Dünner Balken oben, solange die angeklickte Seite noch lädt. */
function PendingBar() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden="true" className="fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-accent" /> : null;
}

function initials(name: string, email: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 0 ? parts.slice(0, 2).map((p) => p[0]) : [email[0] ?? "?"];
  return letters.join("").toUpperCase();
}

/**
 * Navigation in 6 Bereichen (Konzept v3): ab 1280 px Seitenleiste (240 px), ab 768 px Icon-Leiste (72 px) mit Tooltips,
 * darunter die Tab-Leiste unten (TabBar). Die Reiter innerhalb eines Bereichs stehen im Seitenkopf (PageHeader).
 */
export function AppHeader({ orgName, email, userName }: { orgName: string; email: string; userName: string }) {
  const path = usePathname();
  const current = locate(path)?.area.key;
  const counts = useNavCounts();

  /** Zahl und Hinweis eines Bereichs aus den Zahlen seiner Reiter */
  const countOf = (area: Area) => {
    const hits = counts.filter((c) => c.n > 0 && area.tabs.some((t) => t.href === c.href));
    return { n: hits.reduce((s, c) => s + c.n, 0), text: hits.map((c) => c.text).join(", ") };
  };

  const sideLink = (area: Area) => {
    const active = area.key === current;
    const Icon = area.icon;
    const { n, text } = countOf(area);
    return (
      <Link href={area.href} aria-current={active ? "page" : undefined}
        className={`flex items-center gap-3 rounded-md px-3 py-[7px] text-sm transition-colors duration-(--dur-fast) ${active ? "bg-accent-soft font-medium text-accent-text" : "text-neutral-700 hover:bg-neutral-100 hover:text-fg"}`}>
        <Icon width={19} height={19} className={active ? "text-accent-text" : "text-muted"} />
        {area.label}
        {n > 0 && <><span aria-hidden="true" className={`ml-auto min-w-5 rounded-full px-1.5 ${active ? "bg-surface" : "bg-neutral-200"} text-center text-xs font-semibold leading-5 text-neutral-800 tabular-nums`}>{n}</span><span className="sr-only">, {text}</span></>}
        <PendingBar />
      </Link>
    );
  };

  const railLink = (area: Area) => {
    const active = area.key === current;
    const Icon = area.icon;
    const { n, text } = countOf(area);
    return (
      <Link href={area.href} aria-current={active ? "page" : undefined}
        className={`group relative grid size-11 place-items-center rounded-lg transition-colors duration-(--dur-fast) ${active ? "bg-accent-soft text-accent-text" : "text-neutral-700 hover:bg-neutral-100 hover:text-fg"}`}>
        <Icon width={21} height={21} />
        {n > 0 && <span aria-hidden="true" className="absolute right-1.5 top-1.5 size-2 rounded-full bg-fg ring-2 ring-surface" />}
        <Tooltip>{area.label}{n > 0 && ` · ${text}`}</Tooltip>
        <PendingBar />
      </Link>
    );
  };


  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-neutral-200/70 bg-surface/85 backdrop-blur-xl xl:flex print:hidden">
        <Link href="/" className="flex items-center gap-3 px-5 pb-4 pt-5">
          <Logo width={32} height={32} className="shrink-0" />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold leading-tight">{orgName}</span>
            <span className="block text-xs text-muted">Kleingewerbe OS</span>
          </span>
        </Link>
        <div className="space-y-2 px-3">
          <SearchButton />
          <Menu items={CAPTURE} place="below-start" wide className="btn-primary w-full">
            <IconPlus width={18} height={18} strokeWidth={2} /> Erfassen
          </Menu>
        </div>
        <nav aria-label="Hauptnavigation" className="flex-1 overflow-y-auto px-3 pb-4 pt-4">
          <ul className="space-y-0.5">
            {AREAS.map((a) => <li key={a.key}>{sideLink(a)}</li>)}
          </ul>
        </nav>
        <div className="flex items-center gap-3 border-t border-neutral-200/70 px-6 py-4">
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent-text">{initials(userName, email)}</span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[13px] text-fg" title={email}>{email}</span>
            <SignOutButton className="text-xs text-muted hover:text-fg" />
          </span>
        </div>
      </aside>

      <aside className="fixed inset-y-0 left-[env(safe-area-inset-left)] z-30 hidden w-[72px] flex-col items-center border-r border-neutral-200/70 bg-surface/85 py-4 backdrop-blur-xl md:flex xl:hidden print:hidden">
        <Link href="/" className="group relative grid size-11 place-items-center rounded-lg">
          <Logo width={32} height={32} />
          <Tooltip>{orgName}</Tooltip>
        </Link>
        <div className="mt-3">
          <SearchButton compact />
        </div>
        <div className="mt-1">
          <Menu items={CAPTURE} place="right-start" wide label="Erfassen"
            className="group relative grid size-11 place-items-center rounded-full bg-accent text-on-accent shadow-sm transition-[background-color,transform] duration-(--dur-press) ease-out hover:bg-accent-hover active:scale-[0.96]">
            <IconPlus width={20} height={20} strokeWidth={2} />
            <Tooltip>Erfassen</Tooltip>
          </Menu>
        </div>
        <nav aria-label="Hauptnavigation" className="mt-4 flex-1">
          <ul className="flex flex-col items-center gap-1">
            {AREAS.map((a) => <li key={a.key}>{railLink(a)}</li>)}
          </ul>
        </nav>
        <SignOutButton className="group relative grid size-11 place-items-center rounded-full">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent-text">{initials(userName, email)}</span>
          <Tooltip>Abmelden ({email})</Tooltip>
        </SignOutButton>
      </aside>

      <TabBar email={email} />
      <CommandSearch />
    </>
  );
}

/** Name neben einem Symbol der Icon-Leiste: bei Zeigen oder Tastaturfokus, kurz verzögert. */
function Tooltip({ children }: { children: React.ReactNode }) {
  return (
    <span className="pointer-events-none absolute left-full top-1/2 z-40 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md bg-fg px-2 py-1 text-xs font-medium text-surface opacity-0 shadow-sm transition-opacity duration-(--dur-fast) group-hover:opacity-100 group-hover:delay-150 group-focus-visible:opacity-100 group-aria-expanded:opacity-0">
      {children}
    </span>
  );
}
