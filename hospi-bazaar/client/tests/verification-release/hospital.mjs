import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startClient } from '../validation/local-client.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await startClient();
let browser;
let evidence;
const hospital = { id: 1, hospital_name: 'Synthetic Hospital', hospital_type: 'government', verification_status: 'unverified',
  state: 'Maharashtra', city: 'Pune', registration_number: 'QA-1' };
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  async function session(role, width) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, baseURL: server.baseURL });
    await context.addInitScript(() => sessionStorage.setItem('hb_token', 'hospital-review-test'));
    const page = await context.newPage();
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(server.baseURL).origin) return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      const ok = json => route.fulfill({ json });
      switch (url.pathname) {
        case '/api/events': return route.abort();
        case '/api/auth/me': return ok({ user: role === 'hospital'
          ? { id: 1, type: 'hospital_user', hospitalId: 1, hospitalRole: 'hospital_admin', emailVerified: true }
          : { id: 2, type: 'admin', adminRole: 'verifier', emailVerified: true } });
        case '/api/hospitals/me': return ok({ hospital, evidence, role: 'hospital_admin' });
        case '/api/uploads':
          assert.equal(url.searchParams.get('purpose'), 'hospital-verification');
          return ok({ url: '/files/' + 'a'.repeat(32) + '.pdf' });
        case '/api/hospitals/me/verification-evidence':
          evidence = route.request().postDataJSON();
          return ok({ saved: true });
        case '/api/hospitals/me/request-verification':
          hospital.verification_status = 'under_review';
          return ok({ verification_status: 'under_review' });
        case '/api/admin/hospitals':
          return ok({ hospitals: url.searchParams.get('status') === 'under_review' ? [hospital] : [], total: 1, page: 1, pages: 1 });
        case '/api/admin/hospitals/1':
          return ok({ hospital, evidence, duplicate_count: 1, required_checks: [{ key: 'address', label: 'Facility site address matches' }] });
        case '/api/admin/hospitals/1/verify':
          assert.deepEqual(route.request().postDataJSON(), { checklist: { address: true, duplicates_reviewed: true },
            source: 'official_registry', reference: 'Synthetic registry reference' });
          hospital.verification_status = 'verified';
          return ok({ verification_status: 'verified' });
        default: return ok({});
      }
    });
    return page;
  }
  const buyer = await session('hospital', 390);
  await buyer.goto('/hospital');
  await buyer.getByLabel('Evidence type').selectOption('government_order');
  await buyer.getByLabel('Issuing authority').fill('District Authority');
  await buyer.getByLabel('ABDM Facility ID (optional)').fill('123456789012');
  await buyer.getByLabel('Facility certificate').setInputFiles({ name: 'proof.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await buyer.getByRole('button', { name: 'Submit for verification' }).click();
  await buyer.getByText(/Our team is reviewing/).waitFor();
  assert.equal(evidence.evidence_type, 'government_order');
  assert.equal(await buyer.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  const verifier = await session('admin', 1280);
  await verifier.goto('/admin/hospitals');
  await verifier.getByRole('button', { name: /Synthetic Hospital/ }).click();
  await verifier.getByText(/same registration number/).waitFor();
  assert.equal(await verifier.getByRole('button', { name: 'Verify selected' }).count(), 0);
  await verifier.getByLabel('Facility site address matches').check();
  await verifier.getByLabel('Duplicate registration reviewed and resolved').check();
  await verifier.getByLabel('Registry reference or confirmation details').fill('Synthetic registry reference');
  await verifier.getByRole('button', { name: 'Verify hospital' }).click();
  await verifier.getByText('Hospital verified', { exact: true }).waitFor();
  assert.equal(hospital.verification_status, 'verified');
  console.log('PASS hospital government proof, private upload, duplicate warning and individual approval');
} finally {
  await browser?.close();
  await server.close();
}
