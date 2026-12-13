import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { refreshStoreNotifications } from '../services/notificationService.js';

const router = express.Router();
router.use(authenticate);

router.get('/', (req, res) => {
  const db = req.app.locals.db;
  const { status = '' } = req.query;
  refreshStoreNotifications(db, req.storeId);

  let sql = `SELECT * FROM notifications WHERE store_id = ?`;
  const params = [req.storeId];
  if (status) {
    sql += ` AND status = ?`;
    params.push(status);
  }
  sql += ` ORDER BY CASE WHEN severity = 'critical' THEN 1 WHEN severity = 'warning' THEN 2 ELSE 3 END, created_at DESC LIMIT 100`;

  const notifications = db.prepare(sql).all(...params);
  const unreadCount = db.prepare(`SELECT COUNT(*) AS cnt FROM notifications WHERE store_id = ? AND status = 'unread'`).get(req.storeId)?.cnt || 0;
  res.json({ notifications, unreadCount });
});

router.patch('/:id/status', (req, res) => {
  const db = req.app.locals.db;
  const { status, snoozeHours = 24 } = req.body;
  if (!['read', 'unread', 'snoozed', 'resolved'].includes(status)) {
    return res.status(400).json({ error: 'Invalid notification status' });
  }
  const snoozedUntil = status === 'snoozed' ? new Date(Date.now() + Number(snoozeHours) * 3600 * 1000).toISOString() : null;
  db.prepare(`UPDATE notifications SET status = ?, snoozed_until = ? WHERE id = ? AND store_id = ?`)
    .run(status, snoozedUntil, req.params.id, req.storeId);

  const updated = db.prepare(`SELECT * FROM notifications WHERE id = ?`).get(req.params.id);
  res.json({ notification: updated });
});

router.post('/mark-all-read', (req, res) => {
  const db = req.app.locals.db;
  db.prepare(`UPDATE notifications SET status = 'read' WHERE store_id = ? AND status = 'unread'`).run(req.storeId);
  res.json({ message: 'All notifications marked as read' });
});

export default router;
