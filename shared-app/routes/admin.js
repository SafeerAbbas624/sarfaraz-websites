// /admin: sign-in (password + 2FA), dashboard, account security, admin users
// and the audit log. Mounted at /admin in server.js.

const express = require('express');
const QRCode = require('qrcode');
const db = require('../lib/db');
const auth = require('../lib/auth');
const { sites } = require('../config/sites');
const { readReviews } = require('../content/shared/reviews');
const {
  adminHeaders, requireDatabase, loadAdmin, sameOrigin, csrf, requireAdmin, requireOwner,
  tooManyAttempts, recordAttempt,
} = require('../middleware/adminAuth');

const router = express.Router();
const ISSUER = 'CS Assignment Help Admin';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const str = (v) => (typeof v === 'string' ? v : '');

// Only allow redirects to admin pages on this site.
function safeNext(v) {
  const s = str(v);
  return /^\/admin(\/[^\s\\]*)?$/.test(s) && !s.startsWith('//') ? s : '/admin';
}

// Date format used across admin pages, e.g. "12 Dec 2026, 20:15" (server time zone).
function fmt(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    timeZone: process.env.ADMIN_TIMEZONE || 'Asia/Karachi',
  });
}

router.use((req, res, next) => {
  res.locals.fmt = fmt;
  next();
});
router.use(adminHeaders);
router.use(requireDatabase);
router.use(sameOrigin);
router.use(loadAdmin);

// ---------------- sign in ----------------

router.get('/login', (req, res) => {
  if (req.admin && (req.admin.mfa_passed || !req.admin.totp_enabled)) return res.redirect('/admin');
  res.render('admin/login', { error: null, email: '', next: safeNext(req.query.next) });
});

router.post('/login', wrap(async (req, res) => {
  const email = str(req.body.email).trim().slice(0, 200);
  const password = str(req.body.password).slice(0, 200);
  const nextUrl = safeNext(req.body.next);
  const fail = (msg, status = 401) => res.status(status).render('admin/login', { error: msg, email, next: nextUrl });
  const generic = 'Email or password is wrong.';

  if (tooManyAttempts(req.ip)) {
    await auth.audit(req, 'login.blocked_ip', { details: { email } });
    return fail('Too many attempts from your network. Wait 15 minutes and try again.', 429);
  }
  recordAttempt(req.ip);

  const { rows } = await db.query('SELECT * FROM admin_users WHERE lower(email) = lower($1)', [email]);
  const user = rows[0];
  if (!user) {
    await auth.verifyPassword(password, await auth.dummyHash());
    await auth.audit(req, 'login.failed', { details: { email, reason: 'unknown_email' } });
    return fail(generic);
  }
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    await auth.audit(req, 'login.failed', { user, details: { reason: 'locked' } });
    return fail('This account is locked after too many wrong passwords. Try again in 15 minutes.', 423);
  }

  const ok = await auth.verifyPassword(password, user.password_hash);
  if (!ok || user.disabled) {
    if (!ok) {
      const failed = user.failed_logins + 1;
      const lock = failed >= auth.MAX_FAILED_LOGINS;
      await db.query(
        `UPDATE admin_users SET failed_logins = $2,
           locked_until = CASE WHEN $3 THEN now() + ($4 || ' milliseconds')::interval ELSE locked_until END
         WHERE id = $1`,
        [user.id, lock ? 0 : failed, lock, String(auth.LOCK_MS)]
      );
      await auth.audit(req, lock ? 'login.locked' : 'login.failed', { user, details: { reason: 'bad_password', attempt: failed } });
    } else {
      await auth.audit(req, 'login.failed', { user, details: { reason: 'disabled' } });
    }
    return fail(generic);
  }

  await db.query(
    'UPDATE admin_users SET failed_logins = 0, locked_until = NULL, last_login_at = now(), last_login_ip = $2 WHERE id = $1',
    [user.id, req.ip]
  );
  const token = await auth.createSession(user.id, {
    mfaPassed: false, ip: req.ip, userAgent: req.get('user-agent'),
  });
  res.cookie(auth.SESSION_COOKIE, token, auth.sessionCookieOptions());
  await auth.audit(req, user.totp_enabled ? 'login.password_ok' : 'login.success', { user });
  if (user.totp_enabled) return res.redirect(`/admin/2fa?next=${encodeURIComponent(nextUrl)}`);
  res.redirect(nextUrl);
}));

