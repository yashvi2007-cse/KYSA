import { v4 as uuidv4 } from 'uuid';
import { withTransaction } from '../db/localDb.js';
import { logAudit, logStockMovement } from '../utils/audit.js';
import { refreshStoreNotifications } from './notificationService.js';
import { syncStockoutIncidents } from './stockoutService.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function createSale(db, {
  storeId,
  userId,
  customerId = null,
  customerName = 'Walk-in Customer',
  customerPhone = '',
  items = [],
  billDiscountPercent = 0,
  paymentMethod = 'Cash',
  notes = '',
  today = new Date().toISOString().slice(0, 10),
}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw Object.assign(new Error('Cart cannot be empty'), { statusCode: 400 });
  }
  const billDiscPct = Math.max(0, Math.min(100, Number(billDiscountPercent) || 0));

  return withTransaction(db, () => {
    const settings = db.prepare(`SELECT invoice_prefix FROM store_settings WHERE store_id = ?`).get(storeId);
    const prefix = settings?.invoice_prefix || 'MS';

    // Upsert customer if phone is provided
    let resolvedCustomerId = customerId;
    let resolvedCustomerName = customerName?.trim() || 'Walk-in Customer';
    const cleanPhone = (customerPhone || '').trim();

    if (!resolvedCustomerId && cleanPhone) {
      const existingCust = db.prepare(`SELECT id, name FROM customers WHERE store_id = ? AND phone = ?`).get(storeId, cleanPhone);
      if (existingCust) {
        resolvedCustomerId = existingCust.id;
        if (!customerName || customerName === 'Walk-in Customer') {
          resolvedCustomerName = existingCust.name;
        }
      } else {
        resolvedCustomerId = uuidv4();
        db.prepare(`
          INSERT INTO customers (id, store_id, name, phone) VALUES (?, ?, ?, ?)
        `).run(resolvedCustomerId, storeId, resolvedCustomerName, cleanPhone);
      }
    }

    const allocatedLines = [];

    for (const item of items) {
      const qtyNeeded = Number(item.quantity);
      if (!Number.isInteger(qtyNeeded) || qtyNeeded <= 0) {
        throw Object.assign(new Error('Item quantity must be a positive integer'), { statusCode: 400 });
      }

      const med = db.prepare(`
        SELECT id, name, gst_percent FROM medicines
        WHERE id = ? AND store_id = ? AND is_deleted = 0
      `).get(item.medicineId, storeId);

      if (!med) {
        throw Object.assign(new Error(`Medicine not found: ${item.medicineId}`), { statusCode: 404 });
      }

      const itemDiscPct = Math.max(0, Math.min(100, Number(item.discountPercent) || 0));
      const gstPct = item.gstPercent !== undefined ? Number(item.gstPercent) : Number(med.gst_percent);

      if (item.batchId) {
        // Explicit batch selected
        const batch = db.prepare(`
          SELECT * FROM medicine_batches
          WHERE id = ? AND medicine_id = ? AND store_id = ? AND is_active = 1
        `).get(item.batchId, med.id, storeId);

        if (!batch) {
          throw Object.assign(new Error(`Batch not found for ${med.name}`), { statusCode: 404 });
        }
        if (batch.expiry_date <= today) {
          throw Object.assign(
            new Error(`Cannot sell expired batch ${batch.batch_number} of ${med.name} (expired ${batch.expiry_date})`),
            { statusCode: 400 }
          );
        }
        if (batch.available_quantity < qtyNeeded) {
          throw Object.assign(
            new Error(`Insufficient stock in batch ${batch.batch_number} of ${med.name}. Available: ${batch.available_quantity}, requested: ${qtyNeeded}`),
            { statusCode: 400 }
          );
        }

        allocatedLines.push({
          med,
          batch,
          quantity: qtyNeeded,
          sellingPrice: item.sellingPrice !== undefined ? Number(item.sellingPrice) : Number(batch.selling_price),
          discountPercent: itemDiscPct,
          gstPercent: gstPct,
        });
      } else {
        // FEFO: First Expired, First Out across eligible non-expired batches
        const eligibleBatches = db.prepare(`
          SELECT * FROM medicine_batches
          WHERE store_id = ? AND medicine_id = ? AND is_active = 1
            AND available_quantity > 0 AND expiry_date > ?
          ORDER BY expiry_date ASC, created_at ASC
        `).all(storeId, med.id, today);

        const totalAvailable = eligibleBatches.reduce((sum, b) => sum + b.available_quantity, 0);
        if (totalAvailable < qtyNeeded) {
          // Check if there is expired stock to give a helpful message
          const expiredCount = db.prepare(`
            SELECT COALESCE(SUM(available_quantity), 0) AS qty FROM medicine_batches
            WHERE store_id = ? AND medicine_id = ? AND available_quantity > 0 AND expiry_date <= ?
          `).get(storeId, med.id, today)?.qty || 0;

          const expiredNote = expiredCount > 0 ? ` (${expiredCount} units are expired and blocked from sale)` : '';
          throw Object.assign(
            new Error(`Insufficient eligible stock for ${med.name}. Available: ${totalAvailable}, requested: ${qtyNeeded}${expiredNote}`),
            { statusCode: 400 }
          );
        }

        let remaining = qtyNeeded;
        for (const batch of eligibleBatches) {
          if (remaining <= 0) break;
          const take = Math.min(remaining, batch.available_quantity);
          allocatedLines.push({
            med,
            batch,
            quantity: take,
            sellingPrice: item.sellingPrice !== undefined ? Number(item.sellingPrice) : Number(batch.selling_price),
            discountPercent: itemDiscPct,
            gstPercent: gstPct,
          });
          remaining -= take;
        }
      }
    }

    // Calculate totals
    let subtotal = 0;
    let itemDiscountTotal = 0;
    let afterItemDiscountTotal = 0;
    let cogsTotal = 0;

    const preparedItems = allocatedLines.map((line) => {
      const gross = round2(line.sellingPrice * line.quantity);
      const itemDiscAmt = round2(gross * (line.discountPercent / 100));
      const afterItemDisc = round2(gross - itemDiscAmt);

      subtotal = round2(subtotal + gross);
      itemDiscountTotal = round2(itemDiscountTotal + itemDiscAmt);
      afterItemDiscountTotal = round2(afterItemDiscountTotal + afterItemDisc);
      cogsTotal = round2(cogsTotal + Number(line.batch.purchase_price) * line.quantity);

      return {
        ...line,
        gross,
        itemDiscAmt,
        afterItemDisc,
      };
    });

    const billDiscountAmount = round2(afterItemDiscountTotal * (billDiscPct / 100));
    const totalAmount = round2(afterItemDiscountTotal - billDiscountAmount);

    let gstTotal = 0;
    const finalizedItems = preparedItems.map((line) => {
      const billShare = afterItemDiscountTotal > 0 ? (line.afterItemDisc / afterItemDiscountTotal) * billDiscountAmount : 0;
      const lineNet = round2(line.afterItemDisc - billShare);
      // Extract GST from inclusive retail price
      const lineGst = line.gstPercent > 0
        ? round2(lineNet - lineNet / (1 + line.gstPercent / 100))
        : 0;
      gstTotal = round2(gstTotal + lineGst);
      return {
        ...line,
        lineNet,
        lineGst,
      };
    });

    // Generate unique invoice number
    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM sales WHERE store_id = ?`).get(storeId);
    const seq = String((countRow?.cnt || 0) + 1).padStart(5, '0');
    const datePart = today.replace(/-/g, '').slice(2);
    const invoiceNumber = `${prefix}-${datePart}-${seq}`;
    const saleId = uuidv4();

    db.prepare(`
      INSERT INTO sales (
        id, store_id, customer_id, customer_name, customer_phone, invoice_number,
        sale_date, subtotal, item_discount_total, bill_discount_percent, bill_discount_amount,
        gst_amount, total_amount, cogs_total, payment_method, status, notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)
    `).run(
      saleId, storeId, resolvedCustomerId, resolvedCustomerName, cleanPhone, invoiceNumber,
      subtotal, itemDiscountTotal, billDiscPct, billDiscountAmount,
      gstTotal, totalAmount, cogsTotal, paymentMethod, notes, userId
    );

    for (const item of finalizedItems) {
      db.prepare(`
        INSERT INTO sale_items (
          id, store_id, sale_id, medicine_id, batch_id, medicine_name, batch_number,
          expiry_date, quantity, returned_quantity, mrp, selling_price, purchase_price,
          discount_percent, discount_amount, gst_percent, gst_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        uuidv4(), storeId, saleId, item.med.id, item.batch.id, item.med.name, item.batch.batch_number,
        item.batch.expiry_date, item.quantity, item.batch.mrp, item.sellingPrice, item.batch.purchase_price,
        item.discountPercent, item.itemDiscAmt, item.gstPercent, item.lineGst, item.lineNet
      );

      // Deduct batch stock
      db.prepare(`
        UPDATE medicine_batches
        SET available_quantity = available_quantity - ?, updated_at = datetime('now')
        WHERE id = ? AND store_id = ?
      `).run(item.quantity, item.batch.id, storeId);

      logStockMovement(db, {
        storeId,
        medicineId: item.med.id,
        batchId: item.batch.id,
        movementType: 'sale',
        quantityChange: -item.quantity,
        referenceType: 'sale',
        referenceId: saleId,
        notes: `Sold via ${invoiceNumber}`,
        createdBy: userId,
      });
    }

    // Record payment & update customer totals
    db.prepare(`
      INSERT INTO payments (id, store_id, party_type, party_id, reference_id, amount, payment_method, notes, created_by)
      VALUES (?, ?, 'sale', ?, ?, ?, ?, ?, ?)
    `).run(uuidv4(), storeId, resolvedCustomerId, saleId, totalAmount, paymentMethod, `Invoice ${invoiceNumber}`, userId);

    if (resolvedCustomerId) {
      const creditDelta = paymentMethod === 'Credit' ? totalAmount : 0;
      db.prepare(`
        UPDATE customers
        SET total_spent = total_spent + ?, outstanding_balance = outstanding_balance + ?, updated_at = datetime('now')
        WHERE id = ? AND store_id = ?
      `).run(totalAmount, creditDelta, resolvedCustomerId, storeId);
    }

    logAudit(db, {
      storeId,
      userId,
      action: 'CREATE_SALE',
      entityType: 'sale',
      entityId: saleId,
      details: { invoiceNumber, totalAmount, itemCount: finalizedItems.length, paymentMethod },
    });

    refreshStoreNotifications(db, storeId);
    syncStockoutIncidents(db, storeId, today);

    return getSaleById(db, storeId, saleId);
  });
}

