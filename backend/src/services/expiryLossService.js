import { v4 as uuidv4 } from 'uuid';
import { withTransaction } from '../db/localDb.js';
import { logAudit, logStockMovement } from '../utils/audit.js';
import { addDays, refreshStoreNotifications } from './notificationService.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function getExpiryLossAnalytics(db, storeId, { fromDate, toDate } = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const start = fromDate || addDays(today, -90);
  const end = toDate || today;
  const riskHorizon = addDays(today, 60);

  // 1. Potential expiry loss (active stock already expired or expiring within 60 days, not yet written off)
  const atRiskBatches = db.prepare(`
    SELECT b.id, b.medicine_id, b.batch_number, b.expiry_date, b.available_quantity, b.purchase_price, b.mrp,
           m.name AS medicine_name, m.manufacturer, m.category,
           s.name AS supplier_name,
           ROUND(b.available_quantity * b.purchase_price, 2) AS cost_exposure
    FROM medicine_batches b
    JOIN medicines m ON m.id = b.medicine_id
    LEFT JOIN suppliers s ON s.id = b.supplier_id
    WHERE b.store_id = ? AND b.is_active = 1 AND b.available_quantity > 0 AND m.is_deleted = 0
      AND b.expiry_date <= ?
    ORDER BY b.expiry_date ASC
  `).all(storeId, riskHorizon);

  const expiredAtRisk = atRiskBatches.filter((b) => b.expiry_date <= today);
  const approachingAtRisk = atRiskBatches.filter((b) => b.expiry_date > today);

  const potentialExpiryLoss = round2(atRiskBatches.reduce((sum, b) => sum + Number(b.cost_exposure || 0), 0));
  const expiredUnwrittenValue = round2(expiredAtRisk.reduce((sum, b) => sum + Number(b.cost_exposure || 0), 0));
  const approachingRiskValue = round2(approachingAtRisk.reduce((sum, b) => sum + Number(b.cost_exposure || 0), 0));

  // 2. Actual verified expiry write-offs & recovered value
  const records = db.prepare(`
    SELECT elr.*, m.name AS medicine_name, m.manufacturer, m.category, b.batch_number, b.expiry_date
    FROM expiry_loss_records elr
    JOIN medicines m ON m.id = elr.medicine_id
    JOIN medicine_batches b ON b.id = elr.batch_id
    WHERE elr.store_id = ? AND elr.write_off_date BETWEEN ? AND ?
    ORDER BY elr.write_off_date DESC, elr.created_at DESC
  `).all(storeId, start, end);

  const actualExpiryLoss = round2(records.reduce((s, r) => s + Number(r.actual_loss_amount || 0), 0));
  const recoveredValue = round2(records.reduce((s, r) => s + Number(r.recovery_amount || 0), 0));
  const totalUnitsWrittenOff = records.reduce((s, r) => s + Number(r.quantity_written_off || 0), 0);

  // Breakdowns
  const byMedicine = db.prepare(`
    SELECT elr.medicine_id, m.name AS medicine_name, m.manufacturer,
           SUM(elr.quantity_written_off) AS units_written_off,
           ROUND(SUM(elr.actual_loss_amount), 2) AS actual_loss,
           ROUND(SUM(elr.recovery_amount), 2) AS recovered
    FROM expiry_loss_records elr
    JOIN medicines m ON m.id = elr.medicine_id
    WHERE elr.store_id = ? AND elr.write_off_date BETWEEN ? AND ?
    GROUP BY elr.medicine_id
    ORDER BY actual_loss DESC
  `).all(storeId, start, end);

  const byManufacturer = db.prepare(`
    SELECT COALESCE(NULLIF(m.manufacturer, ''), 'Unknown') AS manufacturer,
           SUM(elr.quantity_written_off) AS units_written_off,
           ROUND(SUM(elr.actual_loss_amount), 2) AS actual_loss,
           ROUND(SUM(elr.recovery_amount), 2) AS recovered
    FROM expiry_loss_records elr
    JOIN medicines m ON m.id = elr.medicine_id
    WHERE elr.store_id = ? AND elr.write_off_date BETWEEN ? AND ?
    GROUP BY manufacturer
    ORDER BY actual_loss DESC
  `).all(storeId, start, end);

  const byMonth = db.prepare(`
    SELECT strftime('%Y-%m', write_off_date) AS month,
           SUM(quantity_written_off) AS units,
           ROUND(SUM(actual_loss_amount), 2) AS actual_loss,
           ROUND(SUM(recovery_amount), 2) AS recovered
    FROM expiry_loss_records
    WHERE store_id = ? AND write_off_date BETWEEN ? AND ?
    GROUP BY month
    ORDER BY month ASC
  `).all(storeId, start, end);

  return {
    summary: {
      fromDate: start,
      toDate: end,
      potentialExpiryLoss,
      expiredUnwrittenValue,
      approachingRiskValue,
      actualExpiryLoss,
      recoveredValue,
      netExpiryLoss: round2(actualExpiryLoss - recoveredValue),
      expiredBatchCount: expiredAtRisk.length,
      approachingBatchCount: approachingAtRisk.length,
      writtenOffBatchCount: new Set(records.map((r) => r.batch_id)).size,
      totalUnitsWrittenOff,
    },
    atRiskBatches,
    records,
    byMedicine,
    byManufacturer,
    byMonth,
  };
}

