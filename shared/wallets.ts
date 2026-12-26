/** Where money is kept. A new kind also needs a look in src/components/Wallets.tsx and a name in the texts. */
export const WALLETS = ['cash', 'humo', 'uzcard', 'visa', 'uzum', 'mastercard'] as const;

export type WalletKind = (typeof WALLETS)[number];

/** One card of the person: its kind, and a number from the second card of that kind on, such as "humo-2". Cash is only one. */
export type WalletId = WalletKind | `${Exclude<WalletKind, 'cash'>}-${number}`;

const SAME_KIND = 9;
const ID = new RegExp(`^(cash|(${WALLETS.filter((kind) => kind !== 'cash').join('|')})(-[2-${SAME_KIND}])?)$`);

export const isWallet = (value: unknown): value is WalletId => typeof value === 'string' && ID.test(value);
export const kindOf = (id: WalletId) => id.split('-')[0] as WalletKind;
export const numberOf = (id: WalletId) => Number(id.split('-')[1] ?? 1);

/** The id for one more card of a kind, or null when there are too many. */
export function nextId(kind: WalletKind, taken: WalletId[]): WalletId | null {
  for (let number = 1; number <= (kind === 'cash' ? 1 : SAME_KIND); number++) {
    const id = (number === 1 ? kind : `${kind}-${number}`) as WalletId;
    if (!taken.includes(id)) return id;
  }
  return null;
}

/** Cash first, then the cards in the order of their kinds. */
export const byKind = (a: WalletId, b: WalletId) => WALLETS.indexOf(kindOf(a)) - WALLETS.indexOf(kindOf(b)) || numberOf(a) - numberOf(b);

/**
 * A new total, without asking where the difference belongs: more money is cash; less money is taken from cash first
 * and then from the cards, the fullest first, so nothing goes below zero while there is money elsewhere.
 * `own` is the new sum in the currency of the wallet.
 */
export function spreadDifference<T extends { kind: WalletKind; balance: number; rate?: number }>(wallets: T[], difference: number): { wallet: T; to: number; own: number }[] {
  const cash = wallets.find(({ kind }) => kind === 'cash')!;
  const left = new Map(wallets.map((wallet) => [wallet, wallet.balance]));
  const own = new Map<T, number>();
  if (difference >= 0) left.set(cash, cash.balance + difference);
  else {
    let rest = -difference;
    for (const wallet of [cash, ...wallets.filter((one) => one !== cash).sort((a, b) => b.balance - a.balance)]) {
      const taken = Math.min(Math.max(wallet.balance, 0), rest);
      if (!taken) continue;
      left.set(wallet, wallet.balance - taken);
      rest -= taken;
      const { rate = 1 } = wallet;
      if (rate === 1) continue;
      // One cent is worth many so‘m: what does not make a whole one stays in cash, so the total is exact.
      own.set(wallet, Math.floor((wallet.balance - taken) / rate));
      const kept = Math.round(own.get(wallet)! * rate);
      rest += kept - (wallet.balance - taken);
      left.set(wallet, kept);
    }
    // Below zero only when a card already was; above it only by such a remainder.
    left.set(cash, left.get(cash)! - rest);
  }
  return [...left].filter(([wallet, to]) => to !== wallet.balance).map(([wallet, to]) => ({ wallet, to, own: own.get(wallet) ?? to }));
}
