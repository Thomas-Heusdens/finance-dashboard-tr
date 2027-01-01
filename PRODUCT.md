# Product

What the product is and must keep doing. The money, tax and privacy rules are in [docs/rules.md](docs/rules.md) and win over this file.

## Platform

web

## Users

- First: the owner, who invests through Trade Republic in Belgium and opens the app on a phone in the evening.
- Also: anyone with a Trade Republic account. The app is public and open source. The tax pages are for Belgium only and can be switched off.
- A short history must work well: a few weeks, a handful of holdings.

## Product Purpose

Shows what your investments have really done since your first purchase, after every fee and tax.
Success: you open it and know in three seconds how your money is doing.

## Positioning

It reads the broker's own export on the device, so every number is after all costs, can be explained, and never leaves the phone.

## Operating Context

- An installed app (PWA) on a phone, also offline. A computer is the second place.
- The user exports a CSV from Trade Republic now and then. Prices come about once an hour on trading days.
- Alerts are sent by a separate job in the user's own private GitHub repo.
- Once a year: the yearly summary, for the tax return.

## Capabilities and Constraints

- Total value and gain, per holding and per period. Every total can explain how it was calculated.
- Allocation, own money, fees, each kind of tax, Saveback, Round Up, dividends, interest.
- Monthly plan, look ahead, tax year, exemption advice, sell and buy back, yearly summary.
- Watchlist, notes, alert rules, sending the rules to the user's alerts repo.
- Import, questions about unclear rows, backup and restore, typed prices, hiding amounts.
- English, French and Dutch, with Belgian numbers and dates.
- No backend, login, analytics or third-party scripts. A strict Content Security Policy. The app may not ask any server for one security, so logos can't be downloaded.
- A missing number is shown as "not available", with the reason. Nothing is ever invented.
- Prices are one close per trading day, plus the latest price of today. There is no line within one day.

## Brand Commitments

- The name stays "Finance dashboard". The icon was redesigned on 30 December 2026.
- No Trade Republic logo, icons or font, and no copied screens.
- "Market data by Sparcero" wherever prices appear.
- "Independent project, not affiliated with Trade Republic. Not financial advice."

## Evidence on Hand

- `tests/sample.csv` and its price file: invented, and the only data allowed in tests, screenshots and docs.
- No users, reviews or ratings to quote. Never make any up.

## Product Principles

1. One question per screen. Details are one tap deeper.
2. After costs is the truth. Before costs is a choice.
3. Never invent a number, and never draw a value that did not exist.
4. Calm: something to look at, never "buy now".
5. What you own stays on your device.

## Accessibility & Inclusion

- Gain and loss always have a sign, never only a colour.
- Touch areas of at least 44 px, readable text, keyboard use on a computer, and the reduced motion setting is respected.
