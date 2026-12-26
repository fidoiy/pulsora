import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { periodOf, shiftPeriod, toDateString } from '../shared/dates';
import { client, codeOf, freshEmail, newPage, ORIGIN, PASSWORD, recoveryCodeOf, register, signIn } from './helpers';

const problems = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const list: string[] = [];
  problems.set(page, list);
  page.on('pageerror', (error) => list.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('Failed to load resource')) list.push(message.text());
  });
});
test.afterEach(({ page }) => expect(problems.get(page)).toEqual([]));

const sheet = (page: Page) => page.getByRole('dialog');
/** On phones the settings and what opens from them have no bar: the photo in the header leads to the settings, and from them back. */
async function leaveSettings(page: Page) {
  const photo = page.getByRole('banner').getByRole('link', { name: /^(Back|Settings)$/ });
  while (!['/', '/income', '/expenses', '/stats'].includes(new URL(page.url()).pathname) && await photo.isVisible()) {
    const url = page.url();
    await photo.click();
    await expect(page).not.toHaveURL(url);
  }
}
/** The settings open from the header on phones and from the picture in the side menu on computers, everything else from the menu. */
async function go(page: Page, name: 'Main' | 'Income' | 'Expenses' | 'Stats' | 'Settings') {
  const bar = page.getByRole('navigation', { name: 'Main' });
  const link = bar.getByRole('link', { name, exact: true });
  if (name === 'Settings') return page.getByRole('banner').getByRole('link', { name }).click();
  await leaveSettings(page);
  await link.click();
}
/** The button is in the bar on phones and on the overview on computers. A new account has its own buttons there. */
async function openAdd(page: Page) {
  await leaveSettings(page);
  const phone = await page.locator('.dock').isVisible();
  if (!phone && new URL(page.url()).pathname !== '/') await go(page, 'Main');
  await page.getByRole('button', { name: /^(Add|Add a record|Add expense)$/ }).filter({ visible: true }).first().click();
}
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

async function add(page: Page, type: 'Income' | 'Expense', amount: string, category: string, note = '', date?: string) {
  await openAdd(page);
  const form = sheet(page);
  await form.getByRole('radio', { name: type }).check();
  await form.getByLabel('Amount').fill(amount);
  await form.getByRole('radio', { name: category }).check();
  if (note) await form.getByLabel('Description').fill(note);
  if (date) await form.getByLabel('Date').fill(date);
  // The window closes before the new sums arrive, and they move the buttons beside them: the next press waits for both
  const refreshed = page.waitForResponse((response) => response.request().method() === 'GET' && response.url().includes(new URL(page.url()).pathname === '/' ? '/api/summary' : '/api/'));
  await form.getByRole('button', { name: `Add ${type.toLowerCase()}` }).click();
  await expect(form).toBeHidden();
  await refreshed;
  // The buttons of an account without records leave as soon as the first one arrives
  await expect(page.getByRole('heading', { name: 'Start with one record' })).toBeHidden();
}

/** A record opens to be read; the pencil turns the same window into the form. */
async function edit(page: Page, name: RegExp) {
  await page.getByRole('button', { name }).click();
  await sheet(page).getByRole('button', { name: 'Edit', exact: true }).click();
}

test('a full life of an account', async ({ page, browser }) => {
  // The longest path by far: over 20 seconds in WebKit even with nothing else running.
  test.setTimeout(90_000);
  const email = await register(page);
  await noSideScroll(page);

  await add(page, 'Income', '8500000', 'Salary', 'December salary');
  await expect(page.getByText('8,500,000 sum').first()).toBeVisible();
  await add(page, 'Expense', '1250000', 'Groceries', 'Bazaar');
  await add(page, 'Expense', '45000', 'Cafes');
  await expect(page.locator('.balance__value')).toHaveText('7.2Mln');
  await expect(page.locator('.balance__exact')).toHaveText('7,205,000\u00a0sum');
  await expect(page.locator('.balance__month strong')).toHaveText(['+8.5\u00a0Mln', '−1.29\u00a0Mln']);
  await go(page, 'Stats');
  await expect(page.locator('.stat .figure')).toHaveText(['8,500,000 sum', '1,295,000 sum', '7,205,000 sum']);
  await expect(page.getByText('85% of your income')).toBeVisible();
  await expect(page.locator('.split__names')).toHaveText('Groceries 15%Cafes <1%');
  await noSideScroll(page);

  // Edit from the history
  await go(page, 'Expenses');
  await expect(page.getByText('2 records')).toBeVisible();
  await page.getByRole('button', { name: /Details: .*Bazaar/ }).click();
  await expect(sheet(page).getByText('−1,250,000 sum')).toBeVisible();
  await expect(sheet(page).getByRole('definition').filter({ hasText: 'Groceries' })).toBeVisible();
  await expect(sheet(page).getByLabel('Amount')).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(sheet(page).getByLabel('Amount')).toHaveValue('1,250,000');
  await sheet(page).getByLabel('Amount').fill('1000000');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.page-head__total')).toContainText('1,045,000 sum');
  await noSideScroll(page);

  // Delete, after thinking twice
  await edit(page, /Details: Cafes/);
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.page-head__total')).toContainText('1 record');

  await go(page, 'Income');
  await edit(page, /Details: .*December salary/);
  await sheet(page).getByLabel('Amount').fill('9000000');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.page-head__total')).toContainText('9,000,000 sum');
  await expect(page.locator('.page-head__total .figure')).toHaveText('9 Mln');
  await go(page, 'Main');
  await expect(page.locator('.balance__exact')).toHaveText('8,000,000\u00a0sum');

  // Survives a reload, and is there on another device
  await page.reload();
  await expect(page.locator('.balance__exact')).toHaveText('8,000,000\u00a0sum');
  const other = await newPage(browser);
  await signIn(other, email);
  await expect(other.locator('.balance__exact')).toHaveText('8,000,000\u00a0sum');
  await other.context().close();

  // Sign out: the data is gone from the screen, also after going back
  await go(page, 'Settings');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await page.goBack();
  await expect(page.getByText('8,000,000')).toHaveCount(0);

  // Somebody else on the same device starts from zero
  await register(page);
  await expect(page.locator('.balance__value')).toHaveText('0sum');
});

