// W-72: the forward scanner reads exactly what the DOM reader read. The oracle is the v0.5.1 reader
// (test/legacy-xlsx.ts, DOM all the way down); random sheets and shared-string tables — prefixes,
// entities, CDATA, comments, rich and phonetic runs, shared formulas, missing `r` attributes, rows
// and cells out of order — must come back identical, and malformed ones must be refused the same way.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fromXlsx } from '../src/xlsx.js';
import { fromXlsx as legacy } from './legacy-xlsx.js';
import { pkg, XML } from './helpers.js';

const { NS, R } = XML;
const strip = (wb: Awaited<ReturnType<typeof fromXlsx>>) => JSON.parse(JSON.stringify({ ...wb, part: undefined }));
const outcome = async (read: typeof fromXlsx, bytes: Uint8Array) => {
  try { return { ok: strip(await read(bytes)) }; } catch (e) { return { err: (e as { code?: string }).code ?? String(e) }; }
};

const SST = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings';
const STY = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles';
const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';

/** Text with the characters that trip readers: entities, character references, `_x000D_`, whitespace, astral. */
const textArb = fc.oneof(
  fc.constantFrom('', ' ', 'plain', '  lead', 'trail  ', 'a&amp;b', '&lt;tag&gt;', '&quot;q&apos;', '&#65;&#x42;', 'x_x000D_y', 'line\nbreak', 'cr\r\nlf', '😀', 'tab\there', 'Ünïcödé', '0', '-1.5', 'TRUE'),
  fc.string({ maxLength: 6 }).map((s) => s.replace(/[&<>\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udfff]/g, '')),
);

const runArb = fc.tuple(textArb, fc.constantFrom('', '<rPr><b/></rPr>', '<rPr><i/><sz val="9"/><color rgb="FFFF0000"/></rPr>', '<rPr><rFont val="Arial"/><u/></rPr>'))
  .map(([t, pr]) => `<r>${pr}<t xml:space="preserve">${t}</t></r>`);
const siArb = fc.oneof(
  { weight: 6, arbitrary: textArb.map((t) => `<si><t>${t}</t></si>`) },
  { weight: 1, arbitrary: textArb.map((t) => `<si><t><![CDATA[${t.replace(/&[^;]*;/g, '')}]]></t></si>`) },
  { weight: 1, arbitrary: fc.constant('<si/>') },
  { weight: 2, arbitrary: fc.array(runArb, { minLength: 1, maxLength: 3 }).map((rs) => `<si>${rs.join('')}</si>`) },
  { weight: 1, arbitrary: fc.tuple(textArb, textArb).map(([a, b]) => `<si><t>${a}</t><rPh sb="0" eb="1"><t>${b}</t></rPh><phoneticPr fontId="1"/></si>`) },
  { weight: 1, arbitrary: fc.tuple(textArb, textArb).map(([a, b]) => `<si><!-- note --><t>${a}</t><?pi x?><t>${b}</t></si>`) },
);

const cellArb = (sstLen: number) => fc.record({
  ref: fc.boolean(),
  col: fc.integer({ min: 0, max: 30 }),
  s: fc.constantFrom('', ' s="0"', ' s="1"', ' s="2"', ' s="3"', ' s=""'),
  kind: fc.constantFrom('n', 's', 'inline', 'richInline', 'str', 'b', 'e', 'd', 'empty', 'self', 'formula', 'sharedHead', 'sharedTail'),
  num: fc.oneof(fc.double({ noNaN: true, noDefaultInfinity: true, min: -1e12, max: 1e12 }), fc.integer({ min: 0, max: 60000 })),
  text: textArb,
  idx: fc.integer({ min: 0, max: Math.max(0, sstLen + 1) }),
  si: fc.integer({ min: 0, max: 2 }),
}).map((c) => {
  const r = c.ref ? ` r="${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[c.col % 26]}${c.col >= 26 ? 'A' : ''}@"` : '';
  const a = `${r}${c.s}`;
  switch (c.kind) {
    case 'n': return `<c${a}><v>${c.num}</v></c>`;
    case 's': return `<c${a} t="s"><v>${c.idx}</v></c>`;
    case 'inline': return `<c${a} t="inlineStr"><is><t>${c.text}</t></is></c>`;
    case 'richInline': return `<c${a} t="inlineStr"><is><r><rPr><b/></rPr><t>${c.text}</t></r><r><t>!</t></r></is></c>`;
    case 'str': return `<c${a} t="str"><f>CONCAT("a","b")</f><v>${c.text}</v></c>`;
    case 'b': return `<c${a} t="b"><v>${c.num > 0 ? 1 : 0}</v></c>`;
    case 'e': return `<c${a} t="e"><v>#DIV/0!</v></c>`;
    case 'd': return `<c${a} t="d"><v>2026-12-19T00:00:00</v></c>`;
    case 'empty': return `<c${a}></c>`;
    case 'self': return `<c${a}/>`;
    case 'formula': return `<c${a}><f>SUM(A1:A3)&amp;""</f><v>${c.num}</v></c>`;
    case 'sharedHead': return `<c${a}><f t="shared" ref="A1:A9" si="${c.si}">A1*2</f><v>${c.num}</v></c>`;
    default: return `<c${a}><f t="shared" si="${c.si}"/><v>${c.num}</v></c>`;
  }
});

