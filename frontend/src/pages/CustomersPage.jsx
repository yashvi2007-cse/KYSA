import React, { useEffect, useState } from 'react';
import { Search, Plus, X, IndianRupee, Users } from 'lucide-react';
import { api, formatINR, formatDate } from '../lib/api.js';

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', address: '' });

  async function load() {
    const data = await api(`/customers?search=${encodeURIComponent(search)}`);
    setCustomers(data.customers || []);
  }

  useEffect(() => { load(); }, [search]);

  async function openCustomer(id) {
    const data = await api(`/customers/${id}`);
    setDetail(data);
  }

  async function handleAdd(e) {
    e.preventDefault();
    await api('/customers', { method: 'POST', body: form });
    setShowAdd(false);
    setForm({ name: '', phone: '', email: '', address: '' });
    load();
  }

  async function settleBalance(cust) {
    const amt = window.prompt(`Enter amount received from ${cust.name} (Outstanding: ${cust.outstanding_balance}):`, String(cust.outstanding_balance));
    if (!amt || Number(amt) <= 0) return;
    await api(`/customers/${cust.id}/settle`, { method: 'POST', body: { amount: Number(amt) } });
    load();
    if (detail?.customer?.id === cust.id) openCustomer(cust.id);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#159B91]/12 border border-[#159B91]/25 flex items-center justify-center text-[#159B91]">
            <Users className="w-6 h-6" strokeWidth={2.5} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#111827]">Customer Directory ({customers.length})</h2>
            <p className="text-xs text-[#52647A]">Retrieve customer purchase history by phone number and track credit balances.</p>
          </div>
        </div>
        <button onClick={() => setShowAdd(true)} className="px-4 py-2.5 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold inline-flex items-center gap-1.5 shadow-sm">
          <Plus className="w-5 h-5" strokeWidth={2.5} /> Add Customer
        </button>
      </div>

      <div className="glass-panel rounded-2xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#159B91] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer name, phone, or email..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border text-sm"
          />
        </div>
      </div>

      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#E7F4F4]/70 text-[#52647A] text-xs uppercase border-b border-[#DCE9EA]">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3 text-right">Bills</th>
                <th className="px-4 py-3 text-right">Total Spent</th>
                <th className="px-4 py-3 text-right">Outstanding</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE9EA]">
              {customers.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-[#52647A]">No customers found.</td></tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="hover:bg-white/60 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#111827]">{c.name}</div>
                      {(c.address || c.email) && (
                        <div className="text-xs text-[#52647A]">{[c.address, c.email].filter(Boolean).join(' • ')}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#52647A] font-medium">{c.phone}</td>
                    <td className="px-4 py-3 text-right text-[#52647A]">{c.total_bills || 0}</td>
                    <td className="px-4 py-3 text-right font-bold text-[#111827]">{formatINR(c.total_spent)}</td>
                    <td className="px-4 py-3 text-right">
                      <span className={Number(c.outstanding_balance) > 0 ? 'text-red-600 font-bold' : 'text-[#52647A]'}>
                        {formatINR(c.outstanding_balance)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button onClick={() => openCustomer(c.id)} className="text-xs px-3 py-1.5 rounded-lg border border-[#DCE9EA] bg-white hover:border-[#159B91] text-[#111827] font-semibold">
                        History
                      </button>
                      {Number(c.outstanding_balance) > 0 && (
                        <button onClick={() => settleBalance(c)} className="text-xs px-3 py-1.5 rounded-lg bg-[#159B91] text-white font-semibold inline-flex items-center gap-1">
                          <IndianRupee className="w-3.5 h-3.5" /> Settle
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white/95 backdrop-blur-xl border border-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE9EA] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-[#111827]">{detail.customer.name} ({detail.customer.phone})</h3>
                <p className="text-xs text-[#52647A]">Total Spent: {formatINR(detail.customer.total_spent)}</p>
              </div>
              <button onClick={() => setDetail(null)} className="p-1.5 rounded-lg text-[#52647A] hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-2.5">
              {(detail.invoices || []).length === 0 ? (
                <p className="text-sm text-[#52647A] text-center py-8">No invoices yet.</p>
              ) : (
                detail.invoices.map((inv) => (
                  <div key={inv.id} className="p-3 rounded-xl bg-[#F7FBFB] border border-[#DCE9EA] flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-[#159B91]">{inv.invoice_number}</span>
                      <span className="ml-2 text-[#52647A]">{formatDate(inv.sale_date)}</span>
                      <p className="text-[#52647A] mt-0.5">{inv.items_summary}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-sm text-[#111827]">{formatINR(inv.total_amount)}</p>
                      <p className="text-[#52647A]">{inv.payment_method}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white/95 backdrop-blur-xl border border-white rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-3">
            <h3 className="font-bold text-[#111827]">Add Customer</h3>
            <form onSubmit={handleAdd} className="space-y-3">
              <input required placeholder="Customer Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm" />
              <input required placeholder="Phone Number *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm" />
              <input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm" />
              <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-xl border border-[#DCE9EA] text-[#111827] text-sm font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#159B91] text-white text-sm font-bold">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
