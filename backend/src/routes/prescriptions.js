import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { v4 as uuidv4 } from 'uuid';
import { fileURLToPath } from 'node:url';
import { authenticate } from '../middleware/auth.js';
import {
  createPrescriptionScan,
  getPrescriptionScanById,
  verifyPrescriptionExtraction,
} from '../services/prescriptionService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rxDir = path.resolve(__dirname, '../../uploads/prescriptions');
if (!fs.existsSync(rxDir)) fs.mkdirSync(rxDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, rxDir),
    filename: (_, file, cb) => cb(null, `rx-${uuidv4()}${path.extname(file.originalname) || '.jpg'}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
});

const router = express.Router();
router.use(authenticate);

router.get('/', (req, res) => {
  const db = req.app.locals.db;
  const scans = db.prepare(`
    SELECT ps.*,
      (SELECT COUNT(*) FROM prescription_extractions pe WHERE pe.prescription_scan_id = ps.id) AS item_count,
      (SELECT COUNT(*) FROM prescription_extractions pe WHERE pe.prescription_scan_id = ps.id AND pe.verification_status = 'confirmed') AS confirmed_count
    FROM prescription_scans ps
    WHERE ps.store_id = ?
    ORDER BY ps.created_at DESC LIMIT 50
  `).all(req.storeId);
  res.json({ scans });
});

router.get('/:id', (req, res) => {
  const scan = getPrescriptionScanById(req.app.locals.db, req.storeId, req.params.id);
  if (!scan) return res.status(404).json({ error: 'Prescription scan not found' });
  res.json({ scan });
});

router.post('/upload', upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No prescription image uploaded' });
  res.json({ imagePath: `/uploads/prescriptions/${req.file.filename}` });
});

router.post('/analyze', (req, res, next) => {
  try {
    const scan = createPrescriptionScan(req.app.locals.db, {
      storeId: req.storeId,
      userId: req.user.id,
      imagePath: req.body?.imagePath || '',
      extractedText: req.body?.extractedText || '',
      ocrEngine: req.body?.ocrEngine || 'tesseract',
      ocrConfidence: req.body?.ocrConfidence ?? 75,
    });
    res.status(201).json({ scan });
  } catch (err) {
    next(err);
  }
});

router.patch('/extractions/:id/verify', (req, res, next) => {
  try {
    const extraction = verifyPrescriptionExtraction(req.app.locals.db, {
      storeId: req.storeId,
      userId: req.user.id,
      extractionId: req.params.id,
      updates: req.body?.updates || {},
      status: req.body?.status || 'confirmed',
    });
    res.json({ extraction });
  } catch (err) {
    next(err);
  }
});

export default router;
