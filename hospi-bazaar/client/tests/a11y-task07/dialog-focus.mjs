// Focused cross-browser regression test for controlled native <Dialog> cancel/close & focus restoration.
// Hard assertions across Chrome, Firefox, and WebKit. Network-blocked synthetic fixtures; zero .env.
//
// Usage (from hospi-bazaar/):
//   $env:PLAYWRIGHT_BROWSERS_PATH = "$env:TEMP\hb021-browsers"
//   $env:HB_PLAYWRIGHT_PATH = "$env:TEMP\hb01-browser\node_modules\playwright-core"
//   node client/tests/a11y-task07/dialog-focus.mjs

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const require = createRequire(import.meta.url);
const pw = require(process.env.HB_PLAYWRIGHT_PATH || 'playwright-core');

const ONLY_BROWSER = process.env.HB_BROWSER || '';
const server = await createServer({
  root: 'client',
  configFile: false,
  envFile: false,
  plugins: [react()],
  server: { host: '127.0.0.1', port: 0, hmr: false, open: false },
});

const PRODUCT = {
  id: 1,
  slug: 'icu-bed-pro',
  name: 'Electric ICU Bed Pro',
  category_id: 11,
  category_name: 'ICU Beds',
  category_slug: 'icu-beds',
  unit_price: 82000,
  gst_rate: 12,
  min_order_qty: 1,
  stock_status: 'in_stock',
  negotiable: true,
  negotiation_min_unit_price: 5000,
  company_name: 'Apex MedTech Pvt Ltd',
  supplier_type: 'manufacturer',
  supplier_city: 'Pune',
  supplier_state: 'Maharashtra',
  service_states: ['Maharashtra'],
  images: [],
  documents: [],
};

const BUYER = {
  id: 101,
  type: 'hospital_user',
  hospitalId: 10,
  hospitalRole: 'hospital_admin',
  fullName: 'Dr. Meera Nair',
  email: 'meera@example.test',
  emailVerified: true,
};

await server.listen();
const baseURL = server.resolvedUrls.local[0];
const browsers = [
  { name: 'chromium', launch: () => pw.chromium.launch({ channel: 'chrome', headless: true }) },
  { name: 'firefox', launch: () => pw.firefox.launch({ headless: true }) },
  { name: 'webkit', launch: () => pw.webkit.launch({ headless: true }) },
].filter((b) => !ONLY_BROWSER || b.name === ONLY_BROWSER);

const failures = [];

