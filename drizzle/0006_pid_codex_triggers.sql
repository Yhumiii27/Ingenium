-- Custom SQL migration file, put your code below! --
-- Lot 2b. The journal of the deposits in Codex is append-only (Norma § 4), like the audit trail (function append_only of the
-- migration 0001).
CREATE TRIGGER "codex_deposits_no_update_delete" BEFORE UPDATE OR DELETE ON "ingenium"."codex_deposits" FOR EACH ROW EXECUTE FUNCTION "ingenium"."append_only"();
--> statement-breakpoint
CREATE TRIGGER "codex_deposits_no_truncate" BEFORE TRUNCATE ON "ingenium"."codex_deposits" FOR EACH STATEMENT EXECUTE FUNCTION "ingenium"."append_only"();
--> statement-breakpoint
-- An import of a tag list is never deleted; once applied or discarded it never changes again (the journal of what was imported).
CREATE OR REPLACE FUNCTION "ingenium"."closed_import"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'an import of a tag list is never deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status <> 'staged' THEN
    RAISE EXCEPTION 'import % is %: it never changes again', OLD.id, OLD.status USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.rows IS DISTINCT FROM OLD.rows OR NEW.sheet_id <> OLD.sheet_id OR NEW.revision <> OLD.revision THEN
    RAISE EXCEPTION 'a staged import keeps its rows: stage a new one' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "pid_imports_closed" BEFORE UPDATE OR DELETE ON "ingenium"."pid_imports" FOR EACH ROW EXECUTE FUNCTION "ingenium"."closed_import"();
--> statement-breakpoint
-- No physical deletion of a P&ID row held by Ingenium (Norma § 4; function no_delete_held of the migration 0004): written by
-- Ingenium, imported from a list, or imported from Keystone at the switch-over. Keystone's mirror (before it) is rewritten by the
-- connector. A tag's identifier never changes.
CREATE TRIGGER "pid_sheets_no_delete" BEFORE DELETE ON "ingenium"."pid_sheets" FOR EACH ROW WHEN (OLD.source IN ('ingenium', 'import') OR OLD.imported_at IS NOT NULL) EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE TRIGGER "pid_tags_no_delete" BEFORE DELETE ON "ingenium"."pid_tags" FOR EACH ROW WHEN (OLD.source IN ('ingenium', 'import') OR OLD.imported_at IS NOT NULL) EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE TRIGGER "pid_validation_steps_no_delete" BEFORE DELETE ON "ingenium"."pid_validation_steps" FOR EACH ROW WHEN (OLD.source IN ('ingenium', 'import') OR OLD.imported_at IS NOT NULL) EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "ingenium"."stable_tag"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tag <> OLD.tag OR NEW.project_code <> OLD.project_code THEN
    RAISE EXCEPTION 'the tag of a P&ID never changes' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "ingenium"."stable_sheet"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.number <> OLD.number OR NEW.project_code <> OLD.project_code THEN
    RAISE EXCEPTION 'the number of a P&ID sheet never changes' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "pid_tags_stable_key" BEFORE UPDATE ON "ingenium"."pid_tags" FOR EACH ROW EXECUTE FUNCTION "ingenium"."stable_tag"();
--> statement-breakpoint
CREATE TRIGGER "pid_sheets_stable_key" BEFORE UPDATE ON "ingenium"."pid_sheets" FOR EACH ROW EXECUTE FUNCTION "ingenium"."stable_sheet"();
