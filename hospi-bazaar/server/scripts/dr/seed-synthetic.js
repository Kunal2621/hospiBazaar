#!/usr/bin/env node
'use strict';

// Seeds a realistic synthetic HospiBazaar dataset (plus public/private synthetic uploaded files)
// into a disposable local schema for DR backup & restore rehearsal.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

function arg(name, def = '') {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : def;
}

const host = arg('host', '127.0.0.1');
const port = Number(arg('port', '3306'));
const user = arg('user', 'root');
const password = process.env.MYSQL_PWD || '';
const database = arg('db');
const uploadsDir = arg('uploads');

if (!database || !uploadsDir) {
  console.error('Usage: node seed-synthetic.js --host=127.0.0.1 --port=3389 --user=root --db=hb09_src_... --uploads=...');
  process.exit(1);
}
if (!['127.0.0.1', 'localhost', '::1'].includes(host.toLowerCase())) {
  throw new Error('Refusing to seed non-loopback DB host');
}
if (!/^hb09_/i.test(database)) {
  throw new Error('Refusing to seed non-hb09_* database');
}

const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n% Synthetic DR fixture\ntrailer<<>>\n%%EOF\n');
const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde,
]);
const JPG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const WEBP_BYTES = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 \x04\x00\x00\x00\x00\x00\x00\x00', 'binary');

function writeFixtureFile(root, buf, ext, visibility) {
  const name = `${crypto.randomBytes(16).toString('hex')}${ext}`;
  const dir = visibility === 'private' ? path.join(root, 'private') : root;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), buf);
  return { name, size: buf.length };
}

