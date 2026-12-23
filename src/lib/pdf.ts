import spareBold from '../assets/geist-600.ttf';
import spare from '../assets/geist-400.ttf';

/** A small writer of PDF: text in the font of the site, and in Geist where that one has no letter (Cyrillic), lines and shapes. Points, from the top left corner of an A4 page. */
export const PAGE = { width: 595, height: 842, margin: 48 };

const SPECIAL: Record<string, string> = { '\u00a0': ' ', '\u202f': ' ', '\u2009': ' ', 'ʻ': '‘', 'ʼ': '’' };

/** What a writer needs from a TrueType file: which picture belongs to a letter, and how wide it is. */
function readFont(data: ArrayBuffer) {
  const view = new DataView(data);
  const tables = new Map<string, number>();
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + i * 16;
    tables.set(String.fromCharCode(...new Uint8Array(data, at, 4)), view.getUint32(at + 8));
  }
  const head = tables.get('head')!;
  const hhea = tables.get('hhea')!;
  const hmtx = tables.get('hmtx')!;
  const cmap = tables.get('cmap')!;
  const scale = 1000 / view.getUint16(head + 18);
  const long = view.getUint16(hhea + 34);
  const width = (glyph: number) => view.getUint16(hmtx + Math.min(glyph, long - 1) * 4) * scale;
  const glyphs = new Map<number, number>();
  for (let i = 0; i < view.getUint16(cmap + 2); i++) {
    const at = cmap + view.getUint32(cmap + 4 + i * 8 + 4);
    if (view.getUint16(at) !== 4) continue;
    const double = view.getUint16(at + 6);
    for (let part = 0; part < double; part += 2) {
      const end = view.getUint16(at + 14 + part);
      const start = view.getUint16(at + 16 + double + part);
      const delta = view.getUint16(at + 16 + double * 2 + part);
      const place = at + 16 + double * 3 + part;
      const offset = view.getUint16(place);
      for (let code = start; code <= end && code !== 0xffff; code++) {
        const found = offset ? view.getUint16(place + offset + (code - start) * 2) : code;
        if (found) glyphs.set(code, (found + delta) & 0xffff);
      }
    }
  }
  const box = [36, 38, 40, 42].map((offset) => Math.round(view.getInt16(head + offset) * scale));
  return { data: new Uint8Array(data), glyphs, width, box, ascent: Math.round(view.getInt16(hhea + 4) * scale), descent: Math.round(view.getInt16(hhea + 6) * scale) };
}

const hex = (value: number) => value.toString(16).padStart(4, '0');
const utf16 = (text: string) => [...Array(text.length).keys()].map((i) => hex(text.charCodeAt(i))).join('');
const short = (value: number) => String(Math.round(value * 100) / 100);
const paint = (color: string) => [1, 3, 5].map((at) => short(parseInt(color.slice(at, at + 2), 16) / 255)).join(' ');

async function deflate(data: Uint8Array<ArrayBuffer>) {
  if (typeof CompressionStream === 'undefined') return null;
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
}

