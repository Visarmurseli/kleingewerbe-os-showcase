ALTER TABLE "organizations" ADD COLUMN "other_income_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "church_tax_rate" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "trade_tax_rate" integer DEFAULT 400 NOT NULL;