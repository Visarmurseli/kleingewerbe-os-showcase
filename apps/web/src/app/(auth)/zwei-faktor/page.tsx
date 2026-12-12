"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, ErrorText, Field } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-errors";

export default function ZweiFaktor() {
  const router = useRouter();
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    const trust = new FormData(e.currentTarget).get("trust") === "on";
    const { error } = backup
      ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice: trust })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice: trust });
    setBusy(false);
    if (error) return setError(authErrorMessage(error, "Der Code stimmt nicht. Bitte erneut versuchen."));
    router.push("/");
  }

  return (
    <Card title="Bestätigungscode">
      <p className="text-sm text-neutral-600">
        {backup
          ? "Gib einen deiner Wiederherstellungscodes ein."
          : "Gib den 6-stelligen Code aus deiner Authenticator-App ein."}
      </p>
      <form onSubmit={onSubmit}>
        <Field label="Code" name="code" inputMode={backup ? "text" : "numeric"} autoComplete="one-time-code" required autoFocus />
        <label className="mt-3 flex items-center gap-2 text-sm text-neutral-700">
          <input type="checkbox" name="trust" /> Diesem Gerät 30 Tage vertrauen
        </label>
        <ErrorText>{error}</ErrorText>
        <Button disabled={busy}>Bestätigen</Button>
      </form>
      <button className="mt-4 text-sm link" onClick={() => setBackup(!backup)}>
        {backup ? "Code aus der App verwenden" : "Wiederherstellungscode verwenden"}
      </button>
    </Card>
  );
}
