// Stops personal data and keys from reaching the public repo.
// Runs before every commit on the staged files. With --all it checks every tracked file.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import Papa from 'papaparse';

const all = process.argv.includes('--all');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64e6 });
const files = git(...(all ? ['ls-files', '-z'] : ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']))
  .split('\0').filter(Boolean);

const forbiddenPath = (f) =>
  /(^|\/)private\//i.test(f) || /(^|\/)\.env/i.test(f) || /backup[^/]*\.json$/i.test(f)
  || (/(^|\/)(watchlist[^/]*|state)\.json$/i.test(f) && f !== 'alerts/watchlist.json')
  || (/\.csv$/i.test(f) && !/(^|\/)sample\.csv$/.test(f));

// A real IBAN passes the mod-97 check. Invented ones with wrong check digits are allowed.
function isRealIban(text) {
  const s = text.replace(/\s/g, '');
  if (s.length < 15 || s.length > 34) return false;
  const digits = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => c.charCodeAt(0) - 55);
  let rest = 0;
  for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

const keyPatterns = [
  /eu_prod_[0-9]+_[0-9a-f]{8,}/,
  /gh[pousr]_[A-Za-z0-9]{30,}/, /github_pat_[A-Za-z0-9_]{30,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(?:api[_-]?key|token|secret|password)["']?\s*[:=]\s*["'][A-Za-z0-9_\-.]{16,}["']/i,
];

// On the owner's computer, also compare with the real private values.
const secrets = new Map();
if (existsSync('private/keys.json')) {
  for (const [name, key] of Object.entries(JSON.parse(readFileSync('private/keys.json', 'utf8')))) {
    if (key) secrets.set(key, `your ${name} key`);
  }
}
if (existsSync('private/export.csv')) {
  const { data } = Papa.parse(readFileSync('private/export.csv', 'utf8').replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: true });
  for (const r of data) {
    for (const [column, label] of [['transaction_id', 'a transaction id'], ['counterparty_name', 'a counterparty name'],
      ['counterparty_iban', 'an IBAN'], ['payment_reference', 'a payment reference'], ['shares', 'a share quantity']]) {
      const v = r[column]?.trim();
      if (v && v.length >= 6) secrets.set(v, `${label} from your export`);
    }
  }
}

const problems = [];
for (const file of files) {
  if (forbiddenPath(file)) { problems.push(`${file}: this kind of file must stay private`); continue; }
  const text = git('show', `:${file}`);
  if (file === 'alerts/watchlist.json' && JSON.parse(text).items.length > 0) problems.push(`${file}: the public example must stay empty`);
  for (const m of text.matchAll(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g)) {
    if (isRealIban(m[0])) problems.push(`${file}: contains an IBAN`);
  }
  if (keyPatterns.some((p) => p.test(text))) problems.push(`${file}: looks like it contains a key`);
  for (const [value, label] of secrets) if (text.includes(value)) problems.push(`${file}: contains ${label}`);
}

if (problems.length) {
  console.error(`\nCommit blocked to protect your data:\n  - ${[...new Set(problems)].join('\n  - ')}\n`);
  process.exit(1);
}
console.log(`Privacy check passed (${files.length} files).`);
