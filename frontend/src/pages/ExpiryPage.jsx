import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Search, AlertOctagon } from 'lucide-react';
import { api, formatINR } from '../lib/api.js';
import { downloadReportPdf } from '../lib/pdf.js';

export default function ExpiryPage() {
  const [searchParams] = useSearchParams();
  const [windowFilter, setWindowFilter] = useState(searchParams.get('window') || '60');
  const [search, setSearch] = useState('');
  const [batches, setBatches] = useState([]);
  const [summary, setSummary] = useState({});

  async function load() {
    const params = new URLSearchParams({ window: windowFilter, search });
    const data = await api(`/medicines/alerts/expiry?${params.toString()}`);
    setBatches(data.batches || []);
    setSummary(data.summary || {});
  }

  useEffect(() => { load(); }, [windowFilter, search]);

  function badgeForBucket(bucket, daysLeft) {
    if (bucket === 'expired') return <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-red-500/15 text-red-600 border border-red-500/30">EXPIRED ({Math.abs(daysLeft)}d ago)</span>;
    if (bucket === '7d') return <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-red-500/15 text-red-600 border border-red-500/30">≤ 7 Days ({daysLeft}d)</span>;
    if (bucket === '15d') return <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-500/15 text-amber-700 border border-amber-500/30">≤ 15 Days ({daysLeft}d)</span>;
    if (bucket === '30d') return <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-500/10 text-amber-700 border border-amber-500/20">≤ 30 Days ({daysLeft}d)</span>;
    if (bucket === '60d') return <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-[#DCE9EA] text-[#52647A] border border-[#DCE9EA]">≤ 60 Days ({daysLeft}d)</span>;
    return <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-500/15 text-[#159B91] border border-emerald-500/30">Safe ({daysLeft}d)</span>;
  }

  async function downloadExpiryPdf() {
    const rep = await api('/reports/expiry');
    downloadReportPdf(rep);
  }

  const buckets = [
    { key: 'expired', label: 'Already Expired', count: summary.expired || 0, cls: 'border-red-500/30 text-red-600' },
    { key: '7', label: 'Within 7 Days', count: summary.within7 || 0, cls: 'border-red-500/20 text-red-600' },
    { key: '15', label: 'Within 15 Days', count: summary.within15 || 0, cls: 'border-amber-500/30 text-amber-700' },
    { key: '30', label: 'Within 30 Days', count: summary.within30 || 0, cls: 'border-amber-500/20 text-amber-700' },
    { key: '60', label: 'Within 60 Days', count: summary.within60 || 0, cls: 'border-[#DCE9EA] text-[#111827]' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Batch-Wise Expiry Management</h2>
          <p className="text-xs text-[#52647A]">Expired batches are automatically blocked at POS billing.</p>
        </div>
        <button
          onClick={downloadExpiryPdf}
          className="px-4 py-2 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-semibold inline-flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> Download Expiry Report (PDF)
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {buckets.map((b) => (
          <button
            key={b.key}
            onClick={() => setWindowFilter(b.key)}
            className={`p-4 rounded-2xl bg-white border text-left transition-all ${b.cls} ${windowFilter === b.key ? 'ring-1 ring-[#20A99D] bg-[#DCE9EA]' : 'hover:bg-[#DCE9EA]/60'}`}
          >
            <div className="text-xs font-medium text-[#52647A]">{b.label}</div>
            <div className="text-2xl font-bold mt-1">{b.count}</div>
            <div className="text-[11px] text-[#52647A]">batches</div>
          </button>
        ))}
      </div>

      <div className="glass-panel rounded-2xl p-4 border border-[#DCE9EA] flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#52647A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by medicine name, batch number, or YYYY-MM-DD..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border text-sm"
          />
        </div>
        <select value={windowFilter} onChange={(e) => setWindowFilter(e.target.value)} className="border rounded-xl px-3 py-2 text-sm">
          <option value="expired">Already Expired</option>
          <option value="7">Expiring in 7 Days</option>
          <option value="15">Expiring in 15 Days</option>
          <option value="30">Expiring in 30 Days</option>
          <option value="60">Expiring in 60 Days</option>
          <option value="all">All Active Batches</option>
        </select>
      </div>

      <div className="glass-panel rounded-2xl border border-[#DCE9EA] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#E7F4F4] text-[#52647A] text-xs uppercase border-b border-[#DCE9EA]">
              <tr>
                <th className="px-4 py-3">Medicine</th>
                <th className="px-4 py-3">Batch No</th>
                <th className="px-4 py-3">Expiry Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Available Qty</th>
                <th className="px-4 py-3 text-right">Stock Value</th>
                <th className="px-4 py-3">Supplier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3A3D45]/60">
              {batches.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-[#52647A]">No batches in this expiry window.</td></tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id} className={b.bucket === 'expired' ? 'bg-red-500/5' : 'hover:bg-[#DCE9EA]/40'}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#111827] flex items-center gap-1.5">
                        {b.bucket === 'expired' && <AlertOctagon className="w-4 h-4 text-red-600 shrink-0" />}
                        {b.medicine_name}
                      </div>
                      <div className="text-xs text-[#52647A]">Rack {b.rack_location || '—'}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#52647A]">{b.batch_number}</td>
                    <td className="px-4 py-3 font-medium text-[#111827]">{b.expiry_date}</td>
                    <td className="px-4 py-3">{badgeForBucket(b.bucket, b.days_left)}</td>
                    <td className="px-4 py-3 text-right font-bold text-[#111827]">{b.available_quantity}</td>
                    <td className="px-4 py-3 text-right text-[#111827]">{formatINR(b.available_quantity * b.purchase_price)}</td>
                    <td className="px-4 py-3 text-xs text-[#52647A]">{b.supplier_name || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
