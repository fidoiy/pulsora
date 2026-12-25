<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/pulsora-wordmark-light.svg">
  <img src="brand/pulsora-wordmark.svg" width="260" alt="">
</picture>

# Pulsora

A free app for your money: write down what you earn and spend, and see your month and year clearly.

**Open it: https://pulsora.uz**

- **Balance**: cash and cards apart, transfers between them, and the latest records
- **Stats**: by month, year or any dates, with the balance as a line, saved as PDF or Excel
- **Categories**: ready-made ones and your own, with a limit for a month if you want one
- **Goals**: what you save for, in any of the currencies, and how close it is
- **Calculator**: right in the form, to add up receipts or split a bill
- **Quick records**: what you add often is offered ready, you only pick the card or cash
- **Currencies**: UZS and nine others, converted at the official rate
- **Languages**: English, Russian and Uzbek
- **Private**: everyone sees only their own records; no ads, no trackers, no paid plans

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
- A forgotten password: a code goes to the email of the account, works once within an hour, and sets a new password. Nobody else gets it, not even the admin.

## Notifications

In the evening a phone is told of monthly limits that are nearly used up, once each, and on the first day of a month it is offered the summary of the one before, if notifications are on in the settings. The server encrypts them, so the services of the browsers that carry them cannot read them. A copy of the app needs a key of its own: a P-256 key as JWK in the secret `VAPID_KEY` (`npx wrangler secret put VAPID_KEY`, on a computer `.dev.vars`). Without it there are no notifications.

## Known limits

- Debts are only categories: nobody is reminded.
- On iPhone and iPad notifications come only to the app on the home screen.
- Without the internet only a confirmed account works, on a device where it has been opened before. Records and transfers wait there; cards, categories, goals and settings need a connection.

## Rights

The font is San Francisco on Apple devices and Geist elsewhere. Apple does not allow its font files on a site, so they are not here.

Copyright © 2026 fidoiy. All rights reserved. The code is public to read; please ask before using it in another project.
