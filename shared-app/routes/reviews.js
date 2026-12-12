const express = require('express');
const router = express.Router();

const comReview = require('../content/com/review');
const techReview = require('../content/tech/review');
const hubReview = require('../content/hub/review');
const { organizationSchema, breadcrumbSchema } = require('../content/shared/schema');
const { appendReview, countReviews, MAX_STORED_REVIEWS } = require('../content/shared/reviews');

// Simple in-memory rate limit: at most RATE_MAX review posts per IP per window.
// Resets when the app restarts, which is fine for stopping casual spam bursts.
const RATE_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const RATE_MAX = 3;
const postsByIp = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const recent = (postsByIp.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) {
    postsByIp.set(ip, recent);
    return true;
  }
  recent.push(now);
  postsByIp.set(ip, recent);
  return false;
}

// Drop stale entries every 10 minutes so the map cannot grow forever.
setInterval(() => {
  const now = Date.now();
  for (const [ip, times] of postsByIp) {
    if (!times.some((t) => now - t < RATE_WINDOW_MS)) postsByIp.delete(ip);
  }
}, 10 * 60 * 1000).unref();

const byKey = { com: comReview, tech: techReview, hub: hubReview };

router.get('/leave-a-review/', (req, res) => {
  const site = res.locals.site;
  const page = byKey[site.key];
  res.render('pages/leave-a-review', {
    page,
    submitted: req.query.submitted === '1',
    formError: req.query.error === '1',
    jsonLd: [
      organizationSchema(site),
      breadcrumbSchema(site, [{ name: 'Home', path: '/' }, { name: 'Leave a Review', path: '/leave-a-review/' }]),
    ],
  });
});

router.post('/leave-a-review/', (req, res) => {
  const str = (v) => (typeof v === 'string' ? v : '');
  const name = str(req.body.name);
  const course = str(req.body.course);
  const rating = str(req.body.rating);
  const review = str(req.body.review);
  const hpCheck = req.body.hp_check;

  // Honeypot — real visitors never fill in this hidden field, bots often do.
  // (Named away from anything autofill heuristics recognize, e.g. "website"/"url",
  // which browsers/password managers used to fill in on real visitors, silently
  // dropping their submissions while still showing the success screen.)
  if (hpCheck) {
    return res.redirect('/leave-a-review/?submitted=1');
  }

  // Too many posts from this IP, or the store is full: show the normal
  // thank-you screen so bots get no signal, but save nothing.
  if (isRateLimited(req.ip) || countReviews() >= MAX_STORED_REVIEWS) {
    return res.redirect('/leave-a-review/?submitted=1');
  }

  const ratingNum = parseInt(rating, 10);
  if (!review || !review.trim() || !ratingNum || ratingNum < 1 || ratingNum > 5) {
    return res.redirect('/leave-a-review/?error=1');
  }

  appendReview({
    name: (name || '').trim().slice(0, 80) || 'Anonymous',
    course: (course || '').trim().slice(0, 120),
    rating: ratingNum,
    review: review.trim().slice(0, 2000),
    domain: res.locals.site.domain,
    submittedAt: new Date().toISOString(),
  });

  res.redirect('/leave-a-review/?submitted=1');
});

module.exports = router;
