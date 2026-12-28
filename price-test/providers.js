// Shared by the script (run.mjs) and the browser page (index.html).
// Each provider returns one row per security:
//   { isin, ok, source, price, currency, date, from, days, note }
// A missing value stays null. Nothing is ever filled in or estimated.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function getText(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(25000) });
  return { status: res.status, body: await res.text(), headers: res.headers };
}

async function getJson(url, options) {
  const { status, body, headers } = await getText(url, options);
  let json = null;
  try { json = JSON.parse(body); } catch { /* reported below */ }
  if (status !== 200 || json === null) {
    const message = json?.error?.message ?? json?.message ?? json?.error ?? body.slice(0, 160);
    throw new Error(`HTTP ${status}: ${typeof message === 'string' ? message : JSON.stringify(message)}`);
  }
  return { json, headers };
}

const fail = (isin, source, error) => ({
  isin, ok: false, source, price: null, currency: null, date: null, from: null, days: 0,
  note: String(error?.message ?? error),
});

// days: [{ date: 'YYYY-MM-DD', close, low, high }], oldest first
function row(isin, source, currency, days, note = '') {
  const last = days.at(-1);
  if (!last) return fail(isin, source, 'no data returned');
  return {
    isin, ok: true, source, price: last.close, currency, date: last.date,
    from: days[0].date, days: days.length, note, series: days,
  };
}

const each = (list, fn) => Promise.all(list.map(fn));

// German venues, all priced in euros.
export const SPARCERO_VENUES = ['LSSI', 'XHAM', 'TGAT', 'XETR'];

