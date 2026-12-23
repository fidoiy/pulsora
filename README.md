<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/pulsora-wordmark-light.svg">
  <img src="brand/pulsora-wordmark.svg" width="260" alt="">
</picture>

# Pulsora

A free personal finance manager. Write down what you earn and spend, and see your month and your year clearly.
It works on phones, tablets and computers, in light and dark themes.

**Open it: https://pulsora.uz**

- **Overview**: only the essentials: current balance (can be hidden), cash and cards apart (Humo, Uzcard, Visa, Uzum Visa, Mastercard), this month in one line, latest records.
  The balance can be corrected by hand; a warning shows it before and after, and income and expenses do not change.
- **Stats**: income against expenses, comparison with the previous period, spending pace, a grid of days, categories. By month, by year or for any dates. Expenses are sorted into must, need and want. A report is saved as PDF or Excel.
- **Income and expenses**: add, edit, delete, search, filter by period, category, priority and card.
- **Categories**: 18 ready-made ones, plus your own with an icon and a colour.
- **On a phone**: Settings puts the app on the home screen.
- **Currencies**: UZS and nine others. A change of currency converts every record at the official rate, and the way back is exact.
- **Accounts**: every person sees only their own data. Password change, a recovery code and full account deletion are built in.
- **No paid plans, ads, trackers or paid APIs.**

## Stack

| Part | Choice | Why |
|---|---|---|
| Interface | React, TypeScript, Vite | Common, well documented, open source |
| Server | [Hono](https://hono.dev) on Cloudflare Workers | Free plan, no server to maintain |
| Database | Cloudflare D1 (SQLite) | Free plan, does not pause when idle, plain SQL that can be moved elsewhere |
| Charts, forms, styles | Written in this repository | No heavy libraries |

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer. No Cloudflare account is required.

```bash
npm install
npm run dev
```

Open http://localhost:8787. The local database is created automatically in `.wrangler/`.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the site and the server, rebuilding on changes |
| `npm run check` | Checks the types |
| `npm test` | Unit tests: money, dates, validation, cards, Excel files |
| `npm run test:e2e` | Tests the server and the interface on four screen sizes and in three browsers, in a separate local database with fixed exchange rates |
| `npm run deploy` | Publishes to Cloudflare |

Before the first `npm run test:e2e`, install the test browsers: `npx playwright install chromium firefox webkit`.

## Publish it

1. Create a free [Cloudflare](https://dash.cloudflare.com/sign-up) account and sign in: `npx wrangler login`
2. Create the database: `npx wrangler d1 create pulsora`
3. Put the printed `database_id` into the main `d1_databases` section of `wrangler.jsonc`, as `database_id`
4. Put your own domain instead of `pulsora.uz` into `deploy` in `package.json`, or remove both `--domain` parts to use the free `workers.dev` address
5. If you changed it, change it as well in `vite.config.ts`, `public/theme.js`, `public/robots.txt` and `public/sitemap.xml`
6. Publish: `npm run deploy`

Check the current limits of the free plan for [Workers](https://developers.cloudflare.com/workers/platform/limits/)
and [D1](https://developers.cloudflare.com/d1/platform/limits/). On the free plan, going over a daily limit makes
requests fail until the next day; it does not create a bill.

To back up the data: `npx wrangler d1 export pulsora --remote --output backup.sql`

## Monitoring

The owner has an **Admin panel** (a row in Settings): accounts, active people, records, server errors,
the state of the database and of the exchange rates. It also lists people by name, with their balance and the time they joined and were last active, but never emails or single records. An account can be deleted there, after giving the admin's password. For
everyone else the page does not exist.

There is no address that grants this right; it is a mark in the database, set by whoever has access to Cloudflare:

```bash
npx wrangler d1 execute pulsora --remote --command "UPDATE users SET admin = 1 WHERE email = 'you@example.com'"
```

Register that account first. There can be only one admin: to pass the right on, set `admin = 0` for the old account first.

## Structure

```
brand/        Logo files
migrations/   Database schema
shared/       Rules used by both sides: money, dates, validation, categories, types
worker/       Server: accounts, records, categories, statistics, security
src/
  i18n/       Every text of the interface
  components/ Reusable parts: forms, charts, lists, navigation
  pages/      Screens
  lib/        Requests, session, formatting, theme
  styles/     Design tokens and styles
tests/, e2e/  Unit and end-to-end tests
```

## Add a language

There are three: English (`en.ts`, the first on a new device), Russian (`ru.ts`) and Uzbek (`uz.ts`, in the alphabet of the law of 21 October 2026).

1. Copy `src/i18n/en.ts` to, for example, `src/i18n/kk.ts` and translate the values. Declare it as `export const kk: Translation = { ... }`, so TypeScript reports missing keys.
2. Add its code to `shared/locales.ts` and register it in `LANGUAGES` in `src/i18n/index.tsx`.
3. Look at the dates in Chrome. It does not know every language; the words for Uzbek are in `src/i18n/intl.ts`.

The language is picked before signing in (RU / UZ / EN) and in Settings. Dates follow it; digits are grouped as in English everywhere, the way they are typed.

## Add a currency

Add a line to `CURRENCIES` in `shared/money.ts` with the number of decimal places in everyday use. It then appears in
Settings → Currency, with its name taken from the browser. The Central Bank of Uzbekistan
must publish a rate for it.

When a person changes the currency, all their records are converted at the bank's current rate (`worker/rates.ts`; free,
no key; the last ones received are kept for the times when the bank does not answer). Each record also keeps the amount and currency it was typed in, and every conversion starts from those, so
switching back restores the exact amounts. If no rates can be loaded, nothing changes.

## Security

- The password never leaves the device. The browser derives a key from it (PBKDF2-SHA-256, 600,000 rounds), and the server stores only a salted hash of that key.
- The session token lives in an `HttpOnly` cookie that scripts cannot read. The database holds only its hash.
- Every query is limited to the signed-in person. Changes are accepted only from the site itself.
- Sign-in attempts and the size of requests are limited, and a strict Content Security Policy blocks foreign scripts.

A forgotten password is replaced with a **recovery code**: 100 random bits, shown once after registration, renewed in
Settings. It works once, and only its hash is stored. Without the code the password cannot be reset, because the app
has no email service.

## Known limits

- Money cannot be moved from one card to another in one step; change both sums, or add an expense and an income.
- Records of a removed card count as cash. Debts are only categories (I borrowed, Repaid to me, I repaid, I lent): nobody is reminded.
- There is no limit on how many records one person may add. The overview reads all records of the person, so very large accounts use up more of the free daily limit of D1.
- The app needs the internet: without it the app on the home screen still opens (`public/sw.js` keeps its files, never any data), but only says that there is no connection, and goes on by itself when it is back.
- PDF files leave out emoji, and neither file lists single records.
- Tested in Chromium, Firefox and WebKit with the sizes of phones, a tablet and a computer, not on every real device.

## Font

The interface uses the font of the system on Apple devices, San Francisco, and Geist everywhere else. Geist is open source
and included; it also sets the PDF files. The files of San Francisco are not here and must not be served by the site:
the licence of Apple does not allow it.

## Rights

Copyright © 2026 fidoiy. All rights reserved. The code is public to read; please ask before using it in another project.
