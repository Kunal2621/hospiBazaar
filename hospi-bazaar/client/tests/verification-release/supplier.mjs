import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startClient } from '../validation/local-client.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await startClient();
let browser;
let status = 'pending';
let stream;
let sent = false;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ baseURL: server.baseURL });
  await context.addInitScript(() => sessionStorage.setItem('hb_token', 'supplier-test'));
  const page = await context.newPage();
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(server.baseURL).origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const ok = json => route.fulfill({ json });
    switch (url.pathname) {
      case '/api/auth/me': return ok({ user: { id: 2, type: 'supplier_user', supplierId: 5, supplierRole: 'owner', emailVerified: true } });
      case '/api/suppliers/me': return ok({ supplier: { company_name: 'Synthetic Supplier', account_status: 'active', supplier_type: 'manufacturer' },
        verification: { verification_status: status, submitted_at: '2026-12-20T05:00:00Z' },
        categories: [], brands: [], service_locations: [], documents: [] });
      case '/api/suppliers/me/checklist': return ok({ checks: [] });
      case '/api/supplier/products': sent = true; return ok({ products: [], page: 1, pages: 1, total: 0 });
      case '/api/events':
        stream = route;
        if (status === 'verified') return route.abort();
        return;
      default: return ok({});
    }
  });
  await page.goto('/supplier/orders');
  const verification = page.getByRole('region', { name: 'Verification status' });
  await verification.getByText('We have received your application.', { exact: false }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Products', exact: true }).count(), 0);
  assert.equal(sent, false);
  status = 'verified';
  assert.ok(stream, 'supplier stream should be open');
  await stream.fulfill({ contentType: 'text/event-stream',
    body: 'event: invalidate\ndata: {"prefixes":["/suppliers/me"]}\n\n' });
  await verification.getByText('You are verified.', { exact: false }).waitFor();
  const products = page.getByRole('link', { name: 'Products', exact: true });
  await products.waitFor();
  const productsLoaded = page.waitForResponse(response => new URL(response.url()).pathname === '/api/supplier/products' && response.ok());
  await products.click();
  await productsLoaded;
  await page.waitForURL('**/supplier/products');
  assert.equal(sent, true);
  console.log('PASS supplier restricted shell, pending and verified guidance, and live approval unlock');
} finally {
  await browser?.close();
  await server.close();
}
