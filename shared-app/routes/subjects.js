const express = require('express');
const router = express.Router();

const comSubjects = require('../content/com/subjects');
const techSubjects = require('../content/tech/subjects');
const hubSubjects = require('../content/hub/subjects');
const { organizationSchema, faqPageSchema, serviceSchema, breadcrumbSchema, reviewSchema } = require('../content/shared/schema');

const byKey = { com: comSubjects, tech: techSubjects, hub: hubSubjects };

router.get('/:slug/', (req, res, next) => {
  const site = res.locals.site;
  const subjects = byKey[site.key];
  const page = subjects[req.params.slug];
  if (!page) return next();

  res.render('pages/subject', {
    page,
    jsonLd: [
      organizationSchema(site),
      serviceSchema(site, page, { review: page.testimonial ? reviewSchema(page.testimonial) : undefined }),
      faqPageSchema(page.faqs),
      breadcrumbSchema(site, [{ name: 'Home', path: '/' }, { name: page.name, path: `/${page.slug}/` }]),
    ],
  });
});

module.exports = router;