async function main() {
  fs.mkdirSync(path.join(uploadsDir, 'private'), { recursive: true });

  const conn = await mysql.createConnection({
    host, port, user, password, database,
    timezone: 'Z',
    decimalNumbers: true,
  });

  try {
    await conn.query("SET time_zone = '+00:00'");
    const passwordHash = 'scrypt$32768$8$1$00112233445566778899aabbccddeeff$00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';

    const [[cat]] = await conn.query('SELECT id FROM categories WHERE parent_id IS NOT NULL ORDER BY id LIMIT 1');
    const [[termsBuyer]] = await conn.query("SELECT id FROM terms_versions WHERE audience = 'buyer' ORDER BY id DESC LIMIT 1");
    const [[termsSupplier]] = await conn.query("SELECT id FROM terms_versions WHERE audience = 'supplier' ORDER BY id DESC LIMIT 1");

    // Admin + 2 Hospitals + 2 Suppliers
    const [adminR] = await conn.query(
      `INSERT INTO users (full_name, email, mobile, password_hash, user_type, admin_role, status, email_verified_at)
       VALUES ('DR Super Admin', 'admin@hb09.test', '9900000001', ?, 'admin', 'super_admin', 'active', NOW())`,
      [passwordHash]
    );
    const [h1u] = await conn.query(
      `INSERT INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
       VALUES ('DR Hospital One', 'h1@hb09.test', '9900000002', ?, 'hospital_user', 'active', NOW())`,
      [passwordHash]
    );
    const [h2u] = await conn.query(
      `INSERT INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
       VALUES ('DR Hospital Two', 'h2@hb09.test', '9900000003', ?, 'hospital_user', 'active', NOW())`,
      [passwordHash]
    );
    const [s1u] = await conn.query(
      `INSERT INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
       VALUES ('DR Supplier One', 's1@hb09.test', '9900000004', ?, 'supplier_user', 'active', NOW())`,
      [passwordHash]
    );
    const [s2u] = await conn.query(
      `INSERT INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
       VALUES ('DR Supplier Two', 's2@hb09.test', '9900000005', ?, 'supplier_user', 'active', NOW())`,
      [passwordHash]
    );

    const [h1] = await conn.query(
      `INSERT INTO hospitals (hospital_name, hospital_type, registration_number, registered_address, city, state, pincode,
         phone, email, contact_person_name, contact_person_designation, contact_person_mobile, contact_person_email,
         gstin, pan, account_status, verification_status, verified_at, verified_by)
       VALUES ('DR Care Hospital', 'private', 'DR-REG-001', '1 Recovery Blvd', 'Pune', 'Maharashtra', '411001',
         '0201234567', 'org1@hb09.test', 'Dr One', 'Director', '9900000002', 'h1@hb09.test',
         '27DRHAA0001A1Z5', 'DRHAA0001A', 'active', 'verified', NOW(), ?)`,
      [adminR.insertId]
    );
    const [h2] = await conn.query(
      `INSERT INTO hospitals (hospital_name, hospital_type, registration_number, registered_address, city, state, pincode,
         phone, email, contact_person_name, contact_person_designation, contact_person_mobile, contact_person_email,
         gstin, pan, account_status, verification_status, verified_at, verified_by)
       VALUES ('DR Metro Clinic', 'clinic', 'DR-REG-002', '2 Recovery Blvd', 'Bhopal', 'Madhya Pradesh', '462001',
         '0755123456', 'org2@hb09.test', 'Dr Two', 'Manager', '9900000003', 'h2@hb09.test',
         '23DRHAA0002B1Z5', 'DRHAA0002B', 'active', 'verified', NOW(), ?)`,
      [adminR.insertId]
    );
    await conn.query(
      `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status) VALUES
       (?, ?, 'DR Hospital One', '9900000002', 'h1@hb09.test', 'hospital_admin', 'active'),
       (?, ?, 'DR Hospital Two', '9900000003', 'h2@hb09.test', 'hospital_admin', 'active')`,
      [h1.insertId, h1u.insertId, h2.insertId, h2u.insertId]
    );

    const [s1] = await conn.query(
      `INSERT INTO suppliers (company_name, supplier_type, registered_address, city, state, pincode, phone, email, pan, gstin,
         business_proof_type, business_proof_number, has_own_factory, account_status)
       VALUES ('DR MedTech Pvt Ltd', 'manufacturer', '10 Industrial Estate', 'Pune', 'Maharashtra', '411002',
         '0207654321', 'sorg1@hb09.test', 'DRSUP0001A', '27DRSUP0001A1Z5', 'incorporation_certificate', 'CIN-DR-001', 1, 'active')`
    );
    const [s2] = await conn.query(
      `INSERT INTO suppliers (company_name, supplier_type, registered_address, city, state, pincode, phone, email, pan, gstin,
         business_proof_type, business_proof_number, has_own_factory, account_status)
       VALUES ('DR BioEquip Co', 'distributor', '20 Trade Center', 'Delhi', 'Delhi', '110001',
         '0117654321', 'sorg2@hb09.test', 'DRSUP0002B', '07DRSUP0002B1Z5', 'trade_license', 'TL-DR-002', 0, 'active')`
    );
    await conn.query(
      `INSERT INTO supplier_users (supplier_id, user_id, role, status) VALUES (?, ?, 'owner', 'active'), (?, ?, 'owner', 'active')`,
      [s1.insertId, s1u.insertId, s2.insertId, s2u.insertId]
    );
    await conn.query(
      `INSERT INTO supplier_verification (supplier_id, verification_status, verified_at, verified_by) VALUES
       (?, 'verified', NOW(), ?), (?, 'verified', NOW(), ?)`,
      [s1.insertId, adminR.insertId, s2.insertId, adminR.insertId]
    );
    await conn.query('INSERT INTO supplier_categories (supplier_id, category_id) VALUES (?, ?), (?, ?)', [s1.insertId, cat.id, s2.insertId, cat.id]);

    // Terms acceptances
    if (termsBuyer) {
      await conn.query(
        `INSERT INTO terms_acceptances (terms_version_id, hospital_id, accepted_by, ip_address) VALUES (?, ?, ?, '127.0.0.1')`,
        [termsBuyer.id, h1.insertId, h1u.insertId]
      );
    }
    if (termsSupplier) {
      await conn.query(
        `INSERT INTO terms_acceptances (terms_version_id, supplier_id, accepted_by, ip_address) VALUES (?, ?, ?, '127.0.0.1')`,
        [termsSupplier.id, s1.insertId, s1u.insertId]
      );
    }

    // Synthetic uploaded documents (public + private)
    const pubImg = writeFixtureFile(uploadsDir, PNG_BYTES, '.png', 'public');
    const pubBrochure = writeFixtureFile(uploadsDir, PDF_BYTES, '.pdf', 'public');
    const pubWebp = writeFixtureFile(uploadsDir, WEBP_BYTES, '.webp', 'public');
    const privCheque = writeFixtureFile(uploadsDir, JPG_BYTES, '.jpg', 'private');
    const privLicense = writeFixtureFile(uploadsDir, PDF_BYTES, '.pdf', 'private');
    const privInvoice = writeFixtureFile(uploadsDir, PDF_BYTES, '.pdf', 'private');

    await conn.query(
      `INSERT INTO uploaded_files (uploaded_by, original_name, stored_name, mime_type, size_bytes, visibility) VALUES
       (?, 'product-photo.png', ?, 'image/png', ?, 'public'),
       (?, 'brochure.pdf', ?, 'application/pdf', ?, 'public'),
       (?, 'thumb.webp', ?, 'image/webp', ?, 'public'),
       (?, 'cancelled-cheque.jpg', ?, 'image/jpeg', ?, 'private'),
       (?, 'iso-cert.pdf', ?, 'application/pdf', ?, 'private'),
       (?, 'invoice.pdf', ?, 'application/pdf', ?, 'private')`,
      [
        s1u.insertId, pubImg.name, pubImg.size,
        s1u.insertId, pubBrochure.name, pubBrochure.size,
        s2u.insertId, pubWebp.name, pubWebp.size,
        s1u.insertId, privCheque.name, privCheque.size,
        s1u.insertId, privLicense.name, privLicense.size,
        s1u.insertId, privInvoice.name, privInvoice.size,
      ]
    );
    await conn.query(
      `INSERT INTO supplier_bank_accounts (supplier_id, account_holder_name, account_number, ifsc, cancelled_cheque_url)
       VALUES (?, 'DR MedTech Pvt Ltd', '123456789012', 'HDFC0001234', ?)`,
      [s1.insertId, `/files/${privCheque.name}`]
    );
    await conn.query(
      `INSERT INTO supplier_documents (supplier_id, document_type, file_url) VALUES (?, 'iso_13485', ?)`,
      [s1.insertId, `/files/${privLicense.name}`]
    );

    // Products + images + docs
    const [p1] = await conn.query(
      `INSERT INTO products (supplier_id, slug, category_id, name, model_number, unit_price, gst_rate, min_order_qty, stock_status, warranty_months, status, approved_by, approved_at)
       VALUES (?, 'dr-patient-monitor-1', ?, 'DR Patient Monitor', 'DR-PM-1', 45000.00, 12.00, 1, 'in_stock', 24, 'approved', ?, NOW())`,
      [s1.insertId, cat.id, adminR.insertId]
    );
    const [p2] = await conn.query(
      `INSERT INTO products (supplier_id, slug, category_id, name, model_number, unit_price, gst_rate, min_order_qty, stock_status, warranty_months, status, approved_by, approved_at)
       VALUES (?, 'dr-infusion-pump-2', ?, 'DR Infusion Pump', 'DR-IP-2', 18000.50, 18.00, 2, 'in_stock', 12, 'approved', ?, NOW())`,
      [s2.insertId, cat.id, adminR.insertId]
    );
    await conn.query('INSERT INTO product_images (product_id, image_url, sort_order) VALUES (?, ?, 0), (?, ?, 0)', [p1.insertId, `/uploads/${pubImg.name}`, p2.insertId, `/uploads/${pubWebp.name}`]);
    await conn.query("INSERT INTO product_documents (product_id, document_type, file_url) VALUES (?, 'brochure', ?)", [p1.insertId, `/uploads/${pubBrochure.name}`]);

    // RFQ + quotation
    const [rfq] = await conn.query(
      `INSERT INTO rfqs (rfq_number, hospital_id, created_by, title, delivery_address, delivery_city, delivery_state, delivery_pincode, status, quotes_due_by)
       VALUES ('HB-RFQ-900001', ?, ?, 'DR ICU Monitors', '1 Recovery Blvd', 'Pune', 'Maharashtra', '411001', 'quotes_received', DATE_ADD(NOW(), INTERVAL 7 DAY))`,
      [h1.insertId, h1u.insertId]
    );
    const [rfqItem] = await conn.query(
      `INSERT INTO rfq_items (rfq_id, category_id, product_id, item_name, quantity) VALUES (?, ?, ?, 'DR Patient Monitor', 2)`,
      [rfq.insertId, cat.id, p1.insertId]
    );
    await conn.query(`INSERT INTO rfq_recipients (rfq_id, supplier_id, status, responded_at) VALUES (?, ?, 'quoted', NOW())`, [rfq.insertId, s1.insertId]);
    const [quot] = await conn.query(
      `INSERT INTO quotations (rfq_id, supplier_id, submitted_by, delivery_days, valid_until, subtotal, gst_total, total_amount, status)
       VALUES (?, ?, ?, 10, DATE_ADD(CURDATE(), INTERVAL 15 DAY), 88000.00, 10560.00, 98560.00, 'submitted')`,
      [rfq.insertId, s1.insertId, s1u.insertId]
    );
    await conn.query(
      `INSERT INTO quotation_items (quotation_id, rfq_item_id, product_id, brand_model, quantity, unit_price, gst_rate, line_subtotal, line_gst)
       VALUES (?, ?, ?, 'DR-PM-1', 2, 44000.00, 12.00, 88000.00, 10560.00)`,
      [quot.insertId, rfqItem.insertId, p1.insertId]
    );

    // Order 1: Completed intra-state order (payout released) + warranty + service request
    const [o1] = await conn.query(
      `INSERT INTO orders (order_number, po_number, hospital_id, supplier_id, placed_by, source, status,
         subtotal, gst_total, gst_type, cgst_total, sgst_total, igst_total, freight_charge, installation_charge, service_charge, total_amount,
         delivery_address, delivery_city, delivery_state, delivery_pincode, supplier_invoice_number, supplier_invoice_url)
       VALUES ('HB-ORD-900001', 'HB-PO-900001', ?, ?, ?, 'cart', 'completed',
         90000.00, 10800.00, 'intra_state', 5400.00, 5400.00, 0.00, 500.00, 0.00, 0.00, 101300.00,
         '1 Recovery Blvd', 'Pune', 'Maharashtra', '411001', 'INV-DR-001', ?)`,
      [h1.insertId, s1.insertId, h1u.insertId, `/files/${privInvoice.name}`]
    );
    const [oi1] = await conn.query(
      `INSERT INTO order_items (order_id, product_id, item_name, model_number, quantity, unit_price, gst_rate, line_subtotal, line_gst, warranty_months)
       VALUES (?, ?, 'DR Patient Monitor', 'DR-PM-1', 2, 45000.00, 12.00, 90000.00, 10800.00, 24)`,
      [o1.insertId, p1.insertId]
    );
    await conn.query(
      `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES
       (?, NULL, 'pending_supplier_confirmation', ?, 'Order placed'),
       (?, 'pending_supplier_confirmation', 'payment_pending', ?, 'Confirmed'),
       (?, 'payment_pending', 'paid', ?, 'Payment captured'),
       (?, 'paid', 'completed', ?, 'Delivered and confirmed')`,
      [o1.insertId, h1u.insertId, o1.insertId, s1u.insertId, o1.insertId, h1u.insertId, o1.insertId, h1u.insertId]
    );
    await conn.query(
      `INSERT INTO payments (order_id, razorpay_order_id, razorpay_payment_id, amount, currency, method, status, captured_at)
       VALUES (?, 'order_dr_900001', 'pay_dr_900001', 101300.00, 'INR', 'upi', 'captured', NOW())`,
      [o1.insertId]
    );
    await conn.query(
      `INSERT INTO supplier_payouts (order_id, supplier_id, gross_amount, platform_fee_rate, platform_fee, net_amount, status, eligible_at, released_at, bank_reference)
       VALUES (?, ?, 101300.00, 3.00, 2700.00, 98600.00, 'released', NOW(), NOW(), 'UTR-DR-900001')`,
      [o1.insertId, s1.insertId]
    );
    await conn.query(
      `INSERT INTO deliveries (order_id, delivery_type, carrier_name, tracking_reference, dispatched_at, delivered_at, buyer_confirmed_at)
       VALUES (?, 'large_equipment', 'DR Logistics', 'TRK-900001', NOW(), NOW(), NOW())`,
      [o1.insertId]
    );
    const [w1] = await conn.query(
      `INSERT INTO warranties (order_item_id, hospital_id, supplier_id, product_id, model_number, serial_number, purchase_date, warranty_months, expires_on)
       VALUES (?, ?, ?, ?, 'DR-PM-1', 'SN-DR-0001', CURDATE(), 24, DATE_ADD(CURDATE(), INTERVAL 24 MONTH))`,
      [oi1.insertId, h1.insertId, s1.insertId, p1.insertId]
    );
    await conn.query(
      `INSERT INTO service_requests (ticket_number, hospital_id, supplier_id, warranty_id, raised_by, issue_summary, priority, status)
       VALUES ('HB-SR-900001', ?, ?, ?, ?, 'Routine calibration check', 'normal', 'open')`,
      [h1.insertId, s1.insertId, w1.insertId, h1u.insertId]
    );

    // Order 2: Inter-state disputed order with partial refund processed (payout held)
    const [o2] = await conn.query(
      `INSERT INTO orders (order_number, po_number, hospital_id, supplier_id, placed_by, source, status,
         subtotal, gst_total, gst_type, cgst_total, sgst_total, igst_total, total_amount,
         delivery_address, delivery_city, delivery_state, delivery_pincode)
       VALUES ('HB-ORD-900002', 'HB-PO-900002', ?, ?, ?, 'cart', 'delivered',
         36001.00, 6480.18, 'inter_state', 0.00, 0.00, 6480.18, 42481.18,
         '2 Recovery Blvd', 'Bhopal', 'Madhya Pradesh', '462001')`,
      [h2.insertId, s2.insertId, h2u.insertId]
    );
    await conn.query(
      `INSERT INTO order_items (order_id, product_id, item_name, model_number, quantity, unit_price, gst_rate, line_subtotal, line_gst, warranty_months)
       VALUES (?, ?, 'DR Infusion Pump', 'DR-IP-2', 2, 18000.50, 18.00, 36001.00, 6480.18, 12)`,
      [o2.insertId, p2.insertId]
    );
    await conn.query(
      `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES (?, NULL, 'delivered', ?, 'Dispatched and delivered')`,
      [o2.insertId, s2u.insertId]
    );
    const [pay2] = await conn.query(
      `INSERT INTO payments (order_id, razorpay_order_id, razorpay_payment_id, amount, currency, method, status, captured_at)
       VALUES (?, 'order_dr_900002', 'pay_dr_900002', 42481.18, 'INR', 'card', 'partially_refunded', NOW())`,
      [o2.insertId]
    );
    await conn.query(
      `INSERT INTO supplier_payouts (order_id, supplier_id, gross_amount, platform_fee_rate, platform_fee, net_amount, status)
       VALUES (?, ?, 42481.18, 3.00, 1080.03, 41401.15, 'held')`,
      [o2.insertId, s2.insertId]
    );
    const [dis2] = await conn.query(
      `INSERT INTO order_disputes (order_id, raised_by, reason, status) VALUES (?, ?, 'One unit packaging damaged in transit', 'open')`,
      [o2.insertId, h2u.insertId]
    );
    await conn.query(
      `INSERT INTO refunds (payment_id, dispute_id, refund_channel, razorpay_refund_id, idempotency_key, amount, reason, status, gateway_status, requested_by, processed_at)
       VALUES (?, ?, 'razorpay', 'rfnd_dr_900002', ?, 5000.00, 'Partial transit damage credit', 'processed', 'processed', ?, NOW())`,
      [pay2.insertId, dis2.insertId, crypto.randomUUID(), adminR.insertId]
    );

    // Notifications + audit logs
    await conn.query(
      `INSERT INTO notifications (user_id, channel, event_type, title, body, entity_type, entity_id, status)
       VALUES (?, 'email', 'order_placed', 'Synthetic pending email', 'Queued before backup', 'order', ?, 'pending')`,
      [h1u.insertId, o1.insertId]
    );
    await conn.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_values, ip_address)
       VALUES (?, 'dr.seed_created', 'order', ?, '{"synthetic":true}', '127.0.0.1')`,
      [adminR.insertId, o1.insertId]
    );

    console.log(JSON.stringify({ ok: true, database, orders: 2, uploaded_files: 6 }));
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('SEED_SYNTHETIC_ERROR:', err.message);
  process.exit(1);
});
