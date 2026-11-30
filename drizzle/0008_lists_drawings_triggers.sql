-- Custom SQL migration file, put your code below! ---- Lot 2b-bis. An import of a discipline list is never deleted; once applied or discarded it never changes again, and a staged
-- import keeps the rows it was staged with (the journal of what was imported).
CREATE OR REPLACE FUNCTION "ingenium"."closed_list_import"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'an import of a list is never deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status <> 'staged' THEN
    RAISE EXCEPTION 'import % is %: it never changes again', OLD.id, OLD.status USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.rows IS DISTINCT FROM OLD.rows OR NEW.document_number <> OLD.document_number OR NEW.revision <> OLD.revision OR NEW.tool_code <> OLD.tool_code OR NEW.project_code <> OLD.project_code THEN
    RAISE EXCEPTION 'a staged import keeps its rows: stage a new one' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "eng_imports_closed" BEFORE UPDATE OR DELETE ON "ingenium"."eng_imports" FOR EACH ROW EXECUTE FUNCTION "ingenium"."closed_list_import"();
--> statement-breakpoint
CREATE TRIGGER "eng_imports_no_truncate" BEFORE TRUNCATE ON "ingenium"."eng_imports" FOR EACH STATEMENT EXECUTE FUNCTION "ingenium"."append_only"();
--> statement-breakpoint
-- Lot 2c. The journal of the vault synchronisations is append-only (Norma § 4).
CREATE TRIGGER "pdm_syncs_no_update_delete" BEFORE UPDATE OR DELETE ON "ingenium"."pdm_syncs" FOR EACH ROW EXECUTE FUNCTION "ingenium"."append_only"();
--> statement-breakpoint
CREATE TRIGGER "pdm_syncs_no_truncate" BEFORE TRUNCATE ON "ingenium"."pdm_syncs" FOR EACH STATEMENT EXECUTE FUNCTION "ingenium"."append_only"();
--> statement-breakpoint
-- A drawing held by Ingenium (from the PDM connector, or imported from Keystone at the switch-over) is never deleted, and its
-- number never changes; Keystone's mirror (before the switch-over) is rewritten by the connector.
CREATE TRIGGER "drawings_no_delete" BEFORE DELETE ON "ingenium"."drawings" FOR EACH ROW WHEN (OLD.source IN ('pdm', 'pdm_simulation') OR OLD.imported_at IS NOT NULL) EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "ingenium"."stable_drawing"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.number <> OLD.number THEN
    RAISE EXCEPTION 'the number of a drawing never changes' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "drawings_stable_key" BEFORE UPDATE ON "ingenium"."drawings" FOR EACH ROW EXECUTE FUNCTION "ingenium"."stable_drawing"();
--> statement-breakpoint
-- The revision history of a drawing never changes; it is deleted only with a drawing of Keystone's mirror (before the switch-over).
CREATE OR REPLACE FUNCTION "ingenium"."drawing_history"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'the revision history of a drawing never changes' USING ERRCODE = 'restrict_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM "ingenium"."drawings" d WHERE d.id = OLD.drawing_id AND (d.source IN ('pdm', 'pdm_simulation') OR d.imported_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'the revision history of a drawing held by Ingenium is never deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "drawing_revisions_history" BEFORE UPDATE OR DELETE ON "ingenium"."drawing_revisions" FOR EACH ROW EXECUTE FUNCTION "ingenium"."drawing_history"();
--> statement-breakpoint
CREATE TRIGGER "drawing_revisions_no_truncate" BEFORE TRUNCATE ON "ingenium"."drawing_revisions" FOR EACH STATEMENT EXECUTE FUNCTION "ingenium"."append_only"();
