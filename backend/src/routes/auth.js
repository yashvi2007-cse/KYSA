import express from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { authenticate, requireRole, signToken } from '../middleware/auth.js';
import { withTransaction } from '../db/localDb.js';
import { logAudit } from '../utils/audit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.resolve(__dirname, '../../uploads/logos');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname) || '.png';
    cb(null, `logo-${uuidv4()}${ext}`);
  },
});
const upload = multer({ storage, limits: { fileSize: 2 * 1024 * 1024 } });

const router = express.Router();

// Register Store + Owner
router.post('/register', async (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const {
      fullName, email, phone = '', password,
      storeName, address = '', city = '', state = '', pincode = '',
      contactNumber = '', gstin = '', dlNumber = '',
    } = req.body;

    if (!fullName || !email || !password || !storeName) {
      return res.status(400).json({ error: 'Full name, email, password, and store name are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email.toLowerCase().trim());
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const storeId = uuidv4();
    const userId = uuidv4();
    const ownerRoleId = uuidv4();

    withTransaction(db, () => {
      db.prepare(`
        INSERT INTO stores (id, name, address, city, state, pincode, contact_number, email, gstin, dl_number)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(storeId, storeName.trim(), address, city, state, pincode, contactNumber || phone, email.toLowerCase().trim(), gstin.toUpperCase(), dlNumber);

      db.prepare(`
        INSERT INTO store_settings (id, store_id) VALUES (?, ?)
      `).run(uuidv4(), storeId);

      db.prepare(`
        INSERT INTO staff_roles (id, store_id, name, permissions)
        VALUES (?, ?, 'owner', '{"all": true}')
      `).run(ownerRoleId, storeId);

      db.prepare(`
        INSERT INTO staff_roles (id, store_id, name, permissions)
        VALUES (?, ?, 'staff', '{"billing": true, "inventory_view": true, "customers": true}')
      `).run(uuidv4(), storeId);

      db.prepare(`
        INSERT INTO users (id, store_id, role_id, role, full_name, email, phone, password_hash)
        VALUES (?, ?, ?, 'owner', ?, ?, ?, ?)
      `).run(userId, storeId, ownerRoleId, fullName.trim(), email.toLowerCase().trim(), phone, passwordHash);

      logAudit(db, {
        storeId,
        userId,
        action: 'REGISTER_STORE',
        entityType: 'store',
        entityId: storeId,
        details: { storeName },
      });
    });

    const token = signToken({ userId, storeId, role: 'owner' });
    const user = db.prepare(`SELECT id, store_id, role, full_name, email, phone FROM users WHERE id = ?`).get(userId);
    const store = db.prepare(`SELECT * FROM stores WHERE id = ?`).get(storeId);
    const settings = db.prepare(`SELECT * FROM store_settings WHERE store_id = ?`).get(storeId);

    res.status(201).json({ token, user, store, settings });
  } catch (err) {
    next(err);
  }
});

// Login
router.post('/login', async (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email.toLowerCase().trim());
    if (!user || !user.password_hash) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (!user.is_active) {
      return res.status(403).json({ error: 'Your account has been deactivated by the store owner' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const store = db.prepare(`SELECT * FROM stores WHERE id = ?`).get(user.store_id);
    const settings = db.prepare(`SELECT * FROM store_settings WHERE store_id = ?`).get(user.store_id);
    const token = signToken({ userId: user.id, storeId: user.store_id, role: user.role });

    res.json({
      token,
      user: {
        id: user.id,
        store_id: user.store_id,
        role: user.role,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
      },
      store,
      settings,
    });
  } catch (err) {
    next(err);
  }
});

// Forgot password (generates reset token)
router.post('/forgot-password', (req, res) => {
  const db = req.app.locals.db;
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email is required' });

  const user = db.prepare(`SELECT id, email FROM users WHERE email = ?`).get(email.toLowerCase().trim());
  if (user) {
    const resetToken = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    db.prepare(`UPDATE users SET reset_token = ?, reset_token_expires = ? WHERE id = ?`).run(resetToken, expires, user.id);
    return res.json({
      message: 'Password reset OTP generated. Use this code within 15 minutes.',
      devResetCode: process.env.NODE_ENV !== 'production' ? resetToken : undefined,
    });
  }
  res.json({ message: 'If an account exists for that email, a reset code has been sent.' });
});

// Reset password
router.post('/reset-password', async (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'Valid email, reset code, and new password (min 6 chars) are required' });
    }
    const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email.toLowerCase().trim());
    if (!user || user.reset_token !== code || !user.reset_token_expires || user.reset_token_expires < new Date().toISOString()) {
      return res.status(400).json({ error: 'Invalid or expired reset code' });
    }
    const hash = await bcrypt.hash(newPassword, 10);
    db.prepare(`UPDATE users SET password_hash = ?, reset_token = NULL, reset_token_expires = NULL WHERE id = ?`).run(hash, user.id);
    res.json({ message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    next(err);
  }
});

// Current authenticated user + store + settings
router.get('/me', authenticate, (req, res) => {
  const db = req.app.locals.db;
  const store = db.prepare(`SELECT * FROM stores WHERE id = ?`).get(req.storeId);
  const settings = db.prepare(`SELECT * FROM store_settings WHERE store_id = ?`).get(req.storeId);
  res.json({ user: req.user, store, settings });
});

// Update Store Profile (Owner only)
router.put('/store', authenticate, requireRole('owner'), (req, res) => {
  const db = req.app.locals.db;
  const { name, address, city, state, pincode, contact_number, email, gstin, dl_number } = req.body;
  db.prepare(`
    UPDATE stores
    SET name = COALESCE(?, name),
        address = COALESCE(?, address),
        city = COALESCE(?, city),
        state = COALESCE(?, state),
        pincode = COALESCE(?, pincode),
        contact_number = COALESCE(?, contact_number),
        email = COALESCE(?, email),
        gstin = COALESCE(?, gstin),
        dl_number = COALESCE(?, dl_number),
        updated_at = datetime('now')
    WHERE id = ?
  `).run(name, address, city, state, pincode, contact_number, email, gstin, dl_number, req.storeId);

  logAudit(db, {
    storeId: req.storeId,
    userId: req.user.id,
    action: 'UPDATE_STORE_PROFILE',
    entityType: 'store',
    entityId: req.storeId,
  });

  const store = db.prepare(`SELECT * FROM stores WHERE id = ?`).get(req.storeId);
  res.json({ store });
});

// Upload Store Logo (Owner only)
router.post('/store/logo', authenticate, requireRole('owner'), upload.single('logo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No logo file uploaded' });
  const db = req.app.locals.db;
  const logoUrl = `/uploads/logos/${req.file.filename}`;
  db.prepare(`UPDATE stores SET logo_url = ?, updated_at = datetime('now') WHERE id = ?`).run(logoUrl, req.storeId);
  res.json({ logo_url: logoUrl });
});

// Update Store Settings (Owner only)
router.put('/settings', authenticate, requireRole('owner'), (req, res) => {
  const db = req.app.locals.db;
  const {
    default_gst_percent,
    expiry_alert_days,
    low_stock_lead_days,
    invoice_prefix,
    thermal_paper_width_mm,
    invoice_footer,
    payment_methods,
    notification_prefs,
  } = req.body;

  db.prepare(`
    UPDATE store_settings
    SET default_gst_percent = COALESCE(?, default_gst_percent),
        expiry_alert_days = COALESCE(?, expiry_alert_days),
        low_stock_lead_days = COALESCE(?, low_stock_lead_days),
        invoice_prefix = COALESCE(?, invoice_prefix),
        thermal_paper_width_mm = COALESCE(?, thermal_paper_width_mm),
        invoice_footer = COALESCE(?, invoice_footer),
        payment_methods = COALESCE(?, payment_methods),
        notification_prefs = COALESCE(?, notification_prefs),
        updated_at = datetime('now')
    WHERE store_id = ?
  `).run(
    default_gst_percent ?? null,
    expiry_alert_days ? JSON.stringify(expiry_alert_days) : null,
    low_stock_lead_days ?? null,
    invoice_prefix ?? null,
    thermal_paper_width_mm ?? null,
    invoice_footer ?? null,
    payment_methods ? JSON.stringify(payment_methods) : null,
    notification_prefs ? JSON.stringify(notification_prefs) : null,
    req.storeId
  );

  const settings = db.prepare(`SELECT * FROM store_settings WHERE store_id = ?`).get(req.storeId);
  res.json({ settings });
});

// Staff Management (Owner only)
router.get('/staff', authenticate, requireRole('owner'), (req, res) => {
  const db = req.app.locals.db;
  const staff = db.prepare(`
    SELECT id, role, full_name, email, phone, is_active, created_at
    FROM users WHERE store_id = ? ORDER BY created_at ASC
  `).all(req.storeId);
  res.json({ staff });
});

router.post('/staff', authenticate, requireRole('owner'), async (req, res, next) => {
  try {
    const db = req.app.locals.db;
    const { fullName, email, phone = '', password, role = 'staff' } = req.body;
    if (!fullName || !email || !password) {
      return res.status(400).json({ error: 'Full name, email, and password are required' });
    }
    if (!['pharmacist', 'cashier', 'staff'].includes(role)) {
      return res.status(400).json({ error: 'Invalid staff role' });
    }
    const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email.toLowerCase().trim());
    if (existing) return res.status(409).json({ error: 'Email already in use' });

    const hash = await bcrypt.hash(password, 10);
    const id = uuidv4();
    db.prepare(`
      INSERT INTO users (id, store_id, role, full_name, email, phone, password_hash)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.storeId, role, fullName.trim(), email.toLowerCase().trim(), phone, hash);

    logAudit(db, {
      storeId: req.storeId,
      userId: req.user.id,
      action: 'ADD_STAFF',
      entityType: 'user',
      entityId: id,
      details: { fullName, email, role },
    });

    const created = db.prepare(`SELECT id, role, full_name, email, phone, is_active, created_at FROM users WHERE id = ?`).get(id);
    res.status(201).json({ staff: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/staff/:id/toggle', authenticate, requireRole('owner'), (req, res) => {
  const db = req.app.locals.db;
  const target = db.prepare(`SELECT id, role, is_active FROM users WHERE id = ? AND store_id = ?`).get(req.params.id, req.storeId);
  if (!target) return res.status(404).json({ error: 'Staff member not found' });
  if (target.role === 'owner') return res.status(400).json({ error: 'Cannot deactivate store owner' });

  db.prepare(`UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?`).run(target.is_active ? 0 : 1, target.id);
  res.json({ is_active: !target.is_active });
});

export default router;
