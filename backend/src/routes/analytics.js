import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { addDays } from '../services/notificationService.js';
import { getExpiryLossAnalytics, writeOffExpiredBatch, updateExpiryRecovery } from '../services/expiryLossService.js';
import { getStockoutFrequencyAnalytics } from '../services/stockoutService.js';

const router = express.Router();
router.use(authenticate);

router.get('/profit-loss', (req, res) => {
  const db = req.app.locals.db;
  const today = new Date().toISOString().slice(0, 10);
  const { fromDate = addDays(today, -30), toDate = today } = req.query;

  const salesSummary = db.prepare(`
    SELECT
      COALESCE(SUM(total_amount), 0) AS revenue,
      COALESCE(SUM(cogs_total), 0) AS cogs,
      COALESCE(SUM(gst_amount), 0) AS gst_collected,
      COALESCE(SUM(item_discount_total + bill_discount_amount), 0) AS discounts_given,
      COUNT(*) AS total_bills
    FROM sales
    WHERE store_id = ? AND date(sale_date) BETWEEN ? AND ? AND status != 'cancelled'
  `).get(req.storeId, fromDate, toDate);

  const purchaseSummary = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) AS total_purchases
    FROM purchase_orders
    WHERE store_id = ? AND purchase_date BETWEEN ? AND ? AND status = 'received'
  `).get(req.storeId, fromDate, toDate);

  const expenseSummary = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total_expenses
    FROM expenses
    WHERE store_id = ? AND expense_date BETWEEN ? AND ?
  `).get(req.storeId, fromDate, toDate);

  const revenue = Number(salesSummary.revenue.toFixed(2));
  const cogs = Number(salesSummary.cogs.toFixed(2));
  const grossProfit = Number((revenue - cogs).toFixed(2));
  const expenses = Number(expenseSummary.total_expenses.toFixed(2));
  const netProfit = Number((grossProfit - expenses).toFixed(2));

  // Daily trend in range
  const dailyTrend = db.prepare(`
    SELECT date(sale_date) AS date,
      ROUND(COALESCE(SUM(total_amount), 0), 2) AS revenue,
      ROUND(COALESCE(SUM(cogs_total), 0), 2) AS cogs,
      ROUND(COALESCE(SUM(total_amount - cogs_total), 0), 2) AS gross_profit
    FROM sales
    WHERE store_id = ? AND date(sale_date) BETWEEN ? AND ? AND status != 'cancelled'
    GROUP BY date(sale_date)
    ORDER BY date ASC
  `).all(req.storeId, fromDate, toDate);

  // Medicine-wise profitability
  const medicineProfitability = db.prepare(`
    SELECT si.medicine_id, si.medicine_name,
      SUM(si.quantity - si.returned_quantity) AS units_sold,
      ROUND(SUM(si.line_total), 2) AS revenue,
      ROUND(SUM(si.purchase_price * (si.quantity - si.returned_quantity)), 2) AS cogs,
      ROUND(SUM(si.line_total) - SUM(si.purchase_price * (si.quantity - si.returned_quantity)), 2) AS profit
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE si.store_id = ? AND date(s.sale_date) BETWEEN ? AND ? AND s.status != 'cancelled'
    GROUP BY si.medicine_id
    HAVING units_sold > 0
    ORDER BY profit DESC
  `).all(req.storeId, fromDate, toDate);

  // Expense breakdown by category
  const expenseByCategory = db.prepare(`
    SELECT category, ROUND(SUM(amount), 2) AS total
    FROM expenses
    WHERE store_id = ? AND expense_date BETWEEN ? AND ?
    GROUP BY category
    ORDER BY total DESC
  `).all(req.storeId, fromDate, toDate);

  res.json({
    summary: {
      fromDate,
      toDate,
      revenue,
      cogs,
      grossProfit,
      expenses,
      netProfit,
      totalPurchases: Number(purchaseSummary.total_purchases.toFixed(2)),
      gstCollected: Number(salesSummary.gst_collected.toFixed(2)),
      discountsGiven: Number(salesSummary.discounts_given.toFixed(2)),
      totalBills: salesSummary.total_bills,
      grossMarginPct: revenue > 0 ? Number(((grossProfit / revenue) * 100).toFixed(1)) : 0,
      netMarginPct: revenue > 0 ? Number(((netProfit / revenue) * 100).toFixed(1)) : 0,
    },
    dailyTrend,
    medicineProfitability,
    expenseByCategory,
  });
});

router.get('/expiry-loss', (req, res) => {
  const { fromDate, toDate } = req.query;
  const data = getExpiryLossAnalytics(req.app.locals.db, req.storeId, { fromDate, toDate });
  res.json(data);
});

router.post('/expiry-loss/write-off', (req, res, next) => {
  try {
    const record = writeOffExpiredBatch(req.app.locals.db, {
      storeId: req.storeId,
      userId: req.user.id,
      ...req.body,
    });
    res.status(201).json({ record });
  } catch (err) {
    next(err);
  }
});

router.patch('/expiry-loss/:id/recovery', (req, res, next) => {
  try {
    const record = updateExpiryRecovery(req.app.locals.db, {
      storeId: req.storeId,
      userId: req.user.id,
      recordId: req.params.id,
      ...req.body,
    });
    res.json({ record });
  } catch (err) {
    next(err);
  }
});

router.get('/stockout-frequency', (req, res) => {
  const { fromDate, toDate } = req.query;
  const data = getStockoutFrequencyAnalytics(req.app.locals.db, req.storeId, { fromDate, toDate });
  res.json(data);
});

export default router;
