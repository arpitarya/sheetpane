// fromCsv: one CSV in, one sheet out (reading verdict decision 3): delimiter
// detected among , ; tab (or named by Excel's `sep=` line); UTF-8 with or without BOM, UTF-16 with a BOM,
// Windows-1252 when the bytes are not UTF-8; CRLF, LF, CR; RFC 4180 quotes.
import { MAX_COLS, MAX_ROWS, type Cell } from '@sheetpane/export';
import { ImportError } from './errors.js';
import type { ImportedWorkbook } from './types.js';

/** A CSV field separator sheetpane detects and reads. */
export type Delimiter = ',' | ';' | '\t';
/** Options for `fromCsv`. */
export interface CsvOptions {
  /** The file name; the sheet is named after it. */
  name?: string;
  /** Skips detection. */
  delimiter?: Delimiter;
}

const CANDIDATES: Delimiter[] = [',', ';', '\t'];

/** Field counts per line for one delimiter over the first `lines` records, quotes respected. */
function counts(text: string, d: string, lines: number): number[] {
  const out: number[] = [];
  let n = 1, q = false;
  for (let i = 0; i < text.length && out.length < lines; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') i++; else q = false; } continue; }
    if (ch === '"') q = true;
    else if (ch === d) n++;
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; out.push(n); n = 1; }
  }
  if (out.length < lines && text.length) out.push(n);
  return out;
}

/**
 * The delimiter that splits the first 20 lines most consistently into more than one field; `,` when none does.
 *
 * @param text - The CSV text.
 * @returns `,`, `;` or tab.
 */
export function detectDelimiter(text: string): Delimiter {
  let best: Delimiter = ',', bestScore = 0, bestWidth = 1;
  for (const d of CANDIDATES) {
    const c = counts(text, d, 20).filter((x, i, a) => !(i === a.length - 1 && x === 1 && a.length > 1));
    if (!c.length) continue;
    const freq = new Map<number, number>();
    for (const x of c) freq.set(x, (freq.get(x) ?? 0) + 1);
    const [width, hits] = [...freq].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]!;
    if (width < 2) continue;
    const score = hits / c.length;
    if (score > bestScore || (score === bestScore && width > bestWidth)) { best = d; bestScore = score; bestWidth = width; }
  }
  return best;
}

/**
 * Splits CSV text into rows of fields in one pass, RFC 4180: `""` inside quotes is a quote; a stray quote mid-field is kept as text.
 * CRLF, LF and CR all end a row; past Excel's limits it throws an `ImportError`.
 *
 * @param text - The CSV text, BOM already removed.
 * @param d - The delimiter.
 * @returns The rows, every field a string.
 */
export function parseCsv(text: string, d: Delimiter): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', q = false, quoted = false;
  const endField = () => { row.push(field); field = ''; quoted = false; };
  const endRow = () => {
    endField();
    if (rows.length >= MAX_ROWS) throw new ImportError('too-large', `the CSV has more than ${MAX_ROWS} rows — refused`);
    if (row.length > MAX_COLS) throw new ImportError('too-large', `row ${rows.length + 1} of the CSV has ${row.length} columns; the limit is ${MAX_COLS} — refused`);
    rows.push(row); row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += ch;
      continue;
    }
    if (ch === '"' && field === '' && !quoted) { q = true; quoted = true; }
    else if (ch === d) endField();
    else if (ch === '\r' || ch === '\n') { if (ch === '\r' && text[i + 1] === '\n') i++; endRow(); }
    else field += ch;
  }
  if (field !== '' || row.length || quoted) endRow();
  return rows;
}

/** `s` without leading and trailing runs of `ch`. */
function trimChar(s: string, ch: string): string {
  let a = 0, b = s.length;
  while (a < b && s[a] === ch) a++;
  while (b > a && s[b - 1] === ch) b--;
  return s.slice(a, b);
}

