// W-73: the edge cases the 1.0 hardening pass found — each was wrong before it was fixed here.
import { describe, expect, it } from 'vitest';
import { toXlsx } from '@sheetpane/export';
import { decodeCsv, formatCode, general, read, sheetNameFrom } from '../src/index.js';

const enc = (s: string) => new TextEncoder().encode(s);
const csvRows = async (bytes: Uint8Array, name = 'a.csv') => (await read(bytes, { name })).sheets[0]!.rows;

describe('CSV encodings (W-73)', () => {
  it('a UTF-16LE file with its BOM reads as text, not as NUL-strewn bytes', async () => {
    const s = 'name,qty\nCafé,2\n';
    const le = new Uint8Array(2 + s.length * 2);
    le[0] = 0xff; le[1] = 0xfe;
    for (let i = 0; i < s.length; i++) { le[2 + i * 2] = s.charCodeAt(i) & 0xff; le[3 + i * 2] = s.charCodeAt(i) >> 8; }
    expect(await csvRows(le)).toEqual([['name', 'qty'], ['Café', '2']]);
    expect(await csvRows(le, undefined as unknown as string)).toEqual([['name', 'qty'], ['Café', '2']]); // no name: not refused as binary
  });
  it('a UTF-16BE file with its BOM reads too', async () => {
    const s = 'a;b\n1;2';
    const be = new Uint8Array(2 + s.length * 2);
    be[0] = 0xfe; be[1] = 0xff;
    for (let i = 0; i < s.length; i++) { be[3 + i * 2] = s.charCodeAt(i); }
    expect(await csvRows(be)).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('bytes that are not UTF-8 read as Windows-1252, as Excel on Windows writes them', async () => {
    expect(await csvRows(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x2c, 0x80, 0x35]))).toEqual([['café', '€5']]);
    expect(decodeCsv(enc('naïve,ok'))).toBe('naïve,ok'); // valid UTF-8 stays UTF-8
  });
  it("Excel's sep= first line names the delimiter and is not a row", async () => {
    expect(await csvRows(enc('sep=;\na;b,c\n1;2,5'))).toEqual([['a', 'b,c'], ['1', '2,5']]);
    expect(await csvRows(enc('\uFEFFSEP=,\r\na;b,c\r\n'))).toEqual([['a;b', 'c']]);
    expect(await csvRows(enc('sep=|\na|b,c'))).toEqual([['a|b', 'c']]); // a delimiter sheetpane does not read: the line goes, detection decides
    expect((await read(enc('sep=\t\na\tb'), { name: 'x.csv' })).delimiter).toBe('\t');
  });
  it('a file named History.csv does not become a sheet Excel refuses', () => {
    expect(sheetNameFrom('History.csv')).toBe('History_');
    expect(sheetNameFrom('history')).toBe('history_');
    expect(sheetNameFrom('Histories.csv')).toBe('Histories');
  });
});

describe('number display at the edges (W-73)', () => {
  it('General goes scientific when rounding carries past 11 digits', () => {
    expect(general(99999999999.5)).toBe('1E+11');
    expect(general(-99999999999.5)).toBe('-1E+11');
    expect(general(12345678901)).toBe('12345678901');
    expect(general(1 / 3)).toBe('0.333333333');
    expect(general(0.1 + 0.2)).toBe('0.3');
  });
  it('a date past 31 December 9999 shows as #, like one before 1900', () => {
    expect(formatCode(2958465, 'm/d/yyyy')).toBe('12/31/9999');
    expect(formatCode(2958465.5, 'm/d/yyyy h:mm')).toBe('12/31/9999 12:00');
    expect(formatCode(2958466, 'm/d/yyyy')).toBe('########');
    expect(formatCode(2957003, 'm/d/yyyy', true)).toBe('12/31/9999');
    expect(formatCode(2957004, 'm/d/yyyy', true)).toBe('########');
    expect(formatCode(-1, 'm/d/yyyy')).toBe('########');
  });
  it('the 1900 leap-year bug and serial 0 read as Excel shows them', () => {
    expect([59, 60, 61].map((n) => formatCode(n, 'm/d/yyyy'))).toEqual(['2/28/1900', '2/29/1900', '3/1/1900']);
    expect(formatCode(0, 'm/d/yyyy')).toBe('1/0/1900');
    expect(formatCode(0, 'm/d/yyyy', true)).toBe('1/1/1904');
  });
});

describe('xlsx values at the edges survive a round trip (W-73)', () => {
  it('the largest exact integers, tiny and huge numbers, -0, and 32,767-character text', async () => {
    const row = [Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER, 5e-324, 1.7976931348623157e308, -0, 'x'.repeat(32767), '', ' ', '\u00a0', '😀'.repeat(3)];
    const wb = await read(await toXlsx({ sheets: [{ name: 'S', rows: [row] }] }), { name: 'a.xlsx' });
    const got = wb.sheets[0]!.rows[0]!;
    expect(got.slice(0, 4)).toEqual(row.slice(0, 4));
    expect(Object.is(got[4], -0) || got[4] === 0).toBe(true);
    expect((got[5] as string).length).toBe(32767);
    expect(got[6] === '' || got[6] === null || got[6] === undefined).toBe(true); // an empty string is no cell
    expect(got.slice(7)).toEqual([' ', '\u00a0', '😀'.repeat(3)]);
  });
});
