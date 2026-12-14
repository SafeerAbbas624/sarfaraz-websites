const { resolveSite } = require('../config/sites');
const subjects = require('../content/shared/subjects');
const content = require('../lib/content');
const photos = require('../content/shared/photos');

module.exports = function siteResolver(req, res, next) {
  const site = content.applySettings(resolveSite(req.hostname));
  res.locals.site = site;
  res.locals.currentPath = req.path;
  res.locals.navSubjects = subjects;
  res.locals.pagePhoto = (page, offset) => photos.forPage(site.key, page, offset);
  next();
};
