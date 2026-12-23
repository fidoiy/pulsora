import { crc32 } from 'node:zlib';
import { expect, it } from 'vitest';
import { createXlsx } from '../src/lib/xlsx';

/** Reads the files of a ZIP without compression, and checks their sums. */
async function unzip(blob: Blob) {
  const data = Buffer.from(await blob.arrayBuffer());
  const files: Record<string, string> = {};
  let at = 0;
  for (; data.readUInt32LE(at) === 0x04034b50;) {
    const [sum, size, name] = [data.readUInt32LE(at + 14), data.readUInt32LE(at + 18), data.readUInt16LE(at + 26)];
    const start = at + 30 + name;
    const content = data.subarray(start, start + size);
    expect(crc32(content)).toBe(sum);
    files[data.toString('utf8', at + 30, start)] = content.toString();
    at = start + size;
  }
  expect(data.readUInt32LE(at)).toBe(0x02014b50);
  expect(data.readUInt16LE(data.length - 12)).toBe(Object.keys(files).length);
  expect(data.readUInt32LE(data.length - 6)).toBe(at);
  return files;
}

it('an Excel file keeps what was typed as text and adds up the sums', async () => {
  const files = await unzip(createXlsx([
    { name: "Aziza's: [a/b]", widths: [10, 10, 10], total: true, rows: [['Name', 'Sum', 'Day'], ['=1+1 <b> & "x"\u0001', 12.5, { date: '2026-12-23' }], ['Total', { formula: 'SUBTOTAL(109,B2:B2)', value: 12.5 }, null]] },
  ]));
  expect(Object.keys(files)).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']);
  const sheet = files['xl/worksheets/sheet1.xml']!;
  expect(sheet).toContain('t="inlineStr" s="0"><is><t xml:space="preserve">=1+1 &lt;b&gt; &amp; &quot;x&quot;</t>');
  expect(sheet).toContain('<c r="B2" s="2"><v>12.5</v></c>');
  // 23 December 2026, as Excel counts days
  expect(sheet).toContain('<v>46379</v>');
  expect(sheet).toContain('<f>SUBTOTAL(109,B2:B2)</f><v>12.5</v>');
  expect(sheet).toContain('<autoFilter ref="A1:C2"/>');
  // Signs a sheet may not have in its name are gone.
  expect(files['xl/workbook.xml']).toMatch(/<sheet name="Aziza's {3}a b "/);
});
