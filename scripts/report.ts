// Readable report in the terminal:
//   npm run report -- tests/sample.csv --prices tests/sample-prices.json --answers tests/sample-answers.json
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { snapshot } from '../src/engine/snapshot.ts';
import type { Answers, Maybe } from '../src/engine/types.ts';
import { buildLedger } from '../src/import/ledger.ts';
import { mergeExports, parseExport } from '../src/import/parse.ts';
import type { Decimal } from '../src/money.ts';
import { noPrices, priceBook, priceFileSchema } from '../src/prices/book.ts';
import { belgium } from '../src/tax/be/index.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { prices: { type: 'string' }, answers: { type: 'string' }, day: { type: 'string' } },
});
if (positionals.length === 0) {
  console.error('Give a CSV file, for example: npm run report -- tests/sample.csv');
  process.exit(1);
}
const json = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const prices = values.prices ? priceBook(priceFileSchema.parse(json(values.prices))) : noPrices;
const answers = (values.answers ? json(values.answers) : {}) as Answers;
const imported = mergeExports(...positionals.map((p) => parseExport(readFileSync(p, 'utf8'))));
const ledger = buildLedger(imported, answers);
const s = snapshot(ledger, prices, values.day ?? new Date().toISOString().slice(0, 10), belgium(prices));

const number = new Intl.NumberFormat('nl-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const euro = (d: Decimal) => number.format(d.toFixed(2) as `${number}`);
const signed = (d: Decimal) => {
  const rounded = d.toDecimalPlaces(2);
  return rounded.isZero() ? euro(rounded.abs()) : (rounded.gt(0) ? '+' : '') + euro(rounded);
};
const show = (m: Maybe, f: (d: Decimal) => string = euro) => (m.ok ? f(m.value) : `not available (${m.reason})`);
const pct = (d: Decimal) => `${signed(d.times(100))} %`;
const line = (label: string, value: string) => console.log(`  ${label.padEnd(38)}${value.padStart(14)}`);
const title = (t: string) => console.log(`\n${t}`);
const t = s.totals;

console.log(`Report on ${s.day}: ${ledger.txs.length} transactions, ${imported.duplicates} duplicates skipped`);
title('WHERE MY MONEY WENT');
line('Own money invested', euro(t.ownMoney));
line('  of which Round Up', euro(t.roundUp));
line('Order fees', euro(t.orderFees));
line('Purchase taxes', euro(t.purchaseTaxes));
line('Total paid for investments', euro(t.totalPaid));
line('Other account costs', euro(t.otherAccountCosts));
title('WHAT I EARNED');
line('Portfolio value', show(t.portfolioValue));
line('Market gain', show(t.marketGain, signed));
line('Saveback', euro(t.saveback));
line('Other gifts', euro(t.otherGifts));
line('Dividends', euro(t.dividends));
line('Cash interest', euro(t.interest));
for (const [kind, amount] of Object.entries(t.taxes)) if (amount) line(`Tax: ${kind}`, euro(amount.neg()));
line('Order fees', euro(t.orderFees.neg()));
line('TOTAL GAIN, after costs', show(t.totalGain, signed));
line('  as % of total paid', show(t.totalGainPct, pct));
line('Total gain, before costs', show(t.gainBeforeCosts, signed));
title('CASH');
line('Deposits', euro(t.deposits));
line('Withdrawals', euro(t.withdrawals));
line('Cash balance', euro(t.cash));
title('HOLDINGS');
for (const h of s.holdings) {
  console.log(`  ${h.name}${h.closed ? '  [closed]' : ''}${h.uncertain ? '  [needs attention]' : ''}  since ${h.firstPurchase}`);
  line('    Paid, before costs', euro(h.purchaseBase));
  line('    Value', show(h.value));
  line('    Gain before costs', `${show(h.gainBeforeCosts, signed)}  ${h.gainBeforeCostsPct.ok ? pct(h.gainBeforeCostsPct.value) : ''}`);
  line('    Gain after costs', `${show(h.gainAfterCosts, signed)}  ${h.gainAfterCostsPct.ok ? pct(h.gainAfterCostsPct.value) : ''}`);
}
if (s.rebuys.length) title('SELL AND REBUY');
for (const r of s.rebuys) {
  line('Taxable gain realised', show(r.taxableGain));
  line('Costs of the operation', euro(r.costs));
  line('Potential tax avoided', show(r.potentialTaxAvoided));
  line('Net benefit', show(r.netBenefit, signed));
}
title('CHECK');
const r = s.reconciliation;
console.log(r.status === 'not-possible' ? `  Could not run: ${r.reason}` : `  ${r.status === 'ok' ? 'Everything adds up' : 'WARNING: does not add up'} (difference ${r.difference.toFixed(2)})`);
title(`NEEDS YOUR ATTENTION: ${s.attention.length}`);
for (const a of s.attention) console.log(`  ${a.code} ${JSON.stringify(a.detail)}${a.options.length ? ` -> ${a.options.length} possible answers` : ''}`);
console.log('\nEstimate only, not tax advice. Not financial advice.');
