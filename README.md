<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/pulsora-wordmark-light.svg">
  <img src="brand/pulsora-wordmark.svg" width="260" alt="">
</picture>

# Pulsora

A free app for your money: write down what you earn and spend, and see your month and year clearly.

**Open it: https://pulsora.uz**

- **Balance**: cash and cards apart, and the latest records
- **Stats**: by month, year or any dates, saved as PDF or Excel
- **Categories**: ready-made ones and your own
- **Currencies**: UZS and nine others, converted at the official rate
- **Languages**: English, Russian and Uzbek
- **Private**: everyone sees only their own records; no ads, no trackers, no paid plans

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:8787. The local database is created by itself.

| Command | What it does |
|---|---|
| `npm run check` | Checks the types |
| `npm test` | Unit tests |
| `npm run test:e2e` | Tests in three browsers; first run `npx playwright install chromium firefox webkit` |
| `npm run deploy` | Publishes the site |

## Publish it

The site runs on the free plan of Cloudflare: Workers and a D1 database.

1. Sign in: `npx wrangler login`
2. Create the database: `npx wrangler d1 create pulsora`, and put its `database_id` into `wrangler.jsonc`
3. Replace `pulsora.uz` with your domain in `package.json`, `vite.config.ts`, `public/theme.js`, `public/robots.txt` and `public/sitemap.xml`
4. Publish: `npm run deploy`

Back up the data: `npx wrangler d1 export pulsora --remote --output backup.sql`

Open the admin panel to one registered account:

```bash
npx wrangler d1 execute pulsora --remote --command "UPDATE users SET admin = 1 WHERE email = 'you@example.com'"
```

## Structure

React and TypeScript in the browser, [Hono](https://hono.dev) on the server.

```
src/          Interface; every text is in src/i18n
worker/       Server
shared/       Rules used by both: money, dates, validation
migrations/   Database
tests/, e2e/  Tests
```

- **Add a language**: translate `src/i18n/en.ts` into a new file, then add it to `shared/locales.ts` and `src/i18n/index.tsx`.
- **Add a currency**: add a line to `CURRENCIES` in `shared/money.ts`. The Central Bank of Uzbekistan must publish its rate.

## Security

- The password never leaves the device: the server gets a key made from it and stores only a hash.
- A forgotten password is replaced with a recovery code. Without the code it cannot be reset.

## Known limits

- Money cannot be moved between cards in one step.
- Debts are only categories: nobody is reminded.
- Records do not open without the internet.

## Rights

The font is San Francisco on Apple devices and Geist elsewhere. Apple does not allow its font files on a site, so they are not here.

Copyright © 2026 fidoiy. All rights reserved. The code is public to read; please ask before using it in another project.
