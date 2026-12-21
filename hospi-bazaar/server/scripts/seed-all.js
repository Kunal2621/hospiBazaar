#!/usr/bin/env node
// Idempotent demo data seeder for all Hospi Bazaar panels (Admin, Hospital, Supplier, Marketplace).
// Set HB_DEMO_SEED_PASSWORD in the shell before running node scripts/seed-all.js.
'use strict';

const bcrypt = require('bcryptjs');
const { pool, withTransaction } = require('../src/db');
const { priceLines, gstSplit, round2 } = require('../src/services/money');

const DEMO_PASSWORD = process.env.HB_DEMO_SEED_PASSWORD;

async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    console.error('Refusing to run demo seeder in production. Set ALLOW_DEMO_SEED=true only on an isolated staging/demo database.');
    process.exit(1);
  }
  const [[existing]] = await pool.query(`SELECT id FROM users WHERE email = 'admin@hospibazaar.demo' LIMIT 1`);
  if (existing) {
    console.log('Demo data already seeded (admin@hospibazaar.demo exists). Skipping.');
    await pool.end();
    return;
  }

  if (!DEMO_PASSWORD || DEMO_PASSWORD.length < 12 || Buffer.byteLength(DEMO_PASSWORD) > 72) {
    throw new Error('Set HB_DEMO_SEED_PASSWORD to a password of at least 12 characters and at most 72 UTF-8 bytes.');
  }
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  await withTransaction(async (conn) => {
    // ---------------------------------------------------------------- 1. Admin users
    const createUser = async ({ name, email, mobile, userType, adminRole = null }) => {
      const [r] = await conn.query(
        `INSERT INTO users (full_name, email, mobile, password_hash, user_type, admin_role, status, email_verified_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', NOW())`,
        [name, email, mobile, hash, userType, adminRole]
      );
      return r.insertId;
    };

    const superAdminId = await createUser({ name: 'Arjun Nair', email: 'admin@hospibazaar.demo', mobile: '9000000001', userType: 'admin', adminRole: 'super_admin' });
    const verifierId = await createUser({ name: 'Meera Iyer', email: 'verifier@hospibazaar.demo', mobile: '9000000002', userType: 'admin', adminRole: 'verifier' });
    const catalogAdminId = await createUser({ name: 'Kabir Joshi', email: 'catalog@hospibazaar.demo', mobile: '9000000003', userType: 'admin', adminRole: 'catalog_manager' });
    const supportAdminId = await createUser({ name: 'Priya Menon', email: 'support@hospibazaar.demo', mobile: '9000000004', userType: 'admin', adminRole: 'support' });

    // ---------------------------------------------------------------- 2. Reference lookups
    const [catRows] = await conn.query(`SELECT id, slug FROM categories WHERE parent_id IS NOT NULL`);
    const catBySlug = Object.fromEntries(catRows.map((c) => [c.slug, c.id]));

    const [[buyerTerms]] = await conn.query(`SELECT id FROM terms_versions WHERE audience = 'buyer' ORDER BY id DESC LIMIT 1`);
    const [[supTerms]] = await conn.query(`SELECT id FROM terms_versions WHERE audience = 'supplier' ORDER BY id DESC LIMIT 1`);

    const upsertBrand = async (name) => {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      await conn.query(`INSERT INTO brands (name, slug) VALUES (?, ?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`, [name, slug]);
      const [[b]] = await conn.query(`SELECT LAST_INSERT_ID() AS id`);
      return b.id;
    };
    const brandApex = await upsertBrand('ApexCare');
    const brandMedLine = await upsertBrand('MedLine');
    const brandLifePulse = await upsertBrand('LifePulse');
    const brandSurgiPro = await upsertBrand('SurgiPro');

    // ---------------------------------------------------------------- 3. Suppliers
    const sup1UserId = await createUser({ name: 'Rajesh Sharma', email: 'supplier@hospibazaar.demo', mobile: '9823012345', userType: 'supplier_user' });
    const [s1r] = await conn.query(
      `INSERT INTO suppliers (
        company_name, supplier_type, registered_address, city, state, pincode,
        phone, email, website, pan, gstin, business_proof_type, business_proof_number,
        has_own_factory, factory_address, trademark_number, service_capability_note, account_status
      ) VALUES (
        'Apex MediTech Pvt Ltd', 'manufacturer', 'Plot 42, MIDC Industrial Area', 'Pune', 'Maharashtra', '411018',
        '02027471234', 'sales@apexmeditech.demo', 'https://apexmeditech.example.com', 'AAACA1234M', '27AAACA1234M1Z5',
        'udyam', 'UDYAM-MH-26-0012345', 1, 'Plot 42, MIDC Bhosari, Pune', 'TM-APEX-2021',
        'Pan-India biomedical engineer network for ICU beds, OT tables, and monitors.', 'active'
      )`
    );
    const sup1Id = s1r.insertId;
    await conn.query(`INSERT INTO supplier_users (supplier_id, user_id, role, status) VALUES (?, ?, 'owner', 'active')`, [sup1Id, sup1UserId]);
    await conn.query(
      `INSERT INTO supplier_verification (supplier_id, verification_status, checklist, verified_at, verified_by)
       VALUES (?, 'verified', ?, NOW(), ?)`,
      [sup1Id, JSON.stringify({ gstin_verified: true, pan_verified: true, business_proof_verified: true, bank_cheque_verified: true, factory_license: true, trademark: true, service_capability: true }), verifierId]
    );
    await conn.query(
      `INSERT INTO supplier_bank_accounts (supplier_id, account_holder_name, account_number, ifsc, cancelled_cheque_url, is_primary)
       VALUES (?, 'Apex MediTech Pvt Ltd', '91802001234567', 'HDFC0000123', 'https://files.example.com/apex-cheque.pdf', 1)`,
      [sup1Id]
    );
    await conn.query(
      `INSERT INTO supplier_service_locations (supplier_id, state, city, address, contact_name, contact_phone) VALUES
       (?, 'Maharashtra', 'Pune', 'Plot 42, MIDC Bhosari, Pune', 'Ramesh Kulkarni', '9823012346'),
       (?, 'Madhya Pradesh', 'Bhopal', 'Zone II, MP Nagar, Bhopal', 'Sandeep Tiwari', '9826012347')`,
      [sup1Id, sup1Id]
    );
    await conn.query(
      `INSERT INTO supplier_documents (supplier_id, document_type, file_url) VALUES
       (?, 'factory_license', 'https://files.example.com/apex-factory-license.pdf'),
       (?, 'iso_13485', 'https://files.example.com/apex-iso13485.pdf'),
       (?, 'cancelled_cheque', 'https://files.example.com/apex-cheque.pdf')`,
      [sup1Id, sup1Id, sup1Id]
    );
    for (const c of catRows) {
      await conn.query(`INSERT IGNORE INTO supplier_categories (supplier_id, category_id) VALUES (?, ?)`, [sup1Id, c.id]);
    }
    for (const bId of [brandApex, brandMedLine, brandLifePulse, brandSurgiPro]) {
      await conn.query(`INSERT IGNORE INTO supplier_brands (supplier_id, brand_id) VALUES (?, ?)`, [sup1Id, bId]);
    }
    if (supTerms) await conn.query(`INSERT INTO terms_acceptances (terms_version_id, supplier_id, accepted_by) VALUES (?, ?, ?)`, [supTerms.id, sup1Id, sup1UserId]);

    // Supplier 2: Verified dealer
    const sup2UserId = await createUser({ name: 'Kavita Hegde', email: 'supplier2@hospibazaar.demo', mobile: '9845012345', userType: 'supplier_user' });
    const [s2r] = await conn.query(
      `INSERT INTO suppliers (
        company_name, supplier_type, registered_address, city, state, pincode,
        phone, email, pan, gstin, business_proof_type, business_proof_number,
        has_own_factory, service_capability_note, account_status
      ) VALUES (
        'MedLife Diagnostics & Equipments', 'authorised_dealer', '18 Peenya Industrial Estate', 'Bengaluru', 'Karnataka', '560058',
        '08028391234', 'orders@medlifediag.demo', 'AABCM5678P', '29AABCM5678P1Z2',
        'incorporation_certificate', 'CIN-U33110KA2019PTC123456', 0,
        'Authorised dealer with 48-hour on-site calibration and breakdown support across South & Central India.', 'active'
      )`
    );
    const sup2Id = s2r.insertId;
    await conn.query(`INSERT INTO supplier_users (supplier_id, user_id, role, status) VALUES (?, ?, 'owner', 'active')`, [sup2Id, sup2UserId]);
    await conn.query(
      `INSERT INTO supplier_verification (supplier_id, verification_status, checklist, verified_at, verified_by)
       VALUES (?, 'verified', ?, NOW(), ?)`,
      [sup2Id, JSON.stringify({ gstin_verified: true, pan_verified: true, business_proof_verified: true, bank_cheque_verified: true, dealer_authorisation: true, service_capability: true }), verifierId]
    );
    await conn.query(
      `INSERT INTO supplier_bank_accounts (supplier_id, account_holder_name, account_number, ifsc, cancelled_cheque_url, is_primary)
       VALUES (?, 'MedLife Diagnostics & Equipments', '50200044556677', 'ICIC0000234', 'https://files.example.com/medlife-cheque.pdf', 1)`,
      [sup2Id]
    );
    await conn.query(
      `INSERT INTO supplier_service_locations (supplier_id, state, city, address, contact_name, contact_phone) VALUES
       (?, 'Karnataka', 'Bengaluru', 'Peenya Phase 2, Bengaluru', 'Naveen Rao', '9845098765'),
       (?, 'Madhya Pradesh', 'Indore', 'Vijay Nagar, Indore', 'Aman Jain', '9827098765')`,
      [sup2Id, sup2Id]
    );
    await conn.query(
      `INSERT INTO supplier_documents (supplier_id, document_type, file_url, valid_until) VALUES
       (?, 'dealer_authorisation', 'https://files.example.com/medlife-dealer-auth.pdf', DATE_ADD(CURDATE(), INTERVAL 365 DAY)),
       (?, 'service_proof', 'https://files.example.com/medlife-service.pdf', NULL),
       (?, 'cancelled_cheque', 'https://files.example.com/medlife-cheque.pdf', NULL)`,
      [sup2Id, sup2Id, sup2Id]
    );
    for (const slug of ['hospital-beds', 'patient-monitors-ecg', 'defibrillators-suction', 'infusion-syringe-pumps', 'anaesthesia-neonatal']) {
      if (catBySlug[slug]) await conn.query(`INSERT IGNORE INTO supplier_categories (supplier_id, category_id) VALUES (?, ?)`, [sup2Id, catBySlug[slug]]);
    }
    await conn.query(`INSERT IGNORE INTO supplier_brands (supplier_id, brand_id) VALUES (?, ?)`, [sup2Id, brandLifePulse]);
    if (supTerms) await conn.query(`INSERT INTO terms_acceptances (terms_version_id, supplier_id, accepted_by) VALUES (?, ?, ?)`, [supTerms.id, sup2Id, sup2UserId]);

    // Supplier 3: Pending verification (appears in Admin -> Suppliers queue)
    const sup3UserId = await createUser({ name: 'Harshil Desai', email: 'supplier3@hospibazaar.demo', mobile: '9825012345', userType: 'supplier_user' });
    const [s3r] = await conn.query(
      `INSERT INTO suppliers (
        company_name, supplier_type, registered_address, city, state, pincode,
        phone, email, pan, gstin, business_proof_type, business_proof_number,
        has_own_factory, service_capability_note, account_status
      ) VALUES (
        'CareWell Surgical Systems', 'distributor', '77 Naroda GIDC', 'Ahmedabad', 'Gujarat', '382330',
        '07922811234', 'info@carewellsurgical.demo', 'AAACC9012D', '24AAACC9012D1Z9',
        'trade_license', 'TL-GJ-AMD-2025-881', 0, 'Regional distributor covering Gujarat and Rajasthan.', 'pending'
      )`
    );
    const sup3Id = s3r.insertId;
    await conn.query(`INSERT INTO supplier_users (supplier_id, user_id, role, status) VALUES (?, ?, 'owner', 'active')`, [sup3Id, sup3UserId]);
    await conn.query(`INSERT INTO supplier_verification (supplier_id, verification_status) VALUES (?, 'pending')`, [sup3Id]);
    await conn.query(
      `INSERT INTO supplier_bank_accounts (supplier_id, account_holder_name, account_number, ifsc, cancelled_cheque_url, is_primary)
       VALUES (?, 'CareWell Surgical Systems', '33445566778899', 'SBIN0001234', 'https://files.example.com/carewell-cheque.pdf', 1)`,
      [sup3Id]
    );
    await conn.query(
      `INSERT INTO supplier_documents (supplier_id, document_type, file_url) VALUES
       (?, 'business_proof', 'https://files.example.com/carewell-trade.pdf'),
       (?, 'sourcing_invoice', 'https://files.example.com/carewell-invoice.pdf'),
       (?, 'cancelled_cheque', 'https://files.example.com/carewell-cheque.pdf')`,
      [sup3Id, sup3Id, sup3Id]
    );
    if (catBySlug['autoclaves-ot-equipment']) {
      await conn.query(`INSERT IGNORE INTO supplier_categories (supplier_id, category_id) VALUES (?, ?)`, [sup3Id, catBySlug['autoclaves-ot-equipment']]);
    }
    if (supTerms) await conn.query(`INSERT INTO terms_acceptances (terms_version_id, supplier_id, accepted_by) VALUES (?, ?, ?)`, [supTerms.id, sup3Id, sup3UserId]);

    // ---------------------------------------------------------------- 4. Hospitals & team
    const hospAdminUserId = await createUser({ name: 'Dr. Ananya Roy', email: 'hospital@hospibazaar.demo', mobile: '9871122334', userType: 'hospital_user' });
    const buyerUserId = await createUser({ name: 'Vikram Patel', email: 'buyer@hospibazaar.demo', mobile: '9871122335', userType: 'hospital_user' });
    const biomedUserId = await createUser({ name: 'Neha Verma', email: 'biomed@hospibazaar.demo', mobile: '9871122336', userType: 'hospital_user' });

    const [h1r] = await conn.query(
      `INSERT INTO hospitals (
        hospital_name, hospital_type, registration_number, registered_address, city, state, pincode,
        phone, email, website, contact_person_name, contact_person_designation, contact_person_mobile,
        contact_person_email, gstin, pan, account_status, verification_status, verified_at, verified_by
      ) VALUES (
        'City Care Multi-Speciality Hospital', 'private', 'HOSP-MP-2024-9981', '15 Arera Hills, Near Link Road',
        'Bhopal', 'Madhya Pradesh', '462011', '07554001234', 'procurement@citycare.demo', 'https://citycare.example.com',
        'Dr. Ananya Roy', 'Medical Director', '9871122334', 'hospital@hospibazaar.demo',
        '23AAACH8765K1Z8', 'AAACH8765K', 'active', 'verified', NOW(), ?
      )`,
      [verifierId]
    );
    const hosp1Id = h1r.insertId;
    await conn.query(
      `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status) VALUES
       (?, ?, 'Dr. Ananya Roy', '9871122334', 'hospital@hospibazaar.demo', 'hospital_admin', 'active'),
       (?, ?, 'Vikram Patel',   '9871122335', 'buyer@hospibazaar.demo',    'purchase_manager', 'active'),
       (?, ?, 'Neha Verma',     '9871122336', 'biomed@hospibazaar.demo',   'biomedical_engineer', 'active')`,
      [hosp1Id, hospAdminUserId, hosp1Id, buyerUserId, hosp1Id, biomedUserId]
    );
    if (buyerTerms) await conn.query(`INSERT INTO terms_acceptances (terms_version_id, hospital_id, accepted_by) VALUES (?, ?, ?)`, [buyerTerms.id, hosp1Id, hospAdminUserId]);

    // Hospital 2: Under review (appears in Admin -> Hospitals queue)
    const hosp2UserId = await createUser({ name: 'Dr. Rohan Kulkarni', email: 'hospital2@hospibazaar.demo', mobile: '9826011223', userType: 'hospital_user' });
    const [h2r] = await conn.query(
      `INSERT INTO hospitals (
        hospital_name, hospital_type, registration_number, registered_address, city, state, pincode,
        phone, email, contact_person_name, contact_person_designation, contact_person_mobile,
        contact_person_email, gstin, pan, account_status, verification_status
      ) VALUES (
        'Sunrise Trauma & Care Centre', 'trust', 'HOSP-MP-2025-4410', '22 AB Road, Vijay Nagar',
        'Indore', 'Madhya Pradesh', '452010', '07314002211', 'admin@sunrisetrauma.demo',
        'Dr. Rohan Kulkarni', 'Chief Medical Officer', '9826011223', 'hospital2@hospibazaar.demo',
        '23AABCS1122M1Z4', 'AABCS1122M', 'active', 'under_review'
      )`
    );
    const hosp2Id = h2r.insertId;
    await conn.query(
      `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status)
       VALUES (?, ?, 'Dr. Rohan Kulkarni', '9826011223', 'hospital2@hospibazaar.demo', 'hospital_admin', 'active')`,
      [hosp2Id, hosp2UserId]
    );
    if (buyerTerms) await conn.query(`INSERT INTO terms_acceptances (terms_version_id, hospital_id, accepted_by) VALUES (?, ?, ?)`, [buyerTerms.id, hosp2Id, hosp2UserId]);

    // ---------------------------------------------------------------- 5. Products (approved, pending_approval, draft)
    const addProduct = async (p) => {
      const [r] = await conn.query(
        `INSERT INTO products (
          supplier_id, category_id, brand_id, name, slug, model_number, sku,
          short_description, description, specifications, unit_price, gst_rate, hsn_code,
          min_order_qty, stock_status, lead_time_days, warranty_months, installation_available,
          logistics_type, status, approved_by, approved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          p.supplier_id, p.category_id, p.brand_id, p.name, p.slug, p.model_number, p.sku,
          p.short_description, p.description, JSON.stringify(p.specifications), p.unit_price, p.gst_rate, p.hsn_code,
          p.min_order_qty, p.stock_status, p.lead_time_days, p.warranty_months, p.installation_available,
          p.logistics_type, p.status, p.status === 'approved' ? catalogAdminId : null, p.status === 'approved' ? new Date() : null,
        ]
      );
      if (p.image_url) {
        await conn.query(`INSERT INTO product_images (product_id, image_url, sort_order) VALUES (?, ?, 0)`, [r.insertId, p.image_url]);
      }
      return r.insertId;
    };

    const prodBedId = await addProduct({
      supplier_id: sup1Id, category_id: catBySlug['hospital-beds'], brand_id: brandApex,
      name: 'ICU 5-Function Motorized Hospital Bed', slug: 'icu-5-function-motorized-bed-1',
      model_number: 'APEX-HB-500', sku: 'HB-500-ICU', hsn_code: '94029010',
      short_description: 'Full electric ICU bed with Linak actuators, CPR quick release, and cardiac chair position.',
      description: 'Anti-bacterial ABS side rails and epoxy-coated steel frame with 5 motorized functions including Trendelenburg and height adjustment.',
      specifications: { 'Safe Working Load': '250 kg', Actuators: 'Linak (Denmark)', Castors: '125mm Central Locking', CPR: 'Instant Manual Release' },
      unit_price: 58000, gst_rate: 12, min_order_qty: 1, stock_status: 'in_stock', lead_time_days: 5, warranty_months: 24,
      installation_available: 1, logistics_type: 'large_equipment', status: 'approved',
      image_url: 'https://images.unsplash.com/photo-1586773860418-d37222d8fce3?auto=format&fit=crop&w=800&q=80',
    });

    const prodMonitorId = await addProduct({
      supplier_id: sup1Id, category_id: catBySlug['patient-monitors-ecg'], brand_id: brandLifePulse,
      name: '12.1-inch Multi-Parameter Patient Monitor', slug: '12-inch-multi-parameter-patient-monitor-2',
      model_number: 'APEX-MON-12', sku: 'MON-12-MP', hsn_code: '90181990',
      short_description: '6-parameter vital signs monitor with high-res TFT touch display and 4-hour battery backup.',
      description: 'ECG, Respiration, SpO2, NIBP, 2-Channel Temp, and Pulse Rate with 72-hour trend storage and arrhythmia detection.',
      specifications: { Display: '12.1-inch Color TFT', Battery: '4 hours rechargeable', Parameters: 'ECG, NIBP, SpO2, Resp, Temp, PR' },
      unit_price: 32500, gst_rate: 12, min_order_qty: 1, stock_status: 'in_stock', lead_time_days: 3, warranty_months: 12,
      installation_available: 1, logistics_type: 'small_parcel', status: 'approved',
      image_url: 'https://images.unsplash.com/photo-1516549655169-df83a0774514?auto=format&fit=crop&w=800&q=80',
    });

    const prodOtId = await addProduct({
      supplier_id: sup1Id, category_id: catBySlug['ot-tables'], brand_id: brandSurgiPro,
      name: 'Electro-Hydraulic Operating Table (Universal OT)', slug: 'electro-hydraulic-operating-table-3',
      model_number: 'APEX-OT-900', sku: 'OT-900-EH', hsn_code: '94029090',
      short_description: 'Universal surgical table with longitudinal sliding for C-arm access and kidney bridge elevator.',
      description: 'Automated electro-hydraulic movements with corded handset and auxiliary floor control. Radiotranslucent top for fluoroscopy.',
      specifications: { 'Table Length': '2050 mm', 'Max Weight': '300 kg', 'C-Arm Slide': '300 mm' },
      unit_price: 135000, gst_rate: 12, min_order_qty: 1, stock_status: 'in_stock', lead_time_days: 7, warranty_months: 36,
      installation_available: 1, logistics_type: 'large_equipment', status: 'approved',
      image_url: 'https://images.unsplash.com/photo-1579684385127-1ef15d508118?auto=format&fit=crop&w=800&q=80',
    });

    await addProduct({
      supplier_id: sup1Id, category_id: catBySlug['examination-couches'], brand_id: brandMedLine,
      name: '2-Section Clinical Examination Couch', slug: '2-section-clinical-examination-couch-4',
      model_number: 'APEX-EC-100', sku: 'EC-100-2S', hsn_code: '94029010',
      short_description: 'Heavy-duty examination couch with gas-spring ratchet backrest and antimicrobial upholstery.',
      description: 'Precision CRCA rectangular steel tube frame with 60mm high-density foam cushion and paper roll holder.',
      specifications: { Dimensions: '1830 x 600 x 780 mm', Finish: 'Epoxy powder coated' },
      unit_price: 9500, gst_rate: 12, min_order_qty: 1, stock_status: 'in_stock', lead_time_days: 3, warranty_months: 12,
      installation_available: 0, logistics_type: 'large_equipment', status: 'approved',
      image_url: 'https://images.unsplash.com/photo-1538108149393-fbbd81895907?auto=format&fit=crop&w=800&q=80',
    });

    const prodStretcherId = await addProduct({
      supplier_id: sup1Id, category_id: catBySlug['stretchers-trolleys'], brand_id: brandMedLine,
      name: 'Emergency Patient Transfer Stretcher Trolley', slug: 'emergency-transfer-stretcher-trolley-5',
      model_number: 'APEX-STR-200', sku: 'STR-200-EM', hsn_code: '94029010',
      short_description: 'Removable stretcher top with collapsible side rails, oxygen cage, and IV pole.',
      description: 'Rugged tubular construction with 150mm diagonal locking castors for smooth emergency transit.',
      specifications: { 'Weight Capacity': '180 kg', Castors: '150 mm PU non-marking' },
      unit_price: 18500, gst_rate: 12, min_order_qty: 1, stock_status: 'in_stock', lead_time_days: 2, warranty_months: 12,
      installation_available: 0, logistics_type: 'large_equipment', status: 'approved',
      image_url: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=800&q=80',
    });

    const prodDefibId = await addProduct({
      supplier_id: sup2Id, category_id: catBySlug['defibrillators-suction'], brand_id: brandLifePulse,
      name: 'Biphasic Defibrillator with Monitor & Pacer', slug: 'biphasic-defibrillator-monitor-pacer-6',
      model_number: 'ML-DEF-200', sku: 'DEF-200-BP', hsn_code: '90189099',
      short_description: '200J biphasic defibrillator with AED mode, synchronous cardioversion, and non-invasive pacing.',
      description: 'Compact emergency defibrillator featuring 7-inch color display, thermal recorder, and adult/pediatric paddles.',
      specifications: { Energy: '2 to 200 Joules', 'Charge Time': '< 5 sec to 200J', Display: '7-inch TFT' },
      unit_price: 145000, gst_rate: 12, min_order_qty: 1, stock_status: 'in_stock', lead_time_days: 4, warranty_months: 24,
      installation_available: 1, logistics_type: 'small_parcel', status: 'approved',
      image_url: 'https://images.unsplash.com/photo-1581595220892-b0739db3ba8c?auto=format&fit=crop&w=800&q=80',
    });

    const prodPumpId = await addProduct({
      supplier_id: sup2Id, category_id: catBySlug['infusion-syringe-pumps'], brand_id: brandLifePulse,
      name: 'Dual-Channel Syringe Infusion Pump', slug: 'dual-channel-syringe-infusion-pump-7',
      model_number: 'ML-SYR-2CH', sku: 'SYR-2CH-INF', hsn_code: '90189019',
      short_description: 'High-precision dual syringe pump supporting 5ml to 60ml syringes with anti-bolus system.',
      description: 'Stackable ICU syringe pump with drug library, occlusion pressure monitoring, and 8-hour battery.',
      specifications: { Syringes: '5, 10, 20, 30, 50/60 ml', Accuracy: '±2%', 'Flow Rate': '0.1 to 1500 ml/h' },
      unit_price: 24000, gst_rate: 12, min_order_qty: 1, stock_status: 'in_stock', lead_time_days: 3, warranty_months: 18,
      installation_available: 0, logistics_type: 'small_parcel', status: 'approved',
      image_url: 'https://images.unsplash.com/photo-1582719471384-894fbb16e074?auto=format&fit=crop&w=800&q=80',
    });

    // Pending approval product (Admin -> Product Approval)
    await addProduct({
      supplier_id: sup1Id, category_id: catBySlug['autoclaves-ot-equipment'], brand_id: brandSurgiPro,
      name: 'Vertical Steam Autoclave 75 Litre (Triple Walled)', slug: 'vertical-steam-autoclave-75l-8',
      model_number: 'APEX-AC-75', sku: 'AC-75-SS', hsn_code: '84192010',
      short_description: 'SS-304 stainless steel vertical sterilizer with digital PID controller and low-water cutoff.',
      description: 'Fully automatic steam sterilization cycle up to 134°C with radial locking wing-nut lid and safety pressure gauge.',
      specifications: { Capacity: '75 Litres', Chamber: 'SS-304 Grade', Pressure: '15–20 PSI' },
      unit_price: 64000, gst_rate: 12, min_order_qty: 1, stock_status: 'made_to_order', lead_time_days: 10, warranty_months: 12,
      installation_available: 1, logistics_type: 'large_equipment', status: 'pending_approval',
    });

    // Draft product (Supplier -> Products)
    await addProduct({
      supplier_id: sup1Id, category_id: catBySlug['bedside-lockers-patient-furniture'], brand_id: brandMedLine,
      name: 'ABS Bedside Locker with Swivel Overbed Table', slug: 'abs-bedside-locker-table-9',
      model_number: 'APEX-BL-10', sku: 'BL-10-ABS', hsn_code: '94029010',
      short_description: 'Molded ABS bedside cabinet with drawer, towel rail, and hidden swivel dining tray.',
      description: 'Easy-to-sanitize hospital ward bedside locker.',
      specifications: { Material: 'Virgin ABS', Dimensions: '480 x 480 x 760 mm' },
      unit_price: 4200, gst_rate: 12, min_order_qty: 2, stock_status: 'in_stock', lead_time_days: 3, warranty_months: 12,
      installation_available: 0, logistics_type: 'small_parcel', status: 'draft',
    });

    // ---------------------------------------------------------------- 6. Negotiations & Cart
    // Open negotiation awaiting supplier reply
    const [n1r] = await conn.query(
      `INSERT INTO negotiations (product_id, buyer_id, supplier_id, started_by_user_id, quantity, listed_price, status, expires_at)
       VALUES (?, ?, ?, ?, 2, 135000, 'open', DATE_ADD(NOW(), INTERVAL 6 DAY))`,
      [prodOtId, hosp1Id, sup1Id, hospAdminUserId]
    );
    await conn.query(
      `INSERT INTO negotiation_messages (negotiation_id, sender, sender_user_id, offer_amount, note) VALUES
       (?, 'buyer', ?, 120000, 'Procuring 2 OT tables for new surgical wing. Can we close at ₹1.20L each?'),
       (?, 'supplier', ?, 128000, 'We can offer ₹1,28,000 including on-site installation in Bhopal.'),
       (?, 'buyer', ?, 125000, 'Meet us at ₹1,25,000 per unit and we will confirm today.')`,
      [n1r.insertId, hospAdminUserId, n1r.insertId, sup1UserId, n1r.insertId, buyerUserId]
    );

    // Agreed negotiation with active 72h price lock
    const [n2r] = await conn.query(
      `INSERT INTO negotiations (product_id, buyer_id, supplier_id, started_by_user_id, quantity, listed_price, status, agreed_price, expires_at, closed_at)
       VALUES (?, ?, ?, ?, 3, 58000, 'agreed', 54000, DATE_ADD(NOW(), INTERVAL 7 DAY), NOW())`,
      [prodBedId, hosp1Id, sup1Id, buyerUserId]
    );
    await conn.query(
      `INSERT INTO negotiation_messages (negotiation_id, sender, sender_user_id, offer_amount, note, is_acceptance) VALUES
       (?, 'buyer', ?, 53000, 'Need 3 ICU beds for expansion.', 0),
       (?, 'supplier', ?, 54000, 'Best possible rate for 3 units is ₹54,000.', 0),
       (?, 'buyer', ?, NULL, 'Agreed at ₹54,000 per bed.', 1)`,
      [n2r.insertId, buyerUserId, n2r.insertId, sup1UserId, n2r.insertId, buyerUserId]
    );

    // Cart for hospital@hospibazaar.demo
    const [cartRes] = await conn.query(`INSERT INTO carts (hospital_id, user_id) VALUES (?, ?)`, [hosp1Id, hospAdminUserId]);
    await conn.query(
      `INSERT INTO cart_items (cart_id, product_id, quantity, unit_price) VALUES (?, ?, 2, 32500)`,
      [cartRes.insertId, prodMonitorId]
    );

    // ---------------------------------------------------------------- 7. RFQs & Quotations
    // RFQ 1: Open with 2 quotations to compare
    const [r1] = await conn.query(
      `INSERT INTO rfqs (rfq_number, hospital_id, created_by, title, delivery_address, delivery_city, delivery_state, delivery_pincode,
         required_within_days, warranty_years_required, installation_required, notes, quotes_due_by, status)
       VALUES ('HB-RFQ-000001', ?, ?, 'ICU Ward Expansion — Beds & Monitors', '15 Arera Hills, Near Link Road', 'Bhopal', 'Madhya Pradesh', '462011',
         15, 2.0, 1, 'Need delivery and installation in our new 4-bed ICU wing.', DATE_ADD(NOW(), INTERVAL 5 DAY), 'open')`,
      [hosp1Id, hospAdminUserId]
    );
    const rfq1Id = r1.insertId;
    const [ri1] = await conn.query(
      `INSERT INTO rfq_items (rfq_id, category_id, product_id, item_name, quantity, specifications) VALUES
       (?, ?, ?, 'ICU 5-Function Motorized Hospital Bed', 4, 'Linak actuators, central locking castors'),
       (?, ?, ?, '12.1-inch Multi-Parameter Patient Monitor', 4, '6-parameter with wall mount')`,
      [rfq1Id, catBySlug['hospital-beds'], prodBedId, rfq1Id, catBySlug['patient-monitors-ecg'], prodMonitorId]
    );
    const rfq1Item1 = ri1.insertId;
    const rfq1Item2 = ri1.insertId + 1;
    await conn.query(`INSERT INTO rfq_recipients (rfq_id, supplier_id, status, responded_at) VALUES (?, ?, 'quoted', NOW()), (?, ?, 'quoted', NOW())`, [rfq1Id, sup1Id, rfq1Id, sup2Id]);

    // Quote from Supplier 1 on RFQ 1
    const q1Calc = priceLines([
      { quantity: 4, unit_price: 55000, gst_rate: 12 },
      { quantity: 4, unit_price: 30500, gst_rate: 12 },
    ]);
    const [q1r] = await conn.query(
      `INSERT INTO quotations (rfq_id, supplier_id, submitted_by, freight_charge, installation_charge, service_charge, warranty_months,
         service_terms, delivery_days, payment_terms, valid_until, notes, subtotal, gst_total, total_amount, status)
       VALUES (?, ?, ?, 4000, 2500, 0, 24, 'On-site preventive maintenance twice a year.', 10, '100% online via Hospi Bazaar',
         DATE_ADD(CURDATE(), INTERVAL 15 DAY), 'Ready stock available in Pune warehouse.', ?, ?, ?, 'submitted')`,
      [rfq1Id, sup1Id, sup1UserId, q1Calc.subtotal, q1Calc.gst_total, round2(q1Calc.subtotal + q1Calc.gst_total + 6500)]
    );
    await conn.query(
      `INSERT INTO quotation_items (quotation_id, rfq_item_id, product_id, brand_model, quantity, unit_price, gst_rate, line_subtotal, line_gst) VALUES
       (?, ?, ?, 'ApexCare APEX-HB-500', 4, 55000, 12, ?, ?),
       (?, ?, ?, 'LifePulse APEX-MON-12', 4, 30500, 12, ?, ?)`,
      [q1r.insertId, rfq1Item1, prodBedId, q1Calc.lines[0].line_subtotal, q1Calc.lines[0].line_gst,
       q1r.insertId, rfq1Item2, prodMonitorId, q1Calc.lines[1].line_subtotal, q1Calc.lines[1].line_gst]
    );

    // Quote from Supplier 2 on RFQ 1
    const q2Calc = priceLines([
      { quantity: 4, unit_price: 56500, gst_rate: 12 },
      { quantity: 4, unit_price: 29500, gst_rate: 12 },
    ]);
    const [q2r] = await conn.query(
      `INSERT INTO quotations (rfq_id, supplier_id, submitted_by, freight_charge, installation_charge, service_charge, warranty_months,
         service_terms, delivery_days, payment_terms, valid_until, notes, subtotal, gst_total, total_amount, status)
       VALUES (?, ?, ?, 3000, 0, 0, 24, '48-hour engineer response SLA.', 7, '100% online via Hospi Bazaar',
         DATE_ADD(CURDATE(), INTERVAL 15 DAY), 'Free installation included.', ?, ?, ?, 'submitted')`,
      [rfq1Id, sup2Id, sup2UserId, q2Calc.subtotal, q2Calc.gst_total, round2(q2Calc.subtotal + q2Calc.gst_total + 3000)]
    );
    await conn.query(
      `INSERT INTO quotation_items (quotation_id, rfq_item_id, product_id, brand_model, quantity, unit_price, gst_rate, line_subtotal, line_gst) VALUES
       (?, ?, NULL, 'MedLine ICU-5F', 4, 56500, 12, ?, ?),
       (?, ?, NULL, 'LifePulse LP-12', 4, 29500, 12, ?, ?)`,
      [q2r.insertId, rfq1Item1, q2Calc.lines[0].line_subtotal, q2Calc.lines[0].line_gst,
       q2r.insertId, rfq1Item2, q2Calc.lines[1].line_subtotal, q2Calc.lines[1].line_gst]
    );

    // RFQ 2: Open awaiting supplier quotes
    const [r2] = await conn.query(
      `INSERT INTO rfqs (rfq_number, hospital_id, created_by, title, delivery_address, delivery_city, delivery_state, delivery_pincode,
         required_within_days, warranty_years_required, installation_required, notes, quotes_due_by, status)
       VALUES ('HB-RFQ-000002', ?, ?, 'Emergency Casualty Defibrillator Requirement', '15 Arera Hills, Near Link Road', 'Bhopal', 'Madhya Pradesh', '462011',
         10, 2.0, 1, 'Need AED mode and adult/pediatric paddles.', DATE_ADD(NOW(), INTERVAL 6 DAY), 'open')`,
      [hosp1Id, buyerUserId]
    );
    await conn.query(
      `INSERT INTO rfq_items (rfq_id, category_id, product_id, item_name, quantity, specifications)
       VALUES (?, ?, ?, 'Biphasic Defibrillator with Monitor & Pacer', 2, '200J biphasic with thermal printer')`,
      [r2.insertId, catBySlug['defibrillators-suction'], prodDefibId]
    );
    await conn.query(`INSERT INTO rfq_recipients (rfq_id, supplier_id, status) VALUES (?, ?, 'sent'), (?, ?, 'viewed')`, [r2.insertId, sup1Id, r2.insertId, sup2Id]);

    // RFQ 3: Awarded (links to Order 1)
    const [r3] = await conn.query(
      `INSERT INTO rfqs (rfq_number, hospital_id, created_by, title, delivery_address, delivery_city, delivery_state, delivery_pincode,
         required_within_days, warranty_years_required, installation_required, status)
       VALUES ('HB-RFQ-000003', ?, ?, 'OT Table Procurement — Theatre 2', '15 Arera Hills, Near Link Road', 'Bhopal', 'Madhya Pradesh', '462011',
         14, 3.0, 1, 'awarded')`,
      [hosp1Id, hospAdminUserId]
    );
    const [ri3] = await conn.query(
      `INSERT INTO rfq_items (rfq_id, category_id, product_id, item_name, quantity, specifications)
       VALUES (?, ?, ?, 'Electro-Hydraulic Operating Table (Universal OT)', 1, 'C-arm compatible')`,
      [r3.insertId, catBySlug['ot-tables'], prodOtId]
    );
    await conn.query(`INSERT INTO rfq_recipients (rfq_id, supplier_id, status, responded_at) VALUES (?, ?, 'quoted', NOW())`, [r3.insertId, sup1Id]);
    const [q3r] = await conn.query(
      `INSERT INTO quotations (rfq_id, supplier_id, submitted_by, freight_charge, installation_charge, service_charge, warranty_months,
         delivery_days, valid_until, subtotal, gst_total, total_amount, status)
       VALUES (?, ?, ?, 0, 0, 0, 36, 7, DATE_ADD(CURDATE(), INTERVAL 10 DAY), 135000, 16200, 151200, 'accepted')`,
      [r3.insertId, sup1Id, sup1UserId]
    );
    await conn.query(
      `INSERT INTO quotation_items (quotation_id, rfq_item_id, product_id, brand_model, quantity, unit_price, gst_rate, line_subtotal, line_gst)
       VALUES (?, ?, ?, 'SurgiPro APEX-OT-900', 1, 135000, 12, 135000, 16200)`,
      [q3r.insertId, ri3.insertId, prodOtId]
    );
    await conn.query(`UPDATE rfqs SET awarded_quotation_id = ? WHERE id = ?`, [q3r.insertId, r3.insertId]);

    // ---------------------------------------------------------------- 8. Orders across every lifecycle stage
    const seedOrder = async ({
      idx, supplierId, supplierState, placedBy, source, createdVia = 'online', rfqId = null, quotationId = null,
      status, installationRequired = 0, items, freight = 0, installation = 0, service = 0,
      invoiceNum = null, paymentStatus = null, payoutStatus = null, bankRef = null,
      delivery = null,
    }) => {
      const { lines, subtotal, gst_total } = priceLines(items);
      const total = round2(subtotal + gst_total + freight + installation + service);
      const split = gstSplit(supplierState, 'Madhya Pradesh', gst_total);
      const ordNum = `HB-ORD-${String(idx).padStart(6, '0')}`;
      const poNum = `HB-PO-${String(idx).padStart(6, '0')}`;

      const [or] = await conn.query(
        `INSERT INTO orders (order_number, po_number, hospital_id, supplier_id, placed_by, source, created_via, rfq_id, quotation_id,
           status, subtotal, gst_total, gst_type, cgst_total, sgst_total, igst_total, freight_charge, installation_charge,
           service_charge, total_amount, installation_required, delivery_address, delivery_city, delivery_state, delivery_pincode,
           supplier_invoice_number)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '15 Arera Hills, Near Link Road', 'Bhopal', 'Madhya Pradesh', '462011', ?)`,
        [ordNum, poNum, hosp1Id, supplierId, placedBy, source, createdVia, rfqId, quotationId,
         status, subtotal, gst_total, split.gst_type, split.cgst_total, split.sgst_total, split.igst_total,
         freight, installation, service, total, installationRequired, invoiceNum]
      );
      const orderId = or.insertId;

      const orderItemIds = [];
      for (const l of lines) {
        const [oir] = await conn.query(
          `INSERT INTO order_items (order_id, product_id, item_name, model_number, quantity, unit_price, gst_rate, line_subtotal, line_gst, warranty_months)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [orderId, l.product_id, l.item_name, l.model_number, l.quantity, l.unit_price, l.gst_rate, l.line_subtotal, l.line_gst, l.warranty_months]
        );
        orderItemIds.push({ id: oir.insertId, ...l });
      }

      await conn.query(
        `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note)
         VALUES (?, NULL, ?, ?, 'Order seeded in demo dataset')`,
        [orderId, status, placedBy]
      );

      if (paymentStatus === 'captured') {
        await conn.query(
          `INSERT INTO payments (order_id, razorpay_order_id, razorpay_payment_id, amount, method, status, captured_at)
           VALUES (?, ?, ?, ?, 'netbanking', 'captured', NOW())`,
          [orderId, `mock_ord_${ordNum}`, `mock_pay_${ordNum}`, total]
        );
      }

      if (payoutStatus) {
        const fee = round2((subtotal * 3) / 100);
        const net = round2(total - fee);
        await conn.query(
          `INSERT INTO supplier_payouts (order_id, supplier_id, gross_amount, platform_fee_rate, platform_fee, net_amount, status, eligible_at, released_at, bank_reference)
           VALUES (?, ?, ?, 3.00, ?, ?, ?, ?, ?, ?)`,
          [
            orderId, supplierId, total, fee, net, payoutStatus,
            ['eligible', 'released'].includes(payoutStatus) ? new Date() : null,
            payoutStatus === 'released' ? new Date() : null,
            bankRef,
          ]
        );
      }

      if (delivery) {
        await conn.query(
          `INSERT INTO deliveries (order_id, delivery_type, carrier_name, tracking_reference, dispatched_at, delivered_at, buyer_confirmed_at, installed_at, installation_confirmed_at, auto_confirm_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            orderId, delivery.type, delivery.carrier, delivery.tracking,
            delivery.dispatched ? new Date(Date.now() - 5 * 864e5) : null,
            delivery.delivered ? new Date(Date.now() - 2 * 864e5) : null,
            delivery.buyerConfirmed ? new Date(Date.now() - 1 * 864e5) : null,
            delivery.installed ? new Date(Date.now() - 1 * 864e5) : null,
            delivery.installConfirmed ? new Date() : null,
            delivery.autoConfirmDays ? new Date(Date.now() + delivery.autoConfirmDays * 864e5) : null,
          ]
        );
      }

      return { orderId, ordNum, total, orderItemIds };
    };

    // Order 1: Completed + Released payout + Warranty
    const o1 = await seedOrder({
      idx: 1, supplierId: sup1Id, supplierState: 'Maharashtra', placedBy: hospAdminUserId,
      source: 'rfq', rfqId: r3.insertId, quotationId: q3r.insertId,
      status: 'completed', installationRequired: 1, invoiceNum: 'APEX/2026/0014',
      items: [{ product_id: prodOtId, item_name: 'Electro-Hydraulic Operating Table (Universal OT)', model_number: 'APEX-OT-900', quantity: 1, unit_price: 135000, gst_rate: 12, warranty_months: 36 }],
      paymentStatus: 'captured', payoutStatus: 'released', bankRef: 'UTR26091844210',
      delivery: { type: 'large_equipment', carrier: 'Safexpress', tracking: 'SFX998812', dispatched: true, delivered: true, buyerConfirmed: true, installed: true, installConfirmed: true },
    });

    // Order 2: Completed + Eligible payout (Admin -> Payouts ready to release!) + Warranty
    const o2 = await seedOrder({
      idx: 2, supplierId: sup2Id, supplierState: 'Karnataka', placedBy: buyerUserId,
      source: 'cart', status: 'completed', installationRequired: 0, invoiceNum: 'MLD/2026/0192',
      items: [{ product_id: prodDefibId, item_name: 'Biphasic Defibrillator with Monitor & Pacer', model_number: 'ML-DEF-200', quantity: 1, unit_price: 145000, gst_rate: 12, warranty_months: 24 }],
      paymentStatus: 'captured', payoutStatus: 'eligible',
      delivery: { type: 'small_parcel', carrier: 'Blue Dart', tracking: 'BD77221044', dispatched: true, delivered: true, buyerConfirmed: true },
    });

    // Order 3: Delivered with OPEN DISPUTE (Admin -> Disputes)
    const o3 = await seedOrder({
      idx: 3, supplierId: sup1Id, supplierState: 'Maharashtra', placedBy: hospAdminUserId,
      source: 'cart', status: 'delivered', installationRequired: 1, invoiceNum: 'APEX/2026/0021',
      items: [{ product_id: prodMonitorId, item_name: '12.1-inch Multi-Parameter Patient Monitor', model_number: 'APEX-MON-12', quantity: 2, unit_price: 32500, gst_rate: 12, warranty_months: 12 }],
      paymentStatus: 'captured', payoutStatus: 'held',
      delivery: { type: 'small_parcel', carrier: 'TCI Express', tracking: 'TCI449012', dispatched: true, delivered: true },
    });
    await conn.query(
      `INSERT INTO order_disputes (order_id, raised_by, reason, status)
       VALUES (?, ?, 'One monitor unit arrived without the adult SpO2 sensor cable and wall-mount bracket.', 'open')`,
      [o3.orderId, biomedUserId]
    );

    // Order 4: Paid (Supplier -> Orders to dispatch!)
    await seedOrder({
      idx: 4, supplierId: sup1Id, supplierState: 'Maharashtra', placedBy: buyerUserId,
      source: 'cart', status: 'paid', installationRequired: 1,
      items: [{ product_id: prodBedId, item_name: 'ICU 5-Function Motorized Hospital Bed', model_number: 'APEX-HB-500', quantity: 2, unit_price: 58000, gst_rate: 12, warranty_months: 24 }],
      paymentStatus: 'captured', payoutStatus: 'held',
    });

    // Order 5: Pending Supplier Confirmation (Supplier -> Orders to confirm!)
    await seedOrder({
      idx: 5, supplierId: sup1Id, supplierState: 'Maharashtra', placedBy: hospAdminUserId,
      source: 'cart', status: 'pending_supplier_confirmation', installationRequired: 0,
      items: [{ product_id: prodStretcherId, item_name: 'Emergency Patient Transfer Stretcher Trolley', model_number: 'APEX-STR-200', quantity: 3, unit_price: 18500, gst_rate: 12, warranty_months: 12 }],
    });

    // Order 6: Payment Pending (Hospital -> Orders needing payment!)
    const o6 = await seedOrder({
      idx: 6, supplierId: sup2Id, supplierState: 'Karnataka', placedBy: buyerUserId,
      source: 'cart', status: 'payment_pending', installationRequired: 0,
      items: [{ product_id: prodPumpId, item_name: 'Dual-Channel Syringe Infusion Pump', model_number: 'ML-SYR-2CH', quantity: 2, unit_price: 24000, gst_rate: 12, warranty_months: 18 }],
    });

    // Manual Order Request (Cart > ₹5,00,000 -> Admin -> Manual Requests)
    await conn.query(
      `INSERT INTO manual_order_requests (hospital_id, requested_by, source, cart_snapshot, total_amount, status)
       VALUES (?, ?, 'cart', ?, 907200.00, 'new')`,
      [
        hosp1Id, hospAdminUserId,
        JSON.stringify({
          installation_required: true,
          delivery: { address: '15 Arera Hills, Near Link Road', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462011' },
          items: [{
            product_id: prodOtId, supplier_id: sup1Id, name: 'Electro-Hydraulic Operating Table (Universal OT)',
            model_number: 'APEX-OT-900', quantity: 6, unit_price: 135000, gst_rate: 12, warranty_months: 36,
          }],
        }),
      ]
    );

    // ---------------------------------------------------------------- 9. Warranties & Service Requests
    const [w1r] = await conn.query(
      `INSERT INTO warranties (order_item_id, hospital_id, supplier_id, product_id, model_number, serial_number, purchase_date, installation_date, warranty_months, expires_on)
       VALUES (?, ?, ?, ?, 'APEX-OT-900', 'SN-OT-2026-0041', DATE_SUB(CURDATE(), INTERVAL 30 DAY), DATE_SUB(CURDATE(), INTERVAL 25 DAY), 36, DATE_ADD(CURDATE(), INTERVAL 35 MONTH))`,
      [o1.orderItemIds[0].id, hosp1Id, sup1Id, prodOtId]
    );
    const [w2r] = await conn.query(
      `INSERT INTO warranties (order_item_id, hospital_id, supplier_id, product_id, model_number, serial_number, purchase_date, installation_date, warranty_months, expires_on)
       VALUES (?, ?, ?, ?, 'ML-DEF-200', 'SN-DEF-2026-0118', DATE_SUB(CURDATE(), INTERVAL 15 DAY), DATE_SUB(CURDATE(), INTERVAL 12 DAY), 24, DATE_ADD(CURDATE(), INTERVAL 23 MONTH))`,
      [o2.orderItemIds[0].id, hosp1Id, sup2Id, prodDefibId]
    );

    const [sr1] = await conn.query(
      `INSERT INTO service_requests (ticket_number, hospital_id, supplier_id, warranty_id, raised_by, issue_summary, description, priority, status)
       VALUES ('HB-SR-000001', ?, ?, ?, ?, 'Auxiliary floor control panel intermittent response',
         'Table height button on the floor panel responds only after multiple presses; hand remote works normally.', 'high', 'in_progress')`,
      [hosp1Id, sup1Id, w1r.insertId, biomedUserId]
    );
    await conn.query(
      `INSERT INTO service_request_updates (service_request_id, user_id, message, new_status) VALUES
       (?, ?, 'Acknowledged. Assigning Bhopal biomedical engineer Sandeep Tiwari.', 'acknowledged'),
       (?, ?, 'Engineer scheduled for visit tomorrow at 11:00 AM with spare control module.', 'in_progress')`,
      [sr1.insertId, sup1UserId, sr1.insertId, sup1UserId]
    );

    await conn.query(
      `INSERT INTO service_requests (ticket_number, hospital_id, supplier_id, warranty_id, raised_by, issue_summary, description, priority, status)
       VALUES ('HB-SR-000002', ?, ?, ?, ?, 'Routine 200J discharge calibration check',
         'Requesting scheduled preventive calibration check for casualty defibrillator.', 'normal', 'open')`,
      [hosp1Id, sup2Id, w2r.insertId, biomedUserId]
    );

    // ---------------------------------------------------------------- 10. Notifications & Audit Logs
    await conn.query(
      `INSERT INTO notifications (user_id, channel, event_type, title, body, entity_type, entity_id, status, sent_at) VALUES
       (?, 'in_app', 'product_submitted', 'Product pending approval: Vertical Steam Autoclave 75 Litre', 'Review and approve under Product approval.', 'product', NULL, 'sent', NOW()),
       (?, 'in_app', 'dispute_opened', 'Dispute raised on HB-ORD-000003', 'Missing SpO2 sensor cable reported by City Care Hospital.', 'order', ?, 'sent', NOW()),
       (?, 'in_app', 'payout_eligible', 'Payout ready for HB-ORD-000002', '₹1,58,050 eligible for release to MedLife Diagnostics.', 'order', ?, 'sent', NOW()),
       (?, 'in_app', 'negotiation_offer', 'Counter offer on Electro-Hydraulic Operating Table', 'City Care Hospital offered ₹1,25,000 per unit for 2.', 'negotiation', ?, 'sent', NOW()),
       (?, 'in_app', 'rfq_received', 'New RFQ HB-RFQ-000002: Emergency Casualty Defibrillator Requirement', 'Deliver to Bhopal. Send your quotation.', 'rfq', ?, 'sent', NOW()),
       (?, 'in_app', 'quotation_received', '2 quotations received on HB-RFQ-000001', 'Compare quotes for ICU Ward Expansion — Beds & Monitors.', 'rfq', ?, 'sent', NOW()),
       (?, 'in_app', 'order_status', 'HB-ORD-000006 awaiting payment', 'Complete payment for Dual-Channel Syringe Infusion Pump.', 'order', ?, 'sent', NOW())`,
      [superAdminId, superAdminId, o3.orderId, superAdminId, o2.orderId, sup1UserId, n1r.insertId, sup1UserId, r2.insertId, hospAdminUserId, rfq1Id, hospAdminUserId, o6.orderId]
    );

    await conn.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_values) VALUES
       (?, 'supplier.verified', 'supplier', ?, '{"company":"Apex MediTech Pvt Ltd"}'),
       (?, 'hospital.verified', 'hospital', ?, '{"hospital":"City Care Multi-Speciality Hospital"}'),
       (?, 'payout.released', 'payout', ?, '{"bank_reference":"UTR26091844210"}')`,
      [verifierId, sup1Id, verifierId, hosp1Id, supportAdminId, o1.orderId]
    );

    console.log('Seeded full demo data successfully!');
  });

  await pool.end();
}

main().catch(async (err) => {
  console.error('Seed failed:', err);
  try { await pool.end(); } catch (_) {}
  process.exit(1);
});
