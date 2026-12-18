ALTER TABLE "workflow_nodes" ADD COLUMN "delayed_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "workflow_nodes" ADD COLUMN "delay_reason" text DEFAULT '' NOT NULL;