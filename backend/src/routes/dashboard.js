import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { addDays } from '../services/notificationService.js';

const router = express.Router();
router.use(authenticate);

router.get('/', (req, res) => {
  const db = req.app.locals.db;
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 7) + '-01';
  const expiry30 = addDays(today, 30);
  const days14Ago = addDays(today, -13);

  // Inventory KPIs
  const medRows = db.prepare(`
    SELECT m.id, m.min_stock_threshold,
      COALESCE(SUM(CASE WHEN b.expiry_date > ? AND b.is_active = 1 THEN b.available_quantity ELSE 0 END), 0) AS usable_qty
    FROM medicines m
    LEFT JOIN medicine_batches b ON b.medicine_id = m.id AND b.store_id = m.store_id
    WHERE m.store_id = ? AND m.is_deleted = 0
    GROUP BY m.id
  `).all(today, req.storeId);

  const totalMedicines = medRows.length;
  const totalStockQuantity = medRows.reduce((s, r) => s + r.usable_qty, 0);
  const lowStockMedicines = medRows.filter((r) => r.usable_qty > 0 && r.usable_qty <= r.min_stock_threshold).length;
  const outOfStockMedicines = medRows.filter((r) => r.usable_qty === 0).length;

  const approachingExpiry = db.prepare(`
    SELECT COUNT(*) AS cnt FROM medicine_batches b
    JOIN medicines m ON m.id = b.medicine_id
    WHERE b.store_id = ? AND b.is_active = 1 AND b.available_quantity > 0
      AND m.is_deleted = 0 AND b.expiry_date > ? AND b.expiry_date <= ?
  `).get(req.storeId, today, expiry30)?.cnt || 0;

  const alreadyExpired = db.prepare(`
    SELECT COUNT(*) AS cnt FROM medicine_batches b
    JOIN medicines m ON m.id = b.medicine_id
    WHERE b.store_id = ? AND b.is_active = 1 AND b.available_quantity > 0
      AND m.is_deleted = 0 AND b.expiry_date <= ?
  `).get(req.storeId, today)?.cnt || 0;

  // Financial KPIs
  const todaySalesRow = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) AS revenue, COALESCE(SUM(cogs_total), 0) AS cogs, COUNT(*) AS bills
    FROM sales WHERE store_id = ? AND date(sale_date) = ? AND status != 'cancelled'
  `).get(req.storeId, today);

  const todayPurchasesRow = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) AS total
    FROM purchase_orders WHERE store_id = ? AND purchase_date = ? AND status = 'received'
  `).get(req.storeId, today);

  const todayExpensesRow = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM expenses WHERE store_id = ? AND expense_date = ?
  `).get(req.storeId, today);

  const monthlyRevenueRow = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) AS revenue
    FROM sales WHERE store_id = ? AND date(sale_date) >= ? AND status != 'cancelled'
  `).get(req.storeId, monthStart);

  const supplierOutstandingRow = db.prepare(`
    SELECT COALESCE(SUM(outstanding_balance), 0) AS total FROM suppliers WHERE store_id = ?
  `).get(req.storeId);

  const todayProfit = Number((todaySalesRow.revenue - todaySalesRow.cogs - todayExpensesRow.total).toFixed(2));

  // Daily Sales & Profit chart (last 14 days)
  const dailyMap = new Map();
  for (let i = 13; i >= 0; i--) {
    const d = addDays(today, -i);
    dailyMap.set(d, { date: d, label: d.slice(5), sales: 0, purchases: 0, profit: 0 });
  }

  const dailySales = db.prepare(`
    SELECT date(sale_date) AS d, COALESCE(SUM(total_amount), 0) AS sales, COALESCE(SUM(cogs_total), 0) AS cogs
    FROM sales WHERE store_id = ? AND date(sale_date) >= ? AND status != 'cancelled'
    GROUP BY date(sale_date)
  `).all(req.storeId, days14Ago);

  for (const r of dailySales) {
    if (dailyMap.has(r.d)) {
      const entry = dailyMap.get(r.d);
      entry.sales = Number(r.sales.toFixed(2));
      entry.profit = Number((r.sales - r.cogs).toFixed(2));
    }
  }

  const dailyPurchases = db.prepare(`
    SELECT purchase_date AS d, COALESCE(SUM(total_amount), 0) AS purchases
    FROM purchase_orders WHERE store_id = ? AND purchase_date >= ? AND status = 'received'
    GROUP BY purchase_date
  `).all(req.storeId, days14Ago);

  for (const r of dailyPurchases) {
    if (dailyMap.has(r.d)) {
      dailyMap.get(r.d).purchases = Number(r.purchases.toFixed(2));
    }
  }

  // Weekly sales (last 8 weeks)
  const weeklySales = db.prepare(`
    SELECT strftime('%Y-W%W', sale_date) AS week,
           COALESCE(SUM(total_amount), 0) AS sales,
           COALESCE(SUM(total_amount - cogs_total), 0) AS gross_profit
    FROM sales
    WHERE store_id = ? AND date(sale_date) >= ? AND status != 'cancelled'
    GROUP BY strftime('%Y-W%W', sale_date)
    ORDER BY week ASC
  `).all(req.storeId, addDays(today, -56));

  // Monthly sales (last 6 months)
  const monthlySales = db.prepare(`
    SELECT strftime('%Y-%m', sale_date) AS month,
           COALESCE(SUM(total_amount), 0) AS sales,
           COALESCE(SUM(total_amount - cogs_total), 0) AS gross_profit
    FROM sales
    WHERE store_id = ? AND status != 'cancelled'
    GROUP BY strftime('%Y-%m', sale_date)
    ORDER BY month DESC LIMIT 6
  `).all(req.storeId).reverse();

  // Top selling & Fast/Slow moving
  const topMedicines = db.prepare(`
    SELECT si.medicine_id, si.medicine_name,
           SUM(si.quantity - si.returned_quantity) AS units_sold,
           ROUND(SUM(si.line_total), 2) AS revenue
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE si.store_id = ? AND s.status != 'cancelled'
    GROUP BY si.medicine_id
    ORDER BY units_sold DESC
    LIMIT 8
  `).all(req.storeId);

  const slowMoving = db.prepare(`
    SELECT m.id, m.name,
      COALESCE(SUM(b.available_quantity), 0) AS current_stock,
      COALESCE((
        SELECT SUM(si.quantity - si.returned_quantity)
        FROM sale_items si JOIN sales s ON s.id = si.sale_id
        WHERE si.medicine_id = m.id AND date(s.sale_date) >= ? AND s.status != 'cancelled'
      ), 0) AS sold_30d
    FROM medicines m
    LEFT JOIN medicine_batches b ON b.medicine_id = m.id AND b.expiry_date > ? AND b.is_active = 1
    WHERE m.store_id = ? AND m.is_deleted = 0
    GROUP BY m.id
    HAVING current_stock > 0
    ORDER BY sold_30d ASC, current_stock DESC
    LIMIT 6
  `).all(addDays(today, -30), today, req.storeId);

  res.json({
    kpis: {
      totalMedicines,
      totalStockQuantity,
      lowStockMedicines,
      outOfStockMedicines,
      approachingExpiry,
      alreadyExpired,
      todaySales: Number(todaySalesRow.revenue.toFixed(2)),
      todayBills: todaySalesRow.bills,
      todayPurchases: Number(todayPurchasesRow.total.toFixed(2)),
      todayProfit,
      monthlyRevenue: Number(monthlyRevenueRow.revenue.toFixed(2)),
      outstandingSupplierPayments: Number(supplierOutstandingRow.total.toFixed(2)),
    },
    charts: {
      dailySeries: Array.from(dailyMap.values()),
      weeklySales,
      monthlySales,
      topMedicines,
      slowMoving,
    },
  });
});

export default router;
