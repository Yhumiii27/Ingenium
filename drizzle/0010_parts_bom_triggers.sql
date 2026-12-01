-- Custom SQL migration file, put your code below! ---- Delivery 3. A part held by Ingenium (created here, or imported from Keystone at the switch-over) is never deleted and its
-- reference never changes; Keystone's mirror (before the switch-over) is rewritten by the connector.
CREATE TRIGGER "parts_no_delete" BEFORE DELETE ON "ingenium"."parts" FOR EACH ROW WHEN (OLD.source = 'ingenium' OR OLD.imported_at IS NOT NULL) EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "ingenium"."stable_part"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.ref <> OLD.ref THEN
    RAISE EXCEPTION 'the reference of a part never changes' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "parts_stable_key" BEFORE UPDATE ON "ingenium"."parts" FOR EACH ROW EXECUTE FUNCTION "ingenium"."stable_part"();
--> statement-breakpoint
-- The revision history of a part is append-only (Norma § 4).
CREATE TRIGGER "part_revisions_no_update_delete" BEFORE UPDATE OR DELETE ON "ingenium"."part_revisions" FOR EACH ROW EXECUTE FUNCTION "ingenium"."append_only"();
--> statement-breakpoint
CREATE TRIGGER "part_revisions_no_truncate" BEFORE TRUNCATE ON "ingenium"."part_revisions" FOR EACH STATEMENT EXECUTE FUNCTION "ingenium"."append_only"();
--> statement-breakpoint
-- A revision of a BOM held by Ingenium is never deleted. Once released it is frozen: only its passage from released to superseded
-- is allowed (docs/spec/04 § 1: a frozen revision is immutable).
CREATE TRIGGER "bom_revisions_no_delete" BEFORE DELETE ON "ingenium"."bom_revisions" FOR EACH ROW WHEN (OLD.source = 'ingenium' OR OLD.imported_at IS NOT NULL) EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "ingenium"."frozen_bom_revision"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state = 'working' THEN
    IF NEW.project_code <> OLD.project_code OR NEW.equipment_ref IS DISTINCT FROM OLD.equipment_ref OR NEW.revision <> OLD.revision THEN
      RAISE EXCEPTION 'the project, equipment and revision of a BOM revision never change' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.state = 'released' AND NEW.state = 'superseded'
     AND (NEW.project_code, NEW.equipment_ref, NEW.revision, NEW.released_at, NEW.released_by_name, NEW.note, NEW.seeded_from, NEW.seeded_version)
         IS NOT DISTINCT FROM (OLD.project_code, OLD.equipment_ref, OLD.revision, OLD.released_at, OLD.released_by_name, OLD.note, OLD.seeded_from, OLD.seeded_version) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'BOM revision % is %: it is frozen', OLD.revision, OLD.state USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "bom_revisions_frozen" BEFORE UPDATE ON "ingenium"."bom_revisions" FOR EACH ROW EXECUTE FUNCTION "ingenium"."frozen_bom_revision"();
--> statement-breakpoint
-- The lines of a released or superseded revision never change: no line is added to it, changed or removed.
CREATE OR REPLACE FUNCTION "ingenium"."frozen_bom_lines"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  rev_id uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.revision_id ELSE NEW.revision_id END;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.revision_id <> OLD.revision_id THEN
    RAISE EXCEPTION 'a BOM line never moves to another revision' USING ERRCODE = 'restrict_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM "ingenium"."bom_revisions" r WHERE r.id = rev_id AND r.state <> 'working') THEN
    RAISE EXCEPTION 'the lines of a released BOM revision never change' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "bom_lines_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "ingenium"."bom_lines" FOR EACH ROW EXECUTE FUNCTION "ingenium"."frozen_bom_lines"();
--> statement-breakpoint
-- A change request to Vigie is never deleted; once Vigie (or the simulation) gave its number it never changes again.
CREATE OR REPLACE FUNCTION "ingenium"."closed_ecr_request"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'a change request is never deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.state <> 'queued' OR NEW.external_id <> OLD.external_id OR NEW.part_ref <> OLD.part_ref OR NEW.reason <> OLD.reason THEN
    RAISE EXCEPTION 'change request %: it never changes once sent', OLD.external_id USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "ecr_requests_closed" BEFORE UPDATE OR DELETE ON "ingenium"."ecr_requests" FOR EACH ROW EXECUTE FUNCTION "ingenium"."closed_ecr_request"();
--> statement-breakpoint
CREATE TRIGGER "ecr_requests_no_truncate" BEFORE TRUNCATE ON "ingenium"."ecr_requests" FOR EACH STATEMENT EXECUTE FUNCTION "ingenium"."append_only"();
