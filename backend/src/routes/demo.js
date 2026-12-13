import express from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { withTransaction } from '../db/localDb.js';
import { signToken } from '../middleware/auth.js';
import { addDays, refreshStoreNotifications } from '../services/notificationService.js';

const router = express.Router();

router.post('/login', async (req, res, next) => {
  try {
    const db = req.app.locals.db;
    let demoStore = db.prepare(`SELECT * FROM stores WHERE is_demo = 1 LIMIT 1`).get();

    if (!demoStore) {
      demoStore = await seedDemoStore(db);
    } else {
      const existingOwner = db.prepare(`SELECT id FROM users WHERE store_id = ? AND role = 'owner' LIMIT 1`).get(demoStore.id);
      ensureExtraDemoCustomers(db, demoStore.id);
      ensureExtraDemoInventoryAndPurchases(db, demoStore.id, existingOwner?.id || null);
    }

    const owner = db.prepare(`
      SELECT id, store_id, role, full_name, email, phone
      FROM users WHERE store_id = ? AND role = 'owner' LIMIT 1
    `).get(demoStore.id);

    const settings = db.prepare(`SELECT * FROM store_settings WHERE store_id = ?`).get(demoStore.id);
    const token = signToken({ userId: owner.id, storeId: demoStore.id, role: owner.role });

    res.json({ token, user: owner, store: demoStore, settings });
  } catch (err) {
    next(err);
  }
});

