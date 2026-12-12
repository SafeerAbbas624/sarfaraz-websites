const express = require('express');
const path = require('path');
const mammoth = require('mammoth');
const router = express.Router();

const samples = require('../content/shared/samples');
const comSamples = require('../content/com/samples');
const techSamples = require('../content/tech/samples');
const hubSamples = require('../content/hub/samples');
const { organizationSchema, breadcrumbSchema } = require('../content/shared/schema');

const byKey = { com: comSamples, tech: techSamples, hub: hubSamples };
const SAMPLES_DIR = path.join(__dirname, '..', 'public', 'samples');

// Convert every docx sample to HTML once at startup and cache it in memory —
// there's no database, and these files never change at runtime, so this is cheap and simple.
const docxHtmlCache = new Map();
samples
  .filter((s) => s.type === 'docx')
  .forEach((s) => {
    mammoth
      .convertToHtml({ path: path.join(SAMPLES_DIR, s.file) })
      .then((result) => docxHtmlCache.set(s.slug, result.value))
      .catch((err) => console.error(`Failed to convert ${s.file}:`, err.message));
  });

router.get('/samples/', (req, res) => {
  const site = res.locals.site;
  const page = byKey[site.key];
  res.render('pages/samples', {
    page,
    samples,
    jsonLd: [
      organizationSchema(site),
      breadcrumbSchema(site, [{ name: 'Home', path: '/' }, { name: 'Samples', path: '/samples/' }]),
    ],
  });
});

router.get('/samples/preview/:slug', (req, res, next) => {
  const sample = samples.find((s) => s.slug === req.params.slug && s.type === 'docx');
  if (!sample) return next();

  const html = docxHtmlCache.get(sample.slug);
  res.render('pages/sample-preview', {
    title: sample.title,
    downloadUrl: `/samples/${sample.file}`,
    bodyHtml: html || '<p>Preview is still generating — try again in a moment, or use the download link above.</p>',
  });
});

module.exports = router;
