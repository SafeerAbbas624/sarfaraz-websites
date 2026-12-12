// /admin core: sign-in, dashboard, account security, admin users and the
// audit log. Feature areas (reviews, analytics, orders, content, search console)
// live in routes/admin/*.js and are mounted at the end of this file.

const express = require('express');
const db = require('../lib/db');
const auth = require('../lib/auth');
const { sites } = require('../config/sites');
const gsc = require('../lib/gsc');
const { LEAD_TYPES, EVENT_LABELS, ORDER_STATUSES, TZ } = require('./admin/helpers');
const {
  adminHeaders, requireDatabase, loadAdmin, sameOrigin, csrf, requireAdmin, requireOwner,
  tooManyAttempts, recordAttempt,
} = require('../middleware/adminAuth');

const router = express.Router();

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
  res.locals.adminHost = res.locals.site.domain;
  next();
});
router.use(adminHeaders);
router.use(requireDatabase);
router.use(sameOrigin);
router.use(loadAdmin);

// ---------------- sign in ----------------

router.get('/login', (req, res) => {
  if (req.admin) return res.redirect('/admin');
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
  const token = await auth.createSession(user.id, { ip: req.ip, userAgent: req.get('user-agent') });
  res.cookie(auth.SESSION_COOKIE, token, auth.sessionCookieOptions());
  await auth.audit(req, 'login.success', { user });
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
  res.redirect(req.admin.must_change_password ? '/admin' : '/admin/security?ok=password');
}));

// ---------------- dashboard ----------------

