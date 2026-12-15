import React, { useEffect, useState } from 'react';
import {
  Camera, Search, ShieldAlert, CheckCircle2, XCircle, AlertTriangle, PackageCheck,
} from 'lucide-react';
import { api, formatDate } from '../lib/api.js';
import CameraCaptureModal from '../components/CameraCaptureModal.jsx';

const STATUS_BADGE = {
  strong_match: { label: 'Strong Catalogue Match', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  possible_match: { label: 'Possible Match – Manual Verification Required', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  insufficient_info: { label: 'Insufficient Information', cls: 'bg-slate-100 text-[#52647A] border-[#DCE9EA]' },
  no_match: { label: 'No Verified Match Found', cls: 'bg-red-50 text-red-700 border-red-200' },
};

export default function MedicineFinderPage() {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [scans, setScans] = useState([]);
  const [activeScan, setActiveScan] = useState(null);
  const [manualText, setManualText] = useState('');
  const [overrides, setOverrides] = useState({ name: '', composition: '', strength: '', dosageForm: '', releaseType: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function loadScans() {
    const data = await api('/medicine-finder');
    setScans(data.scans || []);
  }

  useEffect(() => { loadScans(); }, []);

  async function openScan(id) {
    const data = await api(`/medicine-finder/${id}`);
    setActiveScan(data.scan);
  }

  async function handleCaptureComplete({ blob, extractedText }) {
    setCameraOpen(false);
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('image', blob, 'medicine.jpg');
      const up = await api('/medicine-finder/upload', { method: 'POST', body: fd, isFormData: true });
      const res = await api('/medicine-finder/match', {
        method: 'POST',
        body: { imagePath: up.imagePath, extractedText, manualOverrides: overrides },
      });
      setActiveScan(res.scan);
      loadScans();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleManualMatch(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api('/medicine-finder/match', {
        method: 'POST',
        body: { extractedText: manualText, manualOverrides: overrides },
      });
      setActiveScan(res.scan);
      loadScans();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyMatch(matchId, status) {
    await api(`/medicine-finder/matches/${matchId}/verify`, {
      method: 'PATCH',
      body: { status },
    });
    if (activeScan) openScan(activeScan.id);
  }

  const overallBadge = STATUS_BADGE[activeScan?.overallStatus || 'insufficient_info'];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">KYSA Medicine Finder</h2>
          <p className="text-xs text-[#52647A]">
            Identify partially torn or damaged medicine strips against your store’s verified catalogue using multi-factor composition, strength, form, and release matching.
          </p>
        </div>
        <button
          onClick={() => setCameraOpen(true)}
          className="px-5 py-3 rounded-2xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold inline-flex items-center gap-2 shadow-md shadow-[#159B91]/20"
        >
          <Camera className="w-5 h-5" /> Scan Medicine
        </button>
      </div>

      <div className="glass-panel rounded-2xl p-4 border-l-4 border-l-[#159B91] flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-[#159B91] shrink-0 mt-0.5" />
        <div className="text-xs text-[#52647A]">
          <strong className="text-[#111827]">Pharmacist Verification Required:</strong> Never automatically dispense or substitute a medicine based on similarity score alone. Always verify the physical strip, strength, release profile (e.g. SR vs IR), and prescription.
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4 space-y-4">
          <form onSubmit={handleManualMatch} className="glass-panel rounded-2xl p-4 space-y-3">
            <h3 className="font-bold text-sm text-[#111827]">Visible Packaging Text / Attributes</h3>
            <textarea
              rows={3}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Paste visible strip text (e.g. ...cetamol IP 650mg Tablet Micro Labs)..."
              className="w-full border rounded-xl p-2.5 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input placeholder="Partial Name" value={overrides.name} onChange={(e) => setOverrides({ ...overrides, name: e.target.value })} className="border rounded-xl px-2.5 py-1.5 text-xs" />
              <input placeholder="Salt / Composition" value={overrides.composition} onChange={(e) => setOverrides({ ...overrides, composition: e.target.value })} className="border rounded-xl px-2.5 py-1.5 text-xs" />
              <input placeholder="Strength (e.g. 650mg)" value={overrides.strength} onChange={(e) => setOverrides({ ...overrides, strength: e.target.value })} className="border rounded-xl px-2.5 py-1.5 text-xs" />
              <select value={overrides.releaseType} onChange={(e) => setOverrides({ ...overrides, releaseType: e.target.value })} className="border rounded-xl px-2.5 py-1.5 text-xs">
                <option value="">Release (Any)</option>
                <option value="SR">SR (Sustained)</option>
                <option value="ER">ER (Extended)</option>
                <option value="CR">CR (Controlled)</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Search className="w-4 h-4" /> {busy ? 'Matching Catalogue...' : 'Find Verified Matches'}
            </button>
          </form>

          <div className="glass-panel rounded-2xl p-4 space-y-2.5">
            <h3 className="font-bold text-sm text-[#111827]">Recent Medicine Scans ({scans.length})</h3>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {scans.map((s) => (
                <button
                  key={s.id}
                  onClick={() => openScan(s.id)}
                  className={`w-full text-left p-3 rounded-xl border text-xs ${
                    activeScan?.id === s.id ? 'bg-[#E7F4F4] border-[#159B91]' : 'bg-white border-[#DCE9EA] hover:border-[#159B91]'
                  }`}
                >
                  <div className="flex justify-between font-bold text-[#111827]">
                    <span>{formatDate(s.created_at)}</span>
                    <span className="text-[#159B91]">{s.match_count} match(es)</span>
                  </div>
                  <p className="text-[#52647A] truncate mt-1">{s.extracted_text || s.extracted_composition || 'Image scan'}</p>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-8">
          {!activeScan ? (
            <div className="glass-panel rounded-2xl p-12 text-center text-[#52647A] text-sm">
              <PackageCheck className="w-10 h-10 text-[#159B91] mx-auto mb-3" />
              Click <strong>Scan Medicine</strong> to capture packaging or enter visible strip text to match against your catalogue.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[#52647A]">Extracted: <strong className="text-[#111827]">{activeScan.extracted_text || '—'}</strong></p>
                  <p className="text-xs text-[#52647A] mt-0.5">
                    Strength: <strong>{activeScan.extracted_strength || 'Unknown'}</strong> • Form: <strong>{activeScan.extracted_dosage_form || 'Unknown'}</strong> • Release: <strong>{activeScan.release_type || 'Standard'}</strong>
                  </p>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-bold border ${overallBadge.cls}`}>
                  {overallBadge.label}
                </span>
              </div>

              {(activeScan.matches || []).length === 0 ? (
                <div className="glass-panel rounded-2xl p-8 text-center space-y-2">
                  <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
                  <p className="font-bold text-[#111827]">No Verified Match Found in Store Catalogue</p>
                  <p className="text-xs text-[#52647A]">
                    Do not guess or dispense an unverified medicine. Verify with the prescribing doctor or inspect intact packaging.
                  </p>
                </div>
              ) : (
                activeScan.matches.map((m) => {
                  const badge = STATUS_BADGE[m.match_status] || STATUS_BADGE.possible_match;
                  return (
                    <div key={m.id} className="glass-panel rounded-2xl p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h4 className="font-bold text-base text-[#111827]">{m.medicine_name}</h4>
                          <p className="text-xs text-[#52647A]">
                            {m.brand_name} • {m.generic_name} • {m.composition} • {m.manufacturer}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="text-lg font-extrabold text-[#159B91]">{m.match_score}%</span>
                          <span className={`block px-2.5 py-0.5 rounded-full text-[11px] font-bold border mt-1 ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-4 gap-2 text-xs bg-white p-3 rounded-xl border border-[#DCE9EA]">
                        <div><span className="text-[#52647A]">Form:</span> <strong>{m.dosage_form}</strong></div>
                        <div><span className="text-[#52647A]">Stock:</span> <strong className={m.available_stock > 0 ? 'text-[#159B91]' : 'text-red-600'}>{m.available_stock} units</strong></div>
                        <div><span className="text-[#52647A]">Batches:</span> <strong>{m.active_batches}</strong></div>
                        <div><span className="text-[#52647A]">Nearest Exp:</span> <strong>{m.nearest_expiry || '—'}</strong></div>
                      </div>

                      {m.match_reason && (
                        <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                          <strong>Match Reasons:</strong> {m.match_reason}
                        </p>
                      )}

                      {m.mismatch_details && (
                        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
                          <strong>Missing / Conflicting Details:</strong> {m.mismatch_details}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE9EA] text-xs">
                        <span className="text-[#52647A]">
                          Pharmacist Status: <strong className="uppercase text-[#111827]">{m.pharmacist_verification_status}</strong>
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => verifyMatch(m.id, 'rejected')}
                            className="px-3 py-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject Match
                          </button>
                          <button
                            onClick={() => verifyMatch(m.id, 'verified')}
                            className="px-4 py-1.5 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white font-bold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Verify Packaging Match
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        title="Scan Medicine Packaging / Strip"
        onComplete={handleCaptureComplete}
      />
    </div>
  );
}
