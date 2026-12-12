import type { ReactNode } from "react";
import { AreaTabs } from "./area-tabs";
import { IconMore } from "./icons";
import { Menu, type MenuItem } from "./menu";

/**
 * Seitenkopf nach festem Muster: Reiter des Bereichs, Titel, rechts genau eine Hauptaktion und „…“ für den Rest.
 * children: ein Satz unter dem Titel, der die Seite erklärt.
 */
export function PageHeader({ title, action, menu, children }: { title: ReactNode; action?: ReactNode; menu?: MenuItem[]; children?: ReactNode }) {
  return (
    <header className="space-y-4">
      <AreaTabs />
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="page-title">{title}</h1>
          {(action || menu) && (
            <div className="flex items-center gap-2">
              {action}
              {menu && menu.length > 0 && (
                <Menu items={menu} label="Weitere Aktionen" className="btn-secondary size-9 px-0"><IconMore width={18} height={18} /></Menu>
              )}
            </div>
          )}
        </div>
        {children && <p className="mt-1 max-w-3xl text-sm text-neutral-600">{children}</p>}
      </div>
    </header>
  );
}
