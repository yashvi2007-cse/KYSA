import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { addDays } from '../services/notificationService.js';

const router = express.Router();
router.use(authenticate);

router.get('/:type', (req, res) => {
  const db = req.app.locals.db;
  const today = new Date().toISOString().slice(0, 10);
  const { fromDate = addDays(today, -30), toDate = today } = req.query;
  const { type } = req.params;

  let title = 'Report';
  let columns = [];
  let rows = [];

  switch (type) {
    case 'inventory': {
      title = 'Inventory Stock Report';
      columns = ['Medicine', 'Brand', 'Category', 'Rack', 'Available Qty', 'Min Threshold', 'Stock Value (INR)'];
      rows = db.prepare(`
        SELECT m.name, m.brand_name, m.category, m.rack_location,
          COALESCE(SUM(CASE WHEN b.expiry_date > ? AND b.is_active = 1 THEN b.available_quantity ELSE 0 END), 0) AS qty,
          m.min_stock_threshold,
          ROUND(COALESCE(SUM(CASE WHEN b.expiry_date > ? AND b.is_active = 1 THEN b.available_quantity * b.purchase_price ELSE 0 END), 0), 2) AS stock_value
        FROM medicines m
        LEFT JOIN medicine_batches b ON b.medicine_id = m.id
        WHERE m.store_id = ? AND m.is_deleted = 0
        GROUP BY m.id ORDER BY m.name ASC
      `).all(today, today, req.storeId).map((r) => [r.name, r.brand_name, r.category, r.rack_location, r.qty, r.min_stock_threshold, r.stock_value]);
      break;
    }
    case 'expiry': {
      title = 'Batch-wise Expiry Report';
      columns = ['Medicine', 'Batch No', 'Expiry Date', 'Available Qty', 'Purchase Price', 'MRP', 'Status'];
      rows = db.prepare(`
        SELECT m.name, b.batch_number, b.expiry_date, b.available_quantity, b.purchase_price, b.mrp
        FROM medicine_batches b
        JOIN medicines m ON m.id = b.medicine_id
        WHERE b.store_id = ? AND b.available_quantity > 0 AND b.is_active = 1 AND m.is_deleted = 0
        ORDER BY b.expiry_date ASC
      `).all(req.storeId).map((r) => [
        r.name, r.batch_number, r.expiry_date, r.available_quantity, r.purchase_price, r.mrp,
        r.expiry_date <= today ? 'EXPIRED' : r.expiry_date <= addDays(today, 30) ? 'EXPIRING SOON' : 'OK',
      ]);
      break;
    }
    case 'low-stock': {
      title = 'Low-Stock & Reorder Report';
      columns = ['Medicine', 'Category', 'Available Qty', 'Min Threshold', 'Preferred Supplier'];
      rows = db.prepare(`
        SELECT m.name, m.category,
          COALESCE(SUM(CASE WHEN b.expiry_date > ? AND b.is_active = 1 THEN b.available_quantity ELSE 0 END), 0) AS qty,
          m.min_stock_threshold, COALESCE(s.name, 'Unassigned') AS supplier
        FROM medicines m
        LEFT JOIN suppliers s ON s.id = m.preferred_supplier_id
        LEFT JOIN medicine_batches b ON b.medicine_id = m.id
        WHERE m.store_id = ? AND m.is_deleted = 0
        GROUP BY m.id HAVING qty <= m.min_stock_threshold
        ORDER BY qty ASC
      `).all(today, req.storeId).map((r) => [r.name, r.category, r.qty, r.min_stock_threshold, r.supplier]);
      break;
    }
    case 'purchases': {
      title = `Purchase Report (${fromDate} to ${toDate})`;
      columns = ['Order No', 'Date', 'Supplier', 'Invoice No', 'Total (INR)', 'Paid (INR)', 'Payment Status'];
      rows = db.prepare(`
        SELECT po.order_number, po.purchase_date, s.name AS supplier, po.invoice_number, po.total_amount, po.paid_amount, po.payment_status
        FROM purchase_orders po
        JOIN suppliers s ON s.id = po.supplier_id
        WHERE po.store_id = ? AND po.purchase_date BETWEEN ? AND ?
        ORDER BY po.purchase_date DESC
      `).all(req.storeId, fromDate, toDate).map((r) => [r.order_number, r.purchase_date, r.supplier, r.invoice_number, r.total_amount, r.paid_amount, r.payment_status]);
      break;
    }
    case 'daily-sales': {
      title = `Daily Sales Report (${today})`;
      columns = ['Invoice No', 'Time', 'Customer', 'Payment', 'GST (INR)', 'Total (INR)', 'Status'];
      rows = db.prepare(`
        SELECT invoice_number, time(sale_date) AS t, customer_name, payment_method, gst_amount, total_amount, status
        FROM sales WHERE store_id = ? AND date(sale_date) = ? ORDER BY sale_date DESC
      `).all(req.storeId, today).map((r) => [r.invoice_number, r.t, r.customer_name, r.payment_method, r.gst_amount, r.total_amount, r.status]);
      break;
    }
    case 'monthly-sales': {
      title = `Sales Report (${fromDate} to ${toDate})`;
      columns = ['Invoice No', 'Date', 'Customer', 'Payment', 'Discount (INR)', 'GST (INR)', 'Total (INR)', 'Status'];
      rows = db.prepare(`
        SELECT invoice_number, date(sale_date) AS d, customer_name, payment_method, (item_discount_total + bill_discount_amount) AS disc, gst_amount, total_amount, status
        FROM sales WHERE store_id = ? AND date(sale_date) BETWEEN ? AND ? ORDER BY sale_date DESC
      `).all(req.storeId, fromDate, toDate).map((r) => [r.invoice_number, r.d, r.customer_name, r.payment_method, r.disc, r.gst_amount, r.total_amount, r.status]);
      break;
    }
    case 'profit-loss': {
      title = `Profit & Loss Report (${fromDate} to ${toDate})`;
      const s = db.prepare(`
        SELECT COALESCE(SUM(total_amount),0) AS rev, COALESCE(SUM(cogs_total),0) AS cogs, COALESCE(SUM(gst_amount),0) AS gst
        FROM sales WHERE store_id = ? AND date(sale_date) BETWEEN ? AND ? AND status != 'cancelled'
      `).get(req.storeId, fromDate, toDate);
      const e = db.prepare(`
        SELECT COALESCE(SUM(amount),0) AS exp FROM expenses WHERE store_id = ? AND expense_date BETWEEN ? AND ?
      `).get(req.storeId, fromDate, toDate);
      const gross = Number((s.rev - s.cogs).toFixed(2));
      const net = Number((gross - e.exp).toFixed(2));
      columns = ['Metric', 'Amount (INR)'];
      rows = [
        ['Total Sales Revenue (after discounts)', Number(s.rev.toFixed(2))],
        ['Cost of Goods Sold (Batch-wise)', Number(s.cogs.toFixed(2))],
        ['Gross Profit', gross],
        ['Operating Expenses', Number(e.exp.toFixed(2))],
        ['Net Profit', net],
        ['GST Collected (Included in Revenue)', Number(s.gst.toFixed(2))],
      ];
      break;
    }
    case 'suppliers': {
      title = 'Supplier Outstanding & Purchase Report';
      columns = ['Supplier', 'Phone', 'GSTIN', 'Payment Terms', 'Outstanding Balance (INR)'];
      rows = db.prepare(`SELECT name, phone, gstin, payment_terms, outstanding_balance FROM suppliers WHERE store_id = ? ORDER BY name ASC`)
        .all(req.storeId).map((r) => [r.name, r.phone, r.gstin, r.payment_terms, r.outstanding_balance]);
      break;
    }
    case 'expenses': {
      title = `Expense Report (${fromDate} to ${toDate})`;
      columns = ['Date', 'Category', 'Title', 'Payment Method', 'Amount (INR)'];
      rows = db.prepare(`
        SELECT expense_date, category, title, payment_method, amount
        FROM expenses WHERE store_id = ? AND expense_date BETWEEN ? AND ? ORDER BY expense_date DESC
      `).all(req.storeId, fromDate, toDate).map((r) => [r.expense_date, r.category, r.title, r.payment_method, r.amount]);
      break;
    }
    case 'customers': {
      title = 'Customer Transaction Report';
      columns = ['Customer', 'Phone', 'Total Spent (INR)', 'Outstanding (INR)'];
      rows = db.prepare(`
        SELECT name, phone, total_spent, outstanding_balance FROM customers WHERE store_id = ? ORDER BY total_spent DESC
      `).all(req.storeId).map((r) => [r.name, r.phone, r.total_spent, r.outstanding_balance]);
      break;
    }
    default:
      return res.status(400).json({ error: `Unknown report type: ${type}` });
  }

  res.json({ title, columns, rows, generatedAt: new Date().toISOString() });
});

export default router;
