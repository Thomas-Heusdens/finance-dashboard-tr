# Finance dashboard for Trade Republic users

A private dashboard that reads your Trade Republic CSV export on your own device and shows how your money has really
done since your first purchase. In English, French and Dutch, for phone and computer. Still in development.

**App:** https://thomas-heusdens.github.io/finance-dashboard-tr/ (try it with the sample data first)

- It also helps you divide your monthly savings, follows your Saveback, estimates the Belgian capital gains tax,
  and shows a range of what your investments could be worth later.
- It keeps a watchlist with your notes, and can send a message to your phone after a big drop, at a price you set or
  before results. See the [setup guide](alerts/README.md).
- Your file never leaves your device. There is no account, no tracking and no server.
- If you want, the app can put your watchlist in your own private GitHub repo when you tap a button. Nothing else is sent.
- Names, IBANs and payment references are dropped before anything is saved.
- Prices are updated once per trading day. The app downloads them in files that each hold many securities, so nobody
  can see from the download which ones you own.

- [Plan and milestones](PLAN.md)
- [Money, tax and privacy rules](docs/rules.md)

## For developers

Needs Node 24 or newer.

```
npm install
npm test
npm run dev
npm run report -- tests/sample.csv --prices tests/sample-prices.json --answers tests/sample-answers.json --day 2026-12-28
```

`tests/sample.csv` is invented. Never commit a real export.

`npm run dev` opens the app at http://localhost:5173. The daily price job needs a `SPARCERO_KEY` and runs on GitHub
(`.github/workflows/publish.yml`). Without it the sample still works, and prices can be typed by hand.

Independent project, not affiliated with Trade Republic. Not financial advice.
Market data by Sparcero. Names of securities from [ESMA's public register](https://registers.esma.europa.eu/).
