# Price alerts on your phone

A small job for the [finance dashboard](https://github.com/Thomas-Heusdens/finance-dashboard-tr). Every morning GitHub reads
`watchlist.json`, checks your rules against the last closing prices, and sends a message to your phone when one is met.

You need a free GitHub account and an Android phone or iPhone. Setting it up takes four steps, once.

> Your own copy must be **private**: it holds your notes and rules.

## 1. The app on your phone

1. Install **ntfy** from [Google Play](https://play.google.com/store/apps/details?id=io.heckel.ntfy) or the
   [App Store](https://apps.apple.com/app/ntfy/id1625396347). No account is needed.
2. Open the finance dashboard, go to **Watchlist** and tap **Send to my phone**. Then tap **First: get the messages working** and
   **Make a channel name**.
3. Tap **Copy the name**. In ntfy, tap **+**, paste the name and tap **Subscribe**. On Android the button
   **Follow it in ntfy** does this for you.

Keep the name for step 3. It works like a password: anyone who knows it can read your messages. Never share it.

## 2. Your private repo

1. Open [this page](https://github.com/Thomas-Heusdens/finance-dashboard-alerts/generate) to make your own copy. Sign in if GitHub asks.
2. Type a name, for example `my-alerts`.
3. Choose **Private**. Then click **Create repository**.

## 3. The channel name, as a secret

1. In your new repo, click **Settings**, then **Secrets and variables**, then **Actions**.
2. Click **New repository secret**.
3. Name: `NTFY_TOPIC`. Secret: the channel name you copied. Click **Add secret**.

Now test it: click **Actions**, then **Alerts** on the left, then **Run workflow**, and the green **Run workflow** button.
Within about a minute, your phone shows "The alerts work".

## 4. Your rules

1. In the dashboard, open **Watchlist** and tap **Send to my phone**. Then tap **Do it by hand** and **Download watchlist.json**.
2. In your repo, click **Add file**, then **Upload files**, choose the file and click **Commit changes**.

Or let the app do this: tap **Set up one-tap sending** on the same page and follow the steps there, once. After that, one tap on
**Send to my phone** sends your new rules.

You get a message that the new list arrived. By hand, repeat step 4 each time the dashboard says that your rules changed.
If your phone names the second download `watchlist (1).json`, that is fine: the job uses the newest one.

## Good to know

- **When:** every morning at about 7 (winter) or 8 (summer) Belgian time, with the closing prices of the evening before.
  GitHub can start it later when it is busy.
- **Prices:** closing prices in euros from Tradegate, from the dashboard's own site. Market data by Sparcero. Small
  differences with Trade Republic are normal.
- **Once:** an alert comes once. It can come again after the price recovers by 2% and falls again. What was sent is
  kept in `state.json`.
- **Dates:** results give a message 3 days before and on the day. A reminder comes on its day.
- **If it breaks:** after 3 failing days in a row you get a message. GitHub also sends an email when a run fails.
- **Stock splits** look like a big drop. The message says so when a price falls very suddenly.
- **Cost:** a run takes about a minute. Private repos on a free GitHub account include far more than that each month.

## Privacy

- `watchlist.json` holds names, your notes, your rules and trigger prices. Never quantities, amounts or your CSV.
  A trigger price based on your average price does say something about that average.
- The job downloads price files that each hold many securities, so the request does not show which ones you follow.
- Messages go through [ntfy.sh](https://docs.ntfy.sh/privacy/). They are encrypted on the way, but not end to end, and stay on
  that server for about 12 hours. Leave private things out of your notes.

Independent project, not affiliated with Trade Republic. Not financial advice.
