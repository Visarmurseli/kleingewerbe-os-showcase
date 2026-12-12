ALTER TABLE "documents" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "owner_name" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "bank_name" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "note" text;--> statement-breakpoint
CREATE INDEX "document_lines_doc_idx" ON "document_lines" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "document_lines_job_idx" ON "document_lines" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "documents_org_customer_idx" ON "documents" USING btree ("organization_id","customer_id");--> statement-breakpoint
CREATE INDEX "payments_doc_idx" ON "payments" USING btree ("document_id");