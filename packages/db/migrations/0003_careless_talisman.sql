ALTER TABLE "appointments" ADD COLUMN "address_id" uuid;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "service_id" uuid;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "description" text NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "time_from" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "time_to" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "unit" text DEFAULT 'Std' NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "quantity" numeric(12, 3) DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "unit_price_net_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_address_id_addresses_id_fk" FOREIGN KEY ("address_id") REFERENCES "public"."addresses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobs_org_date_idx" ON "jobs" USING btree ("organization_id","date");--> statement-breakpoint
CREATE INDEX "jobs_customer_idx" ON "jobs" USING btree ("customer_id");