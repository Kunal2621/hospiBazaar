'use strict';

// Builds the invoice PDF for an order. Pure drawing: it takes the data and returns a Buffer.
// Uses the built-in Helvetica font, which has no rupee sign, so amounts are written as "Rs.".
const PDFDocument = require('pdfkit');
const path = require('node:path');
const fs = require('node:fs');

const client = path.resolve(__dirname, '../../../client');
const sourceLogo = path.join(client, 'public/hospi-logo.png');
const logo = fs.existsSync(sourceLogo) ? sourceLogo : path.join(client, 'dist/hospi-logo.png');

const inr = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateText = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen',
  'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const below100 = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const below1000 = (n) => (n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${below100(n % 100)}` : ''}` : below100(n));

/** 1234567.5 -> "Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven Rupees and Fifty Paise Only" (Indian system). */
function amountInWords(amount) {
  const paise = Math.round(Number(amount) * 100);
  let rupees = Math.floor(paise / 100); const p = paise % 100;
  if (rupees === 0 && p === 0) return 'Zero Rupees Only';
  const parts = [];
  for (const [size, name] of [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand']]) {
    if (rupees >= size) { parts.push(`${below1000(Math.floor(rupees / size))} ${name}`); rupees %= size; }
  }
  if (rupees > 0) parts.push(below1000(rupees));
  const r = parts.join(' ');
  return `${r ? `${r} ${r === 'One' ? 'Rupee' : 'Rupees'}` : ''}${r && p ? ' and ' : ''}${p ? `${below100(p)} Paise` : ''} Only`;
}

const INK = '#16231f'; const MUTED = '#5d6b66'; const LINE = '#cfd8d4'; const BRAND = '#4A4A4A'; const TINT = '#eef4f1';

/**
 * d: { number, date, order, supplier, hospital, items, payment, notes[] }
 * order: order_number, po_number, delivery_*, subtotal, gst_total, gst_type, cgst_total, sgst_total, igst_total,
 *        freight_charge, installation_charge, service_charge, total_amount
 */
function buildInvoice(d) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `Invoice ${d.number}`, Author: 'Hospi Bazaar' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);

    const L = 40; const R = 555; const W = R - L;
    const o = d.order;

    // ---- header
    doc.rect(L, 40, W, 54).fill(BRAND);
    doc.roundedRect(L + 6, 44, 124, 46, 4).fill('#ffffff');
    doc.image(logo, L + 13, 47, { width: 110 });
    doc.fillColor('#ffffff').font('Helvetica').fontSize(9)
      .text('Hospital furniture and medical equipment', L + 144, 62, { width: 180 });
    doc.font('Helvetica-Bold').fontSize(15).text('TAX INVOICE', L, 55, { width: W - 14, align: 'right' });
    doc.font('Helvetica').fontSize(8.5).text('Issued on behalf of the supplier', L, 76, { width: W - 14, align: 'right' });

    // ---- invoice facts
    let y = 108;
    doc.fillColor(INK).font('Helvetica').fontSize(9);
    const fact = (label, value, x, yy) => {
      doc.fillColor(MUTED).text(label, x, yy, { width: 90, lineBreak: false });
      doc.fillColor(INK).font('Helvetica-Bold').text(String(value ?? '-'), x + 92, yy, { width: 150, lineBreak: false }).font('Helvetica');
    };
    fact('Invoice number', d.number, L, y); fact('Order number', o.order_number, 300, y);
    fact('Invoice date', dateText(d.date), L, y + 15); fact('PO number', o.po_number || '-', 300, y + 15);
    fact('Place of supply', o.delivery_state, L, y + 30); fact('Supply type', o.gst_type === 'intra_state' ? 'Within state (CGST + SGST)' : 'Between states (IGST)', 300, y + 30);

    // ---- seller and buyer
    y = 170;
    const party = (title, p, x) => {
      doc.rect(x, y, 250, 112).lineWidth(0.7).strokeColor(LINE).stroke();
      doc.rect(x, y, 250, 18).fill(TINT);
      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(8.5).text(title, x + 8, y + 5);
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(10).text(p.name, x + 8, y + 24, { width: 234 });
      doc.font('Helvetica').fontSize(8.5).fillColor(INK)
        .text(`${p.address}, ${p.city}, ${p.state} ${p.pincode}`, x + 8, doc.y + 2, { width: 234 });
      doc.fillColor(MUTED).text(`GSTIN: `, x + 8, doc.y + 3, { continued: true }).fillColor(INK).font('Helvetica-Bold').text(p.gstin || 'Not provided');
      if (p.phone) doc.font('Helvetica').fillColor(MUTED).text(`Phone: ${p.phone}`, x + 8);
    };
    party('SOLD BY (SUPPLIER)', d.supplier, L);
    party('BILLED TO (HOSPITAL)', d.hospital, L + 265);

    y = 292;
    doc.fillColor(MUTED).font('Helvetica').fontSize(8.5).text('Deliver to: ', L, y, { continued: true })
      .fillColor(INK).text(`${o.delivery_address}, ${o.delivery_city}, ${o.delivery_state} ${o.delivery_pincode}`, { width: W - 60 });

    // ---- items table
    const cols = [
      { key: 'n', label: '#', x: L, w: 20, align: 'left' },
      { key: 'name', label: 'Item', x: L + 20, w: 165, align: 'left' },
      { key: 'hsn', label: 'HSN', x: L + 185, w: 45, align: 'left' },
      { key: 'qty', label: 'Qty', x: L + 230, w: 30, align: 'right' },
      { key: 'rate', label: 'Rate (Rs.)', x: L + 260, w: 66, align: 'right' },
      { key: 'taxable', label: 'Taxable (Rs.)', x: L + 326, w: 72, align: 'right' },
      { key: 'gst', label: 'GST', x: L + 398, w: 40, align: 'right' },
      { key: 'total', label: 'Amount (Rs.)', x: L + 438, w: 77, align: 'right' },
    ];
    const head = (yy) => {
      doc.rect(L, yy, W, 20).fill(BRAND);
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8);
      for (const c of cols) doc.text(c.label, c.x + 3, yy + 6, { width: c.w - 6, align: c.align, lineBreak: false });
    };
    y = doc.y + 14; if (y < 318) y = 318;
    head(y); y += 20;
    d.items.forEach((it, i) => {
      doc.font('Helvetica').fontSize(8.5);
      const nameHeight = doc.heightOfString(`${it.item_name}${it.model_number ? `\nModel ${it.model_number}` : ''}`, { width: cols[1].w - 6 });
      const rowH = Math.max(22, nameHeight + 8);
      if (y + rowH > 740) { doc.addPage(); y = 40; head(y); y += 20; }
      const values = {
        n: i + 1, hsn: it.hsn_code || '-', qty: it.quantity, rate: num(it.unit_price), taxable: num(it.line_subtotal),
        gst: `${Number(it.gst_rate)}%`, total: num(Number(it.line_subtotal) + Number(it.line_gst)),
      };
      doc.fillColor(INK);
      for (const c of cols) {
        if (c.key === 'name') doc.font('Helvetica-Bold').text(it.item_name, c.x + 3, y + 5, { width: c.w - 6 }).font('Helvetica').fillColor(MUTED).text(it.model_number ? `Model ${it.model_number}` : '', c.x + 3, doc.y, { width: c.w - 6 }).fillColor(INK);
        else doc.font('Helvetica').text(String(values[c.key]), c.x + 3, y + 5, { width: c.w - 6, align: c.align, lineBreak: false });
      }
      y += rowH;
      doc.moveTo(L, y).lineTo(R, y).lineWidth(0.5).strokeColor(LINE).stroke();
    });

    // ---- totals
    if (y + 190 > 780) { doc.addPage(); y = 40; }
    y += 10;
    const totalsX = L + 300;
    const row = (label, value, bold) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10 : 9).fillColor(bold ? BRAND : INK);
      doc.text(label, totalsX, y, { width: 130, lineBreak: false });
      doc.text(value, totalsX + 130, y, { width: 85, align: 'right', lineBreak: false });
      y += bold ? 20 : 15;
    };
    row('Taxable value', inr(o.subtotal));
    if (o.gst_type === 'intra_state') { row('CGST', inr(o.cgst_total)); row('SGST', inr(o.sgst_total)); } else row('IGST', inr(o.igst_total));
    if (Number(o.freight_charge)) row('Freight (incl. GST)', inr(o.freight_charge));
    if (Number(o.installation_charge)) row('Installation (incl. GST)', inr(o.installation_charge));
    if (Number(o.service_charge)) row('Service (incl. GST)', inr(o.service_charge));
    doc.moveTo(totalsX, y).lineTo(R, y).lineWidth(0.7).strokeColor(BRAND).stroke(); y += 6;
    row('Total payable', inr(o.total_amount), true);

    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text('Amount in words', L, y - 70, { width: 270 });
    doc.font('Helvetica-Bold').fillColor(INK).text(amountInWords(o.total_amount), L, doc.y + 2, { width: 270 });

    // ---- payment and notes
    y = Math.max(y + 8, doc.y + 14);
    doc.font('Helvetica-Bold').fontSize(9).fillColor(BRAND).text('Payment', L, y);
    doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(d.payment, L, doc.y + 2, { width: W });
    if (o.payment_terms) doc.fillColor(MUTED).text(`Terms: ${o.payment_terms}`, L, doc.y + 3, { width: W });
    doc.moveDown(0.8);
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED);
    for (const n of d.notes) doc.text(n, L, doc.y + 1, { width: W });

    doc.end();
  });
}

module.exports = { buildInvoice, amountInWords };
