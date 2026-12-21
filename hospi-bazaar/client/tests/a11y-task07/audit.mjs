// Cross-browser UI consistency & accessibility audit for HospiBazaar Task 07.
// Network-blocked synthetic fixtures; zero .env, zero external origins, zero writes to real DBs.
//
// Usage (from hospi-bazaar/):
//   $env:PLAYWRIGHT_BROWSERS_PATH = "$env:TEMP\hb021-browsers"
//   $env:HB_PLAYWRIGHT_PATH = "$env:TEMP\hb01-browser\node_modules\playwright-core"
//   node client/tests/a11y-task07/audit.mjs

import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const require = createRequire(import.meta.url);
const pw = require(process.env.HB_PLAYWRIGHT_PATH || 'playwright-core');

const ONLY_BROWSER = process.env.HB_BROWSER || ''; // '', 'chromium', 'firefox', 'webkit'
const OUT_JSON = process.env.HB_OUT_JSON || '';

const server = await createServer({
  root: 'client',
  configFile: false,
  envFile: false,
  plugins: [react()],
  server: { host: '127.0.0.1', port: 0, hmr: false, open: false },
});

const SYNTHETIC_USERS = {
  hospital_admin: {
    id: 101, type: 'hospital_user', hospitalId: 10, hospitalRole: 'hospital_admin',
    fullName: 'Dr. Meera Nair', email: 'meera.nair@example.test', mobile: '9876543210', emailVerified: true,
  },
  supplier_owner: {
    id: 201, type: 'supplier_user', supplierId: 20, supplierRole: 'owner',
    fullName: 'Rajesh Kulkarni', email: 'rajesh@example.test', mobile: '9876501234', emailVerified: true,
  },
  super_admin: {
    id: 301, type: 'admin', adminRole: 'super_admin',
    fullName: 'Ananya Verma', email: 'admin@example.test', mobile: '9876598765', emailVerified: true,
  },
};

function makeProducts(page = 1, q = '') {
  if (q === 'empty') return { products: [], total: 0, page, pages: 1, limit: 12 };
  const items = Array.from({ length: page === 1 ? 6 : 2 }, (_, idx) => {
    const id = (page - 1) * 12 + idx + 1;
    return {
      id,
      slug: id === 1 ? 'icu-bed-pro' : `equipment-${id}`,
      name: id === 1 ? 'Electric ICU Bed Pro' : `Hospital Equipment Item ${id}`,
      brand_name: 'CareLine Med',
      category_name: 'ICU Beds',
      category_slug: 'icu-beds',
      unit_price: 45000 + id * 5000,
      gst_rate: 12,
      company_name: 'Apex MedTech Pvt Ltd',
      supplier_city: 'Pune',
      negotiable: id % 2 === 1,
      image_url: null,
    };
  });
  return { products: items, total: 14, page, pages: 2, limit: 12 };
}

