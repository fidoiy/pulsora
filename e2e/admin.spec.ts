import { expect, test, type Page } from '@playwright/test';
import { toDateString } from '../shared/dates';
import { client, freshEmail, key, PASSWORD, register } from './helpers';

// There is only one admin at a time (e2e/setup.sql), so these run one after another.
test.describe.configure({ mode: 'default' });

const sheet = (page: Page) => page.getByRole('dialog');
const today = toDateString(new Date());
const record = (change: object = {}) => ({ type: 'expense', amount: 5000, categoryId: null, note: '', date: today, ...change });

test('the admin panel opens only for an admin and hides single records', async ({ playwright }) => {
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
  expect(Object.keys(body.list[0]).sort()).toEqual(['balance', 'currency', 'devices', 'email', 'id', 'joinedAt', 'lastName', 'name', 'photo', 'seenAt', 'verified']);
  expect(body.people.newWeek).toBeGreaterThanOrEqual(2);
  expect(body.records.today).toBeGreaterThanOrEqual(1);
  expect(body.list).toContainEqual(expect.objectContaining({ id: person.id, currency: 'USD', balance: -638, photo, devices: 1 }));
  expect(JSON.stringify(body)).not.toMatch(/secret|salt|hash/);
  // Found by the email and by the name, in any case; totals stay those of everyone
  const { email, name } = person;
  const byEmail = (await owner.call('GET', `/admin?q=${encodeURIComponent(email.toUpperCase())}`)).body;
  expect(byEmail).toMatchObject({ found: 1, first: 0, list: [{ id: person.id, email }] });
  expect(byEmail.people.total).toBeGreaterThanOrEqual(2);
  expect((await owner.call('GET', `/admin?q=${encodeURIComponent(name.toLowerCase())}`)).body.found).toBeGreaterThanOrEqual(1);
  expect((await owner.call('GET', '/admin?q=nobody-has-this')).body).toMatchObject({ found: 0, list: [] });
  expect((await a.call('GET', `/admin?q=${encodeURIComponent(email)}`)).status).toBe(404);
  expect((await owner.call('GET', '/admin?offset=9999')).status).toBe(400);
  expect((await owner.call('GET', '/admin?page=0')).status).toBe(400);
  expect(body.list.length).toBeLessThanOrEqual(15);
  expect((await owner.call('GET', '/admin?page=9999')).body).toMatchObject({ first: 149970, list: [] });
});

test('the table is filtered, sorted and cut into pages by the server', async ({ playwright }) => {
  const [rich, poor, away, owner] = await Promise.all([client(playwright), client(playwright), client(playwright), client(playwright)]);
  const mark = crypto.randomUUID().slice(0, 8);
  const [richEmail, poorEmail, awayEmail] = [`old-${mark}-a@example.com`, `${mark}-b@example.com`, `away-${mark}-c@example.com`];
  await rich.register(richEmail);
  await poor.register(poorEmail);
  await away.register(awayEmail);
  // Less in dollars, though the number in so‘m is far larger
  await rich.call('PATCH', '/me', { currency: 'USD' });
  await rich.call('POST', '/transactions', record({ type: 'income', amount: 100000 }));
  await poor.call('POST', '/transactions', record({ type: 'income', amount: 900000 }));
  await owner.register(`admin-${freshEmail()}`);
  const list = async (query: string) => (await owner.call('GET', `/admin?q=${mark}&${query}`)).body;
  const emails = async (query: string) => (await list(query)).list.map((one: { email: string }) => one.email);
  expect(await emails('sort=balance')).toEqual([richEmail, poorEmail, awayEmail]);
  expect(await emails('sort=balance&up=1')).toEqual([awayEmail, poorEmail, richEmail]);
  expect(await list('status=unverified')).toMatchObject({ found: 1, list: [{ email: richEmail }] });
  expect((await list('status=verified')).found).toBe(2);
  expect((await list('visit=active')).found).toBe(2);
  expect((await list('visit=idle')).found).toBe(0);
  expect((await list('size=25&page=2')).first).toBe(25);
  for (const wrong of ['size=1000', 'sort=email', 'status=1;', 'visit=toString']) expect((await owner.call('GET', `/admin?${wrong}`)).status).toBe(400);
});

