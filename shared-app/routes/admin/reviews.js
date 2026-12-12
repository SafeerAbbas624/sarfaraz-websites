// /admin/reviews: approve, hide, mark spam, feature, reply to, edit or delete
// student reviews. Only approved reviews appear on the sites.

const express = require('express');
const db = require('../../lib/db');
const auth = require('../../lib/auth');
const { wrap, str, DOMAINS, qs } = require('./helpers');

const router = express.Router();
const STATUSES = ['pending', 'approved', 'hidden', 'spam'];

router.get('/reviews', wrap(async (req, res) => {
  const status = STATUSES.includes(req.query.status) ? req.query.status : (req.query.status === 'all' ? 'all' : 'pending');
  const site = DOMAINS.includes(req.query.site) ? req.query.site : '';
  const q = str(req.query.q, 100);
  const params = [];
  const where = [];
  if (status !== 'all') { params.push(status); where.push(`r.status = $${params.length}`); }
  if (site) { params.push(site); where.push(`r.site_domain = $${params.length}`); }
  if (q) { params.push(`%${q}%`); where.push(`(r.name ILIKE $${params.length} OR r.body ILIKE $${params.length} OR r.course ILIKE $${params.length} OR r.ip ILIKE $${params.length})`); }
  const [{ rows: reviews }, { rows: counts }] = await Promise.all([
    db.query(
      `SELECT r.*, u.email AS moderator,
              (SELECT count(*)::int FROM reviews r2 WHERE r2.ip = r.ip AND r2.ip IS NOT NULL) AS same_ip
         FROM reviews r LEFT JOIN admin_users u ON u.id = r.moderated_by
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY r.submitted_at DESC LIMIT 200`, params
    ),
    db.query('SELECT status, count(*)::int AS n FROM reviews GROUP BY status'),
  ]);
  const countBy = Object.fromEntries(counts.map((c) => [c.status, c.n]));
  res.render('admin/reviews', {
    active: 'reviews', title: 'Reviews', reviews, status, site, q, countBy, domains: DOMAINS, qs, ok: str(req.query.ok, 30),
  });
}));

router.post('/reviews/:id/:action(approve|hide|spam|pending|feature|unfeature|delete)', wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const action = req.params.action;
  const sql = {
    approve: "UPDATE reviews SET status = 'approved', moderated_at = now(), moderated_by = $2 WHERE id = $1",
    hide: "UPDATE reviews SET status = 'hidden', featured = false, moderated_at = now(), moderated_by = $2 WHERE id = $1",
    spam: "UPDATE reviews SET status = 'spam', featured = false, moderated_at = now(), moderated_by = $2 WHERE id = $1",
    pending: "UPDATE reviews SET status = 'pending', moderated_at = now(), moderated_by = $2 WHERE id = $1",
    feature: 'UPDATE reviews SET featured = true, moderated_at = now(), moderated_by = $2 WHERE id = $1',
    unfeature: 'UPDATE reviews SET featured = false, moderated_at = now(), moderated_by = $2 WHERE id = $1',
    delete: 'DELETE FROM reviews WHERE id = $1 AND $2::int IS NOT NULL',
  }[action];
  await db.query(sql, [id, req.admin.user_id]);
  await auth.audit(req, `review.${action}`, { target: `review:${id}` });
  res.redirect(`/admin/reviews${qs({ status: str(req.body.back_status, 20), site: str(req.body.back_site, 60), ok: action })}`);
}));

router.post('/reviews/:id/edit', wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const rating = Math.max(1, Math.min(5, parseInt(req.body.rating, 10) || 5));
  const body = str(req.body.body, 2000);
  if (!body) return res.redirect('/admin/reviews');
  await db.query(
    `UPDATE reviews SET name = $2, course = $3, rating = $4, body = $5, admin_reply = NULLIF($6, ''),
            moderated_at = now(), moderated_by = $7 WHERE id = $1`,
    [id, str(req.body.name, 80) || 'Anonymous', str(req.body.course, 120), rating, body, str(req.body.admin_reply, 1000), req.admin.user_id]
  );
  await auth.audit(req, 'review.edited', { target: `review:${id}` });
  res.redirect(`/admin/reviews${qs({ status: str(req.body.back_status, 20), site: str(req.body.back_site, 60), ok: 'saved' })}`);
}));

module.exports = router;
