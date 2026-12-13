import React, { useState } from 'react';
import { Printer, Download, Bluetooth, X, FileText } from 'lucide-react';
import { downloadInvoicePdf } from '../lib/pdf.js';
import { formatINR } from '../lib/api.js';

export default function InvoiceModal({ sale, onClose }) {
  const [format, setFormat] = useState('a4');
  const [btStatus, setBtStatus] = useState('');

  if (!sale) return null;
  const store = sale.store || {};
  const cgst = Number(sale.gst_amount || 0) / 2;

  async function handleBluetoothPrint() {
    if (!navigator.bluetooth) {
      setBtStatus('Web Bluetooth is not supported in this browser. Use Chrome/Edge or standard Print.');
      return;
    }
    try {
      setBtStatus('Searching for Bluetooth thermal printer...');
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb'],
      });
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService('000018f0-0000-1000-8000-00805f9b34fb');
      const char = await service.getCharacteristic('00002af1-0000-1000-8000-00805f9b34fb');

      const lines = [
        `${store.name || 'KYSA PHARMACY'}\n`,
        `${store.address || ''}\n`,
        `GSTIN: ${store.gstin || '-'}\n`,
        `--------------------------------\n`,
        `Inv: ${sale.invoice_number}\n`,
        `Cust: ${sale.customer_name}\n`,
        `--------------------------------\n`,
        ...(sale.items || []).map(
          (i) => `${i.medicine_name.slice(0, 18)} x${i.quantity}  Rs.${Number(i.line_total).toFixed(2)}\n`
        ),
        `--------------------------------\n`,
        `TOTAL: Rs.${Number(sale.total_amount).toFixed(2)}\n`,
        `Pay: ${sale.payment_method}\n\n\n`,
      ].join('');

      const encoder = new TextEncoder();
      await char.writeValue(encoder.encode(lines));
      setBtStatus(`Printed to ${device.name}`);
    } catch (err) {
      setBtStatus(err.message || 'Bluetooth print cancelled');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="bg-white border border-[#DCE9EA] rounded-2xl shadow-2xl w-full max-w-3xl my-8 overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE9EA] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="w-6 h-6 text-[#159B91]" strokeWidth={2.5} />
            <h3 className="font-bold text-[#111827]">Invoice {sale.invoice_number}</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-[#E7F4F4] border border-[#DCE9EA] p-1 text-xs font-medium">
              <button
                onClick={() => setFormat('a4')}
                className={`px-3 py-1 rounded-lg ${format === 'a4' ? 'bg-[#DCE9EA] text-[#111827]' : 'text-[#52647A]'}`}
              >
                A4 Preview
              </button>
              <button
                onClick={() => setFormat('thermal')}
                className={`px-3 py-1 rounded-lg ${format === 'thermal' ? 'bg-[#DCE9EA] text-[#111827]' : 'text-[#52647A]'}`}
              >
                80mm Thermal
              </button>
            </div>

            <button
              onClick={() => downloadInvoicePdf(sale)}
              className="px-3 py-2 rounded-xl border border-[#DCE9EA] hover:bg-[#DCE9EA] text-[#111827] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" /> PDF
            </button>
            <button
              onClick={() => window.print()}
              className="px-3 py-2 rounded-xl bg-[#159B91] hover:bg-[#20A99D] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" /> Print (USB/Network)
            </button>
            <button
              onClick={handleBluetoothPrint}
              className="px-3 py-2 rounded-xl border border-[#DCE9EA] hover:bg-[#DCE9EA] text-[#111827] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Bluetooth className="w-4 h-4" /> Bluetooth
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg text-[#52647A] hover:bg-[#DCE9EA]">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {btStatus && (
          <div className="px-5 py-2 bg-[#E7F4F4] text-[#52647A] text-xs border-b border-[#DCE9EA]">
            {btStatus}
          </div>
        )}

        {/* Print Preview Sheet (kept crisp white paper for accurate print output) */}
        <div className="p-6 bg-[#ECEFF2] flex justify-center max-h-[75vh] overflow-y-auto">
          <div
            id="printable-invoice"
            className={`bg-white text-slate-900 border border-[#DCE9EA] rounded-xl shadow-sm p-6 ${
              format === 'thermal' ? 'w-[320px] text-xs font-mono' : 'w-full text-sm'
            }`}
          >
            <div className="text-center border-b border-dashed border-[#DCE9EA] pb-4 mb-4">
              <h2 className="font-bold text-lg text-slate-900">{store.name || 'KYSA Pharmacy'}</h2>
              <p className="text-slate-600 text-xs">
                {[store.address, store.city, store.state, store.pincode].filter(Boolean).join(', ')}
              </p>
              <p className="text-slate-600 text-xs mt-0.5">
                Ph: {store.contact_number || '—'} | GSTIN: {store.gstin || '—'} | DL: {store.dl_number || '—'}
              </p>
            </div>

            <div className="flex justify-between text-xs mb-4 gap-4">
              <div>
                <p><span className="text-slate-500">Invoice:</span> <strong>{sale.invoice_number}</strong></p>
                <p><span className="text-slate-500">Date:</span> {new Date(sale.sale_date).toLocaleString('en-IN')}</p>
                <p><span className="text-slate-500">Payment:</span> {sale.payment_method} ({sale.status})</p>
              </div>
              <div className="text-right">
                <p><span className="text-slate-500">Customer:</span> <strong>{sale.customer_name}</strong></p>
                <p><span className="text-slate-500">Phone:</span> {sale.customer_phone || '—'}</p>
              </div>
            </div>

            <table className="w-full text-left border-collapse mb-4">
              <thead>
                <tr className="border-y border-[#DCE9EA] text-slate-500 text-xs">
                  <th className="py-2">Medicine</th>
                  {format === 'a4' && <th className="py-2">Batch / Exp</th>}
                  <th className="py-2 text-right">Qty</th>
                  <th className="py-2 text-right">Rate</th>
                  <th className="py-2 text-right">Amt</th>
                </tr>
              </thead>
              <tbody>
                {(sale.items || []).map((item) => (
                  <tr key={item.id} className="border-b border-slate-100">
                    <td className="py-2 pr-2">
                      <div className="font-medium text-slate-800">{item.medicine_name}</div>
                      {format === 'thermal' && (
                        <div className="text-[10px] text-slate-500">B:{item.batch_number} E:{item.expiry_date}</div>
                      )}
                    </td>
                    {format === 'a4' && (
                      <td className="py-2 text-xs text-slate-600">
                        {item.batch_number} <br />
                        <span className="text-[11px] text-slate-400">Exp: {item.expiry_date}</span>
                      </td>
                    )}
                    <td className="py-2 text-right">{item.quantity}</td>
                    <td className="py-2 text-right">{formatINR(item.selling_price)}</td>
                    <td className="py-2 text-right font-medium">{formatINR(item.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex justify-end">
              <div className="w-full max-w-xs space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatINR(sale.subtotal)}</span>
                </div>
                {Number(sale.item_discount_total) > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Item Discounts</span>
                    <span>-{formatINR(sale.item_discount_total)}</span>
                  </div>
                )}
                {Number(sale.bill_discount_amount) > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Bill Discount ({sale.bill_discount_percent}%)</span>
                    <span>-{formatINR(sale.bill_discount_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-500">
                  <span>CGST + SGST (Included)</span>
                  <span>{formatINR(cgst)} + {formatINR(cgst)}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-slate-900 border-t border-[#DCE9EA] pt-2">
                  <span>Total Payable</span>
                  <span>{formatINR(sale.total_amount)}</span>
                </div>
              </div>
            </div>

            <p className="text-center text-[11px] text-slate-500 mt-6 pt-3 border-t border-dashed border-[#DCE9EA]">
              {sale.settings?.invoice_footer || 'Get Well Soon!'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
