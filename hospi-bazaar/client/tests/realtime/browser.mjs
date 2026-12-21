import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright-core');

const BASE_URL = process.env.HB_TEST_BASE_URL;
const FIXTURES_RAW = process.env.HB_TEST_FIXTURES;
if (!BASE_URL || !FIXTURES_RAW) {
  throw new Error('Set HB_TEST_BASE_URL and HB_TEST_FIXTURES JSON to run real-stack Task 04 browser E2E.');
}
const F = JSON.parse(FIXTURES_RAW);

function statsOf(samples) {
  const vals = samples.map((s) => s.ms).sort((a, b) => a - b);
  const pick = (p) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))];
  return {
    count: vals.length,
    minMs: vals[0] ?? 0,
    medianMs: pick(0.5) ?? 0,
    p95Ms: pick(0.95) ?? 0,
    maxMs: vals[vals.length - 1] ?? 0,
  };
}

async function loginContext(browser, baseURL, email, password = 'Password1') {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const pageErrors = [];
  const apiReqs = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (u.pathname.startsWith('/api/')) {
      apiReqs.push({ ts: Date.now(), method: req.method(), path: u.pathname + u.search });
    }
  });

  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  const res = await page.evaluate(async ({ email, password }) => {
    const r = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const body = await r.json();
    if (!r.ok) throw new Error(`Login failed for ${email}: ${r.status} ${JSON.stringify(body)}`);
    sessionStorage.setItem('hb_token', body.token);
    return body;
  }, { email, password });

  return { context, page, token: res.token, user: res.user, pageErrors, apiReqs };
}

