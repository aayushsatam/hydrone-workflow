// A project's workflow: stages that run left to right, each holding one or more
// steps (one team, one job, one deadline). Steps in a stage run side by side.
const { z } = require('zod');
const { and, asc, eq } = require('drizzle-orm');
const { db, t, first, withIds, withId } = require('../db');
const { HttpError } = require('./http');
const { TEAMS } = require('./teams');
const { localDate, daysBetween, DAY_MS } = require('./dates');
const clock = require('./clock');
const { notify } = require('./notify');

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-31');
const taskText = z.string().trim().min(1).max(200);

const baseFields = {
  team: z.enum(TEAMS, 'Choose a team'),
  title: z.string().trim().min(1, 'Say what has to be done').max(160),
  details: z.string().trim().max(2000).default(''),
  tasks: z.array(taskText).max(20).default([]),
};

const createSchema = z.strictObject({
  ...baseFields,
  // "same": beside the last step, with its deadline. "new": a later stage.
  // "same": beside the step `from`, sharing its deadline. "new": the step after it.
  mode: z.enum(['same', 'new']),
  from: z.string().min(1).optional(),
  // "new" only: a second step whose route joins this one, so one step follows both.
  joinWith: z.string().min(1).optional(),
  deadline: day.optional(),
});

const updateSchema = z.strictObject({
  team: baseFields.team.optional(),
  title: baseFields.title.optional(),
  details: baseFields.details.optional(),
  tasks: z
    .array(z.strictObject({ text: taskText, done: z.boolean() }))
    .max(20)
    .optional(),
  status: z.enum(['pending', 'in_progress', 'done']).optional(),
  deadline: day.optional(),
});

// "This step is running late": it, and everything after it, moves back.
const delaySchema = z.strictObject({
  // Positive: running late. Negative: ahead of schedule.
  days: z
    .number()
    .int()
    .min(-365)
    .max(365)
    .refine((n) => n !== 0, 'Enter at least one day'),
  reason: z.string().trim().max(300).default(''),
});

const isRealDate = (value) =>
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

function assertDate(value, label = 'Deadline') {
  if (!isRealDate(value)) throw new HttpError(400, `${label} is not a real date`);
}

const addDays = (iso, n) =>
  new Date(Date.parse(iso) + n * DAY_MS).toISOString().slice(0, 10);

const stageOrder = [
  asc(t.workflowNodes.stage),
  asc(t.workflowNodes.position),
  asc(t.workflowNodes.createdAt),
];

async function listNodes(projectId) {
  return withIds(
    await db
      .select()
      .from(t.workflowNodes)
      .where(eq(t.workflowNodes.projectId, projectId))
      .orderBy(...stageOrder),
  );
}

async function loadProject(projectId) {
  const project = first(
    await db.select().from(t.projects).where(eq(t.projects.id, projectId)),
  );
  if (!project) throw new HttpError(404, 'Project not found');
  return project;
}

function assertEditable(project) {
  if (project.status === 'completed') {
    throw new HttpError(409, 'This project is finished, so its workflow is closed.');
  }
}

/** A step must finish after the one it follows. */
function assertDeadline(deadline, { after } = {}) {
  assertDate(deadline);
  if (after && deadline <= after) {
    throw new HttpError(400, `A new step needs a date after ${after}.`);
  }
}

const parentsOf = (n) => [n.parentId, ...(n.joinParentIds ?? [])].filter(Boolean);
const sameParents = (a, b) => parentsOf(a).join() === parentsOf(b).join();

/** `id` and every step that follows it, on any route. */
function subtreeOf(nodes, id) {
  const ids = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of nodes) {
      if (!ids.has(n.id) && parentsOf(n).some((p) => ids.has(p))) {
        ids.add(n.id);
        grew = true;
      }
    }
  }
  return ids;
}

/**
 * New dates when `rootId` moves by `days`. A later step keeps its gap after the step that
 * holds it up most, so a step that joins two routes only moves if the moved one is the later.
 */
function planShift(nodes, rootId, days) {
  const moved = subtreeOf(nodes, rootId);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const next = new Map();
  const order = nodes.filter((n) => moved.has(n.id)).sort((a, b) => a.stage - b.stage);
  for (const n of order) {
    if (n.id === rootId) {
      next.set(n.id, addDays(n.deadline, days));
      continue;
    }
    let best = null;
    for (const pid of parentsOf(n)) {
      const p = byId.get(pid);
      if (!p) continue;
      const date = addDays(
        next.get(pid) ?? p.deadline,
        daysBetween(p.deadline, n.deadline),
      );
      if (best === null || date > best) best = date;
    }
    next.set(n.id, best ?? addDays(n.deadline, days));
  }
  return next;
}

