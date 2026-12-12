const express = require('express');
const router = express.Router();

const content = require('../lib/content');

const { organizationSchema, faqPageSchema, breadcrumbSchema, reviewSchema, aggregateRatingSchema } = require('../content/shared/schema');
const { getHomeTestimonials } = require('../content/shared/reviews');

// Page content for this site: the admin's saved version if there is one,
// otherwise the default wording in content/<site>/.
function contentFor(site) {
  const g = (page) => content.get(site.key, page);
  return {
    home: g('home'), about: g('about'), services: g('services'), pricing: g('pricing'),
    caseStudies: g('caseStudies'), contact: g('contact'), voice: g('voice'),
  };
}

router.get('/', async (req, res, next) => {
  const site = res.locals.site;
  const c = contentFor(site);
  const page = c.home;
  let testimonials;
  try {
    testimonials = await getHomeTestimonials(site, c.voice.testimonials);
  } catch (err) {
    return next(err);
  }
  res.render('pages/home', {
    page,
    testimonials,
    jsonLd: [
      organizationSchema(site, {
        aggregateRating: aggregateRatingSchema(testimonials),
        reviews: testimonials.map(reviewSchema),
      }),
      faqPageSchema(page.faqs),
      breadcrumbSchema(site, [{ name: 'Home', path: '/' }]),
    ],
  });
});

router.get('/about/', (req, res) => {
  const site = res.locals.site;
  const c = contentFor(site);
  const page = c.about;
  res.render('pages/about', {
    page,
    jsonLd: [organizationSchema(site), breadcrumbSchema(site, [{ name: 'Home', path: '/' }, { name: 'About', path: '/about/' }])],
  });
});

router.get('/services/', (req, res) => {
  const site = res.locals.site;
  const c = contentFor(site);
  const page = c.services;
  res.render('pages/services', {
    page,
    jsonLd: [organizationSchema(site), breadcrumbSchema(site, [{ name: 'Home', path: '/' }, { name: 'Services', path: '/services/' }])],
  });
});

router.get('/pricing/', (req, res) => {
  const site = res.locals.site;
  const c = contentFor(site);
  const page = c.pricing;
  res.render('pages/pricing', {
    page,
    jsonLd: [organizationSchema(site), breadcrumbSchema(site, [{ name: 'Home', path: '/' }, { name: 'Pricing', path: '/pricing/' }])],
  });
});

router.get('/case-studies/', (req, res) => {
  const site = res.locals.site;
  const c = contentFor(site);
  const page = c.caseStudies;
  res.render('pages/case-studies', {
    page,
    jsonLd: [organizationSchema(site), breadcrumbSchema(site, [{ name: 'Home', path: '/' }, { name: 'Case Studies', path: '/case-studies/' }])],
  });
});

router.get('/contact/', (req, res) => {
  const site = res.locals.site;
  const c = contentFor(site);
  const page = c.contact;
  res.render('pages/contact', {
    page,
    jsonLd: [organizationSchema(site), breadcrumbSchema(site, [{ name: 'Home', path: '/' }, { name: 'Contact', path: '/contact/' }])],
  });
});

module.exports = router;
