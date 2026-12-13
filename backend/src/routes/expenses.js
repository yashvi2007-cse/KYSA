import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticate } from '../middleware/auth.js';
import { logAudit } from '../utils/audit.js';

const router = express.Router();
router.use(authenticate);

router.get('/', (req, res) => {
  const db = req.app.locals.db;
  const { category = '', fromDate = '', toDate = '' } = req.query;
  let sql = `SELECT * FROM expenses WHERE store_id = ?`;
  const params = [req.storeId];

  if (category) {
    sql += ` AND category = ?`;
    params.push(category);
  }
  if (fromDate) {
    sql += ` AND expense_date >= ?`;
    params.push(fromDate);
  }
  if (toDate) {
    sql += ` AND expense_date <= ?`;
    params.push(toDate);
  }
  sql += ` ORDER BY expense_date DESC, created_at DESC`;

  const expenses = db.prepare(sql).all(...params);
  res.json({ expenses });
});

router.post('/', (req, res) => {
  const db = req.app.locals.db;
  const { category, title, amount, expense_date = new Date().toISOString().slice(0, 10), payment_method = 'Cash', notes = '' } = req.body;
  if (!category || !title || amount === undefined || Number(amount) < 0) {
    return res.status(400).json({ error: 'Category, title, and valid amount are required' });
  }

  const id = uuidv4();
  db.prepare(`
    INSERT INTO expenses (id, store_id, category, title, amount, expense_date, payment_method, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.storeId, category, title.trim(), Number(amount), expense_date, payment_method, notes, req.user.id);

  logAudit(db, {
    storeId: req.storeId,
    userId: req.user.id,
    action: 'ADD_EXPENSE',
    entityType: 'expense',
    entityId: id,
    details: { category, title, amount },
  });

  const expense = db.prepare(`SELECT * FROM expenses WHERE id = ?`).get(id);
  res.status(201).json({ expense });
});

router.put('/:id', (req, res) => {
  const db = req.app.locals.db;
  const existing = db.prepare(`SELECT * FROM expenses WHERE id = ? AND store_id = ?`).get(req.params.id, req.storeId);
  if (!existing) return res.status(404).json({ error: 'Expense not found' });

  const { category, title, amount, expense_date, payment_method, notes } = req.body;
  db.prepare(`
    UPDATE expenses SET
      category = COALESCE(?, category),
      title = COALESCE(?, title),
      amount = COALESCE(?, amount),
      expense_date = COALESCE(?, expense_date),
      payment_method = COALESCE(?, payment_method),
      notes = COALESCE(?, notes)
    WHERE id = ? AND store_id = ?
  `).run(category, title, amount !== undefined ? Number(amount) : null, expense_date, payment_method, notes, req.params.id, req.storeId);

  const updated = db.prepare(`SELECT * FROM expenses WHERE id = ?`).get(req.params.id);
  res.json({ expense: updated });
});

router.delete('/:id', (req, res) => {
  const db = req.app.locals.db;
  const info = db.prepare(`DELETE FROM expenses WHERE id = ? AND store_id = ?`).run(req.params.id, req.storeId);
  if (info.changes === 0) return res.status(404).json({ error: 'Expense not found' });
  res.json({ message: 'Expense deleted' });
});

export default router;
