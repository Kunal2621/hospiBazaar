import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startClient } from '../validation/local-client.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await startClient();
let browser;
const members = [
  { id: 2, full_name: 'Active Member', role: 'doctor', status: 'active' },
  { id: 3, full_name: 'Pending Member', role: 'doctor', status: 'invited' },
  { id: 4, full_name: 'Removed Member', role: 'doctor', status: 'suspended' },
];
const draft = {
  full_name: 'Sample Invite',
  email: 'invite@example.org',
  mobile: '9876543210',
  role: 'purchase_executive',
};

try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const context = await browser.newContext({ viewport, baseURL: server.baseURL });
    await context.addInitScript(() => sessionStorage.setItem('hb_token', 'synthetic-team-test'));
    const page = await context.newPage();
    const invitations = [];
    let invited = false;
    let releaseFailure;
    const delayedFailure = new Promise(resolve => { releaseFailure = resolve; });

    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      const ok = json => route.fulfill({ json });
      if (path === '/api/events') return route.abort();
      if (path === '/api/auth/me') {
        return ok({ user: { id: 1, type: 'hospital_user', hospitalId: 1, hospitalRole: 'hospital_admin', emailVerified: true } });
      }
      if (path === '/api/team') {
        const added = { ...draft, id: 5, status: 'invited' };
        return ok({ limit: 10, members: invited ? [...members, added] : members });
      }
      if (path === '/api/team/invite') {
        invitations.push(route.request().postDataJSON());
        if (invitations.length === 1) {
          await delayedFailure;
          return route.fulfill({ status: 409, json: { error: 'Unable to send this invitation.' } });
        }
        invited = true;
        return ok({ emailed: true });
      }
      return ok({});
    });

    await page.goto('/hospital/team');
    const seats = page.getByRole('region', { name: 'Seat usage and invitations' });
    const invite = seats.getByRole('button', { name: 'Invite team member' });
    const dialog = page.getByRole('dialog', { name: 'Invite team member' });
    await seats.getByText('2 of 10 seats used').waitFor();
    const [seatsBox, membersBox] = await Promise.all([
      seats.boundingBox(),
      page.getByRole('region', { name: 'Team members' }).boundingBox(),
    ]);
    assert.ok(seatsBox.y + seatsBox.height <= membersBox.y, 'seat usage must be above the team list');
    assert.equal(await page.getByRole('heading', { name: 'What each role can do' }).count(), 0);
    assert.ok(Math.abs(seatsBox.width - membersBox.width) < 1, 'team list must fill the available width');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await dialog.isVisible(), false);

    await invite.click();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await invite.evaluate(button => document.activeElement === button));
    await invite.click();
    await dialog.getByLabel('Full name').fill(draft.full_name);
    await dialog.getByLabel('Email').fill(draft.email);
    await dialog.getByLabel('Mobile').fill(draft.mobile);
    const request = page.waitForRequest(req => new URL(req.url()).pathname === '/api/team/invite');
    await dialog.getByRole('button', { name: 'Send invitation' }).click();
    await request;
    try {
      assert.ok(await dialog.getByRole('button', { name: 'Cancel', exact: true }).isDisabled());
      assert.ok(await dialog.getByRole('button', { name: 'Close', exact: true }).isDisabled());
      assert.ok(await dialog.getByRole('button', { name: 'Sending…' }).isDisabled());
      await page.keyboard.press('Escape');
      assert.ok(await dialog.isVisible(), 'Escape must keep the dialog open during the request');
      assert.deepEqual(invitations, [draft]);
    } finally {
      releaseFailure();
    }
    await dialog.getByText('Unable to send this invitation.').waitFor();
    assert.equal(await dialog.getByLabel('Full name').inputValue(), draft.full_name);
    assert.equal(await dialog.getByLabel('Email').inputValue(), draft.email);
    assert.equal(await dialog.getByRole('button', { name: 'Cancel', exact: true }).isDisabled(), false);

    await dialog.getByRole('button', { name: 'Send invitation' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await seats.getByText('3 of 10 seats used').waitFor();
    assert.deepEqual(invitations, [draft, draft]);
    assert.ok(await invite.evaluate(button => document.activeElement === button));
    await invite.click();
    assert.equal(await dialog.getByLabel('Full name').inputValue(), '');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await context.close();
  }
  console.log('PASS hospital team at 390×844 and 1280×800, including delayed invite failure, keyboard dismissal, retry and seat refresh');
} finally {
  await browser?.close();
  await server.close();
}
