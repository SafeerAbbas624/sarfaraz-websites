// /admin/analytics, /admin/visitors, /admin/visitors/:id and /admin/leads:
// traffic, sources, pages, devices, each visitor's journey, and every
// WhatsApp / email click and quote request.

const express = require('express');
const db = require('../../lib/db');
const { sourceName } = require('../../lib/tracking');
const { wrap, str, TZ, DOMAINS, RANGES, rangeAndSite, qs, pct, duration, EVENT_LABELS, LEAD_TYPES } = require('./helpers');

const router = express.Router();

router.get('/analytics', wrap(async (req, res) => {
  const f = rangeAndSite(req, '7d');
  const P = [f.siteParam];
  const pv = `FROM page_views WHERE created_at >= ${f.sinceSql} AND ($1::text IS NULL OR site_domain = $1)`;
  const ev = `FROM events WHERE created_at >= ${f.sinceSql} AND ($1::text IS NULL OR site_domain = $1)`;
  const bucket = f.days === 0 ? 'hour' : 'day';
  const leadList = LEAD_TYPES.map((t) => `'${t}'`).join(',');

  const [totals, series, pages, sources, campaigns, devices, browsers, oses, countries, leadsByType, leadsByPage, live, bySite] = await Promise.all([
    db.query(`SELECT count(*)::int AS views, count(DISTINCT visitor_id)::int AS visitors,
                avg(duration_ms) FILTER (WHERE duration_ms > 0)::int AS avg_ms,
                avg(max_scroll) FILTER (WHERE max_scroll IS NOT NULL)::int AS avg_scroll ${pv}`, P),
    db.query(`WITH grid AS (
                SELECT generate_series(date_trunc('${bucket}', (${f.sinceSql}) AT TIME ZONE '${TZ()}'),
                                       date_trunc('${bucket}', now() AT TIME ZONE '${TZ()}'), interval '1 ${bucket}') AS b),
              v AS (SELECT date_trunc('${bucket}', created_at AT TIME ZONE '${TZ()}') AS b, count(*) AS views,
                           count(DISTINCT visitor_id) AS visitors ${pv} GROUP BY 1),
              l AS (SELECT date_trunc('${bucket}', created_at AT TIME ZONE '${TZ()}') AS b, count(*) AS leads
                    ${ev} AND type IN (${leadList}) GROUP BY 1)
              SELECT to_char(grid.b, '${bucket === 'hour' ? 'HH24:00' : 'DD Mon'}') AS label,
                     COALESCE(v.views, 0)::int AS views, COALESCE(v.visitors, 0)::int AS visitors, COALESCE(l.leads, 0)::int AS leads
                FROM grid LEFT JOIN v USING (b) LEFT JOIN l USING (b) ORDER BY grid.b`, P),
    db.query(`SELECT path, count(*)::int AS views, count(DISTINCT visitor_id)::int AS visitors,
                avg(duration_ms) FILTER (WHERE duration_ms > 0)::int AS avg_ms, avg(max_scroll)::int AS scroll
              ${pv} GROUP BY path ORDER BY views DESC LIMIT 25`, P),
    db.query(`SELECT referrer_host, utm_source, count(DISTINCT visitor_id)::int AS visitors ${pv}
              GROUP BY referrer_host, utm_source ORDER BY visitors DESC LIMIT 200`, P),
    db.query(`SELECT utm_source, utm_medium, utm_campaign, count(DISTINCT visitor_id)::int AS visitors ${pv}
              AND utm_campaign IS NOT NULL GROUP BY 1, 2, 3 ORDER BY visitors DESC LIMIT 20`, P),
    db.query(`SELECT device AS k, count(DISTINCT visitor_id)::int AS n ${pv} GROUP BY 1 ORDER BY 2 DESC`, P),
    db.query(`SELECT browser AS k, count(DISTINCT visitor_id)::int AS n ${pv} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, P),
    db.query(`SELECT os AS k, count(DISTINCT visitor_id)::int AS n ${pv} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, P),
    db.query(`SELECT COALESCE(country, timezone, 'Unknown') AS k, count(DISTINCT visitor_id)::int AS n ${pv}
              GROUP BY 1 ORDER BY 2 DESC LIMIT 12`, P),
    db.query(`SELECT type, count(*)::int AS n ${ev} GROUP BY type ORDER BY n DESC`, P),
    db.query(`SELECT path, count(*)::int AS n ${ev} AND type IN (${leadList}) GROUP BY path ORDER BY n DESC LIMIT 10`, P),
    db.query(`SELECT count(DISTINCT visitor_id)::int AS n FROM page_views WHERE created_at > now() - interval '5 minutes'
              AND ($1::text IS NULL OR site_domain = $1)`, P),
    db.query(`SELECT site_domain, count(*)::int AS views, count(DISTINCT visitor_id)::int AS visitors ${pv} GROUP BY 1 ORDER BY 1`, P),
  ]);

  // Group raw referrers into named sources.
  const srcMap = new Map();
  for (const r of sources.rows) {
    const name = sourceName(r.referrer_host, r.utm_source);
    srcMap.set(name, (srcMap.get(name) || 0) + r.visitors);
  }
  const sourceRows = [...srcMap.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n).slice(0, 15);

  const t = totals.rows[0];
  const leads = leadsByType.rows.filter((r) => LEAD_TYPES.includes(r.type)).reduce((n, r) => n + r.n, 0);
  res.render('admin/analytics', {
    active: 'analytics', title: 'Analytics', f, RANGES, DOMAINS, qs, pct, duration, EVENT_LABELS,
    totals: t, leads, conversion: pct(leads, t.visitors), series: series.rows, bucket,
    pages: pages.rows, sourceRows, campaigns: campaigns.rows, devices: devices.rows, browsers: browsers.rows,
    oses: oses.rows, countries: countries.rows, events: leadsByType.rows, leadsByPage: leadsByPage.rows,
    live: live.rows[0].n, bySite: bySite.rows,
  });
}));

