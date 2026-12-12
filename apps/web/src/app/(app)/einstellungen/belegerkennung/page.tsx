import { eq } from "@kos/db";
import { receiptAiSettings } from "@kos/db/schema";
import { todayLocal } from "@kos/core";
import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmButton } from "@/components/confirm-button";
import { Panel } from "@/components/form";
import { db } from "@/lib/db";
import { AI_MODELS, aiCostUsd } from "@/lib/receipt-recognition";
import { requireOrganization } from "@/lib/session";
import { ago, plural } from "@/lib/text";
import { deleteAiKey, saveAi } from "./actions";
import { AiForm } from "./ai-form";
import { Callout } from "@/components/states";

export const metadata: Metadata = { title: "Belegerkennung" };

export default async function ReceiptRecognitionSettings() {
  const { organization } = await requireOrganization();
  const [s] = await db.select().from(receiptAiSettings).where(eq(receiptAiSettings.organizationId, organization.id));
  const thisMonth = s?.usageMonth === todayLocal().slice(0, 7);
  const cost = thisMonth ? aiCostUsd(s.model, s.usageInputTokens, s.usageOutputTokens) : 0;
  const models = Object.entries(AI_MODELS).map(([value, m]) => ({ value, label: m.label }));

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="page-title">Belegerkennung</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Wenn du bei einer <Link href="/ausgaben/neu" className="link">neuen Ausgabe</Link> einen Beleg fotografierst oder ein PDF wählst, liest die App Betrag, Datum, Händler und
          Belegnummer aus und trägt sie ein. Du prüfst nur noch und speicherst. Das gilt auch für Mails im <Link href="/ausgaben/eingang" className="link">Belegeingang</Link>. Beim <Link href="/einsaetze/neu" className="link">neuen Einsatz</Link> übernimmt die App so auch Aufträge aus E-Mails.
        </p>
      </div>

      <Panel title="Immer an, kostenlos, auf deinem PC">
        <ul className="list-disc space-y-1 pl-5 text-sm text-neutral-700">
          <li><strong>E-Rechnungen</strong> (XRechnung, ZUGFeRD) liest die App genau aus.</li>
          <li><strong>PDF-Rechnungen</strong> mit Text, wie sie Online-Shops, Telefonanbieter oder die Bahn schicken, liest sie über feste Regeln.</li>
          <li><strong>Fotos</strong> von Kassenbons erkennt sie per Texterkennung. Das klappt bei glatten, gut beleuchteten Bons. Bei zerknitterten oder schrägen Fotos fehlt oft etwas.</li>
        </ul>
        <p className="mt-2 text-xs text-muted">Dabei verlässt nichts deinen PC.</p>
      </Panel>

      {s?.enabled && (
        <Panel title="Stand der KI-Erkennung">
          <div className="space-y-2 text-sm text-neutral-700">
            <p>
              Eingeschaltet{s.ordersEnabled ? " für Belege und Aufträge" : " für Belege"} mit {AI_MODELS[s.model as keyof typeof AI_MODELS]?.label.replace(/ \(.*/, "") ?? s.model}.{" "}
              {thisMonth && s.usageCount
                ? <>Diesen Monat {plural(s.usageCount, "Erkennung", "Erkennungen")}, Kosten etwa {(cost * 100).toFixed(2).replace(".", ",")} US-Cent (geschätzt nach Listenpreis).</>
                : "Diesen Monat noch nichts erkannt."}
              {s.lastUsedAt && <> Zuletzt {ago(s.lastUsedAt)}.</>}
            </p>
            {s.lastError && <Callout tone="danger" role="alert">Letzter Fehler: {s.lastError}</Callout>}
          </div>
        </Panel>
      )}

      <AiForm action={saveAi} values={{ enabled: s?.enabled ? "on" : "", ordersEnabled: s?.ordersEnabled ? "on" : "", model: s?.model ?? "claude-haiku-5-5" }} keyHint={s?.apiKeyHint ?? null} models={models} />
      {s?.apiKeyEnc && (
        <ConfirmButton action={deleteAiKey} label="Schlüssel löschen" question="API-Schlüssel löschen und KI-Erkennung ausschalten?" confirmLabel="Ja, löschen" />
      )}

      <Panel title="So bekommst du einen API-Schlüssel">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-neutral-700">
          <li>Auf <a href="https://platform.claude.com" target="_blank" rel="noreferrer" className="link">platform.claude.com</a> ein Konto anlegen. Das ist nicht dasselbe wie ein Claude-Abo.</li>
          <li>Unter Billing Guthaben aufladen. Bezahlt wird nur, was du nutzt.</li>
          <li>Unter <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer" className="link">Settings → API Keys</a> einen Schlüssel erzeugen und oben einfügen.</li>
        </ol>
        <p className="mt-2 text-xs text-muted">
          Ein Beleg kostet mit Haiku grob 0,05 Cent, 50 Belege im Monat also wenige Cent. Die genaue Zahl hängt von der Größe des Fotos ab; oben siehst du den tatsächlichen Verbrauch.
        </p>
      </Panel>
    </main>
  );
}
