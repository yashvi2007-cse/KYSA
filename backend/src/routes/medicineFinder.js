import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { v4 as uuidv4 } from 'uuid';
import { fileURLToPath } from 'node:url';
import { authenticate } from '../middleware/auth.js';
import {
  scanAndMatchMedicine,
  getMedicineScanById,
  verifyMedicineMatch,
} from '../services/medicineFinderService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const scanDir = path.resolve(__dirname, '../../uploads/medicine-scans');
if (!fs.existsSync(scanDir)) fs.mkdirSync(scanDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, scanDir),
    filename: (_, file, cb) => cb(null, `med-${uuidv4()}${path.extname(file.originalname) || '.jpg'}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
});

const router = express.Router();
router.use(authenticate);

router.get('/', (req, res) => {
  const db = req.app.locals.db;
  const scans = db.prepare(`
    SELECT ms.*,
      (SELECT COUNT(*) FROM medicine_scan_matches msm WHERE msm.medicine_scan_id = ms.id) AS match_count
    FROM medicine_scans ms
    WHERE ms.store_id = ?
    ORDER BY ms.created_at DESC LIMIT 30
  `).all(req.storeId);
  res.json({ scans });
});

router.get('/:id', (req, res) => {
  const scan = getMedicineScanById(req.app.locals.db, req.storeId, req.params.id);
  if (!scan) return res.status(404).json({ error: 'Medicine scan not found' });
  res.json({ scan });
});

router.post('/upload', upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No medicine image uploaded' });
  res.json({ imagePath: `/uploads/medicine-scans/${req.file.filename}` });
});

router.post('/match', (req, res, next) => {
  try {
    const scan = scanAndMatchMedicine(req.app.locals.db, {
      storeId: req.storeId,
      userId: req.user.id,
      imagePath: req.body?.imagePath || '',
      extractedText: req.body?.extractedText || '',
      manualOverrides: req.body?.manualOverrides || {},
    });
    res.status(201).json({ scan });
  } catch (err) {
    next(err);
  }
});

router.patch('/matches/:id/verify', (req, res, next) => {
  try {
    const match = verifyMedicineMatch(req.app.locals.db, {
      storeId: req.storeId,
      userId: req.user.id,
      matchId: req.params.id,
      status: req.body?.status,
    });
    res.json({ match });
  } catch (err) {
    next(err);
  }
});

export default router;
