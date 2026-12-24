import { expect, test, type Page } from '@playwright/test';
import { toDateString } from '../shared/dates';
import { client, freshEmail, key, newPage, PASSWORD, register } from './helpers';

// There is only one admin at a time (e2e/setup.sql), so these run one after another.
test.describe.configure({ mode: 'default' });

const sheet = (page: Page) => page.getByRole('dialog');
const today = toDateString(new Date());
const record = (change: object = {}) => ({ type: 'expense', amount: 5000, categoryId: null, note: '', date: today, ...change });

test('the admin panel opens only for an admin and hides emails and single records', async ({ playwright }) => {
  const [a, owner] = await Promise.all([client(playwright), client(playwright)]);
  await a.register();
  const person = (await a.call('GET', '/session')).body.user;
  await a.call('POST', '/transactions', record({ amount: 7654321, note: 'secret note' }));
  expect(await a.call('GET', '/admin')).toMatchObject({ status: 404, body: { error: 'not_found' } });
  expect((await a.call('PATCH', '/me', { admin: 1 })).body.user.admin).toBe(0);
  expect((await a.call('GET', '/admin')).status).toBe(404);

  const { photo } = (await a.call('PUT', '/me/photo', { photo: Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64') })).body.user;

  await owner.register(`admin-${freshEmail()}`);
  expect((await owner.photo(photo)).status).toBe(200);
  expect((await owner.call('GET', '/session')).body.user.admin).toBe(1);
  const { status, body } = await owner.call('GET', '/admin?offset=300');
  expect(status).toBe(200);
  expect(body.people.total).toBeGreaterThanOrEqual(2);
  expect(body.records.total).toBeGreaterThanOrEqual(1);
  expect(Object.keys(body.list[0]).sort()).toEqual(['balance', 'currency', 'id', 'joinedAt', 'lastName', 'name', 'photo', 'seenAt', 'verified']);
  expect(body.people.newWeek).toBeGreaterThanOrEqual(2);
  expect(body.records.today).toBeGreaterThanOrEqual(1);
  expect(body.list).toContainEqual(expect.objectContaining({ id: person.id, currency: 'USD', balance: -638, photo }));
  expect(JSON.stringify(body)).not.toMatch(/@|secret|salt|hash/);
  expect((await owner.call('GET', '/admin?offset=9999')).status).toBe(400);
  expect((await owner.call('GET', '/admin?page=0')).status).toBe(400);
  expect(body.list.length).toBeLessThanOrEqual(15);
  expect((await owner.call('GET', '/admin?page=9999')).body).toMatchObject({ first: 149970, list: [] });
});

test('a one-time code from the admin sets a new password once and signs everyone else out', async ({ playwright }) => {
  const [admin, owner, thief, other] = await Promise.all([client(playwright), client(playwright), client(playwright), client(playwright)]);
  const adminEmail = await admin.register(`admin-${freshEmail()}`);
  const email = await owner.register();
  await owner.call('POST', '/transactions', record());
  await thief.call('POST', '/auth/login', { email, key: key() });
  const otherEmail = await other.register();
  const idOf = async (one: typeof owner) => (await one.call('GET', '/session')).body.user.id as string;
  const [id, adminId] = await Promise.all([idOf(owner), idOf(admin)]);

  // Only the admin makes one, with the own password, and only when the email belongs to the chosen person
  expect(await owner.call('POST', `/admin/people/${id}/recovery`, { email, key: key() })).toMatchObject({ status: 404, body: { error: 'not_found' } });
  const make = (change: object = {}) => admin.call('POST', `/admin/people/${id}/recovery`, { email, key: key(), ...change });
  expect(await make({ key: key('z') })).toMatchObject({ status: 400, body: { error: 'wrong_password' } });
  expect(await make({ email: '' })).toMatchObject({ status: 400, body: { field: 'email' } });
  for (const wrongEmail of [freshEmail(), otherEmail]) expect(await make({ email: wrongEmail })).toMatchObject({ status: 404, body: { error: 'other_email' } });
  expect((await admin.call('POST', `/admin/people/${adminId}/recovery`, { email: adminEmail, key: key() })).status).toBe(404);
  const first = (await make()).body.code;
  const made = await make({ email: email.toUpperCase() });
  expect(made.status).toBe(200);
  expect(Object.keys(made.body).sort()).toEqual(['code']);
  const { code } = made.body;
  expect(code).toMatch(/^([0-9A-Z]{4}-){4}[0-9A-Z]{4}$/);

  const recover = (change: object = {}) => other.call('POST', '/auth/recover', { email, code, newKey: key('d'), ...change });
  const wrong = { status: 400, body: { error: 'wrong_recovery' } };
  for (const bad of [first, '0000-0000-0000-0000-0000', '', { $ne: '' }]) expect(await recover({ code: bad })).toMatchObject(wrong);
  expect(await recover({ email: freshEmail() })).toMatchObject(wrong);
  expect((await recover({ newKey: 'short' })).status).toBe(400);

  // Typed by hand: small letters, spaces instead of dashes
  const done = await recover({ email: email.toUpperCase(), code: code.toLowerCase().replaceAll('-', ' ') });
  expect(done).toMatchObject({ status: 200, body: { user: { email } } });
  expect(JSON.stringify(done.body)).not.toMatch(/salt|hash|code/);
  expect((await other.call('GET', '/transactions')).body.items).toHaveLength(1);
  expect((await thief.call('GET', '/transactions')).status).toBe(401);
  expect((await owner.call('GET', '/transactions')).status).toBe(401);
  expect((await owner.call('POST', '/auth/login', { email, key: key() })).status).toBe(401);
  expect((await owner.call('POST', '/auth/login', { email, key: key('d') })).status).toBe(200);
  expect(await recover()).toMatchObject(wrong);

  // A code used twice at once works once, and a password changed in the settings takes a waiting code away
  const second = (await make()).body.code;
  const race = await Promise.all([recover({ code: second, newKey: key('e') }), recover({ code: second, newKey: key('f') })]);
  expect(race.map((r) => r.status).sort()).toEqual([200, 400]);
  const third = (await make()).body.code;
  const now = race[0]!.status === 200 ? key('e') : key('f');
  expect((await other.call('POST', '/me/password', { key: now, newKey: key('a') })).status).toBe(204);
  expect(await recover({ code: third })).toMatchObject(wrong);

  // A code whose time is over is of no use (`e2e/setup.sql` moves the time for an address that starts with "late-")
  const late = `late-${freshEmail()}`;
  const { user } = (await owner.call('POST', '/auth/register', { name: 'Late', email: late, key: key() })).body;
  const old = await admin.call('POST', `/admin/people/${user.id}/recovery`, { email: late, key: key() });
  expect(old.status).toBe(200);
  expect(await recover({ email: late, code: old.body.code })).toMatchObject(wrong);
});

test('only the admin deletes another account, with a password, and never the own one', async ({ playwright }) => {
  const [a, b, owner] = await Promise.all([client(playwright), client(playwright), client(playwright)]);
  await a.register();
  await b.register();
  await b.call('POST', '/transactions', record({ amount: 500 }));
  const id = async (who: typeof a) => (await who.call('GET', '/session')).body.user.id;
  const [aId, bId] = [await id(a), await id(b)];
  expect(await a.call('DELETE', `/admin/people/${bId}`, { key: key() })).toMatchObject({ status: 404, body: { error: 'not_found' } });

  await owner.register(`admin-${freshEmail()}`);
  for (const body of [{}, { key: key('f') }]) {
    expect(await owner.call('DELETE', `/admin/people/${bId}`, body)).toMatchObject({ status: 400, body: { error: 'wrong_password' } });
  }
  expect(await id(b)).toBe(bId);
  expect((await owner.call('DELETE', `/admin/people/${bId}`, { key: key() })).status).toBe(204);
  expect((await b.call('GET', '/session')).body.user).toBeNull();
  expect(await id(a)).toBe(aId);
  expect(await owner.call('DELETE', `/admin/people/${bId}`, { key: key() })).toMatchObject({ status: 404, body: { error: 'person_not_found' } });
  expect((await owner.call('DELETE', `/admin/people/${await id(owner)}`, { key: key() })).status).toBe(404);
});

test('the admin panel in the browser: a person, a code for a forgotten password, and deleting', async ({ page, playwright, browser }) => {
  const person = await client(playwright);
  const email = freshEmail();
  const name = `Zulfiya ${crypto.randomUUID().slice(0, 8)}`;
  await person.call('POST', '/auth/register', { name, email, key: key() });
  // The panel begins with those who were here last
  await person.call('GET', '/session');
  await register(page, `admin-${freshEmail()}`);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Admin panel' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText('@');
  const row = page.getByRole('button', { name });

  await row.click();
  await sheet(page).getByRole('button', { name: 'Reset a password' }).click();
  await sheet(page).getByRole('button', { name: 'Get the code' }).click();
  await expect(sheet(page).getByText('Enter an email')).toBeVisible();
  await sheet(page).getByLabel('Email of the user').fill(freshEmail());
  await sheet(page).getByLabel('Your password', { exact: true }).fill(PASSWORD);
  await sheet(page).getByRole('button', { name: 'Get the code' }).click();
  await expect(sheet(page).getByText('This user has another email.')).toBeVisible();
  await sheet(page).getByLabel('Email of the user').fill(email);
  await sheet(page).getByRole('button', { name: 'Get the code' }).click();
  const code = await page.getByTestId('recovery-code').innerText();
  // On the smallest phone the code still fits
  await page.setViewportSize({ width: 320, height: 658 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await sheet(page).getByRole('button', { name: 'Close' }).last().click();

  // The person signs in with it
  const other = await newPage(browser);
  await other.goto('/recover');
  await other.getByLabel('Email').fill(email);
  await other.getByLabel('One-time code').fill(code.toLowerCase());
  await other.getByLabel('New password', { exact: true }).fill('a new password 9');
  await other.getByRole('button', { name: 'Save and sign in' }).click();
  await expect(other.locator('.balance__value')).toHaveText('0sum');
  await other.context().close();

  await row.click();
  await sheet(page).getByRole('button', { name: 'Delete account' }).click();
  await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(sheet(page).getByText('Enter your password.')).toBeVisible();
  await sheet(page).getByLabel('Your password', { exact: true }).fill(PASSWORD);
  await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Account deleted')).toBeVisible();
  expect((await person.call('POST', '/auth/login', { email, key: key() })).status).toBe(401);
});
