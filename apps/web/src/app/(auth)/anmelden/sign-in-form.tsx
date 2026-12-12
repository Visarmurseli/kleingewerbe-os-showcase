"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, ErrorText, Field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";

/** Anmeldeformular; den Link zur Registrierung gibt es nur, solange sie offen ist (lib/registration.ts). */
export function SignInForm({ canRegister }: { canRegister: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const { data, error } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    setBusy(false);
    if (error) return setError(authErrorMessage(error, "E-Mail oder Passwort ist falsch."));
    // Mit aktivierter Zwei-Faktor-Anmeldung leitet der Client selbst weiter.
    if (data && !("twoFactorRedirect" in data && data.twoFactorRedirect)) router.push("/");
  }

  return (
    <Card title="Anmelden">
      <form onSubmit={onSubmit}>
        <Field label="E-Mail" name="email" type="email" autoComplete="email" required />
        <Field label="Passwort" name="password" type="password" autoComplete="current-password" required />
        <ErrorText>{error}</ErrorText>
        <Button disabled={busy}>{busy ? "Anmelden …" : "Anmelden"}</Button>
      </form>
      {canRegister && (
        <p className="mt-4 text-sm text-neutral-600">
          Noch kein Konto? <Link className="link" href="/registrieren">Registrieren</Link>
        </p>
      )}
    </Card>
  );
}
