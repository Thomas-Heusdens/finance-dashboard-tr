# Finance dashboard for Trade Republic users

A private dashboard that reads your Trade Republic CSV export on your own device and shows how your money has really
done since your first purchase. In development: there is no app to install yet.

- [Plan and milestones](PLAN.md)
- [Money, tax and privacy rules](docs/rules.md)

## For developers

Needs Node 24 or newer.

```
npm install
npm test
npm run report -- tests/sample.csv --prices tests/sample-prices.json --answers tests/sample-answers.json --day 2026-12-28
```

`tests/sample.csv` is invented. Never commit a real export.

Independent project, not affiliated with Trade Republic. Not financial advice.
Market data by Sparcero.
