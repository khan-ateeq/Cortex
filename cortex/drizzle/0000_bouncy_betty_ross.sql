CREATE TABLE "account_managers" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"detail" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "client_services" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competitor_activity" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competitors" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "config_versions" (
	"version" integer PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL,
	"is_live" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fit_judgements" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kv_store" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mom_insights" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moms" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "opportunity_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"month" text NOT NULL,
	"config_version" integer NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pitch_drafts" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rank_history" (
	"month" text PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "research_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "account_managers_client_idx" ON "account_managers" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "audit_at_idx" ON "audit_log" USING btree ("at");--> statement-breakpoint
CREATE INDEX "client_services_client_idx" ON "client_services" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "clients_client_idx" ON "clients" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "competitor_activity_client_idx" ON "competitor_activity" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "competitors_client_idx" ON "competitors" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "fit_judgements_client_idx" ON "fit_judgements" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "mom_insights_client_idx" ON "mom_insights" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "moms_client_idx" ON "moms" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "opp_snap_month_idx" ON "opportunity_snapshots" USING btree ("month");--> statement-breakpoint
CREATE INDEX "pitch_drafts_client_idx" ON "pitch_drafts" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "research_reports_client_idx" ON "research_reports" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "services_client_idx" ON "services" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "user_accounts_client_idx" ON "user_accounts" USING btree ("client_id");