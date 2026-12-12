import type { Metadata } from "next";
import { BackLink } from "@/components/form";
import { requireOrganization } from "@/lib/session";
import { saveDeadline } from "../actions";
import { DeadlineForm } from "../deadline-form";

export const metadata: Metadata = { title: "Frist anlegen" };

export default async function NeueFrist() {
  await requireOrganization();
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <BackLink href="/fristen">Fristen</BackLink>
      <h1 className="page-title">Frist anlegen</h1>
      <DeadlineForm action={saveDeadline.bind(null, null)} values={{ kind: "versicherung", noticeMonths: "0", repeatMonths: "12", remindDays: "30" }} presets />
    </main>
  );
}
