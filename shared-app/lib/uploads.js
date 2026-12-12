// File uploads for orders (customer briefs and admin deliveries).
// Files are saved under data/uploads with random names and are only ever
// served through the admin panel, never as public static files.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'data', 'uploads');
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 5;

const ALLOWED_EXT = new Set([
  '.pdf', '.doc', '.docx', '.odt', '.rtf', '.txt', '.md', '.ppt', '.pptx', '.xls', '.xlsx', '.csv',
  '.zip', '.rar', '.7z', '.png', '.jpg', '.jpeg', '.gif', '.webp',
  '.py', '.ipynb', '.java', '.c', '.cpp', '.h', '.hpp', '.cs', '.js', '.ts', '.html', '.css', '.php', '.sql',
  '.json', '.xml', '.r', '.m', '.mat', '.kt', '.swift', '.go', '.rs', '.sb3',
]);

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(12).toString('hex')}`),
});

function cleanName(name) {
  // Browsers send the name as latin1; recover UTF-8 and strip path parts.
  let n = name;
  try { n = Buffer.from(name, 'latin1').toString('utf8'); } catch { /* keep */ }
  return path.basename(n).replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_').slice(0, 200) || 'file';
}

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES, fields: 30, fieldSize: 20000 },
  fileFilter: (req, file, cb) => {
    file.originalname = cleanName(file.originalname);
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      const err = new Error(`File type ${ext || '(none)'} is not allowed.`);
      err.code = 'BAD_FILE_TYPE';
      return cb(err);
    }
    cb(null, true);
  },
});

// Run multer and turn its errors into a message instead of a crash.
function receive(field) {
  const handler = upload.array(field, MAX_FILES);
  return (req, res, next) => handler(req, res, (err) => {
    if (err) {
      req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? 'Each file must be 25 MB or smaller.'
        : err.code === 'LIMIT_FILE_COUNT' ? `Attach at most ${MAX_FILES} files.`
          : err.code === 'BAD_FILE_TYPE' ? err.message
            : 'The upload failed. Please try again.';
      removeFiles(req.files);
      req.files = [];
    }
    next();
  });
}

function removeFiles(files) {
  for (const f of files || []) fs.promises.unlink(f.path).catch(() => {});
}

function filePath(storedName) {
  if (!/^\d+-[0-9a-f]{24}$/.test(storedName)) return null;
  return path.join(UPLOAD_DIR, storedName);
}

module.exports = { receive, removeFiles, filePath, MAX_FILES, ALLOWED_EXT, UPLOAD_DIR };
