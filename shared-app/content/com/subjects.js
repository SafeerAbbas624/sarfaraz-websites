const subjects = require('../shared/subjects');
const voice = require('./voice');
const { buildAllSubjectPages } = require('../shared/pageBuilder');

module.exports = buildAllSubjectPages(subjects, voice);
