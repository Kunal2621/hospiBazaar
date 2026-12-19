import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { startClient } from '../validation/local-client.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await startClient();
let browser;

try {
  const { baseURL } = server;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);

  const hospital = { id: 1, type: 'hospital_user', hospitalId: 10, hospitalRole: 'hospital_admin', fullName: 'Buyer One', emailVerified: true };
  const supplier = { id: 2, type: 'supplier_user', supplierId: 20, supplierRole: 'owner', fullName: 'Seller Two', emailVerified: true };
  let profile = null;
  const requests = [];
  const errors = [];
  let ordersMode = 'normal';

  page.on('pageerror', (e) => errors.push(e.message));

  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== new URL(baseURL).origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const path = url.pathname.slice(4);
    requests.push({ method: req.method(), path, search: url.search, auth: req.headers().authorization || '' });

    if (path === '/auth/me') {
      return profile ? route.fulfill({ json: { user: profile } }) : route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
    }
    if (path === '/categories') return route.fulfill({ json: { categories: [] } });
    if (path === '/notifications/unread-count') return route.fulfill({ json: { unread: 0 } });
    if (path === '/summary') return route.fulfill({ json: {} });
    if (path === '/hospitals/me') return route.fulfill({ json: { hospital: { hospital_name: 'Test Hospital', verification_status: 'verified' }, role: 'hospital_admin' } });
    if (path === '/suppliers/me') return route.fulfill({ json: { supplier: { company_name: 'Test Supplier', supplier_type: 'manufacturer', city: 'Pune', state: 'Maharashtra' }, verification: { verification_status: 'verified' } } });
    if (path === '/suppliers/me/checklist') return route.fulfill({ json: { checks: [] } });

    if (path === '/products') {
      const p = Number(url.searchParams.get('page') || 1);
      const q = url.searchParams.get('q') || '';
      if (q === 'empty') return route.fulfill({ json: { products: [], total: 0, page: p, pages: 1, limit: 12 } });
      if (p > 2) return route.fulfill({ json: { products: [], total: 14, page: p, pages: 2, limit: 12 } });
      const items = p === 1
        ? [{ id: 101, slug: 'bed-101', name: 'ICU Bed 101', unit_price: 25000, gst_rate: 12, company_name: 'Apex Med', supplier_city: 'Pune', category_name: 'Beds', negotiable: true }]
        : [{ id: 102, slug: 'bed-102', name: 'ICU Bed 102', unit_price: 26000, gst_rate: 12, company_name: 'Apex Med', supplier_city: 'Pune', category_name: 'Beds', negotiable: true }];
      return route.fulfill({ json: { products: items, total: 14, page: p, pages: 2, limit: 12 } });
    }

    if (path === '/orders') {
      const p = Number(url.searchParams.get('page') || 1);
      const isSupplier = profile?.type === 'supplier_user';
      if (ordersMode === 'error') {
        return route.fulfill({ status: 503, json: { error: 'Service unavailable' } });
      }
      if (ordersMode === 'shrunk' && p > 1) {
        return route.fulfill({ json: { orders: [], total: 1, page: p, pages: 1, limit: 20 } });
      }
      if (isSupplier) {
        return route.fulfill({
          json: {
            orders: [{ id: 201, order_number: 'SUP-ORD-1', first_item: 'Supplier Pump', item_count: 1, hospital_name: 'Buyer H', company_name: 'Test Supplier', total_amount: 15000, status: 'paid', created_at: '2026-12-10' }],
            total: 1, page: 1, pages: 1, limit: 20,
          },
        });
      }
      const row = p === 1
        ? { id: 1, order_number: 'HOSP-ORD-1', first_item: 'Hospital Bed', item_count: 1, hospital_name: 'Test Hospital', company_name: 'Apex Med', total_amount: 25000, status: 'paid', created_at: '2026-12-10' }
        : { id: 2, order_number: 'HOSP-ORD-2', first_item: 'Hospital Monitor', item_count: 1, hospital_name: 'Test Hospital', company_name: 'Apex Med', total_amount: 35000, status: 'paid', created_at: '2026-12-11' };
      return route.fulfill({ json: { orders: [row], total: 21, page: p, pages: 2, limit: 20 } });
    }

    return route.fulfill({ status: 404, json: { error: 'Not found' } });
  });

  // 1. Marketplace pagination, cache reuse, keyboard & out-of-range clamp
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/marketplace', { waitUntil: 'domcontentloaded' });
  await page.getByText('ICU Bed 101').waitFor();
  await page.getByRole('navigation', { name: 'Pages' }).getByText('Page 1 of 2').waitFor();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByText('ICU Bed 102').waitFor();
  const page1Before = requests.filter((r) => r.path === '/products' && (r.search === '' || r.search === '?page=1')).length;
  await page.getByRole('button', { name: 'Previous' }).click();
  await page.getByText('ICU Bed 101').waitFor();
  const page1After = requests.filter((r) => r.path === '/products' && (r.search === '' || r.search === '?page=1')).length;
  assert.equal(page1After, page1Before, 'expected page 1 to be served from cache without refetch');

  // Out-of-range URL clamps to last valid page (page 2)
  await page.goto('/marketplace?page=9', { waitUntil: 'domcontentloaded' });
  await page.getByText('ICU Bed 102').waitFor();
  await page.waitForURL('**/marketplace?page=2');

  // 2. Mobile 390x844 overflow check on pager
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(overflow, false, 'unexpected horizontal overflow on 390x844 marketplace pager');

  // 3. Hospital Orders pagination + shrunk/deleted last-page clamp
  await page.setViewportSize({ width: 1280, height: 800 });
  profile = hospital;
  await page.evaluate(() => sessionStorage.setItem('hb_token', 'tok-hospital'));
  await page.goto('/hospital/orders', { waitUntil: 'domcontentloaded' });
  await page.getByText('HOSP-ORD-1').waitFor();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByText('HOSP-ORD-2').waitFor();

  // Trigger a shrink so page 2 is now out of range and auto-clamps to page 1
  ordersMode = 'shrunk';
  await page.getByRole('button', { name: 'Paid' }).click();
  await page.getByText('HOSP-ORD-1').waitFor();
  assert.equal(await page.getByRole('navigation', { name: 'Pages' }).count(), 1);
  // Reset back to normal page 1 check after switching filter resets page to 1
  ordersMode = 'normal';

  // 4. Logout / session replacement clears private cache (no hospital order leak to supplier)
  await page.evaluate(() => { sessionStorage.setItem('hb_token', 'tok-supplier'); });
  profile = supplier;
  await page.goto('/supplier/orders', { waitUntil: 'domcontentloaded' });
  await page.getByText('SUP-ORD-1').waitFor();
  assert.equal(await page.getByText('HOSP-ORD-1').count(), 0, 'hospital order leaked into supplier view');
  assert.ok(requests.some((r) => r.path === '/orders' && r.auth === 'Bearer tok-supplier'));

  // 5. Failed cached read must NOT auto-retry on remount; manual retry recovers
  profile = hospital;
  ordersMode = 'error';
  await page.evaluate(() => { sessionStorage.setItem('hb_token', 'tok-hospital-retry'); });
  await page.goto('/hospital/orders', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Try again' }).waitFor();
  const countAfterFail = requests.filter((r) => r.path === '/orders' && r.auth === 'Bearer tok-hospital-retry').length;
  assert.equal(countAfterFail, 1);
  await page.getByRole('link', { name: 'Overview', exact: true }).click();
  await page.getByText('Test Hospital').waitFor();
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  await page.getByRole('button', { name: 'Try again' }).waitFor();
  const countAfterRemount = requests.filter((r) => r.path === '/orders' && r.auth === 'Bearer tok-hospital-retry').length;
  assert.equal(countAfterRemount, 1, 'failed cached read must not auto-retry on remount');
  ordersMode = 'normal';
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByText('HOSP-ORD-1').waitFor();
  const countAfterManual = requests.filter((r) => r.path === '/orders' && r.auth === 'Bearer tok-hospital-retry').length;
  assert.equal(countAfterManual, 2, 'manual retry should recover the failed read');

  assert.deepEqual(errors, [], `unexpected page errors: ${errors.join(', ')}`);
  console.log('PASS Task 03 cache & pagination browser suite');
} finally {
  await browser?.close();
  await server.close();
}
