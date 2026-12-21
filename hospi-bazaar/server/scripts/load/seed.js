'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { hashPassword } = require('../../src/services/password');
const mysql = require('mysql2/promise');
const { assertSafeTarget } = require('./guard');

const SYNTHETIC_PASS = 'LoadTest!2026';
const DEFAULT_MANIFEST = path.join(os.tmpdir(), 'hb08-seed-manifest.json');

const panFor = (prefix, n) => `${prefix}${String(n).padStart(4, '0')}F`;
const gstFor = (stateCode, pan) => `${stateCode}${pan}1Z5`;
const phoneFor = (base, n) => `${base}${String(10000000 + n).slice(-8)}`;

async function main() {
  const dbHost = process.env.DB_HOST || '127.0.0.1';
  const dbPort = Number(process.env.DB_PORT || 3388);
  const dbUser = process.env.DB_USER || 'root';
  const dbPassword = process.env.DB_PASSWORD || '';
  const dbName = process.env.DB_NAME || 'hb08_load_test';
  const manifestPath = process.env.HB08_MANIFEST || DEFAULT_MANIFEST;

  assertSafeTarget({
    baseUrl: 'http://127.0.0.1:4088',
    dbHost,
    dbPort,
    dbName,
    nodeEnv: process.env.NODE_ENV || 'development',
    paymentMode: 'mock',
    smtpHost: '',
  });

  const conn = await mysql.createConnection({
    host: dbHost,
    port: dbPort,
    user: dbUser,
    password: dbPassword,
    database: dbName,
    timezone: 'Z',
    decimalNumbers: true,
  });

  const [[existing]] = await conn.query(
    `SELECT COUNT(*) AS n FROM users WHERE email LIKE '%@hb08.test'`
  );
  if (Number(existing.n) >= 250 && fs.existsSync(manifestPath)) {
    // Ensure existing synthetic accounts use the current scrypt hash if upgraded from legacy bcrypt.
    const [[sampleUser]] = await conn.query(
      `SELECT password_hash FROM users WHERE email = 'h001@hb08.test' LIMIT 1`
    );
    if (sampleUser && !String(sampleUser.password_hash || '').startsWith('scrypt$')) {
      const upgraded = await hashPassword(SYNTHETIC_PASS);
      await conn.query(`UPDATE users SET password_hash = ? WHERE email LIKE '%@hb08.test'`, [upgraded]);
      console.log('Upgraded existing @hb08.test synthetic password hashes to scrypt.');
    }
    console.log(`Already seeded (${existing.n} @hb08.test users). Manifest: ${manifestPath}`);
    await conn.end();
    return;
  }

  console.log('Generating realistic scrypt (N=32768,r=8,p=1) hash for synthetic accounts...');
  const hash = await hashPassword(SYNTHETIC_PASS);

  const [cats] = await conn.query(
    `SELECT id, name, slug FROM categories WHERE parent_id IS NOT NULL AND is_active = 1 ORDER BY id`
  );
  if (!cats.length) {
    throw new Error('No leaf categories found; run db/migrate.js first');
  }
  const primaryCatIds = cats.slice(0, Math.min(8, cats.length)).map((c) => c.id);

  // Admins
  const adminSpecs = [
    { fullName: 'HB08 Super Admin', email: 'admin@hb08.test', mobile: '9000000001', role: 'super_admin' },
    { fullName: 'HB08 Catalog Manager', email: 'catalog@hb08.test', mobile: '9000000002', role: 'catalog_manager' },
  ];
  const admins = [];
  for (const a of adminSpecs) {
    await conn.query(
      `INSERT IGNORE INTO users (full_name, email, mobile, password_hash, user_type, admin_role, status, email_verified_at)
       VALUES (?, ?, ?, ?, 'admin', ?, 'active', NOW())`,
      [a.fullName, a.email, a.mobile, hash, a.role]
    );
    const [[row]] = await conn.query('SELECT id FROM users WHERE email = ?', [a.email]);
    admins.push({ id: row.id, email: a.email, role: a.role });
  }

  // 220 verified hospitals
  const hospitalCount = 220;
  const hospitals = [];
  for (let i = 1; i <= hospitalCount; i += 1) {
    const email = `h${String(i).padStart(3, '0')}@hb08.test`;
    const pan = panFor('HBHSP', i);
    const gstin = gstFor(i % 2 === 0 ? '27' : '23', pan);
    const mobile = phoneFor('91', i);
    await conn.query(
      `INSERT IGNORE INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
       VALUES (?, ?, ?, ?, 'hospital_user', 'active', NOW())`,
      [`Buyer Hospital ${i}`, email, mobile, hash]
    );
    const [[u]] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
    await conn.query(
      `INSERT IGNORE INTO hospitals (hospital_name, hospital_type, registration_number, registered_address, city, state, pincode,
         phone, email, contact_person_name, contact_person_designation, contact_person_mobile, contact_person_email,
         gstin, pan, account_status, verification_status, verified_at, verified_by)
       VALUES (?, 'private', ?, ?, ?, ?, ?, ?, ?, ?, 'Purchase Head', ?, ?, ?, ?, 'active', 'verified', NOW(), ?)`,
      [
        `HB08 Care Hospital ${i}`,
        `HB08-REG-H${i}`,
        `${i} Synthetic Medical Road`,
        i % 2 === 0 ? 'Pune' : 'Bhopal',
        i % 2 === 0 ? 'Maharashtra' : 'Madhya Pradesh',
        i % 2 === 0 ? '411001' : '462001',
        mobile,
        `org-${email}`,
        `Dr Load ${i}`,
        mobile,
        email,
        gstin,
        pan,
        admins[0].id,
      ]
    );
    const [[h]] = await conn.query('SELECT id FROM hospitals WHERE gstin = ?', [gstin]);
    await conn.query(
      `INSERT IGNORE INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status)
       VALUES (?, ?, ?, ?, ?, 'hospital_admin', 'active')`,
      [h.id, u.id, `Buyer Hospital ${i}`, mobile, email]
    );
    hospitals.push({ id: h.id, userId: u.id, email });
  }

  // 30 verified suppliers
  const supplierCount = 30;
  const suppliers = [];
  for (let i = 1; i <= supplierCount; i += 1) {
    const email = `s${String(i).padStart(3, '0')}@hb08.test`;
    const pan = panFor('HBSUP', i);
    const gstin = gstFor(i % 3 === 0 ? '27' : '29', pan);
    const mobile = phoneFor('92', i);
    await conn.query(
      `INSERT IGNORE INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
       VALUES (?, ?, ?, ?, 'supplier_user', 'active', NOW())`,
      [`Supplier Owner ${i}`, email, mobile, hash]
    );
    const [[u]] = await conn.query('SELECT id FROM users WHERE email = ?', [email]);
    await conn.query(
      `INSERT IGNORE INTO suppliers (company_name, supplier_type, registered_address, city, state, pincode, phone, email,
         pan, gstin, business_proof_type, business_proof_number, has_own_factory, account_status)
       VALUES (?, 'manufacturer', ?, ?, ?, ?, ?, ?, ?, ?, 'incorporation_certificate', ?, 1, 'active')`,
      [
        `HB08 MedTech ${i}`,
        `${i} Industrial Estate`,
        i % 3 === 0 ? 'Pune' : 'Bengaluru',
        i % 3 === 0 ? 'Maharashtra' : 'Karnataka',
        i % 3 === 0 ? '411001' : '560001',
        mobile,
        `org-${email}`,
        pan,
        gstin,
        `CIN-HB08-S${i}`,
      ]
    );
    const [[s]] = await conn.query('SELECT id FROM suppliers WHERE gstin = ?', [gstin]);
    await conn.query(
      `INSERT IGNORE INTO supplier_users (supplier_id, user_id, role, status) VALUES (?, ?, 'owner', 'active')`,
      [s.id, u.id]
    );
    await conn.query(
      `INSERT IGNORE INTO supplier_verification (supplier_id, verification_status, verified_at, verified_by)
       VALUES (?, 'verified', NOW(), ?)`,
      [s.id, admins[0].id]
    );
    for (const cid of primaryCatIds) {
      await conn.query(
        `INSERT IGNORE INTO supplier_categories (supplier_id, category_id) VALUES (?, ?)`,
        [s.id, cid]
      );
    }
    suppliers.push({ id: s.id, userId: u.id, email, categoryId: primaryCatIds[0] });
  }

  // 250 approved products
  const products = [];
  const [[brandRow]] = await conn.query(`SELECT id FROM brands LIMIT 1`);
  let brandId = brandRow?.id || null;
  if (!brandId) {
    await conn.query(`INSERT IGNORE INTO brands (name, slug) VALUES ('HB08 Med', 'hb08-med')`);
    const [[br]] = await conn.query(`SELECT id FROM brands WHERE slug = 'hb08-med'`);
    brandId = br.id;
  }

  const productCount = 250;
  for (let i = 1; i <= productCount; i += 1) {
    const sup = suppliers[(i - 1) % suppliers.length];
    const catId = primaryCatIds[(i - 1) % primaryCatIds.length];
    const slug = `hb08-equip-${i}`;
    const price = i <= 200 ? 10000 + (i % 30) * 1000 : 1200 + (i % 10) * 350;
    await conn.query(
      `INSERT IGNORE INTO products (supplier_id, category_id, brand_id, name, slug, model_number, short_description,
         description, specifications, unit_price, gst_rate, min_order_qty, stock_status, warranty_months,
         installation_available, logistics_type, status, approved_by, approved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 12.00, 1, 'in_stock', 12, 0, 'large_equipment', 'approved', ?, NOW())`,
      [
        sup.id,
        catId,
        brandId,
        `HB08 Surgical Unit ${i}`,
        slug,
        `MOD-${String(i).padStart(4, '0')}`,
        `Synthetic catalog item ${i} for local load testing`,
        `Detailed synthetic description for item ${i}`,
        JSON.stringify({ Material: 'Steel', Power: '230V' }),
        price,
        admins[0].id,
      ]
    );
    const [[p]] = await conn.query('SELECT id, slug, unit_price, supplier_id FROM products WHERE slug = ?', [slug]);
    const [[imgCnt]] = await conn.query('SELECT COUNT(*) AS n FROM product_images WHERE product_id = ?', [p.id]);
    if (Number(imgCnt.n) === 0 && i % 5 === 0) {
      await conn.query(
        'INSERT INTO product_images (product_id, image_url, sort_order) VALUES (?, ?, 0)',
        [p.id, `https://127.0.0.1/synthetic-${i}.png`]
      );
    }
    products.push({ id: p.id, slug: p.slug, unitPrice: Number(p.unit_price), supplierId: p.supplier_id, negotiable: Number(p.unit_price) > 5000 });
  }

  // Seed 100 baseline historical completed/paid orders for realistic list pagination load
  const [[ordCnt]] = await conn.query('SELECT COUNT(*) AS n FROM orders');
  if (Number(ordCnt.n) < 100) {
    for (let i = 1; i <= 100; i += 1) {
      const h = hospitals[(i - 1) % 50];
      const p = products[(i - 1) % 50];
      const subtotal = p.unitPrice;
      const gstTotal = Number((subtotal * 0.12).toFixed(2));
      const total = Number((subtotal + gstTotal).toFixed(2));
      const fee = Number((subtotal * 0.03).toFixed(2));
      const net = Number((total - fee).toFixed(2));
      const [or] = await conn.query(
        `INSERT INTO orders (hospital_id, supplier_id, placed_by, source, created_via, status, subtotal, gst_total,
           gst_type, cgst_total, sgst_total, igst_total, total_amount, installation_required,
           delivery_address, delivery_city, delivery_state, delivery_pincode)
         VALUES (?, ?, ?, 'cart', 'online', 'paid', ?, ?, 'inter_state', 0, 0, ?, ?, 0, '1 Seed St', 'Pune', 'Maharashtra', '411001')`,
        [h.id, p.supplierId, h.userId, subtotal, gstTotal, gstTotal, total]
      );
      const oid = or.insertId;
      await conn.query('UPDATE orders SET order_number = ?, po_number = ? WHERE id = ?', [
        `HB-ORD-${String(oid).padStart(6, '0')}`,
        `HB-PO-${String(oid).padStart(6, '0')}`,
        oid,
      ]);
      await conn.query(
        `INSERT INTO order_items (order_id, product_id, item_name, quantity, unit_price, gst_rate, line_subtotal, line_gst, warranty_months)
         VALUES (?, ?, ?, 1, ?, 12.00, ?, ?, 12)`,
        [oid, p.id, `HB08 Surgical Unit ${i}`, subtotal, subtotal, gstTotal]
      );
      await conn.query(
        `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note)
         VALUES (?, NULL, 'paid', ?, 'Seeded baseline order')`,
        [oid, h.userId]
      );
      await conn.query(
        `INSERT INTO payments (order_id, razorpay_order_id, razorpay_payment_id, amount, currency, method, status, captured_at)
         VALUES (?, ?, ?, ?, 'INR', 'mock', 'captured', NOW())`,
        [oid, `order_seed_${oid}`, `pay_seed_${oid}`, total]
      );
      await conn.query(
        `INSERT INTO supplier_payouts (order_id, supplier_id, gross_amount, platform_fee_rate, platform_fee, net_amount, status)
         VALUES (?, ?, ?, 3.00, ?, ?, 'held')`,
        [oid, p.supplierId, total, fee, net]
      );
    }
  }

  // Seed 500 notifications for realistic bell/list queries
  const [[notifCnt]] = await conn.query('SELECT COUNT(*) AS n FROM notifications');
  if (Number(notifCnt.n) < 500) {
    const batch = [];
    for (let i = 1; i <= 500; i += 1) {
      const h = hospitals[(i - 1) % 50];
      batch.push([h.userId, 'in_app', 'seed_event', `Synthetic notice ${i}`, 'Load test baseline', 'sent', new Date()]);
    }
    await conn.query(
      `INSERT INTO notifications (user_id, channel, event_type, title, body, status, sent_at) VALUES ?`,
      [batch]
    );
  }

  const manifest = {
    seededAt: new Date().toISOString(),
    dbName,
    password: SYNTHETIC_PASS,
    admins,
    hospitals,
    suppliers,
    products,
    categoryIds: primaryCatIds,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`Seeded: ${admins.length} admins, ${hospitals.length} hospitals, ${suppliers.length} suppliers, ${products.length} products. Manifest: ${manifestPath}`);
  await conn.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
