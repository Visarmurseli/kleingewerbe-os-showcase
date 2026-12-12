import Link from "next/link";
import { Card } from "@/components/ui";
import { registrationOpen } from "@/lib/registration";
import { RegisterForm } from "./register-form";

export const dynamic = "force-dynamic";

/** Nur für das erste Konto (oder mit KOS_REGISTRIERUNG=offen), siehe lib/registration.ts. */
export default async function Registrieren() {
  if (await registrationOpen()) return <RegisterForm />;
  return (
    <Card title="Registrierung geschlossen">
      <p className="mt-2 text-sm text-muted">
        Für diese App gibt es schon ein Konto. Neue Konten lassen sich nur anlegen, wenn in der Datei <code>.env</code> die Zeile{" "}
        <code>KOS_REGISTRIERUNG=offen</code> steht.
      </p>
      <p className="mt-4 text-sm">
        <Link className="link" href="/anmelden">Zur Anmeldung</Link>
      </p>
    </Card>
  );
}
