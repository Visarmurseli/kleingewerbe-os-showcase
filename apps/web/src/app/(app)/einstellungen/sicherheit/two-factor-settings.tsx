"use client";
import QRCode from "qrcode";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText, Field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";

type Setup = { qr: string; secret: string; backupCodes: string[] };

export function TwoFactorSettings({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const password = String(new FormData(e.currentTarget).get("password"));
    const { data, error } = await authClient.twoFactor.enable({ password });
    setBusy(false);
    if (error || !data || !("totpURI" in data)) return setError(error ? authErrorMessage(error, "Passwort ist falsch.") : "Passwort ist falsch.");
    const secret = new URL(data.totpURI).searchParams.get("secret") ?? "";
    setSetup({ qr: await QRCode.toDataURL(data.totpURI, { margin: 1, width: 200 }), secret, backupCodes: data.backupCodes });
  }

  async function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    const { error } = await authClient.twoFactor.verifyTotp({ code });
    setBusy(false);
    if (error) return setError(authErrorMessage(error, "Der Code stimmt nicht."));
    setSetup(null);
    router.refresh();
  }

  async function disable(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const password = String(new FormData(e.currentTarget).get("password"));
    const { error } = await authClient.twoFactor.disable({ password });
    setBusy(false);
    if (error) return setError(authErrorMessage(error, "Passwort ist falsch."));
    router.refresh();
  }

  if (enabled && !setup) {
    return (
      <section className="mt-6 card p-4">
        <h2 className="font-medium">Zwei-Faktor-Anmeldung ist aktiv</h2>
        <form onSubmit={disable} className="max-w-sm">
          <Field label="Passwort zum Ausschalten" name="password" type="password" required />
          <ErrorText>{error}</ErrorText>
          <Button disabled={busy}>Ausschalten</Button>
        </form>
      </section>
    );
  }

  if (setup) {
    return (
      <section className="mt-6 card p-4">
        <h2 className="font-medium">1. QR-Code scannen</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Mit einer Authenticator-App wie Google Authenticator, Microsoft Authenticator oder 2FAS.
        </p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={setup.qr} alt="QR-Code für die Authenticator-App" width={200} height={200} className="mt-3" />
        <p className="mt-2 break-all text-xs text-muted">Schlüssel zum Abtippen: {setup.secret}</p>

        <h2 className="mt-6 font-medium">2. Wiederherstellungscodes sichern</h2>
        <p className="mt-1 text-sm text-neutral-600">Jeder Code funktioniert einmal, falls das Handy weg ist.</p>
        <ul className="mt-2 grid grid-cols-2 gap-1 font-mono text-sm">
          {setup.backupCodes.map((c) => <li key={c}>{c}</li>)}
        </ul>

        <h2 className="mt-6 font-medium">3. Code bestätigen</h2>
        <form onSubmit={confirm} className="max-w-sm">
          <Field label="6-stelliger Code" name="code" inputMode="numeric" autoComplete="one-time-code" required />
          <ErrorText>{error}</ErrorText>
          <Button disabled={busy}>Aktivieren</Button>
        </form>
      </section>
    );
  }

  return (
    <section className="mt-6 card p-4">
      <h2 className="font-medium">Zwei-Faktor-Anmeldung einschalten</h2>
      <p className="mt-1 text-sm text-neutral-600">
        Schützt deine Rechnungen und Kundendaten, auch wenn jemand dein Passwort kennt.
      </p>
      <form onSubmit={start} className="max-w-sm">
        <Field label="Passwort" name="password" type="password" required />
        <ErrorText>{error}</ErrorText>
        <Button disabled={busy}>Weiter</Button>
      </form>
    </section>
  );
}