export const providers = {
  sparcero: {
    label: 'Sparcero',
    async prices(list, key) {
      const pairs = list.flatMap((s) => SPARCERO_VENUES.map((v) => `${v}:${s.isin}`)).join(',');
      const { json } = await getJson(
        `https://mifid.sparcero.com/api/1.0/cgi/candles/?pairs=${pairs}&interval=1d&fields=h,l,c&api_key=${key}`);
      const col = (name) => json.fields.indexOf(name);
      return list.flatMap((s) => SPARCERO_VENUES.map((v) => {
        const found = json.series.find((x) => x.isin === s.isin && x.operatingVenue === v && x.currency === 'EUR');
        if (!found) return fail(s.isin, v, 'not traded in EUR here');
        const days = found.candles
          .map((c) => ({
            date: new Date(c[col('t')] * 1000).toISOString().slice(0, 10),
            high: c[col('h')], low: c[col('l')], close: c[col('c')],
          }))
          .filter((d) => d.close !== null);
        return row(s.isin, v, found.currency, days, found.unfinished ? 'today still open' : '');
      }));
    },
  },

  eulerpool: {
    label: 'Eulerpool',
    async prices(list, key) {
      const base = 'https://api.eulerpool.com/api/1/equity/candles/';
      const one = async (isin, id, source) => {
        try {
          const { json } = await getJson(`${base}${encodeURIComponent(id)}?range=max&token=${key}`);
          // Rows marked final=false can be wrong (seen on days when the exchange was closed), so drop them.
          const days = json.filter((d) => d.final !== false)
            .map((d) => ({ date: d.date, high: d.high, low: d.low, close: d.close }));
          return row(isin, source, json.at(-1)?.currency ?? null, days);
        } catch (e) { return fail(isin, source, e); }
      };
      const byIsin = await each(list, (s) => one(s.isin, s.isin, 'by ISIN'));
      const xetra = await each(list.filter((s) => s.xetra), (s) => one(s.isin, `XETR:${s.xetra}`, 'Xetra'));
      return [...byIsin, ...xetra];
    },
    async resultsDates(list, key) {
      return each(list.filter((s) => s.kind === 'stock'), async (s) => {
        try {
          const { json } = await getJson(
            `https://api.eulerpool.com/api/1/calendar/earnings-by-symbol/${s.isin}?token=${key}`);
          const items = Array.isArray(json) ? json : json.earnings ?? json.data ?? [];
          const today = new Date().toISOString().slice(0, 10);
          const dates = items.map((x) => String(x.date ?? x.reportDate ?? '').slice(0, 10)).filter((d) => d >= today).sort();
          return { isin: s.isin, date: dates[0] ?? null, note: dates[0] ? '' : `no future date (${items.length} rows)` };
        } catch (e) { return { isin: s.isin, date: null, note: e.message }; }
      });
    },
  },

  twelvedata: {
    label: 'Twelve Data',
    // Free plan: 8 credits a minute, so the last two wait for the next minute.
    async prices(list, key) {
      const out = [];
      for (let i = 0; i < list.length; i += 8) {
        if (i > 0) await sleep(61000);
        out.push(...await each(list.slice(i, i + 8), async (s) => {
          const id = s.us ? `symbol=${s.us}` : `symbol=${s.xetra}&mic_code=XETR`;
          const source = s.us ? 'US' : 'Xetra';
          try {
            const { json } = await getJson(
              `https://api.twelvedata.com/time_series?${id}&interval=1day&outputsize=5000&apikey=${key}`);
            if (json.status === 'error') throw new Error(`${json.code}: ${json.message}`);
            const days = json.values
              .map((d) => ({ date: d.datetime, high: +d.high, low: +d.low, close: +d.close })).reverse();
            return row(s.isin, source, json.meta.currency, days);
          } catch (e) { return fail(s.isin, source, e); }
        }));
      }
      return out;
    },
  },

  alphavantage: {
    label: 'Alpha Vantage',
    // Free plan: 25 requests a day, about one a second.
    async prices(list, key) {
      const out = [];
      for (const s of list) {
        const symbol = s.us ?? `${s.xetra}.DEX`;
        try {
          const { json } = await getJson(
            `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${symbol}&apikey=${key}`);
          const series = json['Time Series (Daily)'];
          if (!series) throw new Error(Object.values(json)[0] ?? 'empty answer');
          const days = Object.entries(series)
            .map(([date, d]) => ({ date, high: +d['2. high'], low: +d['3. low'], close: +d['4. close'] }))
            .sort((a, b) => a.date.localeCompare(b.date));
          out.push(row(s.isin, symbol, null, days, 'currency not given in the answer'));
        } catch (e) { out.push(fail(s.isin, symbol, e)); }
        await sleep(1300);
      }
      return out;
    },
    async resultsDates(list, key) {
      const { body } = await getText(
        `https://www.alphavantage.co/query?function=EARNINGS_CALENDAR&horizon=3month&apikey=${key}`);
      if (!body.startsWith('symbol,')) {
        return list.filter((s) => s.kind === 'stock').map((s) => ({ isin: s.isin, date: null, note: body.slice(0, 160) }));
      }
      // Columns: symbol,name,reportDate,... The name may hold a comma, so find the first date.
      const lines = body.split(/\r?\n/);
      return list.filter((s) => s.kind === 'stock').map((s) => {
        const line = s.us && lines.find((l) => l.startsWith(`${s.us},`));
        return {
          isin: s.isin, date: line?.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? null,
          note: s.us ? (line ? '' : 'not in calendar') : 'no US listing',
        };
      });
    },
  },

  eodhd: {
    label: 'EODHD',
    async prices(list, key) {
      return each(list, async (s) => {
        const symbol = s.us ? `${s.us}.US` : `${s.xetra}.XETRA`;
        try {
          const { json } = await getJson(`https://eodhd.com/api/eod/${symbol}?fmt=json&api_token=${key}`);
          return row(s.isin, symbol, null, json, 'currency not given in the answer');
        } catch (e) { return fail(s.isin, symbol, e); }
      });
    },
  },
};

// Requests that prove browser access without your own key.
// "demo" keys are published by the providers for this purpose.
export const accessChecks = [
  { id: 'sparcero', label: 'Sparcero', url: 'https://mifid.sparcero.com/api/1.0/cgi/last-prices/?isins=DE0007164600&api_key=test', real: false },
  { id: 'eulerpool', label: 'Eulerpool', url: 'https://api.eulerpool.com/api/1/equity/candles/DE0007164600', real: false },
  { id: 'twelvedata', label: 'Twelve Data', url: 'https://api.twelvedata.com/time_series?symbol=AAPL&interval=1day&outputsize=1&apikey=demo', real: true },
  { id: 'alphavantage', label: 'Alpha Vantage', url: 'https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=IBM&apikey=demo', real: true },
  { id: 'eodhd', label: 'EODHD', url: 'https://eodhd.com/api/eod/AAPL.US?fmt=json&from=2026-12-22&api_token=demo', real: true },
];

export function redact(text, keys) {
  return Object.values(keys).filter(Boolean).reduce((t, k) => t.replaceAll(k, '[key]'), String(text));
}
