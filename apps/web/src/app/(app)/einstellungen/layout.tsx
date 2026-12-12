import { AreaTabs } from "@/components/area-tabs";
import { SettingsFrame } from "@/components/settings-list";
import { requireOrganization } from "@/lib/session";
import { settingsStatus } from "@/lib/settings-status";

/** Einstellungen: oben die Reiter des Bereichs Büro, darunter die gruppierte Liste (am Desktop links neben dem Inhalt). */
export default async function EinstellungenLayout({ children }: { children: React.ReactNode }) {
  const { user, organization } = await requireOrganization();
  const status = await settingsStatus(organization, Boolean(user.twoFactorEnabled));
  return (
    <div className="mx-auto max-w-5xl">
      <div className="px-6 pt-6"><AreaTabs /></div>
      <SettingsFrame status={status}>{children}</SettingsFrame>
    </div>
  );
}
