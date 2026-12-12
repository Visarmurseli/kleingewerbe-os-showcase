ALTER TABLE "bank_transactions" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "bank_transactions" ADD COLUMN "ignored_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "bank_tx_org_date_idx" ON "bank_transactions" USING btree ("organization_id","booking_date");--> statement-breakpoint
CREATE UNIQUE INDEX "expenses_bank_tx_uq" ON "expenses" USING btree ("bank_transaction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_bank_tx_uq" ON "payments" USING btree ("bank_transaction_id");