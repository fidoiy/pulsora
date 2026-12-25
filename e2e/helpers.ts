import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import type { Category } from '../shared/types';

export const ORIGIN = 'http://localhost:8799';
export const PASSWORD = 'correct horse 42';
export const freshEmail = () => `${crypto.randomUUID()}@example.com`;
export const key = (seed = 'a') => seed.repeat(64);

/** A client without a browser, holding its own cookies. */
export async function client(playwright: { request: { newContext: (options: object) => Promise<APIRequestContext> } }) {
  const context = await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } });
  const call = async (method: string, path: string, data?: unknown, headers?: Record<string, string>) => {
    const response = await context.fetch(`/api${path}`, {
      method, headers: { 'Content-Type': 'application/json', ...headers }, data: method === 'GET' ? undefined : JSON.stringify(data ?? {}),
    });
    const text = await response.text();
    return { status: response.status(), body: text ? JSON.parse(text) : null, headers: response.headers() };
  };
  return {
    call,
    async photo(version: string) {
      const response = await context.fetch(`/api/photos/${version}`);
      return { status: response.status(), headers: response.headers(), data: (await response.body()).toString('base64') };
    },
    async register(email = freshEmail()) {
      const result = await call('POST', '/auth/register', { name: 'Test', email, key: key() });
      expect(result.status).toBe(201);
      return email;
    },
    async category(type: string, slug: string): Promise<Category> {
      const { body } = await call('GET', '/categories');
      return body.categories.find((c: Category) => c.type === type && c.slug === slug);
    },
  };
}

/** The last letter an address got (e2e/mail.mjs). */
export async function letter(to: string): Promise<{ from: string; subject: string; html: string; text: string } | null> {
  return (await fetch(`http://localhost:8798/?to=${encodeURIComponent(to)}`)).json();
}
/** The code for a new password. Its letter leaves after the answer, so it is waited for; `before` is the code of the letter before it. */
export async function recoveryCodeOf(to: string, before = '') {
  let code = '';
  await expect.poll(async () => (code = (await letter(to))?.subject.match(/\b[0-9A-Z]{4}-[0-9A-Z]{4}\b/)?.[0] ?? '') !== '' && code !== before).toBe(true);
  return code;
}
export const codeOf = async (to: string) => (await letter(to))!.subject.match(/\d{6}/)![0];

export async function register(page: Page, email = freshEmail()) {
  await page.goto('/register');
  await page.getByLabel('First name').fill('Aziza');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Start with one record' })).toBeVisible();
  return email;
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export const newPage = async (browser: Browser) => (await browser.newContext()).newPage();
