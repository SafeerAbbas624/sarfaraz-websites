const express = require('express');
const compression = require('compression');
const path = require('path');

const siteResolver = require('./middleware/siteResolver');
const seoRoutes = require('./routes/seo');
const pageRoutes = require('./routes/pages');
const samplesRoutes = require('./routes/samples');
const reviewsRoutes = require('./routes/reviews');
const subjectRoutes = require('./routes/subjects');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');

app.use(compression());
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1d' }));
app.use(express.urlencoded({ extended: false }));
app.use(siteResolver);

app.use(seoRoutes);
app.use(pageRoutes);
app.use(samplesRoutes);
app.use(reviewsRoutes);
app.use(subjectRoutes);

app.use((req, res) => {
  res.status(404);
  res.type('text/plain').send('404 — page not found. Head back to the homepage: /');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`csassignmenthelp-sites listening on http://localhost:${PORT}`);
});