test('month and year switch, the chart and the grid of days', async ({ page }) => {
  const now = toDateString(new Date());
  const lastMonth = shiftPeriod('month', periodOf('month', now), -1);
  await register(page);
  await add(page, 'Income', '5000000', 'Salary', '', `${lastMonth}-01`);
  await add(page, 'Expense', '700000', 'Home', '', `${lastMonth}-01`);
  await add(page, 'Expense', '300000', 'Transport');
  await go(page, 'Stats');
  const figures = page.locator('.stat .figure');
  await expect(figures).toHaveText(['0 sum', '300,000 sum', '300,000 sum']);
  await expect(page.getByText('Overspent')).toBeVisible();

  await page.getByRole('button', { name: /^Pick a month/ }).click();
  if (lastMonth.slice(0, 4) !== now.slice(0, 4)) await page.getByRole('button', { name: 'Previous year' }).click();
  const name = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(new Date(`${lastMonth}-01T12:00:00`));
  await page.getByRole('dialog').getByRole('button', { name }).click();
  await expect(figures).toHaveText(['5,000,000 sum', '700,000 sum', '4,300,000 sum']);
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(figures.nth(1)).toHaveText('300,000 sum');

  await page.getByRole('radio', { name: 'Year' }).check();
  const sameYear = lastMonth.slice(0, 4) === now.slice(0, 4);
  await expect(figures.nth(1)).toHaveText(sameYear ? '1,000,000 sum' : '300,000 sum');

  // The keyboard reads the chart and the grid of days
  const chart = page.getByRole('group', { name: 'Spending pace' });
  await chart.focus();
  await page.keyboard.press('ArrowRight');
  await expect(chart.getByText('January')).toBeVisible();
  await page.getByRole('group', { name: /Spending day by day/ }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.daygrid__foot')).toContainText('Today: 300,000 sum');
});

test('own categories, filters and search', async ({ page }) => {
  // Long as well: about 40 seconds when four browsers share one computer.
  test.setTimeout(90_000);
  await register(page);
  await page.goto('/categories');
  await page.getByRole('radio', { name: 'Expenses' }).check();
  await page.getByRole('button', { name: 'New category' }).click();
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page).getByText('Enter a name.')).toBeVisible();
  await sheet(page).getByLabel('Name').fill('Pets');
  await sheet(page).getByRole('radio', { name: 'Teal' }).check();
  await sheet(page).getByRole('radio', { name: 'Icon paw' }).check();
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /Pets/ })).toBeVisible();
  await noSideScroll(page);

  await add(page, 'Expense', '90000', 'Pets', 'Cat food');
  await add(page, 'Expense', '20000', 'Transport', 'Metro');

  // A category can also be made without leaving the record
  await openAdd(page);
  await page.getByLabel('Amount').fill('5000');
  await sheet(page).getByRole('button', { name: 'New category' }).click();
  const inner = page.getByRole('dialog', { name: 'New category' });
  await inner.getByLabel('Name').fill('Books');
  await inner.getByRole('button', { name: 'Save' }).click();
  await expect(inner).toBeHidden();
  await expect(page.getByRole('radio', { name: 'Books' })).toBeChecked();
  await expect(page.getByLabel('Amount')).toHaveValue('5,000');

  // Rename it and delete it in the same place; the record falls back to "Other"
  await page.getByRole('button', { name: 'Edit categories' }).click();
  await page.getByRole('button', { name: 'Edit: Books' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit category' });
  await edit.getByLabel('Name').fill('Comics');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toBeHidden();
  await page.getByRole('button', { name: 'Edit: Comics' }).click();
  await edit.getByRole('button', { name: 'Delete' }).click();
  await edit.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('button', { name: 'Edit: Comics' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.choice input:checked')).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await go(page, 'Expenses');
  await page.getByLabel('Search notes and categories').fill('pet');
  await expect(page.locator('.record')).toHaveCount(1);
  await expect(page.locator('.page-head__total')).toContainText('90,000 sum');
  await page.getByLabel('Search notes and categories').fill('nothing like this');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.record')).toHaveCount(2);
  await page.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Transport' });
  await expect(page.locator('.record')).toHaveCount(1);
  await page.getByLabel('Period').selectOption({ label: 'Last month' });
  await expect(page.getByText('Nothing matches these filters')).toBeVisible();

  await page.goto('/categories');
  await page.getByRole('radio', { name: 'Expenses' }).check();
  await page.getByRole('button', { name: /Pets/ }).click();
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await expect(sheet(page).getByText('1 record will become uncategorized')).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('button', { name: /Pets/ })).toHaveCount(0);
  await go(page, 'Expenses');
  await expect(page.getByRole('button', { name: /Cat food/ })).toContainText('Uncategorized');
});

test('somebody new gets the window for a new account, and whoever was here before the sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
  await register(page);
  await page.context().clearCookies();
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
});

test('the button of Google leads to Google, and a refusal is explained once', async ({ page }) => {
  await page.goto('/login?google=google_password');
  await expect(page.getByText('This email already has an account. Sign in with its password.')).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Continue with Google' })).toBeVisible();
  await expect(page.getByText('This email already has an account.')).toHaveCount(0);
  // Google itself is not asked: only the address our server sends the person to is looked at.
  const answer = await page.request.get('/api/auth/google?locale=ru', { maxRedirects: 0 });
  const to = new URL(answer.headers()['location']!);
  expect([answer.status(), to.origin, to.searchParams.get('client_id'), to.searchParams.get('hl')]).toEqual([302, 'https://accounts.google.com', 'test-client', 'ru']);
  expect(answer.headers()['set-cookie']).toMatch(/HttpOnly; SameSite=Lax/);
  // Somebody who came back without having been sent is refused
  await page.goto('/api/auth/google/back?code=x&state=y');
  await expect(page.getByText('Google sign-in did not work. Try again.')).toBeVisible();
});

test('forms explain mistakes', async ({ page }) => {
  await page.goto('/register');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter a name.')).toBeVisible();
  await expect(page.getByText('Enter an email like name@example.com.')).toBeVisible();
  await expect(page.getByText('Use at least 8 characters.')).toBeVisible();
  // Not confirmed: a confirmed account has a copy on the device and would keep the record there instead of explaining.
  const email = await register(page, `old-${freshEmail()}`);

  await openAdd(page);
  await sheet(page).getByRole('button', { name: 'Add expense' }).click();
  await expect(sheet(page).getByText('Enter an amount above zero.')).toBeInViewport({ ratio: 1 });
  // Pressed again from the end of a long window: the message comes back to the eyes
  await sheet(page).locator('.editor__body').evaluate((body) => { body.scrollTop = body.scrollHeight; });
  await sheet(page).getByRole('button', { name: 'Add expense' }).click();
  await expect(sheet(page).getByText('Enter an amount above zero.')).toBeInViewport({ ratio: 1 });
  await sheet(page).getByLabel('Amount').pressSequentially('12a50 000');
  await expect(sheet(page).getByLabel('Amount')).toHaveValue('1,250,000');

  // Losing the connection keeps what was typed
  await page.route('**/api/transactions', (route) => route.abort());
  await sheet(page).getByRole('button', { name: 'Add expense' }).click();
  await expect(sheet(page).getByText('No connection.')).toBeVisible();
  // Not somewhere below the edge of the window
  await expect(sheet(page).getByText('No connection.')).toBeInViewport({ ratio: 1 });
  await expect(sheet(page).getByLabel('Amount')).toHaveValue('1,250,000');
  await page.unroute('**/api/transactions');
  await sheet(page).getByRole('button', { name: 'Add expense' }).click();
  await expect(sheet(page)).toBeHidden();

  await expect(page.locator('.balance__exact')).toHaveText('−1,250,000\u00a0sum');
  await expect(page.locator('.record')).toHaveCount(1);
  await openAdd(page);
  await sheet(page).getByLabel('Amount').fill('5000');
  // A phone loads the page beside this one in advance. Without the cookie that would end the session before the press below.
  await page.route('**/api/**', (route) => (route.request().method() === 'GET' ? route.abort() : route.fallback()));
  await page.context().clearCookies();
  await sheet(page).getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByText('Your session ended. Sign in again.')).toBeVisible();
  await page.unroute('**/api/**');
  await signIn(page, email, 'wrong password');
  await expect(page.getByText('Wrong email or password.')).toBeVisible();
});

test('settings: name, theme, password, deleting the account', async ({ page }) => {
  const email = await register(page);
  await go(page, 'Settings');
  await page.getByRole('link', { name: email }).click();
  await page.getByRole('button', { name: /^Full name/ }).click();
  await sheet(page).getByLabel('First name').fill('Aziza');
  await sheet(page).getByLabel('Last name').fill('Karimova');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Full name/ })).toContainText('Aziza Karimova');
  await page.goto('/settings');
  await page.getByRole('combobox', { name: 'Theme' }).selectOption({ label: 'Dark' });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('link', { name: email })).toContainText('Aziza Karimova');

  await page.getByRole('button', { name: 'Password' }).click();
  await sheet(page).getByLabel('Current password').fill('not this one');
  await sheet(page).getByLabel('New password').fill('another password 7');
  await sheet(page).getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Wrong password.')).toBeVisible();
  await sheet(page).getByLabel('Current password').fill(PASSWORD);
  await sheet(page).getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed')).toBeVisible();

  await page.goto('/account');
  await page.getByRole('button', { name: 'Delete account' }).click();
  await sheet(page).getByLabel('Enter your password to confirm').fill('another password 7');
  await sheet(page).getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await signIn(page, email, 'another password 7');
  await expect(page.getByText('Wrong email or password.')).toBeVisible();
});

