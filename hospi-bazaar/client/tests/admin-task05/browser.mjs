import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const pwPath = process.env.HB_PLAYWRIGHT_PATH || 'playwright-core';
const { chromium } = require(pwPath);

const apiBase = process.env.HB_API_URL;
const webBase = process.env.HB_WEB_URL;
if (!apiBase || !webBase) throw new Error('Set HB_API_URL and HB_WEB_URL');

async function req(method, path, { token, body } = {}) {
  const res = await fetch(`${apiBase}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text };
}

async function login(email, password = 'Password1') {
  const r = await req('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(r.status, 200, `Login failed for ${email}: ${r.text}`);
  return r.json;
}

async function openContext(browser, session, viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ baseURL: webBase, viewport, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((token) => {
    sessionStorage.setItem('hb_token', token);
  }, session.token);
  return { context, page, errors };
}

async function assertNoOverflow(page, label) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(over, false, `Horizontal overflow detected on ${label}`);
}

const seedData = JSON.parse(process.env.HB_T05_SEED || '{}');
assert.ok(seedData.superAdmin && seedData.verifier && seedData.catalog && seedData.support && seedData.hospital && seedData.supplier, 'Missing HB_T05_SEED');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const contexts = [];

try {
  const [saAuth, verAuth, catAuth, supAuth, hAuth, sAuth] = await Promise.all([
    login(seedData.superAdmin),
    login(seedData.verifier),
    login(seedData.catalog),
    login(seedData.support),
    login(seedData.hospital),
    login(seedData.supplier),
  ]);

  const sa = await openContext(browser, saAuth); contexts.push(sa);
  const ver = await openContext(browser, verAuth); contexts.push(ver);
  const cat = await openContext(browser, catAuth); contexts.push(cat);
  const sup = await openContext(browser, supAuth); contexts.push(sup);
  const hosp = await openContext(browser, hAuth); contexts.push(hosp);
  const sell = await openContext(browser, sAuth); contexts.push(sell);

  // 1. Supplier keeps /supplier/products open for live cross-panel SSE approval test
  await sell.page.goto('/supplier/products', { waitUntil: 'domcontentloaded' });
  await sell.page.getByText(seedData.pendingProductName).waitFor();

  // 2. Super admin checks Overview, Analytics, Definitions, Supplier Performance, Orders drill-down
  await sa.page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await sa.page.locator('#main-content').getByRole('link', { name: 'View analytics' }).waitFor();
  await sa.page.locator('#main-content').getByRole('link', { name: 'Audit logs' }).waitFor();

  await sa.page.goto('/admin/analytics', { waitUntil: 'domcontentloaded' });
  await sa.page.getByRole('heading', { name: 'Analytics' }).waitFor();
  await sa.page.getByRole('region', { name: 'Procurement funnel' }).waitFor();
  await sa.page.getByRole('button', { name: 'Show definitions' }).click();
  await sa.page.getByText(/Primary KPI/i).waitFor();
  await sa.page.getByRole('button', { name: 'Last 30 days' }).click();
  await sa.page.getByText('GMV by month (UTC)').waitFor();

  await sa.page.goto('/admin/supplier-performance', { waitUntil: 'domcontentloaded' });
  await sa.page.getByRole('heading', { name: 'Supplier performance' }).waitFor();
  await sa.page.getByText(seedData.supplierName).first().waitFor();
  await sa.page.locator('#main-content').getByRole('link', { name: 'Orders', exact: true }).first().click();
  await sa.page.waitForURL('**/admin/orders?supplier_id=*');
  await sa.page.getByRole('button', { name: /Clear supplier filter/i }).waitFor();

  // 3. Super admin manages Categories (create + edit/deactivate)
  await sa.page.goto('/admin/categories', { waitUntil: 'domcontentloaded' });
  await sa.page.getByRole('button', { name: 'Add category' }).click();
  const catName = `E2E Category ${Date.now()}`;
  await sa.page.getByRole('dialog', { name: 'Add category' }).getByLabel('Name').fill(catName);
  await sa.page.getByRole('dialog', { name: 'Add category' }).getByRole('button', { name: 'Save category' }).click();
  await sa.page.getByText(catName).waitFor();

  // 4. Bulk approve pending product in Admin -> verify outcome modal -> audit log link -> live Supplier SSE update (< 2s)
  await sa.page.goto('/admin/products', { waitUntil: 'domcontentloaded' });
  await sa.page.getByLabel(`Select ${seedData.pendingProductName}`).check();
  await sa.page.getByRole('button', { name: 'Approve selected' }).click();
  const t0 = Date.now();
  await sa.page.getByRole('dialog', { name: /Approve selected/i }).getByRole('button', { name: 'Approve selected' }).click();
  await sa.page.getByRole('dialog', { name: 'Bulk action summary' }).waitFor();
  await sa.page.getByRole('dialog', { name: 'Bulk action summary' }).getByText(/1 updated/).waitFor();

  // Verify Supplier tab updated live via SSE without reload
  await sell.page.locator('.rowlist__item', { hasText: seedData.pendingProductName }).getByText('Approved').waitFor({ timeout: 2500 });
  const sseLatencyMs = Date.now() - t0;

  // Click into Audit logs filtered by batch_id
  await sa.page.getByRole('dialog', { name: 'Bulk action summary' }).getByRole('link', { name: 'View audit entries' }).click();
  await sa.page.waitForURL('**/admin/audit-logs?batch_id=*');
  await sa.page.locator('table').getByText('product.approved').first().waitFor();
  await sa.page.getByRole('button', { name: /Expand details for audit log/i }).first().click();
  await sa.page.getByText('"batch_id"').first().waitFor();

  // 5. Bulk supplier start verification (shows skipped unverified email!)
  await sa.page.goto('/admin/suppliers', { waitUntil: 'domcontentloaded' });
  await sa.page.getByLabel(`Select ${seedData.pendingSupplierVerified}`).check();
  await sa.page.getByLabel(`Select ${seedData.pendingSupplierUnverified}`).check();
  await sa.page.getByRole('button', { name: 'Start verification' }).click();
  await sa.page.getByRole('dialog', { name: /Start verification/i }).getByRole('button', { name: 'Start verification' }).click();
  await sa.page.getByRole('dialog', { name: 'Bulk action summary' }).waitFor();
  await sa.page.getByText(/Owner email is not verified/i).waitFor();
  await sa.page.getByRole('button', { name: 'Done' }).click();

  // 6. Bulk hospital verify
  await sa.page.goto('/admin/hospitals', { waitUntil: 'domcontentloaded' });
  await sa.page.getByLabel(`Select ${seedData.reviewHospitalName}`).check();
  await sa.page.getByRole('button', { name: 'Verify selected' }).click();
  await sa.page.getByRole('dialog', { name: /Verify selected/i }).getByRole('button', { name: 'Verify selected' }).click();
  await sa.page.getByRole('dialog', { name: 'Bulk action summary' }).waitFor();
  await sa.page.getByRole('dialog', { name: 'Bulk action summary' }).getByText(/1 updated/).waitFor();
  await sa.page.getByRole('button', { name: 'Done' }).click();

  // 7. Sub-role UI restrictions & 403 screens
  await ver.page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await ver.page.locator('aside').waitFor();
  assert.equal(await ver.page.locator('aside').getByRole('link', { name: 'Analytics' }).count(), 0);
  assert.equal(await ver.page.locator('aside').getByRole('link', { name: 'Audit logs' }).count(), 0);
  assert.equal(await ver.page.locator('aside').getByRole('link', { name: 'Categories' }).count(), 0);
  await ver.page.goto('/admin/analytics', { waitUntil: 'domcontentloaded' });
  await ver.page.getByText(/403|don’t have access|Access restricted/i).first().waitFor();
  await ver.page.goto('/admin/audit-logs', { waitUntil: 'domcontentloaded' });
  await ver.page.getByText(/403|don’t have access|Access restricted/i).first().waitFor();

  await cat.page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await cat.page.locator('aside').waitFor();
  assert.equal(await cat.page.locator('aside').getByRole('link', { name: 'Categories' }).count(), 1);
  assert.equal(await cat.page.locator('aside').getByRole('link', { name: 'Analytics' }).count(), 0);
  await cat.page.goto('/admin/audit-logs', { waitUntil: 'domcontentloaded' });
  await cat.page.getByText(/403|don’t have access|Access restricted/i).first().waitFor();

  await sup.page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await sup.page.locator('aside').waitFor();
  assert.equal(await sup.page.locator('aside').getByRole('link', { name: 'Analytics' }).count(), 1);
  assert.equal(await sup.page.locator('aside').getByRole('link', { name: 'Supplier performance' }).count(), 1);
  assert.equal(await sup.page.locator('aside').getByRole('link', { name: 'Audit logs' }).count(), 0);
  await sup.page.goto('/admin/audit-logs', { waitUntil: 'domcontentloaded' });
  await sup.page.getByText(/403|don’t have access|Access restricted/i).first().waitFor();

  // 8. Non-admin redirected away from /admin/*
  await hosp.page.goto('/admin/analytics', { waitUntil: 'domcontentloaded' });
  await hosp.page.waitForURL('**/hospital');

  // 9. Mobile 390x844 overflow checks on new admin screens
  await sa.page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['/admin/analytics', '/admin/supplier-performance', '/admin/audit-logs', '/admin/categories', '/admin/products']) {
    await sa.page.goto(route, { waitUntil: 'domcontentloaded' });
    await sa.page.waitForTimeout(300);
    await assertNoOverflow(sa.page, route);
  }

  // Zero page errors across all 6 contexts
  for (const c of contexts) {
    assert.deepEqual(c.errors, [], `Page errors: ${c.errors.join('; ')}`);
  }

  console.log(JSON.stringify({ ok: true, sseLatencyMs, contexts: 6 }));
} finally {
  for (const c of contexts) await c.context.close().catch(() => {});
  await browser.close().catch(() => {});
}
