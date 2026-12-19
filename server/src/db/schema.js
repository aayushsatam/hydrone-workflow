// PostgreSQL schema (Supabase). Replaces the Mongoose models in ../models.
// Column names are camelCase in JS and snake_case in the database.
const { sql } = require('drizzle-orm');
const {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  check,
} = require('drizzle-orm/pg-core');

const id = () => uuid('id').primaryKey().defaultRandom();
const ts = (name) => timestamp(name, { withTimezone: true });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () => ts('updated_at').notNull().defaultNow();
const uuidArray = (name) =>
  uuid(name)
    .array()
    .notNull()
    .default(sql`'{}'::uuid[]`);
// CHECK constraints cannot take bind parameters, so the values go in as literals.
const oneOf = (column, values) =>
  sql`${column} in (${sql.raw(values.map((v) => `'${v}'`).join(', '))})`;

// ---------------------------------------------------------------- users
const users = pgTable(
  'users',
  {
    id: id(),
    name: text('name').notNull(),
    email: text('email').notNull(), // stored lowercase by the app
    passwordHash: text('password_hash').notNull(),
    globalRole: text('global_role').notNull().default('user'),
    canCreateProjects: boolean('can_create_projects').notNull().default(false),
    canAssignWork: boolean('can_assign_work').notNull().default(false),
    phone: text('phone').notNull().default(''),
    whatsappOptIn: boolean('whatsapp_opt_in').notNull().default(false),
    whatsappOptedOut: boolean('whatsapp_opted_out').notNull().default(false),
    addedBy: uuid('added_by'), // the boss who added them
    // Set when the boss registers them; '' for accounts without one yet.
    team: text('team').notNull().default(''), // a key from services/teams.js
    designation: text('designation').notNull().default(''),
    // Unused set-password link: { tokenHash, expiresAt } or null.
    invite: jsonb('invite'),
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    sessionVersion: integer('session_version').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('users_email_key').on(t.email),
    check('users_global_role_chk', oneOf(t.globalRole, ['admin', 'user'])),
  ],
);

// ------------------------------------------------------------- projects
const PROJECT_STATUSES = ['draft', 'pending_signatures', 'active', 'completed'];

const projects = pgTable(
  'projects',
  {
    id: id(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    deadline: text('deadline').notNull(), // YYYY-MM-DD in `timezone`
    timezone: text('timezone').notNull().default('UTC'),
    status: text('status').notNull().default('draft'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    // Short mutex that serialises content, member and status changes.
    lockToken: text('lock_token'),
    lockExpiresAt: ts('lock_expires_at'),
    // Signing state. `revision` increases on every sign-off request/amendment.
    revision: integer('revision').notNull().default(0),
    documentHash: text('document_hash'),
    signingSnapshot: jsonb('signing_snapshot'),
    pendingSignerIds: uuidArray('pending_signer_ids'),
    activatedAt: ts('activated_at'),
    // Every fully signed version: [{ revision, documentHash, snapshot, lockedAt }].
    signedVersions: jsonb('signed_versions')
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check('projects_status_chk', oneOf(t.status, PROJECT_STATUSES))],
);

const projectMembers = pgTable(
  'project_members',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    projectRole: text('project_role').notNull(),
    mustSign: boolean('must_sign').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('project_members_project_user_key').on(t.projectId, t.userId),
    check(
      'project_members_role_chk',
      oneOf(t.projectRole, ['lead', 'member', 'approver']),
    ),
  ],
);

const signatures = pgTable(
  'signatures',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    revision: integer('revision').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    type: text('type').notNull(), // drawn | typed
    signature: text('signature').notNull(), // PNG data URL or the typed name
    signedAt: ts('signed_at').notNull(),
    ip: text('ip').notNull().default(''),
    documentHash: text('document_hash').notNull(),
  },
  (t) => [
    // One signature per signer per revision.
    uniqueIndex('signatures_project_revision_user_key').on(
      t.projectId,
      t.revision,
      t.userId,
    ),
    check('signatures_type_chk', oneOf(t.type, ['drawn', 'typed'])),
  ],
);

// ------------------------------------------------------------- meetings
const MEETING_STATUSES = ['scheduled', 'completed', 'missed', 'cancelled', 'superseded'];

const meetings = pgTable(
  'meetings',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    revision: integer('revision').notNull(),
    sequence: integer('sequence').notNull(),
    weekNumber: integer('week_number').notNull(),
    scheduledAt: ts('scheduled_at').notNull(),
    status: text('status').notNull().default('scheduled'),
    scribeId: uuid('scribe_id').references(() => users.id),
    minutesSubmittedAt: ts('minutes_submitted_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('meetings_project_revision_sequence_key').on(
      t.projectId,
      t.revision,
      t.sequence,
    ),
    index('meetings_status_scheduled_idx').on(t.status, t.scheduledAt),
    check('meetings_status_chk', oneOf(t.status, MEETING_STATUSES)),
  ],
);

