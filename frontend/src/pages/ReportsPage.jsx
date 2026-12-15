import React, { useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { api } from '../lib/api.js';
import { downloadReportPdf, downloadReportCsv } from '../lib/pdf.js';
import { useAuth } from '../context/AuthContext.jsx';

const REPORTS = [
  { id: 'inventory', name: 'Inventory Report', desc: 'All medicines, usable quantities, thresholds, and stock valuation.' },
  { id: 'expiry', name: 'Expiry Report', desc: 'Batch-wise expiry dates, quantities, and expired/near-expiry status.' },
  { id: 'low-stock', name: 'Low-Stock Report', desc: 'Medicines at or below minimum stock threshold with preferred suppliers.' },
  { id: 'purchases', name: 'Purchase Report', desc: 'Wholesale purchase orders, supplier invoices, and payment statuses.' },
  { id: 'daily-sales', name: 'Daily Sales Report', desc: 'Today’s generated invoices, GST collected, and payment methods.' },
  { id: 'monthly-sales', name: 'Monthly Sales Report', desc: 'All sales within the selected date range with discounts and GST.' },
  { id: 'profit-loss', name: 'Profit & Loss Report', desc: 'Revenue, batch-wise COGS, gross profit, expenses, and net profit.' },
  { id: 'suppliers', name: 'Supplier Report', desc: 'Wholesalers, GSTINs, payment terms, and outstanding balances.' },
  { id: 'expenses', name: 'Expense Report', desc: 'Categorized store operating expenses for the selected period.' },
  { id: 'customers', name: 'Customer Transaction Report', desc: 'Customer directory with total spending and credit balances.' },
];

export default function ReportsPage() {
  const { store } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const thirtyAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const [fromDate, setFromDate] = useState(thirtyAgo);
  const [toDate, setToDate] = useState(today);
  const [preview, setPreview] = useState(null);

  async function fetchReport(id) {
    return api(`/reports/${id}?fromDate=${fromDate}&toDate=${toDate}`);
  }

  async function handleDownload(id, format) {
    const rep = await fetchReport(id);
    if (format === 'pdf') downloadReportPdf({ ...rep, storeName: store?.name });
    else downloadReportCsv(rep);
  }

  async function handlePreview(id) {
    const rep = await fetchReport(id);
    setPreview(rep);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Reports & Exports</h2>
          <p className="text-xs text-[#52647A]">Download audit-ready pharmacy reports in PDF and CSV formats.</p>
        </div>
        <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-[#DCE9EA] text-xs">
          <span className="text-[#52647A] font-semibold">Period:</span>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="border-none bg-transparent text-[#111827]" />
          <span className="text-[#52647A]">to</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="border-none bg-transparent text-[#111827]" />
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {REPORTS.map((r) => (
          <div key={r.id} className="glass-panel rounded-2xl p-5 border border-[#DCE9EA] flex flex-col justify-between gap-4">
            <div>
              <h3 className="font-bold text-[#111827] text-sm">{r.name}</h3>
              <p className="text-xs text-[#52647A] mt-1">{r.desc}</p>
            </div>
            <div className="flex items-center gap-2 pt-2 border-t border-[#DCE9EA]">
              <button
                onClick={() => handlePreview(r.id)}
                className="flex-1 py-2 rounded-xl bg-[#E7F4F4] border border-[#DCE9EA] hover:bg-[#DCE9EA] text-[#111827] text-xs font-semibold"
              >
                Preview
              </button>
              <button
                onClick={() => handleDownload(r.id, 'pdf')}
                className="px-3 py-2 rounded-xl btn-3d-primary bg-[#159B91] hover:bg-[#20A99D] text-white text-xs font-bold inline-flex items-center gap-1"
              >
                <FileText className="w-3.5 h-3.5" /> PDF
              </button>
              <button
                onClick={() => handleDownload(r.id, 'csv')}
                className="px-3 py-2 rounded-xl border border-[#DCE9EA] hover:bg-[#DCE9EA] text-[#111827] text-xs font-semibold inline-flex items-center gap-1"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> CSV
              </button>
            </div>
          </div>
        ))}
      </div>

      {preview && (
        <div className="glass-panel rounded-2xl border border-[#DCE9EA] overflow-hidden">
          <div className="px-5 py-3 border-b border-[#DCE9EA] flex items-center justify-between bg-[#E7F4F4]">
            <h3 className="font-bold text-sm text-[#111827]">{preview.title} ({preview.rows.length} rows)</h3>
            <button onClick={() => setPreview(null)} className="text-xs text-[#52647A] hover:text-[#111827] font-semibold">Close Preview</button>
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#E7F4F4] text-[#52647A] uppercase border-b border-[#DCE9EA]">
                <tr>{preview.columns.map((c) => <th key={c} className="px-4 py-2.5">{c}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-[#3A3D45]/60">
                {preview.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#DCE9EA]/40">
                    {row.map((cell, ci) => <td key={ci} className="px-4 py-2 text-[#111827]">{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
