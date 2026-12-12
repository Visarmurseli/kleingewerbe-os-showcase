import type { Metadata } from "next";
import { SettingsList } from "@/components/settings-list";

export const metadata: Metadata = { title: "Einstellungen" };

export default function Einstellungen() {
  return (
    <main className="max-w-2xl p-6">
      <h1 className="page-title">Einstellungen</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Neben jedem Punkt steht, ob er eingerichtet ist. Was fehlt, ist markiert.</p>
      <SettingsList />
    </main>
  );
}
