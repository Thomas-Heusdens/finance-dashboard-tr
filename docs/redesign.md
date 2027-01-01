# Redesign: brief and map

Status: approved by the owner on 30 December 2026. The same day the owner chose the direction **Depth**, with another chart
and every corner rounded. The design is recorded in `DESIGN.md`, which wins over this file.

Done: every page, the light theme and the check in three languages. The rules in [rules.md](rules.md) stay in force.

## 1. Brief

**Job.** I open the app on my phone in the evening and know in three seconds how my money is doing.

**Success.** On a phone of 390 x 844, without scrolling: total value, gain in euros and percent, the chart, the period
buttons and at least three holdings. Today the Overview is 3 phone screens long with 308 words, and the Tax page almost
4 screens with 531 words.

**Rule for every screen.** One question, one main number, at most one chart, one list. The rest is one tap deeper.

### Structure

| Tab | Views (switch at the top) | Main number | Chart | List |
|---|---|---|---|---|
| Home | none | Total value, with gain in euros and % | Value over time | Holdings |
| Insights | Gain | Total gain | Bar split at zero | What added, what cost |
| | Paid in | Total paid | Segmented bar | Own money (own orders, savings plan, Round Up), fees, purchase taxes |
| | Allocation | Total value | Donut, at most 6 parts | Holdings with their share |
| Plan | Next | Next amount to divide | The amount pours down into the funds | Amount per fund |
| | Look ahead | Value in the chosen year | Band with a middle line | The outcome |
| | Tax | What can still be gained without tax | An arch that fills: used and left | The tax year |
| Watchlist | none | How many need a look | Circles on threads: the lower, the closer to a message | What needs a look first, then the rest |

Plan > Next, Tax and Watchlist first had a bar, a bar and no chart. The owner asked for pages that can be told apart at a glance, so every
tab now has its own picture (`DESIGN.md`).

- Top right: an eye (hide amounts) and one settings icon.
- The switch replaces extra tabs and long pages. It is the same control everywhere.
- Tax has one home, in Plan. Insights > Gain > Taxes shows what was paid, and links to it.

### Charts

- Own small SVG charts instead of Recharts. Needed for a line to the edges of the screen, dragging, and changing smoothly.
- **Value over time.** One thin line through every real close, with rounded corners. Between two closes the line stays between
  their two values, so it never shows a high or a low that did not exist. A long period uses the last close of each week.
  With 10 closes or fewer, each close is also a small dot. With one close: a dot on the break-even line.
- **Break-even line** (decided by the owner on 30 December 2026). The dotted line starts at the value at the start of the
  period and steps up when money is added. `break-even = value - total gain so far in the period`, so the gap at the end is
  exactly the gain at the top, costs included. Checked on every day of the sample: 339 days, no difference.
  This replaces the line "paid for what you own" in the chart.
- **Periods.** 1W, 1M, 1Y, Max. Max is since the first purchase. A calendar icon opens this month, this year and own dates.
  When the history is shorter than the period, the line starts at the first purchase and the page says so.
- **Dragging.** A vertical line, and the number at the top becomes the value and date of that point. Up and down still
  scrolls the page. On a computer: the mouse, or the arrow keys.
- **Gain bar.** One bar with a mark at zero: what added money on the right, what cost money on the left. This also works
  when the market gain is negative, which a normal bar can't show.
- **Donut and segmented bars.** Shades from white to dark grey, largest part first. The accent colour marks only the part
  that is tapped, and its row.
- **Projection.** A soft band from low to high, one middle line, a dotted line for the money paid in.

### Look

- Near-black, two or three surfaces, white text, two greys, one accent. Green and red only for gain and loss, with a sign.
- One font with aligned digits, hosted by the app itself. At most five text sizes.
- Space first, then a thin line, a box last. One soft glow at most, in one place.
- Holdings show initials. Logos are trademarks, and downloading one would tell another server what is owned.
- Motion of 150 to 250 ms: numbers and line between periods, sheets sliding up, buttons under a finger. None of it when
  reduced motion is on.
- Dark is the default. The light theme stays, and gets its own round at the end.
- New app icon, same name.

### Sizes

