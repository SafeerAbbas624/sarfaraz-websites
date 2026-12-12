// Shared sample-work metadata used to render the "Samples" page and popup viewer on every domain.
// type 'pdf' is shown directly in the modal iframe; type 'docx' is converted to HTML at
// startup (see routes/samples.js) and served through /samples/preview/:slug for the iframe.

module.exports = [
  {
    slug: 'football-recruitment-dissertation',
    title: 'Football Recruitment & Data Analytics Dissertation',
    subject: 'Software Engineering / Data Analytics',
    description: 'A full dissertation combining a Java decision-support engine with a role-based web interface prototype for football recruitment analytics.',
    type: 'docx',
    file: 'football-recruitment-dissertation.docx',
  },
  {
    slug: 'iot-environmental-monitoring-dissertation',
    title: 'IoT Environmental Monitoring Dissertation',
    subject: 'IoT / Embedded Systems',
    description: 'An ESP32 and DHT22-based environmental monitoring dissertation covering sensor validation, cloud integration, and reliability evaluation.',
    type: 'docx',
    file: 'iot-environmental-monitoring-dissertation.docx',
  },
  {
    slug: 'information-security-management-report',
    title: 'Information Security Management Report',
    subject: 'Information Security',
    description: 'A risk assessment, security policy framework, and business continuity plan written for a university network security case study.',
    type: 'pdf',
    file: 'information-security-management-report.pdf',
  },
  {
    slug: 'roofus-analytics-report',
    title: 'RoofUs Analytics Report',
    subject: 'Data Science / Machine Learning',
    description: 'A decision-tree based research report analyzing housing affordability data, including experimental results and evaluation.',
    type: 'pdf',
    file: 'roofus-analytics-report.pdf',
  },
  {
    slug: 'data-mining-report',
    title: 'E-Commerce Customer Segmentation Report',
    subject: 'Data Mining / AI & ML',
    description: 'A data mining report using clustering (KMeans and agglomerative) to segment e-commerce customers for targeted marketing.',
    type: 'pdf',
    file: 'data-mining-report.pdf',
  },
];
