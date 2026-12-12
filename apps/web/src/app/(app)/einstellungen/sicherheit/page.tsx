import type { Metadata } from "next";
import { requireOrganization } from "@/lib/session";
import { TwoFactorSettings } from "./two-factor-settings";

export const metadata: Metadata = { title: "Sicherheit" };

export default async function Sicherheit() {
  const { user } = await requireOrganization();
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="page-title">Sicherheit</h1>
      <TwoFactorSettings enabled={Boolean(user.twoFactorEnabled)} />
    </main>
  );
}
