"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, ErrorText, Field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";

export function RegisterForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const { error } = await authClient.signUp.email({
      name: String(form.get("name")),
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    setBusy(false);
    if (error) return setError(authErrorMessage(error, "Registrierung fehlgeschlagen. Bitte die Eingaben prüfen."));
    router.push("/einrichtung");
  }

  return (
    <Card title="Konto anlegen">
      <form onSubmit={onSubmit}>
        <Field label="Dein Name" name="name" autoComplete="name" required />
        <Field label="E-Mail" name="email" type="email" autoComplete="email" required />
        <Field label="Passwort (mind. 10 Zeichen)" name="password" type="password" minLength={10} autoComplete="new-password" required />
        <ErrorText>{error}</ErrorText>
        <Button disabled={busy}>{busy ? "Wird angelegt …" : "Konto anlegen"}</Button>
      </form>
      <p className="mt-4 text-sm text-neutral-600">
        Schon registriert? <Link className="link" href="/anmelden">Anmelden</Link>
      </p>
    </Card>
  );
}
