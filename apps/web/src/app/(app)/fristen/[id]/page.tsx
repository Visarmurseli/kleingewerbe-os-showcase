import { and, eq } from "@kos/db";
import { deadlines } from "@kos/db/schema";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/confirm-button";
import { BackLink } from "@/components/form";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { requireOrganization } from "@/lib/session";
import { deleteDeadline, saveDeadline } from "../actions";
import { DeadlineForm } from "../deadline-form";

export const metadata: Metadata = { title: "Frist bearbeiten" };

export default async function FristBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { organization } = await requireOrganization();
  const [d] = isUuid(id) ? await db.select().from(deadlines).where(and(eq(deadlines.id, id), eq(deadlines.organizationId, organization.id))) : [];
  if (!d) notFound();
  const values = { title: d.title, kind: d.kind, dueOn: d.dueOn, noticeMonths: String(d.noticeMonths), repeatMonths: String(d.repeatMonths), remindDays: String(d.remindDays), note: d.note ?? "" };
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <BackLink href="/fristen">Fristen</BackLink>
      <h1 className="page-title">{d.title}</h1>
      <DeadlineForm action={saveDeadline.bind(null, d.id)} values={values} />
      <ConfirmButton action={deleteDeadline.bind(null, d.id)} label="Frist löschen" question="Diese Frist löschen?" confirmLabel="Ja, löschen" />
    </main>
  );
}
