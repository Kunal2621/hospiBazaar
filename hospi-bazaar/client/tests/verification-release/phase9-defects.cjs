'use strict';

// Run from a migrated local test environment with a built client and Playwright Chrome.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { createRequire } = require('node:module');
const path = require('node:path');
const { chromium } = require('playwright-core');

const appRoot = path.resolve(__dirname, '../../..');
const serverRequire = createRequire(path.join(appRoot, 'server', 'package.json'));
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.DB_HOST, '127.0.0.1');
assert.match(process.env.DB_NAME || '', /^hb_\w+_test$/);
const config = serverRequire('./src/config');
assert.equal(config.payments.mode, 'mock');
assert(!config.smtp.host && !config.bucket);

const express = serverRequire('express');
const app = serverRequire('./src/app');
const { pool } = serverRequire('./src/db');
const dist = path.join(appRoot, 'client', 'dist');
app.use(express.static(dist));
app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));

const run = Date.now().toString().slice(-7);
const taxDigits = run.slice(-4);
const password = 'Demo-' + randomUUID() + '-3';
const email = (role) => 'phase9-' + role + '-' + run + '@example.invalid';
const companyName = (width) => 'Synthetic Phase 9 Supplier ' + run + ' ' + width;
const fill = async (page, fields) => {
  for (const [field, value] of Object.entries(fields)) await page.locator('[name="' + field + '"]').fill(value);
};

async function seedAccounts() {
  await pool.query(
    "INSERT INTO users (full_name,email,mobile,password_hash,user_type,admin_role) VALUES ('QA Admin',?,?,?,'admin','super_admin')",
    [email('admin'), '900' + run, await serverRequire('bcryptjs').hash(password, 4)]);
  const pan = 'QPHAA' + taxDigits + 'F';
  const response = await serverRequire('supertest')(app).post('/api/auth/register/hospital').send({
    hospital: {
      hospital_name: 'Synthetic Phase 9 Hospital ' + run, hospital_type: 'private',
      registration_number: 'P9-H-' + run, registered_address: '10 Test Road',
      city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001', phone: '0755' + run,
      email: email('hospital'), contact_person_name: 'QA Buyer', contact_person_designation: 'MD',
      contact_person_mobile: '987' + run, contact_person_email: email('hospital'), gstin: '23' + pan + '1Z5', pan,
    },
    user: { full_name: 'QA Buyer', email: email('hospital'), mobile: '987' + run, password },
    terms_accepted: true,
  });
  assert.equal(response.status, 201, 'Hospital fixture');
  await pool.query("UPDATE hospitals SET verification_status='verified' WHERE id=?", [response.body.user.hospitalId]);
  await pool.query('UPDATE users SET email_verified_at=NOW() WHERE id=?', [response.body.user.id]);
}

async function register(page, width) {
  const mobile = width === 390;
  const address = 'Plot 8, Pune Road';
  const pan = (mobile ? 'QPSMA' : 'QPSDA') + taxDigits + 'B';
  const supplierEmail = email(mobile ? 'supplier-mobile' : 'supplier');
  await page.goto('/register/supplier');
  await fill(page, {
    company_name: companyName(width), pan, gstin: '27' + pan + '1Z5',
    phone: '020' + run, email: supplierEmail, business_proof_number: 'P9-S-' + run + '-' + width,
    registered_address: address, city: 'Pune', state: 'Maharashtra', pincode: '411001',
  });
  const next = () => page.getByRole('button', { name: 'Continue', exact: true }).click();
  await next();
  const chip = page.locator('label.reg-sup__chip').filter({ hasText: 'Hospital Beds' }).first();
  const checkbox = chip.locator('input');
  await chip.locator('span').click();
  assert(await checkbox.isChecked());
  await checkbox.focus();
  await page.keyboard.press('Space');
  assert.equal(await checkbox.isChecked(), false);
  await page.keyboard.press('Space');
  assert(await checkbox.isChecked());

  await fill(page, { factory_address: address, trademark_number: 'P9-' + run, brands: 'DemoBrand', states: 'Maharashtra' });
  await next();
  await fill(page, { account_holder_name: 'Synthetic Medical', account_number: '123456789012', ifsc: 'HDFC0001234' });
  const files = page.locator('input[type=file]');
  assert.equal(await files.count(), 5);
  for (let index = 0; index < 5; index++) {
    const upload = page.waitForResponse(res => res.url().endsWith('/api/uploads/registration'));
    await files.nth(index).setInputFiles({
      name: 'synthetic-' + index + '.pdf', mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF'),
    });
    assert((await upload).ok());
    await page.getByText('File added', { exact: true }).nth(index).waitFor();
  }
  await next();
  await fill(page, { full_name: 'Synthetic Owner', user_email: supplierEmail, user_mobile: '912' + run, password });
  await page.locator('form input[type=checkbox]').check();
  const submit = page.waitForResponse(res => res.url().endsWith('/api/auth/register/supplier'));
  await page.getByRole('button', { name: 'Submit application' }).click();
  const response = await submit;
  assert.equal(response.status(), 201);
  const id = (await response.json()).user.supplierId;
  await page.waitForURL('**/supplier/verification');
  const [[row]] = await pool.query(
    'SELECT v.verification_status, (SELECT COUNT(*) FROM supplier_documents WHERE supplier_id=v.supplier_id) AS docs, ' +
    '(SELECT COUNT(*) FROM supplier_categories sc JOIN categories c ON c.id=sc.category_id WHERE supplier_id=v.supplier_id AND c.slug=?) AS category_count ' +
    'FROM supplier_verification v WHERE v.supplier_id=?', ['hospital-beds', id]);
  assert.deepEqual(row, { verification_status: 'pending', docs: 5, category_count: 1 });
  console.log('PASS E2E-005 registration, category and five saved documents at ' + width + 'px');
  return id;
}

