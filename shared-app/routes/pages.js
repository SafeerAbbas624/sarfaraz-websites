const express = require('express');
const router = express.Router();

const comHome = require('../content/com/home');
const comAbout = require('../content/com/about');
const comServices = require('../content/com/services');
const comPricing = require('../content/com/pricing');
const comCaseStudies = require('../content/com/case-studies');
const comContact = require('../content/com/contact');
const comVoice = require('../content/com/voice');

const techHome = require('../content/tech/home');
const techAbout = require('../content/tech/about');
const techServices = require('../content/tech/services');
const techPricing = require('../content/tech/pricing');
const techCaseStudies = require('../content/tech/case-studies');
const techContact = require('../content/tech/contact');
const techVoice = require('../content/tech/voice');

const hubHome = require('../content/hub/home');
const hubAbout = require('../content/hub/about');
const hubServices = require('../content/hub/services');
const hubPricing = require('../content/hub/pricing');
const hubCaseStudies = require('../content/hub/case-studies');
const hubContact = require('../content/hub/contact');
const hubVoice = require('../content/hub/voice');

const { organizationSchema, faqPageSchema, breadcrumbSchema, reviewSchema, aggregateRatingSchema } = require('../content/shared/schema');
const { getHomeTestimonials } = require('../content/shared/reviews');

const byKey = {
  com: { home: comHome, about: comAbout, services: comServices, pricing: comPricing, caseStudies: comCaseStudies, contact: comContact, voice: comVoice },
  tech: { home: techHome, about: techAbout, services: techServices, pricing: techPricing, caseStudies: techCaseStudies, contact: techContact, voice: techVoice },
  hub: { home: hubHome, about: hubAbout, services: hubServices, pricing: hubPricing, caseStudies: hubCaseStudies, contact: hubContact, voice: hubVoice },
};

function contentFor(site) {
  return byKey[site.key];
}

router.get('/', (req, res) => {
  const site = res.locals.site;
  const c = contentFor(site);
  const page = c.home;
  const testimonials = getHomeTestimonials(site, c.voice.testimonials);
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
