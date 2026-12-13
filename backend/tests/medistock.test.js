import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createInMemoryDb } from '../src/db/localDb.js';
import { createApp } from '../src/app.js';

let app;
let db;

function req(urlPath, { method = 'GET', body, token } = {}) {
  return new Promise((resolve, reject) => {
    const rawBody = body ? Buffer.from(JSON.stringify(body)) : null;
    const headers = {
      'content-type': 'application/json',
      ...(rawBody ? { 'content-length': String(rawBody.length) } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    };

    const socket = new PassThrough();
    socket.remoteAddress = '127.0.0.1';

    const mockReq = new http.IncomingMessage(socket);
    mockReq.method = method;
    mockReq.url = urlPath;
    mockReq.originalUrl = urlPath;
    mockReq.headers = headers;
    mockReq.httpVersion = '1.1';
    mockReq.httpVersionMajor = 1;
    mockReq.httpVersionMinor = 1;

    const chunks = [];
    const respHeaders = {};
    const mockRes = new EventEmitter();
    mockRes.statusCode = 200;
    mockRes.headersSent = false;
    mockRes.locals = {};
    mockRes.setHeader = (k, v) => { respHeaders[k.toLowerCase()] = v; };
    mockRes.getHeader = (k) => respHeaders[k.toLowerCase()];
    mockRes.removeHeader = (k) => { delete respHeaders[k.toLowerCase()]; };
    mockRes.writeHead = (code, h) => {
      mockRes.statusCode = code;
      if (h) Object.entries(h).forEach(([k, v]) => { respHeaders[k.toLowerCase()] = v; });
      mockRes.headersSent = true;
      return mockRes;
    };
    mockRes.write = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    };
    mockRes.end = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const text = Buffer.concat(chunks).toString('utf8');
      try {
        resolve({ status: mockRes.statusCode, data: text ? JSON.parse(text) : {} });
      } catch {
        resolve({ status: mockRes.statusCode, data: text });
      }
    };

    if (rawBody) mockReq.push(rawBody);
    mockReq.push(null);

    app.handle(mockReq, mockRes, (err) => {
      if (err) reject(err);
    });
  });
}

