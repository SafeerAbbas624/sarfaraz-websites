// Recovery: give an existing admin a new temporary password, unlock the
// account, sign out all its sessions and (with --reset-2fa) turn off 2FA so
// it can be set up again on a new phone.
//
//   node --env-file=.env scripts/reset-admin.js you@example.com [--reset-2fa]

const crypto = require('crypto');
const db = require('../lib/db');
const auth = require('../lib/auth');

async function main() {
  const email = process.argv[2];
  const reset2fa = process.argv.includes('--reset-2fa');
  if (!email) {
    console.error('Usage: node scripts/reset-admin.js <email> [--reset-2fa]');
    process.exit(1);
  }
  await db.init();
  const tempPassword = crypto.randomBytes(12).toString('base64url');
  const { rows } = await db.query(
    `UPDATE admin_users SET password_hash = $2, must_change_password = true, failed_logins = 0,
            locked_until = NULL, disabled = false,
            totp_enabled = CASE WHEN $3 THEN false ELSE totp_enabled END,
            totp_secret_enc = CASE WHEN $3 THEN NULL ELSE totp_secret_enc END,
            totp_last_counter = CASE WHEN $3 THEN NULL ELSE totp_last_counter END,
            updated_at = now()
      WHERE lower(email) = lower($1) RETURNING id`,
    [email, await auth.hashPassword(tempPassword), reset2fa]
  );
  if (!rows[0]) {
    console.error(`No admin with email ${email}.`);
    process.exit(1);
  }
  await db.query('DELETE FROM admin_sessions WHERE user_id = $1', [rows[0].id]);
  await db.query(
    `INSERT INTO audit_log (actor_email, action, target, details) VALUES ('cli', 'user.reset', $1, $2)`,
    [`admin_user:${rows[0].id}`, JSON.stringify({ email, reset2fa, via: 'reset-admin.js' })]
  );
  console.log(`\nReset ${email}${reset2fa ? ' (2FA turned off)' : ''}`);
  console.log(`Temporary password: ${tempPassword}\n`);
}

main()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => db.close());
