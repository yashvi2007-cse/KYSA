import { v4 as uuidv4 } from 'uuid';
import { withTransaction } from '../db/localDb.js';
import { logAudit, logStockMovement } from '../utils/audit.js';
import { refreshStoreNotifications } from './notificationService.js';
import { syncStockoutIncidents } from './stockoutService.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function createPurchaseOrder(db, {
  storeId,
  userId,
  supplierId,
  invoiceNumber = '',
  purchaseDate = new Date().toISOString().slice(0, 10),
  status = 'received',
  paidAmount = 0,
  invoiceFileUrl = null,
  notes = '',
  items = [],
}) {
  if (!supplierId) {
    throw Object.assign(new Error('Supplier is required'), { statusCode: 400 });
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw Object.assign(new Error('Purchase order must contain at least one medicine'), { statusCode: 400 });
  }

  return withTransaction(db, () => {
    const supplier = db.prepare(`SELECT * FROM suppliers WHERE id = ? AND store_id = ?`).get(supplierId, storeId);
    if (!supplier) {
      throw Object.assign(new Error('Supplier not found'), { statusCode: 404 });
    }

    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM purchase_orders WHERE store_id = ?`).get(storeId);
    const orderNumber = `PO-${purchaseDate.replace(/-/g, '').slice(2)}-${String((countRow?.cnt || 0) + 1).padStart(4, '0')}`;
    const poId = uuidv4();

    let subtotal = 0;
    let discountTotal = 0;
    let gstTotal = 0;

    const preparedItems = items.map((item) => {
      const qty = Number(item.quantity);
      const rate = Number(item.purchaseRate);
      const discPct = Math.max(0, Math.min(100, Number(item.discountPercent) || 0));
      const gstPct = Math.max(0, Number(item.gstPercent) || 0);

      if (!item.medicineId || !item.batchNumber || !item.expiryDate || qty <= 0) {
        throw Object.assign(new Error('Each purchase item requires medicine, batch number, expiry date, and positive quantity'), { statusCode: 400 });
      }

      const med = db.prepare(`SELECT id, name FROM medicines WHERE id = ? AND store_id = ? AND is_deleted = 0`).get(item.medicineId, storeId);
      if (!med) {
        throw Object.assign(new Error(`Medicine not found: ${item.medicineId}`), { statusCode: 404 });
      }

      const gross = round2(rate * qty);
      const discAmt = round2(gross * (discPct / 100));
      const taxable = round2(gross - discAmt);
      const gstAmt = round2(taxable * (gstPct / 100));
      const lineTotal = round2(taxable + gstAmt);

      subtotal = round2(subtotal + gross);
      discountTotal = round2(discountTotal + discAmt);
      gstTotal = round2(gstTotal + gstAmt);

      return {
        ...item,
        med,
        qty,
        rate,
        discPct,
        gstPct,
        lineTotal,
        sellingPrice: Number(item.sellingPrice || item.mrp || rate * 1.2),
        mrp: Number(item.mrp || item.sellingPrice || rate * 1.25),
      };
    });

    const totalAmount = round2(subtotal - discountTotal + gstTotal);
    const paid = Math.max(0, Math.min(totalAmount, Number(paidAmount) || 0));
    const paymentStatus = paid >= totalAmount ? 'paid' : paid > 0 ? 'partial' : 'pending';

    db.prepare(`
      INSERT INTO purchase_orders (
        id, store_id, supplier_id, invoice_number, order_number, purchase_date,
        status, subtotal, discount_amount, gst_amount, total_amount, paid_amount,
        payment_status, invoice_file_url, notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      poId, storeId, supplierId, invoiceNumber, orderNumber, purchaseDate,
      status, subtotal, discountTotal, gstTotal, totalAmount, paid,
      paymentStatus, invoiceFileUrl, notes, userId
    );

    for (const item of preparedItems) {
      db.prepare(`
        INSERT INTO purchase_items (
          id, store_id, purchase_order_id, medicine_id, batch_number, mfg_date,
          expiry_date, quantity, purchase_rate, selling_price, mrp, gst_percent,
          discount_percent, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        uuidv4(), storeId, poId, item.medicineId, item.batchNumber.trim(), item.mfgDate || null,
        item.expiryDate, item.qty, item.rate, item.sellingPrice, item.mrp, item.gstPct,
        item.discPct, item.lineTotal
      );

      if (status === 'received') {
        applyBatchReceipt(db, {
          storeId,
          supplierId,
          poId,
          orderNumber,
          userId,
          item,
        });
      }
    }

    if (status === 'received') {
      const unpaid = round2(totalAmount - paid);
      if (unpaid > 0) {
        db.prepare(`
          UPDATE suppliers SET outstanding_balance = outstanding_balance + ?, updated_at = datetime('now')
          WHERE id = ? AND store_id = ?
        `).run(unpaid, supplierId, storeId);
      }
      if (paid > 0) {
        db.prepare(`
          INSERT INTO payments (id, store_id, party_type, party_id, reference_id, amount, payment_method, notes, created_by)
          VALUES (?, ?, 'supplier', ?, ?, ?, 'Bank Transfer', ?, ?)
        `).run(uuidv4(), storeId, supplierId, poId, paid, `Payment for ${orderNumber}`, userId);
      }
    }

    logAudit(db, {
      storeId,
      userId,
      action: 'CREATE_PURCHASE_ORDER',
      entityType: 'purchase_order',
      entityId: poId,
      details: { orderNumber, status, totalAmount, itemCount: preparedItems.length },
    });

    refreshStoreNotifications(db, storeId);
    syncStockoutIncidents(db, storeId);
    return getPurchaseOrderById(db, storeId, poId);
  });
}

export function confirmPurchaseReceipt(db, { storeId, userId, purchaseOrderId, paidAmount }) {
  return withTransaction(db, () => {
    const po = db.prepare(`SELECT * FROM purchase_orders WHERE id = ? AND store_id = ?`).get(purchaseOrderId, storeId);
    if (!po) {
      throw Object.assign(new Error('Purchase order not found'), { statusCode: 404 });
    }
    if (po.status === 'received') {
      throw Object.assign(new Error('Purchase order is already received'), { statusCode: 400 });
    }
    if (po.status === 'cancelled') {
      throw Object.assign(new Error('Cancelled purchase order cannot be received'), { statusCode: 400 });
    }

    const items = db.prepare(`SELECT * FROM purchase_items WHERE purchase_order_id = ? AND store_id = ?`).all(purchaseOrderId, storeId);
    for (const item of items) {
      applyBatchReceipt(db, {
        storeId,
        supplierId: po.supplier_id,
        poId: po.id,
        orderNumber: po.order_number,
        userId,
        item: {
          medicineId: item.medicine_id,
          batchNumber: item.batch_number,
          mfgDate: item.mfg_date,
          expiryDate: item.expiry_date,
          qty: item.quantity,
          rate: item.purchase_rate,
          sellingPrice: item.selling_price,
          mrp: item.mrp,
        },
      });
    }

    const finalPaid = paidAmount !== undefined ? Math.max(0, Math.min(po.total_amount, Number(paidAmount))) : po.paid_amount;
    const paymentStatus = finalPaid >= po.total_amount ? 'paid' : finalPaid > 0 ? 'partial' : 'pending';
    const unpaid = round2(po.total_amount - finalPaid);

    db.prepare(`
      UPDATE purchase_orders
      SET status = 'received', paid_amount = ?, payment_status = ?, updated_at = datetime('now')
      WHERE id = ? AND store_id = ?
    `).run(finalPaid, paymentStatus, purchaseOrderId, storeId);

    if (unpaid > 0) {
      db.prepare(`
        UPDATE suppliers SET outstanding_balance = outstanding_balance + ?, updated_at = datetime('now')
        WHERE id = ? AND store_id = ?
      `).run(unpaid, po.supplier_id, storeId);
    }

    logAudit(db, {
      storeId,
      userId,
      action: 'RECEIVE_PURCHASE_ORDER',
      entityType: 'purchase_order',
      entityId: po.id,
      details: { orderNumber: po.order_number },
    });

    refreshStoreNotifications(db, storeId);
    syncStockoutIncidents(db, storeId);
    return getPurchaseOrderById(db, storeId, po.id);
  });
}

function applyBatchReceipt(db, { storeId, supplierId, poId, orderNumber, userId, item }) {
  const existingBatch = db.prepare(`
    SELECT * FROM medicine_batches
    WHERE store_id = ? AND medicine_id = ? AND batch_number = ?
  `).get(storeId, item.medicineId, item.batchNumber.trim());

  let batchId;
  if (existingBatch) {
    batchId = existingBatch.id;
    db.prepare(`
      UPDATE medicine_batches
      SET available_quantity = available_quantity + ?,
          initial_quantity = initial_quantity + ?,
          purchase_price = ?,
          selling_price = ?,
          mrp = ?,
          expiry_date = ?,
          supplier_id = ?,
          is_active = 1,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(item.qty, item.qty, item.rate, item.sellingPrice, item.mrp, item.expiryDate, supplierId, batchId);
  } else {
    batchId = uuidv4();
    db.prepare(`
      INSERT INTO medicine_batches (
        id, store_id, medicine_id, supplier_id, batch_number, mfg_date,
        expiry_date, purchase_price, selling_price, mrp, initial_quantity, available_quantity
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      batchId, storeId, item.medicineId, supplierId, item.batchNumber.trim(), item.mfgDate || null,
      item.expiryDate, item.rate, item.sellingPrice, item.mrp, item.qty, item.qty
    );
  }

  logStockMovement(db, {
    storeId,
    medicineId: item.medicineId,
    batchId,
    movementType: 'purchase',
    quantityChange: item.qty,
    referenceType: 'purchase_order',
    referenceId: poId,
    notes: `Received via ${orderNumber}`,
    createdBy: userId,
  });
}

export function getPurchaseOrderById(db, storeId, poId) {
  const po = db.prepare(`
    SELECT po.*, s.name AS supplier_name, s.phone AS supplier_phone, s.gstin AS supplier_gstin
    FROM purchase_orders po
    JOIN suppliers s ON s.id = po.supplier_id
    WHERE po.id = ? AND po.store_id = ?
  `).get(poId, storeId);
  if (!po) return null;
  const items = db.prepare(`
    SELECT pi.*, m.name AS medicine_name, m.brand_name
    FROM purchase_items pi
    JOIN medicines m ON m.id = pi.medicine_id
    WHERE pi.purchase_order_id = ? AND pi.store_id = ?
  `).all(poId, storeId);
  return { ...po, items };
}