async function shiftDeadlines(tx, plan) {
  for (const [id, deadline] of plan) {
    await tx
      .update(t.workflowNodes)
      .set({ deadline, updatedAt: new Date() })
      .where(eq(t.workflowNodes.id, id));
  }
}

/** Keeps `stage` equal to how many steps lie before a step on its longest route. */
async function renumber(tx, projectId) {
  const nodes = withIds(
    await tx
      .select()
      .from(t.workflowNodes)
      .where(eq(t.workflowNodes.projectId, projectId)),
  );
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const depth = (n) => {
    const ps = parentsOf(n).filter((id) => byId.has(id));
    return ps.length ? 1 + Math.max(...ps.map((id) => depth(byId.get(id)))) : 0;
  };
  for (const n of nodes) {
    const d = depth(n);
    if (d !== n.stage) {
      await tx
        .update(t.workflowNodes)
        .set({ stage: d })
        .where(eq(t.workflowNodes.id, n.id));
    }
  }
}

/**
 * The project ends with its last step. When a change moves the route that holds the
 * latest step, the end moves by the same days; it never sits before the latest step.
 */
async function moveEnd(tx, project, nodes, plan = new Map()) {
  const latest = nodes.reduce((max, n) => (n.deadline > max ? n.deadline : max), '');
  let end = project.deadline;
  const shifts = nodes
    .filter((n) => n.deadline === latest && plan.has(n.id))
    .map((n) => daysBetween(n.deadline, plan.get(n.id)));
  if (shifts.length) end = addDays(end, Math.max(...shifts));
  const newest = nodes.reduce((max, n) => {
    const d = plan.get(n.id) ?? n.deadline;
    return d > max ? d : max;
  }, '');
  if (newest > end) end = newest;
  if (end !== project.deadline) {
    await tx
      .update(t.projects)
      .set({ deadline: end, updatedAt: new Date() })
      .where(eq(t.projects.id, project.id));
  }
  return end;
}

/**
 * A step finished on `finished`, after its planned date: what follows it keeps its gap after
 * the real finish. A step with two or more routes into it waits for the latest of them.
 */
function planLate(nodes, root, finished) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const moved = subtreeOf(nodes, root.id);
  const next = new Map([[root.id, finished]]);
  const order = nodes
    .filter((n) => moved.has(n.id) && n.id !== root.id)
    .sort((a, b) => a.stage - b.stage);
  for (const n of order) {
    let best = n.deadline;
    for (const pid of parentsOf(n)) {
      const p = byId.get(pid);
      if (!p) continue;
      const base = next.get(pid) ?? p.deadline;
      const date = addDays(base, daysBetween(p.deadline, n.deadline));
      if (date > best) best = date;
    }
    next.set(n.id, best);
  }
  return next;
}

/** Tells the teams whose steps moved. */
async function tellTeams(project, node, nodes, moved, days, reason, label) {
  const affected = nodes.filter((n) => moved.has(n.id) && n.status !== 'done');
  const teams = new Set(affected.map((n) => n.team));
  const people = await db
    .select({ userId: t.users.id, team: t.users.team })
    .from(t.projectMembers)
    .innerJoin(t.users, eq(t.users.id, t.projectMembers.userId))
    .where(eq(t.projectMembers.projectId, project.id));
  const stamp = Date.now();
  for (const person of people.filter((m) => teams.has(m.team))) {
    const mine = affected
      .filter((n) => n.team === person.team)
      .sort((a, b) => a.stage - b.stage)[0];
    await notify(
      person.userId,
      `Workflow ${days > 0 ? label : 'moved up'}: ${node.title}`,
      `"${node.title}" in "${project.title}" ${days > 0 ? 'slipped' : 'is ahead'} by ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}` +
        `${reason ? ` (${reason})` : ''}. Your step "${mine.title}" is now due ${mine.deadline}.`,
      { onceKey: `wfdelay:${node.id}:${stamp}` },
    );
  }
}

