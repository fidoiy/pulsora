import { ratesAreOld } from '../shared/dates';
import { CURRENCIES } from '../shared/money';
import type { Rates } from '../shared/types';
import { report } from './report';

/** The Central Bank of Uzbekistan: free, no key, new rates every working day. Nothing about people is sent. */
const SOURCE = 'https://cbu.uz/en/arkhiv-kursov-valyut/json/';
const FRESH = 60 * 60_000;

async function fetchRates(): Promise<Rates> {
  const response = await fetch(SOURCE, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error(`Rates: status ${response.status}`);
  const list = (await response.json()) as { Ccy: string; Nominal: string; Rate: string; Date: string }[];
  const uzs: Record<string, number> = { UZS: 1 };
  let date = '';
  for (const code of Object.keys(CURRENCIES)) {
    if (code === 'UZS') continue;
    const row = list.find((item) => item.Ccy === code);
    const rate = Number(row?.Rate) / Number(row?.Nominal);
    if (!row || !Number.isFinite(rate) || rate <= 0) throw new Error(`Rates: nothing for ${code}`);
    uzs[code] = rate;
    // "23.12.2026" -> "2026-12-23"
    date = row.Date.split('.').reverse().join('-');
  }
  return { uzs, date };
}

/** A source that is silent for an hour is nothing; rates that stay old for days are written down, once a day. */
export async function checkRates(db: D1Database, now: number) {
  const rates = await readRates(db);
  if (!ratesAreOld(rates?.date ?? null, new Date(now).toISOString().slice(0, 10))) return;
  const known = await db.prepare("SELECT 1 FROM errors WHERE place = 'Rates' AND at > ?").bind(now - 24 * 60 * 60_000).first();
  if (!known) await report(db, 'Rates', 'The exchange rates are old');
}

/** Rates no older than an hour; if the source is silent, the last ones received; null if there are none. */
export async function readRates(db: D1Database): Promise<Rates | null> {
  const row = await db.prepare('SELECT data, fetched_at FROM rates WHERE id = 1').first<{ data: string; fetched_at: number }>();
  const stored = row ? (JSON.parse(row.data) as Rates) : null;
  const complete = stored && Object.keys(CURRENCIES).every((code) => stored.uzs[code]) ? stored : null;
  if (complete && Date.now() - row!.fetched_at < FRESH) return complete;
  try {
    const rates = await fetchRates();
    await db
      .prepare('INSERT INTO rates (id, data, fetched_at) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at')
      .bind(JSON.stringify(rates), Date.now())
      .run();
    return rates;
  } catch (error) {
    console.error(error);
    // Leave a silent source alone for five minutes, so nobody waits for it again and again.
    if (complete) await db.prepare('UPDATE rates SET fetched_at = ? WHERE id = 1').bind(Date.now() - FRESH + 5 * 60_000).run();
    return complete;
  }
}
