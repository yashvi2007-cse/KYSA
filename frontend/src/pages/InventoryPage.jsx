import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search, Plus, Package, AlertTriangle, RefreshCw, Trash2, Edit3, Eye, X, ShoppingBag,
} from 'lucide-react';
import { api, formatINR } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function InventoryPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(searchParams.get('filter') === 'low' ? 'alerts' : 'catalog');

  const [medicines, setMedicines] = useState([]);
  const [categories, setCategories] = useState([]);
  const [manufacturers, setManufacturers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [lowStockAlerts, setLowStockAlerts] = useState([]);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [stockFilter, setStockFilter] = useState(searchParams.get('filter') || '');
  const [loading, setLoading] = useState(true);

  const [showAddModal, setShowAddModal] = useState(searchParams.get('add') === '1');
  const [editingMed, setEditingMed] = useState(null);
  const [detailData, setDetailData] = useState(null);
  const [newBatch, setNewBatch] = useState({ batch_number: '', mfg_date: '', expiry_date: '', purchase_price: '', selling_price: '', mrp: '', available_quantity: '' });
  const [error, setError] = useState('');

  const emptyMed = {
    name: '', brand_name: '', generic_name: '', composition: '', manufacturer: '',
    salt_name: '', category: 'Tablet', barcode: '', hsn_code: '3004',
    gst_percent: 12, min_stock_threshold: 20, rack_location: '', preferred_supplier_id: '',
    batch_number: '', mfg_date: '', expiry_date: '', purchase_price: '', selling_price: '', mrp: '', available_quantity: '',
  };
  const [medForm, setMedForm] = useState(emptyMed);

  async function loadAll() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (category) params.set('category', category);
      if (manufacturer) params.set('manufacturer', manufacturer);
      if (stockFilter) params.set('stockFilter', stockFilter);

      const [inv, sup, alerts] = await Promise.all([
        api(`/medicines?${params.toString()}`),
        api('/suppliers'),
        api('/medicines/alerts/low-stock'),
      ]);
      setMedicines(inv.medicines || []);
      setCategories(inv.categories || []);
      setManufacturers(inv.manufacturers || []);
      setSuppliers(sup.suppliers || []);
      setLowStockAlerts(alerts.alerts || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [search, category, manufacturer, stockFilter]);

  async function openDetails(id) {
    const data = await api(`/medicines/${id}`);
    setDetailData(data);
  }

  async function handleSaveMedicine(e) {
    e.preventDefault();
    setError('');
    try {
      if (editingMed) {
        await api(`/medicines/${editingMed.id}`, { method: 'PUT', body: medForm });
      } else {
        const payload = {
          ...medForm,
          initialBatch: medForm.batch_number && medForm.expiry_date ? {
            batch_number: medForm.batch_number,
            mfg_date: medForm.mfg_date || null,
            expiry_date: medForm.expiry_date,
            purchase_price: medForm.purchase_price,
            selling_price: medForm.selling_price,
            mrp: medForm.mrp,
            available_quantity: medForm.available_quantity,
          } : null,
        };
        await api('/medicines', { method: 'POST', body: payload });
      }
      setShowAddModal(false);
      setEditingMed(null);
      setMedForm(emptyMed);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(med) {
    if (!window.confirm(`Archive "${med.name}" from active inventory? This action is recorded in the audit log.`)) return;
    try {
      await api(`/medicines/${med.id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAddBatch(e) {
    e.preventDefault();
    if (!detailData) return;
    try {
      await api(`/medicines/${detailData.medicine.id}/batches`, { method: 'POST', body: newBatch });
      setNewBatch({ batch_number: '', mfg_date: '', expiry_date: '', purchase_price: '', selling_price: '', mrp: '', available_quantity: '' });
      openDetails(detailData.medicine.id);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function handleReorder(alertItem) {
    navigate('/purchases', {
      state: {
        reorder: {
          medicineId: alertItem.id,
          medicineName: alertItem.name,
          supplierId: alertItem.last_supplier_id || '',
          purchaseRate: alertItem.last_purchase_price || 0,
          sellingPrice: alertItem.last_selling_price || 0,
          mrp: alertItem.last_mrp || 0,
          quantity: alertItem.suggested_reorder_qty || 20,
          gstPercent: alertItem.gst_percent || 12,
        },
      },
    });
  }

  const totalInventoryValue = medicines.reduce((s, m) => s + Number(m.stock_value || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Medicine Inventory & Batches</h2>
          <p className="text-xs text-[#52647A]">
            {medicines.length} medicines • Total Stock Value: <strong className="text-[#111827]">{formatINR(totalInventoryValue)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#E7F4F4] border border-[#DCE9EA] p-1 text-xs font-semibold">
            <button
              onClick={() => setTab('catalog')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors ${tab === 'catalog' ? 'bg-[#DCE9EA] text-[#111827]' : 'text-[#52647A] hover:text-[#52647A]'}`}
            >
              All Medicines
            </button>
            <button
              onClick={() => setTab('alerts')}
              className={`px-3.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${tab === 'alerts' ? 'bg-[#DCE9EA] text-amber-700' : 'text-[#52647A] hover:text-[#52647A]'}`}
            >
              <AlertTriangle className="w-3.5 h-3.5" /> Low-Stock ({lowStockAlerts.length})
            </button>
          </div>

          <button
            onClick={() => { setEditingMed(null); setMedForm(emptyMed); setShowAddModal(true); }}
            className="px-4 py-2 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Medicine
          </button>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-sm">{error}</div>}

      {tab === 'catalog' ? (
        <>
          <div className="glass-panel rounded-2xl p-4 border border-[#DCE9EA] grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#52647A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, brand, generic, barcode..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DCE9EA] text-sm"
              />
            </div>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="border border-[#DCE9EA] rounded-xl px-3 py-2 text-sm">
              <option value="">All Categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} className="border border-[#DCE9EA] rounded-xl px-3 py-2 text-sm">
              <option value="">All Manufacturers</option>
              {manufacturers.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <select value={stockFilter} onChange={(e) => setStockFilter(e.target.value)} className="border border-[#DCE9EA] rounded-xl px-3 py-2 text-sm">
              <option value="">All Stock Levels</option>
              <option value="in_stock">Healthy Stock</option>
              <option value="low">Low Stock</option>
              <option value="out">Out of Stock</option>
            </select>
          </div>

          <div className="glass-panel rounded-2xl border border-[#DCE9EA] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#E7F4F4] text-[#52647A] text-xs uppercase border-b border-[#DCE9EA]">
                  <tr>
                    <th className="px-4 py-3">Medicine</th>
                    <th className="px-4 py-3">Category / Rack</th>
                    <th className="px-4 py-3">Barcode / GST</th>
                    <th className="px-4 py-3 text-right">Available Qty</th>
                    <th className="px-4 py-3">Nearest Expiry</th>
                    <th className="px-4 py-3 text-right">Stock Value</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#3A3D45]/60">
                  {loading ? (
                    <tr><td colSpan={7} className="p-8 text-center text-[#52647A]">Loading inventory...</td></tr>
                  ) : medicines.length === 0 ? (
                    <tr><td colSpan={7} className="p-8 text-center text-[#52647A]">No medicines found. Click "Add Medicine" to get started.</td></tr>
                  ) : (
                    medicines.map((m) => {
                      const isOut = m.total_quantity === 0;
                      const isLow = !isOut && m.total_quantity <= m.min_stock_threshold;
                      return (
                        <tr key={m.id} className="hover:bg-[#DCE9EA]/50 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#111827]">{m.name}</div>
                            <div className="text-xs text-[#52647A]">{m.generic_name || m.composition || m.manufacturer}</div>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className="px-2 py-0.5 rounded-md bg-[#DCE9EA] text-[#52647A] border border-[#DCE9EA] font-medium">{m.category}</span>
                            {m.rack_location && <span className="ml-1.5 text-[#52647A]">Rack {m.rack_location}</span>}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#52647A]">
                            <div>{m.barcode || '—'}</div>
                            <div className="text-[#52647A]">GST {m.gst_percent}%</div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                              isOut
                                ? 'bg-red-500/15 text-red-600 border border-red-500/30'
                                : isLow
                                  ? 'bg-amber-500/15 text-amber-700 border border-amber-500/30'
                                  : 'bg-emerald-500/15 text-[#159B91] border border-emerald-500/30'
                            }`}>
                              {m.total_quantity} {m.unit}
                            </span>
                            {m.expired_quantity > 0 && (
                              <div className="text-[10px] text-red-600 mt-0.5">+{m.expired_quantity} expired</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#52647A]">
                            {m.nearest_expiry || '—'}
                            <div className="text-[11px] text-[#52647A]">{m.active_batches} active batch(es)</div>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-[#111827]">{formatINR(m.stock_value)}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button onClick={() => openDetails(m.id)} className="p-1.5 rounded-lg hover:bg-[#DCE9EA] text-[#52647A] hover:text-[#111827]" title="View Batches & History">
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => { setEditingMed(m); setMedForm({ ...emptyMed, ...m }); setShowAddModal(true); }}
                                className="p-1.5 rounded-lg hover:bg-[#DCE9EA] text-[#52647A] hover:text-[#111827]"
                                title="Edit Medicine"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              {user?.role === 'owner' && (
                                <button onClick={() => handleDelete(m)} className="p-1.5 rounded-lg hover:bg-red-500/10 text-red-600" title="Archive Medicine">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="glass-panel rounded-2xl border border-[#DCE9EA] overflow-hidden">
          <div className="p-4 border-b border-[#DCE9EA] flex items-center justify-between">
            <div>
              <h3 className="font-bold text-[#111827]">Automatic Low-Stock & Out-of-Stock Alerts</h3>
              <p className="text-xs text-[#52647A]">Suggested reorder quantities are calculated from 30-day sales velocity and threshold.</p>
            </div>
            <button onClick={loadAll} className="p-2 rounded-xl bg-[#E7F4F4] border border-[#DCE9EA] hover:bg-[#DCE9EA] text-[#52647A]">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#E7F4F4] text-[#52647A] text-xs uppercase border-b border-[#DCE9EA]">
                <tr>
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3 text-right">Available</th>
                  <th className="px-4 py-3 text-right">Min Threshold</th>
                  <th className="px-4 py-3 text-right">Sold (30d)</th>
                  <th className="px-4 py-3">Previous Supplier</th>
                  <th className="px-4 py-3 text-right">Last Rate</th>
                  <th className="px-4 py-3 text-right">Suggested Qty</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3A3D45]/60">
                {lowStockAlerts.length === 0 ? (
                  <tr><td colSpan={8} className="p-8 text-center text-[#52647A]">All medicines are well-stocked.</td></tr>
                ) : (
                  lowStockAlerts.map((a) => (
                    <tr key={a.id} className="hover:bg-[#DCE9EA]/40">
                      <td className="px-4 py-3 font-semibold text-[#111827]">{a.name}</td>
                      <td className="px-4 py-3 text-right">
                        <span className={`px-2.5 py-0.5 rounded-md text-xs font-bold ${
                          a.available_quantity === 0
                            ? 'bg-red-500/15 text-red-600 border border-red-500/30'
                            : 'bg-amber-500/15 text-amber-700 border border-amber-500/30'
                        }`}>
                          {a.available_quantity}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-[#52647A]">{a.min_stock_threshold}</td>
                      <td className="px-4 py-3 text-right text-[#52647A]">{a.sold_30d}</td>
                      <td className="px-4 py-3 text-xs text-[#52647A]">{a.last_supplier_name}</td>
                      <td className="px-4 py-3 text-right text-[#111827]">{formatINR(a.last_purchase_price)}</td>
                      <td className="px-4 py-3 text-right font-bold text-[#111827]">{a.suggested_reorder_qty}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleReorder(a)}
                          className="px-3 py-1.5 rounded-lg btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" /> Reorder Medicine
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Medicine Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <div className="bg-white border border-[#DCE9EA] rounded-2xl shadow-2xl w-full max-w-3xl my-8 overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE9EA] flex items-center justify-between">
              <h3 className="font-bold text-[#111827]">{editingMed ? 'Edit Medicine' : 'Add New Medicine'}</h3>
              <button onClick={() => setShowAddModal(false)} className="p-1.5 rounded-lg text-[#52647A] hover:bg-[#DCE9EA]"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveMedicine} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Medicine Name *</label>
                  <input required value={medForm.name} onChange={(e) => setMedForm({ ...medForm, name: e.target.value })} placeholder="Dolo 650 Tablet" className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Brand Name</label>
                  <input value={medForm.brand_name} onChange={(e) => setMedForm({ ...medForm, brand_name: e.target.value })} placeholder="Dolo" className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Generic / Salt Name</label>
                  <input value={medForm.generic_name} onChange={(e) => setMedForm({ ...medForm, generic_name: e.target.value, salt_name: e.target.value })} placeholder="Paracetamol" className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Composition</label>
                  <input value={medForm.composition} onChange={(e) => setMedForm({ ...medForm, composition: e.target.value })} placeholder="Paracetamol IP 650mg" className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Manufacturer</label>
                  <input value={medForm.manufacturer} onChange={(e) => setMedForm({ ...medForm, manufacturer: e.target.value })} placeholder="Micro Labs" className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Category</label>
                  <select value={medForm.category} onChange={(e) => setMedForm({ ...medForm, category: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm">
                    {['Tablet', 'Capsule', 'Syrup', 'Injection', 'Antibiotic', 'Ointment', 'Drops', 'Supplement', 'Chronic Care', 'Surgical'].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Barcode (EAN-13 / QR)</label>
                  <input value={medForm.barcode} onChange={(e) => setMedForm({ ...medForm, barcode: e.target.value })} placeholder="8901234560011" className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">HSN Code</label>
                  <input value={medForm.hsn_code} onChange={(e) => setMedForm({ ...medForm, hsn_code: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">GST %</label>
                  <select value={medForm.gst_percent} onChange={(e) => setMedForm({ ...medForm, gst_percent: Number(e.target.value) })} className="w-full border rounded-xl px-3 py-2 text-sm">
                    {[0, 5, 12, 18, 28].map((g) => <option key={g} value={g}>{g}%</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Min Stock Threshold</label>
                  <input type="number" min={0} value={medForm.min_stock_threshold} onChange={(e) => setMedForm({ ...medForm, min_stock_threshold: Number(e.target.value) })} className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Rack / Shelf Location</label>
                  <input value={medForm.rack_location} onChange={(e) => setMedForm({ ...medForm, rack_location: e.target.value })} placeholder="A-01" className="w-full border rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52647A] mb-1">Preferred Supplier</label>
                  <select value={medForm.preferred_supplier_id || ''} onChange={(e) => setMedForm({ ...medForm, preferred_supplier_id: e.target.value })} className="w-full border rounded-xl px-3 py-2 text-sm">
                    <option value="">Select Supplier</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>

              {!editingMed && (
                <div className="pt-3 border-t border-[#DCE9EA]">
                  <h4 className="text-xs font-bold uppercase text-[#52647A] mb-2">Initial Batch (Optional)</h4>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input placeholder="Batch Number" value={medForm.batch_number} onChange={(e) => setMedForm({ ...medForm, batch_number: e.target.value })} className="border rounded-xl px-3 py-2 text-sm" />
                    <input type="date" title="Expiry Date" value={medForm.expiry_date} onChange={(e) => setMedForm({ ...medForm, expiry_date: e.target.value })} className="border rounded-xl px-3 py-2 text-sm" />
                    <input type="number" placeholder="Available Qty" value={medForm.available_quantity} onChange={(e) => setMedForm({ ...medForm, available_quantity: e.target.value })} className="border rounded-xl px-3 py-2 text-sm" />
                    <input type="number" step="0.01" placeholder="Purchase Price (₹)" value={medForm.purchase_price} onChange={(e) => setMedForm({ ...medForm, purchase_price: e.target.value })} className="border rounded-xl px-3 py-2 text-sm" />
                    <input type="number" step="0.01" placeholder="Selling Price (₹)" value={medForm.selling_price} onChange={(e) => setMedForm({ ...medForm, selling_price: e.target.value })} className="border rounded-xl px-3 py-2 text-sm" />
                    <input type="number" step="0.01" placeholder="MRP (₹)" value={medForm.mrp} onChange={(e) => setMedForm({ ...medForm, mrp: e.target.value })} className="border rounded-xl px-3 py-2 text-sm" />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddModal(false)} className="px-4 py-2 rounded-xl border border-[#DCE9EA] text-[#111827] text-sm font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold">
                  {editingMed ? 'Update Medicine' : 'Save Medicine'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Medicine Batches & History Modal */}
      {detailData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <div className="bg-white border border-[#DCE9EA] rounded-2xl shadow-2xl w-full max-w-4xl my-8 overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE9EA] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-[#111827]">{detailData.medicine.name}</h3>
                <p className="text-xs text-[#52647A]">
                  {detailData.medicine.composition} • Rack {detailData.medicine.rack_location || '—'} • GST {detailData.medicine.gst_percent}%
                </p>
              </div>
              <button onClick={() => setDetailData(null)} className="p-1.5 rounded-lg text-[#52647A] hover:bg-[#DCE9EA]"><X className="w-5 h-5" /></button>
            </div>

            <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
              <div>
                <h4 className="font-bold text-sm text-[#111827] mb-2 flex items-center gap-1.5">
                  <Package className="w-5 h-5 text-[#159B91]" strokeWidth={2.5} /> Stock Batches ({detailData.batches.length})
                </h4>
                <div className="overflow-x-auto border border-[#DCE9EA] rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#E7F4F4] text-[#52647A] uppercase">
                      <tr>
                        <th className="px-3 py-2">Batch No</th>
                        <th className="px-3 py-2">Expiry</th>
                        <th className="px-3 py-2 text-right">Avail Qty</th>
                        <th className="px-3 py-2 text-right">Purchase ₹</th>
                        <th className="px-3 py-2 text-right">Selling ₹</th>
                        <th className="px-3 py-2 text-right">MRP ₹</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#3A3D45]/60">
                      {detailData.batches.map((b) => (
                        <tr key={b.id}>
                          <td className="px-3 py-2 font-semibold text-[#111827]">{b.batch_number}</td>
                          <td className="px-3 py-2 text-[#52647A]">{b.expiry_date}</td>
                          <td className="px-3 py-2 text-right font-bold text-[#111827]">{b.available_quantity}</td>
                          <td className="px-3 py-2 text-right text-[#52647A]">{formatINR(b.purchase_price)}</td>
                          <td className="px-3 py-2 text-right text-[#111827]">{formatINR(b.selling_price)}</td>
                          <td className="px-3 py-2 text-right text-[#52647A]">{formatINR(b.mrp)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <form onSubmit={handleAddBatch} className="mt-3 grid grid-cols-2 sm:grid-cols-7 gap-2">
                  <input required placeholder="Batch No" value={newBatch.batch_number} onChange={(e) => setNewBatch({ ...newBatch, batch_number: e.target.value })} className="border rounded-lg px-2.5 py-1.5 text-xs" />
                  <input required type="date" value={newBatch.expiry_date} onChange={(e) => setNewBatch({ ...newBatch, expiry_date: e.target.value })} className="border rounded-lg px-2.5 py-1.5 text-xs" />
                  <input required type="number" placeholder="Qty" value={newBatch.available_quantity} onChange={(e) => setNewBatch({ ...newBatch, available_quantity: e.target.value })} className="border rounded-lg px-2.5 py-1.5 text-xs" />
                  <input required type="number" step="0.01" placeholder="Buy ₹" value={newBatch.purchase_price} onChange={(e) => setNewBatch({ ...newBatch, purchase_price: e.target.value })} className="border rounded-lg px-2.5 py-1.5 text-xs" />
                  <input required type="number" step="0.01" placeholder="Sell ₹" value={newBatch.selling_price} onChange={(e) => setNewBatch({ ...newBatch, selling_price: e.target.value })} className="border rounded-lg px-2.5 py-1.5 text-xs" />
                  <input required type="number" step="0.01" placeholder="MRP ₹" value={newBatch.mrp} onChange={(e) => setNewBatch({ ...newBatch, mrp: e.target.value })} className="border rounded-lg px-2.5 py-1.5 text-xs" />
                  <button type="submit" className="btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white rounded-lg px-3 py-1.5 text-xs font-bold">Add Batch</button>
                </form>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <h4 className="font-bold text-xs uppercase text-[#52647A] mb-2">Recent Purchase History</h4>
                  <div className="space-y-1.5 text-xs">
                    {detailData.purchaseHistory.length === 0 ? <p className="text-[#52647A]">No purchase records.</p> : detailData.purchaseHistory.map((p) => (
                      <div key={p.id} className="p-2.5 rounded-lg bg-[#E7F4F4] border border-[#DCE9EA] flex justify-between">
                        <span className="text-[#52647A]">{p.order_number} ({p.supplier_name})</span>
                        <strong className="text-[#111827]">+{p.quantity} @ {formatINR(p.purchase_rate)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h4 className="font-bold text-xs uppercase text-[#52647A] mb-2">Recent Sales History</h4>
                  <div className="space-y-1.5 text-xs">
                    {detailData.salesHistory.length === 0 ? <p className="text-[#52647A]">No sales records.</p> : detailData.salesHistory.map((s) => (
                      <div key={s.id} className="p-2.5 rounded-lg bg-[#E7F4F4] border border-[#DCE9EA] flex justify-between">
                        <span className="text-[#52647A]">{s.invoice_number} ({s.customer_name})</span>
                        <strong className="text-[#111827]">-{s.quantity} ({formatINR(s.line_total)})</strong>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
