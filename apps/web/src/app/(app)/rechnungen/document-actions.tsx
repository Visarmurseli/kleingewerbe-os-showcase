"use client";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { IconMore } from "@/components/icons";
import { Menu, type MenuItem, type MenuLink } from "@/components/menu";
import { Sheet } from "@/components/sheet";
import type { FormState } from "@/lib/form";
import { CancelButton, PaymentForm } from "./invoice-controls";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

/**
 * Aktionen im Kopf einer Rechnung: „Zahlung erfassen“ als Hauptaktion (solange offen), alles andere im „…“-Menü.
 * Zahlung und Storno öffnen ein Sheet, statt unten auf der Seite zu stehen.
 */
export function DocumentActions({ payment, cancel, menu }: {
  payment?: { action: Action; openAmount: string; today: string; hint: string };
  cancel?: Action;
  menu: MenuLink[];
}) {
  const [sheet, setSheet] = useState<"zahlung" | "storno" | null>(null);
  const close = useCallback(() => setSheet(null), []);
  const saved = useCallback(() => { setSheet(null); toast.success("Zahlung erfasst"); }, []);
  const items: MenuItem[] = [...menu, ...(cancel ? [{ label: "Stornieren …", onSelect: () => setSheet("storno") }] : [])];

  return (
    <div className="flex items-center gap-2">
      {payment && <button type="button" className="btn-primary" onClick={() => setSheet("zahlung")}>Zahlung erfassen</button>}
      {items.length > 0 && (
        <Menu items={items} label="Weitere Aktionen" className="btn-secondary size-9 px-0"><IconMore width={18} height={18} /></Menu>
      )}
      {payment && (
        <Sheet open={sheet === "zahlung"} onClose={close} title="Zahlung erfassen">
          <p className="mb-4 text-sm text-neutral-600">{payment.hint}</p>
          {sheet === "zahlung" && <PaymentForm action={payment.action} openAmount={payment.openAmount} today={payment.today} onSaved={saved} />}
        </Sheet>
      )}
      {cancel && (
        <Sheet open={sheet === "storno"} onClose={close} title="Rechnung stornieren">
          <p className="mb-4 text-sm text-neutral-600">
            Die Rechnung wird nicht gelöscht, sondern durch eine Stornorechnung aufgehoben. Die Einsätze und weiterberechneten Ausgaben sind danach wieder offen, und du kannst eine neue Rechnung erstellen.
          </p>
          <CancelButton action={cancel} />
        </Sheet>
      )}
    </div>
  );
}