try {
  for (const spec of browsers) {
    const browser = await spec.launch();
    try {
      const ctx = await browser.newContext({ baseURL, serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      page.setDefaultTimeout(15000);
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));

      await ctx.route('**/*', (route) => {
        const u = new URL(route.request().url());
        if (u.origin !== new URL(baseURL).origin) return route.abort();
        if (!u.pathname.startsWith('/api/')) return route.continue();
        if (u.pathname === '/api/events') return route.fulfill({ status: 204, body: '' });
        if (u.pathname === '/api/auth/me') return route.fulfill({ json: { user: BUYER } });
        if (u.pathname === '/api/products/icu-bed-pro') return route.fulfill({ json: { product: PRODUCT } });
        if (u.pathname === '/api/notifications/unread-count') return route.fulfill({ json: { unread: 0 } });
        if (u.pathname === '/api/categories') return route.fulfill({ json: { categories: [] } });
        return route.fulfill({ json: {} });
      });

      await page.addInitScript(() => sessionStorage.setItem('hb_token', 'synthetic-token'));
      await page.goto('/products/icu-bed-pro', { waitUntil: 'domcontentloaded' });

      const offerBtn = page.getByRole('button', { name: 'Make an offer' });
      await offerBtn.waitFor();

      // 1. Open via focus + Enter, verify native modal state, close via Escape -> focus returns to opener.
      await offerBtn.focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('dialog[open]');
      const modalCheck = await page.evaluate(() => {
        const d = document.querySelector('dialog[open]');
        return {
          isModal: d ? d.matches(':modal') : false,
          focusInside: Boolean(document.activeElement?.closest('dialog[open]')),
          label: d?.getAttribute('aria-labelledby') ? document.getElementById(d.getAttribute('aria-labelledby'))?.textContent?.trim() : '',
        };
      });
      assert.equal(modalCheck.isModal, true, `${spec.name}: dialog must open as native modal (:modal)`);
      assert.equal(modalCheck.focusInside, true, `${spec.name}: focus must move inside open dialog`);
      assert.equal(modalCheck.label, 'Make an offer', `${spec.name}: dialog aria-labelledby must resolve to title`);

      await page.keyboard.press('Escape');
      await page.waitForSelector('dialog[open]', { state: 'detached' });
      await page.waitForTimeout(200);
      const afterEsc = await page.evaluate(() => ({
        tag: document.activeElement?.tagName,
        text: document.activeElement?.textContent?.trim(),
        anyOpen: Boolean(document.querySelector('dialog[open]')),
      }));
      assert.equal(afterEsc.anyOpen, false, `${spec.name}: dialog must be closed after Escape`);
      assert.equal(afterEsc.tag, 'BUTTON', `${spec.name}: Escape must restore focus to opener BUTTON (got ${afterEsc.tag}:${afterEsc.text})`);
      assert.equal(afterEsc.text, 'Make an offer', `${spec.name}: Escape must restore focus to "Make an offer"`);

      // 2. Open via pure mouse click (no prior .focus() — tests WebKit pointerdown blur), close via Cancel button -> focus returns to opener.
      await offerBtn.click();
      await page.waitForSelector('dialog[open]');
      await page.getByRole('button', { name: 'Cancel' }).click();
      await page.waitForSelector('dialog[open]', { state: 'detached' });
      await page.waitForTimeout(150);
      const afterCancelBtn = await page.evaluate(() => ({
        tag: document.activeElement?.tagName,
        text: document.activeElement?.textContent?.trim(),
      }));
      assert.equal(afterCancelBtn.tag, 'BUTTON', `${spec.name}: Cancel button must restore focus to opener BUTTON (got ${afterCancelBtn.tag}:${afterCancelBtn.text})`);
      assert.equal(afterCancelBtn.text, 'Make an offer', `${spec.name}: Cancel button must restore focus to "Make an offer"`);

      // 3. Bad path: native external dialog.close() -> controlled close completes and restores opener focus.
      await offerBtn.focus();
      await offerBtn.click();
      await page.waitForSelector('dialog[open]');
      await page.evaluate(() => document.querySelector('dialog[open]')?.close());
      await page.waitForSelector('dialog[open]', { state: 'detached' });
      await page.waitForTimeout(150);
      const afterNativeClose = await page.evaluate(() => ({
        tag: document.activeElement?.tagName,
        text: document.activeElement?.textContent?.trim(),
        anyOpen: Boolean(document.querySelector('dialog[open]')),
      }));
      assert.equal(afterNativeClose.anyOpen, false, `${spec.name}: external close must close dialog`);
      assert.equal(afterNativeClose.tag, 'BUTTON', `${spec.name}: external close must restore focus to opener BUTTON`);
      assert.equal(afterNativeClose.text, 'Make an offer', `${spec.name}: external close must restore focus to "Make an offer"`);

      // 4. Bad path: opener removed from DOM while dialog open -> Escape closes dialog and falls back to #main-content.
      await offerBtn.focus();
      await offerBtn.click();
      await page.waitForSelector('dialog[open]');
      await page.evaluate(() => {
        const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Make an offer');
        btn?.remove();
      });
      await page.keyboard.press('Escape');
      await page.waitForSelector('dialog[open]', { state: 'detached' });
      await page.waitForTimeout(150);
      const afterRemoved = await page.evaluate(() => ({
        id: document.activeElement?.id || '',
        tag: document.activeElement?.tagName || '',
      }));
      assert.equal(afterRemoved.id, 'main-content', `${spec.name}: removed opener must fall back to #main-content (got ${afterRemoved.tag}#${afterRemoved.id})`);

      // 5. Bad path: opener disabled while dialog open -> Escape falls back to #main-content.
      await page.goto('/products/icu-bed-pro', { waitUntil: 'domcontentloaded' });
      await offerBtn.waitFor();
      await offerBtn.focus();
      await offerBtn.click();
      await page.waitForSelector('dialog[open]');
      await page.evaluate(() => {
        const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Make an offer');
        if (btn) btn.disabled = true;
      });
      await page.keyboard.press('Escape');
      await page.waitForSelector('dialog[open]', { state: 'detached' });
      await page.waitForTimeout(150);
      const afterDisabled = await page.evaluate(() => ({
        id: document.activeElement?.id || '',
        tag: document.activeElement?.tagName || '',
      }));
      assert.equal(afterDisabled.id, 'main-content', `${spec.name}: disabled opener must fall back to #main-content (got ${afterDisabled.tag}#${afterDisabled.id})`);

      // 6. Focus-trap sanity: native modal never lets Tab land on page chrome outside dialog[open]
      //    (browser UI wrap to document.body is valid in Chromium) and cycles back into dialog controls.
      await page.goto('/products/icu-bed-pro', { waitUntil: 'domcontentloaded' });
      await offerBtn.waitFor();
      await offerBtn.focus();
      await offerBtn.click();
      await page.waitForSelector('dialog[open]');
      let insideHits = 0;
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press('Tab');
        const info = await page.evaluate(() => {
          const ae = document.activeElement;
          const inDialog = Boolean(ae?.closest('dialog[open]')) || ae?.tagName === 'DIALOG';
          const isBody = ae === document.body || !ae;
          return { inDialog, isBody, tag: ae?.tagName || '', text: ae?.textContent?.trim().slice(0, 20) || '' };
        });
        assert.equal(info.inDialog || info.isBody, true, `${spec.name}: Tab #${i + 1} escaped to page element outside modal (${info.tag}:${info.text})`);
        if (info.inDialog) insideHits++;
      }
      assert.ok(insideHits >= 3, `${spec.name}: expected Tab to cycle inside modal controls (got ${insideHits}/6)`);
      await page.keyboard.press('Escape');
      await page.waitForSelector('dialog[open]', { state: 'detached' });

      assert.equal(pageErrors.length, 0, `${spec.name}: unexpected pageerrors: ${pageErrors.join('; ')}`);
      console.log(`PASS ${spec.name}: 6/6 assertions (modal, Escape, Cancel, native close, removed opener fallback, disabled opener fallback, Tab trap)`);
    } catch (err) {
      failures.push(`${spec.name}: ${err.message}`);
      console.error(`FAIL ${spec.name}: ${err.message}`);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}

if (failures.length > 0) {
  console.error(`\nFAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nALL PASS (${browsers.length} browser(s), 0 failures)`);