async function apiJson(baseURL, token, path, { method = 'GET', body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(`${baseURL.replace(/\/$/, '')}/api${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status}: ${text}`);
  return json;
}

const timings = [];
async function measure(name, fn) {
  const t0 = performance.now();
  await fn();
  const ms = Math.round(performance.now() - t0);
  timings.push({ flow: name, ms });
  assert.ok(ms <= 2000, `${name} exceeded 2000ms budget: ${ms}ms`);
  console.log(`  PASS ${name}: ${ms} ms`);
}

let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });

  const admin = await loginContext(browser, BASE_URL, F.adminEmail);
  const supA = await loginContext(browser, BASE_URL, F.supAEmail);
  const supB = await loginContext(browser, BASE_URL, F.supBEmail);
  const hospA = await loginContext(browser, BASE_URL, F.hospAEmail);
  const hospB = await loginContext(browser, BASE_URL, F.hospBEmail);
  const hospA2 = await loginContext(browser, BASE_URL, F.hospA2Email);

  const pubContext = await browser.newContext({ baseURL: BASE_URL, serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
  const pubPage = await pubContext.newPage();
  pubPage.setDefaultTimeout(15000);
  const pubErrors = [];
  const pubReqs = [];
  pubPage.on('pageerror', (e) => pubErrors.push(e.message));
  pubPage.on('request', (req) => {
    const u = new URL(req.url());
    if (u.pathname.startsWith('/api/')) pubReqs.push({ ts: Date.now(), method: req.method(), path: u.pathname + u.search });
  });

  // Open all relevant active screens simultaneously
  await admin.page.goto('/admin/products', { waitUntil: 'domcontentloaded' });
  await admin.page.getByRole('heading', { name: 'Product approval' }).waitFor();

  await supA.page.goto('/supplier/products', { waitUntil: 'domcontentloaded' });
  await supA.page.getByRole('heading', { name: 'Products' }).waitFor();

  await supB.page.goto('/supplier/orders', { waitUntil: 'domcontentloaded' });
  await supB.page.getByRole('heading', { name: 'Orders' }).waitFor();

  await hospB.page.goto('/hospital/orders', { waitUntil: 'domcontentloaded' });
  await hospB.page.getByRole('heading', { name: 'Orders' }).waitFor();

  const searchTag = `RT4-${Date.now().toString(36)}`;
  const productName = `Live ICU Bed ${searchTag}`;

  await pubPage.goto(`/marketplace?q=${encodeURIComponent(searchTag)}`, { waitUntil: 'domcontentloaded' });
  await pubPage.getByText('No products match these filters').waitFor();

  await hospA.page.goto(`/marketplace?q=${encodeURIComponent(searchTag)}`, { waitUntil: 'domcontentloaded' });
  await hospA.page.getByText('No products match these filters').waitFor();

  // Wait briefly for SSE ready across all contexts
  await new Promise((r) => setTimeout(r, 400));

  // Snapshot Hospital B & Supplier B private request counts BEFORE activity
  const hbPrivateBefore = hospB.apiReqs.filter((r) => r.path.startsWith('/api/orders') || r.path.startsWith('/api/rfqs')).length;
  const sbPrivateBefore = supB.apiReqs.filter((r) => r.path.startsWith('/api/orders') || r.path.startsWith('/api/supplier/rfqs')).length;

  // 1. Efficiency check: idle 5s produces ZERO repeated data polling
  const idleStart = Date.now();
  await new Promise((r) => setTimeout(r, 5000));
  const adminIdle = admin.apiReqs.filter((r) => r.ts >= idleStart && !r.path.startsWith('/api/events')).length;
  const supAIdle = supA.apiReqs.filter((r) => r.ts >= idleStart && !r.path.startsWith('/api/events')).length;
  const pubIdle = pubReqs.filter((r) => r.ts >= idleStart && !r.path.startsWith('/api/events')).length;
  assert.equal(adminIdle, 0, `expected 0 admin idle polls over 5s, got ${adminIdle}`);
  assert.equal(supAIdle, 0, `expected 0 supplier idle polls over 5s, got ${supAIdle}`);
  assert.equal(pubIdle, 0, `expected 0 public idle polls over 5s, got ${pubIdle}`);
  console.log('  PASS idle 5s efficiency check: 0 polling requests on admin/supplier/public');

  // 2. Supplier A creates & submits product -> Admin Product approval queue updates
  const prod = await apiJson(BASE_URL, supA.token, '/supplier/products', {
    method: 'POST',
    body: {
      category_id: F.catAId,
      name: productName,
      unit_price: 52000,
      gst_rate: 12,
      min_order_qty: 1,
      stock_status: 'in_stock',
    },
  });
  await apiJson(BASE_URL, supA.token, `/supplier/products/${prod.id}/submit`, { method: 'POST' });
  await measure('supplier_submit_to_admin_queue', async () => {
    await admin.page.getByText(productName).waitFor({ timeout: 2000 });
  });

  // 3. Admin approves product -> Supplier A list, Public Marketplace & Hospital A Marketplace (filter preserved!)
  await apiJson(BASE_URL, admin.token, `/admin/products/${prod.id}/approve`, { method: 'POST' });
  await measure('admin_approve_to_supplier_live_and_catalog', async () => {
    await Promise.all([
      supA.page.locator('.rowlist__item', { hasText: productName }).getByText('Live').waitFor({ timeout: 2000 }),
      pubPage.getByText(productName).waitFor({ timeout: 2000 }),
      hospA.page.getByText(productName).waitFor({ timeout: 2000 }),
    ]);
  });
  assert.ok(hospA.page.url().includes(`q=${encodeURIComponent(searchTag)}`), 'Hospital A marketplace filter must be preserved');

  // 4. Draft preservation: Supplier A edits a draft in /supplier/products/new while admin approves a second product
  const draftName = 'Unsaved Draft Ventilator';
  await supA.page.goto('/supplier/products/new', { waitUntil: 'domcontentloaded' });
  await supA.page.getByLabel(/Product name/).fill(draftName);
  const p2 = await apiJson(BASE_URL, supA.token, '/supplier/products', {
    method: 'POST',
    body: {
      category_id: F.catAId,
      name: `Second Bed ${searchTag}`,
      unit_price: 28000,
      gst_rate: 12,
      min_order_qty: 1,
      stock_status: 'in_stock',
    },
  });
  await apiJson(BASE_URL, supA.token, `/supplier/products/${p2.id}/submit`, { method: 'POST' });
  await apiJson(BASE_URL, admin.token, `/admin/products/${p2.id}/approve`, { method: 'POST' });
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(await supA.page.getByLabel(/Product name/).inputValue(), draftName, 'supplier draft must not be wiped by realtime events');
  console.log('  PASS draft preservation across incoming realtime events');

  // 5. Offer / Negotiation: Hospital A makes offer -> Supplier A negotiations list + bell badge update
  await supA.page.goto('/supplier/negotiations', { waitUntil: 'domcontentloaded' });
  await supA.page.getByRole('heading', { name: 'Negotiations' }).waitFor();
  await new Promise((r) => setTimeout(r, 300));
  const nego = await apiJson(BASE_URL, hospA.token, '/negotiations', {
    method: 'POST',
    body: { product_id: prod.id, quantity: 2, offer_amount: 45000, note: 'Bulk offer' },
  });
  await measure('offer_to_supplier_negotiations_and_bell', async () => {
    await supA.page.getByText(productName).waitFor({ timeout: 2000 });
    await supA.page.locator('.topline .bell__count').waitFor({ timeout: 2000 });
  });
  assert.ok(nego.id > 0);

  // 6. RFQ flow: Hospital A creates RFQ -> Supplier A sees RFQ; Supplier A quotes -> Hospital A sees quote
  await supA.page.goto('/supplier/rfqs', { waitUntil: 'domcontentloaded' });
  await supA.page.getByRole('heading', { name: 'RFQs and quotations' }).waitFor();
  await new Promise((r) => setTimeout(r, 300));
  const rfqTitle = `Live RFQ ${searchTag}`;
  const rfq = await apiJson(BASE_URL, hospA.token, '/rfqs', {
    method: 'POST',
    body: {
      title: rfqTitle,
      delivery_address: '99 Live Ave',
      delivery_city: 'Pune',
      delivery_state: 'Maharashtra',
      delivery_pincode: '411001',
      items: [{ category_id: F.catAId, product_id: prod.id, item_name: productName, quantity: 1 }],
    },
  });
  await measure('rfq_create_to_supplier_list', async () => {
    await supA.page.getByText(rfqTitle).waitFor({ timeout: 2000 });
  });

  await hospA.page.goto(`/hospital/rfqs/${rfq.id}`, { waitUntil: 'domcontentloaded' });
  await hospA.page.getByText(rfqTitle).waitFor();
  await new Promise((r) => setTimeout(r, 300));
  const rfqDetail = await apiJson(BASE_URL, supA.token, `/supplier/rfqs/${rfq.id}`);
  const validUntil = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const quote = await apiJson(BASE_URL, supA.token, `/supplier/rfqs/${rfq.id}/quote`, {
    method: 'POST',
    body: {
      delivery_days: 5,
      valid_until: validUntil,
      items: [{ rfq_item_id: rfqDetail.items[0].id, unit_price: 49000, gst_rate: 12 }],
    },
  });
  await measure('rfq_quote_to_hospital_detail', async () => {
    await hospA.page.getByText('Quotes received').waitFor({ timeout: 2000 });
  });

  // 7. Accept quotation -> order appears on Supplier A & Admin dashboards/lists
  await supA.page.goto('/supplier/orders', { waitUntil: 'domcontentloaded' });
  await admin.page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await admin.page.getByText('Orders in progress').waitFor();
  const ordersBeforeStat = Number(await admin.page.locator('.stat', { hasText: 'Orders in progress' }).locator('.stat__value').textContent());
  await new Promise((r) => setTimeout(r, 300));

  const accepted = await apiJson(BASE_URL, hospA.token, `/rfqs/${rfq.id}/accept`, {
    method: 'POST',
    body: { quotation_id: quote.id },
  });
  const orderId = accepted.order.id;
  const orderNum = accepted.order.order_number;

  await measure('order_placed_to_supplier_and_admin_dashboard', async () => {
    await Promise.all([
      supA.page.getByText(orderNum).waitFor({ timeout: 2000 }),
      admin.page.waitForFunction((expected) => {
        const cards = [...document.querySelectorAll('.stat')];
        const card = cards.find((c) => c.textContent?.includes('Orders in progress'));
        return card && Number(card.querySelector('.stat__value')?.textContent) >= expected;
      }, ordersBeforeStat + 1, { timeout: 2000 }),
    ]);
  });

  // 8. Supplier confirms order -> Hospital A detail updates to Payment due
  await hospA.page.goto(`/hospital/orders/${orderId}`, { waitUntil: 'domcontentloaded' });
  await hospA.page.getByText(orderNum).waitFor();
  await new Promise((r) => setTimeout(r, 300));
  await apiJson(BASE_URL, supA.token, `/orders/${orderId}/confirm`, { method: 'POST', body: {} });
  await measure('order_confirm_to_hospital_detail', async () => {
    await hospA.page.getByRole('button', { name: /^Pay ₹/ }).waitFor({ timeout: 2000 });
  });

  // 9. Hospital A mock-pays -> Supplier A order detail updates to Paid
  await supA.page.goto(`/supplier/orders/${orderId}`, { waitUntil: 'domcontentloaded' });
  await supA.page.getByText(orderNum).waitFor();
  await new Promise((r) => setTimeout(r, 300));
  const payInit = await apiJson(BASE_URL, hospA.token, `/orders/${orderId}/pay`, { method: 'POST', body: {} });
  await apiJson(BASE_URL, hospA.token, '/payments/mock-capture', {
    method: 'POST',
    body: { razorpay_order_id: payInit.razorpay_order_id, method: 'mock' },
  });
  await measure('payment_capture_to_supplier_detail', async () => {
    await supA.page.getByRole('button', { name: 'Mark as dispatched' }).waitFor({ timeout: 2000 });
  });

  // 10. Reconnect & missed update recovery (abort /api/events, mutate while offline, restore)
  let blockEvents = true;
  const routeHandler = (route) => (blockEvents ? route.abort() : route.continue());
  await hospA.context.route('**/api/events', routeHandler);
  // Trigger a fresh navigation/disconnect so Hospital A's stream aborts cleanly
  await hospA.page.goto(`/hospital/orders/${orderId}`, { waitUntil: 'domcontentloaded' });
  await hospA.page.getByText('Paid').first().waitFor();
  await new Promise((r) => setTimeout(r, 300));

  // Mutate while Hospital A's SSE stream is blocked
  const writesBeforeReconnect = hospA.apiReqs.filter((r) => r.method !== 'GET').length;
  await apiJson(BASE_URL, supA.token, `/orders/${orderId}/dispatch`, {
    method: 'POST',
    body: { carrier_name: 'BlueDart Test', supplier_invoice_number: `INV-${searchTag}` },
  });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await hospA.page.getByText('BlueDart Test').count(), 0, 'should not have updated while SSE was blocked');
  // Unblock stream -> reconnect fires and syncs missed update
  blockEvents = false;
  await hospA.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await measure('reconnect_syncs_dispatched_status', async () => {
    await hospA.page.getByText('BlueDart Test', { exact: true }).waitFor({ timeout: 2000 });
  });
  const writesAfterReconnect = hospA.apiReqs.filter((r) => r.method !== 'GET').length;
  assert.equal(writesAfterReconnect, writesBeforeReconnect, 'reconnect must never replay writes');
  await hospA.context.unroute('**/api/events', routeHandler);

  // 11. Dispute & refund flow: deliver -> dispute -> Admin Disputes updates -> Admin refunds -> Hospital A sees Cancelled/Refunded
  await apiJson(BASE_URL, supA.token, `/orders/${orderId}/mark-delivered`, { method: 'POST', body: {} });
  await admin.page.goto('/admin/disputes', { waitUntil: 'domcontentloaded' });
  await admin.page.getByRole('heading', { name: 'Disputes' }).waitFor();
  await new Promise((r) => setTimeout(r, 300));
  const dis = await apiJson(BASE_URL, hospA.token, `/orders/${orderId}/dispute`, {
    method: 'POST',
    body: { reason: 'Damaged monitor screen during transit test' },
  });
  await measure('dispute_open_to_admin_queue', async () => {
    await admin.page.getByText(orderNum).waitFor({ timeout: 2000 });
  });
  await apiJson(BASE_URL, admin.token, `/admin/disputes/${dis.id}/resolve`, {
    method: 'POST',
    body: { resolution: 'refund', note: 'Refund approved for damaged goods test' },
  });
  await measure('refund_resolve_to_hospital_order_detail', async () => {
    await hospA.page.getByText('Refunded').first().waitFor({ timeout: 2000 });
  });

  // 12. Auth change while connected: suspend HospA2 -> SessionExpired within <2s
  await hospA2.page.goto('/hospital', { waitUntil: 'domcontentloaded' });
  await hospA2.page.getByRole('heading', { level: 1 }).waitFor();
  await new Promise((r) => setTimeout(r, 300));
  await apiJson(BASE_URL, hospA.token, `/team/${hospA2.user.id}/deactivate`, { method: 'POST' });
  await measure('auth_suspend_to_session_expired', async () => {
    await hospA2.page.getByRole('heading', { name: /sign in|session|error 401/i }).first().waitFor({ timeout: 2000 });
  });

  // 13. Cross-tenant isolation verification on Hospital B & Supplier B
  const hbText = await hospB.page.locator('body').innerText();
  const sbText = await supB.page.locator('body').innerText();
  assert.equal(hbText.includes(orderNum), false, 'Hospital B must never see Hospital A order');
  assert.equal(sbText.includes(orderNum), false, 'Supplier B must never see Supplier A order');
  const hbPrivateAfter = hospB.apiReqs.filter((r) => r.path.startsWith('/api/orders') || r.path.startsWith('/api/rfqs')).length;
  const sbPrivateAfter = supB.apiReqs.filter((r) => r.path.startsWith('/api/orders') || r.path.startsWith('/api/supplier/rfqs')).length;
  assert.equal(hbPrivateAfter, hbPrivateBefore, 'Hospital B must not receive private invalidations from Hospital A');
  assert.equal(sbPrivateAfter, sbPrivateBefore, 'Supplier B must not receive private invalidations from Supplier A');
  console.log('  PASS cross-tenant isolation: 0 leaked orders & 0 spurious private refetches on Hospital B / Supplier B');

  // 14. Responsive viewport overflow check (390x844)
  await hospA.page.setViewportSize({ width: 390, height: 844 });
  const overflow = await hospA.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(overflow, false, 'unexpected horizontal overflow at 390x844');

  // Check zero uncaught page errors
  const allErrors = [...admin.pageErrors, ...supA.pageErrors, ...supB.pageErrors, ...hospA.pageErrors, ...hospB.pageErrors, ...hospA2.pageErrors, ...pubErrors];
  assert.deepEqual(allErrors, [], `unexpected page errors: ${JSON.stringify(allErrors)}`);

  const summary = statsOf(timings);
  console.log('\nTIMING_SUMMARY ' + JSON.stringify({ summary, timings }));
} finally {
  if (browser) await browser.close();
}
