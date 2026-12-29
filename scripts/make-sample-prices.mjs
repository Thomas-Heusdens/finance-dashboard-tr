// Writes tests/sample-prices.json: INVENTED daily prices for the invented sample.
// They pass through the prices of the sample's own orders, with small random steps in between (fixed seed).
import { readFileSync, writeFileSync } from 'node:fs';
import Papa from 'papaparse';

const DAY = 86_400_000;
const LAST = { IE00BK5BQT80: 171.2, IE00B5BMR087: 746.98, DE0007164600: 189.7, US0378331005: 320.7, FR0000121014: 371.5, NL0010273215: 1277 };
const LAST_DAY = '2026-12-23';
// Followed in the sample, never bought. Points of an invented course.
const WATCHED = { US5949181045: { '2026-08-03': 401.2, '2026-11-10': 447.6, '2026-12-23': 352.4 }, US1912161007: { '2026-08-03': 57.3, '2026-10-05': 61.8, '2026-12-23': 60.15 } };
let seed = 20261228;
const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 - 0.5; };

const { data } = Papa.parse(readFileSync('tests/sample.csv', 'utf8'), { header: true, skipEmptyLines: true });
const file = {};
for (const [isin, last] of [...Object.entries(LAST), ...Object.entries(WATCHED).map(([k, v]) => [k, v[LAST_DAY]])]) {
  const known = new Map(WATCHED[isin] ? Object.entries(WATCHED[isin]) : data.filter((r) => r.symbol === isin && r.category === 'TRADING').map((r) => [r.date, Number(r.price)]));
  known.set(LAST_DAY, last);
  const points = [...known].filter(([d]) => d <= LAST_DAY).sort(([a], [b]) => a.localeCompare(b));
  const closes = {};
  points.slice(0, -1).forEach(([from, start], i) => {
    const [to, end] = points[i + 1];
    const days = [];
    for (let t = Date.parse(from); t < Date.parse(to); t += DAY) if (![0, 6].includes(new Date(t).getUTCDay()) || t === Date.parse(from)) days.push(t);
    const walk = [0];
    for (let n = 1; n <= days.length; n += 1) walk.push(walk[n - 1] + random() * 0.028);
    days.forEach((t, n) => {
      const part = n / days.length;
      const noise = walk[n] - part * walk[days.length];
      closes[new Date(t).toISOString().slice(0, 10)] = (n === 0 ? start : start * (end / start) ** part * Math.exp(noise)).toFixed(2);
    });
  });
  closes[LAST_DAY] = String(last);
  file[isin] = { exchange: 'SAMPLE', closes };
}
writeFileSync('tests/sample-prices.json', `${JSON.stringify(file)}\n`);