- **Phone, below 768 px:** tabs at the bottom, details slide in as a page, short things as a sheet from the bottom.
- **Tablet, 768 to 1279 px:** a slim sidebar with icons and names, and one centred column. A holding replaces the column.
- **Computer, from 1280 px:** a slim sidebar. On Home, value and chart on the left, holdings on the right. Opening a holding
  replaces the left side, so the list stays and its row is marked. Extra width stays empty.

### Must work with

No data, one holding, 30 holdings, long names, amounts above 1,000,000, a loss, a missing price, a history of 1 to 5 closes,
no savings plan, tax pages switched off, hidden amounts, offline, three languages.

### Always kept

- One small grey line at the end of each page with prices: last prices, last import, "Market data by Sparcero". Tapping it
  shows the exchange, the check that everything adds up, and "Independent project, not affiliated with Trade Republic".
- "Estimate only, not tax advice" on the tax views. "Not a promise" on Look ahead.
- "Not available", with the reason, when a number is missing.

### Three directions for Home

| | Layout | Chart | Accent |
|---|---|---|---|
| **Board** | Like a departure board: one strict column of digits. Small chart, and the holdings are the main thing | A step line: each close holds until the next one | Pale yellow |
| **Waterline** | The chart is the main thing and runs through the middle of the screen, edge to edge | A thin white line, with a very soft fill down to the break-even line | Ice blue |
| **Depth** (chosen) | The number stands alone in the upper half, with one soft glow. The holdings are a sheet you pull up | A line of dots, one per close, with the last one glowing. Replaced by a rounded line with a glow | Violet blue |

Risk of each: Board can look like a table again. Waterline is the closest to the main reference, so its own identity must
come from the break-even line. Depth shows fewer holdings before you pull.

### Not included

New features, changes in the engine, tax rules, import or privacy rules, and anything on the live site before approval.

### Order

1. Home in the three directions, at 390 and 1440 px. The owner chooses.
2. `DESIGN.md`, then the shared parts.
3. Home, Insights, Plan, Watchlist, then settings, welcome and the other pages. The owner approves after each one.
4. Light theme, and the full check in three languages.

## 2. Map: where everything goes

### Overview → Home and Insights

| Today | New place |
|---|---|
| Value, gain, percentage, "since" | Home, at the top |
| Period menu: since first purchase, 12 months | Home: Max, 1Y. 1W and 1M are new |
| This month, this year, own dates | Calendar icon next to the periods |
| How the percentage of a period is calculated | Tap on the gain |
| What I earned: 6 lines, their parts, tax paid back, total | Insights > Gain. Parts: tap a line |
| Where my money went: own money, Round Up, fees, purchase taxes, total paid | Insights > Paid in |
| What sales brought back, other account costs, paid for what you own | Insights > Paid in, end of the list |
| Value chart | Home |
| Holdings: name, value, gain | Home |
| Holdings: date and tags (Saveback, Gift, Round Up, Check) | Holding page |
| After or before costs | Home, on the right of the title "Holdings" |
| Sold holdings | Home, last row: "Sold" |
| Check, import date, price date, exchange, disclaimer | Grey line at the end |

### Holding → Holding page

| Today | New place |
|---|---|
| Value, gain after costs, percentage | At the top |
| Price chart with average price, purchases and sales | The chart: thin line, average as dotted line, small marks |
| Shares, average price, first purchase, yearly rate | The list |
| How the gain is calculated, before and after costs, dividends | Tap on the gain |
| Price with exchange and time, ISIN, what paid for it, tags | Row "Details" |
| Sold and bought back: real cost, tax cost, each operation | Row "Sold and bought back" |
| Transactions | Row "Transactions" |
| Type a price yourself | In "Details". Opens by itself from the warning about a missing price |
| Alerts and note | Row "Alerts and note" |

### Plan → Plan > Next, and Insights

| Today | New place |
|---|---|
| Next amount, and the field to change it | Plan > Next, tap on the number |
| Amount per fund | Plan > Next, the list |
| Share now, target, and after this amount | Tap on a fund |
| Change my target, add a fund, follow my savings plans, plans that are not monthly | Row "Change my plan" |
| Stocks and funds outside the plan | Row "Not in your plan". Their share is also in Allocation |
| Saveback: this month, total, minimum, month by month, conditions | Insights > Gain > Saveback and gifts |