test('on a tablet only the logo opens and closes the side menu', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await register(page);
  const logo = page.locator('.side__logo');
  await expect(logo).toHaveAttribute('aria-expanded', 'false');
  await logo.click();
  for (const name of ['Income', 'Expenses', 'Stats']) {
    await page.locator('.side__link', { hasText: name }).click();
    await expect(page).toHaveURL(new RegExp(`/${name.toLowerCase()}$`));
    await expect(logo).toHaveAttribute('aria-expanded', 'true');
  }
  // The page makes room for it and stays inside the window
  const { menu, content, window: edge } = await page.evaluate(() => ({ menu: document.querySelector('.side')!.getBoundingClientRect().right, content: document.querySelector('.page > *')!.getBoundingClientRect(), window: innerWidth }));
  expect(content.left).toBeGreaterThan(menu);
  expect(content.right).toBeLessThanOrEqual(edge);
  await page.reload();
  await expect(logo).toHaveAttribute('aria-expanded', 'true');
  await logo.click();
  await expect(logo).toHaveAttribute('aria-expanded', 'false');
});

test('the devices of the account are listed, and another one is removed', async ({ page, browser }) => {
  const email = freshEmail();
  await register(page, email);
  const second = await newPage(browser);
  await signIn(second, email);
  await expect(second).toHaveURL('/');
  await page.goto('/account');
  await page.getByRole('button', { name: 'My devices' }).click();
  const rows = sheet(page).locator('.devices li');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('This device');
  await expect(rows.first().getByRole('button')).toHaveCount(0);
  await rows.last().getByRole('button').click();
  await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.toast')).toHaveText('Device removed');
  await expect(rows).toHaveCount(1);
  // It is signed out there
  await second.goto('/account');
  await expect(second.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await second.context().close();
});

test('a photo of the account is chosen, shown and deleted', async ({ page }) => {
  await register(page);
  await page.goto('/account');
  const choose = async (name: string, mimeType: string, buffer: Buffer) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: /^(Add|Change) photo$/ }).click()]);
    await chooser.setFiles({ name, mimeType, buffer });
  };
  await choose('letter.jpg', 'image/jpeg', Buffer.from('not a picture'));
  await expect(page.getByText('This picture could not be opened. Choose a JPG or PNG.')).toBeVisible();

  await choose('wide.png', 'image/png', await page.screenshot());
  await expect(page.getByRole('button', { name: 'Change photo' })).toBeVisible();
  const shown = page.locator('.account__icon img');
  const width = () => shown.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
  await expect.poll(width).toEqual([288, 288]);
  await page.reload();
  await expect.poll(width).toEqual([288, 288]);

  await page.getByRole('button', { name: 'Delete photo' }).click();
  // Nothing goes without a question.
  await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add photo' })).toBeVisible();
  await expect(shown).toHaveCount(0);
});

test('the calendar picks a day, by hand and by keyboard', async ({ page }) => {
  const now = toDateString(new Date());
  const lastMonth = shiftPeriod('month', periodOf('month', now), -1);
  await register(page);
  await openAdd(page);
  const form = page.getByRole('dialog', { name: 'New expense' });
  const calendar = page.getByRole('dialog', { name: 'Calendar' });
  const open = form.getByRole('button', { name: 'Open calendar' });
  const date = form.getByLabel('Date', { exact: true });
  await form.getByLabel('Amount').fill('7000');

  await open.click();
  await expect(calendar.getByRole('button', { name: 'Next month' })).toBeDisabled();
  await calendar.getByRole('button', { name: 'Previous month' }).click();
  await calendar.getByRole('button', { name: /^1 / }).or(calendar.getByRole('button', { name: / 1, / })).first().click();
  await expect(calendar).toBeHidden();
  await expect(date).toHaveValue(`${lastMonth}-01`);

  // Escape closes the calendar and leaves the form alone
  await open.click();
  await expect(calendar.locator('[aria-pressed=true]:focus')).toHaveText('1');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await expect(date).toHaveValue(`${lastMonth}-01`);
  await open.click();
  await expect(calendar.locator('[aria-pressed=true]:focus')).toHaveText('1');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(date).toHaveValue(`${lastMonth}-02`);

  // So does a press outside, even outside the form
  await open.click();
  await expect(calendar).toBeVisible();
  await page.mouse.click(4, 4);
  await expect(calendar).toBeHidden();
  await expect(form.getByLabel('Amount')).toHaveValue('7,000');

  await open.click();
  await calendar.getByRole('button', { name: 'Today' }).click();
  await expect(date).toHaveValue(now);
  await form.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.locator('.record[data-fresh]')).toHaveCount(1);
  await expect(page.locator('.sheet-ghost')).toHaveCount(0);
});

test('the balance can be covered', async ({ page }) => {
  await register(page);
  await add(page, 'Income', '750000', 'Salary');
  const value = page.locator('.balance__value');
  await expect(value).toHaveText('750,000sum');
  await page.getByRole('button', { name: 'Hide balance' }).click();
  await expect(value).toHaveText('hidden');
  await expect(page.locator('.balance')).not.toContainText('750,000');
  await page.reload();
  await expect(value).toHaveText('hidden');
  await page.getByRole('button', { name: 'Show balance' }).click();
  await expect(value).toHaveText('750,000sum');
  // From a million on there is an exact sum below, and it goes away completely.
  await add(page, 'Income', '750000', 'Salary');
  const exact = page.locator('.balance__exact');
  await expect(exact).toContainText('1,500,000');
  await page.getByRole('button', { name: 'Hide balance' }).click();
  await expect(exact).toHaveCount(0);
});

