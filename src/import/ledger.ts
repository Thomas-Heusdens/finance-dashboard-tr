import type { Answers, Attention, Ledger, OrderSource, Rebuy, Trade, Tx, Unclassified } from '../engine/types.ts';
import { Decimal, ZERO, dec } from '../money.ts';

const DAY = 86_400_000;
const time = (tx: Tx) => Date.parse(tx.at);
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY;

/** Turns an answered unknown row into normal transactions. */
function applyAnswer(tx: Unclassified, answer: NonNullable<Answers['rows']>[string]): Tx[] | null {
  const { id, at, date, amount, fee, tax } = tx;
  const base = { id, at, date, amount, fee, tax };
  switch (answer.as) {
    case 'deposit-or-withdrawal': return [{ ...base, kind: 'transfer' }];
    case 'card-spending': return [{ ...base, kind: 'card' }];
    case 'interest': return [{ ...base, kind: 'interest' }];
    case 'gift': return [{ ...base, kind: 'bonus' }];
    // The whole amount is a cost, so it moves to the fee.
    case 'account-cost': return [{ ...base, kind: 'account-cost', amount: ZERO, fee: fee.plus(amount) }];
    case 'gifted-shares': {
      // No cash moved: a gift of this value and a purchase of the same value cancel out.
      if (!tx.isin || !tx.shares?.gt(0) || !answer.value) return null;
      const value = dec(answer.value);
      if (!value.gt(0)) return null;
      return [
        { ...base, id: `${id}#gift`, kind: 'bonus', amount: amount.plus(value) },
        {
          id, at, date, amount: value.neg(), fee: ZERO, tax: ZERO, kind: 'buy', isin: tx.isin, name: tx.name,
          assetClass: tx.assetClass, shares: tx.shares, price: value.div(tx.shares), hint: 'manual',
        },
      ];
    }
  }
}

function possibleMeanings(tx: Unclassified): string[] {
  if (tx.shares && !tx.shares.isZero()) return tx.shares.gt(0) && tx.amount.isZero() ? ['gifted-shares'] : [];
  return ['deposit-or-withdrawal', 'card-spending', 'interest', 'gift', 'account-cost'];
}

/**
 * Finds which purchase each Saveback or bonus paid for.
 * A match counts only if it is the single possible one on both sides; otherwise the user decides.
 */
function linkGifts(txs: Tx[], answers: Answers, attention: Attention[]): Map<string, OrderSource> {
  const buys = txs.filter((t): t is Trade => t.kind === 'buy');
  const sources = new Map<string, OrderSource>();
  const open: { gift: Tx; source: 'saveback' | 'gift'; found: Trade[] }[] = [];
  for (const gift of txs) {
    if (gift.kind !== 'saveback' && gift.kind !== 'bonus') continue;
    const source = gift.kind === 'saveback' ? 'saveback' : 'gift';
    const answer = answers.gifts?.[gift.id];
    if (answer !== undefined) { if (answer) sources.set(answer, source); continue; }
    if (gift.id.endsWith('#gift')) { sources.set(gift.id.slice(0, -5), source); continue; }
    const paid = gift.amount.plus(gift.tax);
    const found = buys.filter((b) => {
      const gap = time(b) - time(gift);
      const near = gift.kind === 'saveback'
        ? gap >= 0 && gap <= 7 * DAY && (gift.isin === null || gift.isin === b.isin)
        : gap <= 0 && gap >= -1000;
      return near && b.amount.neg().eq(paid);
    });
    open.push({ gift, source, found });
  }
  const claims = new Map<string, number>();
  for (const { found } of open) for (const b of found) claims.set(b.id, (claims.get(b.id) ?? 0) + 1);
  for (const { gift, source, found } of open) {
    const free = found.filter((b) => !sources.has(b.id));
    const [only] = free;
    if (free.length === 1 && only && claims.get(only.id) === 1) sources.set(only.id, source);
    else if (free.length > 0) {
      attention.push({
        code: source === 'saveback' ? 'saveback-match' : 'gift-match', key: `gift:${gift.id}`,
        txIds: [gift.id, ...free.map((b) => b.id)], options: [...free.map((b) => b.id), 'none'], detail: {},
      });
    }
  }
  return sources;
}

