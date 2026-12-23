import { expect, test, type Page } from '@playwright/test';
import { periodOf, shiftPeriod, toDateString } from '../shared/dates';
import { newPage, PASSWORD, register, signIn } from './helpers';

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
const go = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
const openAdd = (page: Page) => page.getByRole('button', { name: /^(Add|Add a record)$/ }).click();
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
  await form.getByRole('button', { name: `Add ${type.toLowerCase()}` }).click();
  await expect(form).toBeHidden();
}

test('a full life of an account', async ({ page, browser }) => {
  const email = await register(page);
  await noSideScroll(page);

  await add(page, 'Income', '8500000', 'Salary', 'December salary');
  await expect(page.getByText('8,500,000 UZS').first()).toBeVisible();
  await add(page, 'Expense', '1250000', 'Groceries', 'Bazaar');
  await add(page, 'Expense', '45000', 'Cafes');
  await expect(page.locator('.balance__value')).toHaveText('7,205,000 UZS');
  await expect(page.locator('.compare .figure')).toHaveText(['8,500,000 UZS', '1,295,000 UZS', '7,205,000 UZS']);
  await expect(page.getByText('You spent 15% of your income')).toBeVisible();
  await noSideScroll(page);

  // Edit from the history
  await go(page, 'Expenses');
  await expect(page.getByText('2 records')).toBeVisible();
  await page.getByRole('button', { name: /Edit: Bazaar/ }).click();
  await expect(sheet(page).getByLabel('Amount')).toHaveValue('1,250,000');
  await sheet(page).getByLabel('Amount').fill('1000000');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.page-head__total')).toContainText('1,045,000 UZS');
  await noSideScroll(page);

  // Delete, after thinking twice
  await page.getByRole('button', { name: /Edit: Cafes/ }).click();
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.page-head__total')).toContainText('1 record');

  await go(page, 'Income');
  await page.getByRole('button', { name: /Edit: December salary/ }).click();
  await sheet(page).getByLabel('Amount').fill('9000000');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.page-head__total')).toContainText('9,000,000 UZS');
  await go(page, 'Overview');
  await expect(page.locator('.balance__value')).toHaveText('8,000,000 UZS');

  // Survives a reload, and is there on another device
  await page.reload();
  await expect(page.locator('.balance__value')).toHaveText('8,000,000 UZS');
  const other = await newPage(browser);
  await signIn(other, email);
  await expect(other.locator('.balance__value')).toHaveText('8,000,000 UZS');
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
  await expect(page.locator('.balance__value')).toHaveText('0 UZS');
});

test('month and year switch, charts and their tables', async ({ page }) => {
  const now = toDateString(new Date());
  const lastMonth = shiftPeriod('month', periodOf('month', now), -1);
  await register(page);
  await add(page, 'Income', '5000000', 'Salary', '', `${lastMonth}-01`);
  await add(page, 'Expense', '700000', 'Home', '', `${lastMonth}-01`);
  await add(page, 'Expense', '300000', 'Transport');
  const figures = page.locator('.compare .figure');
  await expect(figures).toHaveText(['0 UZS', '300,000 UZS', '300,000 UZS']);
  await expect(page.getByText('Overspent')).toBeVisible();

  await page.getByRole('button', { name: 'Previous period' }).click();
  await expect(figures).toHaveText(['5,000,000 UZS', '700,000 UZS', '4,300,000 UZS']);
  await expect(page.locator('path.fill-income')).toHaveCount(1);
  await expect(page.locator('path.fill-expense')).toHaveCount(1);
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(page.getByRole('button', { name: 'Next period' })).toBeDisabled();

  await page.getByRole('radio', { name: 'Year' }).check();
  const sameYear = lastMonth.slice(0, 4) === now.slice(0, 4);
  await expect(figures.nth(1)).toHaveText(sameYear ? '1,000,000 UZS' : '300,000 UZS');

  // Keyboard reads the chart, and the table holds the same numbers
  const chart = page.getByRole('group', { name: 'Pulse' });
  await chart.focus();
  await page.keyboard.press('ArrowRight');
  await expect(chart.getByText('January')).toBeVisible();
  await page.getByRole('button', { name: 'Pulse: Show as table' }).click();
  await expect(page.getByRole('region', { name: 'Pulse' }).getByRole('row').last()).toContainText('300,000');
});

