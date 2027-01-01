# Money, tax and privacy rules

The rules this app follows, with the official sources and the examples that the tests check. "Decided by the owner" means a choice
of the maker of the app, not an official rule. This is not financial or tax advice.

## Numbers

- **Never invent a number.** If a price, date or rate is missing, show "not available" and why.
- If a money or tax rule is unclear, or the data contradicts it, ask the user. Never guess.
- Money and quantities use `decimal.js`, never floating-point numbers. Round only for display,
  except taxes and fees, which are rounded to the cent as the broker does.
- The calculation engine is pure TypeScript: no interface, network, storage or clock inside. "Today" is passed in.
- All visible text goes through the translation files (English, French, Dutch). Belgian number and date formats.
- Every total must be able to explain how it was calculated.

## Privacy and safety

- This repo is public. Never put real holdings, amounts, names, IBANs or keys in code, tests, docs,
  screenshots or commit messages. Real data lives only in `private/`, which is never committed.
- Tests and screenshots use the invented `sample.csv`.
- On import, drop IBANs, counterparty names, payment references and merchant details **before** any other
  step. They are never stored. A transfer keeps only its date, amount and direction.
- The app has no backend, login, analytics or third-party scripts. It downloads prices only from its own
  site, in files that each hold many securities, so the request does not reveal what the user owns.
- **One exception** (decided by the owner): after a tap, the app can send `watchlist.json` to the user's own private alerts repo
  through GitHub's API. Optional. Only a `github_pat_` key is accepted, because it can be limited to one repo. Refuse a public
  repo and a repo without `watchlist.json`. The key stays on the device, apart from the other choices: never in a backup, a
  file, a log or the page. Never send anything by itself, or from the sample.
- A page address never holds an ISIN or a name (`src/app/pages.ts`): it ends up in the browser history.
- A new field in the stored choices, answers or settings must be added to `src/app/data/backup.ts`. It does not compile without it.
- Market data key: only one exists, the owner's, stored as a GitHub Secret for the price job.
  It never reaches the app or the repo.
- Show "Market data by Sparcero" wherever prices appear. It is required by their terms.
- README and footer: "Independent project, not affiliated with Trade Republic. Not financial advice."
  Do not use the Trade Republic logo.

## The CSV

- `symbol` is the ISIN. Decimals use a dot. Empty cells mean zero or not applicable.
- `amount`, `fee` and `tax` are signed and separate. **Cash effect = amount + fee + tax.**
- There is no balance row. Cash is the sum of all cash effects over the full history.
- Remove duplicates with `transaction_id`. Same id with different content: ask the user.
- Savings plan: a `TRADING/BUY` whose `description` starts with "Savings plan execution".
  A manual order starts with "Buy trade".
- Gifted stock: a `TRADING/BUY` followed within a second by a `CASH/REFERRAL` of the opposite amount. Link them.
- Saveback: `CASH/BENEFITS_SAVEBACK`, then a `BUY` of the same ISIN 0 to 7 days later for the same
  amount, less any tax withheld. Link them only if the match is unique; otherwise ask.
- `CASH/CARD_ORDERING_FEE` has amount 0 and a fee.
- `tax` on a purchase or sale can mix several taxes. Split it: Belgian TOB (rate x amount, rounded to the
  cent) first, then the French transaction tax for French stocks. If a remainder is unexplained, ask.
- Unknown row types go to "Needs your attention" with a simple question. Never drop them silently.
  Remember the answer. How Round Up and stock splits look in the file is **not known**: do not guess.
- Warn if the history looks incomplete, for example more shares sold than bought.

## Money definitions

Say **"gain"** for stocks and ETFs, and **"interest"** only for interest on cash.

| Term | Meaning |
|---|---|
| Own money invested | Every purchase the user paid for, Round Up included, before fees and taxes. Money of a sale that is invested again counts again. Only a rebuy (below) does not |
| Gifts | Saveback, gifted stocks, bonuses. Not own money: profit, on its own line |
| Costs | Order fees and taxes, each kind shown separately |
| Total paid for investments | Own money invested + order fees + purchase taxes |
| Market gain | Current value + sale proceeds - purchase amounts (gifted purchases count at their purchase price) |
| Total gain | Market gain + gifts + dividends + cash interest - order fees - all taxes + tax paid back |

