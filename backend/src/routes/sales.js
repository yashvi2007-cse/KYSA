import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { createSale, processSaleReturn, getSaleById } from '../services/billingService.js';

const router = express.Router();
router.use(authenticate);

// List bills with filters
router.get('/', (req, res) => {
  const db = req.app.locals.db;
  const { search = '', date = '', fromDate = '', toDate = '', paymentMethod = '', status = '' } = req.query;

  let sql = `
    SELECT s.*,
      (SELECT COALESCE(SUM(si.quantity), 0) FROM sale_items si WHERE si.sale_id = s.id) AS total_quantity,
      (SELECT GROUP_CONCAT(si.medicine_name, ', ') FROM sale_items si WHERE si.sale_id = s.id) AS medicines_summary
    FROM sales s
    WHERE s.store_id = ?
  `;
  const params = [req.storeId];

  if (date) {
    sql += ` AND date(s.sale_date) = ?`;
    params.push(date);
  }
  if (fromDate) {
    sql += ` AND date(s.sale_date) >= ?`;
    params.push(fromDate);
  }
  if (toDate) {
    sql += ` AND date(s.sale_date) <= ?`;
    params.push(toDate);
  }
  if (paymentMethod) {
    sql += ` AND s.payment_method = ?`;
    params.push(paymentMethod);
  }
  if (status) {
    sql += ` AND s.status = ?`;
    params.push(status);
  }

  sql += ` ORDER BY s.sale_date DESC, s.created_at DESC LIMIT 500`;
  const rows = db.prepare(sql).all(...params);

  const q = search.trim().toLowerCase();
  const sales = q
    ? rows.filter((r) =>
        `${r.invoice_number} ${r.customer_name} ${r.customer_phone} ${r.medicines_summary || ''}`
          .toLowerCase()
          .includes(q)
      )
    : rows;

  res.json({ sales });
});

// Get single invoice with full details
router.get('/:id', (req, res) => {
  const sale = getSaleById(req.app.locals.db, req.storeId, req.params.id);
  if (!sale) return res.status(404).json({ error: 'Invoice not found' });
  res.json({ sale });
});

// Create POS Sale
router.post('/', (req, res, next) => {
  try {
    const sale = createSale(req.app.locals.db, {
      storeId: req.storeId,
      userId: req.user.id,
      ...req.body,
    });
    res.status(201).json({ sale });
  } catch (err) {
    next(err);
  }
});

// Return / Cancel Sale
router.post('/:id/return', (req, res, next) => {
  try {
    const sale = processSaleReturn(req.app.locals.db, {
      storeId: req.storeId,
      userId: req.user.id,
      saleId: req.params.id,
      returnItems: req.body?.returnItems || [],
      reason: req.body?.reason || '',
    });
    res.json({ sale });
  } catch (err) {
    next(err);
  }
});

export default router;