export function processSaleReturn(db, { storeId, userId, saleId, returnItems = [], reason = '' }) {
  return withTransaction(db, () => {
    const sale = db.prepare(`SELECT * FROM sales WHERE id = ? AND store_id = ?`).get(saleId, storeId);
    if (!sale) {
      throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });
    }
    if (sale.status === 'cancelled' || sale.status === 'returned') {
      throw Object.assign(new Error(`Invoice is already ${sale.status}`), { statusCode: 400 });
    }

    const saleItems = db.prepare(`SELECT * FROM sale_items WHERE sale_id = ? AND store_id = ?`).all(saleId, storeId);

    // If returnItems is empty, perform full cancellation/return of remaining quantities
    const itemsToReturn = returnItems.length > 0
      ? returnItems
      : saleItems.map((si) => ({ saleItemId: si.id, quantity: si.quantity - si.returned_quantity }));

    let refundTotal = 0;
    let cogsReversed = 0;

    for (const reqItem of itemsToReturn) {
      const si = saleItems.find((x) => x.id === reqItem.saleItemId);
      if (!si) {
        throw Object.assign(new Error(`Sale item not found: ${reqItem.saleItemId}`), { statusCode: 404 });
      }
      const qty = Number(reqItem.quantity);
      const returnable = si.quantity - si.returned_quantity;
      if (!Number.isInteger(qty) || qty <= 0 || qty > returnable) {
        throw Object.assign(
          new Error(`Invalid return quantity for ${si.medicine_name}. Returnable: ${returnable}`),
          { statusCode: 400 }
        );
      }

      const unitNet = si.line_total / si.quantity;
      refundTotal = round2(refundTotal + unitNet * qty);
      cogsReversed = round2(cogsReversed + si.purchase_price * qty);

      db.prepare(`
        UPDATE sale_items SET returned_quantity = returned_quantity + ? WHERE id = ?
      `).run(qty, si.id);

      db.prepare(`
        UPDATE medicine_batches
        SET available_quantity = available_quantity + ?, updated_at = datetime('now')
        WHERE id = ? AND store_id = ?
      `).run(qty, si.batch_id, storeId);

      logStockMovement(db, {
        storeId,
        medicineId: si.medicine_id,
        batchId: si.batch_id,
        movementType: 'return',
        quantityChange: qty,
        referenceType: 'sale',
        referenceId: saleId,
        notes: reason || `Return against ${sale.invoice_number}`,
        createdBy: userId,
      });
    }

    // Check if all items are fully returned
    const updatedItems = db.prepare(`SELECT quantity, returned_quantity FROM sale_items WHERE sale_id = ?`).all(saleId);
    const allReturned = updatedItems.every((x) => x.returned_quantity >= x.quantity);
    const newStatus = allReturned ? 'returned' : 'partially_returned';

    db.prepare(`
      UPDATE sales
      SET status = ?,
          total_amount = MAX(0, ROUND(total_amount - ?, 2)),
          cogs_total = MAX(0, ROUND(cogs_total - ?, 2)),
          notes = CASE WHEN ? != '' THEN notes || ' | Return: ' || ? ELSE notes END
      WHERE id = ? AND store_id = ?
    `).run(newStatus, refundTotal, cogsReversed, reason, reason, saleId, storeId);

    if (sale.customer_id) {
      db.prepare(`
        UPDATE customers
        SET total_spent = MAX(0, ROUND(total_spent - ?, 2)), updated_at = datetime('now')
        WHERE id = ? AND store_id = ?
      `).run(refundTotal, sale.customer_id, storeId);
    }

    logAudit(db, {
      storeId,
      userId,
      action: 'RETURN_SALE',
      entityType: 'sale',
      entityId: saleId,
      details: { invoiceNumber: sale.invoice_number, refundTotal, newStatus, reason },
    });

    refreshStoreNotifications(db, storeId);
    syncStockoutIncidents(db, storeId);

    return getSaleById(db, storeId, saleId);
  });
}

export function getSaleById(db, storeId, saleId) {
  const sale = db.prepare(`SELECT * FROM sales WHERE id = ? AND store_id = ?`).get(saleId, storeId);
  if (!sale) return null;
  const items = db.prepare(`SELECT * FROM sale_items WHERE sale_id = ? AND store_id = ?`).all(saleId, storeId);
  const store = db.prepare(`SELECT name, address, city, state, pincode, contact_number, gstin, dl_number, logo_url FROM stores WHERE id = ?`).get(storeId);
  const settings = db.prepare(`SELECT invoice_footer, thermal_paper_width_mm, currency_symbol FROM store_settings WHERE store_id = ?`).get(storeId);
  return { ...sale, items, store, settings };
}
