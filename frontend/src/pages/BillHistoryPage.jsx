import React, { useEffect, useState } from 'react';
import { Search, Eye, Download, RotateCcw, Calendar, X } from 'lucide-react';
import { api, formatINR, formatDate } from '../lib/api.js';
import { downloadInvoicePdf } from '../lib/pdf.js';
import InvoiceModal from '../components/InvoiceModal.jsx';

export default function BillHistoryPage() {
  const [sales, setSales] = useState([]);
  const [search, setSearch] = useState('');
  const [date, setDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [selectedSale, setSelectedSale] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnQtyMap, setReturnQtyMap] = useState({});
  const [error, setError] = useState('');

  async function load() {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (date) params.set('date', date);
    if (paymentMethod) params.set('paymentMethod', paymentMethod);
    const data = await api(`/sales?${params.toString()}`);
    setSales(data.sales || []);
  }

  useEffect(() => { load(); }, [search, date, paymentMethod]);

  async function viewInvoice(id) {
    const data = await api(`/sales/${id}`);
    setSelectedSale(data.sale);
  }

  async function downloadPdf(id) {
    const data = await api(`/sales/${id}`);
    downloadInvoicePdf(data.sale);
  }

  async function openReturn(id) {
    const data = await api(`/sales/${id}`);
    setReturnTarget(data.sale);
    const map = {};
    (data.sale.items || []).forEach((it) => {
      map[it.id] = it.quantity - it.returned_quantity;
    });
    setReturnQtyMap(map);
    setReturnReason('');
  }

  async function submitReturn(e) {
    e.preventDefault();
    setError('');
    try {
      const returnItems = Object.entries(returnQtyMap)
        .filter(([, qty]) => Number(qty) > 0)
        .map(([saleItemId, quantity]) => ({ saleItemId, quantity: Number(quantity) }));

      await api(`/sales/${returnTarget.id}/return`, {
        method: 'POST',
        body: { returnItems, reason: returnReason },
      });
      setReturnTarget(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-[#111827]">Bill History & Transaction Management</h2>
        <p className="text-xs text-[#52647A]">Search invoices, reprint or download PDFs, and process valid returns with automatic stock restoration.</p>
      </div>

      <div className="glass-panel rounded-2xl p-4 border border-[#DCE9EA] grid sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#52647A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice no, customer, phone..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border text-sm"
          />
        </div>
        <div className="relative">
          <Calendar className="w-4 h-4 text-[#52647A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl border text-sm"
          />
        </div>
        <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="border rounded-xl px-3 py-2 text-sm">
          <option value="">All Payment Methods</option>
          <option value="Cash">Cash</option>
          <option value="UPI">UPI</option>
          <option value="Card">Card</option>
          <option value="Credit">Credit</option>
        </select>
      </div>

      <div className="glass-panel rounded-2xl border border-[#DCE9EA] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#E7F4F4] text-[#52647A] text-xs uppercase border-b border-[#DCE9EA]">
              <tr>
                <th className="px-4 py-3">Invoice No</th>
                <th className="px-4 py-3">Date & Time</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Medicines</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Payment / Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3A3D45]/60">
              {sales.length === 0 ? (
                <tr><td colSpan={8} className="p-8 text-center text-[#52647A]">No bills match your filters.</td></tr>
              ) : (
                sales.map((s) => (
                  <tr key={s.id} className="hover:bg-[#DCE9EA]/40">
                    <td className="px-4 py-3 font-bold text-[#111827]">{s.invoice_number}</td>
                    <td className="px-4 py-3 text-xs text-[#52647A]">{formatDate(s.sale_date)}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#111827]">{s.customer_name}</div>
                      <div className="text-xs text-[#52647A]">{s.customer_phone || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#52647A] max-w-xs truncate">{s.medicines_summary || '—'}</td>
                    <td className="px-4 py-3 text-right text-[#52647A]">{s.total_quantity}</td>
                    <td className="px-4 py-3 text-right font-bold text-[#111827]">{formatINR(s.total_amount)}</td>
                    <td className="px-4 py-3 text-xs">
                      <span className="px-2 py-0.5 rounded-md bg-[#E7F4F4] border border-[#DCE9EA] text-[#52647A] font-semibold">{s.payment_method}</span>
                      <span className={`ml-1.5 px-2 py-0.5 rounded-md font-semibold capitalize ${
                        s.status === 'completed'
                          ? 'bg-emerald-500/15 text-[#159B91] border border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-700 border border-amber-500/30'
                      }`}>
                        {s.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button onClick={() => viewInvoice(s.id)} className="p-1.5 rounded-lg hover:bg-[#DCE9EA] text-[#52647A] hover:text-[#111827]" title="View / Reprint">
                          <Eye className="w-4 h-4" />
                        </button>
                        <button onClick={() => downloadPdf(s.id)} className="p-1.5 rounded-lg hover:bg-[#DCE9EA] text-[#52647A] hover:text-[#111827]" title="Download PDF">
                          <Download className="w-4 h-4" />
                        </button>
                        {s.status !== 'returned' && s.status !== 'cancelled' && (
                          <button onClick={() => openReturn(s.id)} className="p-1.5 rounded-lg hover:bg-amber-500/10 text-amber-700" title="Process Return">
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <InvoiceModal sale={selectedSale} onClose={() => setSelectedSale(null)} />

      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-[#DCE9EA] rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE9EA] flex items-center justify-between">
              <h3 className="font-bold text-[#111827]">Return / Cancel Items — {returnTarget.invoice_number}</h3>
              <button onClick={() => setReturnTarget(null)} className="p-1.5 rounded-lg text-[#52647A] hover:bg-[#DCE9EA]"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={submitReturn} className="p-5 space-y-4">
              {error && <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-xs">{error}</div>}
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {(returnTarget.items || []).map((it) => {
                  const maxRet = it.quantity - it.returned_quantity;
                  return (
                    <div key={it.id} className="flex items-center justify-between p-2.5 rounded-xl bg-[#E7F4F4] border border-[#DCE9EA] text-xs">
                      <div>
                        <p className="font-semibold text-[#111827]">{it.medicine_name}</p>
                        <p className="text-[#52647A]">Batch {it.batch_number} • Returnable: {maxRet}</p>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={maxRet}
                        value={returnQtyMap[it.id] ?? 0}
                        onChange={(e) => setReturnQtyMap({ ...returnQtyMap, [it.id]: Number(e.target.value) })}
                        className="w-16 border rounded-lg px-2 py-1 text-right"
                      />
                    </div>
                  );
                })}
              </div>
              <input
                required
                placeholder="Reason for return / cancellation *"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                className="w-full border rounded-xl px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReturnTarget(null)} className="px-4 py-2 rounded-xl border border-[#DCE9EA] text-[#111827] text-sm font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold">Confirm Return & Restore Stock</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
