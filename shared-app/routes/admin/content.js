// /admin/content: per-site contact details and announcement bar, and an
// editor for the wording of every page (stored as an override, with history
// and one-click reset to the default).

const express = require('express');
const db = require('../../lib/db');
const auth = require('../../lib/auth');
const content = require('../../lib/content');
const { sites } = require('../../config/sites');
const { wrap, str } = require('./helpers');

const router = express.Router();
const siteList = Object.values(sites);
const byKey = Object.fromEntries(siteList.map((s) => [s.key, s]));

router.get('/content', (req, res) => {
  res.render('admin/content', {
    active: 'content', title: 'Content', siteList, PAGES: content.PAGES,
    isOverridden: content.isOverridden, settingsFor: content.siteSettings, ok: str(req.query.ok, 30),
  });
});

router.post('/content/settings/:domain', wrap(async (req, res, next) => {
  const site = sites[req.params.domain];
  if (!site) return next();
  const b = req.body;
  const number = str(b.whatsappNumber, 20).replace(/\D/g, '');
  const email = str(b.email, 200);
  const link = str(b.announcementLink, 300);
  const value = {
    whatsappNumber: number || '',
    whatsappDisplay: str(b.whatsappDisplay, 40),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '',
    announcement: {
      enabled: b.announcementEnabled === 'on',
      text: str(b.announcementText, 300),
      link: /^(https?:\/\/|\/)/.test(link) ? link : '',
      linkText: str(b.announcementLinkText, 60),
    },
  };
  await content.saveSettings(site.domain, value);
  await auth.audit(req, 'content.settings_saved', { target: site.domain, details: value });
  res.redirect('/admin/content?ok=settings');
}));

function validPage(req) {
  const site = byKey[req.params.site];
  const page = Object.prototype.hasOwnProperty.call(content.PAGES, req.params.page) ? req.params.page : null;
  return site && page ? { site, page } : null;
}

router.get('/content/:site/:page', wrap(async (req, res, next) => {
  const v = validPage(req);
  if (!v) return next();
  const { rows: revisions } = await db.query(
    `SELECT r.id, r.created_at, r.data IS NULL AS was_reset, u.email FROM content_revisions r
       LEFT JOIN admin_users u ON u.id = r.admin_id WHERE site_key = $1 AND page = $2 ORDER BY created_at DESC LIMIT 20`,
    [v.site.key, v.page]
  );
  res.render('admin/content-edit', {
    active: 'content', title: `${content.PAGES[v.page]} · ${v.site.domain}`, siteRef: v.site, page: v.page,
    pageLabel: content.PAGES[v.page], json: JSON.stringify(content.get(v.site.key, v.page), null, 2),
    overridden: content.isOverridden(v.site.key, v.page), revisions, error: null, ok: str(req.query.ok, 30),
    previewPath: { home: '/', about: '/about/', services: '/services/', pricing: '/pricing/', caseStudies: '/case-studies/', contact: '/contact/', samples: '/samples/', review: '/leave-a-review/', quote: '/get-a-quote/', voice: '/' }[v.page],
  });
}));

router.post('/content/:site/:page', wrap(async (req, res, next) => {
  const v = validPage(req);
  if (!v) return next();
  let data;
  try {
    data = JSON.parse(typeof req.body.json === 'string' ? req.body.json : '');
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The content must be a { … } object.');
    // Keep the same top-level fields as the default so templates do not break.
    const missing = Object.keys(content.defaultContent(v.site.key, v.page)).filter((k) => !(k in data));
    if (missing.length) throw new Error(`These fields are missing: ${missing.join(', ')}. Use "Reset to default" if you need to start again.`);
  } catch (err) {
    const { rows: revisions } = await db.query(
      `SELECT r.id, r.created_at, r.data IS NULL AS was_reset, u.email FROM content_revisions r
         LEFT JOIN admin_users u ON u.id = r.admin_id WHERE site_key = $1 AND page = $2 ORDER BY created_at DESC LIMIT 20`,
      [v.site.key, v.page]
    );
    return res.status(400).render('admin/content-edit', {
      active: 'content', title: content.PAGES[v.page], siteRef: v.site, page: v.page, pageLabel: content.PAGES[v.page],
      json: String(req.body.json || ''), overridden: content.isOverridden(v.site.key, v.page), revisions,
      error: err instanceof SyntaxError ? `That is not valid JSON: ${err.message}` : err.message, ok: '', previewPath: '/',
    });
  }
  await content.saveOverride(v.site.key, v.page, data, req.admin.user_id);
  await auth.audit(req, 'content.page_saved', { target: `${v.site.domain}:${v.page}` });
  res.redirect(`/admin/content/${v.site.key}/${v.page}?ok=saved`);
}));

router.post('/content/:site/:page/reset', wrap(async (req, res, next) => {
  const v = validPage(req);
  if (!v) return next();
  await content.resetOverride(v.site.key, v.page, req.admin.user_id);
  await auth.audit(req, 'content.page_reset', { target: `${v.site.domain}:${v.page}` });
  res.redirect(`/admin/content/${v.site.key}/${v.page}?ok=reset`);
}));

router.post('/content/:site/:page/restore/:rid(\\d+)', wrap(async (req, res, next) => {
  const v = validPage(req);
  if (!v) return next();
  const { rows } = await db.query('SELECT data FROM content_revisions WHERE id = $1 AND site_key = $2 AND page = $3',
    [req.params.rid, v.site.key, v.page]);
  if (!rows[0]) return next();
  if (rows[0].data == null) await content.resetOverride(v.site.key, v.page, req.admin.user_id);
  else await content.saveOverride(v.site.key, v.page, rows[0].data, req.admin.user_id);
  await auth.audit(req, 'content.page_restored', { target: `${v.site.domain}:${v.page}`, details: { revision: Number(req.params.rid) } });
  res.redirect(`/admin/content/${v.site.key}/${v.page}?ok=restored`);
}));

module.exports = router;
