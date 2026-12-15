import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ScanBarcode, Search, Plus, Minus, Trash2, Receipt, User, AlertTriangle, CheckCircle2,
} from 'lucide-react';
import { api, formatINR } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import BarcodeScannerModal from '../components/BarcodeScannerModal.jsx';
import InvoiceModal from '../components/InvoiceModal.jsx';

export default function BillingPage() {
  const { settings } = useAuth();
  const [searchParams] = useSearchParams();
  const searchInputRef = useRef(null);

  const [medicines, setMedicines] = useState([]);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [billDiscountPercent, setBillDiscountPercent] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Cash');

  const [scannerOpen, setScannerOpen] = useState(searchParams.get('scan') === '1');

  useEffect(() => {
    if (searchParams.get('scan') === '1') {
      setScannerOpen(true);
    }
  }, [searchParams]);
  const [generatedSale, setGeneratedSale] = useState(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const paymentMethods = settings?.payment_methods
    ? (typeof settings.payment_methods === 'string' ? JSON.parse(settings.payment_methods) : settings.payment_methods)
    : ['Cash', 'UPI', 'Card', 'Credit'];

  useEffect(() => {
    api('/medicines').then((d) => setMedicines(d.medicines || []));
  }, []);

  useEffect(() => {
    const clean = customerPhone.trim();
    if (clean.length >= 10) {
      api(`/customers?search=${encodeURIComponent(clean)}`).then((d) => {
        const match = (d.customers || []).find((c) => c.phone === clean);
        if (match) setCustomerName(match.name);
      }).catch(() => {});
    }
  }, [customerPhone]);

  async function addMedicineToCart(med) {
    setError('');
    setWarning('');
    try {
      const detail = await api(`/medicines/${med.id}`);
      const today = new Date().toISOString().slice(0, 10);
      const allBatches = detail.batches || [];
      const eligible = allBatches.filter((b) => b.is_active && b.available_quantity > 0 && b.expiry_date > today);

      if (eligible.length === 0) {
        const hasExpired = allBatches.some((b) => b.available_quantity > 0 && b.expiry_date <= today);
        setWarning(
          hasExpired
            ? `BLOCKED: "${med.name}" only has expired batches in stock. Expired medicines cannot be sold.`
            : `"${med.name}" is currently out of stock.`
        );
        return;
      }

      const batch = eligible[0];
      setCart((prev) => {
        const existingIdx = prev.findIndex((c) => c.medicineId === med.id && c.batchId === batch.id);
        if (existingIdx >= 0) {
          const next = [...prev];
          if (next[existingIdx].quantity < batch.available_quantity) {
            next[existingIdx] = { ...next[existingIdx], quantity: next[existingIdx].quantity + 1 };
          } else {
            setWarning(`Max available quantity (${batch.available_quantity}) reached for batch ${batch.batch_number}.`);
          }
          return next;
        }
        return [
          ...prev,
          {
            medicineId: med.id,
            medicineName: med.name,
            batchId: batch.id,
            batchNumber: batch.batch_number,
            expiryDate: batch.expiry_date,
            maxQty: batch.available_quantity,
            eligibleBatches: eligible,
            quantity: 1,
            mrp: Number(batch.mrp),
            sellingPrice: Number(batch.selling_price),
            discountPercent: 0,
            gstPercent: Number(med.gst_percent),
          },
        ];
      });
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleBarcodeDetected(code) {
    setScannerOpen(false);
    setError('');
    setWarning('');
    try {
      const data = await api(`/medicines/barcode/${encodeURIComponent(code)}`);
      await addMedicineToCart(data.medicine);
    } catch {
      setWarning(`Barcode "${code}" not found in store inventory. Search manually below.`);
      setSearch(code);
    }
  }

  function switchCartBatch(idx, newBatchId) {
    setCart((prev) => {
      const next = [...prev];
      const item = next[idx];
      const b = item.eligibleBatches.find((x) => x.id === newBatchId);
      if (!b) return prev;
      next[idx] = {
        ...item,
        batchId: b.id,
        batchNumber: b.batch_number,
        expiryDate: b.expiry_date,
        maxQty: b.available_quantity,
        quantity: Math.min(item.quantity, b.available_quantity),
        mrp: Number(b.mrp),
        sellingPrice: Number(b.selling_price),
      };
      return next;
    });
  }

  function updateCartItem(idx, patch) {
    setCart((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  }

  function removeCartItem(idx) {
    setCart((prev) => prev.filter((_, i) => i !== idx));
  }

  const subtotal = cart.reduce((s, c) => s + c.sellingPrice * c.quantity, 0);
  const itemDiscounts = cart.reduce((s, c) => s + c.sellingPrice * c.quantity * (c.discountPercent / 100), 0);
  const afterItemDisc = subtotal - itemDiscounts;
  const billDiscAmt = afterItemDisc * (Math.max(0, Math.min(100, Number(billDiscountPercent) || 0)) / 100);
  const totalPayable = afterItemDisc - billDiscAmt;
  const estimatedGst = cart.reduce((s, c) => {
    const lineAfterItem = c.sellingPrice * c.quantity * (1 - c.discountPercent / 100);
    const lineNet = lineAfterItem * (1 - (Number(billDiscountPercent) || 0) / 100);
    return s + (c.gstPercent > 0 ? lineNet - lineNet / (1 + c.gstPercent / 100) : 0);
  }, 0);

  async function handleCheckout() {
    if (cart.length === 0) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await api('/sales', {
        method: 'POST',
        body: {
          customerName: customerName.trim() || 'Walk-in Customer',
          customerPhone: customerPhone.trim(),
          billDiscountPercent: Number(billDiscountPercent) || 0,
          paymentMethod,
          items: cart.map((c) => ({
            medicineId: c.medicineId,
            batchId: c.batchId,
            quantity: c.quantity,
            sellingPrice: c.sellingPrice,
            discountPercent: c.discountPercent,
            gstPercent: c.gstPercent,
          })),
        },
      });
      setGeneratedSale(res.sale);
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setBillDiscountPercent(0);
      api('/medicines').then((d) => setMedicines(d.medicines || []));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const q = search.trim().toLowerCase();
  const filteredMeds = (q
    ? medicines.filter((m) => `${m.name} ${m.brand_name} ${m.generic_name} ${m.barcode}`.toLowerCase().includes(q))
    : medicines
  ).slice(0, 24);

  return (
    <div className="grid lg:grid-cols-12 gap-5 items-start">
      {/* Left: Medicine Search & Quick Pick */}
      <div className="lg:col-span-5 space-y-4">
        <div className="glass-panel rounded-2xl p-4 border border-[#DCE9EA] space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#52647A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && search.trim()) {
                    const exactBarcode = medicines.find((m) => m.barcode && m.barcode === search.trim());
                    if (exactBarcode) {
                      e.preventDefault();
                      addMedicineToCart(exactBarcode);
                      setSearch('');
                    }
                  }
                }}
                placeholder="Search medicine or scan USB barcode..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#DCE9EA] text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-transparent border border-[#DCE9EA] hover:border-[#A5A7AE] hover:bg-[#DCE9EA] text-[#111827] text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <ScanBarcode className="w-5 h-5 text-[#159B91]" strokeWidth={2.5} /> Scan
            </button>
          </div>

          {warning && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{warning}</span>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-2.5 max-h-[60vh] overflow-y-auto pr-1">
            {filteredMeds.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => addMedicineToCart(m)}
                className="text-left p-3 rounded-xl bg-[#E7F4F4] border border-[#DCE9EA] hover:border-[#DCE9EA] hover:bg-[#DCE9EA] transition-all"
              >
                <div className="font-semibold text-sm text-[#111827] truncate">{m.name}</div>
                <div className="text-[11px] text-[#52647A] truncate">{m.generic_name || m.category}</div>
                <div className="flex items-center justify-between mt-2 text-xs">
                  <span className={`font-semibold ${m.total_quantity > 0 ? 'text-[#159B91]' : 'text-red-600'}`}>
                    {m.total_quantity > 0 ? `${m.total_quantity} in stock` : 'Out of stock'}
                  </span>
                  {m.rack_location && <span className="text-[#52647A]">Rack {m.rack_location}</span>}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right: POS Cart & Checkout */}
      <div className="lg:col-span-7 glass-panel rounded-2xl border border-[#DCE9EA] overflow-hidden">
        <div className="p-4 border-b border-[#DCE9EA] flex flex-wrap items-center justify-between gap-3 bg-[#E7F4F4]">
          <div className="flex items-center gap-2">
            <Receipt className="w-6 h-6 text-[#159B91]" strokeWidth={2.5} />
            <h2 className="font-bold text-[#111827]">Current Bill ({cart.length} items)</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <User className="w-3.5 h-3.5 text-[#52647A] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Customer Phone"
                className="pl-8 pr-2.5 py-1.5 rounded-xl border border-[#DCE9EA] text-xs w-36"
              />
            </div>
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Customer Name (Optional)"
              className="px-2.5 py-1.5 rounded-xl border border-[#DCE9EA] text-xs w-44"
            />
          </div>
        </div>

        {error && <div className="m-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-sm">{error}</div>}

        <div className="p-4 space-y-2.5 max-h-[42vh] overflow-y-auto">
          {cart.length === 0 ? (
            <div className="text-center py-12 text-[#52647A] text-sm">
              Search or scan a medicine barcode to add items to the bill.
            </div>
          ) : (
            cart.map((item, idx) => {
              const lineTotal = item.sellingPrice * item.quantity * (1 - item.discountPercent / 100);
              return (
                <div key={`${item.medicineId}-${item.batchId}`} className="p-3 rounded-xl border border-[#DCE9EA] bg-[#E7F4F4] space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-[#111827]">{item.medicineName}</div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#52647A] mt-0.5">
                        <select
                          value={item.batchId}
                          onChange={(e) => switchCartBatch(idx, e.target.value)}
                          className="border border-[#DCE9EA] rounded-lg px-1.5 py-0.5 text-xs"
                        >
                          {item.eligibleBatches.map((b) => (
                            <option key={b.id} value={b.id}>
                              Batch {b.batch_number} (Exp {b.expiry_date}, Qty {b.available_quantity})
                            </option>
                          ))}
                        </select>
                        <span>MRP: {formatINR(item.mrp)}</span>
                        <span>GST: {item.gstPercent}%</span>
                      </div>
                    </div>
                    <button onClick={() => removeCartItem(idx)} className="p-1 text-red-600 hover:bg-red-500/10 rounded-lg">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="inline-flex items-center border border-[#DCE9EA] rounded-xl bg-white">
                      <button
                        type="button"
                        onClick={() => updateCartItem(idx, { quantity: Math.max(1, item.quantity - 1) })}
                        className="p-1.5 hover:bg-[#DCE9EA] rounded-l-xl text-[#52647A]"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={item.maxQty}
                        value={item.quantity}
                        onChange={(e) => updateCartItem(idx, { quantity: Math.max(1, Math.min(item.maxQty, Number(e.target.value) || 1)) })}
                        className="w-12 text-center text-xs font-bold bg-transparent border-none"
                      />
                      <button
                        type="button"
                        onClick={() => updateCartItem(idx, { quantity: Math.min(item.maxQty, item.quantity + 1) })}
                        className="p-1.5 hover:bg-[#DCE9EA] rounded-r-xl text-[#52647A]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      <label className="text-[#52647A]">Rate ₹</label>
                      <input
                        type="number"
                        step="0.01"
                        value={item.sellingPrice}
                        onChange={(e) => updateCartItem(idx, { sellingPrice: Math.max(0, Number(e.target.value)) })}
                        className="w-20 border rounded-lg px-2 py-1 text-right"
                      />
                      <label className="text-[#52647A]">Disc%</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={item.discountPercent}
                        onChange={(e) => updateCartItem(idx, { discountPercent: Math.max(0, Math.min(100, Number(e.target.value))) })}
                        className="w-14 border rounded-lg px-2 py-1 text-right"
                      />
                    </div>

                    <div className="font-bold text-sm text-[#111827]">{formatINR(lineTotal)}</div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="p-4 border-t border-[#DCE9EA] bg-[#E7F4F4] space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#52647A] mb-1">Payment Method</label>
              <div className="flex flex-wrap gap-1.5">
                {paymentMethods.map((pm) => (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => setPaymentMethod(pm)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                      paymentMethod === pm
                        ? 'bg-[#159B91] text-white border-[#159B91]'
                        : 'bg-transparent text-[#52647A] border-[#DCE9EA] hover:border-[#DCE9EA]'
                    }`}
                  >
                    {pm}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#52647A] mb-1">Overall Bill Discount (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                value={billDiscountPercent}
                onChange={(e) => setBillDiscountPercent(e.target.value)}
                className="w-full border rounded-xl px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[#DCE9EA] space-y-1 text-xs">
            <div className="flex justify-between text-[#52647A]">
              <span>Subtotal</span><span>{formatINR(subtotal)}</span>
            </div>
            <div className="flex justify-between text-[#159B91]">
              <span>Total Discounts</span><span>-{formatINR(itemDiscounts + billDiscAmt)}</span>
            </div>
            <div className="flex justify-between text-[#52647A]">
              <span>GST Included (CGST + SGST)</span><span>{formatINR(estimatedGst)}</span>
            </div>
            <div className="flex justify-between text-lg font-bold text-[#111827] pt-1">
              <span>Payable Amount</span><span>{formatINR(totalPayable)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={cart.length === 0 || submitting}
            onClick={handleCheckout}
            className="w-full py-3.5 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white font-bold text-base inline-flex items-center justify-center gap-2 disabled:opacity-40 transition-colors"
          >
            <CheckCircle2 className="w-5 h-5" />
            {submitting ? 'Generating Invoice...' : `Generate Bill & Print (${formatINR(totalPayable)})`}
          </button>
        </div>
      </div>

      <BarcodeScannerModal open={scannerOpen} onClose={() => setScannerOpen(false)} onDetected={handleBarcodeDetected} />
      <InvoiceModal sale={generatedSale} onClose={() => setGeneratedSale(null)} />
    </div>
  );
}
