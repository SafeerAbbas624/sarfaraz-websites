// PostgreSQL connection pool and schema migrations.
//
// Set DATABASE_URL, e.g. postgres://csah:password@127.0.0.1:5432/csassignmenthelp
// If it is not set, the public sites still run; only /admin is unavailable.

const { Pool, types } = require('pg');

// Return DATE columns as 'YYYY-MM-DD' strings, so a date never shifts by a
// day because of the server's time zone.
types.setTypeParser(1082, (v) => v);
const migrations = require('./migrations');

let pool = null;
let ready = false;

function isConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DATABASE_POOL_MAX || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
    pool.on('error', (err) => console.error('[db] idle client error:', err.message));
  }
  return pool;
}

function query(text, params) {
  return getPool().query(text, params);
}

// Run fn(client) inside a transaction; rolls back on error.
async function transaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Apply any migrations not yet recorded in schema_migrations, each in its own
// transaction. An advisory lock stops two app processes migrating at once.
async function migrate() {
  const client = await getPool().connect();
  try {
    await client.query('SELECT pg_advisory_lock(727001)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version    integer PRIMARY KEY,
      name       text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query('SELECT version FROM schema_migrations');
    const applied = new Set(rows.map((r) => r.version));
    for (const m of migrations) {
      if (applied.has(m.version)) continue;
      await client.query('BEGIN');
      try {
        await client.query(m.up);
        await client.query('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [m.version, m.name]);
        await client.query('COMMIT');
        console.log(`[db] applied migration ${m.version} ${m.name}`);
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw new Error(`migration ${m.version} ${m.name} failed: ${err.message}`);
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(727001)').catch(() => {});
    client.release();
  }
}

async function init() {
  if (!isConfigured()) {
    console.warn('[db] DATABASE_URL not set: admin panel disabled, public sites unaffected');
    return false;
  }
  await migrate();
  ready = true;
  return true;
}

function isReady() {
  return ready;
}

async function close() {
  if (pool) await pool.end();
  pool = null;
  ready = false;
}

module.exports = { init, query, transaction, isConfigured, isReady, close, getPool };
