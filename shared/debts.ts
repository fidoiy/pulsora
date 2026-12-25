/** Which debt a record of these categories belongs to, and whether it makes it larger (1) or smaller (-1) */
const PART: Record<string, { side: Debt['side']; sign: 1 | -1 }> = {
  debtIncome: { side: 'owe', sign: 1 }, debtExpense: { side: 'owe', sign: -1 },
  debtLent: { side: 'owed', sign: 1 }, debtReturned: { side: 'owed', sign: -1 },
};
export const DEBT_SLUGS = Object.keys(PART);
/** The category of money that pays such a debt back */
export const REPAID_BY = { owe: 'debtExpense', owed: 'debtReturned' } as const;

/** How many days before its day a debt is shown on the first page */
export const DUE_SOON = 3;

/** What is still open between the person and somebody else, in the currency of the person */
export interface Debt {
  /** 'owe': I have to give back. 'owed': they have to */
  side: 'owe' | 'owed';
  /** Empty when no name was written */
  person: string;
  left: number;
  /** The parts that are still open, as large as they were at first */
  total: number;
  /** The nearest day of what is still open */
  due: string | null;
}

export interface DebtRow { slug: string; amount: number; person: string; due: string | null; date: string; createdAt: number }

/** What is left of every debt. Money given back closes the oldest part first; one that is paid in full is not in the list. */
export function debtsOf(rows: DebtRow[]): Debt[] {
  const groups = new Map<string, { side: Debt['side']; person: string; rows: (DebtRow & { sign: 1 | -1 })[] }>();
  for (const row of [...rows].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1))) {
    const part = PART[row.slug];
    if (!part) continue;
    const key = `${part.side}:${row.person.toLowerCase()}`;
    const group = groups.get(key) ?? { side: part.side, person: '', rows: [] };
    // The name as it was written the last time
    group.person = row.person;
    group.rows.push({ ...row, sign: part.sign });
    groups.set(key, group);
  }
  const debts: Debt[] = [];
  for (const { side, person, rows } of groups.values()) {
    let paid = rows.reduce((sum, { sign, amount }) => (sign < 0 ? sum + amount : sum), 0);
    let [left, total] = [0, 0];
    let due: string | null = null;
    for (const row of rows) {
      if (row.sign < 0) continue;
      const covered = Math.min(paid, row.amount);
      paid -= covered;
      if (covered === row.amount) continue;
      left += row.amount - covered;
      total += row.amount;
      if (row.due && (!due || row.due < due)) due = row.due;
    }
    if (left > 0) debts.push({ side, person, left, total, due });
  }
  // The nearest day first, then the largest
  return debts.sort((a, b) => ((a.due ?? '~') === (b.due ?? '~') ? b.left - a.left : (a.due ?? '~') < (b.due ?? '~') ? -1 : 1));
}
