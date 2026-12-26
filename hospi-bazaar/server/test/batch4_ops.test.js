'use strict';
const { listingDetails } = require('./fixtures/portalPlan');

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const ExcelJS = require('exceljs');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const { pool } = require('../src/db');
const { priceLines, gstSplit } = require('../src/services/money');
const { reportPeriod } = require('../src/services/reporting');
const { invoiceForOrder } = require('../src/services/invoiceData');

const run = Date.now().toString().slice(-8);
const d4 = run.slice(-4);
const api = (method, url, token) => {
  const r = request(app)[method](url);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};

let adminToken;
let catId;
let h1;
let s1;

before(async () => {
  const [[c]] = await pool.query(`SELECT id FROM categories WHERE slug = 'ot-tables'`);
  catId = c.id;
  const hash = await bcrypt.hash('Pass1234', 4);
  const adminEmail = `b4.admin.${run}@hb.test`;
  await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, admin_role) VALUES ('B4 Admin', ?, '9000000030', ?, 'admin', 'super_admin')`,
    [adminEmail, hash]
  );
  adminToken = (await api('post', '/api/auth/login').send({ email: adminEmail, password: 'Pass1234' })).body.token;

  const hEmail = `b4.h.${run}@hosp.in`;
  const hr = await api('post', '/api/auth/register/hospital').send({
    hospital: {
      hospital_name: 'B4 Hospital', hospital_type: 'private', registration_number: `B4H-${run}`,
      registered_address: '10 Main Road', city: 'Pune', state: 'Maharashtra', pincode: '411001',
      phone: '0202223344', email: hEmail, contact_person_name: 'Dr B4', contact_person_designation: 'MD',
      contact_person_mobile: '9876500031', contact_person_email: hEmail, gstin: `27BFHSP${d4}F1Z5`, pan: `BFHSP${d4}F`,
    },
    user: { full_name: 'Dr B4', email: hEmail, mobile: '9876500031', password: 'Secret123' },
    terms_accepted: true,
  });
  assert.equal(hr.status, 201, JSON.stringify(hr.body));
  await pool.query(`UPDATE hospitals SET verification_status = 'verified' WHERE id = ?`, [hr.body.user.hospitalId]);
  await pool.query(`UPDATE users SET email_verified_at = NOW() WHERE id = ?`, [hr.body.user.id]);
  h1 = { token: hr.body.token, hospitalId: hr.body.user.hospitalId };

  const sEmail = `b4.s.${run}@sup.in`;
  const sr = await api('post', '/api/auth/register/supplier').send({
    supplier: {
      company_name: 'B4 Supplier', supplier_type: 'manufacturer', registered_address: 'Plot 12',
      city: 'Pune', state: 'Maharashtra', pincode: '411001', phone: '0202223355', email: sEmail,
      pan: `BFSUP${d4}B`, gstin: `27BFSUP${d4}B1Z5`, business_proof_type: 'udyam', business_proof_number: `UDY-B4-${run}`,
      has_own_factory: true, factory_address: 'Plot 12 Pune', trademark_number: 'TMB4',
    },
    user: { full_name: 'Sup B4', email: sEmail, mobile: '9123400031', password: 'Secret123' },
    categories: [catId], brands: ['B4Med'], service_locations: [{ state: 'Maharashtra', city: 'Pune' }],
    bank: { account_holder_name: 'B4 Sup', account_number: '123456789012', ifsc: 'HDFC0001234', cancelled_cheque_url: 'https://files.example.com/c.pdf' },
    documents: [{ document_type: 'factory_license', file_url: 'https://files.example.com/f.pdf' }],
    terms_accepted: true,
  });
  assert.equal(sr.status, 201, JSON.stringify(sr.body));
  await pool.query(`UPDATE supplier_verification SET verification_status = 'verified' WHERE supplier_id = ?`, [sr.body.user.supplierId]);
  await pool.query(`UPDATE suppliers SET account_status = 'active' WHERE id = ?`, [sr.body.user.supplierId]);
  s1 = { token: sr.body.token, supplierId: sr.body.user.supplierId };
});

after(async () => {
  await pool.end();
});

test('Batch 4: product contactGuard blocks phone/email/links in descriptions and specifications on create & edit', async () => {
  const baseProd = {
    ...listingDetails,
    category_id: catId, brand: 'B4Med', name: `Clean Bed ${run}`, unit_price: 50000,
    gst_rate: 12, stock_status: 'in_stock', min_order_qty: 1, warranty_months: 12,
  };

  assert.equal((await api('post', '/api/supplier/products', s1.token).send({
    ...baseProd, short_description: 'Call 9876543210 for best price',
  })).status, 400);

  assert.equal((await api('post', '/api/supplier/products', s1.token).send({
    ...baseProd, description: 'Email sales@offplatform.in directly',
  })).status, 400);

  assert.equal((await api('post', '/api/supplier/products', s1.token).send({
    ...baseProd, specifications: { SupportPhone: '9876543210', Motors: '5' },
  })).status, 400);

  const ok = await api('post', '/api/supplier/products', s1.token).send({
    ...baseProd, short_description: '5-function surgical table', specifications: { Motors: '5', Load: '250 kg' },
  });
  assert.equal(ok.status, 201);

  const badEdit = await api('put', `/api/supplier/products/${ok.body.id}`, s1.token).send({
    ...baseProd, specifications: { Contact: 'wa.me/919876543210' },
  });
  assert.equal(badEdit.status, 400);
});

test('Batch 4: GST split, invoice PDF, and Excel Service/Total columns reconcile', async () => {
  const calc = priceLines([{ quantity: 3, unit_price: 10001, gst_rate: 12 }]);
  assert.equal(calc.subtotal, 30003);
  assert.equal(calc.gst_total, 3600.36);
  const intra = gstSplit('Maharashtra', 'Maharashtra', calc.gst_total);
  assert.equal(intra.gst_type, 'intra_state');
  assert.equal(intra.cgst_total + intra.sgst_total, calc.gst_total);

  // Create RFQ -> quote with freight, installation & service -> accept -> pay -> verify invoice & Excel
  const rfq = await api('post', '/api/rfqs', h1.token).send({
    title: `GST Recon ${run}`, delivery_address: '10 Main Road', delivery_city: 'Pune',
    delivery_state: 'Maharashtra', delivery_pincode: '411001',
    items: [{ category_id: catId, item_name: 'ICU Bed', quantity: 3 }],
  });
  const rfqId = rfq.body.id;
  const itemId = (await api('get', `/api/supplier/rfqs/${rfqId}`, s1.token)).body.items[0].id;
  const qRes = await api('post', `/api/supplier/rfqs/${rfqId}/quote`, s1.token).send({
    delivery_days: 7, valid_until: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10),
    freight_charge: 1500, installation_charge: 2000, service_charge: 750,
    items: [{ rfq_item_id: itemId, unit_price: 10001, gst_rate: 12 }],
  });
  assert.equal(qRes.status, 201);
  const acc = await api('post', `/api/rfqs/${rfqId}/accept`, h1.token).send({ quotation_id: qRes.body.id });
  assert.equal(acc.status, 201);
  const oid = acc.body.order.id;
  assert.equal(acc.body.order.total_amount, 37853.36); // 30003 + 3600.36 + 1500 + 2000 + 750

  await api('post', `/api/orders/${oid}/confirm`, s1.token).send({});
  const pay = await api('post', `/api/orders/${oid}/pay`, h1.token);
  await api('post', '/api/payments/mock-capture', h1.token).send({ razorpay_order_id: pay.body.razorpay_order_id });

  const [[orderRow]] = await pool.query('SELECT * FROM orders WHERE id = ?', [oid]);
  const inv = await invoiceForOrder(pool, orderRow);
  assert.ok(inv.pdf.subarray(0, 4).toString('ascii') === '%PDF');

  const today = reportPeriod({ preset: 'today' }).range.to;
  const xlsxRes = await api('get', `/api/reports/orders.xlsx?from=${today}&to=${today}`, adminToken).buffer(true).parse((res, cb) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  assert.equal(xlsxRes.status, 200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsxRes.body);
  const ws = wb.getWorksheet('Orders');
  let matchedRow = null;
  ws.eachRow((r, idx) => {
    if (idx > 1 && r.getCell(1).value === orderRow.order_number) matchedRow = r;
  });
  assert.ok(matchedRow);
  const vals = {};
  ws.getRow(1).eachCell((c, col) => { vals[c.value] = matchedRow.getCell(col).value; });
  assert.equal(vals.Subtotal, 30003);
  assert.equal(vals.GST, 3600.36);
  assert.equal(vals.Freight, 1500);
  assert.equal(vals.Installation, 2000);
  assert.equal(vals.Service, 750);
  assert.equal(vals.Total, 37853.36);
});

test('Batch 4: seed-all refuses production without ALLOW_DEMO_SEED=true', () => {
  assert.throws(() => {
    execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'seed-all.js')], {
      env: { ...process.env, NODE_ENV: 'production', ALLOW_DEMO_SEED: 'false' },
      stdio: 'pipe',
    });
  });
});