function makeMockHandler(state) {
  return async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== new URL(state.baseURL).origin) {
      return route.abort();
    }
    if (!url.pathname.startsWith('/api/')) {
      return route.continue();
    }
    const path = url.pathname.slice(4);
    const q = url.searchParams;

    // Delay hook for loading-state test
    if (state.delayApi && path === '/products') {
      await new Promise((r) => setTimeout(r, 800));
    }

    if (path === '/events') {
      return route.fulfill({ status: 204, body: '' });
    }
    if (path === '/auth/me') {
      return state.user
        ? route.fulfill({ json: { user: state.user } })
        : route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
    }
    if (path === '/auth/login') {
      return route.fulfill({ status: 401, json: { error: 'Invalid credentials', fields: { email: 'Check your email address' } } });
    }
    if (path === '/auth/resend-verification') {
      return route.fulfill({ json: { ok: true } });
    }
    if (path === '/notifications/unread-count') {
      return route.fulfill({ json: { unread: state.bellError ? 0 : 2 } });
    }
    if (path === '/notifications') {
      if (state.bellError) return route.fulfill({ status: 500, json: { error: 'Notifications unavailable' } });
      return route.fulfill({
        json: {
          unread: 2,
          notifications: [
            { id: 1, title: 'New quotation received', body: 'Apex MedTech quoted HB-RFQ-00012', entity_type: 'rfq', entity_id: 1, is_read: false, created_at: '2026-12-18T10:00:00Z' },
            { id: 2, title: 'Order dispatched', body: 'ORD-00045 is in transit', entity_type: 'order', entity_id: 1, is_read: true, created_at: '2026-12-17T08:00:00Z' },
          ],
        },
      });
    }
    if (path.match(/^\/notifications\/.*\/read/)) return route.fulfill({ json: { ok: true } });
    if (path === '/categories') {
      return route.fulfill({
        json: {
          categories: [
            { id: 1, name: 'Hospital furniture', slug: 'hospital-furniture', children: [{ id: 11, name: 'ICU Beds', slug: 'icu-beds' }, { id: 12, name: 'OT Tables', slug: 'ot-tables' }] },
            { id: 2, name: 'Medical equipment', slug: 'medical-equipment', children: [{ id: 21, name: 'Patient Monitors', slug: 'patient-monitors' }] },
          ],
        },
      });
    }
    if (path === '/products') {
      if (state.productsMode === 'error') {
        return route.fulfill({ status: 503, json: { error: 'Service temporarily unavailable' } });
      }
      if (state.productsMode === 'empty') {
        return route.fulfill({ json: { products: [], total: 0, page: 1, pages: 1, limit: 12 } });
      }
      const p = Number(q.get('page') || 1);
      return route.fulfill({ json: makeProducts(p, q.get('q') || '') });
    }
    if (path === '/products/icu-bed-pro') {
      return route.fulfill({
        json: {
          product: {
            id: 1, slug: 'icu-bed-pro', name: 'Electric ICU Bed Pro', brand_name: 'CareLine Med', model_number: 'CL-900',
            category_id: 11, category_name: 'ICU Beds', category_slug: 'icu-beds',
            unit_price: 82000, gst_rate: 12, min_order_qty: 1, stock_status: 'in_stock',
            negotiable: true, negotiation_min_unit_price: 5000, lead_time_days: 21, warranty_months: 36,
            installation_available: true, hsn_code: '94029010', service_states: ['Maharashtra', 'Madhya Pradesh'],
            company_name: 'Apex MedTech Pvt Ltd', supplier_type: 'manufacturer', supplier_city: 'Pune', supplier_state: 'Maharashtra',
            short_description: 'Five-function electric ICU bed with integrated CPR release and central locking castors.',
            description: 'Designed for adult intensive care units with motorized backrest, knee break, Trendelenburg and height adjustment.',
            specifications: { 'Load capacity': '250 kg', 'Mattress deck': '4-section radiolucent', 'Motor': 'Linak dual actuator' },
            images: [], documents: [],
          },
        },
      });
    }
    if (path === '/summary') {
      if (state.user?.type === 'supplier_user') {
        return route.fulfill({
          json: { orders_to_confirm: 2, orders_to_dispatch: 3, rfqs_to_quote: 4, negotiations_awaiting_you: 1, open_tickets: 1, live_products: 18, payout_pending: 125000 },
        });
      }
      return route.fulfill({
        json: { orders_need_action: 1, negotiations_awaiting_you: 2, new_quotations: 3, open_rfqs: 4, orders_in_progress: 2, cart_items: 2, warranties_expiring: 1, open_tickets: 1 },
      });
    }
    if (path === '/hospitals/me') {
      return route.fulfill({
        json: {
          hospital: { id: 10, hospital_name: 'Narmada General Hospital', city: 'Bhopal', state: 'Madhya Pradesh', verification_status: 'verified', hospital_type: 'private' },
          role: 'hospital_admin',
        },
      });
    }
    if (path === '/suppliers/me') {
      return route.fulfill({
        json: {
          supplier: { id: 20, company_name: 'Apex MedTech Pvt Ltd', supplier_type: 'manufacturer', city: 'Pune', state: 'Maharashtra' },
          verification: { verification_status: 'verified', rejection_reason: null },
          documents: [{ id: 1, document_type: 'gst_certificate', file_url: '/files/gst.pdf' }],
          categories: [{ id: 11, name: 'ICU Beds' }, { id: 21, name: 'Patient Monitors' }],
          brands: [{ id: 1, name: 'CareLine Med' }],
          service_locations: [{ id: 1, state: 'Maharashtra' }, { id: 2, state: 'Madhya Pradesh' }],
        },
      });
    }
    if (path === '/suppliers/me/checklist') {
      return route.fulfill({ json: { checks: [{ key: 'gst', label: 'GST certificate matches legal name' }] } });
    }
    if (path === '/cart') {
      return route.fulfill({
        json: {
          items: [
            { id: 1, product_id: 1, slug: 'icu-bed-pro', name: 'Electric ICU Bed Pro', company_name: 'Apex MedTech Pvt Ltd', quantity: 2, unit_price: 82000, gst_rate: 12, line_total: 164000, min_order_qty: 1, stock_status: 'in_stock', out_of_stock: false, price_changed: false, source: 'direct' },
          ],
          subtotal: 164000, gst: 19680, total: 183680, online_order_cap: 500000, exceeds_cap: false,
        },
      });
    }
    if (path === '/rfqs') {
      return route.fulfill({
        json: {
          rfqs: [
            { id: 1, rfq_number: 'HB-RFQ-00012', title: '20 electric ICU beds', status: 'quotes_received', item_count: 1, quote_count: 2, delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', created_at: '2026-12-10T09:00:00Z', valid_until: '2027-01-10' },
          ],
          total: 25, page: Number(q.get('page') || 1), pages: 2, limit: 20,
        },
      });
    }
    if (path === '/rfqs/1') {
      return route.fulfill({
        json: {
          rfq: { id: 1, rfq_number: 'HB-RFQ-00012', title: '20 electric ICU beds', status: 'quotes_received', delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', delivery_address: '14 Link Road', required_by: '2027-02-01', notes: 'Need AMC details', installation_required: true, created_at: '2026-12-10T09:00:00Z' },
          items: [{ id: 1, item_name: 'Electric ICU Bed', category_name: 'ICU Beds', quantity: 20, specifications: '5-function electric' }],
          quotations: [
            { id: 10, supplier_id: 20, company_name: 'Apex MedTech Pvt Ltd', supplier_city: 'Pune', status: 'submitted', subtotal: 1640000, gst_amount: 196800, freight: 25000, installation_charges: 30000, total_amount: 1891800, delivery_days: 28, warranty_months: 36, valid_until: '2027-01-15', items: [{ rfq_item_id: 1, unit_price: 82000, gst_rate: 12, line_total: 1640000 }] },
            { id: 11, supplier_id: 21, company_name: 'Deccan Bio Systems', supplier_city: 'Indore', status: 'submitted', subtotal: 1570000, gst_amount: 188400, freight: 42000, installation_charges: 0, total_amount: 1800400, delivery_days: 21, warranty_months: 24, valid_until: '2027-01-15', items: [{ rfq_item_id: 1, unit_price: 78500, gst_rate: 12, line_total: 1570000 }] },
          ],
          recipients: [], manual_requests: [],
        },
      });
    }
    if (path === '/supplier/rfqs') {
      return route.fulfill({
        json: {
          rfqs: [{ id: 1, rfq_number: 'HB-RFQ-00012', title: '20 electric ICU beds', status: 'open', recipient_status: 'sent', delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', hospital_name: 'Narmada General Hospital', item_count: 1, created_at: '2026-12-10T09:00:00Z' }],
          total: 1, page: 1, pages: 1, limit: 20,
        },
      });
    }
    if (path === '/supplier/rfqs/1') {
      return route.fulfill({
        json: {
          rfq: { id: 1, rfq_number: 'HB-RFQ-00012', title: '20 electric ICU beds', status: 'open', delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', installation_required: true, created_at: '2026-12-10T09:00:00Z' },
          items: [{ id: 1, item_name: 'Electric ICU Bed', category_name: 'ICU Beds', quantity: 20 }],
          recipient: { status: 'viewed' }, quotation: null,
        },
      });
    }
    if (path === '/supplier/products') {
      return route.fulfill({
        json: {
          products: [{ id: 1, name: 'Electric ICU Bed Pro', slug: 'icu-bed-pro', category_name: 'ICU Beds', unit_price: 82000, gst_rate: 12, stock_status: 'in_stock', approval_status: 'approved', status: 'live', updated_at: '2026-12-15T10:00:00Z' }],
          total: 1, page: 1, pages: 1, limit: 20,
        },
      });
    }
    if (path === '/negotiations') {
      return route.fulfill({
        json: {
          negotiations: [{ id: 1, product_name: 'Electric ICU Bed Pro', company_name: 'Apex MedTech Pvt Ltd', hospital_name: 'Narmada General Hospital', quantity: 2, listed_price: 82000, current_offer: 76000, status: 'open', turn: 'hospital', updated_at: '2026-12-18T11:00:00Z' }],
          total: 1, page: 1, pages: 1, limit: 20,
        },
      });
    }
    if (path === '/supplier/products/categories') {
      return route.fulfill({
        json: {
          categories: [{ id: 11, name: 'ICU Beds', parent_name: 'Hospital furniture' }],
          brands: [{ id: 1, name: 'CareLine Med' }],
          gst_rates: [5, 12, 18],
        },
      });
    }
    if (path === '/negotiations/1') {
      return route.fulfill({
        json: {
          negotiation: {
            id: 1, side: 'buyer', product: { id: 1, slug: 'icu-bed-pro', name: 'Electric ICU Bed Pro', company_name: 'Apex MedTech Pvt Ltd', hospital_name: 'Narmada General Hospital' },
            quantity: 2, listed_price: 82000, current_offer: 76000, agreed_price: null, status: 'open', awaiting_party: 'hospital',
            expires_at: '2026-12-25T11:00:00Z', updated_at: '2026-12-18T11:00:00Z',
          },
          messages: [
            { id: 1, sender_type: 'hospital_user', sender_name: 'Dr. Meera Nair', offer_amount: 74000, message: 'Can we agree at this rate for two units?', created_at: '2026-12-17T09:00:00Z' },
            { id: 2, sender_type: 'supplier_user', sender_name: 'Rajesh Kulkarni', offer_amount: 76000, message: 'Best we can offer including packing.', created_at: '2026-12-18T11:00:00Z' },
          ],
        },
      });
    }
    if (path === '/orders') {
      return route.fulfill({
        json: {
          orders: [{ id: 1, order_number: 'HB-ORD-00045', first_item: 'Electric ICU Bed Pro', item_count: 1, hospital_name: 'Narmada General Hospital', company_name: 'Apex MedTech Pvt Ltd', total_amount: 183680, status: 'paid', created_at: '2026-12-12T09:00:00Z' }],
          total: 25, page: Number(q.get('page') || 1), pages: 2, limit: 20,
        },
      });
    }
    if (path === '/orders/1') {
      return route.fulfill({
        json: {
          side: 'hospital',
          order: { id: 1, order_number: 'HB-ORD-00045', status: 'paid', payment_status: 'paid', source_type: 'direct', subtotal: 164000, gst_amount: 19680, cgst: 9840, sgst: 9840, igst: 0, freight: 0, installation_charges: 0, service_charges: 0, total_amount: 183680, amount_paid: 183680, emi_eligible: true, created_at: '2026-12-12T09:00:00Z', delivery_address: '14 Link Road', delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', delivery_pincode: '462001', installation_required: true },
          hospital: { hospital_name: 'Narmada General Hospital', city: 'Bhopal', state: 'Madhya Pradesh' },
          supplier: { company_name: 'Apex MedTech Pvt Ltd', city: 'Pune', state: 'Maharashtra' },
          items: [{ id: 1, item_name: 'Electric ICU Bed Pro', quantity: 2, unit_price: 82000, gst_rate: 12, line_total: 164000 }],
          payments: [{ id: 1, amount: 183680, status: 'captured', method: 'razorpay', reference: 'pay_synth_001', created_at: '2026-12-12T09:10:00Z' }],
          history: [{ id: 1, to_status: 'paid', note: 'Payment captured', created_at: '2026-12-12T09:10:00Z' }],
          disputes: [],
          refunds: [],
          actions: ['dispute'],
        },
      });
    }
    if (path === '/reports/summary') {
      return route.fulfill({
        json: {
          party: state.user?.type === 'admin' ? 'admin' : state.user?.type === 'supplier_user' ? 'supplier' : 'hospital',
          from: q.get('from') || '2026-09-20', to: q.get('to') || '2026-12-19',
          totals: { orders: 6, active: 6, cancelled: 0, value: 940000, average: 156667, awaiting_payment: 0 },
          money: state.user?.type === 'admin' ? { to_be_paid: 125000, paid_out: 480000, platform_fee: 28200, platform_fee_pending: 4200 } : null,
          months: [
            { month: '2026-10', orders: 2, value: 320000 },
            { month: '2026-11', orders: 3, value: 450000 },
            { month: '2026-12', orders: 1, value: 170000 },
          ],
          statuses: [{ status: 'completed', orders: 4, value: 640000 }, { status: 'paid', orders: 2, value: 300000 }],
          parties: [{ title: 'Top suppliers', rows: [{ name: 'Apex MedTech Pvt Ltd', orders: 4, value: 640000 }] }],
          products: [{ name: 'Electric ICU Bed Pro', quantity: 8, value: 640000 }],
        },
      });
    }
    if (path === '/team') {
      return route.fulfill({
        json: {
          members: [
            { id: 101, full_name: 'Dr. Meera Nair', email: 'meera.nair@example.test', mobile: '9876543210', hospital_role: 'hospital_admin', is_active: true },
            { id: 102, full_name: 'Suresh Iyer', email: 'suresh.iyer@example.test', mobile: '9876543211', hospital_role: 'purchase_manager', is_active: true },
          ],
        },
      });
    }
    if (path === '/warranties') {
      return route.fulfill({
        json: {
          warranties: [{ id: 1, product_name: 'Electric ICU Bed Pro', order_number: 'HB-ORD-00045', company_name: 'Apex MedTech Pvt Ltd', hospital_name: 'Narmada General Hospital', serial_number: 'CL900-001', duration_months: 36, starts_on: '2026-12-12', expires_on: '2029-12-12', status: 'active' }],
          total: 1, page: 1, pages: 1, limit: 20,
        },
      });
    }
    if (path === '/service-requests') {
      return route.fulfill({
        json: {
          requests: [{ id: 1, ticket_number: 'HB-SRV-00007', issue_summary: 'Caster brake stiff', status: 'open', product_name: 'Electric ICU Bed Pro', company_name: 'Apex MedTech Pvt Ltd', hospital_name: 'Narmada General Hospital', created_at: '2026-12-16T09:00:00Z' }],
          total: 1, page: 1, pages: 1, limit: 20,
        },
      });
    }
    if (path === '/admin/suppliers') {
      return route.fulfill({
        json: {
          suppliers: [
            { id: 20, company_name: 'Apex MedTech Pvt Ltd', supplier_type: 'manufacturer', city: 'Pune', gstin: '27AABCA1234F1Z5', age_days: 3 },
            { id: 21, company_name: 'Deccan Bio Systems', supplier_type: 'authorised_dealer', city: 'Indore', gstin: '23BBBCD5678G1Z2', age_days: 1 },
          ],
          total: 25, page: Number(q.get('page') || 1), pages: 2, limit: 20,
        },
      });
    }
    if (path === '/admin/suppliers/20') {
      return route.fulfill({
        json: {
          supplier: { id: 20, company_name: 'Apex MedTech Pvt Ltd', supplier_type: 'manufacturer', has_own_factory: true, pan: 'AABCA1234F', gstin: '27AABCA1234F1Z5', business_proof_type: 'incorporation_certificate', business_proof_number: 'U33100MH2020', registered_address: 'Plot 12, MIDC', city: 'Pune', state: 'Maharashtra', pincode: '411018', phone: '9876501234', email: 'rajesh@example.test' },
          verification: { verification_status: 'pending', rejection_reason: null },
          bank_accounts: [{ account_holder_name: 'Apex MedTech Pvt Ltd', account_number: 'XXXX1234', ifsc: 'HDFC0001234', cancelled_cheque_url: '/files/cheque.pdf' }],
          terms_acceptances: [{ version: '1.0', accepted_at: '2026-12-01T00:00:00Z' }],
          categories: [{ id: 11, name: 'ICU Beds' }],
          brands: [{ name: 'CareLine Med' }],
          documents: [{ id: 1, document_type: 'gst_certificate', file_url: '/files/gst.pdf' }],
          required_checks: [{ key: 'gst', label: 'GST certificate matches legal name' }],
        },
      });
    }
    if (path === '/admin/hospitals') {
      return route.fulfill({
        json: {
          hospitals: [{ id: 10, hospital_name: 'Narmada General Hospital', hospital_type: 'private', city: 'Bhopal', gstin: '23AAACH1234K1Z5', age_days: 2 }],
          total: 1, page: 1, pages: 1, limit: 20,
        },
      });
    }
    if (path === '/admin/products') {
      return route.fulfill({
        json: {
          products: [{ id: 1, name: 'Electric ICU Bed Pro', company_name: 'Apex MedTech Pvt Ltd', category_name: 'ICU Beds', unit_price: 82000, status: 'pending_approval', updated_at: '2026-12-16T00:00:00Z' }],
          total: 1, page: 1, pages: 1, limit: 20,
        },
      });
    }
    if (path === '/admin/categories') {
      return route.fulfill({
        json: {
          categories: [
            { id: 1, name: 'Hospital furniture', slug: 'hospital-furniture', parent_id: null, sort_order: 1, is_active: true, product_count: 10 },
            { id: 11, name: 'ICU Beds', slug: 'icu-beds', parent_id: 1, sort_order: 1, is_active: true, product_count: 6 },
          ],
        },
      });
    }
    if (path === '/admin/analytics') {
      return route.fulfill({
        json: {
          kpis: { rfq_to_completed_order_rate: 40, rfqs_completed: 4, rfqs_active: 10, gmv: 940000, completed_gmv: 620000, avg_order_value: 156667, active_buyers: 5, repeat_buyers: 2, repeat_buyer_rate: 40, rfq_response_rate: 75, invitations_responded: 15, invitations_sent: 20, avg_quotations_per_rfq: 2.3, platform_fee_earned: 28200, platform_fee_pending: 4200, avg_rfq_response_hours: 12, cancellation_rate: 0, orders_cancelled: 0, orders_total: 6, dispute_rate: 0, disputed_orders: 0, orders_active: 6, negotiations_total: 4, negotiations_agreed: 2, negotiation_agreement_rate: 50, manual_requests_total: 1, manual_requests_converted: 1, manual_requests_closed: 0, manual_orders: 1, payouts_released: 480000, payouts_eligible: 80000, payouts_held: 45000, tickets_total: 2, tickets_open: 1, avg_ticket_resolution_hours: 24 },
          funnel: [{ key: 'rfqs', label: 'RFQs opened', count: 10 }, { key: 'quoted', label: 'Quoted', count: 8 }, { key: 'orders', label: 'Orders', count: 6 }, { key: 'completed', label: 'Completed', count: 4 }],
          backlog: { suppliers_pending: 2, suppliers_oldest_days: 3, hospitals_pending: 1, hospitals_oldest_days: 2, products_pending: 1, products_oldest_days: 1, manual_open: 1, manual_oldest_days: 1, disputes_open: 0, disputes_oldest_days: 0 },
          throughput: { suppliers_verified: 4, suppliers_rejected: 1, hospitals_verified: 3, hospitals_rejected: 0, products_approved: 8, products_rejected: 1 },
          monthly: [{ month: '2026-10', gmv: 320000, completed_gmv: 320000, orders: 2 }, { month: '2026-11', gmv: 450000, completed_gmv: 300000, orders: 3 }, { month: '2026-12', gmv: 170000, completed_gmv: 0, orders: 1 }],
          categories: [{ category_id: 11, category_name: 'ICU Beds', orders: 4, units: 8, value_before_gst: 640000 }],
          definitions: { gmv: 'Total order value excluding cancelled orders.' },
        },
      });
    }
    if (path === '/admin/suppliers/performance') {
      return route.fulfill({
        json: {
          suppliers: [{ supplier_id: 20, company_name: 'Apex MedTech Pvt Ltd', supplier_type: 'manufacturer', city: 'Pune', state: 'Maharashtra', verification_status: 'verified', orders_active: 4, orders_completed: 3, orders_cancelled: 1, cancellation_rate: 25, gmv: 640000, completed_gmv: 480000, rfqs_received: 8, rfqs_responded: 6, response_rate: 75, avg_response_hours: 10, avg_dispatch_hours: 24, avg_delivery_days: 4, disputes_count: 0, dispute_rate: 0, refunds_processed_count: 0, refunds_processed_amount: 0, service_tickets_count: 1, service_tickets_open: 1, avg_ticket_resolution_hours: 18, live_products: 12 }],
          total: 1, page: 1, pages: 1, limit: 20,
        },
      });
    }
    if (path === '/admin/manual-requests') {
      return route.fulfill({ json: { requests: [], total: 0, page: 1, pages: 1, limit: 20 } });
    }
    if (path === '/admin/payouts') {
      return route.fulfill({ json: { payouts: [], total: 0, page: 1, pages: 1, limit: 20 } });
    }
    if (path === '/admin/disputes') {
      return route.fulfill({ json: { disputes: [], total: 0, page: 1, pages: 1, limit: 20 } });
    }
    if (path === '/admin/users') {
      return route.fulfill({
        json: {
          users: [
            { id: 101, full_name: 'Dr. Meera Nair', email: 'meera.nair@example.test', mobile: '9876543210', user_type: 'hospital_user', role: 'hospital_admin', org_name: 'Narmada General Hospital', email_verified: true, is_suspended: false, created_at: '2026-11-01T00:00:00Z' },
            { id: 301, full_name: 'Ananya Verma', email: 'admin@example.test', mobile: '9876598765', user_type: 'admin', role: 'super_admin', org_name: 'Hospi Bazaar', email_verified: true, is_suspended: false, created_at: '2026-10-01T00:00:00Z' },
          ],
          counts: { all: 2, hospital: 1, supplier: 0, admin: 1, suspended: 0 },
          total: 2, page: 1, pages: 1, limit: 20,
        },
      });
    }
    if (path === '/admin/audit-logs') {
      return route.fulfill({
        json: {
          logs: [{ id: 1, action: 'supplier.verify', entity_type: 'supplier', entity_id: 20, actor_name: 'Ananya Verma', actor_type: 'admin', created_at: '2026-12-15T12:00:00Z', metadata: { status: 'verified' } }],
          filters: { actions: ['supplier.verify'], entity_types: ['supplier'] },
          total: 1, page: 1, pages: 1, limit: 25,
        },
      });
    }
    if (path === '/admin/settings') {
      return route.fulfill({
        json: {
          settings: [
            { setting_key: 'online_order_cap', setting_value: '500000', description: 'Maximum online order value in INR.' },
            { setting_key: 'platform_fee_percent', setting_value: '3', description: 'Platform fee percent on subtotal.' },
          ],
        },
      });
    }
    return route.fulfill({ json: {} });
  };
}

// Inject contrast, semantics, overflow, accessible-name & hidden-focus checks inside the page.
async function runPageAudit(page, routeMeta, viewport) {
  return page.evaluate(({ routeMeta, viewport }) => {
    const issues = [];
    const docEl = document.documentElement;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // 1. Document title
    const title = document.title;

    // 2. Horizontal overflow
    const overflowPx = Math.round(docEl.scrollWidth - vw);
    if (overflowPx > 1) {
      // Find offenders
      const offenders = [];
      for (const el of document.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > vw + 2) {
          const cs = getComputedStyle(el);
          if (cs.position === 'fixed' && cs.transform !== 'none') continue;
          // ignore elements clipped inside scrollable ancestor
          let p = el.parentElement;
          let clipped = false;
          while (p) {
            const pcs = getComputedStyle(p);
            if (['auto', 'scroll', 'hidden', 'clip'].includes(pcs.overflowX)) { clipped = true; break; }
            p = p.parentElement;
          }
          if (!clipped) offenders.push(`${el.tagName.toLowerCase()}.${String(el.className || '').split(' ').slice(0, 2).join('.')}(r=${Math.round(r.right)})`);
        }
        if (offenders.length >= 4) break;
      }
      issues.push({ kind: 'overflow', detail: `scrollWidth=${docEl.scrollWidth} > innerWidth=${vw} (+${overflowPx}px) ${offenders.join(', ')}` });
    }

    // 3. Landmarks & headings
    const mains = [...document.querySelectorAll('main')].filter((el) => el.getClientRects().length > 0);
    if (mains.length === 0) issues.push({ kind: 'landmark', detail: 'No visible <main> landmark' });
    if (mains.length > 1) issues.push({ kind: 'landmark', detail: `${mains.length} visible <main> landmarks` });

    const navs = [...document.querySelectorAll('nav')].filter((el) => el.getClientRects().length > 0);
    for (const n of navs) {
      if (!n.getAttribute('aria-label') && !n.getAttribute('aria-labelledby')) {
        issues.push({ kind: 'landmark', detail: `<nav> missing aria-label` });
      }
    }

    const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    });
    const h1Count = headings.filter((h) => h.tagName === 'H1').length;
    if (h1Count !== 1) issues.push({ kind: 'heading', detail: `Expected 1 visible <h1>, found ${h1Count}` });
    let prev = 0;
    for (const h of headings) {
      const lvl = Number(h.tagName[1]);
      if (prev && lvl > prev + 1) {
        issues.push({ kind: 'heading', detail: `Skipped heading level h${prev} -> h${lvl} ("${h.textContent.trim().slice(0, 30)}")` });
      }
      prev = lvl;
    }

    // 4. Skip link check (standalone 404 page has no header/nav)
    if (routeMeta.path !== '/no-such-page') {
      const skip = document.querySelector('a.skip-link, a[href="#main-content"], a[href="#main"]');
      if (!skip) issues.push({ kind: 'skip-link', detail: 'No skip-to-main-content link' });
    }

    // 5. Accessible names for buttons, links, form controls
    const hasName = (el) => {
      if (el.getAttribute('aria-label')?.trim()) return true;
      if (el.getAttribute('aria-labelledby')) return true;
      if (el.textContent?.trim()) return true;
      if (el.getAttribute('title')?.trim()) return true;
      const img = el.querySelector('img[alt]');
      if (img && img.getAttribute('alt').trim()) return true;
      return false;
    };
    for (const el of document.querySelectorAll('button, a[href]')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      if (!hasName(el)) {
        issues.push({ kind: 'name', detail: `<${el.tagName.toLowerCase()}> missing accessible name (class="${el.className}")` });
      }
    }
    for (const el of document.querySelectorAll('input, select, textarea')) {
      if (el.type === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      const labelled = el.getAttribute('aria-label')?.trim()
        || el.getAttribute('aria-labelledby')
        || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`))
        || el.closest('label');
      if (!labelled) {
        issues.push({ kind: 'label', detail: `<${el.tagName.toLowerCase()} type="${el.type}" name="${el.name}"> missing label` });
      }
    }

    // 6. Hidden off-screen focusable elements (closed drawer trap!)
    const offscreenFocusable = [];
    for (const el of document.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')) {
      if (el.tabIndex < 0) continue;
      if (el.closest('[inert]')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right < -2 && el.closest('aside.shell__side:not(.is-open)')) {
        offscreenFocusable.push(el.textContent?.trim().slice(0, 20) || el.tagName);
      }
    }
    if (offscreenFocusable.length > 0) {
      issues.push({ kind: 'offscreen-focus', detail: `${offscreenFocusable.length} tabbable controls inside closed off-screen sidebar` });
    }

    // 7. WCAG Contrast calculation (sample visible text elements)
    const parseColor = (str) => {
      const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
    };
    const blend = (fg, bg) => {
      const a = fg.a + bg.a * (1 - fg.a);
      if (a === 0) return { r: 255, g: 255, b: 255, a: 1 };
      return {
        r: Math.round((fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a),
        g: Math.round((fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a),
        b: Math.round((fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a),
        a,
      };
    };
    const lum = ({ r, g, b }) => {
      const ch = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const ratio = (c1, c2) => {
      const l1 = lum(c1), l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const effectiveBg = (el) => {
      const layers = [];
      let cur = el;
      while (cur) {
        const bg = parseColor(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0) {
          layers.push(bg);
          if (bg.a >= 0.99) break;
        }
        cur = cur.parentElement;
      }
      let out = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) out = blend(layers[i], out);
      return out;
    };

    const contrastFails = new Set();
    for (const el of document.querySelectorAll('h1,h2,h3,h4,p,a,button,span,li,th,td,label,dt,dd')) {
      if (el.classList.contains('sr-only')) continue;
      // Only direct text nodes
      const hasDirectText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
      if (!hasDirectText) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      // Ignore disabled controls (WCAG 1.4.3 exempts inactive UI components)
      if (el.disabled || el.closest(':disabled') || el.getAttribute('aria-disabled') === 'true') continue;
      // Skip off-screen closed sidebar
      if (el.closest('aside.shell__side:not(.is-open)') && r.right < 0) continue;
      const fgRaw = parseColor(cs.color);
      if (!fgRaw) continue;
      const bg = effectiveBg(el);
      const fg = fgRaw.a < 1 ? blend(fgRaw, bg) : fgRaw;
      const cr = ratio(fg, bg);
      const fs = parseFloat(cs.fontSize);
      const fw = Number(cs.fontWeight) || 400;
      const isLarge = fs >= 24 || (fs >= 18.66 && fw >= 700);
      const min = isLarge ? 3.0 : 4.5;
      if (cr < min) {
        contrastFails.add(`${el.tagName.toLowerCase()}.${String(el.className || '').split(' ')[0]} "${el.textContent.trim().slice(0, 22)}" ${cr.toFixed(2)}:1 (min ${min}) fg=${cs.color} bg=rgb(${bg.r},${bg.g},${bg.b})`);
      }
    }
    for (const f of [...contrastFails].slice(0, 6)) {
      issues.push({ kind: 'contrast', detail: f });
    }

    // 8. Check desktop sidebar vertical overflow (unscrollable sticky sidebar)
    const side = document.querySelector('aside.shell__side');
    if (side && vw > 900) {
      const scs = getComputedStyle(side);
      if (side.scrollHeight > side.clientHeight + 2 && !['auto', 'scroll'].includes(scs.overflowY)) {
        issues.push({ kind: 'sidebar-clip', detail: `Sidebar scrollHeight=${side.scrollHeight} > clientHeight=${side.clientHeight} with overflowY=${scs.overflowY}` });
      }
    }

    // 9. Focus-visible outline contrast check against page paper/surface
    const probe = document.createElement('button');
    probe.className = 'btn btn--quiet';
    probe.style.position = 'fixed';
    probe.style.left = '-9999px';
    document.body.appendChild(probe);
    const rootBg = parseColor(getComputedStyle(document.body).backgroundColor) || { r: 243, g: 246, b: 245, a: 1 };
    const marigoldRaw = getComputedStyle(docEl).getPropertyValue('--focus-ring').trim()
      || getComputedStyle(docEl).getPropertyValue('--marigold').trim();
    document.body.removeChild(probe);

    return { title, overflowPx, h1Count, issues, marigoldRaw, rootBgRgb: `rgb(${rootBg.r},${rootBg.g},${rootBg.b})`, vh };
  }, { routeMeta, viewport });
}

await server.listen();
const baseURL = server.resolvedUrls.local[0];
const results = { baseURL, browsers: {} };

const browserSpecs = [
  { name: 'chromium', launch: () => pw.chromium.launch({ channel: 'chrome', headless: true }) },
  { name: 'firefox', launch: () => pw.firefox.launch({ headless: true }) },
  { name: 'webkit', launch: () => pw.webkit.launch({ headless: true }) },
].filter((b) => !ONLY_BROWSER || b.name === ONLY_BROWSER);

const ROUTES = [
  { surface: 'public', user: null, path: '/' },
  { surface: 'public', user: null, path: '/marketplace' },
  { surface: 'public', user: null, path: '/products/icu-bed-pro' },
  { surface: 'public', user: null, path: '/login' },
  { surface: 'public', user: null, path: '/forgot-password' },
  { surface: 'public', user: null, path: '/register/hospital' },
  { surface: 'public', user: null, path: '/register/supplier' },
  { surface: 'public', user: null, path: '/no-such-page' },
  { surface: 'hospital', user: 'hospital_admin', path: '/hospital' },
  { surface: 'hospital', user: 'hospital_admin', path: '/hospital/cart' },
  { surface: 'hospital', user: 'hospital_admin', path: '/hospital/rfqs' },
  { surface: 'hospital', user: 'hospital_admin', path: '/hospital/rfqs/1' },
  { surface: 'hospital', user: 'hospital_admin', path: '/hospital/negotiations/1' },
  { surface: 'hospital', user: 'hospital_admin', path: '/hospital/orders' },
  { surface: 'hospital', user: 'hospital_admin', path: '/hospital/orders/1' },
  { surface: 'hospital', user: 'hospital_admin', path: '/hospital/reports' },
  { surface: 'hospital', user: 'hospital_admin', path: '/hospital/team' },
  { surface: 'hospital', user: 'hospital_admin', path: '/hospital/warranty' },
  { surface: 'hospital', user: 'hospital_admin', path: '/hospital/service' },
  { surface: 'hospital', user: 'hospital_admin', path: '/account' },
  { surface: 'supplier', user: 'supplier_owner', path: '/supplier' },
  { surface: 'supplier', user: 'supplier_owner', path: '/supplier/products' },
  { surface: 'supplier', user: 'supplier_owner', path: '/supplier/products/new' },
  { surface: 'supplier', user: 'supplier_owner', path: '/supplier/rfqs' },
  { surface: 'supplier', user: 'supplier_owner', path: '/supplier/rfqs/1' },
  { surface: 'supplier', user: 'supplier_owner', path: '/supplier/orders' },
  { surface: 'supplier', user: 'supplier_owner', path: '/supplier/reports' },
  { surface: 'admin', user: 'super_admin', path: '/admin/suppliers' },
  { surface: 'admin', user: 'super_admin', path: '/admin/hospitals' },
  { surface: 'admin', user: 'super_admin', path: '/admin/products' },
  { surface: 'admin', user: 'super_admin', path: '/admin/categories' },
  { surface: 'admin', user: 'super_admin', path: '/admin/orders' },
  { surface: 'admin', user: 'super_admin', path: '/admin/analytics' },
  { surface: 'admin', user: 'super_admin', path: '/admin/supplier-performance' },
  { surface: 'admin', user: 'super_admin', path: '/admin/reports' },
  { surface: 'admin', user: 'super_admin', path: '/admin/manual' },
  { surface: 'admin', user: 'super_admin', path: '/admin/payouts' },
  { surface: 'admin', user: 'super_admin', path: '/admin/disputes' },
  { surface: 'admin', user: 'super_admin', path: '/admin/users' },
  { surface: 'admin', user: 'super_admin', path: '/admin/audit-logs' },
  { surface: 'admin', user: 'super_admin', path: '/admin/settings' },
];

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'zoom200', width: 640, height: 400 },
  { name: 'phone390', width: 390, height: 844 },
  { name: 'phone320', width: 320, height: 568 },
];

try {
  for (const spec of browserSpecs) {
    console.log(`\n=== ${spec.name.toUpperCase()} ===`);
    const browser = await spec.launch();
    const browserReport = { routes: {}, interactions: {}, snapshots: {}, titles: {}, errors: [] };
    try {
      const state = { baseURL, user: null, productsMode: 'normal', delayApi: false, bellError: false };
      const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      await context.route('**/*', makeMockHandler(state));
      page.on('pageerror', (e) => browserReport.errors.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error' && !m.text().includes('401') && !m.text().includes('500') && !m.text().includes('503') && !m.text().includes('Failed to load resource')) {
          browserReport.errors.push(`console.error: ${m.text().slice(0, 120)}`);
        }
      });

      const setAuth = async (userKey) => {
        state.user = userKey ? SYNTHETIC_USERS[userKey] : null;
        await page.evaluate((u) => {
          if (u) sessionStorage.setItem('hb_token', 'synthetic-token');
          else sessionStorage.removeItem('hb_token');
        }, state.user);
      };

      // Route sweep across desktop + zoom200 + 390 + 320
      let prevUserKey = undefined;
      for (const r of ROUTES) {
        await page.setViewportSize({ width: 1280, height: 800 });
        if (r.user !== prevUserKey) {
          state.user = r.user ? SYNTHETIC_USERS[r.user] : null;
          if (r.user) {
            await page.goto('/login', { waitUntil: 'domcontentloaded' });
            await setAuth(r.user);
          } else {
            await page.goto('/', { waitUntil: 'domcontentloaded' });
            await setAuth(null);
          }
          prevUserKey = r.user;
        }
        await page.goto(r.path, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(350);
        // wait for skeleton to settle
        await page.waitForSelector('.skeleton', { state: 'detached', timeout: 5000 }).catch(() => {});
        const routeOut = {};
        for (const vp of VIEWPORTS) {
          // Run all 4 viewports on key representative routes; desktop + phone320 + zoom200 on all
          if (vp.name === 'phone390' && !['/', '/marketplace', '/products/icu-bed-pro', '/login', '/register/hospital', '/hospital', '/hospital/cart', '/hospital/rfqs/1', '/supplier', '/admin/suppliers', '/admin/analytics', '/admin/users', '/admin/audit-logs'].includes(r.path)) continue;
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await page.waitForTimeout(100);
          const res = await runPageAudit(page, r, vp);
          routeOut[vp.name] = res;
          if (vp.name === 'desktop') browserReport.titles[r.path] = res.title;
        }
        browserReport.routes[r.path] = routeOut;
      }

      // Interactive checks at desktop & phone390
      await page.setViewportSize({ width: 390, height: 844 });
      state.user = null;
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await setAuth(null);
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(200);

      // A. Public mobile drawer Escape + focus return
      const pubToggle = page.locator('.site-nav__toggle');
      await pubToggle.click();
      await page.waitForSelector('.site-nav__drawer');
      const drawerLinkFocusedAfterEsc = await page.evaluate(() => {
        document.querySelector('.site-nav__drawer a')?.focus();
        return document.activeElement?.tagName;
      });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
      browserReport.interactions.publicDrawerEscCloses = (await page.locator('.site-nav__drawer').count()) === 0;
      browserReport.interactions.publicDrawerEscFocusReturned = await page.evaluate(() => document.activeElement?.classList.contains('site-nav__toggle') || false);
      browserReport.interactions.publicDrawerLinkFocusable = drawerLinkFocusedAfterEsc === 'A';

      // B. ValidatedForm login errors
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/login', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(200);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForTimeout(150);
      browserReport.interactions.loginFormValidation = await page.evaluate(() => {
        const active = document.activeElement;
        const inv = document.querySelectorAll('[aria-invalid="true"]').length;
        const desc = active?.getAttribute('aria-describedby') || '';
        const errEl = desc ? document.getElementById(desc) : null;
        return { invalidCount: inv, focusedTag: active?.tagName, focusedInvalid: active?.getAttribute('aria-invalid'), hasErrorText: Boolean(errEl?.textContent?.trim()), errorHasAlertRole: errEl?.getAttribute('role') === 'alert' };
      });

      // C. Marketplace empty, error, pagination, loading
      state.productsMode = 'normal';
      await page.goto('/marketplace', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.pcard');
      await page.getByRole('button', { name: 'Next' }).click();
      await page.waitForTimeout(250);
      const page2Text = await page.locator('.pager [role="status"]').textContent().catch(() => '');
      browserReport.interactions.marketplacePagination = { page2Text: page2Text.trim(), ok: page2Text.includes('Page 2 of 2') };

      state.productsMode = 'empty';
      await page.goto('/marketplace?q=empty', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.empty');
      browserReport.interactions.marketplaceEmpty = (await page.locator('.empty').count()) > 0;

      state.productsMode = 'error';
      await page.goto('/marketplace?q=fail', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.hb-error');
      browserReport.interactions.marketplaceError = (await page.locator('.hb-error').count()) > 0;
      state.productsMode = 'normal';

      // D. Dialog (Make an offer) Escape + focus restore + accessibility
      state.user = SYNTHETIC_USERS.hospital_admin;
      await page.goto('/products/icu-bed-pro', { waitUntil: 'domcontentloaded' });
      await setAuth('hospital_admin');
      await page.goto('/products/icu-bed-pro', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('h1');
      const offerBtn = page.getByRole('button', { name: 'Make an offer' });
      await offerBtn.focus();
      await offerBtn.click();
      await page.waitForSelector('dialog[open]');
      await page.waitForTimeout(100);
      const dialogOpenInfo = await page.evaluate(() => ({
        inDialog: Boolean(document.activeElement?.closest('dialog[open]')),
        activeTag: document.activeElement?.tagName,
      }));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const dialogClosedInfo = await page.evaluate(() => ({
        stillOpen: Boolean(document.querySelector('dialog[open]')),
        focusReturned: document.activeElement?.textContent?.trim() === 'Make an offer',
      }));
      browserReport.interactions.dialog = { open: dialogOpenInfo, closed: dialogClosedInfo };

      // E. AppShell mobile drawer Escape + focus return + closed non-tabbable
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/hospital', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.shell__bar');
      const closedTabbable = await page.evaluate(() => [...document.querySelectorAll('aside.shell__side a, aside.shell__side button')].filter((el) => {
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && el.tabIndex >= 0;
      }).length);
      await page.locator('.shell__bar .icon-button').last().click();
      await page.waitForTimeout(250);
      const openState = await page.evaluate(() => ({
        isOpen: Boolean(document.querySelector('aside.shell__side.is-open')),
        focusInSide: Boolean(document.activeElement?.closest('aside.shell__side')),
      }));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      const afterEsc = await page.evaluate(() => ({
        isOpen: Boolean(document.querySelector('aside.shell__side.is-open')),
        focusReturned: document.activeElement?.getAttribute('aria-label')?.includes('menu') || false,
      }));
      browserReport.interactions.appDrawer = { closedTabbable, openState, afterEsc };

      // F. NotificationBell Escape + focus return + error state
      await page.setViewportSize({ width: 1280, height: 800 });
      state.bellError = true;
      await page.goto('/hospital', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.topline .bell button');
      const bellBtn = page.locator('.topline .bell button');
      await bellBtn.focus();
      await bellBtn.click();
      await page.waitForSelector('.bell__panel');
      await page.waitForTimeout(350);
      const bellText = await page.locator('.bell__panel').textContent();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
      const bellFocusBack = await page.evaluate(() => document.activeElement?.getAttribute('aria-label')?.startsWith('Notifications') || false);
      browserReport.interactions.bell = { showsErrorWhenFailed: !/Nothing yet/.test(bellText) && /Couldn/i.test(bellText), text: bellText.trim().slice(0, 80), closed: (await page.locator('.bell__panel').count()) === 0, focusBack: bellFocusBack };
      state.bellError = false;

      // F2. Focus ring token contrast check + distinct titles check
      browserReport.interactions.focusRingContrast = await page.evaluate(() => {
        const raw = getComputedStyle(document.documentElement).getPropertyValue('--focus-ring').trim();
        const hex = raw.replace('#', '');
        const rgb = hex.length === 6 ? { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16) } : null;
        const lum = ({ r, g, b }) => [r, g, b].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
        const ratio = (c1, c2) => { const l1 = lum(c1), l2 = lum(c2); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
        return rgb ? { token: raw, onWhite: Number(ratio(rgb, { r: 255, g: 255, b: 255 }).toFixed(2)), onPaper: Number(ratio(rgb, { r: 243, g: 246, b: 245 }).toFixed(2)) } : { token: raw };
      });
      browserReport.interactions.distinctTitleCount = new Set(Object.values(browserReport.titles)).size;

      // F3. Check ToastProvider dismiss button, role="status" (ok), and role="alert" (bad)
      state.user = { ...SYNTHETIC_USERS.hospital_admin, emailVerified: false };
      await page.goto('/hospital', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('button:has-text("Send it again")');
      await page.getByRole('button', { name: 'Send it again' }).click();
      await page.waitForSelector('.toast');
      const toastInfo = await page.evaluate(() => ({
        role: document.querySelector('.toast')?.getAttribute('role'),
        live: document.querySelector('.toast')?.getAttribute('aria-live'),
        hasDismiss: Boolean(document.querySelector('.toast__close[aria-label="Dismiss notification"]')),
      }));
      await page.locator('.toast__close').first().click();
      await page.waitForTimeout(100);
      browserReport.interactions.toast = { ...toastInfo, dismissed: (await page.locator('.toast').count()) === 0 };
      state.user = SYNTHETIC_USERS.hospital_admin;

      // G. Native 200% text scaling check (root font-size: 200%)
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/marketplace', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.pcard');
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      await page.waitForTimeout(150);
      const textZoom200 = await runPageAudit(page, { path: '/marketplace (text 200%)' }, { name: 'text200' });
      browserReport.interactions.textZoom200Marketplace = { overflowPx: textZoom200.overflowPx, issues: textZoom200.issues.slice(0, 5) };

      // H. Chromium native CDP zoom check (deviceMetrics / pageScaleFactor)
      if (spec.name === 'chromium') {
        await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1');
        const cdp = await context.newCDPSession(page);
        try {
          await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
          await page.waitForTimeout(150);
          const scaled = await page.evaluate(() => ({
            scale: window.visualViewport?.scale,
            scrollW: document.documentElement.scrollWidth,
            innerW: window.innerWidth,
          }));
          browserReport.interactions.chromiumNativeScale2x = scaled;
          await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
        } catch (err) {
          browserReport.interactions.chromiumNativeScale2x = { error: err.message };
        }
      }

      // I. Accessibility tree snapshots on representative routes
      await page.setViewportSize({ width: 1280, height: 800 });
      const snapRoutes = [
        { user: null, path: '/' },
        { user: null, path: '/marketplace' },
        { user: 'hospital_admin', path: '/hospital' },
        { user: 'supplier_owner', path: '/supplier' },
        { user: 'super_admin', path: '/admin/suppliers' },
      ];
      for (const sr of snapRoutes) {
        await page.goto(sr.user ? '/login' : '/', { waitUntil: 'domcontentloaded' });
        await setAuth(sr.user);
        await page.goto(sr.path, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(300);
        await page.waitForSelector('.skeleton', { state: 'detached', timeout: 5000 }).catch(() => {});
        const snap = await page.locator('body').ariaSnapshot();
        browserReport.snapshots[sr.path] = snap.split('\n').slice(0, 30).join('\n');
      }

      // Summarize unique issues
      const summary = {};
      for (const [p, vps] of Object.entries(browserReport.routes)) {
        for (const [vp, data] of Object.entries(vps)) {
          for (const iss of data.issues) {
            const k = `${iss.kind}`;
            summary[k] = (summary[k] || 0) + 1;
          }
        }
      }
      browserReport.issueCounts = summary;
      console.log('Issue counts:', JSON.stringify(summary));
      console.log('Interactions:', JSON.stringify(browserReport.interactions, null, 2));
      if (browserReport.errors.length) console.log('Runtime errors:', browserReport.errors);

      // Print top distinct issues by kind
      const seen = new Set();
      for (const [p, vps] of Object.entries(browserReport.routes)) {
        for (const [vp, data] of Object.entries(vps)) {
          for (const iss of data.issues) {
            const key = `${iss.kind}|${iss.detail.slice(0, 80)}`;
            if (seen.has(key)) continue;
            seen.add(key);
            if (['skip-link', 'offscreen-focus', 'sidebar-clip', 'overflow', 'contrast', 'landmark', 'heading', 'name', 'label'].includes(iss.kind)) {
              console.log(`  [${iss.kind}] ${p} @${vp}: ${iss.detail}`);
            }
          }
        }
      }
    } finally {
      await browser.close();
    }
    results.browsers[spec.name] = browserReport;
  }
  if (OUT_JSON) writeFileSync(OUT_JSON, JSON.stringify(results, null, 2));
} finally {
  await server.close();
}
