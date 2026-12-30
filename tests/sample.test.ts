import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { snapshot } from '../src/engine/snapshot.ts';
import type { Maybe } from '../src/engine/types.ts';
import { buildLedger } from '../src/import/ledger.ts';
import { parseExport } from '../src/import/parse.ts';
import { priceBook, priceFileSchema } from '../src/prices/book.ts';
import { belgium } from '../src/tax/be/index.ts';

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const two = (m: Maybe) => (m.ok ? m.value.toFixed(2) : m.reason);

// The expected values were worked out by a separate script that shares no code with the engine.
it('gives the independently calculated totals for the invented sample', () => {
  const book = priceBook(priceFileSchema.parse(JSON.parse(read('sample-prices.json'))));
  const s = snapshot(buildLedger(parseExport(read('sample.csv')), JSON.parse(read('sample-answers.json'))), book, '2026-12-28', belgium(book));
  const t = s.totals;
  expect(s.attention).toEqual([]);
  expect(s.reconciliation.status).toBe('ok');
  expect({
    cash: t.cash.toFixed(2), value: two(t.portfolioValue), purchases: t.purchases.toFixed(2), proceeds: t.proceeds.toFixed(2),
    market: two(t.marketGain), gifts: t.gifts.toFixed(2), own: t.ownMoney.toFixed(2), rebought: t.rebought.toFixed(2),
    fees: t.orderFees.toFixed(2), taxes: t.allTaxes.toFixed(2), purchaseTaxes: t.purchaseTaxes.toFixed(2),
    paid: t.totalPaid.toFixed(2), gain: two(t.totalGain), card: t.otherAccountCosts.toFixed(2),
    realCost: s.holdings.find((h) => h.isin === 'IE00BK5BQT80')?.realCost.toFixed(2),
  }).toEqual({
    cash: '1466.31', value: '1348.50', purchases: '2345.41', proceeds: '1042.16', market: '45.25', gifts: '21.45', own: '1879.28',
    rebought: '444.68', fees: '6.00', taxes: '26.25', purchaseTaxes: '7.14', paid: '1892.42', gain: '44.71', card: '5.00', realCost: '407.04',
  });
});
