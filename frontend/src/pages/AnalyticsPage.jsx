import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from 'recharts';
import { Download, Plus, Trash2, ShoppingBag, AlertOctagon, X } from 'lucide-react';
import { api, formatINR, formatDate } from '../lib/api.js';
import { downloadReportPdf, downloadReportCsv } from '../lib/pdf.js';

export default function AnalyticsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = new Date().toISOString().slice(0, 10);
  const thirtyAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

  const tab = searchParams.get('tab') || 'pnl';
  const setTab = (t) => setSearchParams({ tab: t });

  const [fromDate, setFromDate] = useState(thirtyAgo);
  const [toDate, setToDate] = useState(today);
  const [pnl, setPnl] = useState(null);
  const [expiryLoss, setExpiryLoss] = useState(null);
  const [stockouts, setStockouts] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [expForm, setExpForm] = useState({ category: 'Rent', title: '', amount: '', expense_date: today, payment_method: 'Cash', notes: '' });

  const [writeOffTarget, setWriteOffTarget] = useState(null);
  const [writeOffQty, setWriteOffQty] = useState(0);
  const [writeOffRecovery, setWriteOffRecovery] = useState(0);
  const [writeOffStatus, setWriteOffStatus] = useState('none');
  const [writeOffReason, setWriteOffReason] = useState('Expired stock write-off');

  function applyPreset(days) {
    setFromDate(new Date(Date.now() - days * 86400000).toISOString().slice(0, 10));
    setToDate(today);
  }

  async function load() {
    const [pnlData, expData, elData, soData] = await Promise.all([
      api(`/analytics/profit-loss?fromDate=${fromDate}&toDate=${toDate}`),
      api(`/expenses?fromDate=${fromDate}&toDate=${toDate}`),
      api(`/analytics/expiry-loss?fromDate=${fromDate}&toDate=${toDate}`),
      api(`/analytics/stockout-frequency?fromDate=${fromDate}&toDate=${toDate}`),
    ]);
    setPnl(pnlData);
    setExpenses(expData.expenses || []);
    setExpiryLoss(elData);
    setStockouts(soData);
  }

  useEffect(() => { load(); }, [fromDate, toDate]);

  async function addExpense(e) {
    e.preventDefault();
    await api('/expenses', { method: 'POST', body: expForm });
    setExpForm({ category: 'Rent', title: '', amount: '', expense_date: today, payment_method: 'Cash', notes: '' });
    load();
  }

  async function deleteExpense(id) {
    await api(`/expenses/${id}`, { method: 'DELETE' });
    load();
  }

  async function submitWriteOff(e) {
    e.preventDefault();
    if (!writeOffTarget) return;
    await api('/analytics/expiry-loss/write-off', {
      method: 'POST',
      body: {
        batchId: writeOffTarget.id,
        quantity: Number(writeOffQty),
        recoveryAmount: Number(writeOffRecovery) || 0,
        recoveryStatus: writeOffStatus,
        reason: writeOffReason,
      },
    });
    setWriteOffTarget(null);
    load();
  }

  async function exportPnl(type) {
    const rep = await api(`/reports/profit-loss?fromDate=${fromDate}&toDate=${toDate}`);
    if (type === 'pdf') downloadReportPdf(rep);
    else downloadReportCsv(rep);
  }

  const s = pnl?.summary || {};
  const elSum = expiryLoss?.summary || {};
  const soSum = stockouts?.summary || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">KYSA Business & Inventory Analytics</h2>
          <p className="text-xs text-[#52647A]">Profit & Loss, Expiry Loss accounting, Stockout Frequency tracking, and Operating Expenses.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => exportPnl('pdf')} className="px-3 py-2 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-xs font-bold inline-flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> P&L PDF
          </button>
          <button onClick={() => exportPnl('csv')} className="px-3 py-2 rounded-xl bg-white border border-[#DCE9EA] hover:border-[#159B91] text-[#111827] text-xs font-semibold inline-flex items-center gap-1">
            <Download className="w-3.5 h-3.5 text-[#159B91]" /> P&L CSV
          </button>
        </div>
      </div>

      {/* Tabs & Date Presets */}
      <div className="glass-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 bg-[#E7F4F4] p-1 rounded-xl border border-[#DCE9EA] text-xs font-bold">
          {[
            { id: 'pnl', label: 'Profit & Loss' },
            { id: 'expiry-loss', label: 'Expiry Loss' },
            { id: 'stockout', label: 'Stockout Frequency' },
            { id: 'expenses', label: `Expenses (${expenses.length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-1.5 rounded-lg transition-colors ${
                tab === t.id ? 'bg-[#159B91] text-white shadow-xs' : 'text-[#52647A] hover:text-[#111827]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {[
            { label: '7D', days: 7 },
            { label: '30D', days: 30 },
            { label: '90D', days: 90 },
            { label: '6M', days: 180 },
          ].map((p) => (
            <button
              key={p.label}
              onClick={() => applyPreset(p.days)}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#DCE9EA] hover:border-[#159B91] font-semibold text-[#52647A]"
            >
              {p.label}
            </button>
          ))}
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="border rounded-lg px-2 py-1 text-xs" />
          <span className="text-[#52647A]">to</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="border rounded-lg px-2 py-1 text-xs" />
        </div>
      </div>

      {/* TAB 1: PROFIT & LOSS */}
      {tab === 'pnl' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Revenue (Net)', val: formatINR(s.revenue), cls: 'text-[#111827]' },
              { label: 'Cost of Goods (COGS)', val: formatINR(s.cogs), cls: 'text-[#52647A]' },
              { label: 'Gross Profit', val: formatINR(s.grossProfit), cls: 'text-[#159B91]', sub: `${s.grossMarginPct || 0}% margin` },
              { label: 'Operating Expenses', val: formatINR(s.expenses), cls: 'text-amber-700' },
              { label: 'Net Profit', val: formatINR(s.netProfit), cls: (s.netProfit || 0) >= 0 ? 'text-[#159B91]' : 'text-red-600', sub: `${s.netMarginPct || 0}% margin` },
              { label: 'Purchases Expenditure', val: formatINR(s.totalPurchases), cls: 'text-[#111827]' },
            ].map((c) => (
              <div key={c.label} className="glass-panel rounded-2xl p-4">
                <p className="text-[11px] font-medium text-[#52647A]">{c.label}</p>
                <p className={`text-lg font-bold mt-1 ${c.cls}`}>{c.val}</p>
                {c.sub && <p className="text-[11px] text-[#52647A]">{c.sub}</p>}
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="glass-panel rounded-2xl p-5">
              <h3 className="font-bold text-[#111827] mb-3">Revenue vs COGS vs Gross Profit</h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={pnl?.dailyTrend || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE9EA" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#52647A' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#52647A' }} />
                    <Tooltip formatter={(v) => formatINR(v)} />
                    <Legend />
                    <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#111827" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="cogs" name="COGS" stroke="#94A3B8" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="gross_profit" name="Gross Profit" stroke="#159B91" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <h3 className="font-bold text-[#111827] mb-3">Most Profitable Medicines</h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(pnl?.medicineProfitability || []).slice(0, 8)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE9EA" />
                    <XAxis type="number" tick={{ fontSize: 10, fill: '#52647A' }} />
                    <YAxis dataKey="medicine_name" type="category" width={130} tick={{ fontSize: 10, fill: '#52647A' }} />
                    <Tooltip formatter={(v) => formatINR(v)} />
                    <Bar dataKey="profit" name="Gross Profit (₹)" fill="#159B91" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}

      {/* TAB 2: EXPIRY LOSS ANALYTICS */}
      {tab === 'expiry-loss' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="glass-panel rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#52647A]">Potential Expiry Loss</p>
              <p className="text-lg font-extrabold text-amber-700 mt-1">{formatINR(elSum.potentialExpiryLoss)}</p>
              <p className="text-[11px] text-[#52647A]">At-risk cost exposure</p>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#52647A]">Actual Expiry Loss</p>
              <p className="text-lg font-extrabold text-red-600 mt-1">{formatINR(elSum.actualExpiryLoss)}</p>
              <p className="text-[11px] text-[#52647A]">{elSum.totalUnitsWrittenOff || 0} units written off</p>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#52647A]">Recovered Value</p>
              <p className="text-lg font-extrabold text-[#159B91] mt-1">{formatINR(elSum.recoveredValue)}</p>
              <p className="text-[11px] text-[#52647A]">Confirmed supplier credit</p>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#52647A]">Net Write-Off Loss</p>
              <p className="text-lg font-extrabold text-[#111827] mt-1">{formatINR(elSum.netExpiryLoss)}</p>
              <p className="text-[11px] text-[#52647A]">Actual − Recovered</p>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#52647A]">Expired Batches</p>
              <p className="text-lg font-extrabold text-red-600 mt-1">{elSum.expiredBatchCount || 0}</p>
              <p className="text-[11px] text-[#52647A]">Pending write-off</p>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#52647A]">Approaching (60d)</p>
              <p className="text-lg font-extrabold text-amber-700 mt-1">{elSum.approachingBatchCount || 0}</p>
              <p className="text-[11px] text-[#52647A]">{formatINR(elSum.approachingRiskValue)}</p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="glass-panel rounded-2xl p-5">
              <h3 className="font-bold text-[#111827] mb-3">Monthly Expiry Loss Trend</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={expiryLoss?.byMonth || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE9EA" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#52647A' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#52647A' }} />
                    <Tooltip formatter={(v) => formatINR(v)} />
                    <Legend />
                    <Bar dataKey="actual_loss" name="Actual Loss (₹)" fill="#EF4444" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="recovered" name="Recovered (₹)" fill="#159B91" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <h3 className="font-bold text-[#111827] mb-3">Expiry Losses by Manufacturer</h3>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {(expiryLoss?.byManufacturer || []).length === 0 ? (
                  <p className="text-xs text-[#52647A] py-8 text-center">No written-off expiry records in this date range.</p>
                ) : (
                  expiryLoss.byManufacturer.map((m) => (
                    <div key={m.manufacturer} className="p-3 rounded-xl bg-white border border-[#DCE9EA] flex justify-between text-xs">
                      <div>
                        <strong className="text-[#111827]">{m.manufacturer}</strong>
                        <span className="ml-2 text-[#52647A]">{m.units_written_off} units</span>
                      </div>
                      <span className="font-bold text-red-600">{formatINR(m.actual_loss)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* At-Risk & Expired Batches Table with Write-Off Action */}
          <div className="glass-panel rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-[#DCE9EA] bg-[#E7F4F4]/60 flex items-center justify-between">
              <span className="font-bold text-sm text-[#111827]">Expired & At-Risk Batches (Next 60 Days)</span>
              <span className="text-xs text-[#52647A]">Write off expired stock to record verified loss</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E7F4F4]/70 text-[#52647A] uppercase border-b border-[#DCE9EA]">
                  <tr>
                    <th className="px-4 py-3">Medicine</th>
                    <th className="px-4 py-3">Batch</th>
                    <th className="px-4 py-3">Expiry</th>
                    <th className="px-4 py-3 text-right">Qty</th>
                    <th className="px-4 py-3 text-right">Cost Exposure</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE9EA]">
                  {(expiryLoss?.atRiskBatches || []).map((b) => {
                    const isExpired = b.expiry_date <= today;
                    return (
                      <tr key={b.id} className={isExpired ? 'bg-red-50/40' : ''}>
                        <td className="px-4 py-3 font-semibold text-[#111827]">
                          {isExpired && <AlertOctagon className="w-3.5 h-3.5 text-red-600 inline mr-1.5" />}
                          {b.medicine_name}
                        </td>
                        <td className="px-4 py-3 font-mono">{b.batch_number}</td>
                        <td className="px-4 py-3">{b.expiry_date}</td>
                        <td className="px-4 py-3 text-right font-bold">{b.available_quantity}</td>
                        <td className="px-4 py-3 text-right font-bold text-[#111827]">{formatINR(b.cost_exposure)}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => { setWriteOffTarget(b); setWriteOffQty(b.available_quantity); setWriteOffRecovery(0); }}
                            className="px-3 py-1.5 rounded-lg btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white font-semibold"
                          >
                            Write Off
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: STOCKOUT FREQUENCY ANALYTICS */}
      {tab === 'stockout' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="glass-panel rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#52647A]">Total Stockout Incidents</p>
              <p className="text-2xl font-extrabold text-[#111827] mt-1">{soSum.totalIncidents || 0}</p>
              <p className="text-[11px] text-[#52647A]">Transitions to 0 usable stock</p>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#52647A]">Currently Out of Stock</p>
              <p className="text-2xl font-extrabold text-red-600 mt-1">{soSum.activeStockouts || 0}</p>
              <p className="text-[11px] text-[#52647A]">Active incidents</p>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#52647A]">Resolved Stockouts</p>
              <p className="text-2xl font-extrabold text-[#159B91] mt-1">{soSum.resolvedIncidents || 0}</p>
              <p className="text-[11px] text-[#52647A]">Replenished</p>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-[#52647A]">Avg Unavailability</p>
              <p className="text-2xl font-extrabold text-[#111827] mt-1">{soSum.avgDurationHours || 0}h</p>
              <p className="text-[11px] text-[#52647A]">Mean restock duration</p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="glass-panel rounded-2xl p-5">
              <h3 className="font-bold text-[#111827] mb-3">Monthly Stockout Trend</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stockouts?.monthlyTrend || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE9EA" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#52647A' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#52647A' }} />
                    <Tooltip />
                    <Bar dataKey="incidents" name="Stockout Incidents" fill="#159B91" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <h3 className="font-bold text-[#111827] mb-3">Stockout Frequency by Category</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stockouts?.byCategory || []} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE9EA" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#52647A' }} />
                    <YAxis dataKey="category" type="category" width={110} tick={{ fontSize: 11, fill: '#52647A' }} />
                    <Tooltip />
                    <Bar dataKey="incidents" name="Incidents" fill="#20A99D" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="glass-panel rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-[#DCE9EA] bg-[#E7F4F4]/60 font-bold text-sm text-[#111827]">
              Top 10 Frequently Unavailable Medicines & Reorder Recommendations
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E7F4F4]/70 text-[#52647A] uppercase border-b border-[#DCE9EA]">
                  <tr>
                    <th className="px-4 py-3">Medicine</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Incidents</th>
                    <th className="px-4 py-3 text-right">30d Demand</th>
                    <th className="px-4 py-3 text-right">Recommended Qty</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE9EA]">
                  {(stockouts?.topMedicines || []).map((m) => (
                    <tr key={m.medicine_id}>
                      <td className="px-4 py-3 font-bold text-[#111827]">{m.medicine_name}</td>
                      <td className="px-4 py-3 text-[#52647A]">{m.category}</td>
                      <td className="px-4 py-3 text-right font-bold">{m.incident_count}</td>
                      <td className="px-4 py-3 text-right">{m.sold_30d}</td>
                      <td className="px-4 py-3 text-right font-bold text-[#159B91]">{m.recommended_reorder_qty}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full font-bold ${
                          m.is_currently_out ? 'bg-red-100 text-red-700' : 'bg-emerald-50 text-emerald-700'
                        }`}>
                          {m.is_currently_out ? 'Active Stockout' : 'Restocked'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => navigate('/purchases', {
                            state: {
                              reorder: {
                                medicineId: m.medicine_id,
                                medicineName: m.medicine_name,
                                supplierId: m.preferred_supplier_id || '',
                                quantity: m.recommended_reorder_qty,
                              },
                            },
                          })}
                          className="px-3 py-1.5 rounded-lg btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white font-semibold inline-flex items-center gap-1"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" /> Reorder
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: EXPENSES */}
      {tab === 'expenses' && (
        <div className="space-y-5">
          <form onSubmit={addExpense} className="glass-panel rounded-2xl p-4 grid sm:grid-cols-6 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-[#52647A] mb-1">Category</label>
              <select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm">
                {['Rent', 'Electricity', 'Staff Salaries', 'Delivery', 'Maintenance', 'Software', 'Other'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#52647A] mb-1">Description *</label>
              <input required placeholder="e.g. Monthly Shop Rent" value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52647A] mb-1">Amount (₹) *</label>
              <input required type="number" step="0.01" min="0" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52647A] mb-1">Date</label>
              <input type="date" value={expForm.expense_date} onChange={(e) => setExpForm({ ...expForm, expense_date: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm" />
            </div>
            <button type="submit" className="py-2 px-4 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold inline-flex items-center justify-center gap-1">
              <Plus className="w-4 h-4" /> Add Expense
            </button>
          </form>

          <div className="glass-panel rounded-2xl overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#E7F4F4]/70 text-[#52647A] text-xs uppercase border-b border-[#DCE9EA]">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE9EA]">
                {expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="px-4 py-3 text-xs text-[#52647A]">{formatDate(ex.expense_date)}</td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-md bg-[#E7F4F4] border border-[#DCE9EA] text-[#52647A] text-xs font-semibold">{ex.category}</span></td>
                    <td className="px-4 py-3 font-medium text-[#111827]">{ex.title}</td>
                    <td className="px-4 py-3 text-right font-bold text-red-600">{formatINR(ex.amount)}</td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => deleteExpense(ex.id)} className="p-1.5 rounded-lg hover:bg-red-500/10 text-red-600">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Write-Off Modal */}
      {writeOffTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/40 backdrop-blur-xs p-4">
          <div className="bg-[#F7FBFB] border border-[#DCE9EA] rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE9EA] bg-white flex items-center justify-between">
              <h3 className="font-bold text-[#111827]">Write Off Batch {writeOffTarget.batch_number}</h3>
              <button onClick={() => setWriteOffTarget(null)} className="p-1.5 rounded-lg text-[#52647A]"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={submitWriteOff} className="p-5 space-y-3 text-sm">
              <p className="text-xs text-[#52647A]">
                Medicine: <strong className="text-[#111827]">{writeOffTarget.medicine_name}</strong> • Cost/unit: <strong>{formatINR(writeOffTarget.purchase_price)}</strong>
              </p>
              <div>
                <label className="block text-xs font-semibold text-[#52647A] mb-1">Quantity to Write Off (max {writeOffTarget.available_quantity})</label>
                <input type="number" min={1} max={writeOffTarget.available_quantity} required value={writeOffQty} onChange={(e) => setWriteOffQty(e.target.value)} className="w-full border rounded-xl px-3 py-2" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#52647A] mb-1">Supplier Recovery (₹)</label>
                  <input type="number" step="0.01" min={0} value={writeOffRecovery} onChange={(e) => setWriteOffRecovery(e.target.value)} className="w-full border rounded-xl px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52647A] mb-1">Recovery Status</label>
                  <select value={writeOffStatus} onChange={(e) => setWriteOffStatus(e.target.value)} className="w-full border rounded-xl px-3 py-2">
                    <option value="none">No Recovery</option>
                    <option value="pending_credit">Pending Credit</option>
                    <option value="recovered">Recovered</option>
                  </select>
                </div>
              </div>
              <input value={writeOffReason} onChange={(e) => setWriteOffReason(e.target.value)} placeholder="Reason" className="w-full border rounded-xl px-3 py-2" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setWriteOffTarget(null)} className="px-4 py-2 rounded-xl border border-[#DCE9EA] text-xs font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#159B91] text-white text-xs font-bold">Confirm Write-Off</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
