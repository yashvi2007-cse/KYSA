import { v4 as uuidv4 } from 'uuid';
import { addDays } from './notificationService.js';

/**
 * Synchronizes stockout state transitions for all active medicines in a store.
 * Rule: A stockout incident is recorded ONLY on transition from >0 to 0 usable stock.
 * Consecutive transactions/days while already at 0 do NOT create duplicate incidents.
 */
export function syncStockoutIncidents(db, storeId, today = new Date().toISOString().slice(0, 10)) {
  const meds = db.prepare(`
    SELECT m.id, m.name,
      COALESCE(SUM(CASE WHEN b.expiry_date > ? AND b.is_active = 1 THEN b.available_quantity ELSE 0 END), 0) AS usable_qty
    FROM medicines m
    LEFT JOIN medicine_batches b ON b.medicine_id = m.id AND b.store_id = m.store_id
    WHERE m.store_id = ? AND m.is_deleted = 0
    GROUP BY m.id
  `).all(today, storeId);

  for (const med of meds) {
    const activeIncident = db.prepare(`
      SELECT id, stockout_started_at FROM stockout_incidents
      WHERE store_id = ? AND medicine_id = ? AND incident_status = 'active'
      ORDER BY stockout_started_at DESC LIMIT 1
    `).get(storeId, med.id);

    if (med.usable_qty === 0 && !activeIncident) {
      db.prepare(`
        INSERT INTO stockout_incidents (id, store_id, medicine_id, batch_or_inventory_reference, stockout_started_at, incident_status)
        VALUES (?, ?, ?, 'usable_stock_zero', datetime('now'), 'active')
      `).run(uuidv4(), storeId, med.id);
    } else if (med.usable_qty > 0 && activeIncident) {
      const startedMs = new Date(activeIncident.stockout_started_at.replace(' ', 'T') + 'Z').getTime();
      const nowMs = Date.now();
      const durationHours = Math.max(0, Number(((nowMs - startedMs) / 3600000).toFixed(2)));
      db.prepare(`
        UPDATE stockout_incidents
        SET incident_status = 'resolved',
            restocked_at = datetime('now'),
            duration_hours = ?
        WHERE id = ?
      `).run(durationHours, activeIncident.id);
    }
  }
}

export function getStockoutFrequencyAnalytics(db, storeId, { fromDate, toDate } = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const start = fromDate || addDays(today, -90);
  const end = toDate || today;

  syncStockoutIncidents(db, storeId, today);

  const incidents = db.prepare(`
    SELECT si.*, m.name AS medicine_name, m.category, m.min_stock_threshold, s.name AS preferred_supplier_name
    FROM stockout_incidents si
    JOIN medicines m ON m.id = si.medicine_id
    LEFT JOIN suppliers s ON s.id = m.preferred_supplier_id
    WHERE si.store_id = ? AND date(si.stockout_started_at) BETWEEN ? AND ?
    ORDER BY si.stockout_started_at DESC
  `).all(storeId, start, end);

  const totalIncidents = incidents.length;
  const activeStockouts = incidents.filter((i) => i.incident_status === 'active').length;
  const resolvedWithDur = incidents.filter((i) => i.incident_status === 'resolved' && i.duration_hours !== null);
  const avgDurationHours = resolvedWithDur.length > 0
    ? Number((resolvedWithDur.reduce((s, i) => s + Number(i.duration_hours || 0), 0) / resolvedWithDur.length).toFixed(1))
    : 0;

  // Monthly trend
  const monthlyTrend = db.prepare(`
    SELECT strftime('%Y-%m', stockout_started_at) AS month, COUNT(*) AS incidents
    FROM stockout_incidents
    WHERE store_id = ? AND date(stockout_started_at) BETWEEN ? AND ?
    GROUP BY month
    ORDER BY month ASC
  `).all(storeId, start, end);

  // Top 10 frequently unavailable medicines with 30d demand & reorder recommendation
  const thirtyAgo = addDays(today, -30);
  const topMedicinesRaw = db.prepare(`
    SELECT si.medicine_id, m.name AS medicine_name, m.category, m.min_stock_threshold,
           s.id AS preferred_supplier_id, s.name AS preferred_supplier_name,
           COUNT(*) AS incident_count,
           SUM(CASE WHEN si.incident_status = 'active' THEN 1 ELSE 0 END) AS is_currently_out,
           ROUND(AVG(COALESCE(si.duration_hours, 0)), 1) AS avg_duration_hours
    FROM stockout_incidents si
    JOIN medicines m ON m.id = si.medicine_id
    LEFT JOIN suppliers s ON s.id = m.preferred_supplier_id
    WHERE si.store_id = ? AND date(si.stockout_started_at) BETWEEN ? AND ?
    GROUP BY si.medicine_id
    ORDER BY incident_count DESC, is_currently_out DESC
    LIMIT 10
  `).all(storeId, start, end);

  const topMedicines = topMedicinesRaw.map((m) => {
    const sold30 = db.prepare(`
      SELECT COALESCE(SUM(sa_i.quantity - sa_i.returned_quantity), 0) AS qty
      FROM sale_items sa_i JOIN sales sa ON sa.id = sa_i.sale_id
      WHERE sa_i.store_id = ? AND sa_i.medicine_id = ? AND date(sa.sale_date) >= ? AND sa.status != 'cancelled'
    `).get(storeId, m.medicine_id, thirtyAgo)?.qty || 0;

    const recommendedReorderQty = Math.max(m.min_stock_threshold * 2, Math.ceil((sold30 / 30) * 15) + m.min_stock_threshold);
    return {
      ...m,
      sold_30d: sold30,
      recommended_reorder_qty: recommendedReorderQty,
    };
  });

  // By category
  const byCategory = db.prepare(`
    SELECT m.category, COUNT(*) AS incidents
    FROM stockout_incidents si
    JOIN medicines m ON m.id = si.medicine_id
    WHERE si.store_id = ? AND date(si.stockout_started_at) BETWEEN ? AND ?
    GROUP BY m.category
    ORDER BY incidents DESC
  `).all(storeId, start, end);

  return {
    summary: {
      fromDate: start,
      toDate: end,
      totalIncidents,
      activeStockouts,
      resolvedIncidents: totalIncidents - activeStockouts,
      avgDurationHours,
    },
    monthlyTrend,
    topMedicines,
    byCategory,
    incidents,
  };
}