- **Card ordering fee** (decided by the owner): shown under "other account costs". It is **not** in total gain,
  in any holding's gain, or in total paid for investments.
- **Sale money invested again** (decided by the owner, replaces an earlier rule): it counts as own money again. What sales
  brought back is shown next to it. Test: buy for 400, sell for 500, buy for 500, 1.00 fee each. Own money 900, total paid 903.
- **Rebuy** (decided by the owner): buying the same thing back within 2 days of selling it does not count twice.
  Test: buy for 10,000, sell for 11,000, buy back for 11,000. Own money 10,000, gain 1,000 = 10%.
- Own money never changes the tax: the tax cost restarts at every sale, also at a rebuy.
- **Tax paid back** (decided by the owner): withheld tax that the tax office refunds goes to another bank account, so the
  user types the amount and the date, per tax year. It is its own line and raises total gain from that date. It can't be
  more than what was withheld that year.
- Normal card spending is never shown. It is used only for the cash balance.
- Round Up is own money, on its own line of the ETF that receives it. Saveback likewise, as a gift.
- Count Saveback once, as a gift. The shares it bought then add only their growth.

### Reconciliation check, after every import

```
(portfolio value + cash) - (deposits - withdrawals - card spending)
= total gain - tax paid back - other account costs
```

Warn if it is off by more than 0.05. If a price is missing, say the check could not run.

### Percentages

- **After costs (default)** (decided by the owner): gain / (purchase amounts + order fees + purchase taxes).
  Example: buy 100, fee 1.00, now worth 110: 9 / 101 = 8.9%.
- **Before costs**: gain before costs / purchase amounts. Same example: 10 / 100 = 10%.
- The list of holdings has a switch between the two (decided by the owner). Totals are always after costs.
- For one holding, use the user's own purchase prices since their own first purchase, with gifted purchases at
  their purchase price. For the total, use own money invested / total paid for investments.
- Yearly rate (XIRR): small text, only once a position is at least a year old.
- Periods: Max = since first purchase (default), 1 week, 1 month, 12 months, this month, this year, own dates.
  Period gain = end value - start value - net money added.
- **Percentage for a period** (decided by the owner): gain / (value at the start + money added). Money added is own money
  invested + order fees + purchase taxes in that period. For one holding, gifted purchases count at their purchase price.
  Example: start 1,000, add 200, gain 60: 60 / 1,200 = 5%.
  - Rebuy in the period of something sold **before** it (decided by the owner): that money counts as money added, only for
    this percentage. Own money invested stays the same.
    Test: sold for 1,000 on 31 December, bought back on 2 January, gain 100: 100 / 1,000 = 10%.
- Chart of all investments (decided by the owner): the value against a break-even line. Break-even = value - total gain so far in
  the period, so the gap at the end is the gain, costs included. It steps up when money is added.
- Chart of one holding: its price against the average price paid, before costs.
- Sold positions stay in the total and are listed under "Closed".
- Gain and loss always show a sign, not only a colour.

## Sell and rebuy

- Detect a sale and a purchase of the same ISIN within 2 days. Always ask the user to confirm.
- Keep two cost records:
  - **Real cost**: the original one. First purchase date and gain since first purchase continue.
  - **Tax cost**: reset to the new purchase price for the rebought shares.
- Only the overlapping quantity is a rebuy. Anything extra is a real sale or a real new purchase.
- The rebought shares are paid with the money of the sale, so a rebuy at the same price adds no own money.
- **Rebuy at a higher price** (decided by the owner): the extra euros are new money put in, never a loss. They are
  added to the real cost and count as own money.
  Test: buy at 100, sell at 110, rebuy at 111. Real cost 101, value 111, gain 10.
- Rebuy at a lower price: the real cost stays the original one. The euros left over are money that came back.
  Test: buy at 100, sell at 110, rebuy at 109. Real cost 100, value 109, gain 10.
