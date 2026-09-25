CREATE TABLE "user_profile" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"display_name" text,
	"timezone" text DEFAULT 'America/New_York' NOT NULL,
	"working_hours" jsonb,
	"tone" jsonb,
	"prefs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"simulation_mode" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_provider_id" text,
	"email" "citext" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_auth_provider_id_unique" UNIQUE("auth_provider_id"),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "integrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"account_email" "citext" NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"access_token_enc" "bytea",
	"refresh_token_enc" "bytea",
	"key_version" smallint,
	"token_expires_at" timestamp with time zone,
	"status" text DEFAULT 'active' NOT NULL,
	"last_error" text,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integrations_user_provider_account_uq" UNIQUE("user_id","provider","account_email"),
	CONSTRAINT "integrations_provider_ck" CHECK ("integrations"."provider" in ('google')),
	CONSTRAINT "integrations_status_ck" CHECK ("integrations"."status" in ('active', 'needs_reauth', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "sync_state" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"integration_id" uuid NOT NULL,
	"resource" text NOT NULL,
	"cursor" text,
	"watch_channel_id" text,
	"watch_resource_id" text,
	"watch_expires_at" timestamp with time zone,
	"full_sync_required" boolean DEFAULT true NOT NULL,
	"last_synced_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_state_integration_resource_uq" UNIQUE("integration_id","resource")
);
--> statement-breakpoint
CREATE TABLE "actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"parent_action_id" uuid,
	"action_type" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'proposed' NOT NULL,
	"level_applied" smallint NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"preview" jsonb,
	"params" jsonb NOT NULL,
	"params_hash" text NOT NULL,
	"reasoning" text NOT NULL,
	"confidence" real,
	"trigger_type" text NOT NULL,
	"trigger_id" text,
	"tainted" boolean DEFAULT false NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"policy_reason" text,
	"result" jsonb,
	"error" text,
	"undo" jsonb,
	"undo_expires_at" timestamp with time zone,
	"workflow_run_id" text,
	"executed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "actions_kind_ck" CHECK ("actions"."kind" in ('email', 'event', 'task', 'payment', 'memory', 'generic')),
	CONSTRAINT "actions_status_ck" CHECK ("actions"."status" in ('proposed', 'pending_approval', 'executing', 'done', 'failed', 'denied', 'expired', 'undone', 'simulated', 'blocked')),
	CONSTRAINT "actions_trigger_type_ck" CHECK ("actions"."trigger_type" in ('chat', 'email', 'calendar', 'cron', 'system')),
	CONSTRAINT "actions_level_ck" CHECK ("actions"."level_applied" between 0 and 4),
	CONSTRAINT "actions_confidence_ck" CHECK ("actions"."confidence" is null or "actions"."confidence" between 0 and 1)
);
--> statement-breakpoint
CREATE TABLE "approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"action_id" uuid NOT NULL,
	"hook_token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decision" text,
	"decided_via" text,
	"decided_at" timestamp with time zone,
	"edited_params" jsonb,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "approvals_action_id_unique" UNIQUE("action_id"),
	CONSTRAINT "approvals_hook_token_unique" UNIQUE("hook_token"),
	CONSTRAINT "approvals_decision_ck" CHECK ("approvals"."decision" is null or "approvals"."decision" in ('approved', 'denied', 'edited', 'expired')),
	CONSTRAINT "approvals_decided_via_ck" CHECK ("approvals"."decided_via" is null or "approvals"."decided_via" in ('web', 'push', 'telegram', 'email', 'system')),
	CONSTRAINT "approvals_decided_consistency_ck" CHECK (("approvals"."decision" is null) = ("approvals"."decided_at" is null))
);
--> statement-breakpoint
CREATE TABLE "policies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"action_type" text NOT NULL,
	"level" smallint DEFAULT 0 NOT NULL,
	"conditions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"conditions_hash" text DEFAULT '' NOT NULL,
	"limits" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"simulate" boolean,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "policies_user_type_conditions_uq" UNIQUE("user_id","action_type","conditions_hash"),
	CONSTRAINT "policies_level_ck" CHECK ("policies"."level" between 0 and 4)
);
--> statement-breakpoint
CREATE TABLE "system_state" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"kill_switch" boolean DEFAULT false NOT NULL,
	"kill_switch_at" timestamp with time zone,
	"kill_switch_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_profile" ADD CONSTRAINT "user_profile_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrations" ADD CONSTRAINT "integrations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_state" ADD CONSTRAINT "sync_state_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_state" ADD CONSTRAINT "sync_state_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_parent_action_id_actions_id_fk" FOREIGN KEY ("parent_action_id") REFERENCES "public"."actions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_action_id_actions_id_fk" FOREIGN KEY ("action_id") REFERENCES "public"."actions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policies" ADD CONSTRAINT "policies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_state" ADD CONSTRAINT "system_state_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sync_state_watch_expires_idx" ON "sync_state" USING btree ("watch_expires_at");--> statement-breakpoint
CREATE INDEX "actions_user_created_idx" ON "actions" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "actions_user_type_created_idx" ON "actions" USING btree ("user_id","action_type","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "actions_open_idx" ON "actions" USING btree ("user_id","status") WHERE "actions"."status" in ('proposed', 'pending_approval', 'executing');--> statement-breakpoint
CREATE INDEX "approvals_pending_idx" ON "approvals" USING btree ("user_id","expires_at") WHERE "approvals"."decision" is null;