test('only devices of the last 7 days are counted, and one browser is one device', async ({ playwright }) => {
  const [away, person, owner] = await Promise.all([client(playwright), client(playwright), client(playwright)]);
  const [awayEmail, email] = [`away-${freshEmail()}`, freshEmail()];
  await away.register(awayEmail);
  await person.register(email);
  await owner.register(`admin-${freshEmail()}`);
  const devices = async (of: string) => (await owner.call('GET', `/admin?q=${encodeURIComponent(of)}`)).body.list[0].devices;
  expect(await devices(awayEmail)).toBe(0);
  // Back again: it counts at once
  await away.call('GET', '/session');
  await expect.poll(() => devices(awayEmail)).toBe(1);
  // Signing in again in the same browser does not make a second device
  expect((await person.call('POST', '/auth/login', { email, key: key() })).status).toBe(200);
  expect(await devices(email)).toBe(1);
  await person.call('POST', '/auth/logout');
  expect(await devices(email)).toBe(0);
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

test('the admin panel in the browser: a person, and deleting', async ({ page, playwright }) => {
  const person = await client(playwright);
  const email = freshEmail();
  const name = `Zulfiya ${crypto.randomUUID().slice(0, 8)}`;
  await person.call('POST', '/auth/register', { name, email, key: key() });
  // The panel begins with those who were here last
  await person.call('GET', '/session');
  await register(page, `admin-${freshEmail()}`);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Admin panel' })).toBeVisible();
  const row = page.getByRole('button', { name });
  const find = page.getByRole('searchbox', { name: 'Name or email' });
  await find.fill('nobody-has-this');
  await expect(page.getByText('Nothing found')).toBeVisible();
  await find.fill(email);
  await expect(page.locator('.members li')).toHaveCount(1);
  await expect(row).toContainText(email);
  await find.fill('');
  // The filters and the names of the columns work together with the list
  await page.getByLabel('Activity').selectOption('idle');
  await expect(row).toHaveCount(0);
  await page.getByLabel('Activity').selectOption('');
  await page.getByRole('button', { name: 'Joined' }).click();
  await expect(page.getByRole('button', { name: 'Joined' })).toHaveAttribute('aria-pressed', 'true');

  await expect(row).toContainText('1 device');
  // A second device is counted, and no more after signing out there
  const second = await client(playwright);
  await second.call('POST', '/auth/login', { email, key: key() });
  await page.reload();
  await expect(row).toContainText('2 devices');
  await second.call('POST', '/auth/logout');
  await page.reload();
  await expect(row).toContainText('1 device');

  // The own account is deleted only on its own page
  await page.locator('.members li > button').filter({ hasText: 'admin-' }).first().click();
  await sheet(page).getByRole('button', { name: 'Delete account' }).click();
  await expect(page).toHaveURL('/account');
  await page.goto('/admin');

  // On a phone the person opens in place
  await page.setViewportSize({ width: 390, height: 844 });
  // An iPhone draws a list wider than it is told: the squares keep their size, and the icons their middle.
  await page.addStyleTag({ content: '.members__filters select { min-width: 56px !important; }' });
  for (const filter of await page.locator('.members__filters > div').all()) {
    const [box, icon] = [(await filter.boundingBox())!, (await filter.locator('svg').boundingBox())!];
    expect([box.width, box.height]).toEqual([40, 40]);
    expect(Math.abs(icon.x + icon.width / 2 - box.x - box.width / 2)).toBeLessThan(1);
    expect(Math.abs(icon.y + icon.height / 2 - box.y - box.height / 2)).toBeLessThan(1);
  }
  const card = page.locator('.members__open').filter({ hasText: name });
  await card.getByRole('button', { name }).click();
  await expect(card.locator('dl')).toContainText('1 device');
  await card.getByRole('button', { name: 'Delete account' }).click();
  await expect(sheet(page).getByLabel('Your password', { exact: true })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await page.setViewportSize({ width: 1280, height: 800 });

  await row.click();
  // Nothing here opens the account of somebody else
  await expect(sheet(page).getByRole('button', { name: /password/i })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Delete account' }).click();
  await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(sheet(page).getByText('Enter your password.')).toBeVisible();
  await sheet(page).getByLabel('Your password', { exact: true }).fill(PASSWORD);
  await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.toast')).toHaveText('Deleted');
  expect((await person.call('POST', '/auth/login', { email, key: key() })).status).toBe(401);
});
