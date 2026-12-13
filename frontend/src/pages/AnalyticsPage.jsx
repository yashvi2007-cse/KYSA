import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from 'recharts';
import { Download, Plus, Trash2 } from 'lucide-react';
import { api, formatINR } from '../lib/api.js';
import { downloadReportPdf, downloadReportCsv } from '../lib/pdf.js';

export default function AnalyticsPage() {
  const today = new Date().toISOString().slice(0, 10);
  const thirtyAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

  const [tab, setTab] = useState('pnl');
  const [fromDate, setFromDate] = useState(thirtyAgo);
  const [toDate, setToDate] = useState(today);
  const [pnl, setPnl] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [expForm, setExpForm] = useState({ category: 'Rent', title: '', amount: '', expense_date: today, payment_method: 'Cash', notes: '' });

  async function load() {
    const [pnlData, expData] = await Promise.all([
      api(`/analytics/profit-loss?fromDate=${fromDate}&toDate=${toDate}`),
      api(`/expenses?fromDate=${fromDate}&toDate=${toDate}`),
    ]);
    setPnl(pnlData);
    setExpenses(expData.expenses || []);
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

  async function exportPnl(type) {
    const rep = await api(`/reports/profit-loss?fromDate=${fromDate}&toDate=${toDate}`);
    if (type === 'pdf') downloadReportPdf(rep);
    else downloadReportCsv(rep);
  }

  const s = pnl?.summary || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Profit & Loss Analytics & Expenses</h2>
          <p className="text-xs text-[#52647A]">True batch-wise COGS accounting: Gross Profit = Revenue − COGS; Net Profit = Gross Profit − Operating Expenses.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#E7F4F4] border border-[#DCE9EA] p-1 text-xs font-semibold">
            <button onClick={() => setTab('pnl')} className={`px-3.5 py-1.5 rounded-lg ${tab === 'pnl' ? 'bg-[#DCE9EA] text-[#111827]' : 'text-[#52647A] hover:text-[#52647A]'}`}>
              Profit & Loss
            </button>
            <button onClick={() => setTab('expenses')} className={`px-3.5 py-1.5 rounded-lg ${tab === 'expenses' ? 'bg-[#DCE9EA] text-[#111827]' : 'text-[#52647A] hover:text-[#52647A]'}`}>
              Operating Expenses ({expenses.length})
            </button>
          </div>
          <button onClick={() => exportPnl('pdf')} className="px-3 py-2 rounded-xl bg-[#159B91] hover:bg-[#20A99D] text-white text-xs font-semibold inline-flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
          <button onClick={() => exportPnl('csv')} className="px-3 py-2 rounded-xl border border-[#DCE9EA] hover:bg-[#DCE9EA] text-[#111827] text-xs font-semibold inline-flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-4 border border-[#DCE9EA] flex flex-wrap items-center gap-3 text-sm">
        <span className="text-xs font-semibold text-[#52647A]">Date Range:</span>
        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="border rounded-xl px-3 py-1.5 text-sm" />
        <span className="text-[#52647A]">to</span>
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="border rounded-xl px-3 py-1.5 text-sm" />
      </div>

      {tab === 'pnl' ? (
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
              <div key={c.label} className="glass-panel rounded-2xl p-4 border border-[#DCE9EA]">
                <p className="text-[11px] font-medium text-[#52647A]">{c.label}</p>
                <p className={`text-lg font-bold mt-1 ${c.cls}`}>{c.val}</p>
                {c.sub && <p className="text-[11px] text-[#52647A]">{c.sub}</p>}
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="glass-panel rounded-2xl p-5 border border-[#DCE9EA]">
              <h3 className="font-bold text-[#111827] mb-3">Revenue vs COGS vs Gross Profit</h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={pnl?.dailyTrend || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE9EA" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#A5A7AE' }} stroke="#DCE9EA" />
                    <YAxis tick={{ fontSize: 10, fill: '#A5A7AE' }} stroke="#DCE9EA" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#202228', borderColor: '#3A3D45', color: '#F5F5F5', borderRadius: '12px' }}
                      formatter={(v) => formatINR(v)}
                    />
                    <Legend />
                    <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#20A99D" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="cogs" name="COGS" stroke="#777B84" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="gross_profit" name="Gross Profit" stroke="#159B91" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5 border border-[#DCE9EA]">
              <h3 className="font-bold text-[#111827] mb-3">Most Profitable Medicines</h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(pnl?.medicineProfitability || []).slice(0, 8)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE9EA" />
                    <XAxis type="number" tick={{ fontSize: 10, fill: '#A5A7AE' }} stroke="#DCE9EA" />
                    <YAxis dataKey="medicine_name" type="category" width={120} tick={{ fontSize: 10, fill: '#A5A7AE' }} stroke="#DCE9EA" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#202228', borderColor: '#3A3D45', color: '#F5F5F5', borderRadius: '12px' }}
                      formatter={(v) => formatINR(v)}
                    />
                    <Bar dataKey="profit" name="Gross Profit (₹)" fill="#159B91" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="glass-panel rounded-2xl border border-[#DCE9EA] overflow-hidden">
            <div className="px-5 py-3 border-b border-[#DCE9EA] bg-[#E7F4F4] font-bold text-sm text-[#111827]">Medicine-Wise Profitability</div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#E7F4F4] text-[#52647A] text-xs uppercase border-b border-[#DCE9EA]">
                  <tr>
                    <th className="px-4 py-2.5">Medicine</th>
                    <th className="px-4 py-2.5 text-right">Units Sold</th>
                    <th className="px-4 py-2.5 text-right">Revenue</th>
                    <th className="px-4 py-2.5 text-right">COGS</th>
                    <th className="px-4 py-2.5 text-right">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#3A3D45]/60">
                  {(pnl?.medicineProfitability || []).map((m) => (
                    <tr key={m.medicine_id} className="hover:bg-[#DCE9EA]/40">
                      <td className="px-4 py-2.5 font-medium text-[#111827]">{m.medicine_name}</td>
                      <td className="px-4 py-2.5 text-right text-[#52647A]">{m.units_sold}</td>
                      <td className="px-4 py-2.5 text-right text-[#111827]">{formatINR(m.revenue)}</td>
                      <td className="px-4 py-2.5 text-right text-[#52647A]">{formatINR(m.cogs)}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-[#159B91]">{formatINR(m.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="space-y-5">
          <form onSubmit={addExpense} className="glass-panel rounded-2xl p-4 border border-[#DCE9EA] grid sm:grid-cols-6 gap-3 items-end">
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
            <button type="submit" className="py-2 px-4 rounded-xl bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold inline-flex items-center justify-center gap-1">
              <Plus className="w-4 h-4" /> Add Expense
            </button>
          </form>

          <div className="glass-panel rounded-2xl border border-[#DCE9EA] overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#E7F4F4] text-[#52647A] text-xs uppercase border-b border-[#DCE9EA]">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3A3D45]/60">
                {expenses.map((ex) => (
                  <tr key={ex.id} className="hover:bg-[#DCE9EA]/40">
                    <td className="px-4 py-3 text-xs text-[#52647A]">{ex.expense_date}</td>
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
    </div>
  );
}
