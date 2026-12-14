// Archival photographs from the history of computing and university
// libraries (openly licensed, see photo-credits.json). Each site uses its own
// set; the inner pages take one picture each from that set.

const credits = require('./photo-credits.json');

const sets = {
  com: ['keypunching-students', 'ibm-1401-lab', 'keypunch-deck-assembly', 'colossus', 'eniac-penn', 'ibm-1401-backplane'],
  tech: ['graz-library', 'yale-library', 'keypunch-deck-cobol', 'hollerith-census', 'bristol-library', 'eniac-function-table'],
  hub: ['keypunch-machines', 'keypunch-deck-cobol', 'ibm-1401-lab-2', 'carnegie-library', 'hollerith-census', 'keypunch-deck-assembly'],
};

// Short, plain descriptions used as alt text and captions.
const alt = {
  'keypunching-students': 'Two students typing programs onto punch cards at keypunch machines, Texas A&M',
  'ibm-1401-lab': 'A restored IBM 1401 computer room with tape drives and card readers',
  'ibm-1401-lab-2': 'The IBM 1401 room at the Computer History Museum, with keypunches in front',
  'keypunch-deck-assembly': 'A student assembly-language program on punch cards beside its printed listing, 1979',
  'keypunch-deck-cobol': 'A stack of punch cards holding a student COBOL program, New York University, 1979',
  'keypunch-machines': 'A room of operators at IBM keypunch machines',
  colossus: 'The rebuilt Colossus code-breaking computer at Bletchley Park',
  'eniac-penn': 'Panels of ENIAC, the first general-purpose electronic computer, at the University of Pennsylvania',
  'eniac-function-table': 'An ENIAC function table: rows of switches used to enter numbers',
  'ibm-1401-backplane': 'The wiring of an IBM 1401 backplane, swung open',
  'hollerith-census': 'Herman Hollerith\'s tabulating machine, built to count the 1890 US census',
  'graz-library': 'The reading room of Graz University Library',
  'yale-library': 'The reading room of Yale Law School Library seen from above',
  'bristol-library': 'The reading room of Bristol Central Library',
  'carnegie-library': 'Carnegie Library at Syracuse University',
};

function photo(name) {
  const c = credits[name];
  return c ? { name, src: c.src, alt: alt[name] || c.title, credit: c } : null;
}

function setFor(siteKey) {
  return (sets[siteKey] || sets.com).map(photo);
}

const PAGE_ORDER = ['about', 'services', 'pricing', 'caseStudies', 'contact', 'samples', 'quote', 'review', 'subject'];
function forPage(siteKey, page, offset = 0) {
  const s = setFor(siteKey);
  const i = Math.max(0, PAGE_ORDER.indexOf(page));
  return s[(i + offset) % s.length];
}

module.exports = { setFor, forPage, photo, credits };
