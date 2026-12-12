"use client";
import { useActionState, useRef, useState } from "react";
import { FocusFirstError } from "@/components/focus-first-error";
import { Input, Panel, PrimaryButton, SecondaryButton, Select } from "@/components/form";
import type { FormState } from "@/lib/form";
import { IMAP_PRESETS } from "./schema";
import { Callout } from "@/components/states";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

export function MailboxForm({ action, values, hasPassword }: { action: Action; values: Record<string, string>; hasPassword: boolean }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const e = state?.fieldErrors ?? {};
  const v = state?.values ?? values;
  const ref = useRef<HTMLFormElement>(null);
  const [hint, setHint] = useState<string | null>(null);

  const applyPreset = (p: (typeof IMAP_PRESETS)[number]) => {
    const f = ref.current;
    if (!f) return;
    (f.elements.namedItem("host") as HTMLInputElement).value = p.host;
    (f.elements.namedItem("port") as HTMLInputElement).value = String(p.port);
    (f.elements.namedItem("secure") as HTMLSelectElement).value = p.secure;
    setHint(p.hint);
  };

  return (
    <form ref={ref} key={JSON.stringify(state?.values ?? null)} action={formAction} className="space-y-4">
      <FocusFirstError state={state} />
      <Panel title="Posteingangsserver (IMAP)">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-neutral-600">Vorlage:</span>
          {IMAP_PRESETS.map((p) => (
            <button key={p.name} type="button" onClick={() => applyPreset(p)} className="rounded-full border border-neutral-300 px-3 py-0.5 hover:bg-neutral-50">{p.name}</button>
          ))}
        </div>
        {hint && <Callout tone="warning" className="mb-3">{hint}</Callout>}
        <div className="grid gap-3 sm:grid-cols-6">
          <div className="sm:col-span-3"><Input label="Server *" name="host" required defaultValue={v.host ?? ""} error={e.host} placeholder="imap.gmx.net" /></div>
          <div className="sm:col-span-1"><Input label="Port *" name="port" inputMode="numeric" required defaultValue={v.port ?? "993"} error={e.port} /></div>
          <div className="sm:col-span-2">
            <Select label="Verschlüsselung" name="secure" defaultValue={v.secure ?? "tls"}>
              <option value="tls">SSL/TLS (meist Port 993)</option>
              <option value="starttls">STARTTLS (meist Port 143)</option>
            </Select>
          </div>
          <div className="sm:col-span-3"><Input label="Benutzername *" name="username" required autoComplete="off" defaultValue={v.username ?? ""} error={e.username} /></div>
          <div className="sm:col-span-3">
            <Input label={hasPassword ? "Passwort (leer lassen = unverändert)" : "Passwort *"} name="password" type="password" autoComplete="new-password" error={e.password} />
          </div>
          <div className="sm:col-span-3">
            <Input label="Ordner *" name="folder" required defaultValue={v.folder ?? "INBOX"} error={e.folder}
              hint="INBOX ist der Posteingang. Besser: ein eigener Ordner wie „Belege“, in den du Rechnungen verschiebst oder per Filter einsortieren lässt." />
          </div>
        </div>
        <p className="mt-3 text-xs text-muted">Das Passwort wird verschlüsselt gespeichert und nie wieder angezeigt. Die App liest nur: Sie löscht, verschiebt oder markiert keine Mails.</p>
      </Panel>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm text-green-700">{state.message ?? "Gespeichert."}</p>}
      <PrimaryButton disabled={pending}>{pending ? "Prüfe Verbindung …" : "Verbindung prüfen und speichern"}</PrimaryButton>
    </form>
  );
}

export function FetchNowButton({ action }: { action: (s: FormState) => Promise<FormState> }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction}>
      <SecondaryButton disabled={pending}>{pending ? "Ruft ab …" : "Jetzt abrufen"}</SecondaryButton>
      {state?.error && <p className="mt-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="mt-2 text-sm text-green-700">{state.message}</p>}
    </form>
  );
}
