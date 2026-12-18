-- Supabase exposes public tables through its REST API. With row-level security
-- on and no policies, the public `anon` and `authenticated` keys can read nothing.
-- This server connects as the database owner, which is not affected.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "projects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "signatures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "action_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meeting_minutes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meeting_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "weekly_checkins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assignments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "work_meetings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "outbox_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "relay_status" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reminder_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

-- Locked minutes never change: only `addenda` (appended corrections) and
-- `action_items` (links filled in after creation) may be updated.
CREATE FUNCTION meeting_minutes_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.content IS DISTINCT FROM OLD.content
    OR NEW.decisions IS DISTINCT FROM OLD.decisions
    OR NEW.written_by IS DISTINCT FROM OLD.written_by
    OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
    OR NEW.locked IS DISTINCT FROM OLD.locked
    OR NEW.meeting_id IS DISTINCT FROM OLD.meeting_id
    OR NEW.project_id IS DISTINCT FROM OLD.project_id THEN
    RAISE EXCEPTION 'Locked minutes cannot be changed';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER meeting_minutes_immutable_trg
  BEFORE UPDATE ON "meeting_minutes"
  FOR EACH ROW EXECUTE FUNCTION meeting_minutes_immutable();
