import type { Metadata } from "next";
import { ConfirmButton } from "@/components/confirm-button";
import { Panel } from "@/components/form";
import { loadSmtp } from "@/lib/mail";
import { requireOrganization } from "@/lib/session";
import { deleteSmtp, saveSmtp, sendTestMail } from "./actions";
import { SmtpForm, TestMailButton } from "./smtp-form";

export const metadata: Metadata = { title: "E-Mail-Versand" };

export default async function EmailSettings() {
  const { organization } = await requireOrganization();
  const s = await loadSmtp(organization.id);
  const values: Record<string, string> = s
    ? { host: s.host, port: String(s.port), secure: s.secure ? "tls" : "starttls", username: s.username, fromName: s.fromName ?? "", fromEmail: s.fromEmail, bccSelf: s.bccSelf ? "on" : "off" }
    : { fromName: organization.ownerName ? `${organization.name} – ${organization.ownerName}` : organization.name, fromEmail: organization.email ?? "", port: "587", secure: "starttls" };
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="page-title">E-Mail-Versand</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Rechnungen, Angebote und Mahnungen gehen über dein eigenes E-Mail-Postfach raus. Trage dafür die Daten deines Postausgangsservers ein.
        </p>
      </div>
      <SmtpForm action={saveSmtp} values={values} hasPassword={!!s} />
      {s && (
        <Panel title="Verbindung prüfen">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <TestMailButton action={sendTestMail} to={s.fromEmail} />
            <ConfirmButton action={deleteSmtp} label="Zugang löschen" question="E-Mail-Zugang löschen?" confirmLabel="Ja, löschen" />
          </div>
        </Panel>
      )}
    </main>
  );
}
