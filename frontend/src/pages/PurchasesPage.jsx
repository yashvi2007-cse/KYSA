import React, { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Plus, CheckCircle2, Upload, X, Trash2 } from 'lucide-react';
import { api, formatINR, formatDate } from '../lib/api.js';

export default function PurchasesPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const reorderPrefill = location.state?.reorder || null;

  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [showNew, setShowNew] = useState(Boolean(reorderPrefill) || searchParams.get('new') === '1');
  const [error, setError] = useState('');

  const [poForm, setPoForm] = useState({
    supplierId: reorderPrefill?.supplierId || '',
    invoiceNumber: '',
    purchaseDate: new Date().toISOString().slice(0, 10),
    status: 'received',
    paidAmount: 0,
    invoiceFileUrl: '',
    notes: '',
    items: reorderPrefill
      ? [{
          medicineId: reorderPrefill.medicineId,
          batchNumber: '',
          expiryDate: '',
          quantity: reorderPrefill.quantity || 20,
          purchaseRate: reorderPrefill.purchaseRate || 0,
          sellingPrice: reorderPrefill.sellingPrice || 0,
          mrp: reorderPrefill.mrp || 0,
          gstPercent: reorderPrefill.gstPercent || 12,
          discountPercent: 0,
        }]
      : [{ medicineId: '', batchNumber: '', expiryDate: '', quantity: 10, purchaseRate: 0, sellingPrice: 0, mrp: 0, gstPercent: 12, discountPercent: 0 }],
  });

  async function loadAll() {
    const [poRes, supRes, medRes] = await Promise.all([
      api('/purchases'),
      api('/suppliers'),
      api('/medicines'),
    ]);
    setOrders(poRes.orders || []);
    setSuppliers(supRes.suppliers || []);
    setMedicines(medRes.medicines || []);
  }

  useEffect(() => { loadAll(); }, []);

  function updateItem(idx, key, val) {
    setPoForm((prev) => {
      const items = [...prev.items];
      items[idx] = { ...items[idx], [key]: val };
      if (key === 'medicineId') {
        const med = medicines.find((m) => m.id === val);
        if (med) items[idx].gstPercent = med.gst_percent;
      }
      return { ...prev, items };
    });
  }

  async function handleInvoiceUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('invoice', file);
    const res = await api('/purchases/upload-invoice', { method: 'POST', body: fd, isFormData: true });
    setPoForm((p) => ({ ...p, invoiceFileUrl: res.fileUrl }));
  }

  async function handleCreatePO(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/purchases', { method: 'POST', body: poForm });
      setShowNew(false);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleReceivePO(id) {
    await api(`/purchases/${id}/receive`, { method: 'POST' });
    loadAll();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Wholesale Purchases & Stock Inward</h2>
          <p className="text-xs text-[#52647A]">Confirming a purchase automatically updates batch-wise inventory and supplier balances.</p>
        </div>
        <button
          onClick={() => setShowNew(true)}
          className="px-4 py-2 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> New Purchase Entry
        </button>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-sm">{error}</div>}

      <div className="glass-panel rounded-2xl border border-[#DCE9EA] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#E7F4F4] text-[#52647A] text-xs uppercase border-b border-[#DCE9EA]">
              <tr>
                <th className="px-4 py-3">Order No</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Supplier Inv</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3A3D45]/60">
              {orders.length === 0 ? (
                <tr><td colSpan={8} className="p-8 text-center text-[#52647A]">No purchase orders recorded yet.</td></tr>
              ) : (
                orders.map((po) => (
                  <tr key={po.id} className="hover:bg-[#DCE9EA]/40">
                    <td className="px-4 py-3 font-semibold text-[#111827]">{po.order_number}</td>
                    <td className="px-4 py-3 text-xs text-[#52647A]">{formatDate(po.purchase_date)}</td>
                    <td className="px-4 py-3 text-[#111827]">{po.supplier_name}</td>
                    <td className="px-4 py-3 text-xs text-[#52647A]">
                      {po.invoice_number || '—'}
                      {po.invoice_file_url && (
                        <a href={po.invoice_file_url} target="_blank" rel="noreferrer" className="ml-2 text-[#111827] underline">View</a>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-[#111827]">{formatINR(po.total_amount)}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-md text-xs font-semibold capitalize ${
                        po.payment_status === 'paid'
                          ? 'bg-emerald-500/15 text-[#159B91] border border-emerald-500/30'
                          : po.payment_status === 'partial'
                            ? 'bg-amber-500/15 text-amber-700 border border-amber-500/30'
                            : 'bg-red-500/15 text-red-600 border border-red-500/30'
                      }`}>
                        {po.payment_status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-md text-xs font-semibold capitalize bg-[#DCE9EA] text-[#52647A] border border-[#DCE9EA]">
                        {po.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {po.status !== 'received' && po.status !== 'cancelled' && (
                        <button
                          onClick={() => handleReceivePO(po.id)}
                          className="px-3 py-1.5 rounded-lg btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Confirm & Receive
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

      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <div className="bg-white border border-[#DCE9EA] rounded-2xl shadow-2xl w-full max-w-5xl my-8 overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE9EA] flex items-center justify-between">
              <h3 className="font-bold text-[#111827]">
                {reorderPrefill ? `Reorder: ${reorderPrefill.medicineName}` : 'Record Wholesale Purchase / Purchase Order'}
              </h3>
              <button onClick={() => setShowNew(false)} className="p-1.5 rounded-lg text-[#52647A] hover:bg-[#DCE9EA]"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleCreatePO} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Supplier *</label>
                  <select required value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm">
                    <option value="">Select Supplier</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Supplier Invoice No</label>
                  <input value={poForm.invoiceNumber} onChange={(e) => setPoForm({ ...poForm, invoiceNumber: e.target.value })} placeholder="INV-1234" className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Purchase Date</label>
                  <input type="date" value={poForm.purchaseDate} onChange={(e) => setPoForm({ ...poForm, purchaseDate: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Order Action</label>
                  <select value={poForm.status} onChange={(e) => setPoForm({ ...poForm, status: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm">
                    <option value="received">Receive Stock Now</option>
                    <option value="ordered">Save as Purchase Order</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase text-[#52647A]">Medicines & Batches</h4>
                  <button
                    type="button"
                    onClick={() => setPoForm((p) => ({
                      ...p,
                      items: [...p.items, { medicineId: '', batchNumber: '', expiryDate: '', quantity: 10, purchaseRate: 0, sellingPrice: 0, mrp: 0, gstPercent: 12, discountPercent: 0 }],
                    }))}
                    className="text-xs px-3 py-1.5 rounded-lg border border-[#DCE9EA] text-[#111827] hover:bg-[#DCE9EA] font-semibold"
                  >
                    + Add Row
                  </button>
                </div>

                {poForm.items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-2 sm:grid-cols-9 gap-2 p-2.5 rounded-xl bg-[#E7F4F4] border border-[#DCE9EA] items-center">
                    <select required value={item.medicineId} onChange={(e) => updateItem(idx, 'medicineId', e.target.value)} className="col-span-2 border rounded-lg px-2 py-1.5 text-xs">
                      <option value="">Select Medicine *</option>
                      {medicines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    <input required placeholder="Batch *" value={item.batchNumber} onChange={(e) => updateItem(idx, 'batchNumber', e.target.value)} className="border rounded-lg px-2 py-1.5 text-xs" />
                    <input required type="date" title="Expiry Date" value={item.expiryDate} onChange={(e) => updateItem(idx, 'expiryDate', e.target.value)} className="border rounded-lg px-2 py-1.5 text-xs" />
                    <input required type="number" min="1" placeholder="Qty" value={item.quantity} onChange={(e) => updateItem(idx, 'quantity', Number(e.target.value))} className="border rounded-lg px-2 py-1.5 text-xs" />
                    <input required type="number" step="0.01" placeholder="Buy ₹" value={item.purchaseRate} onChange={(e) => updateItem(idx, 'purchaseRate', Number(e.target.value))} className="border rounded-lg px-2 py-1.5 text-xs" />
                    <input required type="number" step="0.01" placeholder="Sell ₹" value={item.sellingPrice} onChange={(e) => updateItem(idx, 'sellingPrice', Number(e.target.value))} className="border rounded-lg px-2 py-1.5 text-xs" />
                    <input required type="number" step="0.01" placeholder="MRP ₹" value={item.mrp} onChange={(e) => updateItem(idx, 'mrp', Number(e.target.value))} className="border rounded-lg px-2 py-1.5 text-xs" />
                    <div className="flex items-center gap-1">
                      <input type="number" placeholder="GST%" value={item.gstPercent} onChange={(e) => updateItem(idx, 'gstPercent', Number(e.target.value))} className="w-full border rounded-lg px-2 py-1.5 text-xs" />
                      {poForm.items.length > 1 && (
                        <button type="button" onClick={() => setPoForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))} className="p-1 text-red-600">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-[#DCE9EA]">
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Amount Paid Now (₹)</label>
                  <input type="number" step="0.01" min="0" value={poForm.paidAmount} onChange={(e) => setPoForm({ ...poForm, paidAmount: Number(e.target.value) })} className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Upload Supplier Invoice (PDF/Image)</label>
                  <label className="flex items-center gap-2 border border-dashed border-[#DCE9EA] rounded-xl px-3 py-2 text-xs text-[#52647A] cursor-pointer hover:bg-[#DCE9EA]">
                    <Upload className="w-4 h-4 text-[#111827]" />
                    <span>{poForm.invoiceFileUrl ? 'Invoice uploaded' : 'Choose file...'}</span>
                    <input type="file" accept=".pdf,image/*" onChange={handleInvoiceUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 rounded-xl border border-[#DCE9EA] text-[#111827] text-sm font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold">
                  {poForm.status === 'received' ? 'Confirm Purchase & Update Stock' : 'Save Purchase Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
