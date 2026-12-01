CREATE TABLE "ingenium"."assembly_links" (
	"parent_ref" text NOT NULL,
	"child_ref" text NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"position" integer NOT NULL,
	"note" text,
	"by_name" text NOT NULL,
	"row_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assembly_links_parent_ref_child_ref_pk" PRIMARY KEY("parent_ref","child_ref"),
	CONSTRAINT "assembly_links_self_check" CHECK ("ingenium"."assembly_links"."parent_ref" <> "ingenium"."assembly_links"."child_ref"),
	CONSTRAINT "assembly_links_quantity_check" CHECK ("ingenium"."assembly_links"."quantity" > 0),
	CONSTRAINT "assembly_links_position_check" CHECK ("ingenium"."assembly_links"."position" between 1 and 9999),
	CONSTRAINT "assembly_links_note_check" CHECK ("ingenium"."assembly_links"."note" is null or btrim("ingenium"."assembly_links"."note") <> ''),
	CONSTRAINT "assembly_links_by_check" CHECK (btrim("ingenium"."assembly_links"."by_name") <> ''),
	CONSTRAINT "assembly_links_version_check" CHECK ("ingenium"."assembly_links"."row_version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "ingenium"."ecr_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_id" text NOT NULL,
	"part_ref" text NOT NULL,
	"project_code" text,
	"reason" text NOT NULL,
	"description" text,
	"requested_by_name" text NOT NULL,
	"requested_by_user_id" uuid,
	"state" text NOT NULL,
	"ecr_number" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ecr_requests_external_id_unique" UNIQUE("external_id"),
	CONSTRAINT "ecr_requests_external_check" CHECK ("ingenium"."ecr_requests"."external_id" ~ '^[A-Za-z0-9._-]{1,100}$'),
	CONSTRAINT "ecr_requests_project_check" CHECK ("ingenium"."ecr_requests"."project_code" is null or "ingenium"."ecr_requests"."project_code" ~ '^[A-Z]{3}-[0-9]{3}$'),
	CONSTRAINT "ecr_requests_reason_check" CHECK (btrim("ingenium"."ecr_requests"."reason") <> '' and length("ingenium"."ecr_requests"."reason") <= 2000),
	CONSTRAINT "ecr_requests_description_check" CHECK ("ingenium"."ecr_requests"."description" is null or (btrim("ingenium"."ecr_requests"."description") <> '' and length("ingenium"."ecr_requests"."description") <= 4000)),
	CONSTRAINT "ecr_requests_by_check" CHECK (btrim("ingenium"."ecr_requests"."requested_by_name") <> ''),
	CONSTRAINT "ecr_requests_state_check" CHECK ("ingenium"."ecr_requests"."state" in ('queued', 'sent', 'simulated')),
	CONSTRAINT "ecr_requests_number_check" CHECK (("ingenium"."ecr_requests"."ecr_number" is null) = ("ingenium"."ecr_requests"."state" = 'queued') and ("ingenium"."ecr_requests"."ecr_number" is null or "ingenium"."ecr_requests"."ecr_number" ~ '^ECR-[0-9]{4}-[0-9]{3,5}$')),
	CONSTRAINT "ecr_requests_attempts_check" CHECK ("ingenium"."ecr_requests"."attempts" >= 0),
	CONSTRAINT "ecr_requests_error_check" CHECK ("ingenium"."ecr_requests"."last_error" is null or btrim("ingenium"."ecr_requests"."last_error") <> ''),
	CONSTRAINT "ecr_requests_sent_check" CHECK (("ingenium"."ecr_requests"."sent_at" is null) = ("ingenium"."ecr_requests"."state" = 'queued'))
);
--> statement-breakpoint
CREATE TABLE "ingenium"."equipment_mirror" (
	"project_code" text NOT NULL,
	"ref" text NOT NULL,
	"machine_type_code" text,
	"quantity" integer NOT NULL,
	"label" text,
	"position" integer NOT NULL,
	"catalogue_code" text,
	"source" text NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	CONSTRAINT "equipment_mirror_project_code_ref_pk" PRIMARY KEY("project_code","ref"),
	CONSTRAINT "equipment_mirror_project_check" CHECK ("ingenium"."equipment_mirror"."project_code" ~ '^[A-Z]{3}-[0-9]{3}$'),
	CONSTRAINT "equipment_mirror_ref_check" CHECK ("ingenium"."equipment_mirror"."ref" ~ '^EQ-[0-9]{2,3}$'),
	CONSTRAINT "equipment_mirror_type_check" CHECK ("ingenium"."equipment_mirror"."machine_type_code" is null or btrim("ingenium"."equipment_mirror"."machine_type_code") <> ''),
	CONSTRAINT "equipment_mirror_quantity_check" CHECK ("ingenium"."equipment_mirror"."quantity" between 1 and 999),
	CONSTRAINT "equipment_mirror_label_check" CHECK ("ingenium"."equipment_mirror"."label" is null or btrim("ingenium"."equipment_mirror"."label") <> ''),
	CONSTRAINT "equipment_mirror_position_check" CHECK ("ingenium"."equipment_mirror"."position" between 0 and 999),
	CONSTRAINT "equipment_mirror_catalogue_check" CHECK ("ingenium"."equipment_mirror"."catalogue_code" is null or "ingenium"."equipment_mirror"."catalogue_code" ~ '^[A-Z][A-Z0-9]{0,7}(-[A-Z0-9]{1,8}){0,3}$'),
	CONSTRAINT "equipment_mirror_source_check" CHECK ("ingenium"."equipment_mirror"."source" in ('keystone', 'simulation'))
);
--> statement-breakpoint
CREATE TABLE "ingenium"."part_equivalents" (
	"part_ref" text NOT NULL,
	"equivalent_ref" text NOT NULL,
	"kind" text NOT NULL,
	"note" text,
	"by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "part_equivalents_part_ref_equivalent_ref_pk" PRIMARY KEY("part_ref","equivalent_ref"),
	CONSTRAINT "part_equivalents_kind_check" CHECK ("ingenium"."part_equivalents"."kind" in ('equivalent', 'replacement')),
	CONSTRAINT "part_equivalents_self_check" CHECK ("ingenium"."part_equivalents"."part_ref" <> "ingenium"."part_equivalents"."equivalent_ref"),
	CONSTRAINT "part_equivalents_note_check" CHECK ("ingenium"."part_equivalents"."note" is null or btrim("ingenium"."part_equivalents"."note") <> ''),
	CONSTRAINT "part_equivalents_by_check" CHECK (btrim("ingenium"."part_equivalents"."by_name") <> '')
);
--> statement-breakpoint
CREATE TABLE "ingenium"."part_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"part_ref" text NOT NULL,
	"revision" text,
	"status" text NOT NULL,
	"change" text NOT NULL,
	"by_name" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "part_revisions_revision_check" CHECK ("ingenium"."part_revisions"."revision" is null or "ingenium"."part_revisions"."revision" ~ '^[A-Z0-9]{1,3}$'),
	CONSTRAINT "part_revisions_status_check" CHECK ("ingenium"."part_revisions"."status" in ('validated', 'not_validated', 'outdated', 'obsolete')),
	CONSTRAINT "part_revisions_change_check" CHECK (btrim("ingenium"."part_revisions"."change") <> ''),
	CONSTRAINT "part_revisions_by_check" CHECK (btrim("ingenium"."part_revisions"."by_name") <> '')
);
--> statement-breakpoint
CREATE TABLE "ingenium"."parts" (
	"ref" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"revision" text,
	"status" text NOT NULL,
	"part_type" text NOT NULL,
	"make_buy" text NOT NULL,
	"unit" text DEFAULT 'pc' NOT NULL,
	"family" text,
	"hs_code" text,
	"hs_not_applicable" boolean DEFAULT false NOT NULL,
	"export_restriction" text,
	"export_reviewed" boolean DEFAULT false NOT NULL,
	"manufacturer_name" text,
	"manufacturer_ref" text,
	"lead_weeks" integer,
	"wear_spare" text,
	"material" text,
	"mass_kg" numeric(12, 3),
	"technical_note" text,
	"validated_at" timestamp with time zone,
	"validated_by_name" text,
	"retired_by_eco" text,
	"created_by_name" text,
	"created_by_email" text,
	"source" text NOT NULL,
	"keystone_id" text,
	"imported_at" timestamp with time zone,
	"synced_at" timestamp with time zone,
	"row_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parts_ref_check" CHECK ("ingenium"."parts"."ref" ~ '^[A-Z][A-Z0-9]{0,5}(-[A-Z0-9]{1,8}){1,4}$'),
	CONSTRAINT "parts_name_check" CHECK (btrim("ingenium"."parts"."name") <> ''),
	CONSTRAINT "parts_revision_check" CHECK ("ingenium"."parts"."revision" is null or "ingenium"."parts"."revision" ~ '^[A-Z0-9]{1,3}$'),
	CONSTRAINT "parts_status_check" CHECK ("ingenium"."parts"."status" in ('validated', 'not_validated', 'outdated', 'obsolete')),
	CONSTRAINT "parts_type_check" CHECK ("ingenium"."parts"."part_type" in ('structural', 'heavy_equipment', 'electrical', 'hvac', 'fire_safety', 'architectural', 'medical', 'mechanical', 'electronics', 'it_hardware', 'assembly', 'consumable', 'software')),
	CONSTRAINT "parts_make_buy_check" CHECK ("ingenium"."parts"."make_buy" in ('manufactured', 'purchased')),
	CONSTRAINT "parts_unit_check" CHECK ("ingenium"."parts"."unit" in ('pc', 'm', 'kg', 'set')),
	CONSTRAINT "parts_family_check" CHECK ("ingenium"."parts"."family" is null or "ingenium"."parts"."family" ~ '^[a-z][a-z0-9_-]{1,29}$'),
	CONSTRAINT "parts_hs_check" CHECK ("ingenium"."parts"."hs_code" is null or "ingenium"."parts"."hs_code" ~ '^[0-9]{4}(\.?[0-9]{2}){0,3}$'),
	CONSTRAINT "parts_hs_na_check" CHECK (not ("ingenium"."parts"."hs_not_applicable" and "ingenium"."parts"."hs_code" is not null)),
	CONSTRAINT "parts_export_check" CHECK ("ingenium"."parts"."export_restriction" is null or btrim("ingenium"."parts"."export_restriction") <> ''),
	CONSTRAINT "parts_manufacturer_check" CHECK (("ingenium"."parts"."manufacturer_name" is null or btrim("ingenium"."parts"."manufacturer_name") <> '') and ("ingenium"."parts"."manufacturer_ref" is null or btrim("ingenium"."parts"."manufacturer_ref") <> '')),
	CONSTRAINT "parts_lead_check" CHECK ("ingenium"."parts"."lead_weeks" is null or "ingenium"."parts"."lead_weeks" between 0 and 520),
	CONSTRAINT "parts_wear_spare_check" CHECK ("ingenium"."parts"."wear_spare" is null or "ingenium"."parts"."wear_spare" in ('PU', 'PR')),
	CONSTRAINT "parts_material_check" CHECK ("ingenium"."parts"."material" is null or btrim("ingenium"."parts"."material") <> ''),
	CONSTRAINT "parts_mass_check" CHECK ("ingenium"."parts"."mass_kg" is null or "ingenium"."parts"."mass_kg" >= 0),
	CONSTRAINT "parts_note_check" CHECK ("ingenium"."parts"."technical_note" is null or btrim("ingenium"."parts"."technical_note") <> ''),
	CONSTRAINT "parts_validated_check" CHECK (("ingenium"."parts"."validated_at" is null) = ("ingenium"."parts"."validated_by_name" is null) and ("ingenium"."parts"."validated_at" is null or "ingenium"."parts"."status" <> 'not_validated')),
	CONSTRAINT "parts_eco_check" CHECK ("ingenium"."parts"."retired_by_eco" is null or ("ingenium"."parts"."retired_by_eco" ~ '^ECO-[0-9]{4}-[0-9]{3,5}$' and "ingenium"."parts"."status" in ('outdated', 'obsolete'))),
	CONSTRAINT "parts_by_check" CHECK ("ingenium"."parts"."created_by_name" is null or btrim("ingenium"."parts"."created_by_name") <> ''),
	CONSTRAINT "parts_by_email_check" CHECK ("ingenium"."parts"."created_by_email" is null or ("ingenium"."parts"."created_by_email" ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and "ingenium"."parts"."created_by_email" = lower("ingenium"."parts"."created_by_email"))),
	CONSTRAINT "parts_source_check" CHECK ("ingenium"."parts"."source" in ('keystone', 'simulation', 'ingenium')),
	CONSTRAINT "parts_version_check" CHECK ("ingenium"."parts"."row_version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "ingenium"."bom_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"revision_id" uuid NOT NULL,
	"part_ref" text NOT NULL,
	"parent_ref" text,
	"quantity" numeric(12, 3) NOT NULL,
	"scope" text NOT NULL,
	"activity_code" text,
	"note" text,
	"position" integer NOT NULL,
	"origin" text NOT NULL,
	"keystone_id" text,
	"row_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bom_lines_part_check" CHECK ("ingenium"."bom_lines"."part_ref" ~ '^[A-Z][A-Z0-9]{0,5}(-[A-Z0-9]{1,8}){1,4}$'),
	CONSTRAINT "bom_lines_parent_check" CHECK ("ingenium"."bom_lines"."parent_ref" is null or ("ingenium"."bom_lines"."parent_ref" ~ '^[A-Z][A-Z0-9]{0,5}(-[A-Z0-9]{1,8}){1,4}$' and "ingenium"."bom_lines"."parent_ref" <> "ingenium"."bom_lines"."part_ref")),
	CONSTRAINT "bom_lines_quantity_check" CHECK ("ingenium"."bom_lines"."quantity" > 0 and "ingenium"."bom_lines"."quantity" <= 1000000),
	CONSTRAINT "bom_lines_scope_check" CHECK ("ingenium"."bom_lines"."scope" in ('engineering', 'overlay', 'client')),
	CONSTRAINT "bom_lines_activity_check" CHECK ("ingenium"."bom_lines"."activity_code" is null or "ingenium"."bom_lines"."activity_code" ~ '^[A-Z0-9][A-Z0-9._-]{0,19}$'),
	CONSTRAINT "bom_lines_note_check" CHECK ("ingenium"."bom_lines"."note" is null or btrim("ingenium"."bom_lines"."note") <> ''),
	CONSTRAINT "bom_lines_position_check" CHECK ("ingenium"."bom_lines"."position" between 1 and 99999),
	CONSTRAINT "bom_lines_origin_check" CHECK ("ingenium"."bom_lines"."origin" in ('sold', 'engineering', 'keystone')),
	CONSTRAINT "bom_lines_version_check" CHECK ("ingenium"."bom_lines"."row_version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "ingenium"."bom_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_code" text NOT NULL,
	"equipment_ref" text,
	"revision" text NOT NULL,
	"state" text NOT NULL,
	"seeded_from" text,
	"seeded_version" integer,
	"released_at" timestamp with time zone,
	"released_by_name" text,
	"note" text,
	"source" text NOT NULL,
	"keystone_id" text,
	"imported_at" timestamp with time zone,
	"row_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bom_revisions_project_check" CHECK ("ingenium"."bom_revisions"."project_code" ~ '^[A-Z]{3}-[0-9]{3}$'),
	CONSTRAINT "bom_revisions_equipment_check" CHECK ("ingenium"."bom_revisions"."equipment_ref" is null or "ingenium"."bom_revisions"."equipment_ref" ~ '^EQ-[0-9]{2,3}$'),
	CONSTRAINT "bom_revisions_revision_check" CHECK ("ingenium"."bom_revisions"."revision" ~ '^[A-Z0-9]{1,3}$'),
	CONSTRAINT "bom_revisions_state_check" CHECK ("ingenium"."bom_revisions"."state" in ('working', 'released', 'superseded')),
	CONSTRAINT "bom_revisions_seeded_check" CHECK (("ingenium"."bom_revisions"."seeded_from" is null) = ("ingenium"."bom_revisions"."seeded_version" is null) and ("ingenium"."bom_revisions"."seeded_from" is null or (btrim("ingenium"."bom_revisions"."seeded_from") <> '' and "ingenium"."bom_revisions"."seeded_version" >= 1))),
	CONSTRAINT "bom_revisions_released_check" CHECK (("ingenium"."bom_revisions"."released_at" is null) = ("ingenium"."bom_revisions"."released_by_name" is null) and (("ingenium"."bom_revisions"."released_at" is null) = ("ingenium"."bom_revisions"."state" = 'working'))),
	CONSTRAINT "bom_revisions_note_check" CHECK ("ingenium"."bom_revisions"."note" is null or btrim("ingenium"."bom_revisions"."note") <> ''),
	CONSTRAINT "bom_revisions_source_check" CHECK ("ingenium"."bom_revisions"."source" in ('keystone', 'simulation', 'ingenium')),
	CONSTRAINT "bom_revisions_version_check" CHECK ("ingenium"."bom_revisions"."row_version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "ingenium"."project_mirror" ADD COLUMN "stage" text;--> statement-breakpoint
ALTER TABLE "ingenium"."assembly_links" ADD CONSTRAINT "assembly_links_parent_ref_parts_ref_fk" FOREIGN KEY ("parent_ref") REFERENCES "ingenium"."parts"("ref") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingenium"."assembly_links" ADD CONSTRAINT "assembly_links_child_ref_parts_ref_fk" FOREIGN KEY ("child_ref") REFERENCES "ingenium"."parts"("ref") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingenium"."ecr_requests" ADD CONSTRAINT "ecr_requests_part_ref_parts_ref_fk" FOREIGN KEY ("part_ref") REFERENCES "ingenium"."parts"("ref") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingenium"."equipment_mirror" ADD CONSTRAINT "equipment_mirror_project_code_project_mirror_code_fk" FOREIGN KEY ("project_code") REFERENCES "ingenium"."project_mirror"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingenium"."part_equivalents" ADD CONSTRAINT "part_equivalents_part_ref_parts_ref_fk" FOREIGN KEY ("part_ref") REFERENCES "ingenium"."parts"("ref") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingenium"."part_equivalents" ADD CONSTRAINT "part_equivalents_equivalent_ref_parts_ref_fk" FOREIGN KEY ("equivalent_ref") REFERENCES "ingenium"."parts"("ref") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingenium"."part_revisions" ADD CONSTRAINT "part_revisions_part_ref_parts_ref_fk" FOREIGN KEY ("part_ref") REFERENCES "ingenium"."parts"("ref") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingenium"."bom_lines" ADD CONSTRAINT "bom_lines_revision_id_bom_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "ingenium"."bom_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assembly_links_child_idx" ON "ingenium"."assembly_links" USING btree ("child_ref");--> statement-breakpoint
CREATE INDEX "ecr_requests_part_idx" ON "ingenium"."ecr_requests" USING btree ("part_ref");--> statement-breakpoint
CREATE INDEX "part_revisions_part_idx" ON "ingenium"."part_revisions" USING btree ("part_ref","occurred_at");--> statement-breakpoint
CREATE INDEX "parts_status_idx" ON "ingenium"."parts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "bom_lines_revision_idx" ON "ingenium"."bom_lines" USING btree ("revision_id");--> statement-breakpoint
CREATE INDEX "bom_lines_part_idx" ON "ingenium"."bom_lines" USING btree ("part_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "bom_lines_key" ON "ingenium"."bom_lines" USING btree ("revision_id","part_ref",coalesce("parent_ref", ''));--> statement-breakpoint
CREATE INDEX "bom_revisions_project_idx" ON "ingenium"."bom_revisions" USING btree ("project_code","equipment_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "bom_revisions_key" ON "ingenium"."bom_revisions" USING btree ("project_code",coalesce("equipment_ref", ''),"revision");--> statement-breakpoint
CREATE UNIQUE INDEX "bom_revisions_one_working" ON "ingenium"."bom_revisions" USING btree ("project_code",coalesce("equipment_ref", '')) WHERE "ingenium"."bom_revisions"."state" = 'working';--> statement-breakpoint
ALTER TABLE "ingenium"."project_mirror" ADD CONSTRAINT "project_mirror_stage_check" CHECK ("ingenium"."project_mirror"."stage" is null or "ingenium"."project_mirror"."stage" ~ '^[a-z][a-z_]{1,39}$');