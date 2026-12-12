CREATE TYPE "public"."handover_kind" AS ENUM('pickup', 'delivery');--> statement-breakpoint
CREATE TABLE "handovers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"kind" "handover_kind" NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"place" text,
	"vehicle" text,
	"license_plate" text,
	"vin" text,
	"odometer_km" integer,
	"fuel" text,
	"keys" integer,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"conditions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"no_damage" boolean DEFAULT false NOT NULL,
	"damages" text,
	"notes" text,
	"counterpart_name" text,
	"counterpart_signature" text,
	"driver_name" text,
	"driver_signature" text,
	"signed_on_paper" boolean DEFAULT false NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "handover_id" uuid;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "handovers_job_kind_uq" ON "handovers" USING btree ("job_id","kind");--> statement-breakpoint
CREATE INDEX "handovers_org_idx" ON "handovers" USING btree ("organization_id");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_handover_id_handovers_id_fk" FOREIGN KEY ("handover_id") REFERENCES "public"."handovers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "files_handover_idx" ON "files" USING btree ("handover_id");