### Future → Plan > Look ahead

| Today | New place |
|---|---|
| Range in the chosen year, and in today's money | At the top |
| Chart | The chart |
| Per month, and how far ahead | Two small buttons under the chart |
| Add more or less later, returns, inflation | Row "Assumptions" |
| Worth today, added, growth, value, tax, what is left, for 3 returns | The list, for the return you select. All three side by side: one tap deeper |
| If you live from it | Row "If you live from it" |
| How it is calculated, and the tax | Row "How is this calculated?" |

### Tax → Plan > Tax

| Today | New place |
|---|---|
| Year | Small button under the arch, once there is more than one year |
| Exemption: this year, used, carried over, left | At the top, with the arch. Details: tap on it |
| Gains, losses, net, tax due, held back, to pay or claim back | The list |
| The tax office paid me back | Row "The tax office paid me back" |
| Opt-in or opt-out, and the deadline | Row "How the tax is handled" |
| Use your exemption: fields, result per holding, TOB rate, legal note | Row "Sell and buy back", its own page. Fields: row "Assumptions" there. TOB rate: tap on a holding |
| Sold and bought back this year | Same page, below the advice |
| Dividends and interest: gross, tax, net | Insights > Gain > Dividends, and > Interest |
| Yearly summary: print, CSV, sales, shares sold, income | Row "Yearly summary". The page itself stays complete |
| Words: FIFO, TOB, exemption, carry-over, opt-in | Row "What do these words mean?". Exemption and carry-over also behind the info icon |
| Official sources | End of "How the tax is handled" |

### Watchlist → Watchlist

| Today | New place |
|---|---|
| How many need a look | At the top |
| Followed, and what you own | One list: needs a look first, then followed, then owned |
| Follow another one | "+" icon, opens a search sheet |
| Send the rules to the phone | "Send to my phone" at the top of the Watchlist. Before the one-time setup it opens that setup, after it one tap sends. It is gone when there is nothing new to send |
| Messages on your phone: connect, get the messages working, download, copy, what is in the file | Row "Messages on your phone", its own page. Download and copy are behind "Do it by hand". Also a row in Settings |
| One security: price, 90-day high, news, note | Its page |
| Price when added, average, and the day of each price | Behind the line under the price ("Prices") |
| All alert rules | Its page shows the ones that are on, in words. The pencil opens all of them |
| Name, and stop following | Row "Details" on that page |

New here, not in the old app: a chart of the closes of the last 90 days, with the price of the next message as a dotted line. It
uses the same closes and rules as the alerts. The dotted line is left out when it is so far away that the closes would look flat.

### Warnings → one line at the top of Home

Tapping it opens the list. It holds: questions about rows, something that needs a look, a backup that is due, a possible use of
the exemption, a missing price, old prices, a failed price update, a check that does not add up, a savings plan that did
not run, and the opt-out deadline. "3 new transactions added" becomes a short message at the bottom.
Two things keep a full message, because data could be lost: storage that does not work, and the crash screen.

### Questions, settings and welcome

| Today | New place |
|---|---|
| Open questions | The small line on Home, or Settings > "Questions and answers". One question at a time in a sheet. What needs no answer is listed apart |
| Answers given, and undo | The same page, under the questions. It can now also be reached when no question is open |
| Import, with the date of the last one | The top of Settings |
| Sample, backup and restore, language, colours, prices, tax on or off, install, delete, licences, the code | Settings, as one list of rows. Each opens a sheet. `#/settings/backup` and `#/settings/prices` open that sheet at once |
| Hide amounts | Eye icon at the top |
| "Invented sample data" and Close | Small label at the top, and the top of Settings |
| Welcome: open a file, sample, restore, language, privacy | Welcome, redrawn |

Old addresses such as `#/future` and `#/tax` keep working and open the new place.

## 3. Needs the owner's OK

1. Dark as the default, while "Same as my device" stays possible, needs one new allowed value in the saved colour setting,
   and in the backup check. Nothing else in the stored data changes. Old backups keep working.
2. Recharts is removed.
3. `docs/rules.md` is updated where this brief replaces a rule: the chart line, the periods, and the default theme.
