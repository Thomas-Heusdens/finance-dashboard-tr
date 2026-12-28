import Papa from 'papaparse';
import { snapshot } from '../../engine/snapshot.ts';
import type { Ledger, PriceLookup } from '../../engine/types.ts';
import { dec, sum } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import { advise } from '../../tax/be/advisor.ts';
import { FIRST_YEAR } from '../../tax/be/config.ts';
import type { Belgium } from '../../tax/be/index.ts';
import { incomeOf, taxYear, yearOf } from '../../tax/be/year.ts';
import type { TaxYear } from '../../tax/be/year.ts';
import type { Choices } from './db.ts';

/** Trade Republic's price of a normal order, 1 euro in December 2026. The user can change it. */
export const ORDER_FEE = '1';

/** Opt-in unless the user said otherwise. A choice stays until it is changed (circular 2026/C/94). */
export function taxStatus(choices: Choices, year: number): 'in' | 'out' {
  for (let y = year; y >= FIRST_YEAR; y -= 1) { const s = choices.taxStatus?.[y]; if (s) return s; }
  return 'in';
}

/** Everything the tax page shows for one year. The advisor only exists for the running year. */
export function taxPage(ledger: Ledger, prices: PriceLookup, today: string, tax: Belgium, choices: Choices, year: number, wanted: Decimal | null = null) {
  const s = snapshot(ledger, prices, today, tax);
  const current = yearOf(today);
  const first = Math.min(...ledger.txs.map((t) => yearOf(t.date)), current);
  const data = taxYear(tax, s, ledger, year);
  const status = taxStatus(choices, year);
  const spread = choices.spread ? dec(choices.spread).div(100) : dec(0);
  const sold = new Set(data.sales.map((x) => x.sale.sell.id));
  const rebuys = s.rebuys.filter((r) => sold.has(r.rebuy.sellId));
  const total = (values: (typeof rebuys)[number]['netBenefit'][]) => values.find((v) => !v.ok) ?? { ok: true as const, value: sum(values.flatMap((v) => (v.ok ? [v.value] : []))) };
  return {
    year, current, data, status, years: Array.from({ length: current - first + 1 }, (_, i) => current - i),
    refund: ledger.refunds.find((r) => r.year === year) ?? null,
    unexplained: data.sales.some((x) => tax.splitTradeTax(x.sale.sell, x.sale).some((p) => p.kind === 'unexplained')),
    advice: year === current
      ? advise(tax, s, ledger, data, { gain: wanted, fee: dec(choices.fee ?? ORDER_FEE), spread, tob: choices.tob ?? {}, optIn: status === 'in' }) : null,
    rebuys: rebuys.length === 0 ? null : {
      avoided: total(rebuys.map((r) => r.potentialTaxAvoided)), costs: sum(rebuys.map((r) => r.costs)), net: total(rebuys.map((r) => r.netBenefit)),
    },
    /** November and December: time to look at the exemption and at the choice for next year. */
    late: year === current && Number(today.slice(5, 7)) >= 11,
  };
}
export type TaxPage = ReturnType<typeof taxPage>;

/** Text that a spreadsheet would run as a formula gets a quote in front. */
const safe = (text: string) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);

/** The yearly summary as a CSV that a Belgian spreadsheet opens directly: semicolons and decimal commas. */
export function summaryCsv(data: TaxYear, t: (key: string) => string): string {
  const money = (d: Decimal) => d.toFixed(2).replace('.', ',');
  const head = ['type', 'date', 'name', 'isin', 'shares', 'bought', 'proceeds', 'cost', 'gain', 'taxHeld', 'gross', 'net'].map((k) => t(`summary.csv.${k}`));
  const rows = data.sales.map((x) => [
    t('tx.sell'), x.sale.sell.date, safe(x.sale.sell.name), x.sale.sell.isin, x.sale.sell.shares.toFixed().replace('.', ','),
    [...new Set([x.lots?.[0]?.date, x.lots?.at(-1)?.date])].filter(Boolean).join(' - '), money(x.sale.sell.amount),
    x.cost.ok ? money(x.cost.value) : t('notAvailable'), x.gain.ok ? money(x.gain.value) : t('notAvailable'), money(x.withheld), '', '',
  ]);
  for (const d of [...data.dividends, ...data.interest]) {
    const { gross, tax, net } = incomeOf([d]);
    rows.push([t(`tx.${d.kind}`), d.date, d.kind === 'dividend' ? safe(d.name) : '', d.kind === 'dividend' ? d.isin : '', '', '', '', '', '', money(tax), money(gross), money(net)]);
  }
  // The first character tells a spreadsheet that the text is UTF-8.
  return `\uFEFF${Papa.unparse([head, ...rows], { delimiter: ';' })}`;
}
