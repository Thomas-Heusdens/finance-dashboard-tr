# Plan

The money, tax and privacy rules are in [docs/rules.md](docs/rules.md). This file says how the app is built, and in what order.

## How it fits together

```
Trade Republic CSV ──> the app, on your device ──> your numbers
                              ^
                              | plain price files, same website
                              |
       hourly GitHub job ─────┘ <── Sparcero (Tradegate prices in euros)
```

- **The app** is a set of static files on GitHub Pages. Your CSV never leaves your device.
- **The price job** runs on GitHub's computers. It has the only market data key and never sees anyone's CSV.

## Tools

Vite, React, TypeScript (strict), vite-plugin-pwa, Dexie, decimal.js, PapaParse, Zod, i18next, own SVG charts, and Vitest.
Screens are checked by hand in a browser.

**Reading the CSV: use `libtraderepublic` 0.3.0 (MIT), fixed to that exact version.** It uses exact decimals, never
drops an unknown row silently, works in a browser, and was updated in December 2026. It is young and has one
maintainer, so it stays behind our own import module and can be replaced. That module:

1. removes personal fields before the library sees the file;
2. adds what the library does not know: gifted stock (`REFERRAL`), card ordering fee, savings plans, tax split;
3. turns the result into our own transaction types, the only ones the rest of the app uses.

## Folders

| Folder | Contents |
|---|---|
| `src/engine/` | Calculations: pure functions, no screens or network |
| `src/import/` | CSV to clean transactions |
| `src/prices/` | Reading price files, one interface so the source can be replaced |
| `src/tax/be/` | Belgian rules and the yearly config file |
| `scripts/` | Terminal report and privacy check |
| `src/app/` | Screens, translations, storage |
| `jobs/prices/` | The price job |
| `alerts/` | The job for the private alerts repo. The app uses its rules too |
| `price-test/` | Milestone 0, kept as a record |
| `docs/` | The rules, the redesign and the pictures |
| `private/` | Your real data. Never committed |

## The price job

- **Source:** Tradegate prices from Sparcero. In the test it covered every security, and every real purchase price fell
  within that day's range.
- **When:** every hour on weekdays while Tradegate is open, and once after it closes, at an odd minute as Sparcero asks.
  The day's own close counts from 22:20 German time. Sparcero gets prices about 15 minutes after the trade.
- **During the day:** the newest prices go in a file of their own, `now.json`, each with its time. The closes stay apart, so
  a price of the afternoon can never end up in the history. If the prices of today look wrong, only those are left out.
- **Alerts** on the phone still use closes, once a day.
- **What it publishes:** one small file with the latest price of about 7,500 securities (about 67 KB), and the history
  split over 64 files (14 MB in total, about 65 KB each to download). The app keeps what it has already downloaded.
- **Safety check:** if far fewer securities arrive than the day before, or the format is wrong, it publishes nothing.
  The previous prices stay, with their date.
- **Key:** stored as a GitHub Secret.

Known limits:

- No history before September 2025. Older charts say "not available".
- Prices are not adjusted for stock splits. The app must know about a split to stay correct, and asks if unsure.
- GitHub can start scheduled jobs late, and switches them off after 60 days without activity in the repo. The app shows
  the date of the last prices and warns when they are old.
- If the job stops, prices stop for everyone. A price can always be typed by hand.

## Milestones

Each one ends with a demonstration and waits for approval.

| # | What | Done when |
|---|---|---|
| 0 | Price test | **Done** (`price-test/RESULTS.md`) |
| 1 | **Engine** (done): import, calculations, sell and rebuy, reconciliation | All tests pass, including the private check on the real export |
| 2 | **Overview and holding detail** (done), daily price job, three languages, installable app | Two Overview designs shown and one chosen; the app works on an Android phone |
| 3 | **Allocation, Saveback tracker, tax, exemption advisor, yearly summary** (done) | Open tax points confirmed or marked as unconfirmed |
| 4 | **Projection** (done) | Three scenarios shown as a range |
| 5 | **Watchlist and alerts repo** (done) | A test alert arrives on the phone |
| 6 | **Release**: send the watchlist with one tap, backup and restore, README, licence and security review (done) | README, licence and security review finished |
| 7 | **Redesign** (done): new look, navigation and layout for every screen (`docs/redesign.md`, `DESIGN.md`) | Every screen approved by the owner, in three languages, dark and light |

### Milestone 1 in steps

1. Set up the project and Git. Before the first commit, add the check that blocks IBANs and API keys.
2. Write the invented `sample.csv`: savings plans, a gift, Saveback, interest, a dividend, a sale, a sell and rebuy.
3. Import: clean, remove duplicates, link gifts and Saveback, "Needs your attention" list.
4. Calculations: cash, own money, costs, gains, percentages, periods, closed positions.
5. Sell and rebuy with the two cost records, tested with the example in `docs/rules.md`.
6. Reconciliation check.
7. Private check on the real export, kept in `private/`.

