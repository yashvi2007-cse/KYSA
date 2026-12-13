import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function downloadInvoicePdf(sale) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const store = sale.store || {};

  // Header
  doc.setFillColor(13, 148, 136);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(store.name || 'KYSA Pharmacy', 14, 12);
  doc.setFontSize(9);
  doc.text(`${store.address || ''} ${store.city || ''} ${store.state || ''} ${store.pincode || ''}`.trim(), 14, 18);
  doc.text(`Phone: ${store.contact_number || '—'}  |  GSTIN: ${store.gstin || '—'}  |  DL: ${store.dl_number || '—'}`, 14, 23);

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(12);
  doc.text('TAX INVOICE', 14, 38);
  doc.setFontSize(9.5);
  doc.text(`Invoice No: ${sale.invoice_number}`, 14, 44);
  doc.text(`Date: ${new Date(sale.sale_date).toLocaleString('en-IN')}`, 14, 49);
  doc.text(`Payment: ${sale.payment_method} (${sale.status})`, 14, 54);

  doc.text(`Customer: ${sale.customer_name || 'Walk-in Customer'}`, 125, 44);
  doc.text(`Phone: ${sale.customer_phone || '—'}`, 125, 49);

  autoTable(doc, {
    startY: 60,
    head: [['Medicine', 'Batch', 'Exp', 'Qty', 'MRP', 'Rate', 'Disc%', 'GST', 'Amount']],
    body: (sale.items || []).map((it) => [
      it.medicine_name,
      it.batch_number,
      it.expiry_date,
      it.quantity,
      `₹${Number(it.mrp).toFixed(2)}`,
      `₹${Number(it.selling_price).toFixed(2)}`,
      `${it.discount_percent}%`,
      `₹${Number(it.gst_amount).toFixed(2)}`,
      `₹${Number(it.line_total).toFixed(2)}`,
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [37, 99, 235] },
  });

  const finalY = doc.lastAutoTable.finalY + 8;
  doc.setFontSize(10);
  doc.text(`Subtotal: ₹${Number(sale.subtotal).toFixed(2)}`, 140, finalY);
  doc.text(`Item Discounts: -₹${Number(sale.item_discount_total || 0).toFixed(2)}`, 140, finalY + 5);
  doc.text(`Bill Discount (${sale.bill_discount_percent || 0}%): -₹${Number(sale.bill_discount_amount || 0).toFixed(2)}`, 140, finalY + 10);
  const cgst = (Number(sale.gst_amount || 0) / 2).toFixed(2);
  doc.text(`CGST + SGST (Incl.): ₹${cgst} + ₹${cgst}`, 140, finalY + 15);
  doc.setFontSize(12);
  doc.text(`Total Payable: ₹${Number(sale.total_amount).toFixed(2)}`, 140, finalY + 23);

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(sale.settings?.invoice_footer || 'Thank you for visiting!', 14, finalY + 34);

  doc.save(`${sale.invoice_number}.pdf`);
}

export function downloadReportPdf({ title, columns, rows, storeName = 'KYSA Pharmacy' }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(storeName, 14, 15);
  doc.setFontSize(11);
  doc.setTextColor(37, 99, 235);
  doc.text(title, 14, 22);
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated on ${new Date().toLocaleString('en-IN')}`, 14, 27);

  autoTable(doc, {
    startY: 32,
    head: [columns],
    body: rows.map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c)))),
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [13, 148, 136] },
  });

  doc.save(`${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
}

export function downloadReportCsv({ title, columns, rows }) {
  const escape = (val) => {
    const s = val === null || val === undefined ? '' : String(val);
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [columns.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
