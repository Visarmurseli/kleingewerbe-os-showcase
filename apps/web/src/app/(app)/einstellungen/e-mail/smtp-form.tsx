"use client";
import { useActionState, useRef, useState } from "react";
import { Input, Panel, PrimaryButton, SecondaryButton, Select } from "@/components/form";
import type { FormState } from "@/lib/form";
import { PRESETS } from "./schema";
import { FocusFirstError } from "@/components/focus-first-error";
import { Callout } from "@/components/states";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

export function SmtpForm({ action, values, hasPassword }: { action: Action; values: Record<string, string>; hasPassword: boolean }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const e = state?.fieldErrors ?? {};
  const v = state?.values ?? values;
  const ref = useRef<HTMLFormElement>(null);
  const [hint, setHint] = useState<string | null>(null);

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    const f = ref.current;
    if (!f) return;
    (f.elements.namedItem("host") as HTMLInputElement).value = p.host;
    (f.elements.namedItem("port") as HTMLInputElement).value = String(p.port);
    (f.elements.namedItem("secure") as HTMLSelectElement).value = p.secure;
    const user = f.elements.namedItem("username") as HTMLInputElement;
    const from = (f.elements.namedItem("fromEmail") as HTMLInputElement).value;
    if (!user.value && from) user.value = from;
    setHint(p.hint);
  };

  return (
    <form ref={ref} key={JSON.stringify(state?.values ?? null)} action={formAction} className="space-y-4">
      <FocusFirstError state={state} />
      <Panel title="Absender">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Absendername" name="fromName" defaultValue={v.fromName ?? ""} error={e.fromName} placeholder="z. B. Vismuv – Visar Murseli" />
          <Input label="Absenderadresse *" name="fromEmail" type="email" required defaultValue={v.fromEmail ?? ""} error={e.fromEmail} />
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="bccSelf" defaultChecked={v.bccSelf !== "off"} /> Kopie jeder Mail an mich selbst (empfohlen, so liegt sie auch in deinem Postfach)
          </label>
        </div>
      </Panel>
      <Panel title="Postausgangsserver (SMTP)">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-neutral-600">Vorlage:</span>
          {PRESETS.map((p) => (
            <button key={p.name} type="button" onClick={() => applyPreset(p)} className="rounded-full border border-neutral-300 px-3 py-0.5 hover:bg-neutral-50">{p.name}</button>
          ))}
        </div>
        {hint && <Callout tone="warning" className="mb-3">{hint}</Callout>}
        <div className="grid gap-3 sm:grid-cols-6">
          <div className="sm:col-span-3"><Input label="Server *" name="host" required defaultValue={v.host ?? ""} error={e.host} placeholder="mail.gmx.net" /></div>
          <div className="sm:col-span-1"><Input label="Port *" name="port" inputMode="numeric" required defaultValue={v.port ?? "587"} error={e.port} /></div>
          <div className="sm:col-span-2">
            <Select label="Verschlüsselung" name="secure" defaultValue={v.secure ?? "starttls"}>
              <option value="starttls">STARTTLS (meist Port 587)</option>
              <option value="tls">SSL/TLS (meist Port 465)</option>
            </Select>
          </div>
          <div className="sm:col-span-3"><Input label="Benutzername *" name="username" required autoComplete="off" defaultValue={v.username ?? ""} error={e.username} /></div>
          <div className="sm:col-span-3">
            <Input label={hasPassword ? "Passwort (leer lassen = unverändert)" : "Passwort *"} name="password" type="password" autoComplete="new-password" error={e.password} />
          </div>
        </div>
        <p className="mt-3 text-xs text-muted">Das Passwort wird verschlüsselt gespeichert und nie wieder angezeigt.</p>
      </Panel>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm text-green-700">Gespeichert.</p>}
      <PrimaryButton disabled={pending}>Speichern</PrimaryButton>
    </form>
  );
}

export function TestMailButton({ action, to }: { action: (s: FormState) => Promise<FormState>; to: string }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction}>
      <SecondaryButton disabled={pending}>{pending ? "Sendet …" : `Testmail an ${to} senden`}</SecondaryButton>
      {state?.error && <p className="mt-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="mt-2 text-sm text-green-700">Testmail verschickt. Schau in dein Postfach.</p>}
    </form>
  );
}