- Bought first and sold after: only shares held before the purchase and still held after the sale count as a rebuy.
- If more was sold than rebought, the oldest shares are the ones really sold (FIFO, as for tax).
- Cost of the operation: both order fees, TOB and any purchase tax. The withheld 10% is not a cost here, because it
  can be claimed back.
- The costs of both orders are normal costs.
- Show **potential** tax avoided and net benefit after costs, per operation and in total.

Required test (ignore the costs of the first purchase): buy 100 units at 100, sell all for 11,000, rebuy for
11,000, TOB 0.12% and a 1.00 fee each way.

| Expected | Value |
|---|---|
| Real cost | 10,000.00 |
| Tax cost | 11,000.00 |
| Gain before costs | 1,000.00 |
| Costs of the operation | 28.40 |
| Exemption used | 1,000.00 |
| Potential tax avoided | 100.00 |
| Net benefit | 71.60 |

## Belgian tax

All rates and limits live in one config file, by year, each with a source link and the date it was checked.
Tax is a module that can be switched off. Only Belgium for now, with room for other countries.

| Rule | Value | Status on 29 December 2026 |
|---|---|---|
| Capital gains tax | 10% on gains realised since 1 January 2026 | Official [1] |
| Yearly exemption | First 10,000 of net realised gains per person (2026 income), indexed | Official [1]. The amount for 2027 is not published yet: "not available" |
| Carry-over | Unused part of the first 1,000 (into 2027), for 5 years, maximum 15,000 in total. Only using the yearly exemption lowers it | Official [1][7] |
| Which exemption is used first | Carried-over amount, then this year's | Official [7], point 98 |
| Bought before 2026 | Cost = value on 31 December 2025. For sales up to 31 December 2030, the **average** original price of all shares held then may be used if higher: it can lower a gain to zero, never create a loss | Official [7], points 157 to 176 |
| Costs | Fees and taxes never reduce the taxable gain | Official [1] |
| Losses | Deductible only in the same year. For shares bought before 2026: measured from the value on 31 December 2025 | Official [7], points 171 to 176 |
| Order of sale | FIFO: oldest shares first, per securities account. One sale has one net result | Official [7], points 144 and 145 |
| Opt-in (default) | Broker withholds 10%, ignoring exemption, losses and a higher original price. Claimed back in the tax return | Official [1][8] |
| Opt-out | Nothing withheld, the user declares. Stays valid until changed; a change starts with a new year | Official [8]. Trade Republic's own deadline: **not found** |
| TOB | 0.12% (max 1,300), 0.35% (max 1,600), 1.32% (max 4,000) per order | Official [2] |

TOB: 0.35% for stocks. For accumulating funds, the financial education site Wikifin [5] lists 0.12% if registered
elsewhere in the EEA and 1.32% if on the Belgian FSMA list. The user can correct the rate per ETF.

- French transaction tax: 0.4% on purchases of large French stocks since 1 April 2025, not on sales or ETFs [6].
- For past orders always use the real `tax` value. Rates are only for estimates.
- Dividends: gross, tax and net. The file has one tax amount, so foreign and Belgian tax can't be shown apart.
- Exemption advisor: say "not worth it" when costs exceed the benefit. Count any carry-over that would be lost.
  - "Not useful yet" (decided by the owner): when all open gains and losses together fit in one yearly exemption.
  - The spread has no source. It is not counted until the user types an estimate, and the app says so.
  - The French tax counts only for securities that already paid it in the file.
- When a new year starts: add its amounts to `src/tax/be/config.ts` with the source. Until then the app says "not available".
- Show on tax screens: "Estimate only, not tax advice. Check with your tax return or an adviser."
- Never claim that sell and rebuy is free of legal risk. The tax office says that choosing the moment of a gain or loss to
  use the exemption is not abuse ([7], point 101), but no official text about buying back right away was found. A law firm
  [4] says there is no waiting period but that the general anti-abuse rule still applies.

