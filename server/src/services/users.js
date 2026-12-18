const { eq, asc } = require('drizzle-orm');
const { getTableColumns } = require('drizzle-orm');
const { db, t, first, withIds } = require('../db');

// Everything except the password hash: this is what the rest of the app sees.
const { passwordHash: _hidden, ...publicColumns } = getTableColumns(t.users);

/** The shape sent to the browser. */
const toPublic = (u) => ({
  mustChangePassword: Boolean(u.mustChangePassword),
  id: String(u.id),
  name: u.name,
  email: u.email,
  team: u.team,
  designation: u.designation,
  globalRole: u.globalRole,
  canCreateProjects: u.canCreateProjects,
  canAssignWork: u.canAssignWork,
});

const findById = async (id) =>
  first(await db.select(publicColumns).from(t.users).where(eq(t.users.id, id)));

const findByEmail = async (email) =>
  first(await db.select(publicColumns).from(t.users).where(eq(t.users.email, email)));

/** Includes `passwordHash`: only for checking a password. */
const findWithHashByEmail = async (email) =>
  first(await db.select().from(t.users).where(eq(t.users.email, email)));

const findWithHashById = async (id) =>
  first(await db.select().from(t.users).where(eq(t.users.id, id)));

/** Map of id -> name for a list of ids. */
async function namesOf(ids) {
  const wanted = [...new Set(ids.filter(Boolean).map(String))];
  if (!wanted.length) return new Map();
  const { inArray } = require('drizzle-orm');
  const rows = await db
    .select({ id: t.users.id, name: t.users.name })
    .from(t.users)
    .where(inArray(t.users.id, wanted));
  return new Map(rows.map((u) => [u.id, u.name]));
}

const listByName = async () =>
  withIds(await db.select(publicColumns).from(t.users).orderBy(asc(t.users.name)));

module.exports = {
  publicColumns,
  toPublic,
  findById,
  findByEmail,
  findWithHashByEmail,
  findWithHashById,
  namesOf,
  listByName,
};
