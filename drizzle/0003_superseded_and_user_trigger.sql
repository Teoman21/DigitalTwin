ALTER TABLE "actions" DROP CONSTRAINT "actions_status_ck";--> statement-breakpoint
ALTER TABLE "actions" DROP CONSTRAINT "actions_trigger_type_ck";--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_status_ck" CHECK ("actions"."status" in ('proposed', 'pending_approval', 'executing', 'done', 'failed', 'denied', 'expired', 'undone', 'simulated', 'blocked', 'superseded'));--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_trigger_type_ck" CHECK ("actions"."trigger_type" in ('chat', 'email', 'calendar', 'cron', 'user', 'system'));