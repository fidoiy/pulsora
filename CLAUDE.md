# Pulsora

Free personal finance web app. Live at https://pulsora.uz; the first address, https://pulsora.asrorshef.workers.dev, and `www` lead there (`shared/pages.ts`). Structure: README.md.

## Working with the owner

- Reply in Russian, short and simple.
- Run test suites (`npm test`, `npm run test:e2e`) only when the owner asks. For other changes run `npm run check`, look at the page in a browser, and say that the tests were not run.
- Commit, push or publish only when asked. Never run `npm run deploy` in the same command as the tests: read their result first.

## Commands

- `npm run dev`: http://localhost:8787, with a local database. It rebuilds on changes; do not start a second copy.
- `npm run check`: types of the app and of the worker. There is no linter.
- One test: `npx vitest run -t "name"`, `npx playwright test e2e/api.spec.ts -g "name"`.
- The end-to-end tests use their own port (8799), database and fixed exchange rates (`e2e/setup.sql`).
- GitHub runs the types, the build and all tests on every push to `main` and every pull request (`.github/workflows/ci.yml`). It never publishes. Look at the result before `npm run deploy`: `gh run list`.
- `npm run deploy` also applies migrations to the live database. Back it up first: `powershell -ExecutionPolicy Bypass -File scripts/backup.ps1`. It writes into `../backups` and, each time it runs, deletes copies older than 30 days, as the privacy policy promises. With `-Install` it runs every day at 13:00; the owner wants that only on the computer at home, not on the one at work (2026-12-25). Never put a backup on GitHub: the repository is public.

## Rules of the product

- Everything stays free: no paid services, no paid plans, no trackers. The only letters are codes: one confirms an email, one sets a new password (`worker/mail.ts`, Resend, free up to 100 a day; the secret `RESEND_KEY`; on localhost nothing is sent and the code is always 123456, and an account that is already open stays unconfirmed). For a forgotten password a code goes only to the email of the account (`POST /auth/recover/send`; on localhost it is always 12345678); nobody hands out codes by hand, the admin neither (the owner, 2026-12-25). Of the 100 letters a day 65 are for confirming and 25 for passwords, and one network gets only some of them (`LETTER_LIMIT`).
- Nobody sees the data of another person: every query filters by `user_id`. The admin panel shows totals and, of each person, only the name, email (shown and searched since 2026-12-25, by the decision of the owner), photo, balance, whether the email is confirmed, on how many devices they used the app in the last 7 days (rows of `sessions` by `seen_at`: a cleared browser never signs out; the owner, 2026-12-25), time of joining and last activity: never single records. There is one admin, the owner: `users.admin`, set only by hand in the database. An email is verified only when `users.verified_at` is set; never grant it by email in code. Only a code from a letter sets it, also the one for a new password. A new account nobody confirms in a day is deleted by the hourly cron (`removeExpired`). A new account (`users.must_verify`) opens only after that, checked in `requireUser`; older ones are only reminded; keep the owner's email out of the repository.
- A change in what is stored about people also changes the privacy policy (`privacy` in all three files of `src/i18n`). The photo is left out of it by the decision of the owner.
- The page of the account lists the devices of the person (`GET /api/me/devices`, `shared/devices.ts`): only the kind, the browser and, from Chrome on Android, the model are kept (`sessions.device`), and only the person sees them. Removing one ends its session. At most `DEVICES_MAX` (5): one more sign-in ends the session not used for the longest time (`startSession`).
- The table of the admin panel is filtered, sorted and cut into pages by the server (`FILTERS`, `SORTS` in `worker/admin.ts`). It has no export and no deleting of many at once.
- No demo data in the published version.
- No page about the app on pulsora.uz: without an account the first page leads to the sign-in. Three variants of such a page (one screen, with sections, try it) were drawn on 2026-12-24 for the other site of the owner, fidoiy.uz. They are kept outside this repository, in the folder `pulsora-page-variants` beside it; their sums are invented and must be marked as an example.

## Code

