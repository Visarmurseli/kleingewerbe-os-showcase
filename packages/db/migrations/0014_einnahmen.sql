CREATE TYPE "public"."income_kind" AS ENUM('self_billing', 'no_invoice', 'other');--> statement-breakpoint
CREATE TABLE "incomes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" "income_kind" NOT NULL,
	"customer_id" uuid,
	"payer" text NOT NULL,
	"date" date NOT NULL,
	"description" text,
	"reference" text,
	"gross_cents" integer NOT NULL,
	"vat_rate" integer DEFAULT 0 NOT NULL,
	"net_cents" integer NOT NULL,
	"vat_cents" integer DEFAULT 0 NOT NULL,
	"euer_category" text NOT NULL,
	"received_on" date,
	"bank_transaction_id" uuid,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "income_id" uuid;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "income_id" uuid;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "income_id" uuid;--> statement-breakpoint
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_bank_transaction_id_bank_transactions_id_fk" FOREIGN KEY ("bank_transaction_id") REFERENCES "public"."bank_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "incomes_org_date_idx" ON "incomes" USING btree ("organization_id","date");--> statement-breakpoint
CREATE INDEX "incomes_customer_idx" ON "incomes" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_income_id_incomes_id_fk" FOREIGN KEY ("income_id") REFERENCES "public"."incomes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_income_id_incomes_id_fk" FOREIGN KEY ("income_id") REFERENCES "public"."incomes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_income_id_incomes_id_fk" FOREIGN KEY ("income_id") REFERENCES "public"."incomes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "files_income_idx" ON "files" USING btree ("income_id");--> statement-breakpoint
CREATE INDEX "jobs_income_idx" ON "jobs" USING btree ("income_id");