test('own categories, filters and search', async ({ page }) => {
  await register(page);
  await page.goto('/categories');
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
  await go(page, 'Expenses');
  await page.getByLabel('Search notes and categories').fill('pet');
  await expect(page.locator('.row')).toHaveCount(1);
  await expect(page.locator('.page-head__total')).toContainText('90,000 UZS');
  await page.getByLabel('Search notes and categories').fill('nothing like this');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.row')).toHaveCount(2);
  await page.getByLabel('Category').selectOption({ label: 'Transport' });
  await expect(page.locator('.row')).toHaveCount(1);
  await page.getByLabel('Period').selectOption({ label: 'Last month' });
  await expect(page.getByText('Nothing matches these filters')).toBeVisible();

  await page.goto('/categories');
  await page.getByRole('button', { name: /Pets/ }).click();
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await expect(sheet(page).getByText('1 record will become uncategorized')).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('button', { name: /Pets/ })).toHaveCount(0);
  await go(page, 'Expenses');
  await expect(page.getByRole('button', { name: /Cat food/ })).toContainText('Uncategorized');
});

test('forms explain mistakes', async ({ page }) => {
  await page.goto('/register');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter a name.')).toBeVisible();
  await expect(page.getByText('Enter an email like name@example.com.')).toBeVisible();
  await expect(page.getByText('Use at least 8 characters.')).toBeVisible();
  const email = await register(page);

  await openAdd(page);
  await sheet(page).getByRole('button', { name: 'Add expense' }).click();
  await expect(sheet(page).getByText('Enter an amount above zero.')).toBeVisible();
  await sheet(page).getByLabel('Amount').pressSequentially('12a50 000');
  await expect(sheet(page).getByLabel('Amount')).toHaveValue('1,250,000');

  // Losing the connection keeps what was typed
  await page.route('**/api/transactions', (route) => route.abort());
  await sheet(page).getByRole('button', { name: 'Add expense' }).click();
  await expect(sheet(page).getByText('No connection.')).toBeVisible();
  await expect(sheet(page).getByLabel('Amount')).toHaveValue('1,250,000');
  await page.unroute('**/api/transactions');
  await sheet(page).getByRole('button', { name: 'Add expense' }).click();
  await expect(sheet(page)).toBeHidden();

  await expect(page.locator('.balance__value')).toHaveText('−1,250,000 UZS');
  await expect(page.locator('.row')).toHaveCount(1);
  await page.waitForLoadState('networkidle');
  await page.context().clearCookies();
  await openAdd(page);
  await sheet(page).getByLabel('Amount').fill('5000');
  await sheet(page).getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByText('Your session ended. Sign in again.')).toBeVisible();
  await signIn(page, email, 'wrong password');
  await expect(page.getByText('Wrong email or password.')).toBeVisible();
});

test('settings: name, theme, password, deleting the account', async ({ page }) => {
  const email = await register(page);
  await go(page, 'Settings');
  await page.getByLabel('Name').fill('Aziza Karimova');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByLabel('Name')).toHaveValue('Aziza Karimova');

  await page.getByLabel('Current password').fill('not this one');
  await page.getByLabel('New password').fill('another password 7');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Wrong password.')).toBeVisible();
  await page.getByLabel('Current password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed.')).toBeVisible();

  await page.getByRole('button', { name: 'Delete account' }).click();
  await sheet(page).getByLabel('Enter your password to confirm').fill('another password 7');
  await sheet(page).getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await signIn(page, email, 'another password 7');
  await expect(page.getByText('Wrong email or password.')).toBeVisible();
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
  await expect(page.locator('.row[data-fresh]')).toHaveCount(1);
  await expect(page.locator('.sheet-ghost')).toHaveCount(0);
});

test('an unknown address leads back', async ({ page }) => {
  await register(page);
  await page.goto('/nothing-here');
  await page.getByRole('link', { name: 'Go to overview' }).click();
  await expect(page.getByRole('heading', { name: 'Start with one record' })).toBeVisible();
});