router.get('/2fa', (req, res) => {
  if (!req.admin) return res.redirect('/admin/login');
  if (req.admin.mfa_passed || !req.admin.totp_enabled) return res.redirect('/admin');
  res.render('admin/two-factor', { error: null, next: safeNext(req.query.next) });
});

router.post('/2fa', csrf, wrap(async (req, res) => {
  if (!req.admin) return res.redirect('/admin/login');
  if (req.admin.mfa_passed || !req.admin.totp_enabled) return res.redirect('/admin');
  const nextUrl = safeNext(req.body.next);
  const fail = (msg, status = 401) => res.status(status).render('admin/two-factor', { error: msg, next: nextUrl });

  if (tooManyAttempts(req.ip)) return fail('Too many attempts. Wait 15 minutes and try again.', 429);
  recordAttempt(req.ip);

  const { rows } = await db.query('SELECT totp_secret_enc, totp_last_counter FROM admin_users WHERE id = $1', [req.admin.user_id]);
  const secret = auth.decrypt(rows[0].totp_secret_enc);
  const counter = auth.verifyTotp(secret, req.body.code, rows[0].totp_last_counter);
  if (counter == null) {
    await auth.audit(req, 'mfa.failed');
    return fail('That code is wrong or already used. Enter the current 6-digit code from your app.');
  }
  await db.query('UPDATE admin_users SET totp_last_counter = $2 WHERE id = $1', [req.admin.user_id, counter]);
  await auth.markMfaPassed(req.admin.id_hash);
  await auth.audit(req, 'login.success', { details: { mfa: true } });
  res.redirect(nextUrl);
}));

router.post('/logout', csrf, wrap(async (req, res) => {
  if (req.admin) {
    await auth.audit(req, 'logout');
    await auth.destroySession(req.admin.id_hash);
  }
  res.clearCookie(auth.SESSION_COOKIE, { path: '/admin' });
  res.redirect('/admin/login');
}));

// Everything below needs a fully signed-in admin.
router.use(requireAdmin);
router.use(csrf);

// ---------------- first-run steps ----------------

router.get('/change-password', (req, res) => {
  res.render('admin/change-password', { error: null, forced: req.admin.must_change_password });
});

router.post('/change-password', wrap(async (req, res) => {
  const current = str(req.body.current_password);
  const next1 = str(req.body.new_password);
  const next2 = str(req.body.confirm_password);
  const render = (error, status = 400) =>
    res.status(status).render('admin/change-password', { error, forced: req.admin.must_change_password });

  const { rows } = await db.query('SELECT password_hash FROM admin_users WHERE id = $1', [req.admin.user_id]);
  if (!(await auth.verifyPassword(current, rows[0].password_hash))) {
    await auth.audit(req, 'password.change_failed');
    return render('Your current password is wrong.', 401);
  }
  const problem = auth.passwordProblem(next1);
  if (problem) return render(problem);
  if (next1 !== next2) return render('The two new passwords do not match.');
  if (next1 === current) return render('The new password must be different from the current one.');

  await db.query(
    'UPDATE admin_users SET password_hash = $2, must_change_password = false, updated_at = now() WHERE id = $1',
    [req.admin.user_id, await auth.hashPassword(next1)]
  );
  await auth.destroyOtherSessions(req.admin.user_id, req.admin.id_hash);
  await auth.audit(req, 'password.changed');
  res.redirect(req.admin.totp_enabled ? '/admin/security?ok=password' : '/admin/setup-2fa');
}));

// The new 2FA secret is held, encrypted, on the user row until confirmed.
router.get('/setup-2fa', wrap(async (req, res) => {
  if (req.admin.totp_enabled) return res.redirect('/admin/security');
  const secret = auth.generateTotpSecret();
  await db.query('UPDATE admin_users SET totp_secret_enc = $2 WHERE id = $1', [req.admin.user_id, auth.encrypt(secret)]);
  const uri = auth.totpUri(secret, req.admin.email, ISSUER);
  const qrSvg = await QRCode.toString(uri, { type: 'svg', margin: 1, width: 200 });
  res.render('admin/setup-2fa', { error: null, secret: secret.match(/.{1,4}/g).join(' '), qrSvg });
}));

