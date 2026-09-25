-- The audit log is append-only.
--   * DELETE is rejected, unless the session opts in for account deletion or
--     retention jobs:  SET LOCAL app.allow_audit_delete = 'on';
--   * UPDATE may only change lifecycle columns (status, result, error, undo,
--     undo_expires_at, workflow_run_id, executed_at, updated_at). The record of
--     what was proposed and why stays frozen.
-- A trigger (rather than role grants) enforces this for every role, including
-- the table owner that runs migrations.

CREATE OR REPLACE FUNCTION actions_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF coalesce(current_setting('app.allow_audit_delete', true), '') = 'on' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'actions is append-only: DELETE is not allowed'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF (NEW.id, NEW.user_id, NEW.parent_action_id, NEW.action_type, NEW.kind,
      NEW.level_applied, NEW.title, NEW.summary, NEW.preview, NEW.params,
      NEW.params_hash, NEW.reasoning, NEW.confidence, NEW.trigger_type,
      NEW.trigger_id, NEW.tainted, NEW.sources, NEW.policy_reason, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.user_id, OLD.parent_action_id, OLD.action_type, OLD.kind,
      OLD.level_applied, OLD.title, OLD.summary, OLD.preview, OLD.params,
      OLD.params_hash, OLD.reasoning, OLD.confidence, OLD.trigger_type,
      OLD.trigger_id, OLD.tainted, OLD.sources, OLD.policy_reason, OLD.created_at)
  THEN
    RAISE EXCEPTION 'actions is append-only: only lifecycle columns can be updated'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;--> statement-breakpoint

CREATE TRIGGER actions_guard_update
  BEFORE UPDATE ON actions
  FOR EACH ROW EXECUTE FUNCTION actions_guard();--> statement-breakpoint

CREATE TRIGGER actions_guard_delete
  BEFORE DELETE ON actions
  FOR EACH ROW EXECUTE FUNCTION actions_guard();
