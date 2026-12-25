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
const metrics = [{ key: 'placed', label: 'Placed order value' }, { key: 'net', label: 'Net cash movement' }];
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const [party, user] of Object.entries(partyUsers)) {
    const context = await browser.newContext({ viewport: { width: party === 'admin' ? 1280 : 390, height: 850 }, baseURL: server.baseURL });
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
        totals: { orders: empty ? 0 : 1 }, parties: [], products: empty ? [] : [{ name: 'Test product', value: 1000 }],
        statuses: empty ? [] : [{ status: 'completed', orders: 1, value: 1000 }],
        kpis: {}, funnel: [], backlog: {}, throughput: {}, definitions: {},
        categories: empty ? [] : [{ category_id: 1, category_name: 'Test category', value_before_gst: 1000 }],
      });
    });
    await page.goto(party === 'admin' ? '/admin/analytics' : `/${party}/reports`);
    await page.getByRole('heading', { name: 'Trend over time' }).waitFor();
    for (const [name, preset] of [['This week', 'week'], ['Last week', 'last_week'], ['This month', 'month'], ['Last three months', '3m'], ['Today', 'today']]) {
      const response = page.waitForResponse((res) => new URL(res.url()).searchParams.get('preset') === preset);
      if (party === 'hospital') await page.getByLabel('Period').selectOption(preset);
      else await page.getByRole('button', { name, exact: true }).click();
      await response;
      if (preset === 'last_week') await page.getByText('No orders placed in this period.').waitFor();
    }
    await page.getByLabel('Trend metric').selectOption('net');
    const summary = page.getByText('View trend data', { exact: true });
    await summary.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('cell', { name: '₹-20' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${party} report overflows viewport`);
    await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Excel' }).click()]);
    assert.deepEqual(exportQuery, { ...range, grain: 'hour' });
    assert.ok(requests.includes('today'));
    await context.close();
  }
  console.log('PASS hospital, supplier and admin report presets, empty period, keyboard chart table, mobile layout and export range');
} finally {
  await browser?.close();
  await server.close();
}