const actionItems = pgTable(
  'action_items',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    assigneeId: uuid('assignee_id')
      .notNull()
      .references(() => users.id),
    dueDate: text('due_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull().default('not_started'),
    // The meeting it is on now, and every meeting it has been on.
    meetingId: uuid('meeting_id').references(() => meetings.id),
    meetingIds: uuidArray('meeting_ids'),
    carriedFromMeetingId: uuid('carried_from_meeting_id').references(() => meetings.id),
    createdBy: uuid('created_by').references(() => users.id),
    assignedAt: ts('assigned_at'),
    completedAt: ts('completed_at'),
    // Set for items created by minutes; makes that creation repeatable safely.
    sourceKey: text('source_key'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('action_items_project_meeting_idx').on(t.projectId, t.meetingId),
    uniqueIndex('action_items_source_key_key').on(t.sourceKey), // NULLs may repeat
    check(
      'action_items_status_chk',
      oneOf(t.status, ['not_started', 'in_progress', 'blocked', 'done']),
    ),
  ],
);

const meetingMinutes = pgTable(
  'meeting_minutes',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id),
    // content, decisions, writtenBy, submittedAt and locked never change
    // (enforced by a trigger in the migration).
    content: text('content').notNull(),
    decisions: text('decisions')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    actionItems: uuidArray('action_items'),
    writtenBy: uuid('written_by')
      .notNull()
      .references(() => users.id),
    submittedAt: ts('submitted_at').notNull(),
    locked: boolean('locked').notNull().default(true),
    // Corrections are appended: [{ text, writtenBy, at }].
    addenda: jsonb('addenda')
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('meeting_minutes_meeting_key').on(t.meetingId)],
);

const meetingReports = pgTable(
  'meeting_reports',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id),
    // `generating` is a claim held while the model is being called.
    status: text('status').notNull(),
    claimToken: text('claim_token'),
    claimedAt: ts('claimed_at'),
    generatedJson: jsonb('generated_json'),
    inputJson: jsonb('input_json'), // exactly what the model was given
    model: text('model'),
    promptVersion: text('prompt_version'),
    editedBy: uuid('edited_by').references(() => users.id),
    publishedAt: ts('published_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('meeting_reports_meeting_key').on(t.meetingId), // one per meeting
    check(
      'meeting_reports_status_chk',
      oneOf(t.status, ['generating', 'draft', 'published']),
    ),
  ],
);

const weeklyCheckins = pgTable(
  'weekly_checkins',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    done: text('done').notNull().default(''),
    blocked: text('blocked').notNull().default(''),
    next: text('next').notNull().default(''),
    submittedAt: ts('submitted_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('weekly_checkins_meeting_user_key').on(t.meetingId, t.userId)],
);

// ---------------------------------------------------------- assignments
const ASSIGNMENT_STATUSES = [
  'awaiting_estimate',
  'declined',
  'awaiting_approval',
  'in_progress',
  'submitted',
  'completed',
  'cancelled',
];

const assignments = pgTable(
  'assignments',
  {
    id: id(),
    bossId: uuid('boss_id')
      .notNull()
      .references(() => users.id),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => users.id),
    title: text('title').notNull(),
    details: text('details').notNull().default(''),
    doneMeans: text('done_means').notNull(),
    difficulty: text('difficulty').notNull().default('medium'),
    // { base, bonus, total, result, daysEarly, awardedAt } once approved.
    points: jsonb('points'),
    neededBy: text('needed_by'), // the boss's wish, not a promise
    timezone: text('timezone').notNull(),
    status: text('status').notNull().default('awaiting_estimate'),
    // Append-only histories and signed data live as JSON; `rev` guards every change.
    proposal: jsonb('proposal'),
    agreements: jsonb('agreements')
      .notNull()
      .default(sql`'[]'::jsonb`),
    updates: jsonb('updates')
      .notNull()
      .default(sql`'[]'::jsonb`),
    notices: jsonb('notices')
      .notNull()
      .default(sql`'[]'::jsonb`),
    events: jsonb('events')
      .notNull()
      .default(sql`'[]'::jsonb`),
    activeVersion: integer('active_version'),
    submittedAt: ts('submitted_at'),
    rev: integer('rev').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('assignments_boss_idx').on(t.bossId),
    index('assignments_employee_idx').on(t.employeeId),
    check('assignments_status_chk', oneOf(t.status, ASSIGNMENT_STATUSES)),
    check('assignments_difficulty_chk', oneOf(t.difficulty, ['easy', 'medium', 'hard'])),
  ],
);

