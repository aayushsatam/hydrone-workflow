ALTER TABLE "workflow_nodes" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "workflow_nodes" ADD CONSTRAINT "workflow_nodes_parent_id_workflow_nodes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."workflow_nodes"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
-- Existing flows were stages in a row: each step now follows the first step of the stage before it.
UPDATE "workflow_nodes" n SET "parent_id" = (
  SELECT p."id" FROM "workflow_nodes" p
  WHERE p."project_id" = n."project_id" AND p."stage" = n."stage" - 1
  ORDER BY p."position", p."created_at" LIMIT 1
) WHERE n."stage" > 0;