[1] https://fin.belgium.be/fr/particuliers/declaration-impot/revenus/taxe-plus-values
[2] https://finances.belgium.be/fr/experts_partenaires/investisseurs/taxe-sur-les-operations-de-bourse
[3] https://www.belfius.be/retail/fr/produits/epargner-investir/informations-publications/taxe-plus-values/index.aspx
[4] https://www.aeacus.be/en/post/tax-harvesting-under-the-belgian-capital-gains-tax-2026
[5] https://www.wikifin.be/fr/impots-emploi-et-revenus/declaration-dimpots/vos-revenus-mobiliers/les-taxes-sur-vos
[6] https://bofip.impots.gouv.fr/doctrine/pgp/14605-PGP
[7] Circular 2026/C/74: https://www.minfin.fgov.be/myminfin-web/pages/public/fisconet/document/d52fa056-d8bf-4115-a68e-8d20c8b83e9d
[8] Circular 2026/C/94: https://www.minfin.fgov.be/myminfin-web/pages/public/fisconet/document/1db004b0-c129-49aa-b6d8-f5d9e975a211

## Monthly plan and Saveback

- The plan is read from the file (decided by the owner): every savings plan that still runs, funds and stocks alike. What
  the user types instead counts until they go back to the file. Everything without a savings plan is shown separately.
  Never put anyone's real plan in this repo.
- A savings plan is recognised by its `description`, never by a missing fee: a gifted stock has no fee either.
- The file does not say how often a plan runs. It counts as monthly until two of the last three gaps show another rhythm,
  so a plan that moves to another day is not counted twice. Weekly counts as 52 / 12 runs per month. A plan has stopped when
  it is more than 5 days late.
- New money goes first to the funds that are furthest behind their target. Nothing is ever sold.
- Saveback conditions: at most 15 per month, and at least 50 of savings plans in the month. From annex 9 of Trade Republic's
  Belgian customer agreement (checked on 29 December 2026). They can change, so the user can edit them.
- Saveback of a month is paid at the start of the next one. A plan counts as missing when it ran the month before and is
  more than 5 days late.

## Look ahead (projection)

- Starts from the real portfolio value, without cash. Monthly amount: the monthly plan (decided by the owner), so orders
  placed by hand do not count. Without a plan: the average new money over the last 12 full months (or fewer), or the money so
  far when there is no full month yet. Sale money invested again is not new money here: it can't be expected every month. The user can change it, also from a later year on.
- Three returns, 4, 6 and 8% a year, the same every year, with the money added at the end of each month. Always a range.
- Inflation: 2%, the target of the European Central Bank. All of these can be changed on the page.
- Tax: everything sold in one year, with the newest known rules, the open gain of today included. One yearly exemption, raised
  with the chosen inflation because the law indexes it. Carried-over exemption is not counted. The page names the year of the rules.
- Living from it: 3% and 4% of the final value per year, per month, in today's money and before tax.
- Not included, and the page says so: cash, Saveback, order fees, TOB.

## Watchlist and alerts

- The rules live once, in `alerts/src`, and are used by the app and by the job in the user's private alerts repo.
- For something owned, a big drop is measured from the highest close of the last 90 days: 15% for funds, 25% for stocks.
- An alert comes once, then again only after the price is 2% past its trigger and meets it again. A changed rule is a new rule.
- `watchlist.json` holds rules, notes and trigger prices. Never quantities, amounts or the CSV. The schema refuses unknown fields.
- After 3 failing days in a row the job sends one message. Prices older than 5 days count as failing.
- Names come from ESMA's register (FIRDS), in `names.json`. Name ESMA as the source. What the user types never leaves the device.
- The user's own watchlist never goes in this repo: only the empty `alerts/watchlist.json`.

## Wording and screens

- The design is in [DESIGN.md](../DESIGN.md). Follow it for every screen. What goes where during the redesign: [docs/redesign.md](redesign.md).
- One question, one main number, at most one chart and one list per screen. The rest is one tap deeper.
- Alerts say "Big drop, time to take a look". **Never "buy now".**
- Projections show a range, never one promised number.
- "Hide amounts" hides every euro amount. Percentages stay visible.
- A price of a day that is not over is never stored as a close, and is always shown with its time.
- Always show the date of the last import and of the last price update, and which exchange a price comes from.
- Short explanations for terms such as TOB and FIFO.