- Money is a whole number of the smallest unit from `shared/money.ts`. Never use fractions.
- A record keeps what was typed in `origin_amount` and `origin_currency`; `amount` and `currency` are what is shown. Always convert from the origin.
- What a person has is the sum of `GET /api/wallets` (cash and cards), not income minus expenses: a wallet is `wallets.amount`, set by hand, plus its records (`transactions.wallet`) and transfers. Changing a sum changes `wallets.amount`, never records, and always asks first.
- `wallets.id` is the kind of the card and, from the second one of that kind, a number (`humo`, `humo-2`); see `shared/wallets.ts`.
- A card may have its own currency (`wallets.currency`, null follows the person): it then counts in `origin_amount` plus `transactions.wallet_amount`, and `rate` turns that into the currency of the person. Cash never has one.
- `wallets.date` is the day the money set by hand came in. It may be any day up to today. A card shows it, or a later day of income added after it was chosen (`date_set_at`); spending never moves it.
- A transfer between wallets is a row of `transfers`, with a side for each wallet, never a record: it is not income or an expense. Balances read the view `moves` (records and both sides of transfers); income, expenses and stats read `transactions`. The list on Overview asks for them with `transfers=1`.
- `categories.need` sorts expenses into must, need and want (`shared/categories.ts`); income has none. An expense may have its own, chosen by hand (`transactions.need`, null follows the category); always read it through `NEED` (`worker/transactions.ts`).
- `date` is the day the person chose, as `YYYY-MM-DD`, without a time zone. Use `shared/dates.ts`.
- A photo of a person is a row of `photos`: a square JPEG of 288 px made in the browser (`src/lib/photo.ts`), at most `PHOTO_BYTES`. `User.photo` is its random version and address; only its owner and the admin get it. `users.avatar` is not used any more.
- Every change of a record or a transfer carries `rev`, a new random id, and `seen`, the one it was made on top of; when the stored one is neither, the answer is 409 `record_changed` (`worker/http.ts`). A change that waited offline is then put aside and shown to the person. A deletion always goes through.
- Debts are records of the four debt categories with `person` and `due`; what is left is counted by `shared/debts.ts`, never stored. `repeats` are only offered on their day and written when the person confirms. Names, days and `repeats` are hidden for now by the owner: `LENDING` in `shared/pages.ts`; before showing them again, name them in the privacy policy and in README.
- The page `/plans` holds goals and monthly limits (`categories.limit_amount`, in `limit_currency`). The ways in are the settings and a notification; nothing of the plans stands on Overview itself. The window of a new limit always has nine tiles: eight categories of the app (`LIMIT_IDEAS` fill the places) and one's own; what a person made is not among them. A category made there (`categories.for_limit`) is offered for new records only while it has a limit (`isOffered`; the owner, 2026-12-25). Nothing new goes into the bar at the bottom.
- Reminders come only as notifications of the phone (`worker/push.ts`, Web Push, free), never inside the app; inside stay the words of the program itself (saved, no connection, confirm the account). Every five minutes a cron looks whose evening it is (18 to 22 by the clock of the device) and tells of limits used up to 80% or more: each once when it is close and once when it is over, in a month. On the first day of a month (10 to 21) it offers the summary of the one before (`src/components/MonthSheet.tsx`, `/?month=2026-11`); a notification never holds a sum. A device is a row of `pushes` and belongs to its session. News about the app goes to everyone once, when `NEWS` in `shared/news.ts` grows. The key is the secret `VAPID_KEY` (a P-256 key as JWK); a new one ends every subscription. In `.dev.vars` there is another one for localhost.
- A goal (`goals`, `shared/goals.ts`) only marks how much is put aside: it never changes a balance or makes a record. It keeps the currency it was made in and is never converted. It has `rev` and `seen` like a record, and needs the server.
- What was written down at least 3 times in 60 days is offered in the form of a new record; a press asks only which card or cash it was paid from (nothing, when there is only cash) and adds it. It may have been paid from different wallets each time (the owner, 2026-12-26); the rule is `frequentOf` in `shared/ledger.ts`. There is nothing to set up.
- The calculator of a record (`src/lib/calculator.ts`, `AmountInput` with `calculator`) counts × and ÷ before + and −; a percent added or taken away is one of what stands before it. The large number is always the result, and only it is saved.
- The line of the balance in Stats is counted back from what the wallets hold now (`Summary.after`), never stored. It is not shown while the balance is covered.
- Names go through `modernUzbek` (`shared/uzbek.ts`): old Uzbek letters become the new ones, foreign names stay.
- SQLite lowers only Latin letters, so search uses `note_search`, lowered in JavaScript.
- Return people only through `USER_COLUMNS` (`worker/security.ts`), so hashes never leave the server.
- Limits by address count `clientNetwork(c)`, never the whole IPv6 address: one connection has billions of them.
- Errors are `fail(c, status, code, field?)`; every code has a text in `errors` in `src/i18n/en.ts`.
- Migrations are numbered and never edited after they were applied. Back up a database before changing its data.
- Every visible word lives in `src/i18n/en.ts`, and the same key in `ru.ts` and `uz.ts` (Uzbek in the new alphabet: ö, ğ, ş, ç). English is the default.
- Without the internet a confirmed person goes on: `GET /api/copy` gives their device a copy of everything (`src/lib/device.ts`, IndexedDB), `src/lib/copy.ts` answers from it, and records and transfers wait in a queue. All else needs the server. Rules both sides follow are written once, in `shared/ledger.ts` and `shared/debts.ts`; put new ones there. Only the adding up is done twice, so a change in it goes into `copy.ts` too; the test "the device counts the same as the server" compares them. Signing out deletes the copy. Requests go through `api()`, never `ask()`, which skips the copy.
- After a change call `changed()` from `src/lib/data.tsx`: it also tells the other open tabs to read again.
- Pages open without an account (`/`, `/register`, `/privacy`) get their title, description, canonical address and plain text from `vite.config.ts`; a new one also goes into `public/sitemap.xml` and `run_worker_first` in `wrangler.jsonc`. Every address of the app is listed in `shared/pages.ts`; any other one is answered with 404. Never add ratings or reviews that nobody wrote.
- Run `npm test` from PowerShell: in Git Bash the small letter of the drive breaks Vitest.
- The Content Security Policy (`public/_headers`) forbids inline scripts.

