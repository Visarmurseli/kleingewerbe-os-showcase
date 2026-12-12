CREATE TABLE "receipt_ai_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"api_key_enc" text,
	"api_key_hint" text,
	"model" text DEFAULT 'claude-haiku-5-5' NOT NULL,
	"usage_month" text,
	"usage_count" integer DEFAULT 0 NOT NULL,
	"usage_input_tokens" integer DEFAULT 0 NOT NULL,
	"usage_output_tokens" integer DEFAULT 0 NOT NULL,
	"last_used_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_ai_settings_organization_id_unique" UNIQUE("organization_id")
);
--> statement-breakpoint
ALTER TABLE "inbox_items" ADD COLUMN "recognized" jsonb;--> statement-breakpoint
ALTER TABLE "receipt_ai_settings" ADD CONSTRAINT "receipt_ai_settings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;