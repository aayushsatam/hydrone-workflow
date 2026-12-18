// Read-only: the workflow app lists the projects you are on and opens one.
// Creating and editing projects stays in the Hydrone Project Tracker.
const { Router } = require('express');
const { and, desc, eq, inArray } = require('drizzle-orm');
const { db, t, withIds, first } = require('../db');
const { findProject } = require('../services/projectStore');
const { requireAuth, requireProjectRole } = require('../middleware/auth');

const router = Router();
router.use(requireAuth);

const ROLES = ['lead', 'member', 'approver'];
const canView = requireProjectRole(ROLES, { adminCanView: true });

// Only what the workflow screen needs.
const brief = (p) => ({
  _id: p.id,
  title: p.title,
  deadline: p.deadline,
  status: p.status,
  timezone: p.timezone,
});

router.get('/', async (req, res) => {
  let query = db.select().from(t.projects);
  if (req.user.globalRole !== 'admin') {
    const mine = await db
      .select({ projectId: t.projectMembers.projectId })
      .from(t.projectMembers)
      .where(eq(t.projectMembers.userId, req.user.id));
    if (!mine.length) return res.json({ projects: [] });
    query = query.where(
      inArray(
        t.projects.id,
        mine.map((m) => m.projectId),
      ),
    );
  }
  const projects = withIds(await query.orderBy(desc(t.projects.createdAt)));
  res.json({ projects: projects.map(brief) });
});

router.get('/:projectId', canView, async (req, res) => {
  const project = await findProject(req.params.projectId);
  const membership =
    req.membership ??
    first(
      await db
        .select()
        .from(t.projectMembers)
        .where(
          and(
            eq(t.projectMembers.projectId, project.id),
            eq(t.projectMembers.userId, req.user.id),
          ),
        ),
    );
  res.json({ project: brief(project), myRole: membership?.projectRole ?? null });
});

module.exports = router;
module.exports.canView = canView;
