// Runs every morning on GitHub, in your own private repo:
//   NTFY_TOPIC=... node src/run.ts [--test] [--confirm]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { runJob } from './job.ts';
import type { Message } from './message.ts';

const PRICES = process.env.PRICES_URL ?? 'https://thomas-heusdens.github.io/finance-dashboard-tr/prices';
const NTFY = process.env.NTFY_URL ?? 'https://ntfy.sh';
const topic = process.env.NTFY_TOPIC?.trim() ?? '';
const watchlist = readFileSync('watchlist.json', 'utf8');
const test = process.argv.includes('--test');
// A fresh copy has no channel name and no rules yet: nothing to do, and nothing went wrong.
if (!topic && !test && /"items":\s*\[\s*\]/.test(watchlist)) {
  console.log('Not set up yet. Follow the README.');
  process.exit(0);
}
// Anyone who knows the name can read the messages, so a short one is refused.
if (!/^[-_A-Za-z0-9]{20,64}$/.test(topic)) throw new Error('NTFY_TOPIC is missing or too short. Add it as a secret: at least 20 letters and digits.');

async function request(url: string, options: RequestInit, what: string): Promise<Response> {
  for (let attempt = 1; ; attempt += 1) {
    let problem: string;
    try {
      const r = await fetch(url, { ...options, signal: AbortSignal.timeout(30_000) });
      if (r.ok) return r;
      problem = `HTTP ${r.status}`;
    } catch (e) { problem = e instanceof Error ? e.name : 'network error'; }
    if (attempt === 3) throw new Error(`${what}: ${problem}`);
    await new Promise((done) => { setTimeout(done, attempt * 5000); });
  }
}

const { state, ok } = await runJob({
  watchlist,
  state: existsSync('state.json') ? readFileSync('state.json', 'utf8') : null,
  today: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Brussels' }).format(new Date()),
  test,
  confirm: process.argv.includes('--confirm'),
  getJson: async (file) => (await request(`${PRICES}/${file}`, {}, file)).json(),
  // The topic goes in the message itself, not in the address, so it can't end up in a log.
  send: async (m: Message) => { await request(NTFY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic, ...m }) }, 'ntfy'); },
  log: (line) => console.log(line),
});
writeFileSync('state.json', `${JSON.stringify(state, null, 2)}\n`);
if (!ok) process.exitCode = 1;
