// W-72: reading a large sheet. Absolute times depend on the machine, so the assertion is relative —
// the forward scanner against the v0.5.1 DOM reader on the same bytes, in the same tab — and the
// times are printed for the record. 200,000 cells keeps the run short; the README's figure is 1M.
import { describe, expect, it } from 'vitest';
import { fromXlsx } from '../src/xlsx.js';
import { fromXlsx as legacy } from './legacy-xlsx.js';
import { pkg, XML } from './helpers.js';

const { NS, R } = XML;
const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';

/** A sheet of `rows` × 20 columns: shared strings, numbers, dates and a shared formula, as Excel writes them. */
export function bigBook(rows: number): Uint8Array {
  const cols = 20, words = 500;
  const sst = Array.from({ length: words }, (_, i) => `<si><t>item ${i} &amp; co</t></si>`).join('');
  const out: string[] = [];
  for (let r = 1; r <= rows; r++) {
    let row = `<row r="${r}" spans="1:${cols}">`;
    for (let c = 0; c < cols; c++) {
      const ref = `${String.fromCharCode(65 + c)}${r}`;
      if (c % 4 === 0) row += `<c r="${ref}" t="s"><v>${(r * 7 + c) % words}</v></c>`;
      else if (c % 4 === 1) row += `<c r="${ref}" s="1"><v>${45000 + (r % 400)}</v></c>`;
      else if (c === 2 && r > 1) row += `<c r="${ref}"><f t="shared" si="0"/><v>${r * 2}</v></c>`;
      else if (c === 2) row += `<c r="${ref}"><f t="shared" ref="C1:C${rows}" si="0">B1*2</f><v>2</v></c>`;
      else row += `<c r="${ref}"><v>${(r * 31 + c * 17) / 8}</v></c>`;
    }
    out.push(`${row}</row>`);
  }
  return pkg(`<worksheet xmlns="${NS}" xmlns:r="${R}"><sheetData>${out.join('')}</sheetData></worksheet>`, {
    'xl/sharedStrings.xml': `<sst xmlns="${NS}" count="${words}" uniqueCount="${words}">${sst}</sst>`,
    'xl/styles.xml': `<styleSheet xmlns="${NS}"><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId3" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
  });
}

const time = async (f: () => Promise<unknown>) => { const t = performance.now(); await f(); return performance.now() - t; };

describe('reading a large sheet (W-72)', () => {
  it('200,000 cells: the same workbook, at least 2× faster than the v0.5.1 DOM reader', async () => {
    const bytes = bigBook(10_000);
    const a = await fromXlsx(bytes), b = await legacy(bytes);
    expect(a.sheets[0]!.rows).toEqual(b.sheets[0]!.rows);
    expect(a.sheets[0]!.text).toEqual(b.sheets[0]!.text);
    expect(a.sheets[0]!.formulas).toEqual(b.sheets[0]!.formulas);
    // best of three each, alternating, so a busy moment hurts both
    const now: number[] = [], then: number[] = [];
    for (let i = 0; i < 3; i++) { now.push(await time(() => fromXlsx(bytes))); then.push(await time(() => legacy(bytes))); }
    const fast = Math.min(...now), slow = Math.min(...then);
    console.log(`fromXlsx 200,000 cells: ${fast.toFixed(0)} ms (v0.5.1 DOM reader: ${slow.toFixed(0)} ms, ${(slow / fast).toFixed(1)}×)`);
    // the floor is 2×, not the 3× first set: shared GitHub runners measured 2.8× (5× in Chromium on a laptop)
    expect(fast * 2).toBeLessThan(slow);
  }, 120_000);
});
