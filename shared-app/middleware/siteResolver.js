const { resolveSite } = require('../config/sites');
const subjects = require('../content/shared/subjects');
const content = require('../lib/content');

module.exports = function siteResolver(req, res, next) {
  const site = content.applySettings(resolveSite(req.hostname));
  res.locals.site = site;
  res.locals.currentPath = req.path;
  res.locals.navSubjects = subjects;
  next();
};
