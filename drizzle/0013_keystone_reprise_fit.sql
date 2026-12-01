ALTER TABLE "ingenium"."drawings" DROP CONSTRAINT "drawings_number_check";--> statement-breakpoint
ALTER TABLE "ingenium"."transfer_runs" ADD COLUMN "gaps" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "ingenium"."ce_file_items" ADD COLUMN "keystone_deliverable" text;--> statement-breakpoint
ALTER TABLE "ingenium"."drawings" ADD CONSTRAINT "drawings_number_check" CHECK ("ingenium"."drawings"."number" ~ '^[A-Z][A-Z0-9]{1,5}(-[A-Z0-9]{1,8}){1,4}$');--> statement-breakpoint
ALTER TABLE "ingenium"."ce_file_items" ADD CONSTRAINT "ce_file_items_keystone_deliverable_check" CHECK ("ingenium"."ce_file_items"."keystone_deliverable" is null or "ingenium"."ce_file_items"."keystone_deliverable" ~ '^[A-Z0-9][A-Z0-9._/-]{0,39}$');