const workMeetings = pgTable(
  'work_meetings',
  {
    id: id(),
    organiserId: uuid('organiser_id')
      .notNull()
      .references(() => users.id),
    attendeeIds: uuidArray('attendee_ids'),
    title: text('title').notNull(),
    link: text('link').notNull(),
    zoomMeetingId: text('zoom_meeting_id'),
    notes: text('notes').notNull().default(''),
    startsAt: ts('starts_at').notNull(),
    timezone: text('timezone').notNull(),
    repeat: text('repeat').notNull().default('none'),
    until: text('until'), // last day, YYYY-MM-DD
    // Minutes before each start at which everyone is reminded: a day and an hour
    // unless the boss asked for others.
    reminderOffsets: integer('reminder_offsets')
      .array()
      .notNull()
      .default(sql`'{1440,60}'::integer[]`),
    status: text('status').notNull().default('active'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('work_meetings_organiser_idx').on(t.organiserId),
    index('work_meetings_attendees_idx').using('gin', t.attendeeIds),
    check('work_meetings_repeat_chk', oneOf(t.repeat, ['none', 'daily', 'weekly'])),
    check('work_meetings_status_chk', oneOf(t.status, ['active', 'cancelled'])),
  ],
);

// ------------------------------------------------------ feed and system
const messages = pgTable(
  'messages',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    text: text('text').notNull(),
    at: ts('at').notNull(),
  },
  (t) => [index('messages_project_at_idx').on(t.projectId, t.at)],
);

const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    actorId: uuid('actor_id').references(() => users.id),
    action: text('action').notNull(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    targetId: uuid('target_id'),
    at: ts('at').notNull(),
  },
  (t) => [index('audit_logs_project_at_idx').on(t.projectId, t.at)],
);

// WhatsApp messages waiting for the relay that runs next to OpenWA.
const outboxMessages = pgTable(
  'outbox_messages',
  {
    id: id(),
    to: text('to').notNull(),
    // Cleared once handled: it can contain a set-password link.
    message: text('message'),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    createdAt: ts('created_at').notNull(),
    nextTryAt: ts('next_try_at').notNull(),
    claimedAt: ts('claimed_at'),
    finishedAt: ts('finished_at'),
  },
  (t) => [
    index('outbox_status_next_try_idx').on(t.status, t.nextTryAt),
    index('outbox_created_idx').on(t.createdAt), // for the weekly clean-up job
    check(
      'outbox_status_chk',
      oneOf(t.status, ['pending', 'sending', 'sent', 'failed', 'blocked', 'expired']),
    ),
  ],
);

// One record the laptop relay keeps fresh, so the Boss section can show it.
const relayStatus = pgTable('relay_status', {
  id: text('id').primaryKey(),
  seenAt: ts('seen_at').notNull(),
  whatsappReady: boolean('whatsapp_ready').notNull(),
});

const reminderLogs = pgTable(
  'reminder_logs',
  {
    id: id(),
    key: text('key').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('reminder_logs_key_key').on(t.key)],
);

// One step of a project's workflow: which team does what, by when. Steps that
// share a `stage` run side by side with one deadline; stages run left to right.
const workflowNodes = pgTable(
  'workflow_nodes',
  {
    id: id(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    // The step this one follows; null for the first steps. Routes branch from here.
    parentId: uuid('parent_id').references(() => workflowNodes.id, {
      onDelete: 'set null',
    }),
    // Extra steps this one follows when routes were joined into one: [id, ...].
    joinParentIds: jsonb('join_parent_ids')
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Steps of one deadline that are merged into a single line share this key.
    mergeGroup: text('merge_group'),
    stage: integer('stage').notNull(), // steps before it on its route: 0, 1, 2 ...
    position: integer('position').notNull().default(0), // order inside a stage
    team: text('team').notNull(), // a key from services/teams.js
    title: text('title').notNull(), // the job to be done
    details: text('details').notNull().default(''),
    // [{ text, done }]
    tasks: jsonb('tasks')
      .notNull()
      .default(sql`'[]'::jsonb`),
    deadline: text('deadline').notNull(), // YYYY-MM-DD in the project's time zone
    status: text('status').notNull().default('pending'),
    // Days this step has slipped in total, and the latest reason given.
    delayedDays: integer('delayed_days').notNull().default(0),
    delayReason: text('delay_reason').notNull().default(''),
    completedAt: ts('completed_at'),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('workflow_nodes_project_stage_idx').on(t.projectId, t.stage, t.position),
    check(
      'workflow_nodes_status_chk',
      oneOf(t.status, ['pending', 'in_progress', 'done']),
    ),
  ],
);

module.exports = {
  users,
  projects,
  projectMembers,
  signatures,
  meetings,
  actionItems,
  meetingMinutes,
  meetingReports,
  weeklyCheckins,
  assignments,
  workMeetings,
  messages,
  auditLogs,
  outboxMessages,
  relayStatus,
  reminderLogs,
  workflowNodes,
};
