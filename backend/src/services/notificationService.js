import { v4 as uuidv4 } from 'uuid';

export function refreshStoreNotifications(db, storeId) {
  const today = new Date().toISOString().slice(0, 10);
  const settings = db.prepare(`SELECT expiry_alert_days, notification_prefs FROM store_settings WHERE store_id = ?`).get(storeId);
  const alertDays = settings ? JSON.parse(settings.expiry_alert_days || '[7,15,30,60]') : [7, 15, 30, 60];
  const maxAlertDay = Math.max(...alertDays, 60);

  // 1. Low stock & Out of stock check per medicine
  const meds = db.prepare(`
    SELECT m.id, m.name, m.min_stock_threshold,
      COALESCE(SUM(CASE WHEN b.expiry_date > ? AND b.is_active = 1 THEN b.available_quantity ELSE 0 END), 0) AS usable_qty
    FROM medicines m
    LEFT JOIN medicine_batches b ON b.medicine_id = m.id AND b.store_id = m.store_id
    WHERE m.store_id = ? AND m.is_deleted = 0
    GROUP BY m.id
  `).all(today, storeId);

  for (const med of meds) {
    if (med.usable_qty === 0) {
      upsertNotification(db, {
        storeId,
        type: 'out_of_stock',
        severity: 'critical',
        title: `Out of Stock: ${med.name}`,
        message: `${med.name} has 0 usable units remaining. Reorder immediately.`,
        entityType: 'medicine',
        entityId: med.id,
      });
    } else if (med.usable_qty <= med.min_stock_threshold) {
      upsertNotification(db, {
        storeId,
        type: 'low_stock',
        severity: 'warning',
        title: `Low Stock: ${med.name}`,
        message: `${med.name} has ${med.usable_qty} units left (threshold: ${med.min_stock_threshold}).`,
        entityType: 'medicine',
        entityId: med.id,
      });
    } else {
      // Auto-resolve active low/out-of-stock notifications when stock is replenished
      db.prepare(`
        UPDATE notifications
        SET status = 'resolved'
        WHERE store_id = ? AND entity_id = ? AND type IN ('low_stock', 'out_of_stock') AND status IN ('unread', 'read', 'snoozed')
      `).run(storeId, med.id);
    }
  }

  // 2. Expiry & Expired batch check
  const futureDate = addDays(today, maxAlertDay);
  const batches = db.prepare(`
    SELECT b.id, b.batch_number, b.expiry_date, b.available_quantity, m.name AS medicine_name
    FROM medicine_batches b
    JOIN medicines m ON m.id = b.medicine_id
    WHERE b.store_id = ? AND b.is_active = 1 AND b.available_quantity > 0 AND m.is_deleted = 0
      AND b.expiry_date <= ?
  `).all(storeId, futureDate);

  for (const batch of batches) {
    if (batch.expiry_date <= today) {
      upsertNotification(db, {
        storeId,
        type: 'expired',
        severity: 'critical',
        title: `Expired Batch: ${batch.medicine_name}`,
        message: `Batch ${batch.batch_number} (${batch.available_quantity} units) expired on ${batch.expiry_date}. Do not sell.`,
        entityType: 'batch',
        entityId: batch.id,
      });
    } else {
      const daysLeft = diffDays(today, batch.expiry_date);
      const severity = daysLeft <= 15 ? 'critical' : 'warning';
      upsertNotification(db, {
        storeId,
        type: 'expiring',
        severity,
        title: `Expiring in ${daysLeft}d: ${batch.medicine_name}`,
        message: `Batch ${batch.batch_number} (${batch.available_quantity} units) expires on ${batch.expiry_date}.`,
        entityType: 'batch',
        entityId: batch.id,
      });
    }
  }
}

function upsertNotification(db, { storeId, type, severity, title, message, entityType, entityId }) {
  const existing = db.prepare(`
    SELECT id, status, snoozed_until FROM notifications
    WHERE store_id = ? AND type = ? AND entity_id = ? AND status != 'resolved'
    ORDER BY created_at DESC LIMIT 1
  `).get(storeId, type, entityId);

  if (existing) {
    // If snoozed and snooze period hasn't expired, keep it snoozed
    if (existing.status === 'snoozed' && existing.snoozed_until && existing.snoozed_until > new Date().toISOString()) {
      return;
    }
    db.prepare(`
      UPDATE notifications SET title = ?, message = ?, severity = ?
      WHERE id = ?
    `).run(title, message, severity, existing.id);
    return;
  }

  db.prepare(`
    INSERT INTO notifications (id, store_id, type, severity, title, message, entity_type, entity_id, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'unread')
  `).run(uuidv4(), storeId, type, severity, title, message, entityType, entityId);
}

export function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function diffDays(fromDateStr, toDateStr) {
  const a = new Date(fromDateStr + 'T00:00:00Z').getTime();
  const b = new Date(toDateStr + 'T00:00:00Z').getTime();
  return Math.ceil((b - a) / (1000 * 60 * 60 * 24));
}
