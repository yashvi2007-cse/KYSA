import React, { useEffect, useState } from 'react';
import {
  Camera, FileText, AlertTriangle, CheckCircle2, PhoneCall, ShieldAlert, Edit3,
} from 'lucide-react';
import { api, formatDate } from '../lib/api.js';
import CameraCaptureModal from '../components/CameraCaptureModal.jsx';

export default function PrescriptionTranslatorPage() {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [scans, setScans] = useState([]);
  const [activeScan, setActiveScan] = useState(null);
  const [manualText, setManualText] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadScans() {
    const data = await api('/prescriptions');
    setScans(data.scans || []);
  }

  useEffect(() => { loadScans(); }, []);

  async function openScan(id) {
    const data = await api(`/prescriptions/${id}`);
    setActiveScan(data.scan);
  }

  async function handleCaptureComplete({ blob, extractedText, confidence }) {
    setCameraOpen(false);
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('image', blob, 'prescription.jpg');
      const up = await api('/prescriptions/upload', { method: 'POST', body: fd, isFormData: true });
      const res = await api('/prescriptions/analyze', {
        method: 'POST',
        body: {
          imagePath: up.imagePath,
          extractedText,
          ocrEngine: 'tesseract',
          ocrConfidence: confidence,
        },
      });
      setActiveScan(res.scan);
      loadScans();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAnalyzeText(e) {
    e.preventDefault();
    if (!manualText.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api('/prescriptions/analyze', {
        method: 'POST',
        body: { extractedText: manualText, ocrEngine: 'manual-text', ocrConfidence: 80 },
      });
      setActiveScan(res.scan);
      setManualText('');
      loadScans();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyExtraction(extId, status, updates = {}) {
    await api(`/prescriptions/extractions/${extId}/verify`, {
      method: 'PATCH',
      body: { status, updates },
    });
    setEditingId(null);
    if (activeScan) openScan(activeScan.id);
    loadScans();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Prescription Translator</h2>
          <p className="text-xs text-[#52647A]">
            Assistance tool for interpreting handwritten prescriptions into plain language. Pharmacist verification is mandatory before dispensing.
          </p>
        </div>
        <button
          onClick={() => setCameraOpen(true)}
          className="px-5 py-3 rounded-2xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold inline-flex items-center gap-2 shadow-md shadow-[#159B91]/20"
        >
          <Camera className="w-5 h-5" /> Scan Prescription
        </button>
      </div>

      {/* Safety Notice */}
      <div className="glass-panel rounded-2xl p-4 border-l-4 border-l-amber-500 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="text-xs text-[#52647A]">
          <strong className="text-[#111827]">Clinical Safety Policy:</strong> KYSA never invents unreadable medicine names, dosages, or frequencies, and never turns OCR output into a confirmed prescription automatically. If handwriting is unclear, contact the prescribing doctor.
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Left: Input & History */}
        <div className="lg:col-span-4 space-y-4">
          <form onSubmit={handleAnalyzeText} className="glass-panel rounded-2xl p-4 space-y-3">
            <h3 className="font-bold text-sm text-[#111827]">Quick Text / OCR Verification</h3>
            <textarea
              rows={4}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Paste or type prescription lines (e.g. Tab Dolo 650mg BD PC x 5 days)..."
              className="w-full border rounded-xl p-3 text-xs"
            />
            <button
              type="submit"
              disabled={busy || !manualText.trim()}
              className="w-full py-2.5 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-xs font-bold disabled:opacity-50"
            >
              {busy ? 'Analyzing...' : 'Translate Prescription Text'}
            </button>
          </form>

          <div className="glass-panel rounded-2xl p-4 space-y-2.5">
            <h3 className="font-bold text-sm text-[#111827]">Recent Scans ({scans.length})</h3>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {scans.length === 0 ? (
                <p className="text-xs text-[#52647A] py-4 text-center">No prescription scans yet.</p>
              ) : (
                scans.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => openScan(s.id)}
                    className={`w-full text-left p-3 rounded-xl border text-xs transition-colors ${
                      activeScan?.id === s.id
                        ? 'bg-[#E7F4F4] border-[#159B91]'
                        : 'bg-white border-[#DCE9EA] hover:border-[#159B91]'
                    }`}
                  >
                    <div className="flex justify-between font-bold text-[#111827]">
                      <span>{formatDate(s.created_at)}</span>
                      <span className={s.processing_status === 'unclear' ? 'text-amber-700' : 'text-[#159B91]'}>
                        {s.confirmed_count}/{s.item_count} confirmed
                      </span>
                    </div>
                    <p className="text-[#52647A] truncate mt-1">{s.extracted_text || 'Image scan'}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Results & Verification */}
        <div className="lg:col-span-8">
          {!activeScan ? (
            <div className="glass-panel rounded-2xl p-12 text-center text-[#52647A] text-sm">
              <FileText className="w-10 h-10 text-[#159B91] mx-auto mb-3" />
              Click <strong>Scan Prescription</strong> to capture or upload a prescription image, or select a recent scan.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="glass-panel rounded-2xl p-4 grid sm:grid-cols-2 gap-4">
                {activeScan.image_path && (
                  <div>
                    <p className="text-xs font-bold text-[#52647A] mb-1.5">Original Prescription Image</p>
                    <img src={activeScan.image_path} alt="Prescription" className="rounded-xl border border-[#DCE9EA] max-h-56 w-full object-contain bg-white" />
                  </div>
                )}
                <div className={activeScan.image_path ? '' : 'sm:col-span-2'}>
                  <p className="text-xs font-bold text-[#52647A] mb-1.5">Original Extracted Text</p>
                  <pre className="p-3 rounded-xl bg-white border border-[#DCE9EA] text-xs text-[#111827] whitespace-pre-wrap max-h-56 overflow-y-auto font-mono">
                    {activeScan.extracted_text || '(No legible text extracted)'}
                  </pre>
                </div>
              </div>

              {(activeScan.extractions || []).map((ext) => {
                const isEditing = editingId === ext.id;
                return (
                  <div key={ext.id} className="glass-panel rounded-2xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-base text-[#111827]">
                          {ext.medicine_name || 'Unreadable Medicine Name'}
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          ext.confidence_score >= 75
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}>
                          {ext.confidence_score}% confidence
                        </span>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase ${
                        ext.verification_status === 'confirmed'
                          ? 'bg-[#159B91] text-white'
                          : ext.verification_status === 'doctor_clarification_needed'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-[#E7F4F4] text-[#52647A]'
                      }`}>
                        {ext.verification_status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-[#E7F4F4]/70 border border-[#DCE9EA] text-sm text-[#111827]">
                      <span className="text-xs font-bold text-[#159B91] uppercase block mb-0.5">Simple Language Explanation</span>
                      {ext.simple_explanation}
                    </div>

                    {ext.uncertain_words?.length > 0 && (
                      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                        <strong>Uncertain / Unclear Words:</strong>{' '}
                        {ext.uncertain_words.map((w, i) => (
                          <mark key={i} className="bg-amber-200 px-1.5 py-0.5 rounded mx-0.5 font-mono">{w}</mark>
                        ))}
                      </div>
                    )}

                    {ext.warnings?.length > 0 && (
                      <div className="space-y-1">
                        {ext.warnings.map((w, i) => (
                          <div key={i} className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5 flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {isEditing ? (
                      <div className="grid sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#DCE9EA]">
                        <input placeholder="Medicine Name" value={editForm.medicine_name} onChange={(e) => setEditForm({ ...editForm, medicine_name: e.target.value })} className="border rounded-xl px-3 py-2 text-xs" />
                        <input placeholder="Composition" value={editForm.composition} onChange={(e) => setEditForm({ ...editForm, composition: e.target.value })} className="border rounded-xl px-3 py-2 text-xs" />
                        <input placeholder="Strength" value={editForm.strength} onChange={(e) => setEditForm({ ...editForm, strength: e.target.value })} className="border rounded-xl px-3 py-2 text-xs" />
                        <input placeholder="Frequency" value={editForm.frequency} onChange={(e) => setEditForm({ ...editForm, frequency: e.target.value })} className="border rounded-xl px-3 py-2 text-xs" />
                        <input placeholder="Duration" value={editForm.duration} onChange={(e) => setEditForm({ ...editForm, duration: e.target.value })} className="border rounded-xl px-3 py-2 text-xs" />
                        <input placeholder="Quantity" value={editForm.quantity} onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })} className="border rounded-xl px-3 py-2 text-xs" />
                        <div className="sm:col-span-3 flex justify-end gap-2">
                          <button onClick={() => setEditingId(null)} className="px-3 py-1.5 rounded-lg border border-[#DCE9EA] text-xs font-semibold">Cancel</button>
                          <button onClick={() => verifyExtraction(ext.id, 'confirmed', editForm)} className="px-4 py-1.5 rounded-lg bg-[#159B91] text-white text-xs font-bold">
                            Save & Confirm
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE9EA] text-xs">
                        <div className="flex flex-wrap gap-3 text-[#52647A]">
                          <span>Strength: <strong className="text-[#111827]">{ext.strength || '—'}</strong></span>
                          <span>Frequency: <strong className="text-[#111827]">{ext.frequency || '—'}</strong></span>
                          <span>Duration: <strong className="text-[#111827]">{ext.duration || '—'}</strong></span>
                          <span>Qty: <strong className="text-[#111827]">{ext.quantity || '—'}</strong></span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => { setEditingId(ext.id); setEditForm(ext); }}
                            className="px-3 py-1.5 rounded-xl bg-white border border-[#DCE9EA] hover:border-[#159B91] text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#159B91]" /> Edit
                          </button>
                          <button
                            onClick={() => verifyExtraction(ext.id, 'doctor_clarification_needed')}
                            className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <PhoneCall className="w-3.5 h-3.5" /> Call Doctor
                          </button>
                          <button
                            onClick={() => verifyExtraction(ext.id, 'confirmed')}
                            className="px-4 py-1.5 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-xs font-bold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Pharmacist Confirm
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        title="Scan Handwritten Prescription"
        onComplete={handleCaptureComplete}
      />
    </div>
  );
}