router.post('/setup-2fa', wrap(async (req, res) => {
  if (req.admin.totp_enabled) return res.redirect('/admin/security');
  const { rows } = await db.query('SELECT totp_secret_enc FROM admin_users WHERE id = $1', [req.admin.user_id]);
  if (!rows[0].totp_secret_enc) return res.redirect('/admin/setup-2fa');
  const secret = auth.decrypt(rows[0].totp_secret_enc);
  const counter = auth.verifyTotp(secret, req.body.code, null);
  if (counter == null) {
    const uri = auth.totpUri(secret, req.admin.email, ISSUER);
    const qrSvg = await QRCode.toString(uri, { type: 'svg', margin: 1, width: 200 });
    return res.status(400).render('admin/setup-2fa', {
      error: 'That code did not match. Check the time on your phone is correct and try the newest code.',
      secret: secret.match(/.{1,4}/g).join(' '), qrSvg,
    });
  }
  await db.query(
    'UPDATE admin_users SET totp_enabled = true, totp_last_counter = $2, updated_at = now() WHERE id = $1',
    [req.admin.user_id, counter]
  );
  await auth.markMfaPassed(req.admin.id_hash);
  await auth.audit(req, 'mfa.enabled');
  res.redirect('/admin');
}));

// ---------------- dashboard ----------------

router.get('/', wrap(async (req, res) => {
  const reviews = readReviews();
  const perSite = Object.values(sites).map((s) => {
    const list = reviews.filter((r) => r.domain === s.domain);
    const avg = list.length ? list.reduce((n, r) => n + (Number(r.rating) || 0), 0) / list.length : null;
    return { domain: s.domain, theme: s.themeLabel, reviews: list.length, avg };
  });
  const latestReviews = reviews
    .slice()
    .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt))
    .slice(0, 5);

  const [{ rows: activity }, { rows: counts }] = await Promise.all([
    db.query(`SELECT action, actor_email, target, ip, created_at, details
                FROM audit_log ORDER BY created_at DESC LIMIT 8`),
    db.query(`SELECT
                (SELECT count(*) FROM admin_users WHERE NOT disabled)::int AS admins,
                (SELECT count(*) FROM admin_sessions WHERE expires_at > now())::int AS sessions,
                (SELECT count(*) FROM audit_log WHERE action IN ('login.failed','login.locked','mfa.failed')
                   AND created_at > now() - interval '24 hours')::int AS failed_24h`),
  ]);

  res.render('admin/dashboard', {
    active: 'dashboard', perSite, latestReviews, activity, counts: counts[0], totalReviews: reviews.length,
  });
}));

// ---------------- my account ----------------

router.get('/security', wrap(async (req, res) => {
  const { rows: sessions } = await db.query(
    `SELECT id_hash, ip, user_agent, created_at, last_seen_at FROM admin_sessions
      WHERE user_id = $1 AND expires_at > now() ORDER BY last_seen_at DESC`,
    [req.admin.user_id]
  );
  res.render('admin/security', { active: 'security', sessions, ok: str(req.query.ok) });
}));

router.post('/security/sessions/revoke-others', wrap(async (req, res) => {
  await auth.destroyOtherSessions(req.admin.user_id, req.admin.id_hash);
  await auth.audit(req, 'session.revoked_others');
  res.redirect('/admin/security?ok=sessions');
}));

// ---------------- admin users (owner only) ----------------

router.get('/users', requireOwner, wrap(async (req, res) => {
  const { rows: users } = await db.query(
    `SELECT id, email, name, role, totp_enabled, disabled, must_change_password, locked_until, last_login_at, last_login_ip, created_at
       FROM admin_users ORDER BY created_at`
  );
  res.render('admin/users', { active: 'users', users, error: null, ok: str(req.query.ok), form: {} });
}));