export function writeOffExpiredBatch(db, {
  storeId,
  userId,
  batchId,
  quantity,
  recoveryAmount = 0,
  recoveryStatus = 'none',
  reason = 'Expired stock write-off',
}) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty <= 0) {
    throw Object.assign(new Error('Write-off quantity must be a positive integer'), { statusCode: 400 });
  }
  if (!['none', 'pending_credit', 'recovered'].includes(recoveryStatus)) {
    throw Object.assign(new Error('Invalid recovery status'), { statusCode: 400 });
  }

  return withTransaction(db, () => {
    const batch = db.prepare(`SELECT * FROM medicine_batches WHERE id = ? AND store_id = ?`).get(batchId, storeId);
    if (!batch) throw Object.assign(new Error('Batch not found'), { statusCode: 404 });
    if (batch.available_quantity < qty) {
      throw Object.assign(new Error(`Insufficient batch quantity. Available: ${batch.available_quantity}`), { statusCode: 400 });
    }

    const actualLoss = round2(qty * Number(batch.purchase_price));
    const recAmt = Math.max(0, Math.min(actualLoss, round2(Number(recoveryAmount) || 0)));
    const recordId = uuidv4();

    db.prepare(`
      INSERT INTO expiry_loss_records (
        id, store_id, batch_id, medicine_id, quantity_written_off, inventory_cost,
        actual_loss_amount, recovery_amount, recovery_status, reason, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(recordId, storeId, batch.id, batch.medicine_id, qty, batch.purchase_price, actualLoss, recAmt, recoveryStatus, reason, userId);

    db.prepare(`
      UPDATE medicine_batches
      SET available_quantity = available_quantity - ?,
          is_active = CASE WHEN available_quantity - ? = 0 THEN 0 ELSE is_active END,
          updated_at = datetime('now')
      WHERE id = ? AND store_id = ?
    `).run(qty, qty, batch.id, storeId);

    logStockMovement(db, {
      storeId,
      medicineId: batch.medicine_id,
      batchId: batch.id,
      movementType: 'adjustment',
      quantityChange: -qty,
      referenceType: 'expiry_loss',
      referenceId: recordId,
      notes: reason,
      createdBy: userId,
    });

    logAudit(db, {
      storeId,
      userId,
      action: 'WRITE_OFF_EXPIRED_BATCH',
      entityType: 'expiry_loss_record',
      entityId: recordId,
      details: { batchId: batch.id, batchNumber: batch.batch_number, qty, actualLoss, recAmt },
    });

    refreshStoreNotifications(db, storeId);
    return db.prepare(`SELECT * FROM expiry_loss_records WHERE id = ?`).get(recordId);
  });
}

export function updateExpiryRecovery(db, { storeId, userId, recordId, recoveryAmount, recoveryStatus }) {
  const existing = db.prepare(`SELECT * FROM expiry_loss_records WHERE id = ? AND store_id = ?`).get(recordId, storeId);
  if (!existing) throw Object.assign(new Error('Expiry loss record not found'), { statusCode: 404 });

  const amt = Math.max(0, Math.min(existing.actual_loss_amount, round2(Number(recoveryAmount) || 0)));
  const status = recoveryStatus || (amt > 0 ? 'recovered' : 'none');

  db.prepare(`
    UPDATE expiry_loss_records SET recovery_amount = ?, recovery_status = ? WHERE id = ? AND store_id = ?
  `).run(amt, status, recordId, storeId);

  logAudit(db, {
    storeId,
    userId,
    action: 'UPDATE_EXPIRY_RECOVERY',
    entityType: 'expiry_loss_record',
    entityId: recordId,
    details: { recoveryAmount: amt, recoveryStatus: status },
  });

  return db.prepare(`SELECT * FROM expiry_loss_records WHERE id = ?`).get(recordId);
}
