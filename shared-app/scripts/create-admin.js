// Create an admin account from the command line (the first owner, or a
// recovery account). Prints a one-time temporary password: the person must
// replace it and set up two-factor sign-in the first time they sign in.
//
//   node --env-file=.env scripts/create-admin.js you@example.com "Your Name" [owner|staff]

const crypto = require('crypto');
const db = require('../lib/db');
const auth = require('../lib/auth');

async function main() {
  const [email, name = '', roleArg = 'owner'] = process.argv.slice(2);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Usage: node scripts/create-admin.js <email> ["Name"] [owner|staff]');
    process.exit(1);
  }
  const role = roleArg === 'staff' ? 'staff' : 'owner';
  if (!db.isConfigured()) {
    console.error('DATABASE_URL is not set.');
    process.exit(1);
  }
  await db.init();
  const tempPassword = crypto.randomBytes(12).toString('base64url');
  try {
    await db.query(
      `INSERT INTO admin_users (email, name, role, password_hash, must_change_password) VALUES ($1, $2, $3, $4, true)`,
      [email.toLowerCase(), name, role, await auth.hashPassword(tempPassword)]
    );
  } catch (err) {
    if (err.code === '23505') {
      console.error(`An admin with email ${email} already exists. Use reset-admin.js to reset it.`);
      process.exit(1);
    }
    throw err;
  }
  await db.query(
    `INSERT INTO audit_log (actor_email, action, target, details) VALUES ('cli', 'user.created', $1, $2)`,
    [email.toLowerCase(), JSON.stringify({ role, via: 'create-admin.js' })]
  );
  console.log(`\nCreated ${role} admin ${email}`);
  console.log(`Temporary password: ${tempPassword}`);
  console.log('Sign in at https://<any of the 3 domains>/admin/login; you will be asked to change it and set up 2FA.\n');
}

main()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => db.close());
