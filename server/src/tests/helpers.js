const request = require('supertest');
const bcrypt = require('bcryptjs');
const { getTableName, eq, sql, count } = require('drizzle-orm');
const { connectDb, disconnectDb, db, t, withIds } = require('../db');
const clock = require('../services/clock');

const TABLES = Object.values(t).map((table) => `"${getTableName(table)}"`);

/** An in-process Postgres per test file; emptied after every test. */
function useDb() {
  beforeAll(async () => {
    await connectDb('pglite:memory');
  }, 120000);
  afterEach(async () => {
    clock.reset();
    await db.execute(sql.raw(`truncate table ${TABLES.join(', ')} cascade`));
  });
  afterAll(async () => {
    await disconnectDb();
  });
}

const rows = async (table, where) => withIds(await db.select().from(table).where(where));
const one = async (table, where) => (await rows(table, where))[0] ?? null;
const total = async (table, where) =>
  (await db.select({ n: count() }).from(table).where(where))[0].n;
const byId = (table, id) => one(table, eq(table.id, id));
const patch = (table, where, values) => db.update(table).set(values).where(where);

// One hash for every test user: hashing is slow on purpose.
let hash;

/**
 * Accounts are made in the Hydrone Project Tracker, so tests add the row
 * directly and then sign in through this app's own login.
 */
async function makeUser(app, name, extra = {}) {
  hash ??= await bcrypt.hash('password123', 4);
  const email = `${name}@example.test`;
  const [user] = await db
    .insert(t.users)
    .values({ name, email, passwordHash: hash, ...extra })
    .returning();
  const agent = request.agent(app);
  await agent
    .post('/api/auth/login')
    .send({ email, password: 'password123' })
    .expect(200);
  return { agent, id: user.id, email, name };
}

/** An active project with an admin (lead), a member and an approver. */
async function makeProject(app, overrides = {}) {
  const lead = await makeUser(app, 'lead');
  const member = await makeUser(app, 'member');
  const approver = await makeUser(app, 'approver');
  const [project] = await db
    .insert(t.projects)
    .values({
      title: 'T',
      description: 'D',
      deadline: '2099-01-01',
      status: 'active',
      createdBy: lead.id,
      ...overrides,
    })
    .returning();
  await db.insert(t.projectMembers).values([
    { projectId: project.id, userId: lead.id, projectRole: 'lead' },
    { projectId: project.id, userId: member.id, projectRole: 'member' },
    { projectId: project.id, userId: approver.id, projectRole: 'approver' },
  ]);
  const url = `/api/projects/${project.id}`;
  return { lead, member, approver, id: project.id, url, project };
}

module.exports = { useDb, makeUser, makeProject, rows, one, total, byId, patch };
