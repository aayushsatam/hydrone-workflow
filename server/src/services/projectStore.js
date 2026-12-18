const { eq } = require('drizzle-orm');
const { db, t, first } = require('../db');

/** A project row with the lock fields grouped as `contentLock`. */
function shape(row) {
  if (!row) return row;
  const { lockToken, lockExpiresAt, ...rest } = row;
  return { ...rest, contentLock: { token: lockToken, expiresAt: lockExpiresAt } };
}

const findProject = async (id) =>
  shape(first(await db.select().from(t.projects).where(eq(t.projects.id, id))));

module.exports = { shape, findProject };
