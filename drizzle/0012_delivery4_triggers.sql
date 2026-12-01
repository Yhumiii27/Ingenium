-- Custom SQL migration file, put your code below! ---- Delivery 4. A row of the pack, the interfaces or the CE file held by Ingenium (source ingenium, or imported from Keystone at
-- the switch-over) is never deleted; Keystone's mirror (before the switch-over) is rewritten by the connector. The design reviews
-- are Ingenium's only: never deleted (cancelled with a reason). An interface keeps its number, a review and a finding theirs.
CREATE TRIGGER "pack_templates_no_delete" BEFORE DELETE ON "ingenium"."pack_templates" FOR EACH ROW WHEN (OLD.source = 'ingenium' OR OLD.imported_at IS NOT NULL) EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE TRIGGER "pack_equipments_no_delete" BEFORE DELETE ON "ingenium"."pack_equipments" FOR EACH ROW WHEN (OLD.source = 'ingenium' OR OLD.imported_at IS NOT NULL) EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE TRIGGER "pack_document_types_no_delete" BEFORE DELETE ON "ingenium"."pack_document_types" FOR EACH ROW WHEN (OLD.source = 'ingenium') EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE TRIGGER "interfaces_no_delete" BEFORE DELETE ON "ingenium"."interfaces" FOR EACH ROW WHEN (OLD.source = 'ingenium' OR OLD.imported_at IS NOT NULL) EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE TRIGGER "ce_files_no_delete" BEFORE DELETE ON "ingenium"."ce_files" FOR EACH ROW WHEN (OLD.source = 'ingenium' OR OLD.imported_at IS NOT NULL) EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE TRIGGER "ce_requirements_no_delete" BEFORE DELETE ON "ingenium"."ce_requirements" FOR EACH ROW EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE TRIGGER "design_reviews_no_delete" BEFORE DELETE ON "ingenium"."design_reviews" FOR EACH ROW EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE TRIGGER "review_findings_no_delete" BEFORE DELETE ON "ingenium"."review_findings" FOR EACH ROW EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE TRIGGER "review_participants_no_delete" BEFORE DELETE ON "ingenium"."review_participants" FOR EACH ROW EXECUTE FUNCTION "ingenium"."no_delete_held"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "ingenium"."stable_number"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.number <> OLD.number OR NEW.project_code <> OLD.project_code THEN
    RAISE EXCEPTION 'the number of % never changes', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "interfaces_stable_key" BEFORE UPDATE ON "ingenium"."interfaces" FOR EACH ROW EXECUTE FUNCTION "ingenium"."stable_number"();
--> statement-breakpoint
CREATE TRIGGER "design_reviews_stable_key" BEFORE UPDATE ON "ingenium"."design_reviews" FOR EACH ROW EXECUTE FUNCTION "ingenium"."stable_number"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "ingenium"."stable_finding"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.number <> OLD.number OR NEW.review_id <> OLD.review_id OR NEW.text <> OLD.text THEN
    RAISE EXCEPTION 'a finding keeps its number and its text' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status <> 'open' THEN
    RAISE EXCEPTION 'finding % is closed: it never changes again', OLD.number USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "review_findings_stable" BEFORE UPDATE ON "ingenium"."review_findings" FOR EACH ROW EXECUTE FUNCTION "ingenium"."stable_finding"();
--> statement-breakpoint
-- An open point of an interface keeps its text; once answered and closed it never changes; it is never deleted, except with an
-- interface of Keystone's mirror (before the switch-over).
CREATE OR REPLACE FUNCTION "ingenium"."interface_point_history"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM "ingenium"."interfaces" i WHERE i.id = OLD.interface_id AND (i.source = 'ingenium' OR i.imported_at IS NOT NULL)) THEN
      RAISE EXCEPTION 'an open point of an interface held by Ingenium is never deleted' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.text <> OLD.text OR NEW.interface_id <> OLD.interface_id OR OLD.closed_on IS NOT NULL THEN
    RAISE EXCEPTION 'an open point keeps its text and never changes once closed' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "interface_points_history" BEFORE UPDATE OR DELETE ON "ingenium"."interface_points" FOR EACH ROW EXECUTE FUNCTION "ingenium"."interface_point_history"();
--> statement-breakpoint
CREATE TRIGGER "interface_points_no_truncate" BEFORE TRUNCATE ON "ingenium"."interface_points" FOR EACH STATEMENT EXECUTE FUNCTION "ingenium"."append_only"();
--> statement-breakpoint
-- The assessments of a CE file held by Ingenium are never deleted (a status changes; « not applicable » is a status).
CREATE OR REPLACE FUNCTION "ingenium"."ce_item_kept"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ingenium"."ce_files" f WHERE f.id = OLD.file_id AND (f.source = 'ingenium' OR f.imported_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'an assessment of a CE file held by Ingenium is never deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "ce_file_items_kept" BEFORE DELETE ON "ingenium"."ce_file_items" FOR EACH ROW EXECUTE FUNCTION "ingenium"."ce_item_kept"();
--> statement-breakpoint
-- The default lists of the CE file (Annex III and Annex IV headings by number and short title, EN source strings translated on
-- display; never the text of the Regulation), in every database, new or already seeded. To be validated by QHSE.
INSERT INTO "ingenium"."ce_requirements" ("kind", "code", "title", "position", "is_default") VALUES
  ('ehsr', '1.1', 'General remarks', 1, true),
  ('ehsr', '1.2', 'Control systems', 2, true),
  ('ehsr', '1.3', 'Protection against mechanical hazards', 3, true),
  ('ehsr', '1.4', 'Required characteristics of guards and protective devices', 4, true),
  ('ehsr', '1.5', 'Risks due to other hazards', 5, true),
  ('ehsr', '1.6', 'Maintenance', 6, true),
  ('ehsr', '1.7', 'Information', 7, true),
  ('ehsr', '2', 'Supplementary requirements for certain categories of machinery', 8, true),
  ('ehsr', '3', 'Mobility of machinery', 9, true),
  ('ehsr', '4', 'Lifting operations', 10, true),
  ('ehsr', '5', 'Machinery intended for underground work', 11, true),
  ('ehsr', '6', 'Machinery presenting particular hazards due to the lifting of persons', 12, true),
  ('techfile', 'description', 'General description of the machinery and its intended use', 13, true),
  ('techfile', 'risk_assessment', 'Risk assessment and protective measures', 14, true),
  ('techfile', 'drawings', 'Design and manufacturing drawings, calculation notes and circuit diagrams', 15, true),
  ('techfile', 'explanations', 'Descriptions and explanations of the drawings and of the operation', 16, true),
  ('techfile', 'standards', 'Harmonised standards and technical specifications applied', 17, true),
  ('techfile', 'tests', 'Test reports and results', 18, true),
  ('techfile', 'instructions', 'Instructions for use', 19, true),
  ('techfile', 'incorporated', 'Declarations of incorporated partly completed machinery and products', 20, true),
  ('techfile', 'declaration', 'Copy of the EU declaration of conformity', 21, true),
  ('techfile', 'series', 'Measures ensuring the conformity of series production', 22, true),
  ('techfile', 'software', 'Safety-related software (source code or programming logic)', 23, true)
ON CONFLICT DO NOTHING;
