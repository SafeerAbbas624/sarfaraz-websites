// Middleware for the /admin area: availability check, no-cache headers,
// session loading, sign-in gates (password change, 2FA) and CSRF protection.

const crypto = require('crypto');
const db = require('../lib/db');
const auth = require('../lib/auth');

// Admin pages must never be cached or indexed.
function adminHeaders(req, res, next) {
  res.set({
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Frame-Options': 'DENY',
  });
  next();
}

// The public sites run without a database; the admin area needs one.
function requireDatabase(req, res, next) {
  if (!db.isReady() || !auth.encryptionKey()) {
    return res.status(503).render('admin/unavailable', {
      reason: !db.isReady() ? 'The database is not configured or not reachable.' : 'ADMIN_ENCRYPTION_KEY is not set.',
    });
  }
  next();
}

async function loadAdmin(req, res, next) {
  try {
    const token = auth.readCookie(req, auth.SESSION_COOKIE);
    const session = await auth.loadSession(token);
    if (session) {
      req.admin = session;
      res.locals.admin = session;
      res.locals.csrfToken = session.csrf_token;
    } else if (token) {
      res.clearCookie(auth.SESSION_COOKIE, { path: '/admin' });
    }
    next();
  } catch (err) {
    next(err);
  }
}

// Every state-changing request must come from a page on this same host.
// SameSite=Strict cookies already block most cross-site posts; this is a second check.
function sameOrigin(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const source = req.get('origin') || req.get('referer');
  let ok = false;
  if (source) {
    try { ok = new URL(source).host === req.get('host'); } catch { ok = false; }
  }
  if (!ok) return res.status(403).type('text/plain').send('Forbidden: cross-site request blocked.');
  next();
}

function csrf(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const sent = Buffer.from(String((req.body && req.body._csrf) || ''));
  const expected = Buffer.from(String((req.admin && req.admin.csrf_token) || ''));
  if (!expected.length || sent.length !== expected.length || !crypto.timingSafeEqual(sent, expected)) {
    return res.status(403).type('text/plain').send('Forbidden: the form expired. Go back, reload the page and try again.');
  }
  next();
}

// Pages a signed-in admin may open before finishing the required steps.
const PASSWORD_STEP = ['/change-password', '/logout'];
const MFA_SETUP_STEP = ['/setup-2fa', '/logout'];

function requireAdmin(req, res, next) {
  const a = req.admin;
  if (!a) {
    const nextUrl = req.method === 'GET' ? `?next=${encodeURIComponent(req.originalUrl)}` : '';
    return res.redirect(`/admin/login${nextUrl}`);
  }
  if (a.totp_enabled && !a.mfa_passed) return res.redirect('/admin/2fa');
  if (a.must_change_password && !PASSWORD_STEP.includes(req.path)) return res.redirect('/admin/change-password');
  if (!a.must_change_password && !a.totp_enabled && !MFA_SETUP_STEP.includes(req.path)) {
    return res.redirect('/admin/setup-2fa');
  }
  next();
}

function requireOwner(req, res, next) {
  if (req.admin && req.admin.role === 'owner') return next();
  res.status(403).render('admin/error', { title: 'Not allowed', message: 'Only the owner account can do this.' });
}

// Per-IP limit on sign-in attempts (password and 2FA), on top of the
// per-account lockout. In memory, so it resets on restart.
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const ATTEMPT_MAX = 20;
const attempts = new Map();

function tooManyAttempts(ip) {
  const now = Date.now();
  const recent = (attempts.get(ip) || []).filter((t) => now - t < ATTEMPT_WINDOW_MS);
  attempts.set(ip, recent);
  return recent.length >= ATTEMPT_MAX;
}

function recordAttempt(ip) {
  const list = attempts.get(ip) || [];
  list.push(Date.now());
  attempts.set(ip, list);
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, times] of attempts) {
    if (!times.some((t) => now - t < ATTEMPT_WINDOW_MS)) attempts.delete(ip);
  }
}, 10 * 60 * 1000).unref();

module.exports = {
  adminHeaders, requireDatabase, loadAdmin, sameOrigin, csrf, requireAdmin, requireOwner,
  tooManyAttempts, recordAttempt,
};