/**
 * A sheet name from a file name: extension dropped, forbidden characters replaced, 31 characters at most.
 *
 * @param file - The file name or path, or `undefined`.
 * @returns The name; `Sheet1` when nothing is left.
 */
export function sheetNameFrom(file: string | undefined): string {
  // the last path segment and the edge quotes are cut by index, not by `^.*[\\/]` or `'+$` (CodeQL js/polynomial-redos)
  const path = file ?? '';
  const leaf = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const base = trimChar(leaf.replace(/\.csv$/i, '').replace(/[[\]:*?/\\]/g, '_'), "'").trim().slice(0, 31).trim();
  if (base.toLowerCase() === 'history') return `${base}_`; // Excel reserves "History" (W-73)
  return base || 'Sheet1';
}

/**
 * A CSV file's bytes as text (W-73): a UTF-8, UTF-16LE or UTF-16BE byte-order mark is honoured; without one the bytes
 * are UTF-8 when they are valid UTF-8, and Windows-1252 otherwise — what Excel on Windows writes for "CSV" — so a
 * file saved in a Western code page opens with its accents instead of replacement characters.
 *
 * @param bytes - The file's bytes.
 * @returns The text, its byte-order mark kept for the caller to drop.
 */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { /* not UTF-8 */ }
  try { return new TextDecoder('windows-1252').decode(bytes); } catch { return new TextDecoder('utf-8').decode(bytes); }
}

/**
 * Reads CSV text into a one-sheet workbook: the delimiter detected, the BOM dropped,
 * every cell text, an empty field `null`.
 *
 * @param input - The CSV text, or a Blob read as UTF-8.
 * @param o - The sheet's name and, to skip detection, the delimiter.
 * @returns The workbook, `source: 'csv'`, with the detected `delimiter`.
 * @see https://github.com/arpitarya/sheetpane/blob/main/records/0104_IMPORT.md
 */
export async function fromCsv(input: string | Blob, o: CsvOptions = {}): Promise<ImportedWorkbook> {
  let text = typeof input === 'string' ? input : decodeCsv(new Uint8Array(await input.arrayBuffer()));
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  // Excel's `sep=` first line names the delimiter and is not data (W-73)
  const sep = /^sep=(.?)(?:\r\n|\r|\n|$)/i.exec(text);
  let named: Delimiter | undefined;
  if (sep) { text = text.slice(sep[0].length); if ((CANDIDATES as string[]).includes(sep[1]!)) named = sep[1] as Delimiter; }
  const delimiter = o.delimiter ?? named ?? detectDelimiter(text);
  const raw = parseCsv(text, delimiter);
  const rows: Cell[][] = raw.map((r) => (r.length === 1 && r[0] === '' ? [] : r.map((s) => (s === '' ? null : s))));
  const name = sheetNameFrom(o.name ?? (typeof File !== 'undefined' && input instanceof File ? input.name : undefined));
  return {
    sheets: [{
      name, rows, text: rows.map((r) => r.map((v) => (v === null ? '' : (v as string)))), path: '', merges: [], columnWidths: [], state: 'visible', hidden: false,
      styleIndex: {}, runs: {}, formulas: {}, freeze: { rows: 0, cols: 0 }, hiddenRows: [], hiddenCols: [], rowOutline: [], colOutline: [], outline: { levelRow: 0, levelCol: 0, summaryBelow: true, summaryRight: true }, rowHeights: [], defaultRowHeight: 15, defaultColWidth: undefined,
      dataValidations: [], conditionalFormats: [], drawings: [], notes: [], threadedComments: [], pivotTables: [], tables: [], rowStyles: [], colStyles: [],
    }],
    source: 'csv', activeSheet: 0, date1904: false,
    styles: { numFmts: {}, cellXfs: [], fonts: [], fills: [], borders: [], dxfs: [] },
    themeColors: [], persons: [], definedNames: [], delimiter,
    part: async () => undefined,
  };
}
