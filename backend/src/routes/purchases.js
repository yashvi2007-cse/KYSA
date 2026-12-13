import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { v4 as uuidv4 } from 'uuid';
import { fileURLToPath } from 'node:url';
import { authenticate } from '../middleware/auth.js';
import { createPurchaseOrder, confirmPurchaseReceipt, getPurchaseOrderById } from '../services/purchaseService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const invoiceDir = path.resolve(__dirname, '../../uploads/invoices');
if (!fs.existsSync(invoiceDir)) fs.mkdirSync(invoiceDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, invoiceDir),
    filename: (_, file, cb) => cb(null, `inv-${uuidv4()}${path.extname(file.originalname) || '.pdf'}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const router = express.Router();
router.use(authenticate);

router.get('/', (req, res) => {
  const db = req.app.locals.db;
  const { status = '', supplierId = '' } = req.query;

  let sql = `
    SELECT po.*, s.name AS supplier_name,
      (SELECT COUNT(*) FROM purchase_items pi WHERE pi.purchase_order_id = po.id) AS item_count
    FROM purchase_orders po
    JOIN suppliers s ON s.id = po.supplier_id
    WHERE po.store_id = ?
  `;
  const params = [req.storeId];

  if (status) {
    sql += ` AND po.status = ?`;
    params.push(status);
  }
  if (supplierId) {
    sql += ` AND po.supplier_id = ?`;
    params.push(supplierId);
  }
  sql += ` ORDER BY po.purchase_date DESC, po.created_at DESC`;

  const orders = db.prepare(sql).all(...params);
  res.json({ orders });
});

router.get('/:id', (req, res) => {
  const po = getPurchaseOrderById(req.app.locals.db, req.storeId, req.params.id);
  if (!po) return res.status(404).json({ error: 'Purchase order not found' });
  res.json({ order: po });
});

router.post('/', (req, res, next) => {
  try {
    const order = createPurchaseOrder(req.app.locals.db, {
      storeId: req.storeId,
      userId: req.user.id,
      ...req.body,
    });
    res.status(201).json({ order });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/receive', (req, res, next) => {
  try {
    const order = confirmPurchaseReceipt(req.app.locals.db, {
      storeId: req.storeId,
      userId: req.user.id,
      purchaseOrderId: req.params.id,
      paidAmount: req.body?.paidAmount,
    });
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

router.post('/upload-invoice', upload.single('invoice'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No invoice file uploaded' });
  res.json({ fileUrl: `/uploads/invoices/${req.file.filename}` });
});

export default router;
