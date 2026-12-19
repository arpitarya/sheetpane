// read(): any upload in — extension and magic bytes both checked (reading verdict decision 4; SR-LAW-3).
import { isZip } from '@sheetpane/export';
import { decodeCsv, fromCsv } from './csv.js';
import { ImportError } from './errors.js';
import { sha256 } from './hash.js';
import type { ImportedWorkbook } from './types.js';
import { cfbRefusal, fromXlsx, isCfb, toBytes, type ReadOptions } from './xlsx.js';

/** Options for `read`: the size limits, and a file name when the source is not a File. */
export interface ReadAnyOptions extends ReadOptions {
  /** The file name, when the source is not a File (decides the extension check and the CSV sheet name). */
  name?: string;
}

/**
 * Reads any upload into the plain workbook: the extension and the first bytes both decide
 * whether it is .xlsx or CSV, and anything else is refused with an `ImportError`.
 * CSV and .xlsx read anywhere — a browser, Node or a worker.
 *
 * @param source - A File, a Blob or the file's bytes.
 * @param o - The file name (when `source` is not a File) and the ZIP size limits.
 * @returns The workbook: raw values, display text, the tables the plugins read, and `sha256` — the
 *   SHA-256 of the bytes read (W-65; absent with a warning, SP-1009, where Web Crypto is missing).
 * @example
 * ```ts
 * import { read } from '@sheetpane/import';
 * const book = await read(file);
 * console.log(book.sheets[0]?.text[0]?.[0]);
 * ```
 * @see https://github.com/arpitarya/sheetpane/blob/main/records/0104_IMPORT.md
 */
export async function read(source: File | Blob | ArrayBuffer | Uint8Array, o: ReadAnyOptions = {}): Promise<ImportedWorkbook> {
  const name = o.name ?? (typeof File !== 'undefined' && source instanceof File ? source.name : undefined);
  const ext = name && /\.([^./\\]+)$/.exec(name)?.[1]?.toLowerCase();
  if (ext && ext !== 'xlsx' && ext !== 'csv') {
    throw new ImportError('unsupported-format', `"${name}" is a .${ext} file — sheetpane opens .xlsx and .csv only`);
  }
  const bytes = await toBytes(source);
  if (isCfb(bytes)) throw cfbRefusal(bytes, name);
  const zip = isZip(bytes);
  if (ext === 'csv' && zip) throw new ImportError('unsupported-format', `"${name}" is named .csv but holds a ZIP archive`);
  let book: ImportedWorkbook;
  if (ext === 'xlsx' || (!ext && zip)) {
    if (!zip) throw new ImportError('not-workbook', `${name ? `"${name}"` : 'this file'} is not an .xlsx workbook`);
    book = await fromXlsx(bytes, o);
  } else {
    if (!ext && !(bytes[0] === 0xff && bytes[1] === 0xfe) && !(bytes[0] === 0xfe && bytes[1] === 0xff) && bytes.subarray(0, 8192).includes(0)) throw new ImportError('unsupported-format', 'this file is neither an .xlsx workbook nor CSV text');
    book = await fromCsv(decodeCsv(bytes), name ? { name } : {});
  }
  // the fingerprint (W-65): once, of the bytes as given — a refused file is not hashed
  const hash = await sha256(bytes);
  if (hash) book.sha256 = hash;
  return book;
}