async function approve(admin, supplier, id) {
  // Seed the email prerequisite so this check needs no mail provider.
  await pool.query('UPDATE users SET email_verified_at=NOW() WHERE email=?', [email('supplier')]);
  await supplier.goto('/supplier/products');
  await supplier.waitForURL('**/supplier/verification');
  await supplier.getByRole('region', { name: 'Verification status' }).waitFor();
  const products = supplier.locator('a[href="/supplier/products"]').first();
  assert.equal(await products.count(), 0);
  const documentStart = await supplier.evaluate(() => performance.timeOrigin);

  await admin.goto('/admin/suppliers');
  const openReview = () => admin.locator('button.aq__item').filter({ hasText: companyName(1280) }).click();
  const post = async (label, action, status) => {
    const saved = admin.waitForResponse(res => res.url().endsWith('/api/admin/suppliers/' + id + '/' + action));
    await admin.getByRole('button', { name: label, exact: true }).click();
    assert.equal((await saved).status(), 200);
    const [[row]] = await pool.query('SELECT verification_status FROM supplier_verification WHERE supplier_id=?', [id]);
    assert.equal(row.verification_status, status);
  };
  await openReview();
  await post('Start verification', 'start-verification', 'under_verification');
  await admin.locator('.aq__review').waitFor({ state: 'detached' });
  await admin.getByRole('button', { name: 'In review', exact: true }).click();
  await openReview();
  const verify = admin.getByRole('button', { name: 'Verify supplier', exact: true });
  await verify.waitFor();
  assert(await verify.isDisabled());
  const checks = admin.locator('.aq__review input.aq__checkbox');
  const count = await checks.count();
  assert.equal(count, 8);
  for (const checkbox of await checks.all()) await checkbox.check();
  await post('Verify supplier', 'verify', 'verified');
  await products.waitFor({ timeout: 20000 });
  assert.equal(await supplier.evaluate(() => performance.timeOrigin), documentStart);
  await products.click();
  await supplier.waitForURL('**/supplier/products');
  console.log('PASS E2E-017 approval and live Products access');
}

async function main() {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const newPage = async (width) => {
      const page = await browser.newPage({ baseURL: origin, viewport: { width, height: width === 390 ? 844 : 800 } });
      page.setDefaultTimeout(15000);
      await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      return page;
    };
    const login = async (role, width) => {
      const page = await newPage(width);
      await page.goto('/login');
      await page.locator('input[type=email]').fill(email(role));
      await page.locator('input[type=password]').fill(password);
      await page.locator('form button[type=submit]').click();
      await page.waitForURL('**/' + role);
      await page.locator('.shell__content main').waitFor();
      return page;
    };

    await seedAccounts();
    const supplier = await newPage(1280);
    const id = await register(supplier, 1280);
    const admin = await login('admin', 1280);
    await approve(admin, supplier, id);
    await admin.close();
    await supplier.close();
    const phone = await newPage(390);
    await register(phone, 390);
    await phone.close();

    for (const role of ['hospital', 'admin', 'supplier']) {
      for (const width of [1280, 390]) {
        const page = await login(role, width);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('.shell__content main').waitFor();
        if (width === 390) await page.getByRole('button', { name: role === 'admin' ? 'Open navigation' : 'Open menu' }).click();
        await page.getByRole('button', { name: 'Sign out', exact: true }).click();
        await page.waitForURL(origin + '/');
        assert.equal(await page.evaluate(() => sessionStorage.getItem('hb_token')), null);
        await page.reload();
        assert.equal(new URL(page.url()).pathname, '/');
        await page.goBack();
        assert.equal(await page.locator('.shell__content main').count(), 0);
        await page.goto('/' + role);
        await page.waitForURL('**/login');
        await page.locator('form input[type=password]').waitFor();
        await page.close();
        console.log('PASS E2E-001 ' + role + ' logout and protected re-entry at ' + width + 'px');
      }
    }
    const expired = await login('hospital', 1280);
    await expired.route('**/api/auth/me', route => route.fulfill({
      status: 401, json: { error: 'Your session has expired' },
    }));
    await expired.reload();
    await expired.getByRole('link', { name: 'Sign in', exact: true }).click();
    await expired.waitForURL('**/login');
    assert.equal(await expired.evaluate(() => sessionStorage.getItem('hb_token')), null);
    await expired.close();
    console.log('PASS expired session recovers through sign-in');
  } finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await pool.end();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
