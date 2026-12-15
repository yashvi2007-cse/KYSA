import React, { useEffect, useState } from 'react';
import { Save, Upload, UserPlus, Shield } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function SettingsPage() {
  const { user, store, settings, refreshAuth } = useAuth();
  const isOwner = user?.role === 'owner';

  const [storeForm, setStoreForm] = useState({
    name: store?.name || '',
    address: store?.address || '',
    city: store?.city || '',
    state: store?.state || '',
    pincode: store?.pincode || '',
    contact_number: store?.contact_number || '',
    email: store?.email || '',
    gstin: store?.gstin || '',
    dl_number: store?.dl_number || '',
  });

  const [settingsForm, setSettingsForm] = useState({
    invoice_prefix: settings?.invoice_prefix || 'MS',
    default_gst_percent: settings?.default_gst_percent ?? 12,
    low_stock_lead_days: settings?.low_stock_lead_days ?? 15,
    thermal_paper_width_mm: settings?.thermal_paper_width_mm ?? 80,
    invoice_footer: settings?.invoice_footer || '',
  });

  const [staff, setStaff] = useState([]);
  const [staffForm, setStaffForm] = useState({ fullName: '', email: '', phone: '', password: '', role: 'staff' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (isOwner) {
      api('/auth/staff').then((d) => setStaff(d.staff || [])).catch(() => {});
    }
  }, [isOwner]);

  async function saveStore(e) {
    e.preventDefault();
    setMsg(''); setErr('');
    try {
      await api('/auth/store', { method: 'PUT', body: storeForm });
      await refreshAuth();
      setMsg('Store profile updated successfully.');
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function uploadLogo(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('logo', file);
    await api('/auth/store/logo', { method: 'POST', body: fd, isFormData: true });
    await refreshAuth();
    setMsg('Store logo uploaded.');
  }

  async function saveSettings(e) {
    e.preventDefault();
    setMsg(''); setErr('');
    try {
      await api('/auth/settings', { method: 'PUT', body: settingsForm });
      await refreshAuth();
      setMsg('Billing & alert settings saved.');
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function addStaff(e) {
    e.preventDefault();
    setMsg(''); setErr('');
    try {
      await api('/auth/staff', { method: 'POST', body: staffForm });
      setStaffForm({ fullName: '', email: '', phone: '', password: '', role: 'staff' });
      const d = await api('/auth/staff');
      setStaff(d.staff || []);
      setMsg('Staff account created.');
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function toggleStaff(id) {
    await api(`/auth/staff/${id}/toggle`, { method: 'PATCH' });
    const d = await api('/auth/staff');
    setStaff(d.staff || []);
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-[#111827]">Store Profile, Tax Rules & Staff RBAC</h2>
        <p className="text-xs text-[#52647A]">Manage your pharmacy details, GST/invoice preferences, and staff permissions.</p>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[#159B91] text-sm">{msg}</div>}
      {err && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-sm">{err}</div>}
      {!isOwner && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 text-xs flex items-center gap-2">
          <Shield className="w-4 h-4" /> Only the store owner can modify store settings and staff accounts.
        </div>
      )}

      <form onSubmit={saveStore} className="glass-panel rounded-2xl p-5 border border-[#DCE9EA] space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-[#111827]">Medical Store Profile</h3>
          {isOwner && (
            <label className="px-3 py-1.5 rounded-xl border border-[#DCE9EA] hover:bg-[#DCE9EA] text-[#111827] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" /> Upload Logo
              <input type="file" accept="image/*" onChange={uploadLogo} className="hidden" />
            </label>
          )}
        </div>

        <div className="grid sm:grid-cols-2 gap-3 text-sm">
          <input disabled={!isOwner} placeholder="Store Name" value={storeForm.name} onChange={(e) => setStoreForm({ ...storeForm, name: e.target.value })} className="border rounded-xl px-3 py-2" />
          <input disabled={!isOwner} placeholder="Contact Number" value={storeForm.contact_number} onChange={(e) => setStoreForm({ ...storeForm, contact_number: e.target.value })} className="border rounded-xl px-3 py-2" />
          <input disabled={!isOwner} placeholder="GSTIN" value={storeForm.gstin} onChange={(e) => setStoreForm({ ...storeForm, gstin: e.target.value })} className="border rounded-xl px-3 py-2 uppercase" />
          <input disabled={!isOwner} placeholder="Drug License Number" value={storeForm.dl_number} onChange={(e) => setStoreForm({ ...storeForm, dl_number: e.target.value })} className="border rounded-xl px-3 py-2" />
          <input disabled={!isOwner} placeholder="Address" value={storeForm.address} onChange={(e) => setStoreForm({ ...storeForm, address: e.target.value })} className="sm:col-span-2 border rounded-xl px-3 py-2" />
          <input disabled={!isOwner} placeholder="City" value={storeForm.city} onChange={(e) => setStoreForm({ ...storeForm, city: e.target.value })} className="border rounded-xl px-3 py-2" />
          <input disabled={!isOwner} placeholder="State & Pincode" value={storeForm.state} onChange={(e) => setStoreForm({ ...storeForm, state: e.target.value })} className="border rounded-xl px-3 py-2" />
        </div>

        {isOwner && (
          <button type="submit" className="px-5 py-2 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold inline-flex items-center gap-1.5">
            <Save className="w-4 h-4" /> Save Profile
          </button>
        )}
      </form>

      <form onSubmit={saveSettings} className="glass-panel rounded-2xl p-5 border border-[#DCE9EA] space-y-4">
        <h3 className="font-bold text-[#111827]">Billing, GST & Reorder Rules</h3>
        <div className="grid sm:grid-cols-3 gap-3 text-sm">
          <div>
            <label className="block text-xs text-[#52647A] mb-1">Invoice Prefix</label>
            <input disabled={!isOwner} value={settingsForm.invoice_prefix} onChange={(e) => setSettingsForm({ ...settingsForm, invoice_prefix: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs text-[#52647A] mb-1">Default GST %</label>
            <input disabled={!isOwner} type="number" value={settingsForm.default_gst_percent} onChange={(e) => setSettingsForm({ ...settingsForm, default_gst_percent: Number(e.target.value) })} className="w-full border rounded-xl px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs text-[#52647A] mb-1">Reorder Lead Days</label>
            <input disabled={!isOwner} type="number" value={settingsForm.low_stock_lead_days} onChange={(e) => setSettingsForm({ ...settingsForm, low_stock_lead_days: Number(e.target.value) })} className="w-full border rounded-xl px-3 py-2" />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs text-[#52647A] mb-1">Invoice Footer Note</label>
            <input disabled={!isOwner} value={settingsForm.invoice_footer} onChange={(e) => setSettingsForm({ ...settingsForm, invoice_footer: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
          </div>
        </div>
        {isOwner && (
          <button type="submit" className="px-5 py-2 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold inline-flex items-center gap-1.5">
            <Save className="w-4 h-4" /> Save Rules
          </button>
        )}
      </form>

      {isOwner && (
        <div className="glass-panel rounded-2xl p-5 border border-[#DCE9EA] space-y-4">
          <h3 className="font-bold text-[#111827]">Staff Accounts & Role-Based Access</h3>
          <form onSubmit={addStaff} className="grid sm:grid-cols-5 gap-2">
            <input required placeholder="Full Name" value={staffForm.fullName} onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })} className="border rounded-xl px-3 py-2 text-xs" />
            <input required type="email" placeholder="Email" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} className="border rounded-xl px-3 py-2 text-xs" />
            <input required type="password" minLength={6} placeholder="Password" value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} className="border rounded-xl px-3 py-2 text-xs" />
            <select value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })} className="border rounded-xl px-3 py-2 text-xs">
              <option value="staff">Staff</option>
              <option value="pharmacist">Pharmacist</option>
              <option value="cashier">Cashier</option>
            </select>
            <button type="submit" className="btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white rounded-xl px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1">
              <UserPlus className="w-3.5 h-3.5" /> Add Staff
            </button>
          </form>

          <div className="divide-y divide-[#3A3D45]/60 text-sm">
            {staff.map((st) => (
              <div key={st.id} className="py-2.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-[#111827]">{st.full_name}</span>
                  <span className="ml-2 text-xs text-[#52647A]">{st.email}</span>
                  <span className="ml-2 text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-[#E7F4F4] border border-[#DCE9EA] text-[#52647A]">{st.role}</span>
                </div>
                {st.role !== 'owner' && (
                  <button onClick={() => toggleStaff(st.id)} className={`text-xs px-3 py-1 rounded-lg font-semibold ${
                    st.is_active
                      ? 'bg-emerald-500/15 text-[#159B91] border border-emerald-500/30'
                      : 'bg-red-500/15 text-red-600 border border-red-500/30'
                  }`}>
                    {st.is_active ? 'Active' : 'Inactive'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
