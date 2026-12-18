// The one place that knows how to reach PostgreSQL.
//   postgres://...     Supabase (or any Postgres), through a connection pool
//   pglite:memory      a throwaway in-process Postgres: tests and the demo
//   pglite:<folder>    the same, saved in a folder ("saved mode" of the demo)
// Rows come back as plain objects with both `id` and `_id` (the same uuid), so the
// web app, which reads `_id`, needs no change.
const path = require('node:path');
const schema = require('./schema');

const MIGRATIONS = path.join(__dirname, '..', '..', 'drizzle');

let current = null; // { db, close, pool? }

async function connectDb(url) {
  if (current) return;
  if (!url) throw new Error('DATABASE_URL is not set (see server/.env.example)');
  if (url.startsWith('pglite:')) {
    const { PGlite } = require('@electric-sql/pglite');
    const { drizzle } = require('drizzle-orm/pglite');
    const { migrate } = require('drizzle-orm/pglite/migrator');
    const target = url.slice('pglite:'.length);
    const client = new PGlite(target === 'memory' || !target ? undefined : target);
    const db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS });
    current = { db, close: () => client.close() };
    return;
  }
  const { Pool } = require('pg');
  const { drizzle } = require('drizzle-orm/node-postgres');
  const local = /localhost|127\.0\.0\.1/.test(url);
  const pool = new Pool({
    connectionString: url,
    // Supabase needs TLS; its certificate chain is not in Node's store.
    ssl: local ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 20000,
    max: process.env.VERCEL ? 3 : 10,
  });
  // A dropped idle connection must not crash the process.
  pool.on('error', (err) => console.error('Database pool error:', err.message));
  const db = drizzle(pool, { schema });
  await pool.query('select 1'); // fail now, with a clear message, if unreachable
  current = { db, close: () => pool.end() };
}

async function disconnectDb() {
  if (!current) return;
  const { close } = current;
  current = null;
  await close();
}

const isConnected = () => Boolean(current);

/** The live Drizzle instance. Use it as `db.select()...`, `db.transaction(...)`. */
const db = new Proxy(
  {},
  {
    get(_, key) {
      if (!current) throw new Error('The database is not connected');
      const value = current.db[key];
      return typeof value === 'function' ? value.bind(current.db) : value;
    },
  },
);

const withId = (row) => (row ? { ...row, _id: row.id } : (row ?? null));
const withIds = (rows) => rows.map(withId);
/** First row of a result, or null. */
const first = (rows) => withId(rows[0] ?? null);

/** True for "this value already exists" (a unique index was hit). */
const isUniqueViolation = (err) => err?.code === '23505' || err?.cause?.code === '23505';

module.exports = {
  connectDb,
  disconnectDb,
  isConnected,
  db,
  t: schema,
  withId,
  withIds,
  first,
  isUniqueViolation,
};