async function seedDemoStore(db) {
  const storeId = uuidv4();
  const ownerId = uuidv4();
  const staffId = uuidv4();
  const hash = await bcrypt.hash('Demo@1234', 10);
  const today = new Date().toISOString().slice(0, 10);

  withTransaction(db, () => {
    db.prepare(`
      INSERT INTO stores (id, name, address, city, state, pincode, contact_number, email, gstin, dl_number, is_demo)
      VALUES (?, 'Shri Ganesh Medical & General Store (DEMO)', 'Shop 12, FC Road, Shivajinagar', 'Pune', 'Maharashtra', '411004', '+91 98230 45678', 'demo@medistock.in', '27AABCS1429B1ZS', 'MH-PZ4-112233', 1)
    `).run(storeId);

    db.prepare(`INSERT INTO store_settings (id, store_id, invoice_prefix) VALUES (?, ?, 'SGM')`).run(uuidv4(), storeId);

    db.prepare(`
      INSERT INTO users (id, store_id, role, full_name, email, phone, password_hash)
      VALUES (?, ?, 'owner', 'Rajesh Kulkarni', 'owner@demo.medistock.in', '9823045678', ?)
    `).run(ownerId, storeId, hash);

    db.prepare(`
      INSERT INTO users (id, store_id, role, full_name, email, phone, password_hash)
      VALUES (?, ?, 'staff', 'Priya Deshmukh', 'staff@demo.medistock.in', '9823011223', ?)
    `).run(staffId, storeId, hash);

    // Suppliers
    const sup1 = uuidv4();
    const sup2 = uuidv4();
    db.prepare(`
      INSERT INTO suppliers (id, store_id, name, contact_person, phone, email, gstin, dl_number, address, payment_terms, outstanding_balance)
      VALUES (?, ?, 'Mahalaxmi Pharma Distributors', 'Suresh Jain', '9822011220', 'orders@mahalaxmipharma.in', '27AAACM9876C1Z2', 'MH-PZ4-889900', 'Pimpri Industrial Area, Pune', 'Net 30', 18450)
    `).run(sup1, storeId);

    db.prepare(`
      INSERT INTO suppliers (id, store_id, name, contact_person, phone, email, gstin, dl_number, address, payment_terms, outstanding_balance)
      VALUES (?, ?, 'Apollo Wholesale Healthcare', 'Vikram Mehta', '9822033445', 'supply@apollowholesale.in', '27AABCA4321D1Z5', 'MH-PZ4-776655', 'Hadapsar, Pune', 'Net 15', 6200)
    `).run(sup2, storeId);

    // Realistic Indian Medicines & Batches
    const meds = [
      { name: 'Dolo 650 Tablet', brand: 'Dolo', generic: 'Paracetamol', comp: 'Paracetamol IP 650mg', mfg: 'Micro Labs Ltd', cat: 'Tablet', barcode: '8901234560011', gst: 12, min: 30, rack: 'A-01', sup: sup1, batches: [
        { b: 'DL650-A1', exp: addDays(today, 240), pp: 22.50, sp: 32.00, mrp: 33.75, qty: 85 },
        { b: 'DL650-B2', exp: addDays(today, 12), pp: 22.00, sp: 30.00, mrp: 33.75, qty: 18 },
      ]},
      { name: 'Azithral 500 Tablet', brand: 'Azithral', generic: 'Azithromycin', comp: 'Azithromycin IP 500mg', mfg: 'Alembic Pharma', cat: 'Antibiotic', barcode: '8901234560028', gst: 12, min: 20, rack: 'B-04', sup: sup1, batches: [
        { b: 'AZ5-991', exp: addDays(today, 180), pp: 84.00, sp: 115.00, mrp: 119.50, qty: 14 }, // Low stock!
      ]},
      { name: 'Pan-D Capsule', brand: 'Pan-D', generic: 'Pantoprazole + Domperidone', comp: 'Pantoprazole 40mg + Domperidone 30mg SR', mfg: 'Alkem Laboratories', cat: 'Capsule', barcode: '8901234560035', gst: 12, min: 25, rack: 'A-05', sup: sup2, batches: [
        { b: 'PD-401', exp: addDays(today, 310), pp: 138.00, sp: 189.00, mrp: 199.00, qty: 62 },
      ]},
      { name: 'Augmentin 625 Duo', brand: 'Augmentin', generic: 'Amoxycillin + Clavulanic Acid', comp: 'Amoxycillin 500mg + Clavulanic Acid 125mg', mfg: 'GSK Pharma', cat: 'Antibiotic', barcode: '8901234560042', gst: 12, min: 15, rack: 'B-01', sup: sup1, batches: [
        { b: 'AUG-212', exp: addDays(today, 22), pp: 145.00, sp: 195.00, mrp: 201.70, qty: 24 }, // Expiring within 30 days
      ]},
      { name: 'Allegra 120mg Tablet', brand: 'Allegra', generic: 'Fexofenadine', comp: 'Fexofenadine Hydrochloride 120mg', mfg: 'Sanofi India', cat: 'Tablet', barcode: '8901234560059', gst: 12, min: 20, rack: 'C-02', sup: sup2, batches: [
        { b: 'ALG-109', exp: addDays(today, -10), pp: 142.00, sp: 198.00, mrp: 205.00, qty: 8 }, // Expired batch!
        { b: 'ALG-210', exp: addDays(today, 280), pp: 144.00, sp: 198.00, mrp: 205.00, qty: 35 },
      ]},
      { name: 'Shelcal 500 Tablet', brand: 'Shelcal', generic: 'Calcium + Vitamin D3', comp: 'Elemental Calcium 500mg + Vit D3 250 IU', mfg: 'Torrent Pharma', cat: 'Supplement', barcode: '8901234560066', gst: 12, min: 20, rack: 'D-03', sup: sup2, batches: [
        { b: 'SHC-882', exp: addDays(today, 360), pp: 92.00, sp: 128.00, mrp: 131.30, qty: 50 },
      ]},
      { name: 'Benadryl Cough Syrup 150ml', brand: 'Benadryl', generic: 'Diphenhydramine', comp: 'Diphenhydramine + Ammonium Chloride', mfg: 'Johnson & Johnson', cat: 'Syrup', barcode: '8901234560073', gst: 12, min: 15, rack: 'S-01', sup: sup1, batches: [
        { b: 'BEN-551', exp: addDays(today, 5), pp: 88.00, sp: 122.00, mrp: 125.00, qty: 10 }, // Expiring within 7 days!
      ]},
      { name: 'Glycomet-GP 1 Tablet', brand: 'Glycomet-GP', generic: 'Glimepiride + Metformin', comp: 'Glimepiride 1mg + Metformin 500mg SR', mfg: 'USV Ltd', cat: 'Chronic Care', barcode: '8901234560080', gst: 5, min: 20, rack: 'E-02', sup: sup1, batches: [] }, // Out of stock!
    ];

    const medIds = [];
    for (const m of meds) {
      const medId = uuidv4();
      medIds.push({ medId, ...m });
      db.prepare(`
        INSERT INTO medicines (id, store_id, name, brand_name, generic_name, composition, manufacturer, salt_name, category, barcode, gst_percent, min_stock_threshold, rack_location, preferred_supplier_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(medId, storeId, m.name, m.brand, m.generic, m.comp, m.mfg, m.generic, m.cat, m.barcode, m.gst, m.min, m.rack, m.sup);

      for (const b of m.batches) {
        const bId = uuidv4();
        db.prepare(`
          INSERT INTO medicine_batches (id, store_id, medicine_id, supplier_id, batch_number, mfg_date, expiry_date, purchase_price, selling_price, mrp, initial_quantity, available_quantity)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(bId, storeId, medId, m.sup, b.b, addDays(today, -90), b.exp, b.pp, b.sp, b.mrp, b.qty + 10, b.qty);
      }
    }

    // Customers
    const c1 = uuidv4();
    const c2 = uuidv4();
    db.prepare(`INSERT INTO customers (id, store_id, name, phone, email, address, total_spent, outstanding_balance) VALUES (?, ?, 'Anil Sharma', '9890123456', 'anil.sharma@gmail.com', 'Kothrud, Pune', 1420, 0)`).run(c1, storeId);
    db.prepare(`INSERT INTO customers (id, store_id, name, phone, email, address, total_spent, outstanding_balance) VALUES (?, ?, 'Sneha Joshi', '9765432109', 'sneha.joshi@gmail.com', 'Deccan Gymkhana, Pune', 895, 0)`).run(c2, storeId);
    ensureExtraDemoCustomers(db, storeId);

    // Sample Historical Sales over last 7 days so charts & analytics are rich
    for (let d = 6; d >= 0; d--) {
      const saleDate = addDays(today, -d) + ' 11:30:00';
      const sId = uuidv4();
      const inv = `SGM-DEMO-${String(7 - d).padStart(4, '0')}`;
      const m = medIds[d % 4];
      const batch = db.prepare(`SELECT * FROM medicine_batches WHERE medicine_id = ? LIMIT 1`).get(m.medId);
      if (batch) {
        const qty = 3 + (d % 3);
        const total = Number((batch.selling_price * qty).toFixed(2));
        const cogs = Number((batch.purchase_price * qty).toFixed(2));
        const gst = Number((total - total / (1 + m.gst / 100)).toFixed(2));
        db.prepare(`
          INSERT INTO sales (id, store_id, customer_id, customer_name, customer_phone, invoice_number, sale_date, subtotal, gst_amount, total_amount, cogs_total, payment_method, status, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?)
        `).run(sId, storeId, d % 2 === 0 ? c1 : c2, d % 2 === 0 ? 'Anil Sharma' : 'Sneha Joshi', d % 2 === 0 ? '9890123456' : '9765432109', inv, saleDate, total, gst, total, cogs, d % 2 === 0 ? 'UPI' : 'Cash', ownerId);

        db.prepare(`
          INSERT INTO sale_items (id, store_id, sale_id, medicine_id, batch_id, medicine_name, batch_number, expiry_date, quantity, mrp, selling_price, purchase_price, gst_percent, gst_amount, line_total)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(uuidv4(), storeId, sId, m.medId, batch.id, m.name, batch.batch_number, batch.expiry_date, qty, batch.mrp, batch.selling_price, batch.purchase_price, m.gst, gst, total);
      }
    }

    // Sample Purchase Order
    const poId = uuidv4();
    db.prepare(`
      INSERT INTO purchase_orders (id, store_id, supplier_id, invoice_number, order_number, purchase_date, status, subtotal, gst_amount, total_amount, paid_amount, payment_status, created_by)
      VALUES (?, ?, ?, 'MPD-8812', 'PO-DEMO-0001', ?, 'received', 16473.21, 1976.79, 18450.00, 0, 'pending', ?)
    `).run(poId, storeId, sup1, addDays(today, -3), ownerId);

    // Sample Expenses
    db.prepare(`INSERT INTO expenses (id, store_id, category, title, amount, expense_date, payment_method, created_by) VALUES (?, ?, 'Rent', 'Shop Monthly Rent', 18000, ?, 'Bank Transfer', ?)`)
      .run(uuidv4(), storeId, addDays(today, -5), ownerId);
    db.prepare(`INSERT INTO expenses (id, store_id, category, title, amount, expense_date, payment_method, created_by) VALUES (?, ?, 'Electricity', 'MSEB Electricity Bill', 2450, ?, 'UPI', ?)`)
      .run(uuidv4(), storeId, addDays(today, -2), ownerId);

    refreshStoreNotifications(db, storeId);
  });

  ensureExtraDemoInventoryAndPurchases(db, storeId, ownerId);
  return db.prepare(`SELECT * FROM stores WHERE id = ?`).get(storeId);
}

function ensureExtraDemoCustomers(db, storeId) {
  const extraCustomers = [
    ['Vikram Deshpande', '9822044556', 'vikram.d@gmail.com', 'Shivajinagar, Pune', 4850, 320],
    ['Meera Nair', '9823155667', 'meera.nair@yahoo.in', 'Aundh, Pune', 3290, 0],
    ['Rohan Kulkarni', '9764099887', 'rohan.k@gmail.com', 'Baner, Pune', 2140, 150],
    ['Kavita Patil', '9850122334', 'kavita.patil@gmail.com', 'Karve Nagar, Pune', 6120, 0],
    ['Suresh Iyer', '9890455661', 'suresh.iyer@outlook.com', 'Camp, Pune', 1780, 0],
    ['Pooja Verma', '9822877665', 'pooja.v@gmail.com', 'Viman Nagar, Pune', 2950, 480],
    ['Arjun Malhotra', '9765811229', 'arjun.m@gmail.com', 'Koregaon Park, Pune', 5430, 0],
    ['Neha Gupta', '9850766554', 'neha.gupta@gmail.com', 'Wakad, Pune', 1240, 0],
    ['Harish Rao', '9823900112', 'harish.rao@gmail.com', 'Sadashiv Peth, Pune', 3870, 210],
    ['Divya Menon', '9890711882', 'divya.menon@gmail.com', 'Bavdhan, Pune', 2610, 0],
  ];

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO customers (id, store_id, name, phone, email, address, total_spent, outstanding_balance)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const [name, phone, email, address, totalSpent, outstanding] of extraCustomers) {
    stmt.run(uuidv4(), storeId, name, phone, email, address, totalSpent, outstanding);
  }
}

function ensureExtraDemoInventoryAndPurchases(db, storeId, ownerId) {
  const today = new Date().toISOString().slice(0, 10);
  const suppliers = db.prepare(`SELECT id, name FROM suppliers WHERE store_id = ? ORDER BY created_at ASC`).all(storeId);
  const sup1 = suppliers[0]?.id || null;
  const sup2 = suppliers[1]?.id || sup1;

  const extraMeds = [
    { name: 'Crocin Advance 500mg', brand: 'Crocin', generic: 'Paracetamol', comp: 'Paracetamol IP 500mg', mfg: 'GSK Consumer', cat: 'Tablet', barcode: '8901234560097', gst: 12, min: 30, rack: 'A-02', sup: sup1, batch: 'CR5-104', exp: addDays(today, 290), pp: 14.5, sp: 20.0, mrp: 22.0, qty: 110 },
    { name: 'Montair LC Tablet', brand: 'Montair', generic: 'Montelukast + Levocetirizine', comp: 'Montelukast 10mg + Levocetirizine 5mg', mfg: 'Cipla Ltd', cat: 'Tablet', barcode: '8901234560103', gst: 12, min: 20, rack: 'C-04', sup: sup2, batch: 'MLC-881', exp: addDays(today, 210), pp: 158.0, sp: 215.0, mrp: 224.0, qty: 45 },
    { name: 'Telma 40 Tablet', brand: 'Telma', generic: 'Telmisartan', comp: 'Telmisartan IP 40mg', mfg: 'Glenmark Pharma', cat: 'Chronic Care', barcode: '8901234560110', gst: 12, min: 25, rack: 'E-01', sup: sup1, batch: 'TLM-312', exp: addDays(today, 340), pp: 145.0, sp: 198.0, mrp: 208.0, qty: 70 },
    { name: 'Ecosprin 75mg Tablet', brand: 'Ecosprin', generic: 'Aspirin', comp: 'Aspirin IP 75mg', mfg: 'USV Ltd', cat: 'Chronic Care', barcode: '8901234560127', gst: 12, min: 40, rack: 'E-03', sup: sup2, batch: 'ECO-774', exp: addDays(today, 400), pp: 3.8, sp: 5.5, mrp: 6.0, qty: 160 },
    { name: 'Pan 40 Tablet', brand: 'Pan', generic: 'Pantoprazole', comp: 'Pantoprazole Sodium 40mg', mfg: 'Alkem Laboratories', cat: 'Tablet', barcode: '8901234560134', gst: 12, min: 25, rack: 'A-06', sup: sup1, batch: 'PN4-552', exp: addDays(today, 195), pp: 112.0, sp: 155.0, mrp: 162.0, qty: 54 },
    { name: 'Becosules Z Capsule', brand: 'Becosules', generic: 'Vitamin B-Complex + Zinc', comp: 'Vit B-Complex + Vit C + Zinc', mfg: 'Pfizer Ltd', cat: 'Supplement', barcode: '8901234560141', gst: 18, min: 25, rack: 'D-01', sup: sup2, batch: 'BCZ-209', exp: addDays(today, 260), pp: 38.0, sp: 52.0, mrp: 55.0, qty: 90 },
    { name: 'Calpol 250mg Syrup 60ml', brand: 'Calpol', generic: 'Paracetamol', comp: 'Paracetamol Paediatric Oral Suspension 250mg/5ml', mfg: 'GSK Pharma', cat: 'Syrup', barcode: '8901234560158', gst: 12, min: 15, rack: 'S-03', sup: sup1, batch: 'CLP-618', exp: addDays(today, 140), pp: 31.0, sp: 43.0, mrp: 45.0, qty: 28 },
    { name: 'Volini Pain Relief Gel 75g', brand: 'Volini', generic: 'Diclofenac', comp: 'Diclofenac Diethylamine + Methyl Salicylate', mfg: 'Sun Pharma', cat: 'Ointment', barcode: '8901234560165', gst: 12, min: 12, rack: 'O-02', sup: sup2, batch: 'VOL-904', exp: addDays(today, 320), pp: 185.0, sp: 245.0, mrp: 260.0, qty: 22 },
    { name: 'Otrivin Adult Nasal Drops', brand: 'Otrivin', generic: 'Xylometazoline', comp: 'Xylometazoline Hydrochloride 0.1% w/v', mfg: 'Haleon India', cat: 'Drops', barcode: '8901234560172', gst: 12, min: 15, rack: 'N-01', sup: sup1, batch: 'OTR-441', exp: addDays(today, 18), pp: 68.0, sp: 95.0, mrp: 99.0, qty: 12 }, // Low stock + expiring soon
    { name: 'Atorva 10mg Tablet', brand: 'Atorva', generic: 'Atorvastatin', comp: 'Atorvastatin IP 10mg', mfg: 'Zydus Cadila', cat: 'Chronic Care', barcode: '8901234560189', gst: 12, min: 20, rack: 'E-05', sup: sup2, batch: 'ATV-319', exp: addDays(today, 365), pp: 52.0, sp: 74.0, mrp: 78.0, qty: 65 },
    { name: 'Zincovit Multivitamin Tablet', brand: 'Zincovit', generic: 'Multivitamin + Minerals', comp: 'Multivitamins + Grape Seed Extract + Zinc', mfg: 'Apex Laboratories', cat: 'Supplement', barcode: '8901234560196', gst: 18, min: 20, rack: 'D-04', sup: sup1, batch: 'ZNC-722', exp: addDays(today, 275), pp: 78.0, sp: 105.0, mrp: 110.0, qty: 48 },
    { name: 'Digene Gel Mint 200ml', brand: 'Digene', generic: 'Antacid + Simethicone', comp: 'Magnesium Hydroxide + Simethicone', mfg: 'Abbott India', cat: 'Syrup', barcode: '8901234560202', gst: 12, min: 15, rack: 'S-05', sup: sup2, batch: 'DGN-115', exp: addDays(today, 230), pp: 118.0, sp: 158.0, mrp: 165.0, qty: 30 },
  ];

  const insertedMeds = [];
  withTransaction(db, () => {
    for (const m of extraMeds) {
      let existing = db.prepare(`SELECT id FROM medicines WHERE store_id = ? AND name = ?`).get(storeId, m.name);
      let medId = existing?.id;
      if (!medId) {
        medId = uuidv4();
        db.prepare(`
          INSERT INTO medicines (id, store_id, name, brand_name, generic_name, composition, manufacturer, salt_name, category, barcode, gst_percent, min_stock_threshold, rack_location, preferred_supplier_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(medId, storeId, m.name, m.brand, m.generic, m.comp, m.mfg, m.generic, m.cat, m.barcode, m.gst, m.min, m.rack, m.sup);

        db.prepare(`
          INSERT INTO medicine_batches (id, store_id, medicine_id, supplier_id, batch_number, mfg_date, expiry_date, purchase_price, selling_price, mrp, initial_quantity, available_quantity)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(uuidv4(), storeId, medId, m.sup, m.batch, addDays(today, -60), m.exp, m.pp, m.sp, m.mrp, m.qty, m.qty);
      }
      insertedMeds.push({ medId, ...m });
    }

    // Add 5 more wholesale purchase orders if not already present
    const extraPOs = [
      { orderNo: 'PO-DEMO-0002', inv: 'APH-4410', sup: sup2, date: addDays(today, -12), status: 'received', sub: 12400, gst: 1488, total: 13888, paid: 13888, payStatus: 'paid', medIdx: 1, qty: 40 },
      { orderNo: 'PO-DEMO-0003', inv: 'MPD-8921', sup: sup1, date: addDays(today, -8), status: 'received', sub: 9650, gst: 1158, total: 10808, paid: 5000, payStatus: 'partial', medIdx: 2, qty: 50 },
      { orderNo: 'PO-DEMO-0004', inv: 'APH-4502', sup: sup2, date: addDays(today, -5), status: 'received', sub: 7800, gst: 936, total: 8736, paid: 8736, payStatus: 'paid', medIdx: 5, qty: 60 },
      { orderNo: 'PO-DEMO-0005', inv: 'MPD-9015', sup: sup1, date: addDays(today, -2), status: 'ordered', sub: 6400, gst: 768, total: 7168, paid: 0, payStatus: 'pending', medIdx: 6, qty: 40 },
      { orderNo: 'PO-DEMO-0006', inv: 'APH-4589', sup: sup2, date: today, status: 'ordered', sub: 5200, gst: 624, total: 5824, paid: 0, payStatus: 'pending', medIdx: 9, qty: 35 },
    ];

    for (const po of extraPOs) {
      if (!po.sup) continue;
      const exists = db.prepare(`SELECT id FROM purchase_orders WHERE store_id = ? AND order_number = ?`).get(storeId, po.orderNo);
      if (exists) continue;
      const poId = uuidv4();
      db.prepare(`
        INSERT INTO purchase_orders (id, store_id, supplier_id, invoice_number, order_number, purchase_date, status, subtotal, gst_amount, total_amount, paid_amount, payment_status, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(poId, storeId, po.sup, po.inv, po.orderNo, po.date, po.status, po.sub, po.gst, po.total, po.paid, po.payStatus, ownerId);

      const med = insertedMeds[po.medIdx];
      if (med) {
        db.prepare(`
          INSERT INTO purchase_items (id, store_id, purchase_order_id, medicine_id, batch_number, mfg_date, expiry_date, quantity, purchase_rate, selling_price, mrp, gst_percent, line_total)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(uuidv4(), storeId, poId, med.medId, `${med.batch}-PO`, addDays(today, -30), med.exp, po.qty, med.pp, med.sp, med.mrp, med.gst, po.total);
      }
    }

    refreshStoreNotifications(db, storeId);
  });
}

export default router;
