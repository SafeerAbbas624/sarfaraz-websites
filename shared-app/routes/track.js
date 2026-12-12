// Endpoints the tracking script (public/js/t.js) calls. They always answer
// quickly and never break the page: if the database is down, they do nothing.
//
//   POST /t/pv     a page was opened          -> { id }
//   POST /t/leave  time on page, scroll depth
//   POST /t/ev     a click on WhatsApp / email / sample / quote button

const express = require('express');
const db = require('../lib/db');
const t = require('../lib/tracking');

const router = express.Router();

// sendBeacon posts text/plain; accept any small body and parse it as JSON.
const body = express.text({ type: '*/*', limit: '4kb' });

const EVENT_TYPES = new Set(['whatsapp_click', 'email_click', 'phone_click', 'sample_download', 'sample_preview', 'quote_cta', 'review_cta', 'outbound_click']);

// Per-IP cap so a script cannot flood the tables.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 300;
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.start > WINDOW_MS) {
    hits.set(ip, { start: now, n: 1 });
    return false;
  }
  h.n += 1;
  return h.n > MAX_PER_WINDOW;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, h] of hits) if (now - h.start > WINDOW_MS) hits.delete(ip);
}, WINDOW_MS).unref();

const s = (v, max) => (typeof v === 'string' && v ? v.slice(0, max) : null);

function parse(req) {
  try {
    return JSON.parse(req.body || '{}');
  } catch {
    return {};
  }
}

function skip(req) {
  return !db.isReady() || limited(req.ip) || t.isBot(req.get('user-agent')) || req.get('sec-gpc') === '1';
}

router.post('/t/pv', body, async (req, res) => {
  if (skip(req)) return res.status(204).end();
  try {
    const d = parse(req);
    const site = res.locals.site;
    const path = s(d.path, 500) || '/';
    if (path.startsWith('/admin')) return res.status(204).end();
    const params = new URLSearchParams(s(d.query, 1000) || '');
    const ua = req.get('user-agent') || '';
    const { browser, os, device } = t.parseUserAgent(ua);
    const ref = s(d.ref, 1000);
    const { rows } = await db.query(
      `INSERT INTO page_views (site_domain, visitor_id, path, query, title, referrer, referrer_host,
         utm_source, utm_medium, utm_campaign, utm_term, utm_content, ip, country, user_agent, browser, os, device,
         screen, viewport, language, timezone)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id`,
      [site.domain, await t.visitorId(req, site.domain), path, s(d.query, 1000), s(d.title, 300), ref,
        t.referrerHost(ref, site.domain),
        s(params.get('utm_source'), 100), s(params.get('utm_medium'), 100), s(params.get('utm_campaign'), 150),
        s(params.get('utm_term'), 150), s(params.get('utm_content'), 150),
        req.ip, t.countryFrom(req), ua.slice(0, 400), browser, os, device,
        s(d.screen, 20), s(d.viewport, 20), s(d.lang, 20), s(d.tz, 60)]
    );
    res.json({ id: String(rows[0].id) });
  } catch (err) {
    console.error('[track] pv', err.message);
    res.status(204).end();
  }
});

router.post('/t/leave', body, async (req, res) => {
  res.status(204).end();
  if (skip(req)) return;
  try {
    const d = parse(req);
    const id = /^\d{1,18}$/.test(String(d.id)) ? d.id : null;
    if (!id) return;
    const duration = Math.max(0, Math.min(Number(d.duration) || 0, 6 * 60 * 60 * 1000));
    const scroll = Math.max(0, Math.min(Number(d.scroll) || 0, 100));
    // Only the visitor who opened the page can update it, and only for a day.
    await db.query(
      `UPDATE page_views SET duration_ms = GREATEST(COALESCE(duration_ms, 0), $3),
              max_scroll = GREATEST(COALESCE(max_scroll, 0), $4)
        WHERE id = $1 AND visitor_id = $2 AND created_at > now() - interval '1 day'`,
      [id, await t.visitorId(req, res.locals.site.domain), Math.round(duration), Math.round(scroll)]
    );
  } catch (err) {
    console.error('[track] leave', err.message);
  }
});

router.post('/t/ev', body, async (req, res) => {
  res.status(204).end();
  if (skip(req)) return;
  try {
    const d = parse(req);
    if (!EVENT_TYPES.has(d.type)) return;
    const site = res.locals.site;
    const vid = await t.visitorId(req, site.domain);
    const pv = /^\d{1,18}$/.test(String(d.pv)) ? d.pv : null;
    await db.query(
      `INSERT INTO events (site_domain, visitor_id, page_view_id, type, label, href, path, ip)
       VALUES ($1, $2, (SELECT id FROM page_views WHERE id = $3 AND visitor_id = $2), $4, $5, $6, $7, $8)`,
      [site.domain, vid, pv, d.type, s(d.label, 200), s(d.href, 500), s(d.path, 500), req.ip]
    );
  } catch (err) {
    console.error('[track] ev', err.message);
  }
});

// Server-side events (quote form, review form) use this.
async function recordServerEvent(req, type, label) {
  if (!db.isReady()) return;
  try {
    const site = req.res.locals.site;
    await db.query(
      'INSERT INTO events (site_domain, visitor_id, type, label, path, ip) VALUES ($1, $2, $3, $4, $5, $6)',
      [site.domain, await t.visitorId(req, site.domain), type, (label || '').slice(0, 200), req.path, req.ip]
    );
  } catch (err) {
    console.error('[track] server event', err.message);
  }
}

module.exports = router;
module.exports.recordServerEvent = recordServerEvent;