describe('MediStock Core Business Workflows', () => {
  before(() => {
    db = createInMemoryDb();
    app = createApp(db);
  });

  it('enforces store registration, login, and strict multi-store isolation', async () => {
    const regA = await req('/api/auth/register', {
      method: 'POST',
      body: { fullName: 'Owner A', email: 'ownera@test.in', password: 'Password123', storeName: 'Pharmacy A', gstin: '27AAAAA0000A1Z5' },
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.token);

    const regB = await req('/api/auth/register', {
      method: 'POST',
      body: { fullName: 'Owner B', email: 'ownerb@test.in', password: 'Password123', storeName: 'Pharmacy B' },
    });
    assert.equal(regB.status, 201);

    const medA = await req('/api/medicines', {
      method: 'POST',
      token: regA.data.token,
      body: { name: 'Secret Med A', barcode: '890000111222', gst_percent: 12, min_stock_threshold: 10 },
    });
    assert.equal(medA.status, 201);

    const listB = await req('/api/medicines', { token: regB.data.token });
    assert.equal(listB.status, 200);
    assert.equal(listB.data.medicines.length, 0);

    const getAFromB = await req(`/api/medicines/${medA.data.medicine.id}`, { token: regB.data.token });
    assert.equal(getAFromB.status, 404);
  });

  it('handles wholesale purchases, FEFO batch deduction, expiry blocking, GST, P&L, and returns', async () => {
    const reg = await req('/api/auth/register', {
      method: 'POST',
      body: { fullName: 'Rajesh', email: 'rajesh@med.in', password: 'Password123', storeName: 'Ganesh Medical' },
    });
    const token = reg.data.token;

    const supRes = await req('/api/suppliers', {
      method: 'POST',
      token,
      body: { name: 'Apex Distributors', phone: '9876543210', gstin: '27AAACX1111C1Z9' },
    });
    assert.equal(supRes.status, 201);
    const supplierId = supRes.data.supplier.id;

    const medRes = await req('/api/medicines', {
      method: 'POST',
      token,
      body: { name: 'Paracetamol 650', barcode: '890111222333', gst_percent: 12, min_stock_threshold: 15, preferred_supplier_id: supplierId },
    });
    assert.equal(medRes.status, 201);
    const medId = medRes.data.medicine.id;

    const expBatchRes = await req(`/api/medicines/${medId}/batches`, {
      method: 'POST',
      token,
      body: { batch_number: 'EXP-01', expiry_date: '2020-01-01', purchase_price: 10, selling_price: 20, mrp: 22, available_quantity: 50 },
    });
    assert.equal(expBatchRes.status, 201);

    const expiredSaleAttempt = await req('/api/sales', {
      method: 'POST',
      token,
      body: { items: [{ medicineId: medId, batchId: expBatchRes.data.batch.id, quantity: 1 }] },
    });
    assert.equal(expiredSaleAttempt.status, 400);
    assert.match(expiredSaleAttempt.data.error, /expired/i);

    const poRes = await req('/api/purchases', {
      method: 'POST',
      token,
      body: {
        supplierId,
        invoiceNumber: 'INV-900',
        status: 'received',
        paidAmount: 100,
        items: [
          { medicineId: medId, batchNumber: 'B1-EARLY', expiryDate: '2027-06-01', quantity: 5, purchaseRate: 20, sellingPrice: 30, mrp: 32, gstPercent: 12 },
          { medicineId: medId, batchNumber: 'B2-LATE', expiryDate: '2028-06-01', quantity: 10, purchaseRate: 22, sellingPrice: 30, mrp: 32, gstPercent: 12 },
        ],
      },
    });
    assert.equal(poRes.status, 201);

    const saleRes = await req('/api/sales', {
      method: 'POST',
      token,
      body: {
        customerName: 'Amit Patel',
        customerPhone: '9988776655',
        billDiscountPercent: 10,
        paymentMethod: 'UPI',
        items: [{ medicineId: medId, quantity: 7 }],
      },
    });
    assert.equal(saleRes.status, 201);
    const sale = saleRes.data.sale;
    assert.equal(sale.items.length, 2);
    assert.equal(sale.items[0].batch_number, 'B1-EARLY');
    assert.equal(sale.items[0].quantity, 5);
    assert.equal(sale.items[1].batch_number, 'B2-LATE');
    assert.equal(sale.items[1].quantity, 2);
    assert.equal(sale.total_amount, 189);
    assert.equal(sale.cogs_total, 144);
    assert.ok(sale.gst_amount > 0);

    await req('/api/expenses', {
      method: 'POST',
      token,
      body: { category: 'Electricity', title: 'Power Bill', amount: 15 },
    });

    const pnlRes = await req('/api/analytics/profit-loss', { token });
    assert.equal(pnlRes.status, 200);
    assert.equal(pnlRes.data.summary.revenue, 189);
    assert.equal(pnlRes.data.summary.cogs, 144);
    assert.equal(pnlRes.data.summary.grossProfit, 45);
    assert.equal(pnlRes.data.summary.expenses, 15);
    assert.equal(pnlRes.data.summary.netProfit, 30);

    const retRes = await req(`/api/sales/${sale.id}/return`, {
      method: 'POST',
      token,
      body: {
        returnItems: [{ saleItemId: sale.items[0].id, quantity: 2 }],
        reason: 'Customer returned unopened strip',
      },
    });
    assert.equal(retRes.status, 200);
    assert.equal(retRes.data.sale.status, 'partially_returned');

    const medDetail = await req(`/api/medicines/${medId}`, { token });
    const b1 = medDetail.data.batches.find((b) => b.batch_number === 'B1-EARLY');
    assert.equal(b1.available_quantity, 2);
  });

  it('handles Prescription Translator, Medicine Finder mismatches, Expiry Loss write-offs, and Stockout state transitions', async () => {
    const regA = await req('/api/auth/register', {
      method: 'POST',
      body: { fullName: 'Dr. Kysa', email: 'kysa@test.in', password: 'Password123', storeName: 'KYSA Test Pharmacy' },
    });
    const tokenA = regA.data.token;

    const regB = await req('/api/auth/register', {
      method: 'POST',
      body: { fullName: 'Other Owner', email: 'other@test.in', password: 'Password123', storeName: 'Other Store' },
    });
    const tokenB = regB.data.token;

    // 1. Prescription Translator: unclear & clear lines + pharmacist confirmation
    const rxRes = await req('/api/prescriptions/analyze', {
      method: 'POST',
      token: tokenA,
      body: {
        extractedText: 'Tab Dolo 650mg BD PC x 5 days\n??? xyzq 10mg',
        ocrConfidence: 82,
      },
    });
    assert.equal(rxRes.status, 201);
    assert.equal(rxRes.data.scan.extractions.length, 2);
    assert.equal(rxRes.data.scan.extractions[0].strength, '650mg');
    assert.match(rxRes.data.scan.extractions[0].simple_explanation, /Twice daily/i);
    assert.ok(rxRes.data.scan.extractions[1].uncertain_words.length > 0);
    assert.ok(rxRes.data.scan.extractions[1].warnings.length > 0);

    // Multi-store isolation on prescription scan
    const rxFromB = await req(`/api/prescriptions/${rxRes.data.scan.id}`, { token: tokenB });
    assert.equal(rxFromB.status, 404);

    // Pharmacist verification
    const verifyRx = await req(`/api/prescriptions/extractions/${rxRes.data.scan.extractions[0].id}/verify`, {
      method: 'PATCH',
      token: tokenA,
      body: { status: 'confirmed' },
    });
    assert.equal(verifyRx.status, 200);
    assert.equal(verifyRx.data.extraction.verification_status, 'confirmed');

    // 2. Medicine Finder: composition + strength + release mismatch detection
    const medRes = await req('/api/medicines', {
      method: 'POST',
      token: tokenA,
      body: {
        name: 'Metformin SR 500',
        brand_name: 'Glycomet SR',
        generic_name: 'Metformin',
        composition: 'Metformin Hydrochloride SR 500mg',
        category: 'Tablet',
        gst_percent: 5,
      },
    });
    const medId = medRes.data.medicine.id;

    // Scan with 650mg & no SR -> must flag strength & release mismatch
    const mfMismatch = await req('/api/medicine-finder/match', {
      method: 'POST',
      token: tokenA,
      body: { extractedText: 'Metformin 650mg Tablet' },
    });
    assert.equal(mfMismatch.status, 201);
    assert.ok(mfMismatch.data.scan.matches.length >= 1);
    assert.match(mfMismatch.data.scan.matches[0].mismatch_details, /Strength mismatch/i);
    assert.match(mfMismatch.data.scan.matches[0].mismatch_details, /Release characteristic mismatch/i);

    // Strong match
    const mfStrong = await req('/api/medicine-finder/match', {
      method: 'POST',
      token: tokenA,
      body: { extractedText: 'Metformin SR 500mg Tablet' },
    });
    assert.equal(mfStrong.status, 201);
    assert.equal(mfStrong.data.scan.matches[0].match_status, 'strong_match');

    // 3. Expiry Loss write-off & recovery
    const expBatch = await req(`/api/medicines/${medId}/batches`, {
      method: 'POST',
      token: tokenA,
      body: { batch_number: 'EXP-LOSS-1', expiry_date: '2022-01-01', purchase_price: 25, selling_price: 40, mrp: 45, available_quantity: 10 },
    });
    const writeOff = await req('/api/analytics/expiry-loss/write-off', {
      method: 'POST',
      token: tokenA,
      body: { batchId: expBatch.data.batch.id, quantity: 4, recoveryAmount: 30, recoveryStatus: 'recovered' },
    });
    assert.equal(writeOff.status, 201);
    assert.equal(writeOff.data.record.actual_loss_amount, 100);
    assert.equal(writeOff.data.record.recovery_amount, 30);

    const elAnalytics = await req('/api/analytics/expiry-loss', { token: tokenA });
    assert.equal(elAnalytics.status, 200);
    assert.equal(elAnalytics.data.summary.actualExpiryLoss, 100);
    assert.equal(elAnalytics.data.summary.recoveredValue, 30);
    assert.equal(elAnalytics.data.summary.netExpiryLoss, 70);

    // 4. Stockout Frequency state-transition counting
    const batch2 = await req(`/api/medicines/${medId}/batches`, {
      method: 'POST',
      token: tokenA,
      body: { batch_number: 'VALID-1', expiry_date: '2028-01-01', purchase_price: 25, selling_price: 40, mrp: 45, available_quantity: 2 },
    });
    assert.equal(batch2.status, 201);

    // Sell all 2 units -> transitions >0 to 0 -> 1 stockout incident
    await req('/api/sales', {
      method: 'POST',
      token: tokenA,
      body: { items: [{ medicineId: medId, quantity: 2 }] },
    });
    const so1 = await req('/api/analytics/stockout-frequency', { token: tokenA });
    assert.equal(so1.data.summary.totalIncidents, 1);
    assert.equal(so1.data.summary.activeStockouts, 1);

    // Checking again while still at 0 must NOT create a 2nd incident
    const soRepeat = await req('/api/analytics/stockout-frequency', { token: tokenA });
    assert.equal(soRepeat.data.summary.totalIncidents, 1);

    // Restock -> resolves active incident
    await req(`/api/medicines/${medId}/batches`, {
      method: 'POST',
      token: tokenA,
      body: { batch_number: 'VALID-2', expiry_date: '2028-06-01', purchase_price: 25, selling_price: 40, mrp: 45, available_quantity: 5 },
    });
    const soResolved = await req('/api/analytics/stockout-frequency', { token: tokenA });
    assert.equal(soResolved.data.summary.totalIncidents, 1);
    assert.equal(soResolved.data.summary.activeStockouts, 0);
    assert.equal(soResolved.data.summary.resolvedIncidents, 1);
  });
});
