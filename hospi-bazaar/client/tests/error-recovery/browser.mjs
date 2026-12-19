// Run from hospi-bazaar with playwright-core available through NODE_PATH.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await createServer({
  root: 'client', configFile: false, envFile: false, plugins: [react()],
  server: { host: '127.0.0.1', hmr: false, open: false },
});
let browser;
try {
  await server.listen();
  const baseURL = server.resolvedUrls.local[0];
  console.log(baseURL);
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(90000);
  let user, crash = false, offline = false;
  const errors = [], writes = [];
  page.on('console', msg => {
    if (offline && msg.text().includes('net::ERR_INTERNET_DISCONNECTED')) return;
    if (msg.type() === 'error' && !crash && !msg.text().includes('404 (Not Found)')) errors.push(msg.text().slice(0, 100));
  });
  page.on('pageerror', e => { if (!crash) errors.push(e.name), console.log(e.name,e.message.slice(0,80)); });
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== new URL(baseURL).origin) return route.abort();
    if (req.method() !== 'GET') {
      writes.push(req.method());
      return route.abort();
    }
    const path = url.pathname;
    if (path.startsWith('/api/')) {
      if (path === '/api/products/missing') return route.fulfill({ status: 404, json: { error: 'Item unavailable' } });
      return route.fulfill({ json: {
        user, categories: [], checks: [], products: [], total: 0, notifications: [], unread: 0,
        suppliers: [], hospitals: [], documents: [], brands: [], service_locations: [],
        supplier: { company_name: 'Test supplier', supplier_type: 'manufacturer' },
        verification: { verification_status: 'verified' },
        hospital: { hospital_name: 'Test hospital', verification_status: 'verified', hospital_type: 'private' },
        role: user?.hospitalRole,
      } });
    }
    // Substitute only the initial auth read in this isolated browser.
    if (user && path === '/src/api.js') {
      const response = await route.fetch();
      const body = (await response.text()).replace(/export const getToken = [^;]+;/, 'export const getToken = () => true;');
      return route.fulfill({ response, body });
    }
    if (path === '/src/main.jsx' && page.url().includes('?code=')) {
      return route.fulfill({ contentType: 'text/javascript', body: "import '/tests/error-recovery/fixture.jsx'" });
    }
    if (crash && path === '/src/pages/admin/Admin.jsx') {
      const response = await route.fetch();
      const body = (await response.text()).replace('function AdminHome() {', 'function AdminHome() { throw Error("fixture only");');
      return route.fulfill({ response, body });
    }
    return route.continue();
  });

  const shown = selector => page.locator(selector).first().waitFor();
  const visit = async (path, selector = 'h1') => {
    await page.goto(path, { waitUntil:'domcontentloaded' });
    await shown(selector);
    assert.equal(new URL(page.url()).pathname, path.split('?')[0]);
    assert.equal(await page.locator('.hb-error__code').count(), selector === 'h1' ? 0 : 1, path);
    console.log('OK', path);
  };
  const missing = async path => {
    await visit(path, '.hb-error h1');
    assert.match(await page.title(), /find that page/);
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H1');
  };
  const fit = async () => {
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.hb-error .btn, .hb-error p, .hb-error h1')].every(el => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && el.scrollHeight <= el.clientHeight + 1;
      }));
    assert(fits, 'Overflow at ' + page.viewportSize().width);
  };
  const sizes = [[320,568],[360,800],[390,844],[430,932],[768,1024],[1280,800],[1440,900],[1920,1080]];
  const responsive = async name => {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => {})));
      });
      await fit();
      assert(await page.evaluate(() => [...document.querySelectorAll('.hb-error .btn')].every(el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })), 'Covered recovery control');
      if ([390,1280].includes(width)) await page.screenshot({ animations:'disabled', path: join(tmpdir(), 'HB01-' + name + '-' + width + '.png') });
    }
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setDeviceMetricsOverride', {width:640, height:400, deviceScaleFactor:2, mobile:false});
    await fit();
    await session.send('Emulation.clearDeviceMetricsOverride');
    await session.detach();
    await page.setViewportSize({width:1280,height:800});
    console.log('8 sizes plus 2x reflow', name);
  };

  for (const path of ['/invalid-link','/hospital/unknown-page','/supplier/unknown-page','/admin/unknown-page',
    '/hospital/orders/invalid/extra-path','/products/not-a-route/extra-path','/unknown-page']) await missing(path);
  await responsive('404');
  await page.reload();
  await shown('.hb-error h1');
  assert(page.url().endsWith('/unknown-page'));
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Go to homepage');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await shown('#mp-title');
  await page.goBack();
  await shown('.hb-error');
  await page.goForward();
  await shown('#mp-title');
  for (const path of ['/login','/register/hospital','/register/supplier','/marketplace']) await visit(path);
  await visit('/login');
  const field = page.locator('input').first();
  await field.fill('draft');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
  offline = true;
  await context.setOffline(true);
  await shown('[data-state="offline"]');
  assert.equal(await page.locator('.hb-connection').count(), 1);
  await context.setOffline(false);
  offline = false;
  await shown('[data-state="online"]');
  await page.locator('.hb-connection').waitFor({ state: 'hidden' });
  assert.equal(await field.inputValue(), 'draft');
  await page.goto('/products/missing');
  await page.getByRole('heading',{name:'This item couldn’t be found'}).waitFor();
  assert.equal(new URL(page.url()).pathname, '/products/missing');
  assert.equal(await page.getByText('Back to the marketplace').getAttribute('href'),'/marketplace');
  assert.equal(await page.locator('.site-header').count(),1);
  await page.goto('/admin/suppliers');
  await page.waitForURL('**/login');
  for (const [base, account, denied, heading] of [
    ['hospital',{ type:'hospital_user', hospitalRole:'doctor' },'team','Test hospital'],
    ['supplier',{ type:'supplier_user', supplierRole:'sales' },'reports','Test supplier'],
    ['admin',{ type:'admin', adminRole:'verifier' },'users','Overview'],
  ]) {
    user = { ...account, emailVerified:true, fullName:'Test user' };
    await missing('/' + base + '/unknown-page');
    await page.getByText('Return to dashboard').click();
    await page.getByRole('heading', { name: heading, exact:true }).waitFor();
    assert(page.url().endsWith('/' + base));
    await visit('/' + base + '/' + denied, '.hb-error h1');
    await shown('.shell');
    assert.match(await page.locator('.hb-error').innerText(), /403/);
    await responsive(base);
    await page.getByText('Return to dashboard').click();
    await page.getByRole('heading', { name: heading, exact:true }).waitFor();
  }
  for (const kind of ['suppliers','hospitals']) {
    await visit('/admin/' + kind);
    assert.match(await page.locator('h1').innerText(), /verification/);
  }
  await page.evaluate(() => {
    history.pushState({ idx: (history.state?.idx || 0) + 1, key:'fixture' }, '', '/admin/unknown-page');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.getByText('Go back', { exact:true }).click();
  await page.waitForURL('**/admin/hospitals');
  await page.goto('/hospital');
  await page.waitForURL('**/admin');
  crash = true;
  await visit('/admin', '.hb-error h1');
  assert.equal(await page.locator('.shell .hb-error').count(), 1);
  assert.doesNotMatch(await page.locator('body').innerText(), /fixture only/);
  await page.locator('aside a[href="/admin/suppliers"]').first().click();
  await page.getByRole('heading', { name:'Supplier verification' }).waitFor();
  await page.locator('.hb-error').waitFor({ state:'detached' });
  crash = false;
  user = null;
  for (const next of ['/hospital/orders','//example.invalid','https://example.invalid','/login','/admin/../login']) {
    await visit('/?code=401&next=' + encodeURIComponent(next), '.hb-error');
    await page.getByText('Sign in', { exact:true }).click();
    await page.waitForURL('**/login');
    assert.equal(await page.evaluate(() => history.state.usr?.returnTo), next === '/hospital/orders' ? next : undefined);
  }
  for (const code of [400,404,409,410,413,415,422,429,502,503,504]) {
    await visit('/?code=' + code, '.hb-error');
    assert.match(await page.locator('.hb-error').innerText(), new RegExp(String(code)));
    if (code === 422) await responsive('long');
    if (code === 429) assert.equal(await page.getByRole('timer').count(), 0);
    if (code === 503) await page.getByText('Scheduled maintenance is underway.').waitFor();
    if (code === 409 || code === 504) {
      assert.equal(await page.getAttribute('body','data-retried'), null);
      await page.locator('.hb-error button').click();
      assert.equal(await page.getAttribute('body','data-retried'), 'yes');
    }
  }
  await visit('/?code=429&wait', '.hb-error');
  assert(await page.locator('.hb-error button').isDisabled());
  await page.getByRole('timer').waitFor({ state:'detached' });
  assert(await page.locator('.hb-error button').isEnabled());
  for (const mode of ['payment','write']) {
    await visit('/?code=504&' + mode, '.hb-error');
    assert.equal(await page.locator('.hb-error button').count(), 0);
    assert.match(await page.locator('.hb-error').innerText(), /status/);
    assert.equal(await page.getAttribute('body','data-retried'), null);
  }
  assert.deepEqual(writes, []);
  assert.deepEqual(errors, []);
  console.log('PASS. Screenshots in', tmpdir());
} finally {
  await browser?.close();
  await server.close();
}