test('an unknown address leads back', async ({ page }) => {
  await register(page);
  await page.goto('/nothing-here');
  await expect(page.getByText('Page not found')).toBeVisible();
  await noSideScroll(page);
  await page.getByRole('main').getByRole('link', { name: 'Pulsora' }).click();
  await expect(page.getByRole('heading', { name: 'Start with one record' })).toBeVisible();
  await page.goto('/nothing-here');
  await page.getByRole('link', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('another currency: the rate, every sum, the way back, and a second device', async ({ page, browser }) => {
  const email = await register(page);
  await add(page, 'Income', '12000000', 'Salary');
  await add(page, 'Expense', '50000.33', 'Groceries', 'Bazaar');
  const value = page.locator('.balance__value');
  await expect(page.locator('.balance__exact')).toHaveText('11,949,999.67\u00a0sum');
  const other = await newPage(browser);
  await signIn(other, email);
  await expect(other.locator('.balance__exact')).toHaveText('11,949,999.67\u00a0sum');

  const choose = async (code: string) => {
    await go(page, 'Settings');
    await page.getByRole('button', { name: /^Currency/ }).click();
    await sheet(page).getByRole('radio', { name: code }).check();
  };
  await choose('USD');
  await expect(sheet(page).getByText('1 USD = 12,000 UZS')).toBeVisible();
  await noSideScroll(page);
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Now in USD')).toBeVisible();
  await go(page, 'Main');
  await expect(value).toHaveText('$995.83');
  await expect(page.locator('.balance__sign')).toHaveText('$');
  await expect(page.locator('.record__amount')).toHaveText(['−4.17 USD', '+1,000 USD']);

  // The other device is still open in UZS: the name of the currency changes together with the sums
  await go(other, 'Expenses');
  await expect(other.locator('.page-head__total')).toContainText('4.17 USD');
  await go(other, 'Main');
  await expect(other.locator('.balance__sign')).toHaveText('$');
  await other.context().close();

  await choose('UZS');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Now in UZS')).toBeVisible();
  await go(page, 'Main');
  await expect(page.locator('.balance__exact')).toHaveText('11,949,999.67\u00a0sum');
});

test('without exchange rates nothing changes', async ({ page }) => {
  await register(page);
  await page.route('**/api/me/rates', (route) => route.fulfill({ status: 503, json: { error: 'rates_unavailable' } }));
  await page.route('**/api/me', (route) => route.fulfill({ status: 503, json: { error: 'rates_unavailable' } }));
  await go(page, 'Settings');
  await page.getByRole('button', { name: /^Currency/ }).click();
  await sheet(page).getByRole('radio', { name: 'EUR' }).check();
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page).getByText('Exchange rates are not available right now.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /^Currency/ })).toContainText('UZS');
});

test('the privacy policy opens with and without an account', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible();
  await expect(page.getByText('We never ask for card numbers or bank details')).toBeVisible();
  await expect(page.getByRole('link', { name: '@asrorshef' })).toHaveAttribute('href', 'https://t.me/asrorshef');
  await noSideScroll(page);
  await register(page);
  await go(page, 'Settings');
  await page.getByRole('link', { name: 'Privacy Policy' }).click();
  await expect(page).toHaveURL(/privacy$/);
  // Computers have a button back beside the title, phones only the finger and the photo
  const back = page.getByRole('link', { name: 'Back', exact: true });
  if (await back.isVisible()) await back.click();
  else await page.goBack();
  await expect(page).toHaveURL(/settings$/);
});

test('a page that breaks says so instead of going blank', async ({ page }) => {
  await register(page);
  await page.route('**/api/transactions?*', (route) => route.fulfill({ json: { items: [{ id: 'x', type: 'expense', amount: 1, date: null }], nextCursor: null, total: { count: 1, amount: 1 } } }));
  await page.goto('/expenses');
  await expect(page.getByText('This page stopped working. Your records are safe.')).toBeVisible();
  await page.unroute('**/api/transactions?*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('No expenses yet')).toBeVisible();
  // The crash above was on purpose.
  problems.get(page)!.length = 0;
});

test('a forgotten password is replaced with a code from a letter', async ({ page, playwright }) => {
  const email = await (await client(playwright)).register();
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await page.getByRole('button', { name: 'Send the code' }).click();
  await expect(page.getByText('Enter an email')).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Send the code' }).click();
  await page.getByLabel('Code from the email').fill('1234');
  await page.getByLabel('New password', { exact: true }).fill('12345678');
  await page.getByRole('button', { name: 'Save and sign in' }).click();
  await expect(page.getByText('Enter the 8 letters and numbers from the email.')).toBeVisible();
  await expect(page.getByText('This password is too easy to guess.')).toBeVisible();
  await page.getByLabel('New password', { exact: true }).fill('a new password 9');
  await page.getByLabel('Code from the email').fill('AAAA-AAAA');
  await page.getByRole('button', { name: 'Save and sign in' }).click();
  await expect(page.getByText('The email or the code is wrong, or the code is too old.')).toBeVisible();
  await noSideScroll(page);
  await page.getByLabel('Code from the email').fill((await recoveryCodeOf(email)).toLowerCase());
  await page.getByRole('button', { name: 'Save and sign in' }).click();
  await expect(page.locator('.balance__value')).toHaveText('0sum');
});

test('the balance changes only after a warning, and a card gets a place of its own', async ({ page }) => {
  await register(page);
  const value = page.locator('.balance__value');
  await page.getByRole('button', { name: 'Change the balance' }).click();
  await sheet(page).getByLabel('Total balance').fill('2000000');
  await sheet(page).getByRole('button', { name: 'Continue' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Change the balance?' })).toBeVisible();
  await noSideScroll(page);
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(value).toHaveText('0sum');
  await sheet(page).getByRole('button', { name: 'Continue' }).click();
  await sheet(page).getByRole('button', { name: 'Confirm change' }).click();
  await expect(page.locator('.balance__exact')).toHaveText('2,000,000\u00a0sum');

  await page.getByRole('button', { name: 'Add card' }).click();
  await sheet(page).getByRole('radio', { name: 'Uzum Visa' }).check({ force: true });
  await sheet(page).getByLabel('Amount').fill('500000');
  await sheet(page).getByRole('button', { name: 'Add card' }).click();
  // A new card changes nothing that was there: no warning.
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('.balance__exact')).toHaveText('2,500,000\u00a0sum');
  await expect(page.locator('.wallets [data-wallet="uzum"]')).toContainText('500,000');

  await page.locator('.wallets [data-wallet="uzum"]').click();
  // Which card it is cannot be changed here.
  await expect(sheet(page).getByRole('radio')).toHaveCount(0);
  // The sum is only shown, and the warning comes with the pencil.
  await expect(sheet(page)).not.toContainText('Warning!');
  await expect(sheet(page).getByLabel('Amount')).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Change the sum' }).click();
  await expect(sheet(page)).toContainText('Warning!');
  await expect(sheet(page).getByLabel('Amount')).toBeFocused();
  await expect(sheet(page).getByLabel('Amount')).toHaveValue('500,000');
  // Left alone, the sum is only shown again. A changed one keeps the warning.
  await sheet(page).getByLabel('Name').click();
  await expect(sheet(page).getByLabel('Amount')).toHaveCount(0);
  await expect(sheet(page)).not.toContainText('Warning!');
  await sheet(page).getByRole('button', { name: 'Change the sum' }).click();
  await sheet(page).getByLabel('Amount').fill('700000');
  await sheet(page).getByLabel('Name').click();
  await expect(sheet(page).getByRole('button', { name: '700,000' })).toBeVisible();
  await expect(sheet(page)).toContainText('Warning!');
  await sheet(page).getByRole('button', { name: 'Change the sum' }).click();
  await sheet(page).getByLabel('Amount').fill('500000');
  await sheet(page).getByLabel('Name').fill('Salary');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.wallets [data-wallet="uzum"]')).toContainText('Salary');
  await expect(page.locator('.wallets [data-wallet="uzum"]')).toContainText('sum');
  await expect(page.locator('.balance__exact')).toHaveText('2,500,000\u00a0sum');
  await noSideScroll(page);
});

test('stats are saved as PDF and Excel', async ({ page }) => {
  await register(page);
  await page.evaluate(async () => {
    const send = (amount: number, note: string) => fetch('/api/transactions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'expense', amount, categoryId: null, note, date: new Date().toLocaleDateString('sv'), currency: 'UZS' }),
    });
    await send(150_000, '=1+1');
    await send(50_000, 'Қўшни билан тушлик');
  });
  await page.goto('/stats');
  for (const [kind, end, start] of [['PDF', '.pdf', '%PDF-'], ['Excel', '.xlsx', 'PK']] as const) {
    await page.getByRole('button', { name: 'Save as a file' }).click();
    const [file] = await Promise.all([page.waitForEvent('download'), sheet(page).getByRole('button', { name: kind }).click()]);
    expect(file.suggestedFilename()).toBe(`pulsora-stats-${periodOf('month', toDateString(new Date()))}${end}`);
    const content = await readFile(await file.path());
    expect(content.toString('latin1', 0, start.length)).toBe(start);
    if (kind === 'Excel') expect(content.toString()).toContain('</f><v>2000</v>');
    await expect(sheet(page)).toHaveCount(0);
  }
});

/** Writes straight to the server, for tests about what is shown. */
const send = (page: Page, method: string, path: string, body: object) => page.evaluate(async ([method, path, body]) => {
  const response = await fetch(`/api${path}`, { method: method as string, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(await response.text());
}, [method, path, body] as const);

test('an expense is must, need or want: by its category, or by hand', async ({ page }) => {
  await register(page);
  await openAdd(page);
  await sheet(page).getByLabel('Amount').fill('30000');
  await sheet(page).getByRole('radio', { name: 'Groceries' }).check();
  await expect(sheet(page).getByRole('radio', { name: 'Need' })).toBeChecked();
  await sheet(page).getByRole('radio', { name: 'Want' }).check();
  // The choice made by hand stays when the category changes.
  await sheet(page).getByRole('radio', { name: 'Home' }).check();
  await expect(sheet(page).getByRole('radio', { name: 'Want' })).toBeChecked();
  await noSideScroll(page);
  await sheet(page).getByRole('button', { name: 'Add expense' }).click();
  await expect(sheet(page)).toBeHidden();
  await add(page, 'Expense', '10000', 'Home');

  await go(page, 'Expenses');
  await expect(page.locator('.record')).toHaveCount(2);
  await page.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Want' });
  await expect(page.locator('.record')).toHaveCount(1);
  await page.locator('.record').click();
  await expect(sheet(page).getByText('Priority')).toBeVisible();
  await expect(sheet(page).getByText('Want', { exact: true })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Close' }).click();

  await go(page, 'Stats');
  await expect(page.locator('.needs li').filter({ hasText: 'Must' })).toContainText('25%');
  await expect(page.locator('.needs li').filter({ hasText: 'Want' })).toContainText('75%');
  await noSideScroll(page);
});

test('a card keeps the day its money came in: today, or an earlier one', async ({ page }) => {
  await register(page);
  await page.getByRole('button', { name: 'Add card' }).click();
  await sheet(page).getByLabel('Amount').fill('500000');
  await sheet(page).getByRole('button', { name: 'Add card' }).click();
  const card = page.locator('.wallets [data-wallet="humo"]');
  await expect(card.locator('time')).toContainText('Today');
  await card.click();
  await sheet(page).getByLabel('Date received').fill('2025-03-05');
  await sheet(page).getByLabel('Date received').press('Tab');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  // Only the day has changed, so there is no warning.
  await expect(sheet(page)).toHaveCount(0);
  await expect(card.locator('time')).toHaveAttribute('datetime', '2025-03-05');
});

test('many cards: a row that moves by whole cards, and the parts of a total', async ({ page }) => {
  await register(page);
  const date = toDateString(new Date());
  for (const id of ['humo', 'humo-2', 'uzcard', 'visa', 'uzum']) {
    await send(page, 'PUT', `/wallets/${id}`, { balance: 1_000_000, from: 0, currency: 'UZS', date });
    await send(page, 'POST', '/transactions', { type: 'expense', amount: 100_000, categoryId: null, note: '', date, currency: 'UZS', wallet: id });
  }
  await page.reload();
  const row = page.locator('.wallets ul');
  await expect(row.locator('li')).toHaveCount(7);
  await noSideScroll(page);
  const large = page.viewportSize()!.width > 860;
  if (large) {
    const place = () => row.evaluate((list) => {
      const [first, second] = [...list.children] as HTMLElement[];
      return Number((list.scrollLeft / (second!.offsetLeft - first!.offsetLeft)).toFixed(1));
    });
    const arrow = (side: string) => page.locator(`.wallets .row-arrow[data-side="${side}"]`);
    await expect(arrow('back')).not.toHaveAttribute('data-shown');
    await row.hover();
    await arrow('on').click();
    await expect.poll(place).toBe(1);
    // Two quick presses move by two cards or stop at one of them, never between.
    await arrow('on').click();
    await expect.poll(place).toBe(2);
    await arrow('back').click();
    await expect.poll(place).toBe(1);
    await expect(sheet(page)).toHaveCount(0);
  }

  await go(page, 'Expenses');
  const parts = page.locator('.total__wallets li');
  await expect(parts).toHaveCount(5);
  await expect(parts.first()).toContainText('20%');
  if (page.viewportSize()!.width <= 600) {
    await expect(parts.filter({ visible: true })).toHaveCount(2);
    await page.getByRole('button', { name: 'Show 3 more' }).click();
    await expect(parts.filter({ visible: true })).toHaveCount(5);
    await page.getByRole('button', { name: 'Show less' }).click();
    await expect(parts.filter({ visible: true })).toHaveCount(2);
  } else {
    const arrow = (side: string) => page.locator(`.total .row-arrow[data-side="${side}"]`);
    await expect(page.locator('.total__more')).toBeHidden();
    // As many columns of two as there is room for, and the last card is behind the arrow.
    await expect(parts.nth(large ? 3 : 1)).toBeInViewport({ ratio: .9 });
    await expect(parts.nth(4)).not.toBeInViewport();
    for (let press = large ? 1 : 2; press; press--) { await arrow('on').click(); await page.waitForTimeout(500); }
    await expect(parts.nth(4)).toBeInViewport({ ratio: .9 });
    await expect(arrow('on')).not.toHaveAttribute('data-shown');
    for (let press = large ? 1 : 2; press; press--) { await arrow('back').click(); await page.waitForTimeout(500); }
    await expect(parts.nth(1)).toBeInViewport({ ratio: .9 });
    await expect(arrow('back')).not.toHaveAttribute('data-shown');
  }
  await send(page, 'POST', '/transactions', { type: 'expense', amount: 100_000, categoryId: null, note: '', date, currency: 'UZS', wallet: 'cash' });
  await page.reload();
  const which = page.getByRole('combobox', { name: 'Cards' });
  await expect(which.locator('option')).toHaveText(['All', 'Cash', 'Card']);
  await expect(page.locator('.record')).toHaveCount(6);
  await which.selectOption({ label: 'Cash' });
  await expect(page.locator('.record')).toHaveCount(1);
  await which.selectOption({ label: 'Card' });
  await expect(page.locator('.record')).toHaveCount(5);
  await noSideScroll(page);
});

test('the next person on the same device sees nothing of the one before', async ({ page }) => {
  await register(page);
  await add(page, 'Expense', '777000', 'Home', 'Only mine');
  await expect(page.locator('.record')).toContainText('Only mine');
  await go(page, 'Settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await page.goBack();
  await expect(page.getByText('Only mine')).toHaveCount(0);
  await register(page);
  await expect(page.getByText('Only mine')).toHaveCount(0);
  const kept = await page.evaluate(async () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, 'caches' in window ? await caches.keys() : []]));
  expect(kept).not.toMatch(/Only mine|777|@example/);
});

test('a window that closes while its calendar opens does not take the page away', async ({ page }) => {
  await register(page);
  await openAdd(page);
  await expect(sheet(page).getByLabel('Amount')).toBeVisible();
  await page.evaluate(() => {
    document.addEventListener('beforetoggle', () => document.querySelector<HTMLElement>('dialog .sheet__head button:last-of-type')!.click(), { capture: true, once: true });
    // The browser may say that the calendar is gone: that is the point.
    try { document.querySelector<HTMLElement>('dialog [popover]')!.showPopover(); } catch { /* gone with its window */ }
  });
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('.balance__value')).toBeVisible();
  await expect(page.locator('.sheet-ghost')).toHaveCount(0);
});

test('a late answer about the language does not undo a newer choice', async ({ page }) => {
  await register(page);
  await go(page, 'Settings');
  let changes = 0;
  await page.route('**/api/me', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const first = changes++ === 0;
    const response = await route.fetch();
    if (first) await new Promise((done) => setTimeout(done, 800));
    await route.fulfill({ response });
  });
  const language = page.locator('.settings select').filter({ has: page.locator('option[value="uz"]') });
  await language.selectOption('ru');
  await language.selectOption('uz');
  await expect.poll(() => changes).toBe(2);
  await expect(page.getByRole('heading', { name: 'Sozlamalar' })).toBeVisible();
  // The first answer has had its time by now
  await page.waitForTimeout(1000);
  await expect(page.locator('html')).toHaveAttribute('lang', 'uz');
  await page.unroute('**/api/me');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'uz');
});

test('the language: picked before signing in, kept after a reload and in the account', async ({ page }) => {
  await page.goto('/register');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const pick = async (name: string) => {
    await page.locator('.languages__open').click();
    await page.getByRole('button', { name, exact: true }).click();
  };
  await pick('Русский');
  await expect(page.getByRole('heading', { name: 'Создать аккаунт' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  // What was typed and the mistakes shown change nothing but their language
  await page.getByLabel('Имя').fill('Aziza');
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await expect(page.getByText('Введите почту, например name@example.com.')).toBeVisible();
  await pick('O‘zbekcha');
  await expect(page.getByText('Email manzilingizni kiriting, masalan, name@example.com.')).toBeVisible();
  await expect(page.getByLabel('Ism')).toHaveValue('Aziza');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Akkaunt yaratish' })).toBeVisible();

  const email = freshEmail();
  await page.getByLabel('Ism').fill('Aziza');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Parol', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Akkaunt yaratish' }).click();
  await expect(page.getByRole('heading', { name: 'Bitta qayddan boshlang' })).toBeVisible();

  // Every page speaks it, without words of the other languages
  for (const [path, title] of [['/income', 'Daromad'], ['/expenses', 'Xarajatlar'], ['/stats', 'Statistika'], ['/categories', 'Kategoriyalar'], ['/settings', 'Sozlamalar'], ['/account', 'Akkaunt'], ['/privacy', 'Maxfiylik siyosati']] as const) {
    await page.goto(path);
    await expect(page.locator('main h1').first()).toHaveText(title);
    await expect(page).toHaveTitle(`${title} · Pulsora`);
    // Only the names of the languages are written in their own
    expect((await page.locator('main').innerText()).replace('Русский', '')).not.toMatch(/[Ѐ-ӿ]|\b(Save|Settings|Income|Expenses|Category|Total)\b/);
    await noSideScroll(page);
  }
  // Changed in the settings, it belongs to the account: this device forgets its own and learns it again at the sign-in
  await page.goto('/settings');
  await page.getByLabel('Til').selectOption('ru');
  await expect(page.locator('main h1').first()).toHaveText('Настройки');
  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page.getByRole('heading', { name: 'С возвращением' })).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Начните с одной записи' })).toBeVisible();
});

test('a press on a column of the spending pace opens its month', async ({ page }) => {
  await register(page);
  const now = toDateString(new Date());
  const lastMonth = shiftPeriod('month', periodOf('month', now), -1);
  await add(page, 'Expense', '300000', 'Groceries');
  await add(page, 'Expense', '700000', 'Groceries', '', `${lastMonth}-01`);
  await go(page, 'Stats');
  const sum = page.locator('.card', { has: page.getByRole('heading', { name: 'Spending pace' }) }).locator('.pace__sum');
  await expect(sum).toHaveText('300,000 sum');
  const columns = page.locator('.chart__columns > span');
  await expect(columns).toHaveCount(7);
  await columns.nth(5).click();
  await expect(sum).toHaveText('700,000 sum');
  await expect(columns.nth(5)).toHaveAttribute('data-on');
  // An empty month has nothing to open
  await columns.nth(2).click();
  await expect(sum).toHaveText('700,000 sum');
  // The same with the keyboard, back to this month
  const chart = page.getByRole('group', { name: 'Spending pace' });
  await page.mouse.move(0, 0);
  await chart.blur();
  await chart.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(sum).toHaveText('300,000 sum');
});

test('two quick presses save one record, and a lost connection keeps what was typed', async ({ page, context }) => {
  // Without a confirmed email nothing is kept on the device, so the form waits for the internet.
  await register(page, `old-${freshEmail()}`);
  await openAdd(page);
  const form = sheet(page);
  await form.getByRole('radio', { name: 'Expense' }).check();
  await form.getByLabel('Amount').fill('5000');
  await context.setOffline(true);
  await form.getByRole('button', { name: 'Add expense' }).click();
  await expect(form.getByText('No connection. Check the internet and try again.')).toBeVisible();
  await expect(form.getByLabel('Amount')).toHaveValue('5,000');
  await context.setOffline(false);
  await form.getByRole('button', { name: 'Add expense' }).dblclick();
  await expect(form).toBeHidden();
  await page.reload();
  await expect(page.locator('.records > li')).toHaveCount(1);
});

test('what is added often asks only what it was paid from', async ({ page }) => {
  await register(page);
  const date = toDateString(new Date());
  const bus = (note: string) => send(page, 'POST', '/transactions', { type: 'expense', amount: 250_000, categoryId: null, note, date });
  for (let i = 0; i < 3; i++) await bus('Bus');
  await page.reload();
  const chip = sheet(page).getByRole('button', { name: /Bus/ });
  // With cash alone there is nothing to ask
  await openAdd(page);
  await sheet(page).getByRole('radio', { name: 'Expense' }).check();
  await chip.click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('.records > li')).toHaveCount(4);

  await send(page, 'PUT', '/wallets/humo', { balance: 1_000_000, from: 0, currency: 'UZS' });
  await page.reload();
  await openAdd(page);
  await sheet(page).getByRole('radio', { name: 'Expense' }).check();
  await chip.click();
  const ask = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Paid from' }) });
  // Closed without a choice, it adds nothing and the form stays
  await expect(ask.getByRole('button', { name: /Humo/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ask).toBeHidden();
  await chip.click();
  await ask.getByRole('button', { name: /Humo/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.records > li')).toHaveCount(5);
  const wallets = await page.evaluate(async () => (await (await fetch('/api/wallets')).json()).wallets.map((one: { id: string; own: number }) => [one.id, one.own]));
  expect(wallets).toEqual([['cash', -1_000_000], ['humo', 750_000]]);
});

test('the settings come in without making the page longer', async ({ page }) => {
  await register(page);
  // A page that can be scrolled only while it moves jumps back under the finger when it stops
  const longer = await page.evaluate(async () => {
    const extra = () => document.documentElement.scrollHeight - document.documentElement.clientHeight;
    [...document.querySelectorAll<HTMLElement>('a[href="/settings"]')].find((link) => link.offsetParent)!.click();
    await new Promise(requestAnimationFrame);
    const moving = extra();
    await new Promise((resolve) => setTimeout(resolve, 900));
    return moving - extra();
  });
  await expect(page).toHaveURL('/settings');
  expect(longer).toBeLessThanOrEqual(0);

  // They leave the way they came: to the right, while the page before them comes from the left.
  if (page.viewportSize()!.width > 860) return;
  const [settings, first] = await page.evaluate(async () => {
    document.querySelector<HTMLElement>('.header__account')!.click();
    // A slow computer begins later, so every frame is looked at until the pages are on their way.
    const end = performance.now() + 3000;
    let places = [0, 0];
    while (places[0]! <= 20 && performance.now() < end) {
      await new Promise(requestAnimationFrame);
      places = ['.main > .leaving', '.main > [data-pushed]'].map((one) => document.querySelector(one)?.getBoundingClientRect().left ?? 0);
    }
    return places;
  });
  expect(settings).toBeGreaterThan(20);
  expect(first).toBeLessThan(settings!);
  await expect(page.locator('.main > .page')).toHaveCount(1);
  await expect(page).toHaveURL('/');
});

test('a long record is read to its end by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await register(page);
  await add(page, 'Expense', '1000', 'Groceries', 'long words '.repeat(15).trim());
  await page.locator('.record').first().click();
  const details = sheet(page).getByRole('group', { name: 'Expense' });
  await details.focus();
  await expect(details).toBeFocused();
  await page.keyboard.press('End');
  await expect.poll(() => details.evaluate((box) => box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 1)).toBe(true);
});

test('the kinds of debt stand behind one tile', async ({ page }) => {
  await register(page);
  await openAdd(page);
  const form = sheet(page);
  await form.getByRole('radio', { name: 'Expense' }).check();
  await form.getByLabel('Amount').fill('9000');
  await form.getByRole('radio', { name: 'Debt' }).check();
  await form.getByRole('radio', { name: 'I lent' }).check();
  await form.getByRole('button', { name: 'Add expense' }).click();
  await expect(form).toBeHidden();
  await expect(page.locator('.record__name')).toHaveText('I lent');
});

test('money moves between cash and a card, is changed and taken back', async ({ page }) => {
  await register(page);
  const post = (path: string, data: object) => page.evaluate(([path, data]) => fetch(`/api${path}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).then((r) => r.status), [path, data] as const);
  expect(await post('/wallets/cash', { balance: 100_000_000, from: 0, currency: 'UZS' })).toBe(204);
  expect(await post('/wallets/visa', { balance: 10_000, from: 0, currency: 'UZS', into: 'USD' })).toBe(204);
  await page.reload();
  await expect(page.locator('.balance__exact')).toHaveText('2,200,000\u00a0sum');

  await page.locator('.wallets [data-wallet="cash"]').click();
  await sheet(page).getByRole('button', { name: 'Transfer money' }).click();
  const form = page.getByRole('dialog', { name: 'New transfer' });
  await form.getByRole('button', { name: 'Transfer', exact: true }).click();
  await expect(form.getByText('Enter an amount')).toBeVisible();
  await form.getByLabel('Amount').fill('120000');
  // At the fixed rate of 12,000
  await expect(form.getByLabel(/^Will arrive/)).toHaveValue('10');
  await noSideScroll(page);
  await form.getByRole('button', { name: 'Transfer', exact: true }).click();
  await expect(form).toBeHidden();
  await expect(page.locator('.wallets [data-wallet="cash"]')).toContainText('880,000');
  await expect(page.locator('.wallets [data-wallet="visa"]')).toContainText('$110');
  // Neither income nor an expense
  await expect(page.locator('.balance__exact')).toHaveText('2,200,000\u00a0sum');
  await expect(page.locator('.balance__month strong')).toHaveText(['+0', '−0']);

  const row = page.locator('.record').filter({ hasText: 'Transfer' });
  await row.click();
  await sheet(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await sheet(page).getByLabel('Amount').fill('240000');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.wallets [data-wallet="visa"]')).toContainText('$120');

  await row.click();
  await sheet(page).getByRole('button', { name: 'Delete' }).first().click();
  await sheet(page).getByRole('button', { name: 'Delete' }).last().click();
  await expect(row).toHaveCount(0);
  await expect(page.locator('.wallets [data-wallet="cash"]')).toContainText('1,000,000');
  await expect(page.locator('.wallets [data-wallet="visa"]')).toContainText('$100');
});

test('a page that was out of sight for long shows what has changed meanwhile, also the day', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-23T10:00:00') });
  await register(page, `old-${freshEmail()}`);
  await add(page, 'Expense', '90000', 'Groceries');
  await expect(page.locator('.record')).toContainText('Today');
  const look = (state: string) => page.evaluate((now) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => now });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  // Another device adds one
  await page.request.post('/api/transactions', { headers: { Origin: ORIGIN }, data: { type: 'income', amount: 500_000, categoryId: null, note: 'From the phone', date: '2026-12-23' } });
  await look('hidden');
  await page.clock.fastForward('01:00');
  await look('visible');
  await expect(page.locator('.record')).toHaveCount(1);
  await look('hidden');
  await page.clock.fastForward('06:00');
  await look('visible');
  await expect(page.locator('.record')).toHaveCount(2);
  await look('hidden');
  await page.clock.setSystemTime(new Date('2026-12-24T00:01:00'));
  await look('visible');
  await expect(page.locator('.record').first()).toContainText('Yesterday');
});

test('what is added in one tab is seen in the other at once', async ({ page }) => {
  await register(page);
  const other = await page.context().newPage();
  await other.goto('/expenses');
  await expect(other.getByRole('heading', { name: 'No expenses yet' })).toBeVisible();
  await add(page, 'Expense', '90000', 'Groceries');
  await expect(other.locator('.record')).toContainText('Groceries');
});

test('windows of different pages come in and go away in the same way', async ({ page }) => {
  await register(page);
  await add(page, 'Expense', '90000', 'Groceries');
  // How a window or its card comes in: the name, the time and the curve
  const way = () => page.locator('dialog[open]').evaluate((dialog) => [dialog, ...dialog.querySelectorAll('.sheet__panel')].map((part) => {
    const { animationName, animationDuration, animationTimingFunction } = getComputedStyle(part);
    return animationName === 'none' ? '' : [animationName, animationDuration, animationTimingFunction].join(' ');
  }).join(''));
  const ways: string[] = [];
  for (const [path, open] of [
    ['/', page.locator('.record').first()],
    ['/categories', page.locator('.category-list .row').first()],
    ['/stats', page.locator('.filters__save')],
  ] as const) {
    await page.goto(path);
    await open.click();
    ways.push(await way());
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
  }
  expect(ways[0]).not.toBe('');
  expect(new Set(ways).size).toBe(1);
});

test('after a failure of the server everything comes back by itself', async ({ page }) => {
  await register(page);
  await add(page, 'Expense', '90000', 'Groceries');
  const broken = (route: import('@playwright/test').Route) => route.fulfill({ status: 500, json: { error: 'server_error' } });
  const data = /\/api\/(?!session)/;
  await page.route(data, broken);
  await page.reload();
  await expect(page.getByText('Something broke on our side')).toBeVisible();
  await page.unroute(data);
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expect(page.locator('.balance__value')).toHaveText('−90,000sum', { timeout: 15_000 });
  await expect(page.locator('.record')).toContainText('Groceries');

  // The page itself has loaded, so nothing on it asks for a press
  await page.route('**/api/categories', broken);
  await page.goto('/expenses');
  await expect(page.locator('.record')).toContainText('Uncategorized');
  await page.unroute('**/api/categories');
  await expect(page.locator('.record')).toContainText('Groceries');
});

test('the email is confirmed from the account, and a badge stands by the name', async ({ page }) => {
  const email = await register(page, `old-${freshEmail()}`);
  // It is asked for from above each time the app opens
  const card = page.getByRole('complementary', { name: 'Confirm your account' });
  await card.getByRole('button').focus();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await page.goto('/account');
  await card.getByRole('button', { name: 'Confirm your account' }).click();
  await sheet(page).getByRole('button', { name: 'Later' }).click();
  await expect(page.getByRole('img', { name: 'Account confirmed' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm your account' }).click();
  await sheet(page).getByRole('button', { name: 'Send the code' }).click();
  const field = sheet(page).getByLabel('Code from the email');
  await field.fill('12');
  await field.press('Enter');
  await expect(sheet(page).getByText('Enter the 6 numbers from the email.')).toBeVisible();
  await noSideScroll(page);
  const code = await codeOf(email);
  await field.fill(`${code.slice(0, 3)} ${code.slice(3)}`);
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('main').getByRole('img', { name: 'Account confirmed' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm your account' })).toHaveCount(0);
  await page.goto('/settings');
  await expect(page.locator('main').getByRole('img', { name: 'Account confirmed' })).toBeVisible();
});

test('a new account opens only with the code, and a wrong email can be corrected', async ({ page }) => {
  const [wrong, email] = [`new-${freshEmail()}`, `new-${freshEmail()}`];
  await page.goto('/register');
  await page.getByLabel('First name').fill('Aziza');
  await page.getByLabel('Email').fill(wrong);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(sheet(page).getByText(wrong)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await sheet(page).getByRole('button', { name: 'Other email' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(sheet(page).getByLabel('Code from the email')).toBeVisible();
  // No address gets around it
  await page.goto('/income');
  await sheet(page).getByRole('button', { name: 'Send the code' }).click();
  await expect(sheet(page).getByLabel('Code from the email')).toBeVisible();
  await sheet(page).getByLabel('Code from the email').fill(await codeOf(email));
  await expect(page.locator('main h1').first()).toHaveText('Income');
  await expect(page.getByRole('complementary', { name: 'Confirm your account' })).toHaveCount(0);
});

test('whoever leaves the window of the code comes back to it with the same button', async ({ page }) => {
  const email = `new-${freshEmail()}`;
  await page.goto('/register');
  await page.getByLabel('First name').fill('Aziza');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  const create = page.getByRole('button', { name: 'Create account' });
  await create.click();
  await expect(sheet(page).getByLabel('Code from the email')).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Other email' }).click();
  await expect(sheet(page)).toHaveCount(0);
  // Another password does not open it
  await page.getByLabel('Password', { exact: true }).fill(`${PASSWORD}-other`);
  await create.click();
  await expect(page.getByText('This email already has an account. Sign in instead.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await create.click();
  await expect(sheet(page).getByLabel('Code from the email')).toBeVisible();
  await sheet(page).getByLabel('Code from the email').fill(await codeOf(email));
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('main h1').first()).toHaveText('Main');
});

test('on a phone the window for a record grows out of the plus', async ({ page }) => {
  await register(page);
  const plus = page.locator('.dock__add');
  test.skip(!(await plus.isVisible()), 'the bar is only on phones and tablets');
  await plus.click();
  await expect(sheet(page)).toHaveAttribute('data-from', '');
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(plus).toBeFocused();
});

/** Whether there is a copy on the device, and how many changes wait there */
const onDevice = (page: Page) => page.evaluate(() => new Promise<[boolean, number] | null>((resolve) => {
  const open = indexedDB.open('pulsora');
  // The app makes it, not the test.
  open.onupgradeneeded = () => open.transaction!.abort();
  open.onerror = () => resolve(null);
  open.onsuccess = () => {
    const stores = open.result.transaction(['kept', 'queue']);
    const [kept, queue] = [stores.objectStore('kept').count('copy'), stores.objectStore('queue').count()];
    stores.oncomplete = () => { open.result.close(); resolve([kept.result > 0, queue.result]); };
  };
}));

test.describe(() => {
  test.use({ serviceWorkers: 'allow' });
  test('without the internet a confirmed person sees everything and adds records, which are sent later', async ({ page, context, browserName }) => {
    await register(page);
    await add(page, 'Income', '500000', 'Salary');
    await expect.poll(() => onDevice(page)).toEqual([true, 0]);
    await add(page, 'Expense', '20000', 'Groceries');
    await expect(page.locator('.balance__value')).toHaveText('480,000sum');
    await page.evaluate(() => navigator.serviceWorker.ready);

    await context.setOffline(true);
    const note = page.locator('.offline-note');
    await expect(note).toContainText('No connection');
    // The driver of Safari cannot open a page without the network, not even one kept by a service worker.
    if (browserName !== 'webkit') {
      await page.goto('/');
      await expect(page.locator('.record')).toHaveCount(2);
    }
    await openAdd(page);
    const form = sheet(page);
    await form.getByRole('radio', { name: 'Expense' }).check();
    await form.getByLabel('Amount').fill('30000');
    await form.getByRole('radio', { name: 'Transport' }).check();
    await form.getByRole('button', { name: 'Add expense' }).click();
    await expect(form).toBeHidden();
    await expect(page.locator('.balance__value')).toHaveText('450,000sum');
    await expect(note).toContainText('Waiting: 1');
    await edit(page, /Groceries/);
    await form.getByLabel('Amount').fill('50000');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.balance__value')).toHaveText('420,000sum');
    await expect(note).toContainText('Waiting: 2');
    // Other pages count too, also those never opened before. The bar went away while the page was scrolled to the record.
    await page.evaluate(() => window.scrollTo(0, 0));
    await go(page, 'Expenses');
    await expect(page.locator('.record')).toHaveCount(2);
    await go(page, 'Stats');
    await expect(page.getByText('No connection. Check')).toHaveCount(0);

    await context.setOffline(false);
    // Firefox does not say here that the internet is back, so the app finds out itself.
    await expect(note).toBeEmpty({ timeout: 15_000 });
    const { items } = await page.evaluate(() => fetch('/api/transactions').then((response) => response.json()));
    expect(items.map(({ amount }: { amount: number }) => amount).sort()).toEqual([3000000, 5000000, 50000000]);
    await page.goto('/');
    await expect(page.locator('.balance__value')).toHaveText('420,000sum');
  });
});

test('a record made without the internet survives a card deleted elsewhere, and what cannot be saved is shown', async ({ page, context }) => {
  // The copy is made only when the card is there.
  await page.route('**/api/copy', (route) => route.abort());
  await register(page);
  const call = (method: string, path: string, body?: object) => context.request.fetch(`/api${path}`, { method, data: method === 'GET' ? undefined : body ?? {}, headers: { Origin: new URL(page.url()).origin } });
  expect((await call('PUT', '/wallets/humo', { balance: 10000000, from: 0, currency: 'UZS' })).ok()).toBe(true);
  await page.unroute('**/api/copy');
  await page.reload();
  await add(page, 'Expense', '1000', 'Groceries', 'old one');
  await expect.poll(() => onDevice(page)).toEqual([true, 0]);
  const { items: [old] } = await (await call('GET', '/transactions')).json();

  // The page loses the server, the other device does not.
  await page.route('**/api/**', (route) => route.abort());
  await openAdd(page);
  const form = sheet(page);
  await form.getByRole('radio', { name: 'Expense' }).check();
  await form.getByLabel('Amount').fill('7000');
  await form.getByRole('radio', { name: 'Humo' }).check();
  await form.getByRole('button', { name: 'Add expense' }).click();
  await expect(form).toBeHidden();
  await edit(page, /old one/);
  await form.getByLabel('Amount').fill('2000');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.offline-note')).toContainText('Waiting: 2');
  expect((await call('DELETE', '/wallets/humo')).ok()).toBe(true);
  expect((await call('DELETE', `/transactions/${old.id}`)).ok()).toBe(true);

  await page.unroute('**/api/**');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(sheet(page)).toContainText('Not saved');
  await expect(sheet(page)).toContainText('2,000 sum');
  await sheet(page).getByRole('button', { name: 'Got it' }).click();
  await expect(sheet(page)).toBeHidden();
  const { items } = await (await call('GET', '/transactions')).json();
  expect(items).toMatchObject([{ amount: 700000, wallet: 'cash' }]);
});

test('records whose answer was lost do not undo what another device did with them since', async ({ page, context }) => {
  await register(page);
  await expect.poll(() => onDevice(page)).toEqual([true, 0]);
  const call = (method: string, path: string, body?: object) => context.request.fetch(`/api${path}`, { method, data: method === 'GET' ? undefined : body ?? {}, headers: { Origin: new URL(page.url()).origin } });
  // The record reaches the server, but its answer does not come back.
  let first = true;
  await page.route('**/api/**', async (route) => {
    if (first && route.request().method() === 'POST' && route.request().url().endsWith('/transactions')) {
      first = false;
      await route.fetch();
    }
    await route.abort();
  });
  await openAdd(page);
  const form = sheet(page);
  await form.getByRole('radio', { name: 'Expense' }).check();
  await form.getByLabel('Amount').fill('1000');
  await form.getByRole('button', { name: 'Add expense' }).click();
  await expect(form).toBeHidden();
  await expect(page.locator('.offline-note')).toContainText('Waiting: 1');
  const { items: [one] } = await (await call('GET', '/transactions')).json();
  expect((await call('PUT', `/transactions/${one.id}`, { ...one, amount: 900000, seen: one.rev, rev: crypto.randomUUID() })).ok()).toBe(true);

  await page.unroute('**/api/**');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => onDevice(page)).toEqual([true, 0]);
  await expect(page.locator('.record')).toContainText('9,000');
  await expect(page.getByText('Not saved')).toHaveCount(0);
  expect((await (await call('GET', '/transactions')).json()).items).toMatchObject([{ id: one.id, amount: 900000 }]);
});

test('signing out leaves nothing of the person on the device', async ({ page }) => {
  await register(page);
  await expect.poll(() => onDevice(page)).toEqual([true, 0]);
  await go(page, 'Settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect.poll(() => onDevice(page)).toEqual([false, 0]);
  expect(await page.evaluate(() => localStorage.getItem('kept-for'))).toBeNull();
});
