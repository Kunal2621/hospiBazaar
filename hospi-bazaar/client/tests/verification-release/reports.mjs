import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startClient } from '../validation/local-client.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await startClient();
let browser;
const range = { from: '2035-01-01', to: '2035-01-01' };
const partyUsers = {
  hospital: { id: 1, type: 'hospital_user', hospitalId: 1, hospitalRole: 'hospital_admin', emailVerified: true },
  supplier: { id: 2, type: 'supplier_user', supplierId: 2, supplierRole: 'owner', emailVerified: true },
  admin: { id: 3, type: 'admin', adminRole: 'super_admin', emailVerified: true },
};
const cases = [
  { caseName: 'hospital', party: 'hospital', routePath: '/hospital/reports', width: 390 },
  { caseName: 'supplier', party: 'supplier', routePath: '/supplier/reports', width: 390 },
  { caseName: 'admin-reports', party: 'admin', routePath: '/admin/reports', width: 1280 },
  { caseName: 'admin-analytics', party: 'admin', routePath: '/admin/analytics', width: 1280 },
];
const metrics = [{ key: 'placed', label: 'Placed order value' }, { key: 'net', label: 'Net cash movement' }];
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const { caseName, party, routePath, width } of cases) {
    const user = partyUsers[party];
    const context = await browser.newContext({ viewport: { width, height: 850 }, baseURL: server.baseURL });
    await context.addInitScript(() => sessionStorage.setItem('hb_token', 'synthetic-report-test'));
    const requests = [];
    let exportQuery;
    const page = await context.newPage();
    await page.route('**/api/**', (route) => {
      const url = new URL(route.request().url());
      const ok = (json) => route.fulfill({ json });
      if (url.pathname === '/api/events') return route.abort();
      if (url.pathname === '/api/auth/me') return ok({ user });
      if (url.pathname === '/api/suppliers/me') return ok({ verification: { verification_status: 'verified' }, supplier: { account_status: 'active' } });
      if (url.pathname === '/api/reports/orders.xlsx') {
        exportQuery = Object.fromEntries(url.searchParams);
        return route.fulfill({ body: 'mock excel response', contentType: 'application/octet-stream' });
      }
      if (!['/api/reports/summary', '/api/admin/analytics'].includes(url.pathname)) return ok({});
      const preset = url.searchParams.get('preset');
      requests.push(preset);
      const hourly = preset === 'today';
      const empty = preset === 'last_week';
      const events = {
        metrics,
        totals: { placed: empty ? 0 : 1000, net: empty ? 0 : -20 },
        series: [{ bucket: hourly ? '2035-01-01 00:00' : '2035-01-01', placed: empty ? 0 : 1000, net: empty ? 0 : -20 }],
      };
      return ok({
        party, range, events, period: { grain: hourly ? 'hour' : 'day', timezone: 'Asia/Kolkata' },
        money: caseName === 'admin-reports' ? { platform_fee: 145, platform_fee_pending: 32 } : undefined,
        totals: { orders: empty ? 0 : 1 }, parties: [], products: empty ? [] : [{ name: 'Test product', value: 1000 }],
        statuses: empty ? [] : [{ status: 'completed', orders: 1, value: 1000 }],
        kpis: {}, funnel: [], backlog: {}, throughput: {}, definitions: {},
        categories: empty ? [] : [{ category_id: 1, category_name: 'Test category', value_before_gst: 1000 }],
      });
    });
    const initialResponse = party === 'admin'
      ? page.waitForResponse((res) => {
          const url = new URL(res.url());
          return caseName === 'admin-analytics'
            ? url.pathname === '/api/admin/analytics' && url.searchParams.get('preset') === '90d'
            : url.pathname === '/api/reports/summary' && url.searchParams.get('preset') === '12m';
        })
      : null;
    await page.goto(routePath);
    if (initialResponse) assert.equal((await initialResponse).ok(), true);
    await page.getByRole('heading', { name: 'Trend over time' }).waitFor();
    if (caseName === 'admin-reports') {
      assert.equal(await page.getByLabel('Period', { exact: true }).inputValue(), '12m', 'admin reports default preset should be 12m');
    }
    if (caseName === 'admin-analytics') {
      const period = page.getByLabel('Period', { exact: true });
      assert.equal(await period.inputValue(), '90d');
      assert.ok(await period.locator('option[value="30d"]').count());
    }
    if (caseName === 'supplier' || party === 'admin') {
      assert.equal(await page.getByLabel('From (IST)').count(), 0, `${caseName} custom From should start hidden`);
      assert.equal(await page.getByLabel('To (IST)').count(), 0, `${caseName} custom To should start hidden`);
      const customResponse = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === (caseName === 'admin-analytics' ? '/api/admin/analytics' : '/api/reports/summary') && url.searchParams.get('from') === range.from && url.searchParams.get('to') === range.to && !url.searchParams.has('preset');
      });
      await page.getByLabel('Period', { exact: true }).selectOption('custom');
      assert.equal((await customResponse).ok(), true);
      await page.getByLabel('From (IST)').waitFor();
      await page.getByLabel('To (IST)').waitFor();
      const presetResponse = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === (caseName === 'admin-analytics' ? '/api/admin/analytics' : '/api/reports/summary') && url.searchParams.get('preset') === 'fy';
      });
      await page.getByLabel('Period', { exact: true }).selectOption('fy');
      assert.equal((await presetResponse).ok(), true);
      assert.equal(await page.getByLabel('From (IST)').count(), 0, `${caseName} custom From should hide on preset`);
      assert.equal(await page.getByLabel('To (IST)').count(), 0, `${caseName} custom To should hide on preset`);
    }
    for (const preset of ['week', 'last_week', 'month', '3m', 'today']) {
      const response = page.waitForResponse((res) => new URL(res.url()).searchParams.get('preset') === preset);
      await page.getByLabel('Period', { exact: true }).selectOption(preset);
      await response;
      if (preset === 'last_week') await page.getByText('No orders placed in this period.').waitFor();
    }
    if (caseName === 'admin-reports') {
      const ledger = page.getByRole('region', { name: 'Marketplace Financial & Fee Ledger (IST)' });
      await ledger.waitFor();
      await ledger.getByRole('rowheader', { name: '2035-01-01 00:00' }).waitFor();
      await ledger.getByRole('cell', { name: '₹1,000' }).waitFor();
    }
    await page.getByLabel('Trend metric').selectOption('net');
    const summary = page.getByText('View trend data', { exact: true });
    await summary.focus();
    await page.keyboard.press('Enter');
    await page.locator('.report-trend').getByRole('cell', { name: '₹-20' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${caseName} report overflows viewport`);
    await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Excel' }).click()]);
    assert.deepEqual(exportQuery, { ...range, grain: 'hour' });
    assert.ok(requests.includes('today'));
    await context.close();
  }
  console.log('PASS hospital, supplier, admin reports and admin analytics presets, empty period, financial ledger, keyboard chart table, mobile layout and export range');
} finally {
  await browser?.close();
  await server.close();
}