router.get('/visitors', wrap(async (req, res) => {
  const f = rangeAndSite(req, 'today');
  const onlyLeads = req.query.leads === '1';
  const { rows } = await db.query(
    `WITH v AS (
       SELECT visitor_id, site_domain, min(created_at) AS first_at, max(created_at) AS last_at, count(*)::int AS views,
              sum(COALESCE(duration_ms, 0))::bigint AS total_ms,
              (array_agg(path ORDER BY created_at))[1] AS landing,
              (array_agg(referrer_host ORDER BY created_at))[1] AS ref_host,
              (array_agg(utm_source ORDER BY created_at))[1] AS utm_source,
              max(device) AS device, max(browser) AS browser, max(os) AS os, max(ip) AS ip,
              max(COALESCE(country, timezone)) AS place
         FROM page_views WHERE created_at >= ${f.sinceSql} AND ($1::text IS NULL OR site_domain = $1)
        GROUP BY visitor_id, site_domain)
     SELECT v.*, (SELECT string_agg(DISTINCT e.type, ',') FROM events e
                   WHERE e.visitor_id = v.visitor_id AND e.type IN (${LEAD_TYPES.map((x) => `'${x}'`).join(',')})) AS lead_types
       FROM v ${onlyLeads ? `WHERE EXISTS (SELECT 1 FROM events e WHERE e.visitor_id = v.visitor_id AND e.type IN (${LEAD_TYPES.map((x) => `'${x}'`).join(',')}))` : ''}
      ORDER BY last_at DESC LIMIT 300`,
    [f.siteParam]
  );
  res.render('admin/visitors', {
    active: 'visitors', title: 'Visitors', f, RANGES, DOMAINS, qs, duration, EVENT_LABELS, onlyLeads,
    visitors: rows.map((r) => ({ ...r, source: sourceName(r.ref_host, r.utm_source) })),
  });
}));

router.get('/visitors/:vid', wrap(async (req, res) => {
  const vid = /^[0-9a-f]{16}$/.test(req.params.vid) ? req.params.vid : null;
  if (!vid) return res.redirect('/admin/visitors');
  const [{ rows: views }, { rows: events }, { rows: orders }, { rows: reviews }] = await Promise.all([
    db.query('SELECT * FROM page_views WHERE visitor_id = $1 ORDER BY created_at', [vid]),
    db.query('SELECT * FROM events WHERE visitor_id = $1 ORDER BY created_at', [vid]),
    db.query('SELECT id, ref, name, status, created_at FROM orders WHERE visitor_id = $1 ORDER BY created_at', [vid]),
    db.query('SELECT id, name, rating, status, submitted_at FROM reviews WHERE visitor_id = $1', [vid]),
  ]);
  const timeline = [
    ...views.map((v) => ({ at: v.created_at, kind: 'view', v })),
    ...events.map((e) => ({ at: e.created_at, kind: 'event', e })),
  ].sort((a, b) => new Date(a.at) - new Date(b.at) || (a.kind === 'view' ? -1 : 1));
  const first = views[0] || {};
  res.render('admin/visitor', {
    active: 'visitors', title: 'Visitor journey', vid, timeline, first, orders, reviews, duration, EVENT_LABELS,
    source: sourceName(first.referrer_host, first.utm_source),
    totalMs: views.reduce((n, v) => n + (v.duration_ms || 0), 0),
  });
}));

router.get('/leads', wrap(async (req, res) => {
  const f = rangeAndSite(req, '30d');
  const type = LEAD_TYPES.includes(req.query.type) ? req.query.type : '';
  const { rows } = await db.query(
    `SELECT e.*, (SELECT path FROM page_views p WHERE p.visitor_id = e.visitor_id ORDER BY created_at LIMIT 1) AS landing,
            (SELECT referrer_host FROM page_views p WHERE p.visitor_id = e.visitor_id ORDER BY created_at LIMIT 1) AS ref_host,
            (SELECT utm_source FROM page_views p WHERE p.visitor_id = e.visitor_id ORDER BY created_at LIMIT 1) AS utm_source,
            (SELECT device FROM page_views p WHERE p.visitor_id = e.visitor_id ORDER BY created_at LIMIT 1) AS device,
            (SELECT count(*)::int FROM page_views p WHERE p.visitor_id = e.visitor_id) AS views,
            (SELECT id FROM orders o WHERE o.ref = e.label LIMIT 1) AS order_id
       FROM events e
      WHERE e.created_at >= ${f.sinceSql} AND ($1::text IS NULL OR e.site_domain = $1)
        AND e.type ${type ? '= $2' : `IN (${LEAD_TYPES.map((x) => `'${x}'`).join(',')})`}
      ORDER BY e.created_at DESC LIMIT 500`,
    type ? [f.siteParam, type] : [f.siteParam]
  );
  res.render('admin/leads', {
    active: 'leads', title: 'Leads', f, RANGES, DOMAINS, qs, EVENT_LABELS, LEAD_TYPES, type,
    leads: rows.map((r) => ({ ...r, source: sourceName(r.ref_host, r.utm_source) })),
  });
}));

module.exports = router;
