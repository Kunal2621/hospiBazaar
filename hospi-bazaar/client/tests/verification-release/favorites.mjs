import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startClient } from '../validation/local-client.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await startClient();
let browser;
const accounts = new Map();
const product = { id: 17, slug: 'test-bed', name: 'Test Bed', images: [], specs: {}, specifications: {}, documents: [], service_states: [],
  category_name: 'Beds', unit_price: 500, gst_rate: 12, stock_status: 'in_stock', min_order_qty: 1 };
let failWrite = false;
let unavailable = false;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  async function session(id, width) {
    const context = await browser.newContext({ baseURL: server.baseURL, viewport: { width, height: 844 } });
    await context.addInitScript(id => sessionStorage.setItem('hb_token', String(id)), id);
    const page = await context.newPage();
    await page.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.origin !== new URL(server.baseURL).origin) return route.abort();
      if (!u.pathname.startsWith('/api/')) return route.continue();
      const ok = json => route.fulfill({ json });
      if (u.pathname === '/api/auth/me') return ok({ user: { id, type: 'hospital_user', hospitalId: 10, hospitalRole: 'hospital_admin', emailVerified: true } });
      if (u.pathname.includes('/events')) return route.abort();
      if (u.pathname === '/api/categories') return ok({ categories: [] });
      if (u.pathname === '/api/products') return ok({ products: [product], page: 1, pages: 1, total: 1 });
      if (u.pathname === '/api/products/test-bed') return ok({ product });
      if (u.pathname === '/api/favorites/membership') return ok({ ids: accounts.get(id) ? [product.id] : [] });
      if (u.pathname === '/api/favorites') return ok({ favorites: accounts.get(id) ? [{ ...product, slug: unavailable ? null : product.slug }] : [], page: 1, pages: 1, total: accounts.get(id) ? 1 : 0, limit: 20 });
      if (u.pathname === '/api/favorites/17') {
        if (failWrite) return route.fulfill({ status: 409, json: { error: 'Could not update favorites' } });
        const saved = route.request().method() === 'PUT';
        accounts.set(id, saved);
        return ok({ saved });
      }
      return ok({ unread: 0 });
    });
    return page;
  }
  const first = await session(1, 390);
  await first.goto('/marketplace');
  const heart = first.getByRole('button', { name: 'Favorite Test Bed' });
  await heart.click();
  await first.waitForFunction(() => document.querySelector('[aria-label="Favorite Test Bed"]')?.getAttribute('aria-pressed') === 'true');
  assert.equal(accounts.get(1), true);
  await first.reload();
  await first.getByRole('button', { name: 'Favorite Test Bed', pressed: true }).waitFor();
  assert.equal(await first.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const second = await session(1, 1280);
  await second.goto('/products/test-bed');
  const saved = second.getByRole('button', { name: 'Favorite Test Bed', pressed: true });
  await saved.waitFor();
  failWrite = true;
  await saved.click();
  await second.getByText('Could not update favorites').waitFor();
  await saved.waitFor();
  failWrite = false;
  await saved.click();
  await second.getByRole('button', { name: 'Favorite Test Bed', pressed: false }).waitFor();
  await second.getByRole('button', { name: 'Favorite Test Bed', pressed: false }).click();
  unavailable = true;
  await second.goto('/hospital/favorites');
  await second.getByText(/unavailable/i).first().waitFor();
  await second.getByRole('button', { name: /Remove Test Bed/ }).click();
  await second.getByText('No favorites yet').waitFor();
  accounts.set(1, true);
  const colleague = await session(2, 1280);
  await colleague.goto('/hospital/favorites');
  await colleague.getByText('No favorites yet').waitFor();
  console.log('PASS favorites browser surfaces, failure rollback, second session, unavailable item and account isolation');
} finally {
  await browser?.close();
  await server.close();
}
