import { ViewTransition } from "react";
import { todayLocal } from "@kos/core";
import { AppHeader } from "@/components/app-header";
import { NavCountsProvider } from "@/components/nav-counts";
import { BACK, FORWARD, TAB } from "@/components/motion";
import { Toaster } from "@/components/toaster";
import { urgentTaskCount } from "@/lib/eingang";
import { inboxCount } from "@/lib/mailbox";
import { requireOrganization } from "@/lib/session";
import { plural } from "@/lib/text";

/** Seitenwechsel mit Typ (Liste → Detail, Zurück, Reiter) blenden den Inhalt über; alle anderen Wechsel bewegen sich nicht. */
const PAGE = { [FORWARD[0]!]: "page", [BACK[0]!]: "page", [TAB[0]!]: "page", default: "none" };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, organization } = await requireOrganization();
  const inbox = await inboxCount(organization.id);
  const urgent = await urgentTaskCount(organization, todayLocal(), inbox);
  const counts = [
    { href: "/", n: urgent, text: plural(urgent, "Aufgabe für heute", "Aufgaben für heute") },
    { href: "/ausgaben/eingang", n: inbox, text: plural(inbox, "neuer Beleg", "neue Belege") },
  ];
  return (
    <NavCountsProvider counts={counts}>
      <a href="#inhalt" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow-raised">
        Zum Inhalt springen
      </a>
      <AppHeader orgName={organization.name} email={user.email} userName={user.name ?? ""} />
      <div id="inhalt" className="pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0 md:pl-[72px] md:pt-4 xl:pl-60 print:p-0">
        <ViewTransition update={PAGE} default="none"><div>{children}</div></ViewTransition>
      </div>
      <Toaster />
    </NavCountsProvider>
  );
}
