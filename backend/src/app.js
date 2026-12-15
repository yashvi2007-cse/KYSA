import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLocalDb } from './db/localDb.js';

import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import medicineRoutes from './routes/medicines.js';
import supplierRoutes from './routes/suppliers.js';
import purchaseRoutes from './routes/purchases.js';
import salesRoutes from './routes/sales.js';
import customerRoutes from './routes/customers.js';
import analyticsRoutes from './routes/analytics.js';
import expenseRoutes from './routes/expenses.js';
import notificationRoutes from './routes/notifications.js';
import reportRoutes from './routes/reports.js';
import demoRoutes from './routes/demo.js';
import prescriptionRoutes from './routes/prescriptions.js';
import medicineFinderRoutes from './routes/medicineFinder.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(customDb = null) {
  const app = express();
  app.locals.db = customDb || getLocalDb();

  const allowedOrigins = process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean)
    : [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/];

  app.use(cors({
    origin: allowedOrigins,
    credentials: true,
  }));
  app.use(express.json({ limit: '5mb' }));
  app.use('/uploads', express.static(path.resolve(__dirname, '../uploads')));

  app.get('/api/health', (_, res) => {
    res.json({ status: 'ok', service: 'KYSA API', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/medicines', medicineRoutes);
  app.use('/api/suppliers', supplierRoutes);
  app.use('/api/purchases', purchaseRoutes);
  app.use('/api/sales', salesRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/demo', demoRoutes);
  app.use('/api/prescriptions', prescriptionRoutes);
  app.use('/api/medicine-finder', medicineFinderRoutes);

  // Serve built React frontend when available (single-service deployment)
  const frontendDistDir = path.resolve(__dirname, '../../frontend/dist');
  const frontendIndex = path.join(frontendDistDir, 'index.html');
  if (fs.existsSync(frontendIndex)) {
    app.use(express.static(frontendDistDir));
    app.get(/^(?!\/api(?:\/|$)|\/uploads(?:\/|$)).*/, (_, res) => {
      res.sendFile(frontendIndex);
    });
  } else {
    app.get('/', (_, res) => {
      res.json({ status: 'ok', service: 'KYSA API', health: '/api/health' });
    });
  }

  // Centralized error handler
  app.use((err, req, res, _next) => {
    const status = err.statusCode || 500;
    const message = err.message || 'Internal server error';
    if (status >= 500) {
      console.error('[KYSA Error]', err);
    }
    res.status(status).json({ error: message });
  });

  return app;
}
