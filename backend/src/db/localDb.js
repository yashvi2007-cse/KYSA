import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '../../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

let dbInstance = null;

export function getLocalDb(dbPath = process.env.LOCAL_DB_PATH || path.join(dataDir, 'medistock.db')) {
  if (dbInstance && dbPath === (process.env.LOCAL_DB_PATH || path.join(dataDir, 'medistock.db'))) {
    return dbInstance;
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  initSchema(db);
  if (dbPath === (process.env.LOCAL_DB_PATH || path.join(dataDir, 'medistock.db'))) {
    dbInstance = db;
  }
  return db;
}

export function createInMemoryDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  return db;
}

export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch (_) {
      // ignore rollback error if already rolled back
    }
    throw err;
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS stores (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      pincode TEXT NOT NULL DEFAULT '',
      contact_number TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      gstin TEXT NOT NULL DEFAULT '',
      dl_number TEXT NOT NULL DEFAULT '',
      logo_url TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff_roles (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      permissions TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(store_id, name)
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      auth_user_id TEXT UNIQUE,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      role_id TEXT REFERENCES staff_roles(id) ON DELETE SET NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'pharmacist', 'cashier', 'staff')),
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT,
      reset_token TEXT,
      reset_token_expires TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS store_settings (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL UNIQUE REFERENCES stores(id) ON DELETE CASCADE,
      currency TEXT NOT NULL DEFAULT 'INR',
      currency_symbol TEXT NOT NULL DEFAULT '₹',
      default_gst_percent REAL NOT NULL DEFAULT 12.0,
      expiry_alert_days TEXT NOT NULL DEFAULT '[7,15,30,60]',
      low_stock_lead_days INTEGER NOT NULL DEFAULT 15,
      allow_negative_stock INTEGER NOT NULL DEFAULT 0,
      invoice_prefix TEXT NOT NULL DEFAULT 'MS',
      thermal_paper_width_mm INTEGER NOT NULL DEFAULT 80,
      invoice_footer TEXT NOT NULL DEFAULT 'Get Well Soon! Goods once sold will be returned only with original bill.',
      payment_methods TEXT NOT NULL DEFAULT '["Cash","UPI","Card","Credit"]',
      notification_prefs TEXT NOT NULL DEFAULT '{"low_stock":true,"out_of_stock":true,"expiring":true,"expired":true,"browser_push":false,"daily_summary":true}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      contact_person TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      gstin TEXT NOT NULL DEFAULT '',
      dl_number TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      payment_terms TEXT NOT NULL DEFAULT 'Net 30',
      outstanding_balance REAL NOT NULL DEFAULT 0.0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS medicines (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      brand_name TEXT NOT NULL DEFAULT '',
      generic_name TEXT NOT NULL DEFAULT '',
      composition TEXT NOT NULL DEFAULT '',
      manufacturer TEXT NOT NULL DEFAULT '',
      salt_name TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Tablet',
      barcode TEXT NOT NULL DEFAULT '',
      hsn_code TEXT NOT NULL DEFAULT '3004',
      gst_percent REAL NOT NULL DEFAULT 12.0 CHECK (gst_percent >= 0 AND gst_percent <= 28),
      min_stock_threshold INTEGER NOT NULL DEFAULT 20 CHECK (min_stock_threshold >= 0),
      rack_location TEXT NOT NULL DEFAULT '',
      preferred_supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
      unit TEXT NOT NULL DEFAULT 'Strip',
      schedule_type TEXT NOT NULL DEFAULT 'OTC',
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS medicine_batches (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      medicine_id TEXT NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
      supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
      batch_number TEXT NOT NULL,
      mfg_date TEXT,
      expiry_date TEXT NOT NULL,
      purchase_price REAL NOT NULL CHECK (purchase_price >= 0),
      selling_price REAL NOT NULL CHECK (selling_price >= 0),
      mrp REAL NOT NULL CHECK (mrp >= 0),
      initial_quantity INTEGER NOT NULL DEFAULT 0 CHECK (initial_quantity >= 0),
      available_quantity INTEGER NOT NULL DEFAULT 0 CHECK (available_quantity >= 0),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(store_id, medicine_id, batch_number)
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
      invoice_number TEXT NOT NULL DEFAULT '',
      order_number TEXT NOT NULL,
      purchase_date TEXT NOT NULL DEFAULT (date('now')),
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ordered', 'received', 'cancelled')),
      subtotal REAL NOT NULL DEFAULT 0.0,
      discount_amount REAL NOT NULL DEFAULT 0.0,
      gst_amount REAL NOT NULL DEFAULT 0.0,
      total_amount REAL NOT NULL DEFAULT 0.0,
      paid_amount REAL NOT NULL DEFAULT 0.0,
      payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('paid', 'partial', 'pending')),
      invoice_file_url TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(store_id, order_number)
    );

    CREATE TABLE IF NOT EXISTS purchase_items (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      purchase_order_id TEXT NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
      medicine_id TEXT NOT NULL REFERENCES medicines(id) ON DELETE RESTRICT,
      batch_number TEXT NOT NULL,
      mfg_date TEXT,
      expiry_date TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      purchase_rate REAL NOT NULL CHECK (purchase_rate >= 0),
      selling_price REAL NOT NULL CHECK (selling_price >= 0),
      mrp REAL NOT NULL CHECK (mrp >= 0),
      gst_percent REAL NOT NULL DEFAULT 12.0,
      discount_percent REAL NOT NULL DEFAULT 0.0,
      line_total REAL NOT NULL DEFAULT 0.0
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      total_spent REAL NOT NULL DEFAULT 0.0,
      outstanding_balance REAL NOT NULL DEFAULT 0.0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(store_id, phone)
    );

    CREATE TABLE IF NOT EXISTS sales (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
      customer_phone TEXT NOT NULL DEFAULT '',
      invoice_number TEXT NOT NULL,
      sale_date TEXT NOT NULL DEFAULT (datetime('now')),
      subtotal REAL NOT NULL DEFAULT 0.0,
      item_discount_total REAL NOT NULL DEFAULT 0.0,
      bill_discount_percent REAL NOT NULL DEFAULT 0.0,
      bill_discount_amount REAL NOT NULL DEFAULT 0.0,
      gst_amount REAL NOT NULL DEFAULT 0.0,
      total_amount REAL NOT NULL DEFAULT 0.0,
      cogs_total REAL NOT NULL DEFAULT 0.0,
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'returned', 'partially_returned', 'cancelled')),
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(store_id, invoice_number)
    );

    CREATE TABLE IF NOT EXISTS sale_items (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      medicine_id TEXT NOT NULL REFERENCES medicines(id) ON DELETE RESTRICT,
      batch_id TEXT NOT NULL REFERENCES medicine_batches(id) ON DELETE RESTRICT,
      medicine_name TEXT NOT NULL,
      batch_number TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      returned_quantity INTEGER NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0),
      mrp REAL NOT NULL,
      selling_price REAL NOT NULL,
      purchase_price REAL NOT NULL DEFAULT 0.0,
      discount_percent REAL NOT NULL DEFAULT 0.0,
      discount_amount REAL NOT NULL DEFAULT 0.0,
      gst_percent REAL NOT NULL DEFAULT 0.0,
      gst_amount REAL NOT NULL DEFAULT 0.0,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      party_type TEXT NOT NULL CHECK (party_type IN ('supplier', 'customer', 'sale')),
      party_id TEXT,
      reference_id TEXT,
      amount REAL NOT NULL CHECK (amount > 0),
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      payment_date TEXT NOT NULL DEFAULT (datetime('now')),
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount >= 0),
      expense_date TEXT NOT NULL DEFAULT (date('now')),
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('low_stock', 'out_of_stock', 'expiring', 'expired', 'purchase_order', 'supplier_payment', 'daily_summary', 'inventory_change')),
      severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      status TEXT NOT NULL DEFAULT 'unread' CHECK (status IN ('unread', 'read', 'snoozed', 'resolved')),
      snoozed_until TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      medicine_id TEXT NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
      batch_id TEXT REFERENCES medicine_batches(id) ON DELETE SET NULL,
      movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase', 'sale', 'return', 'cancellation', 'adjustment', 'opening')),
      quantity_change INTEGER NOT NULL,
      reference_type TEXT,
      reference_id TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_medicines_store_name ON medicines(store_id, name);
    CREATE INDEX IF NOT EXISTS idx_medicines_store_barcode ON medicines(store_id, barcode);
    CREATE INDEX IF NOT EXISTS idx_batches_store_expiry ON medicine_batches(store_id, expiry_date);
    CREATE INDEX IF NOT EXISTS idx_batches_medicine ON medicine_batches(medicine_id, expiry_date);
    CREATE INDEX IF NOT EXISTS idx_sales_store_date ON sales(store_id, sale_date);
    CREATE INDEX IF NOT EXISTS idx_sales_customer ON sales(store_id, customer_phone);
    CREATE INDEX IF NOT EXISTS idx_purchase_orders_store ON purchase_orders(store_id, purchase_date);
    CREATE INDEX IF NOT EXISTS idx_notifications_store_status ON notifications(store_id, status);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_store ON stock_movements(store_id, created_at);

    CREATE TABLE IF NOT EXISTS prescription_scans (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      image_path TEXT NOT NULL DEFAULT '',
      extracted_text TEXT NOT NULL DEFAULT '',
      ocr_engine TEXT NOT NULL DEFAULT 'tesseract',
      processing_status TEXT NOT NULL DEFAULT 'processed' CHECK (processing_status IN ('pending', 'processed', 'unclear', 'failed')),
      retention_expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS prescription_extractions (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      prescription_scan_id TEXT NOT NULL REFERENCES prescription_scans(id) ON DELETE CASCADE,
      medicine_name TEXT NOT NULL DEFAULT '',
      composition TEXT NOT NULL DEFAULT '',
      strength TEXT NOT NULL DEFAULT '',
      dosage_instructions TEXT NOT NULL DEFAULT '',
      frequency TEXT NOT NULL DEFAULT '',
      duration TEXT NOT NULL DEFAULT '',
      quantity TEXT NOT NULL DEFAULT '',
      other_instructions TEXT NOT NULL DEFAULT '',
      simple_explanation TEXT NOT NULL DEFAULT '',
      uncertain_words TEXT NOT NULL DEFAULT '[]',
      warnings TEXT NOT NULL DEFAULT '[]',
      confidence_score REAL NOT NULL DEFAULT 0.0 CHECK (confidence_score >= 0 AND confidence_score <= 100),
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'edited', 'confirmed', 'doctor_clarification_needed')),
      verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS medicine_scans (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      scanned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      image_path TEXT NOT NULL DEFAULT '',
      extracted_text TEXT NOT NULL DEFAULT '',
      extracted_name TEXT NOT NULL DEFAULT '',
      extracted_composition TEXT NOT NULL DEFAULT '',
      extracted_strength TEXT NOT NULL DEFAULT '',
      extracted_dosage_form TEXT NOT NULL DEFAULT '',
      extracted_manufacturer TEXT NOT NULL DEFAULT '',
      release_type TEXT NOT NULL DEFAULT '',
      processing_status TEXT NOT NULL DEFAULT 'processed' CHECK (processing_status IN ('pending', 'processed', 'insufficient_info', 'failed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS medicine_scan_matches (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      medicine_scan_id TEXT NOT NULL REFERENCES medicine_scans(id) ON DELETE CASCADE,
      medicine_id TEXT NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
      match_score REAL NOT NULL DEFAULT 0.0 CHECK (match_score >= 0 AND match_score <= 100),
      match_status TEXT NOT NULL DEFAULT 'possible_match' CHECK (match_status IN ('strong_match', 'possible_match', 'insufficient_info', 'no_match')),
      match_reason TEXT NOT NULL DEFAULT '',
      mismatch_details TEXT NOT NULL DEFAULT '',
      pharmacist_verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (pharmacist_verification_status IN ('pending', 'verified', 'rejected')),
      verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS expiry_loss_records (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      batch_id TEXT NOT NULL REFERENCES medicine_batches(id) ON DELETE CASCADE,
      medicine_id TEXT NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
      quantity_written_off INTEGER NOT NULL CHECK (quantity_written_off > 0),
      inventory_cost REAL NOT NULL CHECK (inventory_cost >= 0),
      actual_loss_amount REAL NOT NULL CHECK (actual_loss_amount >= 0),
      recovery_amount REAL NOT NULL DEFAULT 0.0 CHECK (recovery_amount >= 0),
      recovery_status TEXT NOT NULL DEFAULT 'none' CHECK (recovery_status IN ('none', 'pending_credit', 'recovered')),
      write_off_date TEXT NOT NULL DEFAULT (date('now')),
      reason TEXT NOT NULL DEFAULT 'Expired stock write-off',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stockout_incidents (
      id TEXT PRIMARY KEY,
      store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      medicine_id TEXT NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
      batch_or_inventory_reference TEXT NOT NULL DEFAULT '',
      stockout_started_at TEXT NOT NULL DEFAULT (datetime('now')),
      restocked_at TEXT,
      incident_status TEXT NOT NULL DEFAULT 'active' CHECK (incident_status IN ('active', 'resolved')),
      duration_hours REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_rx_scans_store ON prescription_scans(store_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_med_scans_store ON medicine_scans(store_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_expiry_loss_store ON expiry_loss_records(store_id, write_off_date);
    CREATE INDEX IF NOT EXISTS idx_stockout_store_med ON stockout_incidents(store_id, medicine_id, incident_status);
  `);
}