## Design

- Minimalism: colour only for details such as icons, chart marks and changes. No gradients, except the soft light in the Total card of Income and Expenses, and the glow inside debts among the latest records (red when a debt begins, green when it is paid back). Money in text stays plain. The window with the summary of a month is teal with dark teal cards in both themes (the owner, 2026-12-25).
- Plain CSS in `src/styles/app.css`; use its tokens and `data-color`, add no new colours or UI libraries. The cards in `src/components/Wallets.tsx` are the exception: they wear the colours and marks of their brands.
- Sizes come only from the scales at the top of `app.css`: space, `--text-*`, `--r-*`, `--h-*`, icons 12, 16, 20, 24, 40, and the listed screen widths. Buttons, fields, searches and lists to pick from are 48 px tall, rows 56, cards have 20 px inside. `tests/design.test.ts` keeps it so; an exception goes there with its reason.
- Icons are thin outlines from Lucide, 1.6 px at any size (`LINE` in `src/components/icons.tsx`): give them only a `size`, never a `strokeWidth`, and no filled ones. Only the menus (the bar at the bottom, the side) and the titles of pages are bolder: 2.4 px arrows, a solid house and solid columns, the open page on a capsule. Never a pig or a piggy bank, not even for savings (the owner, 2026-12-25). One meaning has one drawing: income, expenses and statistics and the overview are `IncomeIcon`, `ExpenseIcon`, `StatsIcon`, `HomeIcon`. Where only CSS can draw (lists of the browser, clearing a search) use `--icon-*`. The arrows of income and expenses are made as large as the house. Drawn by hand are only the signs of söm and the Kyrgyz som, which Lucide does not have.
- Check both themes, at 320, 390 and 1280 px. Phones have a floating bar at the bottom, which the owner calls "hover".
- On computers the plus stands beside the month under the balance, in the teal of the summary of a month, a little brighter, in both themes, as bold as the menus and with a soft glow; a button in the side menu was tried and spoiled the look. On phones it is in the bar at the bottom. The first page is called Main, Главная, Asosiy (`overview` in the code, Overview in this file; the owner, 2026-12-25).
- Income comes before expenses. UZS, KGS and AED have no currency sign: their word follows the sums, also outside the balance (söm in the new Uzbek alphabet, som, AED; in Russian сум and сом, in English sum).
- The button that confirms stands on the left, Cancel or Back on its right, in every window; nothing is deleted without a question first (`AskDelete` in `src/components/ui.tsx`; the owner, 2026-12-25).
- Motion is short, and respects `prefers-reduced-motion`. Its times and the depth of a press come only from the tokens `--t-*` and `--press*` at the top of `app.css` (the same times for JavaScript are in `src/lib/motion.ts`), so things of one kind move the same; `tests/motion.test.ts` keeps it so.
- The font is San Francisco of the device on Apple, and Geist elsewhere. The files in `font/` belong to Apple: never put them on the site or into git. The reference images in the root stay out of git too.
