ALTER TABLE "document_lines" ADD COLUMN "expense_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "job_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "rebill" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "document_lines" ADD CONSTRAINT "document_lines_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_lines_expense_idx" ON "document_lines" USING btree ("expense_id");--> statement-breakpoint
CREATE INDEX "expenses_job_idx" ON "expenses" USING btree ("job_id");