router.post('/users', requireOwner, wrap(async (req, res) => {
  const email = str(req.body.email).trim().toLowerCase().slice(0, 200);
  const name = str(req.body.name).trim().slice(0, 100);
  const role = req.body.role === 'owner' ? 'owner' : 'staff';
  const password = str(req.body.password);
  const renderError = async (error) => {
    const { rows: users } = await db.query(
      `SELECT id, email, name, role, totp_enabled, disabled, must_change_password, locked_until, last_login_at, last_login_ip, created_at
         FROM admin_users ORDER BY created_at`
    );
    res.status(400).render('admin/users', { active: 'users', users, error, ok: '', form: { email, name, role } });
  };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return renderError('Enter a valid email address.');
  const problem = auth.passwordProblem(password);
  if (problem) return renderError(problem);

  try {
    const { rows } = await db.query(
      `INSERT INTO admin_users (email, name, role, password_hash, must_change_password)
       VALUES ($1, $2, $3, $4, true) RETURNING id`,
      [email, name, role, await auth.hashPassword(password)]
    );
    await auth.audit(req, 'user.created', { target: `admin_user:${rows[0].id}`, details: { email, role } });
  } catch (err) {
    if (err.code === '23505') return renderError('An admin with that email already exists.');
    throw err;
  }
  res.redirect('/admin/users?ok=created');
}));

router.post('/users/:id/:action(disable|enable|unlock|reset-2fa)', requireOwner, wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const action = req.params.action;
  if (!id) return res.redirect('/admin/users');
  if (id === req.admin.user_id && action !== 'unlock') {
    return res.status(400).render('admin/error', { title: 'Not allowed', message: 'You cannot do that to your own account.' });
  }
  const sql = {
    disable: 'UPDATE admin_users SET disabled = true, updated_at = now() WHERE id = $1',
    enable: 'UPDATE admin_users SET disabled = false, updated_at = now() WHERE id = $1',
    unlock: 'UPDATE admin_users SET locked_until = NULL, failed_logins = 0, updated_at = now() WHERE id = $1',
    'reset-2fa': `UPDATE admin_users SET totp_enabled = false, totp_secret_enc = NULL, totp_last_counter = NULL,
                    updated_at = now() WHERE id = $1`,
  }[action];
  await db.query(sql, [id]);
  if (action === 'disable' || action === 'reset-2fa') {
    await db.query('DELETE FROM admin_sessions WHERE user_id = $1', [id]);
  }
  await auth.audit(req, `user.${action.replace('-', '_')}`, { target: `admin_user:${id}` });
  res.redirect(`/admin/users?ok=${action}`);
}));

// ---------------- audit log ----------------

router.get('/audit', wrap(async (req, res) => {
  const PAGE = 50;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const action = str(req.query.action).slice(0, 60);
  const q = str(req.query.q).trim().slice(0, 100);

  const where = [];
  const params = [];
  if (action) { params.push(`${action}%`); where.push(`action LIKE $${params.length}`); }
  if (q) {
    params.push(`%${q}%`);
    where.push(`(actor_email ILIKE $${params.length} OR ip ILIKE $${params.length} OR target ILIKE $${params.length} OR details::text ILIKE $${params.length})`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [{ rows }, { rows: total }, { rows: actions }] = await Promise.all([
    db.query(
      `SELECT id, actor_email, action, target, details, ip, user_agent, created_at FROM audit_log ${whereSql}
        ORDER BY created_at DESC, id DESC LIMIT ${PAGE + 1} OFFSET ${(page - 1) * PAGE}`,
      params
    ),
    db.query(`SELECT count(*)::int AS n FROM audit_log ${whereSql}`, params),
    db.query('SELECT DISTINCT split_part(action, \'.\', 1) AS a FROM audit_log ORDER BY 1'),
  ]);

  res.render('admin/audit', {
    active: 'audit',
    entries: rows.slice(0, PAGE),
    hasNext: rows.length > PAGE,
    page, action, q, total: total[0].n,
    actionGroups: actions.map((r) => r.a),
  });
}));

// Errors inside /admin: log them and show a plain error page.
// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  console.error('[admin] error on', req.method, req.originalUrl, err);
  res.status(500).render('admin/error', { title: 'Something went wrong', message: 'The error has been logged. Try again, or go back to the dashboard.' });
});

module.exports = router;
