import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, requireRole } from '../middleware/auth.js';
import { withTransaction } from '../db/localDb.js';
import { logAudit, logStockMovement } from '../utils/audit.js';
import { refreshStoreNotifications, addDays } from '../services/notificationService.js';

const router = express.Router();
router.use(authenticate);

// List medicines with aggregated usable stock, batch counts, nearest expiry, stock value
router.get('/', (req, res) => {
  const db = req.app.locals.db;
  const { search = '', category = '', manufacturer = '', expiryFilter = '', stockFilter = '' } = req.query;
  const today = new Date().toISOString().slice(0, 10);

  const rows = db.prepare(`
    SELECT m.*,
      s.name AS preferred_supplier_name,
      COALESCE(SUM(CASE WHEN b.expiry_date > ? AND b.is_active = 1 THEN b.available_quantity ELSE 0 END), 0) AS total_quantity,
      COALESCE(SUM(CASE WHEN b.expiry_date <= ? AND b.is_active = 1 THEN b.available_quantity ELSE 0 END), 0) AS expired_quantity,
      COALESCE(SUM(CASE WHEN b.expiry_date > ? AND b.is_active = 1 THEN b.available_quantity * b.purchase_price ELSE 0 END), 0) AS stock_value,
      MIN(CASE WHEN b.expiry_date > ? AND b.available_quantity > 0 AND b.is_active = 1 THEN b.expiry_date ELSE NULL END) AS nearest_expiry,
      COUNT(CASE WHEN b.available_quantity > 0 AND b.is_active = 1 THEN 1 ELSE NULL END) AS active_batches
    FROM medicines m
    LEFT JOIN suppliers s ON s.id = m.preferred_supplier_id
    LEFT JOIN medicine_batches b ON b.medicine_id = m.id AND b.store_id = m.store_id
    WHERE m.store_id = ? AND m.is_deleted = 0
    GROUP BY m.id
    ORDER BY m.name ASC
  `).all(today, today, today, today, req.storeId);

  const q = search.trim().toLowerCase();
  const filtered = rows.filter((m) => {
    if (q) {
      const hay = `${m.name} ${m.brand_name} ${m.generic_name} ${m.salt_name} ${m.barcode}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (category && m.category !== category) return false;
    if (manufacturer && m.manufacturer !== manufacturer) return false;

    if (stockFilter === 'low' && !(m.total_quantity > 0 && m.total_quantity <= m.min_stock_threshold)) return false;
    if (stockFilter === 'out' && m.total_quantity !== 0) return false;
    if (stockFilter === 'in_stock' && m.total_quantity <= m.min_stock_threshold) return false;

    if (expiryFilter === 'expired' && m.expired_quantity === 0) return false;
    if (expiryFilter === '30' && (!m.nearest_expiry || m.nearest_expiry > addDays(today, 30))) return false;
    if (expiryFilter === '60' && (!m.nearest_expiry || m.nearest_expiry > addDays(today, 60))) return false;

    return true;
  });

  // Distinct filter options
  const categories = [...new Set(rows.map((r) => r.category).filter(Boolean))].sort();
  const manufacturers = [...new Set(rows.map((r) => r.manufacturer).filter(Boolean))].sort();

  res.json({ medicines: filtered, categories, manufacturers });
});

// Lookup by exact barcode (for POS scanner)
router.get('/barcode/:code', (req, res) => {
  const db = req.app.locals.db;
  const code = req.params.code.trim();
  const today = new Date().toISOString().slice(0, 10);

  const medicine = db.prepare(`
    SELECT * FROM medicines WHERE store_id = ? AND barcode = ? AND is_deleted = 0
  `).get(req.storeId, code);

  if (!medicine) {
    return res.status(404).json({ error: `No medicine found with barcode ${code}` });
  }

  const batches = db.prepare(`
    SELECT * FROM medicine_batches
    WHERE store_id = ? AND medicine_id = ? AND is_active = 1 AND available_quantity > 0
    ORDER BY expiry_date ASC
  `).all(req.storeId, medicine.id);

  const eligibleBatches = batches.filter((b) => b.expiry_date > today);
  res.json({ medicine, batches, eligibleBatches });
});

// Low-stock & reorder suggestions
router.get('/alerts/low-stock', (req, res) => {
  const db = req.app.locals.db;
  const today = new Date().toISOString().slice(0, 10);
  const thirtyDaysAgo = addDays(today, -30);

  const settings = db.prepare(`SELECT low_stock_lead_days FROM store_settings WHERE store_id = ?`).get(req.storeId);
  const leadDays = settings?.low_stock_lead_days || 15;

  const meds = db.prepare(`
    SELECT m.*,
      s.id AS last_supplier_id, s.name AS last_supplier_name,
      COALESCE(SUM(CASE WHEN b.expiry_date > ? AND b.is_active = 1 THEN b.available_quantity ELSE 0 END), 0) AS available_quantity
    FROM medicines m
    LEFT JOIN suppliers s ON s.id = m.preferred_supplier_id
    LEFT JOIN medicine_batches b ON b.medicine_id = m.id AND b.store_id = m.store_id
    WHERE m.store_id = ? AND m.is_deleted = 0
    GROUP BY m.id
    HAVING available_quantity <= m.min_stock_threshold
    ORDER BY available_quantity ASC, m.name ASC
  `).all(today, req.storeId);

  const enriched = meds.map((m) => {
    const salesRow = db.prepare(`
      SELECT COALESCE(SUM(si.quantity - si.returned_quantity), 0) AS sold_30d
      FROM sale_items si
      JOIN sales sa ON sa.id = si.sale_id
      WHERE si.store_id = ? AND si.medicine_id = ? AND date(sa.sale_date) >= ?
    `).get(req.storeId, m.id, thirtyDaysAgo);

    const lastPurchase = db.prepare(`
      SELECT pi.purchase_rate, po.supplier_id, sup.name AS supplier_name, po.purchase_date
      FROM purchase_items pi
      JOIN purchase_orders po ON po.id = pi.purchase_order_id
      JOIN suppliers sup ON sup.id = po.supplier_id
      WHERE pi.store_id = ? AND pi.medicine_id = ?
      ORDER BY po.purchase_date DESC, po.created_at DESC LIMIT 1
    `).get(req.storeId, m.id);

    const lastBatch = db.prepare(`
      SELECT purchase_price, selling_price, mrp FROM medicine_batches
      WHERE store_id = ? AND medicine_id = ? ORDER BY created_at DESC LIMIT 1
    `).get(req.storeId, m.id);

    const avgDailySales = (salesRow?.sold_30d || 0) / 30;
    const targetStock = Math.max(m.min_stock_threshold * 2, Math.ceil(avgDailySales * leadDays) + m.min_stock_threshold);
    const suggestedReorderQty = Math.max(10, targetStock - m.available_quantity);

    return {
      ...m,
      sold_30d: salesRow?.sold_30d || 0,
      suggested_reorder_qty: suggestedReorderQty,
      last_supplier_id: lastPurchase?.supplier_id || m.last_supplier_id || null,
      last_supplier_name: lastPurchase?.supplier_name || m.last_supplier_name || 'Not assigned',
      last_purchase_price: lastPurchase?.purchase_rate ?? lastBatch?.purchase_price ?? 0,
      last_selling_price: lastBatch?.selling_price ?? 0,
      last_mrp: lastBatch?.mrp ?? 0,
    };
  });

  res.json({ alerts: enriched });
});

// Expiry tracking endpoint
router.get('/alerts/expiry', (req, res) => {
  const db = req.app.locals.db;
  const { window = '60', search = '' } = req.query;
  const today = new Date().toISOString().slice(0, 10);

  const batches = db.prepare(`
    SELECT b.*, m.name AS medicine_name, m.brand_name, m.generic_name, m.rack_location, m.category,
           s.name AS supplier_name
    FROM medicine_batches b
    JOIN medicines m ON m.id = b.medicine_id
    LEFT JOIN suppliers s ON s.id = b.supplier_id
    WHERE b.store_id = ? AND b.is_active = 1 AND b.available_quantity > 0 AND m.is_deleted = 0
    ORDER BY b.expiry_date ASC
  `).all(req.storeId);

  const q = search.trim().toLowerCase();
  const categorized = batches
    .filter((b) => {
      if (q) {
        const hay = `${b.medicine_name} ${b.brand_name} ${b.batch_number} ${b.expiry_date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map((b) => {
      const daysLeft = Math.ceil((new Date(b.expiry_date + 'T00:00:00Z') - new Date(today + 'T00:00:00Z')) / 86400000);
      let bucket = 'safe';
      if (daysLeft <= 0) bucket = 'expired';
      else if (daysLeft <= 7) bucket = '7d';
      else if (daysLeft <= 15) bucket = '15d';
      else if (daysLeft <= 30) bucket = '30d';
      else if (daysLeft <= 60) bucket = '60d';
      return { ...b, days_left: daysLeft, bucket };
    });

  const filtered = window === 'all'
    ? categorized
    : window === 'expired'
      ? categorized.filter((b) => b.bucket === 'expired')
      : categorized.filter((b) => b.days_left <= Number(window));

  const summary = {
    expired: categorized.filter((b) => b.bucket === 'expired').length,
    within7: categorized.filter((b) => b.bucket === '7d').length,
    within15: categorized.filter((b) => b.bucket === '15d').length,
    within30: categorized.filter((b) => b.bucket === '30d').length,
    within60: categorized.filter((b) => b.bucket === '60d').length,
  };

  res.json({ batches: filtered, summary });
});

// Get single medicine with all batches + purchase & sales history
router.get('/:id', (req, res) => {
  const db = req.app.locals.db;
  const medicine = db.prepare(`
    SELECT m.*, s.name AS preferred_supplier_name
    FROM medicines m
    LEFT JOIN suppliers s ON s.id = m.preferred_supplier_id
    WHERE m.id = ? AND m.store_id = ? AND m.is_deleted = 0
  `).get(req.params.id, req.storeId);

  if (!medicine) return res.status(404).json({ error: 'Medicine not found' });

  const batches = db.prepare(`
    SELECT b.*, s.name AS supplier_name
    FROM medicine_batches b
    LEFT JOIN suppliers s ON s.id = b.supplier_id
    WHERE b.medicine_id = ? AND b.store_id = ?
    ORDER BY b.expiry_date ASC
  `).all(medicine.id, req.storeId);

  const movements = db.prepare(`
    SELECT sm.*, b.batch_number
    FROM stock_movements sm
    LEFT JOIN medicine_batches b ON b.id = sm.batch_id
    WHERE sm.medicine_id = ? AND sm.store_id = ?
    ORDER BY sm.created_at DESC LIMIT 50
  `).all(medicine.id, req.storeId);

  const purchaseHistory = db.prepare(`
    SELECT pi.*, po.order_number, po.purchase_date, s.name AS supplier_name
    FROM purchase_items pi
    JOIN purchase_orders po ON po.id = pi.purchase_order_id
    JOIN suppliers s ON s.id = po.supplier_id
    WHERE pi.medicine_id = ? AND pi.store_id = ?
    ORDER BY po.purchase_date DESC LIMIT 20
  `).all(medicine.id, req.storeId);

  const salesHistory = db.prepare(`
    SELECT si.*, sa.invoice_number, sa.sale_date, sa.customer_name
    FROM sale_items si
    JOIN sales sa ON sa.id = si.sale_id
    WHERE si.medicine_id = ? AND si.store_id = ?
    ORDER BY sa.sale_date DESC LIMIT 20
  `).all(medicine.id, req.storeId);

  res.json({ medicine, batches, movements, purchaseHistory, salesHistory });
});

// Add new medicine (optionally with initial batch)
router.post('/', (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const {
      name, brand_name = '', generic_name = '', composition = '', manufacturer = '',
      salt_name = '', category = 'Tablet', barcode = '', hsn_code = '3004',
      gst_percent = 12, min_stock_threshold = 20, rack_location = '',
      preferred_supplier_id = null, unit = 'Strip', schedule_type = 'OTC',
      initialBatch = null,
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Medicine name is required' });
    }

    const medId = uuidv4();
    withTransaction(db, () => {
      db.prepare(`
        INSERT INTO medicines (
          id, store_id, name, brand_name, generic_name, composition, manufacturer,
          salt_name, category, barcode, hsn_code, gst_percent, min_stock_threshold,
          rack_location, preferred_supplier_id, unit, schedule_type
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        medId, req.storeId, name.trim(), brand_name, generic_name, composition, manufacturer,
        salt_name, category, barcode.trim(), hsn_code, Number(gst_percent), Number(min_stock_threshold),
        rack_location, preferred_supplier_id || null, unit, schedule_type
      );

      if (initialBatch && initialBatch.batch_number && initialBatch.expiry_date) {
        const batchId = uuidv4();
        const qty = Math.max(0, Number(initialBatch.available_quantity) || 0);
        db.prepare(`
          INSERT INTO medicine_batches (
            id, store_id, medicine_id, supplier_id, batch_number, mfg_date, expiry_date,
            purchase_price, selling_price, mrp, initial_quantity, available_quantity
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          batchId, req.storeId, medId, preferred_supplier_id || null,
          initialBatch.batch_number.trim(), initialBatch.mfg_date || null, initialBatch.expiry_date,
          Number(initialBatch.purchase_price || 0), Number(initialBatch.selling_price || 0),
          Number(initialBatch.mrp || 0), qty, qty
        );

        if (qty > 0) {
          logStockMovement(db, {
            storeId: req.storeId,
            medicineId: medId,
            batchId,
            movementType: 'opening',
            quantityChange: qty,
            referenceType: 'medicine',
            referenceId: medId,
            notes: `Opening stock batch ${initialBatch.batch_number}`,
            createdBy: req.user.id,
          });
        }
      }

      logAudit(db, {
        storeId: req.storeId,
        userId: req.user.id,
        action: 'ADD_MEDICINE',
        entityType: 'medicine',
        entityId: medId,
        details: { name: name.trim() },
      });

      refreshStoreNotifications(db, req.storeId);
    });

    const created = db.prepare(`SELECT * FROM medicines WHERE id = ?`).get(medId);
    res.status(201).json({ medicine: created });
  } catch (err) {
    next(err);
  }
});

// Update medicine
router.put('/:id', (req, res) => {
  const db = req.app.locals.db;
  const existing = db.prepare(`SELECT * FROM medicines WHERE id = ? AND store_id = ? AND is_deleted = 0`).get(req.params.id, req.storeId);
  if (!existing) return res.status(404).json({ error: 'Medicine not found' });

  const {
    name, brand_name, generic_name, composition, manufacturer, salt_name,
    category, barcode, hsn_code, gst_percent, min_stock_threshold, rack_location,
    preferred_supplier_id, unit, schedule_type,
  } = req.body;

  db.prepare(`
    UPDATE medicines SET
      name = COALESCE(?, name),
      brand_name = COALESCE(?, brand_name),
      generic_name = COALESCE(?, generic_name),
      composition = COALESCE(?, composition),
      manufacturer = COALESCE(?, manufacturer),
      salt_name = COALESCE(?, salt_name),
      category = COALESCE(?, category),
      barcode = COALESCE(?, barcode),
      hsn_code = COALESCE(?, hsn_code),
      gst_percent = COALESCE(?, gst_percent),
      min_stock_threshold = COALESCE(?, min_stock_threshold),
      rack_location = COALESCE(?, rack_location),
      preferred_supplier_id = ?,
      unit = COALESCE(?, unit),
      schedule_type = COALESCE(?, schedule_type),
      updated_at = datetime('now')
    WHERE id = ? AND store_id = ?
  `).run(
    name, brand_name, generic_name, composition, manufacturer, salt_name,
    category, barcode, hsn_code, gst_percent, min_stock_threshold, rack_location,
    preferred_supplier_id !== undefined ? preferred_supplier_id : existing.preferred_supplier_id,
    unit, schedule_type, req.params.id, req.storeId
  );

  logAudit(db, {
    storeId: req.storeId,
    userId: req.user.id,
    action: 'UPDATE_MEDICINE',
    entityType: 'medicine',
    entityId: req.params.id,
  });

  refreshStoreNotifications(db, req.storeId);
  const updated = db.prepare(`SELECT * FROM medicines WHERE id = ?`).get(req.params.id);
  res.json({ medicine: updated });
});

// Audit-controlled soft delete (Owner only)
router.delete('/:id', requireRole('owner'), (req, res) => {
  const db = req.app.locals.db;
  const med = db.prepare(`SELECT id, name FROM medicines WHERE id = ? AND store_id = ? AND is_deleted = 0`).get(req.params.id, req.storeId);
  if (!med) return res.status(404).json({ error: 'Medicine not found' });

  db.prepare(`UPDATE medicines SET is_deleted = 1, updated_at = datetime('now') WHERE id = ? AND store_id = ?`).run(med.id, req.storeId);
  logAudit(db, {
    storeId: req.storeId,
    userId: req.user.id,
    action: 'DELETE_MEDICINE',
    entityType: 'medicine',
    entityId: med.id,
    details: { name: med.name },
  });
  res.json({ message: `${med.name} archived from active inventory` });
});

// Add new batch to existing medicine
router.post('/:id/batches', (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const med = db.prepare(`SELECT * FROM medicines WHERE id = ? AND store_id = ? AND is_deleted = 0`).get(req.params.id, req.storeId);
    if (!med) return res.status(404).json({ error: 'Medicine not found' });

    const { batch_number, mfg_date = null, expiry_date, purchase_price, selling_price, mrp, available_quantity, supplier_id = null } = req.body;
    if (!batch_number || !expiry_date) {
      return res.status(400).json({ error: 'Batch number and expiry date are required' });
    }

    const qty = Math.max(0, Number(available_quantity) || 0);
    const batchId = uuidv4();

    withTransaction(db, () => {
      db.prepare(`
        INSERT INTO medicine_batches (
          id, store_id, medicine_id, supplier_id, batch_number, mfg_date, expiry_date,
          purchase_price, selling_price, mrp, initial_quantity, available_quantity
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        batchId, req.storeId, med.id, supplier_id || med.preferred_supplier_id || null,
        batch_number.trim(), mfg_date, expiry_date,
        Number(purchase_price || 0), Number(selling_price || 0), Number(mrp || 0), qty, qty
      );

      if (qty > 0) {
        logStockMovement(db, {
          storeId: req.storeId,
          medicineId: med.id,
          batchId,
          movementType: 'opening',
          quantityChange: qty,
          referenceType: 'batch',
          referenceId: batchId,
          notes: `Added batch ${batch_number}`,
          createdBy: req.user.id,
        });
      }

      logAudit(db, {
        storeId: req.storeId,
        userId: req.user.id,
        action: 'ADD_BATCH',
        entityType: 'medicine_batch',
        entityId: batchId,
        details: { medicineName: med.name, batch_number, qty, expiry_date },
      });

      refreshStoreNotifications(db, req.storeId);
    });

    const batch = db.prepare(`SELECT * FROM medicine_batches WHERE id = ?`).get(batchId);
    res.status(201).json({ batch });
  } catch (err) {
    next(err);
  }
});

export default router;
