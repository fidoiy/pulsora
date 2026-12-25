import { Hono } from 'hono';
import { isDate, isPeriod } from '../shared/dates';
import { summaryRanges } from '../shared/ledger';
import type { Need } from '../shared/categories';
import type { SeriesPoint, Summary, Totals } from '../shared/types';
import type { AppEnv } from './env';
import { fail } from './http';
import { NEED } from './transactions';

export const summary = new Hono<AppEnv>();

const SUMS = `COALESCE(SUM(CASE WHEN type = 'income' THEN amount END), 0) AS income,
  COALESCE(SUM(CASE WHEN type = 'expense' THEN amount END), 0) AS expense`;

summary.get('/', async (c) => {
  const { view, period = '', today } = c.req.query();
  if ((view !== 'month' && view !== 'year' && view !== 'range') || !isPeriod(view, period) || !isDate(today)) return fail(c, 400, 'invalid_request');

  const { user } = c.var;
  const db = c.env.DB;
  const { current, previous, comparison, grid } = summaryRanges(view, period, today);
  // `from` is a checked date, so it is safe inside the query.
  const slot = (from: string) => view === 'month' ? 'CAST(substr(date, 9, 2) AS INTEGER)'
    : view === 'year' ? 'CAST(substr(date, 6, 2) AS INTEGER)'
    : `CAST(julianday(date) - julianday('${from}') AS INTEGER) + 1`;
  const mine = 'FROM transactions WHERE user_id = ? AND currency = ?';

  const totals = (from: string, to: string) =>
    db.prepare(`SELECT ${SUMS} ${mine} AND date BETWEEN ? AND ?`).bind(user.id, user.currency, from, to);
  const series = (from: string, to: string) =>
    db.prepare(`SELECT ${slot(from)} AS slot, ${SUMS} ${mine} AND date BETWEEN ? AND ? GROUP BY slot ORDER BY slot`)
      .bind(user.id, user.currency, from, to);

  const [allTime, now, later, before, points, previousPoints, byCategory, byDay, byNeed] = await db.batch([
    db.prepare(`SELECT ${SUMS}, MIN(date) AS since ${mine}`).bind(user.id, user.currency),
    totals(current.from, current.to),
    db.prepare(`SELECT ${SUMS} ${mine} AND date > ?`).bind(user.id, user.currency, current.to),
    totals(previous.from, comparison.to),
    series(current.from, current.to),
    series(previous.from, previous.to),
    db.prepare(
      `SELECT category_id AS categoryId, type, SUM(amount) AS amount ${mine} AND date BETWEEN ? AND ?
       GROUP BY type, category_id ORDER BY amount DESC`,
    ).bind(user.id, user.currency, current.from, current.to),
    db.prepare(`SELECT date, SUM(amount) AS amount ${mine} AND type = 'expense' AND date BETWEEN ? AND ? GROUP BY date ORDER BY date`)
      .bind(user.id, user.currency, grid.from, grid.to),
    db.prepare(`SELECT ${NEED} AS level, SUM(amount) AS amount ${mine} AND type = 'expense' AND date BETWEEN ? AND ? GROUP BY level`)
      .bind(user.id, user.currency, current.from, current.to),
  ]);

  const { since, ...sums } = allTime!.results[0] as Totals & { since: string | null };
  const response: Summary = {
    view,
    period,
    allTime: sums,
    since,
    current: now!.results[0] as Totals,
    after: later!.results[0] as Totals,
    previous: before!.results[0] as Totals,
    previousIsPartial: comparison.partial,
    series: points!.results as SeriesPoint[],
    previousSeries: previousPoints!.results as SeriesPoint[],
    categories: byCategory!.results as Summary['categories'],
    needs: (byNeed!.results as { level: Need | null; amount: number }[]).map(({ level, amount }) => ({ need: level, amount })),
    days: byDay!.results as Summary['days'],
  };
  return c.json(response);
});