async function addNode(project, user, input) {
  assertEditable(project);
  const nodes = await listNodes(project.id);
  const tasks = input.tasks.map((text) => ({ text, done: false }));
  let parentId = null;
  let joinParentIds = [];
  let stage = 0;
  let deadline;
  if (!nodes.length) {
    if (input.mode === 'same') {
      throw new HttpError(400, 'Add the first step before adding one beside it.');
    }
    deadline = input.deadline;
    if (!deadline) throw new HttpError(400, 'Choose a deadline');
    assertDeadline(deadline);
  } else {
    const from = nodes.find((n) => n.id === input.from);
    if (!from) throw new HttpError(400, 'Choose the step to add after.');
    if (input.mode === 'same') {
      parentId = from.parentId ?? null;
      joinParentIds = from.joinParentIds ?? [];
      stage = from.stage;
      deadline = from.deadline;
    } else {
      const other = input.joinWith ? nodes.find((n) => n.id === input.joinWith) : null;
      if (input.joinWith && (!other || other.id === from.id)) {
        throw new HttpError(400, 'Choose two different steps to join.');
      }
      parentId = from.id;
      joinParentIds = other ? [other.id] : [];
      stage = Math.max(from.stage, other?.stage ?? 0) + 1;
      deadline = input.deadline;
      if (!deadline) throw new HttpError(400, 'Choose a deadline');
      assertDeadline(deadline, {
        after: [from.deadline, other?.deadline ?? ''].sort().pop(),
      });
    }
  }
  const position = nodes.filter((n) =>
    sameParents(n, { parentId, joinParentIds }),
  ).length;
  const [row] = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(t.workflowNodes)
      .values({
        projectId: project.id,
        parentId,
        joinParentIds,
        stage,
        position,
        team: input.team,
        title: input.title,
        details: input.details,
        tasks,
        deadline,
        createdBy: user.id,
      })
      .returning();
    await moveEnd(tx, project, [
      ...nodes,
      { ...inserted[0], id: String(inserted[0].id) },
    ]);
    return inserted;
  });
  return withId(row);
}

/** A team lead is an employee the boss gave the "Team lead" designation. */
const isTeamLead = (user) =>
  (user?.designation ?? '').trim().toLowerCase() === 'team lead';

/**
 * The admin changes anything. A team lead may work on their own team's steps (wording,
 * tasks, status) but not move deadlines, change the team, or delete.
 */
async function updateNode(project, nodeId, input, actor = { admin: true }) {
  assertEditable(project);
  const node = first(
    await db
      .select()
      .from(t.workflowNodes)
      .where(
        and(eq(t.workflowNodes.id, nodeId), eq(t.workflowNodes.projectId, project.id)),
      ),
  );
  if (!node) throw new HttpError(404, 'Step not found');
  if (!actor.admin) {
    if (!isTeamLead(actor.user) || !actor.user.team || actor.user.team !== node.team) {
      throw new HttpError(
        403,
        "Only the admin or this team's lead can change this step.",
      );
    }
    if (input.team !== undefined || input.deadline !== undefined) {
      throw new HttpError(403, 'Only the admin can change the team or the deadline.');
    }
  }
  const changes = { updatedAt: new Date() };
  for (const key of ['team', 'title', 'details']) {
    if (input[key] !== undefined) changes[key] = input[key];
  }
  if (input.tasks) changes.tasks = input.tasks;
  if (input.status) {
    changes.status = input.status;
    changes.completedAt = input.status === 'done' ? clock.now() : null;
  }
  // Read before the transaction opens: it holds the only connection in tests and demos.
  const needNodes = input.deadline || input.status || input.tasks;
  const nodes = needNodes ? await listNodes(project.id) : [];
  // A step waits for every step that leads into it: nothing starts or ticks before then.
  const ticksTask = (input.tasks ?? []).some(
    (task) => task.done && !node.tasks.find((old) => old.text === task.text)?.done,
  );
  if (
    (ticksTask || (input.status && input.status !== 'pending')) &&
    node.status !== 'done'
  ) {
    const waiting = parentsOf(node)
      .map((id) => nodes.find((n) => n.id === id))
      .filter((p) => p && p.status !== 'done');
    if (waiting.length) {
      throw new HttpError(
        409,
        `Locked until ${waiting.map((p) => `"${p.title}"`).join(' and ')} ${waiting.length > 1 ? 'are' : 'is'} done.`,
      );
    }
  }
  // Finishing after its date holds up what follows, by the real finish.
  let late = null;
  if (input.status === 'done' && node.status !== 'done') {
    const today = localDate(clock.now(), project.timezone);
    if (today > node.deadline) {
      late = {
        days: daysBetween(node.deadline, today),
        plan: planLate(nodes, node, today),
      };
      changes.delayedDays = node.delayedDays + late.days;
      changes.delayReason = node.delayReason || 'Finished late';
    }
  }
  await db.transaction(async (tx) => {
    if (late) {
      await moveEnd(tx, project, nodes, late.plan);
      await shiftDeadlines(tx, late.plan);
    }
    // A new date moves this step and everything after it on its route by the same days.
    if (input.deadline && input.deadline !== node.deadline) {
      const after = parentsOf(node)
        .map((id) => nodes.find((n) => n.id === id)?.deadline ?? '')
        .sort()
        .pop();
      assertDeadline(input.deadline, { after: after || undefined });
      const plan = planShift(nodes, node.id, daysBetween(node.deadline, input.deadline));
      await moveEnd(tx, project, nodes, plan);
      await shiftDeadlines(tx, plan);
    }
    await tx.update(t.workflowNodes).set(changes).where(eq(t.workflowNodes.id, nodeId));
  });
  if (late) {
    const moved = new Set([...late.plan.keys()].filter((id) => id !== node.id));
    await tellTeams(
      project,
      node,
      await listNodes(project.id),
      moved,
      late.days,
      'Finished late',
      'delayed',
    );
  }
  return withId(
    first(await db.select().from(t.workflowNodes).where(eq(t.workflowNodes.id, nodeId))),
  );
}

