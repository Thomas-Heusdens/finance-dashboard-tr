import { activePlans } from '../../engine/plan.ts';
import type { ActivePlan, Target } from '../../engine/plan.ts';
import type { Ledger } from '../../engine/types.ts';
import { dec, sum } from '../../money.ts';
import type { Decimal } from '../../money.ts';
import type { Choices } from './db.ts';

export interface Plan {
  targets: Target[];
  /** Per month, everything together. */
  monthly: Decimal;
  /** True when the user typed the target. Otherwise it follows the savings plans in the file. */
  typed: boolean;
  found: ActivePlan[];
  /** What the savings plans in the file come to, when that is not what the user typed. */
  other: Decimal | null;
}

/** The monthly plan: what the user typed, or else the savings plans that run now. */
export function planOf(ledger: Ledger, asOf: string, choices: Choices): Plan {
  const found = activePlans(ledger, asOf);
  const own = (choices.targets ?? []).map((x) => ({ ...x, amount: dec(x.amount) }));
  const typed = own.length > 0;
  const same = own.length === found.length && found.every((p) => own.some((x) => x.isin === p.isin && x.amount.eq(p.amount)));
  const targets = typed ? own : found;
  return { targets, monthly: sum(targets.map((x) => x.amount)), typed, found, other: typed && found.length > 0 && !same ? sum(found.map((p) => p.amount)) : null };
}
