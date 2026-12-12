// Recovery: give an existing admin a new temporary password, unlock and
// re-enable the account, and sign out all its sessions.
//
//   node --env-file=.env scripts/reset-admin.js you@example.com

const crypto = require('crypto');
const db = require('../lib/db');
const auth = require('../lib/auth');

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error('Usage: node scripts/reset-admin.js <email>');
    process.exit(1);
  }
  await db.init();
  const tempPassword = crypto.randomBytes(12).toString('base64url');
  const { rows } = await db.query(
    `UPDATE admin_users SET password_hash = $2, must_change_password = true, failed_logins = 0,
            locked_until = NULL, disabled = false,
            updated_at = now()
      WHERE lower(email) = lower($1) RETURNING id`,
    [email, await auth.hashPassword(tempPassword)]
  );
  if (!rows[0]) {
    console.error(`No admin with email ${email}.`);
    process.exit(1);
  }
  await db.query('DELETE FROM admin_sessions WHERE user_id = $1', [rows[0].id]);
  await db.query(
    `INSERT INTO audit_log (actor_email, action, target, details) VALUES ('cli', 'user.reset', $1, $2)`,
    [`admin_user:${rows[0].id}`, JSON.stringify({ email, via: 'reset-admin.js' })]
  );
  console.log(`\nReset ${email}`);
  console.log(`Temporary password: ${tempPassword}\n`);
}

main()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => db.close());
