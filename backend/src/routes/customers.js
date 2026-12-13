import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();
router.use(authenticate);

router.get('/', (req, res) => {
  const db = req.app.locals.db;
  const { search = '' } = req.query;
  const rows = db.prepare(`
    SELECT c.*,
      (SELECT COUNT(*) FROM sales s WHERE s.customer_id = c.id AND s.status != 'cancelled') AS total_bills,
      (SELECT MAX(s.sale_date) FROM sales s WHERE s.customer_id = c.id) AS last_visit
    FROM customers c
    WHERE c.store_id = ?
    ORDER BY c.total_spent DESC, c.name ASC
  `).all(req.storeId);

  const q = search.trim().toLowerCase();
  const customers = q
    ? rows.filter((c) => `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(q))
    : rows;

  res.json({ customers });
});

router.get('/:id', (req, res) => {
  const db = req.app.locals.db;
  const customer = db.prepare(`SELECT * FROM customers WHERE id = ? AND store_id = ?`).get(req.params.id, req.storeId);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  const invoices = db.prepare(`
    SELECT s.*,
      (SELECT GROUP_CONCAT(si.medicine_name || ' x' || si.quantity, ', ') FROM sale_items si WHERE si.sale_id = s.id) AS items_summary
    FROM sales s
    WHERE s.customer_id = ? AND s.store_id = ?
    ORDER BY s.sale_date DESC
  `).all(customer.id, req.storeId);

  res.json({ customer, invoices });
});

router.post('/', (req, res) => {
  const db = req.app.locals.db;
  const { name, phone, email = '', address = '' } = req.body;
  if (!name || !phone) return res.status(400).json({ error: 'Customer name and phone are required' });

  const existing = db.prepare(`SELECT id FROM customers WHERE store_id = ? AND phone = ?`).get(req.storeId, phone.trim());
  if (existing) return res.status(409).json({ error: 'A customer with this phone number already exists' });

  const id = uuidv4();
  db.prepare(`
    INSERT INTO customers (id, store_id, name, phone, email, address) VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, req.storeId, name.trim(), phone.trim(), email, address);

  const customer = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(id);
  res.status(201).json({ customer });
});

router.post('/:id/settle', (req, res) => {
  const db = req.app.locals.db;
  const amt = Number(req.body?.amount);
  if (!amt || amt <= 0) return res.status(400).json({ error: 'Valid payment amount required' });

  const customer = db.prepare(`SELECT * FROM customers WHERE id = ? AND store_id = ?`).get(req.params.id, req.storeId);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  db.prepare(`
    UPDATE customers SET outstanding_balance = MAX(0, ROUND(outstanding_balance - ?, 2)), updated_at = datetime('now')
    WHERE id = ? AND store_id = ?
  `).run(amt, customer.id, req.storeId);

  db.prepare(`
    INSERT INTO payments (id, store_id, party_type, party_id, amount, payment_method, notes, created_by)
    VALUES (?, ?, 'customer', ?, ?, ?, 'Customer balance settlement', ?)
  `).run(uuidv4(), req.storeId, customer.id, amt, req.body?.paymentMethod || 'Cash', req.user.id);

  const updated = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(customer.id);
  res.json({ customer: updated });
});

export default router;
