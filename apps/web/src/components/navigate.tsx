"use client";
import { type ReactNode, useSyncExternalStore } from "react";

/** Navi-App für die Knöpfe „Navigation“: auf dem Gerät gemerkt, ohne Wahl Apple Karten am iPhone, sonst Google Maps. */
export type NaviApp = "apple" | "google" | "waze";
const KEY = "kos-navi";
const EVENT = "kos-navi-change";

function read(): NaviApp {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "apple" || v === "google" || v === "waze") return v;
  } catch { /* privater Modus */ }
  return /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 0 ? "apple" : "google";
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
}
const useNaviApp = () => useSyncExternalStore(subscribe, read, () => "google" as NaviApp);

export function naviUrl(app: NaviApp, address: string) {
  const q = encodeURIComponent(address);
  switch (app) {
    case "apple": return `https://maps.apple.com/?daddr=${q}&dirflg=d`;
    case "waze": return `https://waze.com/ul?q=${q}&navigate=yes`;
    default: return `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`;
  }
}

/** Link, der die Navi-App mit dieser Adresse als Ziel öffnet */
export function NavigateLink({ address, className, children }: { address: string; className?: string; children: ReactNode }) {
  const app = useNaviApp();
  return <a href={naviUrl(app, address)} target="_blank" rel="noopener noreferrer" className={className}>{children}</a>;
}

/** Auswahl der Navi-App (gilt nur für dieses Gerät) */
export function NaviAppPicker() {
  const app = useNaviApp();
  return (
    <label className="flex items-center gap-2 text-sm text-neutral-600">
      Navigation mit
      <select value={app} className="rounded-md border border-neutral-300 bg-surface px-2 py-1 text-sm"
        onChange={(e) => { try { localStorage.setItem(KEY, e.target.value); } catch { /* egal */ } window.dispatchEvent(new Event(EVENT)); }}>
        <option value="apple">Apple Karten</option>
        <option value="google">Google Maps</option>
        <option value="waze">Waze</option>
      </select>
    </label>
  );
}