/** A sale and a purchase of the same security within 2 days. Counts only once the user confirms. */
function findRebuys(txs: Tx[], sources: Map<string, OrderSource>, answers: Answers, attention: Attention[]): Rebuy[] {
  const rebuys: Rebuy[] = [];
  const left = new Map<string, Decimal>();
  const trades = txs.filter((t): t is Trade => t.kind === 'buy' || t.kind === 'sell');
  /** Shares held just before or just after one trade. */
  const held = (isin: string, trade: Trade, after: boolean) => {
    const end = trades.indexOf(trade) + (after ? 1 : 0);
    return trades.slice(0, end).filter((t) => t.isin === isin)
      .reduce((n, t) => (t.kind === 'buy' ? n.plus(t.shares) : n.minus(t.shares)), ZERO);
  };
  for (const sell of trades.filter((t) => t.kind === 'sell')) {
    for (const buy of trades.filter((t) => t.kind === 'buy' && t.isin === sell.isin)) {
      const source = sources.get(buy.id);
      if (source === 'saveback' || source === 'gift') continue;
      if (Math.abs(dayNumber(buy.date) - dayNumber(sell.date)) > 2) continue;
      const key = `${sell.id}|${buy.id}`;
      let shares = Decimal.min(left.get(sell.id) ?? sell.shares, left.get(buy.id) ?? buy.shares);
      // Bought first, sold after: only shares held before and still held afterwards were replaced.
      if (trades.indexOf(buy) < trades.indexOf(sell)) {
        shares = Decimal.min(shares, held(sell.isin, buy, false), held(sell.isin, sell, true));
      }
      if (shares.lte(0)) continue;
      const answer = answers.rebuys?.[key];
      if (answer === undefined) {
        attention.push({ code: 'rebuy', key, txIds: [sell.id, buy.id], options: ['yes', 'no'], detail: { shares: shares.toFixed() } });
      }
      if (!answer) continue;
      left.set(sell.id, (left.get(sell.id) ?? sell.shares).minus(shares));
      left.set(buy.id, (left.get(buy.id) ?? buy.shares).minus(shares));
      rebuys.push({
        key, isin: sell.isin, sellId: sell.id, buyId: buy.id, shares,
        proceeds: sell.amount.times(shares).div(sell.shares), cost: buy.amount.neg().times(shares).div(buy.shares),
      });
    }
  }
  return rebuys;
}

/** Clean transactions plus the user's answers, ready for the calculations. */
export function buildLedger(input: { txs: Tx[]; attention: Attention[] }, answers: Answers = {}): Ledger {
  const attention = [...input.attention];
  const txs: Tx[] = [];
  for (const tx of input.txs) {
    if (tx.kind !== 'unclassified') { txs.push(tx); continue; }
    const answer = answers.rows?.[tx.id];
    const known = answer && applyAnswer(tx, answer);
    if (known) { txs.push(...known); continue; }
    txs.push(tx);
    attention.push({
      code: 'unknown-row', key: `row:${tx.id}`, txIds: [tx.id], options: possibleMeanings(tx),
      detail: { type: `${tx.category}/${tx.type}`, date: tx.date, amount: tx.amount.toFixed(2), name: tx.name },
    });
  }
  // Array sort is stable, so rows with the same time keep the order of the file.
  txs.sort((a, b) => time(a) - time(b));

  const sources = linkGifts(txs, answers, attention);
  for (const tx of txs) {
    if (tx.kind !== 'buy' || sources.has(tx.id)) continue;
    const source = tx.hint !== 'unknown' ? tx.hint : answers.orders?.[tx.id] ?? 'unknown';
    sources.set(tx.id, source);
    if (source === 'unknown') {
      attention.push({
        code: 'order-source', key: `order:${tx.id}`, txIds: [tx.id], options: ['manual', 'plan', 'roundup'],
        detail: { name: tx.name, date: tx.date, amount: tx.amount.toFixed(2) },
      });
    }
  }
  const refunds = Object.entries(answers.refunds ?? {}).map(([year, r]) => ({ year: Number(year), date: r.date, amount: dec(r.amount) }));
  return { txs, refunds, sources, rebuys: findRebuys(txs, sources, answers, attention), attention };
}
