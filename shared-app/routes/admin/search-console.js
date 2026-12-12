// /admin/search-console: Google Search Console data for our 3 domains
// (clicks, impressions, CTR, position, top queries, pages, countries,
// devices), copied into PostgreSQL every 6 hours by lib/gsc.js.

const express = require('express');
const db = require('../../lib/db');
const auth = require('../../lib/auth');
const gsc = require('../../lib/gsc');
const { wrap, str, DOMAINS, qs } = require('./helpers');

const router = express.Router();
const RANGES = { '7': 'Last 7 days', '28': 'Last 28 days', '90': 'Last 3 months', '180': 'Last 6 months', '480': 'Last 16 months' };

const COUNTRY = new Intl.DisplayNames(['en'], { type: 'region' });
function countryName(code) {
  // Search Console uses ISO 3166-1 alpha-3 codes; show the code if unknown.
  const map = { gbr: 'GB', usa: 'US', pak: 'PK', ind: 'IN', aus: 'AU', can: 'CA', are: 'AE', sau: 'SA', irl: 'IE', nzl: 'NZ', deu: 'DE', fra: 'FR', nga: 'NG', mys: 'MY', sgp: 'SG', bgd: 'BD', qat: 'QA', kwt: 'KW', omn: 'OM', bhr: 'BH', chn: 'CN', hkg: 'HK', nld: 'NL', esp: 'ES', ita: 'IT', phl: 'PH', zaf: 'ZA', egy: 'EG', ken: 'KE', lka: 'LK', npl: 'NP', tur: 'TR', idn: 'ID' };
  const a2 = map[String(code).toLowerCase()];
  try { return a2 ? COUNTRY.of(a2) : String(code).toUpperCase(); } catch { return String(code).toUpperCase(); }
}

router.get('/search-console', wrap(async (req, res) => {
  const days = RANGES[req.query.days] ? req.query.days : '28';
  const site = DOMAINS.includes(req.query.site) ? req.query.site : '';
  const q = str(req.query.q, 100);
  // Compare with the same number of days before.
  const P = [site || null, Number(days)];
  const base = `FROM gsc_rows WHERE ($1::text IS NULL OR site_domain = $1)`;
  const last = `(SELECT max(date) FROM gsc_rows)`;
  const cur = `date > ${last} - $2::int`;
  const prev = `date <= ${last} - $2::int AND date > ${last} - 2 * $2::int`;
  const agg = `sum(clicks)::int AS clicks, sum(impressions)::int AS impressions,
               CASE WHEN sum(impressions) > 0 THEN sum(clicks)::float / sum(impressions) END AS ctr,
               CASE WHEN sum(impressions) > 0 THEN sum(position * impressions) / sum(impressions) END AS position`;

  const [totals, prevTotals, series, perSite, queries, pages, countries, devices, lastSync, latest] = await Promise.all([
    db.query(`SELECT ${agg} ${base} AND dim = 'total' AND ${cur}`, P),
    db.query(`SELECT ${agg} ${base} AND dim = 'total' AND ${prev}`, P),
    db.query(`SELECT to_char(date, 'DD Mon') AS label, ${agg} ${base} AND dim = 'total' AND ${cur} GROUP BY date ORDER BY date`, P),
    db.query(`SELECT site_domain, ${agg} ${base} AND dim = 'total' AND ${cur} GROUP BY site_domain ORDER BY clicks DESC`, P),
    db.query(`SELECT key, ${agg} ${base} AND dim = 'query' AND ${cur} ${q ? 'AND key ILIKE $3' : ''}
              GROUP BY key ORDER BY clicks DESC, impressions DESC LIMIT 100`, q ? [...P, `%${q}%`] : P),
    db.query(`SELECT key, ${agg} ${base} AND dim = 'page' AND ${cur} GROUP BY key ORDER BY clicks DESC, impressions DESC LIMIT 50`, P),
    db.query(`SELECT key, ${agg} ${base} AND dim = 'country' AND ${cur} GROUP BY key ORDER BY clicks DESC, impressions DESC LIMIT 15`, P),
    db.query(`SELECT key, ${agg} ${base} AND dim = 'device' AND ${cur} GROUP BY key ORDER BY clicks DESC`, P),
    db.query('SELECT * FROM gsc_sync_log ORDER BY id DESC LIMIT 5'),
    db.query('SELECT max(date) AS d FROM gsc_rows'),
  ]);

  res.render('admin/search-console', {
    active: 'gsc', title: 'Search Console', days, site, q, RANGES, DOMAINS, qs,
    configured: gsc.isConfigured(), serviceEmail: gsc.serviceAccountEmail(), syncing: gsc.isSyncing(),
    t: totals.rows[0], p: prevTotals.rows[0], series: series.rows, perSite: perSite.rows,
    queries: queries.rows, pages: pages.rows, devices: devices.rows,
    countries: countries.rows.map((r) => ({ ...r, name: countryName(r.key) })),
    syncs: lastSync.rows, latestDate: latest.rows[0].d, ok: str(req.query.ok, 30), error: str(req.query.error, 300),
  });
}));

router.post('/search-console/sync', wrap(async (req, res) => {
  if (!gsc.isConfigured()) return res.redirect('/admin/search-console?error=No%20key%20file');
  if (gsc.isSyncing()) return res.redirect('/admin/search-console?ok=running');
  await auth.audit(req, 'gsc.sync_started');
  // Runs in the background; the page shows progress in the sync log.
  gsc.sync({ days: req.body.full === '1' ? 480 : undefined }).catch((err) => console.error('[gsc] manual sync failed:', err.message));
  res.redirect('/admin/search-console?ok=started');
}));

module.exports = router;
