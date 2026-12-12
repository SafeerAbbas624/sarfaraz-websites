const express = require('express');
const router = express.Router();

const comReview = require('../content/com/review');
const techReview = require('../content/tech/review');
const hubReview = require('../content/hub/review');
const { organizationSchema, breadcrumbSchema } = require('../content/shared/schema');
const { appendReview } = require('../content/shared/reviews');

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
  const { name, course, rating, review, hp_check: hpCheck } = req.body;

  // Honeypot — real visitors never fill in this hidden field, bots often do.
  // (Named away from anything autofill heuristics recognize, e.g. "website"/"url",
  // which browsers/password managers used to fill in on real visitors, silently
  // dropping their submissions while still showing the success screen.)
  if (hpCheck) {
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
