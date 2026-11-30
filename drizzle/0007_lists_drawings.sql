CREATE TABLE "ingenium"."column_mappings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tool_code" text NOT NULL,
	"source_column" text NOT NULL,
	"target_field" text NOT NULL,
	CONSTRAINT "column_mappings_field_unique" UNIQUE("tool_code","target_field"),
	CONSTRAINT "column_mappings_column_check" CHECK (btrim("ingenium"."column_mappings"."source_column") <> '' and length("ingenium"."column_mappings"."source_column") <= 120),
	CONSTRAINT "column_mappings_field_check" CHECK ("ingenium"."column_mappings"."target_field" in ('tag', 'name', 'item', 'description', 'type', 'line', 'loop', 'area', 'part', 'power', 'address', 'page', 'data_type', 'quantity', 'material', 'revision'))
);
--> statement-breakpoint
CREATE TABLE "ingenium"."eng_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_code" text NOT NULL,
	"discipline" text NOT NULL,
	"tool_code" text NOT NULL,
	"list_kind" text NOT NULL,
	"document_number" text NOT NULL,
	"revision" text NOT NULL,
	"file_name" text NOT NULL,
	"status" text NOT NULL,
	"rows" jsonb NOT NULL,
	"refusals" jsonb NOT NULL,
	"mapping" jsonb NOT NULL,
	"unmapped" text[] NOT NULL,
	"counts" jsonb,
	"frozen" boolean,
	"consumers" text[],
	"opened_checks" text[],
	"staged_at" timestamp with time zone NOT NULL,
	"staged_by_name" text NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by_name" text,
	CONSTRAINT "eng_imports_project_check" CHECK ("ingenium"."eng_imports"."project_code" ~ '^[A-Z]{3}-[0-9]{3}$'),
	CONSTRAINT "eng_imports_discipline_check" CHECK ("ingenium"."eng_imports"."discipline" in ('process', 'mechanical', 'electrical', 'automation')),
	CONSTRAINT "eng_imports_kind_check" CHECK ("ingenium"."eng_imports"."list_kind" in ('instrument_list', 'device_list', 'plc_tags', 'bom')),
	CONSTRAINT "eng_imports_number_check" CHECK ("ingenium"."eng_imports"."document_number" ~ '^[A-Z][A-Z0-9]{1,5}(-[A-Z0-9]{2,8}){1,3}$'),
	CONSTRAINT "eng_imports_revision_check" CHECK ("ingenium"."eng_imports"."revision" ~ '^[A-Z0-9]{1,3}$'),
	CONSTRAINT "eng_imports_file_check" CHECK (btrim("ingenium"."eng_imports"."file_name") <> '' and length("ingenium"."eng_imports"."file_name") <= 200),
	CONSTRAINT "eng_imports_status_check" CHECK ("ingenium"."eng_imports"."status" in ('staged', 'applied', 'discarded')),
	CONSTRAINT "eng_imports_staged_by_check" CHECK (btrim("ingenium"."eng_imports"."staged_by_name") <> ''),
	CONSTRAINT "eng_imports_closed_check" CHECK (("ingenium"."eng_imports"."status" = 'staged') = ("ingenium"."eng_imports"."closed_at" is null) and ("ingenium"."eng_imports"."closed_at" is null) = ("ingenium"."eng_imports"."closed_by_name" is null)),
	CONSTRAINT "eng_imports_applied_check" CHECK (("ingenium"."eng_imports"."status" = 'applied') = ("ingenium"."eng_imports"."counts" is not null) and ("ingenium"."eng_imports"."status" = 'applied') = ("ingenium"."eng_imports"."frozen" is not null)
    and ("ingenium"."eng_imports"."status" = 'applied') = ("ingenium"."eng_imports"."consumers" is not null) and ("ingenium"."eng_imports"."status" = 'applied') = ("ingenium"."eng_imports"."opened_checks" is not null)),
	CONSTRAINT "eng_imports_consumers_check" CHECK ("ingenium"."eng_imports"."consumers" is null or "ingenium"."eng_imports"."consumers" <@ array['process', 'mechanical', 'electrical', 'automation']::text[])
);
--> statement-breakpoint
CREATE TABLE "ingenium"."import_tools" (
	"code" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"discipline" text NOT NULL,
	"list_kind" text NOT NULL,
	"format" text NOT NULL,
	"xml_element" text,
	"position" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_tools_code_check" CHECK ("ingenium"."import_tools"."code" ~ '^[a-z][a-z0-9-]{1,39}$'),
	CONSTRAINT "import_tools_label_check" CHECK (btrim("ingenium"."import_tools"."label") <> ''),
	CONSTRAINT "import_tools_discipline_check" CHECK ("ingenium"."import_tools"."discipline" in ('process', 'mechanical', 'electrical', 'automation')),
	CONSTRAINT "import_tools_kind_check" CHECK ("ingenium"."import_tools"."list_kind" in ('instrument_list', 'device_list', 'plc_tags', 'bom')),
	CONSTRAINT "import_tools_format_check" CHECK ("ingenium"."import_tools"."format" in ('csv', 'xml')),
	CONSTRAINT "import_tools_xml_check" CHECK (("ingenium"."import_tools"."format" = 'xml') = ("ingenium"."import_tools"."xml_element" is not null) and ("ingenium"."import_tools"."xml_element" is null or "ingenium"."import_tools"."xml_element" ~ '^[A-Za-z_][A-Za-z0-9_.-]{0,63}$')),
	CONSTRAINT "import_tools_position_check" CHECK ("ingenium"."import_tools"."position" between 1 and 999)
);
--> statement-breakpoint
CREATE TABLE "ingenium"."drawing_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"drawing_id" uuid NOT NULL,
	"revision" text NOT NULL,
	"state" text NOT NULL,
	"checked_in_on" date,
	"eco_number" text,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "drawing_revisions_revision_check" CHECK ("ingenium"."drawing_revisions"."revision" ~ '^[A-Z0-9]{1,3}$'),
	CONSTRAINT "drawing_revisions_state_check" CHECK ("ingenium"."drawing_revisions"."state" in ('wip', 'under_review', 'released', 'obsolete')),
	CONSTRAINT "drawing_revisions_eco_check" CHECK ("ingenium"."drawing_revisions"."eco_number" is null or "ingenium"."drawing_revisions"."eco_number" ~ '^ECO-[0-9]{4}-[0-9]{3,4}$')
);
--> statement-breakpoint
CREATE TABLE "ingenium"."drawings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text NOT NULL,
	"title" text NOT NULL,
	"project_code" text,
	"part_ref" text,
	"revision" text NOT NULL,
	"state" text NOT NULL,
	"vault_path" text NOT NULL,
	"checked_in_by_name" text NOT NULL,
	"checked_in_on" date NOT NULL,
	"eco_number" text,
	"formats" text[] NOT NULL,
	"pdm_id" text,
	"in_vault" boolean DEFAULT true NOT NULL,
	"source" text NOT NULL,
	"keystone_id" text,
	"imported_at" timestamp with time zone,
	"synced_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "drawings_number_unique" UNIQUE("number"),
	CONSTRAINT "drawings_number_check" CHECK ("ingenium"."drawings"."number" ~ '^[A-Z][A-Z0-9]{1,5}(-[A-Z0-9]{2,8}){1,3}$'),
	CONSTRAINT "drawings_title_check" CHECK (btrim("ingenium"."drawings"."title") <> ''),
	CONSTRAINT "drawings_project_check" CHECK ("ingenium"."drawings"."project_code" is null or "ingenium"."drawings"."project_code" ~ '^[A-Z]{3}-[0-9]{3}$'),
	CONSTRAINT "drawings_part_check" CHECK ("ingenium"."drawings"."part_ref" is null or "ingenium"."drawings"."part_ref" ~ '^[A-Z][A-Z0-9]{0,5}(-[A-Z0-9]{1,8}){1,4}$'),
	CONSTRAINT "drawings_revision_check" CHECK ("ingenium"."drawings"."revision" ~ '^[A-Z0-9]{1,3}$'),
	CONSTRAINT "drawings_state_check" CHECK ("ingenium"."drawings"."state" in ('wip', 'under_review', 'released', 'obsolete')),
	CONSTRAINT "drawings_path_check" CHECK (btrim("ingenium"."drawings"."vault_path") <> ''),
	CONSTRAINT "drawings_by_check" CHECK (btrim("ingenium"."drawings"."checked_in_by_name") <> ''),
	CONSTRAINT "drawings_eco_check" CHECK ("ingenium"."drawings"."eco_number" is null or "ingenium"."drawings"."eco_number" ~ '^ECO-[0-9]{4}-[0-9]{3,4}$'),
	CONSTRAINT "drawings_formats_check" CHECK ("ingenium"."drawings"."formats" <@ array['SLDDRW', 'SLDPRT', 'SLDASM', 'PDF', 'DXF', 'DWG', 'STEP']::text[]),
	CONSTRAINT "drawings_pdm_id_check" CHECK ("ingenium"."drawings"."pdm_id" is null or "ingenium"."drawings"."pdm_id" ~ '^[A-Za-z0-9][A-Za-z0-9:._-]{0,63}$'),
	CONSTRAINT "drawings_source_check" CHECK ("ingenium"."drawings"."source" in ('keystone', 'simulation', 'pdm', 'pdm_simulation'))
);
--> statement-breakpoint
CREATE TABLE "ingenium"."pdm_syncs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mode" text NOT NULL,
	"outcome" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone NOT NULL,
	"drawings_in_vault" integer NOT NULL,
	"created" integer NOT NULL,
	"updated" integer NOT NULL,
	"absent" integer NOT NULL,
	"message" text,
	"requested_by_name" text,
	"requested_by_user_id" uuid,
	CONSTRAINT "pdm_syncs_mode_check" CHECK ("ingenium"."pdm_syncs"."mode" in ('simulation')),
	CONSTRAINT "pdm_syncs_outcome_check" CHECK ("ingenium"."pdm_syncs"."outcome" in ('ok', 'unavailable')),
	CONSTRAINT "pdm_syncs_counts_check" CHECK ("ingenium"."pdm_syncs"."drawings_in_vault" >= 0 and "ingenium"."pdm_syncs"."created" >= 0 and "ingenium"."pdm_syncs"."updated" >= 0 and "ingenium"."pdm_syncs"."absent" >= 0),
	CONSTRAINT "pdm_syncs_finished_check" CHECK ("ingenium"."pdm_syncs"."finished_at" >= "ingenium"."pdm_syncs"."started_at"),
	CONSTRAINT "pdm_syncs_message_check" CHECK ("ingenium"."pdm_syncs"."message" is null or btrim("ingenium"."pdm_syncs"."message") <> ''),
	CONSTRAINT "pdm_syncs_by_check" CHECK ("ingenium"."pdm_syncs"."requested_by_name" is null or btrim("ingenium"."pdm_syncs"."requested_by_name") <> '')
);
--> statement-breakpoint
ALTER TABLE "ingenium"."register_changes" DROP CONSTRAINT "register_changes_kind_check";--> statement-breakpoint
ALTER TABLE "ingenium"."disciplines" ADD COLUMN "lead_role" text;--> statement-breakpoint
ALTER TABLE "ingenium"."disciplines" ADD COLUMN "engineers" integer;--> statement-breakpoint
ALTER TABLE "ingenium"."disciplines" ADD COLUMN "designers" integer;--> statement-breakpoint
ALTER TABLE "ingenium"."disciplines" ADD COLUMN "tools" text[];--> statement-breakpoint
ALTER TABLE "ingenium"."column_mappings" ADD CONSTRAINT "column_mappings_tool_code_import_tools_code_fk" FOREIGN KEY ("tool_code") REFERENCES "ingenium"."import_tools"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingenium"."eng_imports" ADD CONSTRAINT "eng_imports_tool_code_import_tools_code_fk" FOREIGN KEY ("tool_code") REFERENCES "ingenium"."import_tools"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingenium"."drawing_revisions" ADD CONSTRAINT "drawing_revisions_drawing_id_drawings_id_fk" FOREIGN KEY ("drawing_id") REFERENCES "ingenium"."drawings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eng_imports_project_idx" ON "ingenium"."eng_imports" USING btree ("project_code","document_number","staged_at");--> statement-breakpoint
CREATE INDEX "drawing_revisions_drawing_idx" ON "ingenium"."drawing_revisions" USING btree ("drawing_id","recorded_at");--> statement-breakpoint
CREATE INDEX "drawings_project_idx" ON "ingenium"."drawings" USING btree ("project_code");--> statement-breakpoint
CREATE INDEX "pdm_syncs_started_idx" ON "ingenium"."pdm_syncs" USING btree ("started_at");--> statement-breakpoint
ALTER TABLE "ingenium"."disciplines" ADD CONSTRAINT "disciplines_lead_check" CHECK ("ingenium"."disciplines"."lead_role" is null or btrim("ingenium"."disciplines"."lead_role") <> '');--> statement-breakpoint
ALTER TABLE "ingenium"."disciplines" ADD CONSTRAINT "disciplines_headcount_check" CHECK (("ingenium"."disciplines"."engineers" is null or "ingenium"."disciplines"."engineers" between 0 and 999) and ("ingenium"."disciplines"."designers" is null or "ingenium"."disciplines"."designers" between 0 and 999));--> statement-breakpoint
ALTER TABLE "ingenium"."register_changes" ADD CONSTRAINT "register_changes_kind_check" CHECK ("ingenium"."register_changes"."kind" in ('note', 'deliverable_frozen', 'deliverable_proposed', 'deliverable_released', 'deliverable_revised', 'deliverable_obsolete', 'input_confirmed', 'output_generated', 'list_imported'));