No screens yet. The result is shown as a readable report in the terminal.

### Milestone 2: choices made

The first two points below were replaced by the redesign: Home has a chart with a break-even line, and Insights has the bars.

- Design A (a sentence, then two sums) with the bars of design B, where each bar starts where the previous one stopped.
- The second line of the chart is what was paid for the shares still owned, before costs. Not own money invested,
  because that stays the same after a sale while the value drops.
- The app looks for new prices when it opens and while it is on screen, at most every 15 minutes. A typed price is used until a newer published one exists.
- A new version of the app is used the next time it is opened.
- Backup and restore comes with the settings of a later milestone. Until then the CSV itself is the backup.

### Milestone 3: choices made

- Three pages in a bar at the bottom: Overview, Plan (allocation and Saveback) and Tax. The tax pages can be switched off.
- The tax rules were checked in the two official circulars, and their own examples are used as tests.
- Targets, tax choices and typed refunds are stored on the device, and are not in the CSV. The backup file came with milestone 6.
- The yearly summary is a CSV with semicolons and decimal commas, and a page to print or save as PDF.

### Milestone 4: choices made

- A fourth page in the bar, "Future". The first sentence gives a range with rounded numbers, never one number.
- The assumptions are on the page and can be changed. They are stored on the device, with the other choices.
- The tax uses the rules of 2026 until those of a later year are added.

### Milestone 5: choices made

- **ntfy, not Telegram.** ntfy needs no account or phone number, only a secret channel name. Telegram needs an account and a
  bot. Neither is end-to-end encrypted, so the app says to keep private things out of notes.
- **Names for the search** come from FIRDS, the public register of ESMA, once a week in the price job. Its legal
  notice (https://www.esma.europa.eu/legal-notice) allows reuse when ESMA is named. Separate terms for FIRDS were not looked for.
  About nine in ten securities have a name. The others are found by ISIN. The search runs
  on the device.
- **One exchange:** every price is a Tradegate price in euros, so there is no choice of exchange.
- **Results dates** are typed by hand. The source tested in Milestone 0 is for personal use only.
- **One code for the rules:** `alerts/src` is used by the app and by the phone job, so they always agree.
- The job runs every morning, not right after the US market closes: the prices are published late in the evening, and a
  reminder can fall in a weekend.
- An alert comes again after the price has recovered by 2% and falls again.
- `alerts/` is the source of the template repo `finance-dashboard-alerts`. Update it with
  `git subtree push --prefix alerts <address of that repo> main`.

### Milestone 6: choices made

- **Sending the watchlist with one tap** is optional. It uses a GitHub key of the user, limited to one repo and one right
  ("Contents"), for at most 366 days. The app then contacts `api.github.com`, only after a tap. Doing it by hand still works.
- The key is not encrypted on the device: the app would have to keep the password next to it. The limits of the key are the
  protection, and it can be deleted on GitHub at any time.
- **Backup:** one JSON file with everything typed or imported. Not in it: the key for GitHub and the downloaded prices. A file is
  checked completely before it replaces anything, and is refused when a field is unknown or changed. The reminder comes only for
  things that are not in the CSV, at most once a month.
- **Not encrypted:** the CSV of Trade Republic is not either, and a forgotten password would make the backup useless.
- **Versions of tools** with a known problem are replaced by the oldest version that fixes it, not the newest: a version of a
  few hours old has not been looked at by anybody. The pins are under `overrides` in `package.json`.

### Security review, 29 December 2026

Looked at: the whole public history, the import, the storage, the page, both GitHub jobs and all packages.

| Found | Done |
|---|---|
| The ISIN of an open page was in its address, so in the browser history and readable by add-ons | The address holds a number that means nothing elsewhere |
| A broken address or damaged storage gave an empty page | A page that explains it, with a way to save a backup |
| "Delete everything" could leave the list of opened pages behind (found while testing) | Fixed and tested |
| 4 moderate known problems in the build tools, not reachable from this project | Pinned to fixed versions, `npm audit` finds none |
| The licences of the libraries and the font were not published with the app | Published, with a link in Settings |

No private values and no keys were found in the history. What stays, on purpose: data and key are not encrypted on the device,
other sites of the same GitHub account share the web address and could read the storage (so never publish untrusted pages
there), and add-ons or security programs that change pages can read them.

## Open points

| Point | Needed for |
|---|---|
| How Round Up and stock splits look in the CSV | When they first appear in a real export |
| The indexed exemption for 2027. Until it is published, the 2027 tax page says "not available" | January 2027 |
| Trade Republic's opt-out deadline in Belgium: no published date found. The app says so | Each November |
| Official view on buying back right after a sale: none found. The app says so | When one appears |

**Later, not now:** adding a savings account from another bank.
