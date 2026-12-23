import { currencyDecimals } from '../../shared/money';
import type { Totals, TransactionType } from '../../shared/types';
import { LOGO } from '../components/icons';
import { today, type Format } from './format';
import { createPdf, PAGE } from './pdf';
import { createXlsx, type Cell } from './xlsx';

const { margin, width, height } = PAGE;
const right = width - margin;
const quiet = '#6b6b68';
const line = '#e2e2de';
type Pdf = Awaited<ReturnType<typeof createPdf>>;

/** The logo, the day, the title and what the file is about. Returns where the text goes on. */
function start(pdf: Pdf, format: Format, title: string, subtitle: string) {
  pdf.addPage();
  pdf.path(LOGO, margin, margin, 0.01, '#1a1a1a');
  pdf.text(format.fullDate(today()), right, margin + 12, { color: quiet, align: 'right' });
  let y = margin + 64;
  pdf.text(title, margin, y, { size: 20, bold: true });
  y += 18;
  for (const row of pdf.wrap(subtitle, right - margin, { size: 10 })) { pdf.text(row, margin, y, { size: 10, color: quiet }); y += 14; }
  return y + 24;
}

/** Categories, each with its share and its sum */
function shares(pdf: Pdf, format: Format, rows: [string, number][], total: number, y: number) {
  for (const [name, amount] of rows) {
    if (y > height - margin - 40) { pdf.addPage(); y = margin + 12; }
    pdf.text(pdf.wrap(name, 260)[0]!, margin, y);
    pdf.text(format.percent(amount / total), right - 125, y, { color: quiet, align: 'right' });
    pdf.text(format.number(amount), right, y, { align: 'right' });
    y += 18;
  }
  return y;
}

function finish(pdf: Pdf) {
  pdf.onEveryPage((number, all) => {
    pdf.text('pulsora.uz', margin, height - 28, { size: 8.5, color: quiet });
    pdf.text(`${number} / ${all}`, right, height - 28, { size: 8.5, color: quiet, align: 'right' });
  });
  return pdf.save();
}

export interface StatsReport {
  title: string;
  subtitle: string;
  current: Totals;
  /** Must, need and want; empty without expenses */
  needs: [name: string, amount: number][];
  categories: Record<TransactionType, [name: string, amount: number][]>;
  /** Days or, for a year, months */
  rows: { name: string; date: string | null; income: number; expense: number }[];
  words: { income: string; expense: string; net: string; slot: string; category: string; amount: string; currency: string; total: string; needs: string };
}

export async function statsReport({ title, subtitle, current, needs, categories, rows, words }: StatsReport, format: Format) {
  const pdf = await createPdf(`${title} · ${subtitle}`);
  let y = start(pdf, format, title, subtitle);
  for (const [label, amount, bold] of [[words.income, current.income, false], [words.expense, current.expense, false], [words.net, current.income - current.expense, true]] as const) {
    pdf.text(label, margin, y, { size: 11, bold });
    pdf.text(format.money(amount), right, y, { size: 11, bold, align: 'right' });
    y += 20;
  }
  y += 20;
  for (const [label, list, total] of [[words.needs, needs, current.expense], [words.income, categories.income, current.income], [words.expense, categories.expense, current.expense]] as const) {
    if (!list.length) continue;
    if (y > height - margin - 60) { pdf.addPage(); y = margin + 12; }
    pdf.text(label, margin, y, { size: 8.5, color: quiet });
    pdf.box(margin, y + 7, right - margin, 0.7, line);
    y = shares(pdf, format, list, total, y + 24) + 20;
  }

  const x = [right - 250, right - 125, right] as const;
  const head = () => {
    const style = { size: 8.5, color: quiet };
    pdf.text(`${words.slot}, ${format.unit}`, margin, y, style);
    [words.income, words.expense, words.net].forEach((word, i) => pdf.text(word, x[i]!, y, { ...style, align: 'right' }));
    pdf.box(margin, y + 7, right - margin, 0.7, line);
    y += 22;
  };
  if (rows.length) {
    if (y > height - margin - 80) { pdf.addPage(); y = margin + 12; }
    head();
  }
  for (const { name, income, expense } of rows) {
    if (y > height - margin - 24) { pdf.addPage(); y = margin + 12; head(); }
    pdf.text(name, margin, y, { color: quiet });
    [income, expense, income - expense].forEach((amount, i) => pdf.text(amount ? format.number(amount) : '–', x[i]!, y, { align: 'right', ...(!amount && { color: quiet }) }));
    y += 18;
  }
  return finish(pdf);
}

export function statsExcel({ title, needs, categories, current, rows, words }: StatsReport, format: Format) {
  const units = (amount: number) => amount / 10 ** currencyDecimals(format.currency);
  const sumOf = (letter: string, count: number, value: number): Cell => ({ formula: `SUBTOTAL(109,${letter}2:${letter}${count + 1})`, value: units(value) });
  return createXlsx([
    {
      name: title, widths: [16, 18, 18, 18, 10], total: true,
      rows: [
        [words.slot, words.income, words.expense, words.net, words.currency],
        ...rows.map(({ name, date, income, expense }): Cell[] => [date ? { date } : name, units(income), units(expense), units(income - expense), format.currency]),
        [words.total, sumOf('B', rows.length, current.income), sumOf('C', rows.length, current.expense), sumOf('D', rows.length, current.income - current.expense), format.currency],
      ],
    },
    ...([[words.needs, needs, current.expense], [words.income, categories.income, current.income], [words.expense, categories.expense, current.expense]] as const).filter(([, list]) => list.length).map(([name, list, total]) => ({
      name, widths: [24, 18, 10], total: true,
      rows: [
        [words.category, words.amount, words.currency],
        ...list.map(([name, amount]): Cell[] => [name, units(amount), format.currency]),
        [words.total, sumOf('B', list.length, total), format.currency],
      ],
    })),
  ]);
}
