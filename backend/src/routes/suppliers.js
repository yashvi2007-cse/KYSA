import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticate } from '../middleware/auth.js';
import { withTransaction } from '../db/localDb.js';
import { logAudit } from '../utils/audit.js';

const router = express.Router();
router.use(authenticate);

router.get('/', (req, res) => {
  const db = req.app.locals.db;
  const suppliers = db.prepare(`
    SELECT s.*,
      COUNT(po.id) AS total_orders,
      COALESCE(SUM(po.total_amount), 0) AS total_purchased
    FROM suppliers s
    LEFT JOIN purchase_orders po ON po.supplier_id = s.id AND po.status = 'received'
    WHERE s.store_id = ?
    GROUP BY s.id
    ORDER BY s.name ASC
  `).all(req.storeId);
  res.json({ suppliers });
});

router.post('/', (req, res) => {
  const db = req.app.locals.db;
  const { name, contact_person = '', phone = '', email = '', gstin = '', dl_number = '', address = '', payment_terms = 'Net 30' } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Supplier name is required' });

  const id = uuidv4();
  db.prepare(`
    INSERT INTO suppliers (id, store_id, name, contact_person, phone, email, gstin, dl_number, address, payment_terms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.storeId, name.trim(), contact_person, phone, email, gstin.toUpperCase(), dl_number, address, payment_terms);

  logAudit(db, {
    storeId: req.storeId,
    userId: req.user.id,
    action: 'ADD_SUPPLIER',
    entityType: 'supplier',
    entityId: id,
    details: { name },
  });

  const supplier = db.prepare(`SELECT * FROM suppliers WHERE id = ?`).get(id);
  res.status(201).json({ supplier });
});

router.put('/:id', (req, res) => {
  const db = req.app.locals.db;
  const existing = db.prepare(`SELECT * FROM suppliers WHERE id = ? AND store_id = ?`).get(req.params.id, req.storeId);
  if (!existing) return res.status(404).json({ error: 'Supplier not found' });

  const { name, contact_person, phone, email, gstin, dl_number, address, payment_terms } = req.body;
  db.prepare(`
    UPDATE suppliers SET
      name = COALESCE(?, name),
      contact_person = COALESCE(?, contact_person),
      phone = COALESCE(?, phone),
      email = COALESCE(?, email),
      gstin = COALESCE(?, gstin),
      dl_number = COALESCE(?, dl_number),
      address = COALESCE(?, address),
      payment_terms = COALESCE(?, payment_terms),
      updated_at = datetime('now')
    WHERE id = ? AND store_id = ?
  `).run(name, contact_person, phone, email, gstin, dl_number, address, payment_terms, req.params.id, req.storeId);

  const supplier = db.prepare(`SELECT * FROM suppliers WHERE id = ?`).get(req.params.id);
  res.json({ supplier });
});

// Record payment to supplier
router.post('/:id/payments', (req, res) => {
  const db = req.app.locals.db;
  const { amount, payment_method = 'Bank Transfer', notes = '' } = req.body;
  const amt = Number(amount);
  if (!amt || amt <= 0) return res.status(400).json({ error: 'Payment amount must be positive' });

  const supplier = db.prepare(`SELECT * FROM suppliers WHERE id = ? AND store_id = ?`).get(req.params.id, req.storeId);
  if (!supplier) return res.status(404).json({ error: 'Supplier not found' });

  withTransaction(db, () => {
    db.prepare(`
      INSERT INTO payments (id, store_id, party_type, party_id, amount, payment_method, notes, created_by)
      VALUES (?, ?, 'supplier', ?, ?, ?, ?, ?)
    `).run(uuidv4(), req.storeId, supplier.id, amt, payment_method, notes, req.user.id);

    db.prepare(`
      UPDATE suppliers
      SET outstanding_balance = MAX(0, ROUND(outstanding_balance - ?, 2)), updated_at = datetime('now')
      WHERE id = ? AND store_id = ?
    `).run(amt, supplier.id, req.storeId);

    logAudit(db, {
      storeId: req.storeId,
      userId: req.user.id,
      action: 'SUPPLIER_PAYMENT',
      entityType: 'supplier',
      entityId: supplier.id,
      details: { amount: amt, payment_method },
    });
  });

  const updated = db.prepare(`SELECT * FROM suppliers WHERE id = ?`).get(supplier.id);
  res.json({ supplier: updated });
});

export default router;