export async function createPdf(title: string) {
  const load = async (url: string) => {
    const data = await (await fetch(url)).arrayBuffer();
    // Without a licence for the font of the site its file is not there, and Geist does everything.
    return data.byteLength > 1000 && new DataView(data).getUint32(0) === 0x00010000 ? { ...readFont(data), used: new Map<number, string>() } : null;
  };
  const loaded = await Promise.all(['/fonts/neue-montreal-400.ttf', spare, '/fonts/neue-montreal-500.ttf', spareBold].map(load));
  if (!loaded[1] || !loaded[3]) throw new Error('font');
  type Font = NonNullable<(typeof loaded)[number]>;
  const isFont = (font: Font | null): font is Font => font !== null;
  const normal = loaded.slice(0, 2).filter(isFont);
  const strong = loaded.slice(2).filter(isFont);
  const fonts = [...normal, ...strong];
  const pages: string[][] = [];
  const draw = (command: string) => pages.at(-1)!.push(command);
  const y = (value: number) => short(PAGE.height - value);
  type Style = { size?: number; bold?: boolean; color?: string; align?: 'left' | 'right' };

  /** The letters the font has. Others, such as emoji, are left out. */
  const letters = (text: string, isBold?: boolean) => {
    return [...text.normalize('NFC')].flatMap((letter) => {
      const own = SPECIAL[letter] ?? letter;
      const code = own.codePointAt(0)!;
      const font = (isBold ? strong : normal).find(({ glyphs }) => glyphs.has(code));
      if (!font) return [];
      const glyph = font.glyphs.get(code)!;
      return [{ font, letter: own, glyph, width: font.width(glyph) }];
    });
  };
  const measure = (text: string, { size = 9.5, bold: isBold }: Style = {}) => letters(text, isBold).reduce((sum, { width }) => sum + width, 0) * size / 1000;

  return {
    addPage: () => pages.push([]),
    /** For the numbers of pages, known only at the end */
    onEveryPage: (work: (number: number, count: number) => void) => {
      const all = pages.splice(0);
      all.forEach((page, index) => { pages.push(page); work(index + 1, all.length); });
    },
    measure,
    /** Lines that fit a width; a word longer than a line is cut */
    wrap(text: string, room: number, style?: Style) {
      const lines: string[] = [];
      let line = '';
      for (const word of text.split(/\s+/).filter(Boolean)) {
        const joined = line ? `${line} ${word}` : word;
        if (measure(joined, style) <= room) { line = joined; continue; }
        if (line) lines.push(line);
        line = '';
        for (const letter of word) {
          if (line && measure(line + letter, style) > room) { lines.push(line); line = ''; }
          line += letter;
        }
      }
      return line || !lines.length ? [...lines, line] : lines;
    },
    text(text: string, x: number, baseline: number, style: Style = {}) {
      const { size = 9.5, bold: isBold, color = '#1a1a1a', align } = style;
      const drawn = letters(text, isBold);
      if (!drawn.length) return;
      const runs: { font: Font; glyphs: string }[] = [];
      for (const { font, glyph, letter } of drawn) {
        font.used.set(glyph, letter);
        const last = runs.at(-1);
        if (last?.font === font) last.glyphs += hex(glyph);
        else runs.push({ font, glyphs: hex(glyph) });
      }
      const left = align === 'right' ? x - measure(text, style) : x;
      draw(`BT ${paint(color)} rg ${short(left)} ${y(baseline)} Td ${runs.map(({ font, glyphs }) => `/F${fonts.indexOf(font)} ${size} Tf <${glyphs}> Tj`).join(' ')} ET`);
    },
    box: (x: number, top: number, width: number, height: number, color: string) => draw(`${paint(color)} rg ${short(x)} ${y(top + height)} ${short(width)} ${short(height)} re f`),
    /** A shape of an SVG path that uses only M, H, h, V, L, Q and Z */
    path(shape: string, x: number, top: number, scale: number, color: string) {
      let [atX, atY] = [0, 0];
      const point = (px: number, py: number) => `${short(x + px * scale)} ${y(top + py * scale)}`;
      const out = [`${paint(color)} rg`];
      for (const [, command, list] of shape.matchAll(/([MHhVLQZ])([^MHhVLQZ]*)/g)) {
        const n = (list!.match(/-?[\d.]+/g) ?? []).map(Number);
        if (command === 'Z') out.push('h');
        else if (command === 'H' || command === 'h' || command === 'V') for (const value of n) {
          if (command === 'V') atY = value; else atX = command === 'h' ? atX + value : value;
          out.push(`${point(atX, atY)} l`);
        } else if (command === 'Q') for (let i = 0; i < n.length; i += 4) {
          const [cx, cy, ex, ey] = n.slice(i, i + 4) as [number, number, number, number];
          out.push(`${point(atX + (cx - atX) * 2 / 3, atY + (cy - atY) * 2 / 3)} ${point(ex + (cx - ex) * 2 / 3, ey + (cy - ey) * 2 / 3)} ${point(ex, ey)} c`);
          [atX, atY] = [ex, ey];
        } else for (let i = 0; i < n.length; i += 2) {
          [atX, atY] = [n[i]!, n[i + 1]!];
          out.push(`${point(atX, atY)} ${command === 'M' && !i ? 'm' : 'l'}`);
        }
      }
      draw(`${out.join(' ')} f`);
    },
    async save() {
      const encoder = new TextEncoder();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      const offsets: number[] = [];
      let length = 0;
      const write = (part: string | Uint8Array<ArrayBuffer>) => {
        const bytes = typeof part === 'string' ? encoder.encode(part) : part;
        chunks.push(bytes);
        length += bytes.length;
      };
      const object = (id: number, body: string) => { offsets[id] = length; write(`${id} 0 obj\n${body}\nendobj\n`); };
      const stream = async (id: number, content: string | Uint8Array<ArrayBuffer>, extra = '') => {
        const raw = typeof content === 'string' ? encoder.encode(content) : content;
        const packed = await deflate(raw);
        offsets[id] = length;
        write(`${id} 0 obj\n<<${extra}${packed ? '/Filter/FlateDecode' : ''}/Length ${(packed ?? raw).length}>>\nstream\n`);
        write(packed ?? raw);
        write('\nendstream\nendobj\n');
      };
      const FIRST_PAGE = 4 + fonts.length * 5;
      write('%PDF-1.7\n');
      write(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
      object(1, '<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</DisplayDocTitle true>>>>');
      object(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${FIRST_PAGE + i * 2} 0 R`).join(' ')}]>>`);
      object(3, `<</Title<feff${utf16(title)}>/Producer(Pulsora)>>`);
      for (const [index, font] of fonts.entries()) {
        const id = 4 + index * 5;
        const name = `/PulsoraText-${index}`;
        const used = [...font.used].sort(([a], [b]) => a - b);
        object(id, `<</Type/Font/Subtype/Type0/BaseFont${name}/Encoding/Identity-H/DescendantFonts[${id + 1} 0 R]/ToUnicode ${id + 4} 0 R>>`);
        object(id + 1, `<</Type/Font/Subtype/CIDFontType2/BaseFont${name}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${id + 2} 0 R/CIDToGIDMap/Identity/W[${used.map(([glyph]) => `${glyph}[${short(font.width(glyph))}]`).join('')}]>>`);
        object(id + 2, `<</Type/FontDescriptor/FontName${name}/Flags 32/FontBBox[${font.box.join(' ')}]/ItalicAngle 0/Ascent ${font.ascent}/Descent ${font.descent}/CapHeight 710/StemV ${strong.includes(font) ? 100 : 80}/FontFile2 ${id + 3} 0 R>>`);
        await stream(id + 3, font.data, `/Length1 ${font.data.length}`);
        // So the text can be searched and copied. A list may hold 100 letters at most.
        const lists: string[] = [];
        for (let i = 0; i < used.length; i += 100) {
          const part = used.slice(i, i + 100);
          lists.push(`${part.length} beginbfchar\n${part.map(([glyph, letter]) => `<${hex(glyph)}> <${utf16(letter)}>`).join('\n')}\nendbfchar`);
        }
        await stream(id + 4, `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo <</Registry(Adobe)/Ordering(UCS)/Supplement 0>> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <ffff> endcodespacerange\n${lists.join('\n')}\nendcmap CMapName currentdict /CMap defineresource pop end end`);
      }
      for (const [index, commands] of pages.entries()) {
        const id = FIRST_PAGE + index * 2;
        object(id, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PAGE.width} ${PAGE.height}]/Resources<</Font<<${fonts.map((_, at) => `/F${at} ${4 + at * 5} 0 R`).join('')}>>>>/Contents ${id + 1} 0 R>>`);
        await stream(id + 1, commands.join('\n'));
      }
      const start = length;
      write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${offsets.length}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${start}\n%%EOF\n`);
      return new Blob(chunks, { type: 'application/pdf' });
    },
  };
}