router.get('/', wrap(async (req, res) => {
  const leadList = LEAD_TYPES.map((t) => `'${t}'`).join(',');
  const today = `(date_trunc('day', now() AT TIME ZONE '${TZ()}') AT TIME ZONE '${TZ()}')`;
  const [{ rows: k }, { rows: perSite }, { rows: newOrders }, { rows: dueSoon }, { rows: pendingReviews }, { rows: recentLeads }, { rows: activity }] = await Promise.all([
    db.query(`SELECT
        (SELECT count(DISTINCT visitor_id)::int FROM page_views WHERE created_at >= ${today}) AS visitors_today,
        (SELECT count(DISTINCT visitor_id)::int FROM page_views WHERE created_at > now() - interval '7 days') AS visitors_7d,
        (SELECT count(DISTINCT visitor_id)::int FROM page_views WHERE created_at > now() - interval '5 minutes') AS live,
        (SELECT count(*)::int FROM events WHERE type IN (${leadList}) AND created_at >= ${today}) AS leads_today,
        (SELECT count(*)::int FROM events WHERE type IN (${leadList}) AND created_at > now() - interval '7 days') AS leads_7d,
        (SELECT count(*)::int FROM orders WHERE status = 'new') AS orders_new,
        (SELECT count(*)::int FROM orders WHERE status IN ('quoted','awaiting_payment','in_progress','delivered','revision')) AS orders_open,
        (SELECT count(*)::int FROM reviews WHERE status = 'pending') AS reviews_pending,
        (SELECT sum(clicks)::int FROM gsc_rows WHERE dim = 'total' AND date > (SELECT max(date) FROM gsc_rows) - 7) AS gsc_clicks_7d,
        (SELECT count(*)::int FROM audit_log WHERE action IN ('login.failed','login.locked') AND created_at > now() - interval '24 hours') AS failed_24h`),
    db.query(`SELECT d.domain AS site_domain,
        (SELECT count(DISTINCT visitor_id)::int FROM page_views p WHERE p.site_domain = d.domain AND p.created_at > now() - interval '7 days') AS visitors,
        (SELECT count(*)::int FROM events e WHERE e.site_domain = d.domain AND e.type IN (${leadList}) AND e.created_at > now() - interval '7 days') AS leads,
        (SELECT count(*)::int FROM orders o WHERE o.site_domain = d.domain AND o.created_at > now() - interval '7 days') AS orders,
        (SELECT round(avg(rating), 1)::float FROM reviews r WHERE r.site_domain = d.domain AND r.status = 'approved') AS rating,
        (SELECT sum(clicks)::int FROM gsc_rows g WHERE g.site_domain = d.domain AND g.dim = 'total' AND g.date > (SELECT max(date) FROM gsc_rows) - 7) AS gsc_clicks
      FROM unnest($1::text[]) AS d(domain)`, [Object.keys(sites)]),
    db.query(`SELECT id, ref, name, subject, site_domain, deadline, created_at FROM orders WHERE status = 'new' ORDER BY created_at DESC LIMIT 8`),
    db.query(`SELECT id, ref, name, status, deadline FROM orders
               WHERE status IN ('quoted','awaiting_payment','in_progress','revision') AND deadline IS NOT NULL AND deadline <= CURRENT_DATE + 3
               ORDER BY deadline LIMIT 8`),
    db.query(`SELECT id, name, rating, body, site_domain, submitted_at FROM reviews WHERE status = 'pending' ORDER BY submitted_at DESC LIMIT 5`),
    db.query(`SELECT type, site_domain, path, visitor_id, label, created_at FROM events WHERE type IN (${leadList}) ORDER BY created_at DESC LIMIT 8`),
    db.query(`SELECT action, actor_email, target, ip, created_at, details FROM audit_log ORDER BY created_at DESC LIMIT 6`),
  ]);
  res.render('admin/dashboard', {
    active: 'dashboard', title: 'Dashboard', k: k[0], perSite, newOrders, dueSoon, pendingReviews, recentLeads, activity,
    EVENT_LABELS, ORDER_STATUSES, gscConfigured: gsc.isConfigured(),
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
    `SELECT id, email, name, role, disabled, must_change_password, locked_until, last_login_at, last_login_ip, created_at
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
      `SELECT id, email, name, role, disabled, must_change_password, locked_until, last_login_at, last_login_ip, created_at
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

router.post('/users/:id/:action(disable|enable|unlock|reset-password)', requireOwner, wrap(async (req, res) => {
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
  }[action];
  let tempPassword = null;
  if (action === 'reset-password') {
    tempPassword = require('crypto').randomBytes(12).toString('base64url');
    await db.query(
      `UPDATE admin_users SET password_hash = $2, must_change_password = true, failed_logins = 0,
              locked_until = NULL, updated_at = now() WHERE id = $1`,
      [id, await auth.hashPassword(tempPassword)]
    );
  } else {
    await db.query(sql, [id]);
  }
  if (action === 'disable' || action === 'reset-password') {
    await db.query('DELETE FROM admin_sessions WHERE user_id = $1', [id]);
  }
  await auth.audit(req, `user.${action.replace('-', '_')}`, { target: `admin_user:${id}` });
  if (tempPassword) {
    // Shown once, to the owner who reset it, to pass on privately.
    const { rows: users } = await db.query(
      `SELECT id, email, name, role, disabled, must_change_password, locked_until, last_login_at, last_login_ip, created_at
         FROM admin_users ORDER BY created_at`
    );
    const target = users.find((u) => u.id === id);
    return res.render('admin/users', {
      active: 'users', users, error: null, ok: '', form: {},
      tempPassword: { email: target ? target.email : '', password: tempPassword },
    });
  }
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

// ---------------- feature areas ----------------
router.use(require('./admin/orders'));
router.use(require('./admin/reviews'));
router.use(require('./admin/analytics'));
router.use(require('./admin/search-console'));
router.use(require('./admin/content'));

router.use((req, res) => {
  res.status(404).render('admin/error', { title: 'Not found', message: 'That admin page does not exist.' });
});

// Errors inside /admin: log them and show a plain error page.
// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  console.error('[admin] error on', req.method, req.originalUrl, err);
  res.status(500).render('admin/error', { title: 'Something went wrong', message: 'The error has been logged. Try again, or go back to the dashboard.' });
});

module.exports = router;
