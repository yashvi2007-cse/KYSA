import React, { useEffect, useState } from 'react';
import { Plus, Truck, IndianRupee, X } from 'lucide-react';
import { api, formatINR } from '../lib/api.js';

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [payTarget, setPayTarget] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [form, setForm] = useState({ name: '', contact_person: '', phone: '', email: '', gstin: '', dl_number: '', address: '', payment_terms: 'Net 30' });
  const [error, setError] = useState('');

  async function load() {
    const data = await api('/suppliers');
    setSuppliers(data.suppliers || []);
  }

  useEffect(() => { load(); }, []);

  async function handleAdd(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/suppliers', { method: 'POST', body: form });
      setShowAdd(false);
      setForm({ name: '', contact_person: '', phone: '', email: '', gstin: '', dl_number: '', address: '', payment_terms: 'Net 30' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePayment(e) {
    e.preventDefault();
    if (!payTarget) return;
    await api(`/suppliers/${payTarget.id}/payments`, { method: 'POST', body: { amount: Number(payAmount) } });
    setPayTarget(null);
    setPayAmount('');
    load();
  }

  const totalOutstanding = suppliers.reduce((s, x) => s + Number(x.outstanding_balance || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Wholesalers & Suppliers</h2>
          <p className="text-xs text-[#52647A]">
            {suppliers.length} suppliers • Total Outstanding Payables: <strong className="text-red-600">{formatINR(totalOutstanding)}</strong>
          </p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="px-4 py-2 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Add Supplier
        </button>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-sm">{error}</div>}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {suppliers.map((s) => (
          <div key={s.id} className="glass-panel rounded-2xl p-5 border border-[#DCE9EA] space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#DCE9EA] border border-[#DCE9EA] text-[#52647A] flex items-center justify-center">
                  <Truck className="w-6 h-6 text-[#159B91]" strokeWidth={2.5} />
                </div>
                <div>
                  <h3 className="font-bold text-[#111827] text-sm">{s.name}</h3>
                  <p className="text-xs text-[#52647A]">{s.contact_person || '—'} • {s.phone || '—'}</p>
                </div>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#E7F4F4] border border-[#DCE9EA] text-[#52647A] font-medium">{s.payment_terms}</span>
            </div>

            <div className="text-xs text-[#52647A] space-y-0.5">
              <p>GSTIN: <span className="text-[#52647A] font-medium">{s.gstin || '—'}</span></p>
              <p>Total Purchased: <span className="text-[#111827] font-medium">{formatINR(s.total_purchased)}</span> ({s.total_orders} orders)</p>
            </div>

            <div className="pt-3 border-t border-[#DCE9EA] flex items-center justify-between">
              <div>
                <p className="text-[11px] text-[#52647A]">Outstanding Balance</p>
                <p className={`font-bold text-sm ${Number(s.outstanding_balance) > 0 ? 'text-red-600' : 'text-[#159B91]'}`}>
                  {formatINR(s.outstanding_balance)}
                </p>
              </div>
              {Number(s.outstanding_balance) > 0 && (
                <button
                  onClick={() => { setPayTarget(s); setPayAmount(String(s.outstanding_balance)); }}
                  className="px-3 py-1.5 rounded-lg border border-[#DCE9EA] hover:bg-[#DCE9EA] text-[#111827] text-xs font-semibold inline-flex items-center gap-1"
                >
                  <IndianRupee className="w-3.5 h-3.5" /> Record Payment
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-[#DCE9EA] rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE9EA] flex items-center justify-between">
              <h3 className="font-bold text-[#111827]">Add Wholesaler / Supplier</h3>
              <button onClick={() => setShowAdd(false)} className="p-1.5 rounded-lg text-[#52647A] hover:bg-[#DCE9EA]"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleAdd} className="p-5 space-y-3">
              <input required placeholder="Supplier / Agency Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm" />
              <div className="grid grid-cols-2 gap-3">
                <input placeholder="Contact Person" value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} className="border rounded-xl px-3 py-2 text-sm" />
                <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="border rounded-xl px-3 py-2 text-sm" />
                <input placeholder="GSTIN" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} className="border rounded-xl px-3 py-2 text-sm uppercase" />
                <input placeholder="DL Number" value={form.dl_number} onChange={(e) => setForm({ ...form, dl_number: e.target.value })} className="border rounded-xl px-3 py-2 text-sm" />
              </div>
              <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-xl border border-[#DCE9EA] text-[#111827] text-sm font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#159B91] text-white text-sm font-bold">Save Supplier</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-[#DCE9EA] rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4">
            <h3 className="font-bold text-[#111827]">Pay {payTarget.name}</h3>
            <p className="text-xs text-[#52647A]">Outstanding: {formatINR(payTarget.outstanding_balance)}</p>
            <form onSubmit={handlePayment} className="space-y-3">
              <input type="number" step="0.01" required min="1" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-sm" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 rounded-xl border border-[#DCE9EA] text-[#111827] text-sm font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#159B91] text-white text-sm font-bold">Confirm Payment</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