/** Reports a delay: this step and the ones after it move, and the affected teams hear. */
async function delayNode(project, nodeId, input) {
  assertEditable(project);
  const before = await listNodes(project.id);
  const node = before.find((n) => n.id === nodeId);
  if (!node) throw new HttpError(404, 'Step not found');
  if (node.status === 'done') throw new HttpError(409, 'This step is already done.');
  const ahead = parentsOf(node)
    .map((id) => before.find((n) => n.id === id)?.deadline ?? '')
    .sort()
    .pop();
  if (input.days < 0 && ahead && addDays(node.deadline, input.days) <= ahead) {
    throw new HttpError(
      400,
      `That would finish this step on or before the one ahead of it (${ahead}).`,
    );
  }
  const plan = planShift(before, node.id, input.days);
  const moved = new Set(plan.keys());
  await db.transaction(async (tx) => {
    await moveEnd(tx, project, before, plan);
    await shiftDeadlines(tx, plan);
    await tx
      .update(t.workflowNodes)
      .set({
        delayedDays: node.delayedDays + input.days,
        delayReason: input.reason,
      })
      .where(eq(t.workflowNodes.id, nodeId));
  });
  const nodes = await listNodes(project.id);
  await tellTeams(project, node, nodes, moved, input.days, input.reason, 'delayed');
  return nodes;
}

async function removeNode(project, nodeId) {
  assertEditable(project);
  const nodes = await listNodes(project.id);
  const node = nodes.find((n) => n.id === nodeId);
  if (!node) throw new HttpError(404, 'Step not found');
  await db.transaction(async (tx) => {
    // The steps after it follow whatever it followed.
    for (const child of nodes.filter((n) => parentsOf(n).includes(nodeId))) {
      const parents = [
        ...new Set([
          ...parentsOf(child).filter((id) => id !== nodeId),
          ...parentsOf(node),
        ]),
      ];
      await tx
        .update(t.workflowNodes)
        .set({ parentId: parents[0] ?? null, joinParentIds: parents.slice(1) })
        .where(eq(t.workflowNodes.id, child.id));
    }
    await tx.delete(t.workflowNodes).where(eq(t.workflowNodes.id, nodeId));
    await renumber(tx, project.id);
  });
}

const WHEN = (days) =>
  days < 0
    ? `is ${-days} day${days === -1 ? '' : 's'} overdue`
    : days === 0
      ? 'is due today'
      : days === 1
        ? 'is due tomorrow'
        : `is due in ${days} days`;

/**
 * Tells each team's people about steps that are due within two days, or late.
 * Once a day per step and person, so running the job again sends nothing twice.
 */
async function remindDueSteps() {
  let sent = 0;
  const projects = withIds(
    await db.select().from(t.projects).where(eq(t.projects.status, 'active')),
  );
  for (const project of projects) {
    const today = localDate(clock.now(), project.timezone);
    const due = (await listNodes(project.id)).filter(
      (n) => n.status !== 'done' && daysBetween(today, n.deadline) <= 2,
    );
    if (!due.length) continue;
    const members = await db
      .select({ userId: t.users.id, team: t.users.team })
      .from(t.projectMembers)
      .innerJoin(t.users, eq(t.users.id, t.projectMembers.userId))
      .where(eq(t.projectMembers.projectId, project.id));
    for (const node of due) {
      const days = daysBetween(today, node.deadline);
      for (const member of members.filter((m) => m.team === node.team)) {
        sent += await notify(
          member.userId,
          `Workflow: ${node.title}`,
          `"${node.title}" in "${project.title}" ${WHEN(days)} (${node.deadline}).`,
          { onceKey: `wf:${node.id}:${today}` },
        );
      }
    }
  }
  return sent;
}

module.exports = {
  createSchema,
  updateSchema,
  delaySchema,
  delayNode,
  listNodes,
  loadProject,
  addNode,
  updateNode,
  isTeamLead,
  removeNode,
  remindDueSteps,
};
