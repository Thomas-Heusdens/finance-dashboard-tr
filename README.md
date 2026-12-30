# Finance dashboard for Trade Republic users

See what your investments have really done since your first purchase, after every cost. The app reads the CSV file you
export from Trade Republic, on your own device. In English, French and Dutch, for phone and computer.

**Open the app: https://thomas-heusdens.github.io/finance-dashboard-tr/** (try it with the sample data first)

Independent project, not affiliated with Trade Republic. Not financial advice.

| Home | Insights | Plan | Watchlist |
|---|---|---|---|
| ![Home: total value, gain since the first purchase and a chart](docs/home.png) | ![Insights: a bar with what brought money in and what cost money](docs/insights.png) | ![Plan: the next amount divided over three funds](docs/plan.png) | ![Watchlist: how close each price is to a message](docs/watchlist.png) |

![On a computer: the list of holdings stays next to the page of one fund](docs/computer.png)

*Invented sample data. There is a light theme too.*

## Start in three steps

1. Export all your transactions from Trade Republic as a CSV file.
2. Open the app and tap **Open my CSV file**.
3. If something is unclear in the file, the app asks you a simple question. It never guesses.

To keep it on your phone: open the menu of your browser and choose **Install app** or **Add to home screen**. It then also
works offline. To update later, export a new file and add it in **Settings**. Files can overlap: nothing counts twice.

## What it shows

- **Home:** what your investments are worth, your gain after fees and taxes, a chart you can drag, and each investment. Every total
  shows how it was calculated.
- **Insights:** where your gain came from and what it cost, what you paid in, how it is divided, and a Saveback tracker.
- **Plan:** your savings plans, read from the file, with how to divide your next amount to get closer to your own target.
  - *Look ahead:* a range of what your investments could be worth later. Never a promise.
  - *Tax:* an estimate of the Belgian capital gains tax, and a yearly summary. You can switch it off.
- **Watchlist:** what you are waiting for, with your notes, and how close each price is to a message. If you want, that message comes on
  your phone: after a big drop, at a price you choose or before results. See the [setup guide](alerts/README.md).

## Your data

- Your file never leaves your device. There is no account, no tracking and no server.
- Names, IBANs and payment references are dropped before anything is saved.
- Prices are downloaded in files that each hold many securities, so nobody can see from the download which ones you own.
- **One exception, only if you set it up:** when you tap the button, the app puts your watchlist in your own private GitHub repo.
  Alerts then reach your phone through [ntfy](https://ntfy.sh), which can read them. The [guide](alerts/README.md) explains this.

**Make a backup.** Your targets, notes and choices exist only in your browser. **Settings > Backup** saves everything in one
file, and puts it back on a new phone. Keep that file private: it holds your transactions.

What the app can't protect you from: somebody who can unlock your device, and browser add-ons or security programs that can
read the pages you visit.

## Good to know

- Prices come from Tradegate, about once an hour on trading days and at least 15 minutes late. There is no history before September 2025.
- How Round Up, stock splits and bonds look in the CSV file is not known yet, so the app asks when it sees something new.
- The tax pages are an estimate, not tax advice. Rates and sources are in [docs/rules.md](docs/rules.md).
- **Found a mistake?** [Open an issue](https://github.com/Thomas-Heusdens/finance-dashboard-tr/issues). Issues are public: never
  attach your CSV file, a backup or a screenshot with your own amounts.

## For developers

Needs Node 24 or newer.

```
npm install
npm test
npm run dev
npm run report -- tests/sample.csv --prices tests/sample-prices.json --answers tests/sample-answers.json --day 2026-12-28
```

`npm run dev` opens the app at http://localhost:5173. `tests/sample.csv` is invented. Never commit a real export or a backup:
a check blocks this before every commit.

The price job runs on GitHub every hour on trading days (`.github/workflows/publish.yml`) and needs a `SPARCERO_KEY`. Without it the sample still
works, and prices can be typed by hand.

- [Plan, milestones and choices](PLAN.md)
- [Money, tax and privacy rules](docs/rules.md)
- [Design: colours, charts and components](DESIGN.md)

## Licence

[MIT](LICENSE). Market data by Sparcero. Names of securities from [ESMA's public register](https://registers.esma.europa.eu/).
The licences of the libraries and the font are [published with the app](https://thomas-heusdens.github.io/finance-dashboard-tr/licences/code.txt).
