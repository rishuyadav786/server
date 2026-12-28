import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateId } from '../id.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = process.env.UPLOADS_DIR || path.join(__dirname, '..', '..', 'uploads');

const storage = multer.diskStorage({
  destination: uploadsDir,
  filename: (_req, file, cb) => cb(null, `${generateId('att')}${path.extname(file.originalname)}`),
});

const upload = multer({ storage, limits: { fileSize: 25 * 1024 * 1024 } });
const router = Router();

router.post('/', upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No file uploaded' });
    return;
  }
  const isImage = req.file.mimetype.startsWith('image/');
  res.json({
    id: generateId('att'),
    name: req.file.originalname,
    size: req.file.size,
    mimeType: req.file.mimetype,
    kind: isImage ? 'image' : 'file',
    previewUrl: isImage ? `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}` : undefined,
    // Not fed into the model yet — see README "What's not wired up yet".
    analyzed: false,
  });
});

export default router;
