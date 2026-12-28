# Price test results (28 December 2026)

Tested with 12 securities: 4 European ETFs and 8 stocks. The list itself is private.

| Provider (free plan) | Browser access | Coverage | Notes |
|---|---|---|---|
| Sparcero | Blocked (no CORS header, also with a valid key) | 12/12 in EUR | 50,000 requests a day. History from September 2025. Free redistribution allowed with the credit "Market data by Sparcero". Prices not adjusted for splits. |
| Eulerpool | Works | 12/12, results dates 8/8 stocks | Closes match Xetra (median difference 0 to 0.09%). Ignore rows with `final: false`: they were up to 5% wrong. ETF by ISIN may return pence (GBX), so ask for the exchange explicitly. Free plan: 100 a day; personal use only. |
| Twelve Data | Works | 6/12, US listings only | European listings need the Grow plan. |
| Alpha Vantage | Works (demo key) | Not tested | 25 requests a day, last 100 days only. |
| EODHD | Blocked (demo key) | Not tested | 20 requests a day. |

Exchange choice at Sparcero: Tradegate (`TGAT`) had every security, weekdays only, and every real
purchase price fell inside that day's range. Lang & Schwarz (`LSSI`) also trades at weekends but had gaps for one ETF.

Size of publishing all Tradegate prices as static files: 7,512 securities, 67 KB for one day,
about 76 requests and 10 MB for the full history (both compressed, history estimated from 100 securities).
