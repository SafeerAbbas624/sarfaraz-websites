// Local development only: runs a real PostgreSQL engine (PGlite, compiled to
// WebAssembly) on 127.0.0.1:5433 so you can try the admin panel without
// installing PostgreSQL. Data is kept in data/pgdata. Production uses a real
// PostgreSQL server.
//
//   npm run db:local
//   then in .env: DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/postgres?sslmode=disable
//                 DATABASE_POOL_MAX=1

const path = require('path');

async function main() {
  const { PGlite } = await import('@electric-sql/pglite');
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  const dir = process.env.PGLITE_DIR || path.join(__dirname, '..', 'data', 'pgdata');
  const port = Number(process.env.PGLITE_PORT || 5433);
  const db = await PGlite.create(dir === 'memory' ? undefined : dir);
  const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1' });
  await server.start();
  console.log(`Local PostgreSQL (PGlite) on 127.0.0.1:${port}, data in ${dir}`);
  const stop = async () => { await server.stop(); await db.close(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((err) => { console.error(err); process.exit(1); });