const rowArb = (sstLen: number) => fc.record({
  r: fc.option(fc.integer({ min: 1, max: 40 }), { nil: undefined }),
  attrs: fc.constantFrom('', ' ht="20" customHeight="1"', ' hidden="1"', ' ht="0"', ' outlineLevel="2"', ' collapsed="1" outlineLevel="1"', ' s="2" customFormat="1"', ' spans="1:5" x14ac:dyDescent="0.25"'),
  cells: fc.array(cellArb(sstLen), { maxLength: 6 }),
}).map((row) => {
  const rn = row.r ? ` r="${row.r}"` : '';
  const cells = row.cells.map((c) => c.replace('@', String(row.r ?? 1))).join('');
  return cells ? `<row${rn}${row.attrs}>${cells}</row>` : `<row${rn}${row.attrs}/>`;
});

const book = (prefix: string, rows: string[], sis: string[], whitespace: boolean) => {
  const p = prefix ? `${prefix}:` : '';
  const ns = prefix ? `xmlns:${prefix}="${NS}"` : `xmlns="${NS}"`;
  const sep = whitespace ? '\n  ' : '';
  const retag = (s: string) => (prefix ? s.replace(/<(\/?)([a-zA-Z]+)([\s/>])/g, (m, sl: string, n: string, end: string) => `<${sl}${p}${n}${end}`) : s);
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<${p}worksheet ${ns} xmlns:r="${R}" xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac"><${p}dimension ref="A1"/>${sep}<${p}sheetData>${sep}${rows.map(retag).join(sep)}${sep}</${p}sheetData><${p}mergeCells count="1"><${p}mergeCell ref="A1:B1"/></${p}mergeCells></${p}worksheet>`;
  const sst = `<?xml version="1.0"?><${p}sst ${ns} count="${sis.length}">${sep}${sis.map(retag).join(sep)}</${p}sst>`;
  const styles = `<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.00%"/></numFmts><cellXfs count="4"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="3"/></cellXfs></styleSheet>`;
  return pkg(sheet, {
    'xl/sharedStrings.xml': sst,
    'xl/styles.xml': styles,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${SST}" Target="sharedStrings.xml"/><Relationship Id="rId3" Type="${STY}" Target="styles.xml"/></Relationships>`,
  });
};

describe('the forward scanner reads what the DOM reader read (W-72)', () => {
  it('random sheets and shared strings: identical workbooks, or the same refusal', async () => {
    const arb = fc.array(siArb, { maxLength: 8 }).chain((sis) => fc.tuple(
      fc.constant(sis),
      fc.array(rowArb(sis.length), { maxLength: 8 }),
      fc.constantFrom('', 'x', 'main'),
      fc.boolean(),
    ));
    await fc.assert(fc.asyncProperty(arb, async ([sis, rows, prefix, ws]) => {
      const bytes = book(prefix, rows, sis, ws);
      expect(await outcome(fromXlsx, bytes)).toEqual(await outcome(legacy, bytes));
    }), { numRuns: 400 });
  });

  it('malformed cell data is refused as corrupt, as before', async () => {
    const bad = [
      '<row r="1"><c r="A1"><v>1</v></row>',
      '<row r="1"><c r="A1"><v>1</c></v></row>',
      '<row r="1"><c r="A1" t=s><v>1</v></c></row>',
      '<row r="1"><c r="A1"><v>&nbsp;</v></c></row>',
      '<row r="1"><c r="A1"><v>a & b</v></c></row>',
      '<row r="1"><c r="A1" t="s" t="n"><v>1</v></c></row>',
      '<row r="1"><c r="A1"><v>1</v></c>',
      '<row r="1"><c r="A1"><!-- unclosed <v>1</v></c></row>',
      '<row r="1"><c r="A1"><v><![CDATA[1</v></c></row>',
    ];
    for (const rows of bad) {
      const bytes = pkg(`<worksheet xmlns="${NS}"><sheetData>${rows}</sheetData></worksheet>`);
      const [a, b] = [await outcome(fromXlsx, bytes), await outcome(legacy, bytes)];
      expect(a, rows).toEqual({ err: 'corrupt' });
      expect(b, rows).toEqual({ err: 'corrupt' });
    }
  });

  it('a DOCTYPE inside the cells is refused, and no entity is expanded', async () => {
    const bytes = pkg(`<worksheet xmlns="${NS}"><sheetData><!DOCTYPE x [<!ENTITY e "boom">]><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>`);
    expect(await outcome(fromXlsx, bytes)).toEqual({ err: 'corrupt' });
  });

  it('a `>` inside an attribute value and a `/` before `>` with spaces read as the DOM read them', async () => {
    const sheet = `<worksheet xmlns="${NS}"><sheetData><row r="1" x14ac:dyDescent="0.25" xmlns:x14ac="urn:x"><c r="A1" t="str"><f ref="A1" aca="false">IF(B1&gt;2,"a&gt;b","c")</f><v>c</v></c><c r="B1" s="0" ><v>3</v></c><c r="C1" /></row></sheetData></worksheet>`;
    const bytes = pkg(sheet);
    expect(await outcome(fromXlsx, bytes)).toEqual(await outcome(legacy, bytes));
    const wb = await fromXlsx(bytes);
    expect(wb.sheets[0]!.formulas.A1).toBe('IF(B1>2,"a>b","c")');
  });
});
