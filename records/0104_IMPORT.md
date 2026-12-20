---
type: Standing Record
kind: component
name: SR-IMPORT
title: "SR-IMPORT (0104) — @sheetpane/import: an .xlsx or .csv in, the workbook object out"
description: "The reader: extension and magic bytes checked, .xlsx through the ZIP walk, a forward scanner for cells and shared strings and DOMParser for the rest, .csv through a state machine; raw values beside display text; the parsed tables plugins read."
status: accepted
date: 2026-10-18
feature: reading a workbook
owns: [packages/import/]
laws: [L2, L3, L6, L8]
timestamp: 2026-10-18T13:40:00Z
content_sha: ""
ratifies: W-13
---

# SR-IMPORT — @sheetpane/import

## §1 — For humans

**Upload in, plain object out.** `read(file)` turns an `.xlsx` or `.csv` into
the same object `@sheetpane/export` writes, so a file round-trips. The grid
never parses a file itself; it asks this package.

**Two views of every cell.** `rows` keeps what the file stored (export writes
it back, L6); `text` is what a person sees — a date serial becomes
`30-Sep-2026`.

**It refuses loudly.** Anything that is not `.xlsx` or `.csv` is refused by
name and by its first bytes before anything is parsed (L3), with a typed error
the grid turns into "Can't open this file" or the password state.

```mermaid
flowchart LR
    F["File · Blob · bytes"] --> D{"extension + magic bytes"}
    D -->|other format, OLE, ZIP named .csv| X["ImportError (typed)"]
    D -->|.xlsx| Z["ZIP walk + inflate (from @sheetpane/export)"] --> P["DOMParser: workbook, strings, styles, sheets, parts"]
    D -->|.csv| C["delimiter detect + RFC 4180 state machine"]
    P --> W["ImportedWorkbook: rows + text + plugin tables"]
    C --> W
```

<details>
<summary><b>ASCII twin</b> — the same diagram, for terminals and diffs</summary>

```text
   File/Blob/bytes -> extension + magic bytes --other--> ImportError (typed)
        |.xlsx -> ZIP walk + inflate (export) -> DOMParser -> ImportedWorkbook
        |.csv  -> delimiter detect + RFC 4180 ----------------> ImportedWorkbook
```

</details>

---

## §2 — For agents

### Context

W-13 moved the reader out of `@sheetpane/grid` into its own package (Arpit,
2026-10-18, overriding the reading verdict's decision 5). Decisions 1–4 and 6
of [`xlsx-csv-reading.compare.md`](../work/compare/xlsx-csv-reading.compare.md)
carry over unchanged; the plugins verdict added what plugins read.

### Decision

1. **API:** `read(source, { name?, maxEntrySize?, maxTotalSize? })`,
   `fromXlsx(bytes | Blob)`, `fromCsv(text | Blob, { name?, delimiter? })` →
   `ImportedWorkbook`. Also exported: `detectDelimiter`, `parseCsv`,
   `sheetNameFrom`, `formatCode`, `general`, `inSubset`, `subsetCode`,
   `serialToParts`, `BUILTIN_FORMATS`, `ImportError`, `sha256` (W-65), `cellProtection` (W-62), and every type.
2. **Shape:** each sheet is `@sheetpane/export`'s `Sheet` (`name`, `rows`,
   `merges`, `columnWidths`, `hidden`) plus `text` (same shape as `rows`),
   `path`, `styleIndex`, `runs` (decision 12), `formulas`, `freeze`, `hiddenRows`, `hiddenCols`,
   `state`, `rowOutline`, `colOutline`, `outline`, `autoFilter?` (W-49;
   `hidden` is deprecated in favour of `state`),
   `rowHeights`, `defaultRowHeight`, `defaultColWidth`, `dataValidations`,
   `conditionalFormats` (their types, and the `Dxf` / `Font` / `Fill` /
   `Border` / `Alignment` / `Color` shapes, are `@sheetpane/export`'s,
   re-exported here, so `toXlsx` and `patchXlsx` write what this reads —
   W-57), `drawings`, `notes`, `threadedComments`,
   `pivotTables`, `tables` (W-61, decision 13), `rowStyles`, `colStyles` and
   `protection?` (W-62, decision 15). The workbook adds `source`, `activeSheet`, `date1904`,
   `styles` (`numFmts`, `cellXfs` — each with its `protection?` — `fonts`, `fills`, `borders`, `dxfs`,
   `indexedColors`), `themeColors` (by SpreadsheetML theme index),
   `persons`, `definedNames`, `delimiter` (CSV), `sha256` (`read()` only —
   decision 11), `workbookProtection?` (decision 15) and `part(path)`.
3. **Cells:** `t="s"` / `inlineStr` → the text, phonetic runs left out,
   `_xHHHH_` decoded, its formatted runs in `runs` (decision 12); `str` → the text; `b` → a boolean shown `TRUE` /
   `FALSE`; `e` → the error text; `d` → the ISO string; otherwise a number. A
   formula cell holds its **cached `<v>`**, never evaluated; its formula text
   is in `formulas`, shared formulas expanded with `shiftFormula`.
4. **Display:** a number is formatted when its style's format is a built-in
   id 0–4, 9–22, 37–40, 45–49, or a custom code whose tokens are only
   `0 # , . % y m d h s AM/PM / - : space "literal"` (and `\` escapes,
   sections); otherwise `text` is the stored `<v>` exactly. Known limits of
   the subset, measured against `numfmt` (SR-NUMFMT): scaling commas after the
   decimals (`0.0,,`), digit masks split by literals (`00-00-00`), the padding
   of `# ??/??`. Dates honour the
   1900 leap-year bug and the 1904 system; a date before the epoch or after
   31 December 9999 shows as `########` (W-72). `General` shows up to 10
   significant digits, scientific past 1e11 or when rounding carries it past
   11 digits (`99999999999.5` → `1E+11`, W-72).
5. **CSV:** delimiter detected among `,` `;` tab from the first 20 records
   (the most consistent split into more than one field; `,` when none) —
   unless the first line is Excel's `sep=<c>`, which names it and is not a
   row (a `<c>` sheetpane does not read: the line is dropped and detection
   decides). Bytes are decoded by `decodeCsv` (W-72): a UTF-8, UTF-16LE or
   UTF-16BE BOM is honoured (a UTF-16 file with no name is not refused for
   its NUL bytes); without one, UTF-8 when the bytes are valid UTF-8, else
   Windows-1252. BOM dropped; CRLF, LF and CR; `""` inside quotes; a stray quote mid-field
   kept as text. Every cell is text; an empty field is `null`; an empty line
   is an empty row. The sheet is named after the file (extension dropped,
   forbidden characters → `_`, 31 characters at most, `Sheet1` when empty;
   `History` in any case gets a trailing `_`, because Excel reserves it — W-72).
6. **Refusals** (`ImportError.code`): an extension other than `.xlsx` /
   `.csv` → `unsupported-format` before reading; an OLE header `D0 CF 11 E0`
   → `password-or-legacy`, with `detail: 'password'` when the file holds an
   `EncryptedPackage` stream and `'legacy'` otherwise; a ZIP named `.csv` or a workbook part whose
   content type is not `…sheet.main+xml` (`.xlsm`, `.xltx`) →
   `unsupported-format`; no workbook part, or `.xlsx` bytes that are not a ZIP
   → `not-workbook`; ZIP64, over 512 MB in a part or 1 GB in all, past
   1,048,576 rows or 16,384 columns → `too-large`; bad DEFLATE, CRC or XML →
   `corrupt` (`needs-dom`, SP-1008, is retired — decision 8). No name and no ZIP:
   NUL bytes in the first 8 KB → `unsupported-format`, else CSV.
7. **Sheets:** every worksheet in workbook order. `state` is `<sheet state>`
   (`visible`, `hidden`, `veryHidden`; anything else is `visible`); `hidden`
   is kept, equal to `state !== 'visible'` and deprecated, for one minor
   release (W-49). Chartsheets and dialog sheets are skipped (they hold no
   cells); `activeSheet` follows the kept list.
8. **Runtimes:** CSV and `.xlsx` read anywhere. `.xlsx` parts are parsed
   with `DOMParser` where the runtime has it, else with the built-in reader
   (`minixml.ts`): the DOM subset the reader touches, prefixes kept, a DOCTYPE
   refused so no entity is ever expanded, malformed XML → `corrupt`. W-39
   (the MCP server reads workbooks in Node) retired `needs-dom` / SP-1008.
   Importing the package in Node is safe (SR-LAW-8).
   **The two big parts are scanned, not parsed (W-72):** a sheet's
   `<sheetData>` and `sharedStrings.xml` go through `scan.ts`, a forward
   scanner that reads the text once and keeps only what the reader keeps;
   the rest of each part (small) goes through the path above with the cells
   cut out. The scanner checks what the DOM did — tags nest and close,
   attributes quoted and not repeated, only the five XML entities and
   character references, no DOCTYPE — and refuses anything else as
   `corrupt`. A string with runs or phonetic text (`<r>`, `<rPh>`) is cut
   out and read by the DOM path in one batch per part, so rich text keeps
   one reader. The v0.5.1 reader is kept as a test oracle
   (`test/legacy-xlsx.ts`): random sheets and string tables must read
   identically (`scan-parity.test.ts`), and a 200,000-cell sheet must read
   at least 2× faster (`perf.test.ts`; 5× in Chromium when measured, 2.8× on
   a shared GitHub runner, which failed the 3× floor first set; about
   1.6 s for 1M cells in Node where it was 15 s for the DOM reader).
9. **One implementation:** ZIP, inflate, CRC-32, A1 helpers and
   `shiftFormula` come from `@sheetpane/export` — the only runtime dependency.

10. **What a sheet hides (W-49):** `hiddenRows` / `hiddenCols` are 0-based
    and sorted; a row is hidden by `hidden="1"` or `ht="0"`, a column by
    `hidden="1"` or `width="0"` on its `<col>`, spans expanded per column.
    `rowOutline` / `colOutline` are sparse `{ level, collapsed? }` arrays
    (index 0 = row 1 / column A), an entry only when the level is above 0 or
    `collapsed="1"`, levels clamped to 0–7. `outline` is `{ levelRow,
    levelCol, summaryBelow, summaryRight }` — the levels from `sheetFormatPr
    outlineLevelRow/Col` (else the deepest read), the flags from
    `sheetPr/outlinePr` (default `true`). `autoFilter` is `<autoFilter ref>`,
    absent when there is none, so the grid can tell a filtered row from a
    hidden one. A CSV hides nothing (`state: 'visible'`, empty lists, outline
    `{0, 0, true, true}`). The built-in XML reader reads the same (a parity
    test).

11. **The file's fingerprint (W-65):** `read()` sets `sha256` — the SHA-256
    of the bytes it was given, 64 lowercase hex digits — once, after the file
    parsed (a refused file is not hashed). `fromXlsx` / `fromCsv` do not set
    it (they may be given text or a part, not the file). The digest is Web
    Crypto's `crypto.subtle.digest('SHA-256')` — no dependency (L2); every
    modern browser on a secure page, Node 20 and later. Where `crypto.subtle`
    is missing (a page that is not a secure context) or the digest fails,
    `sha256` is absent and `console.warn` carries SP-1009 — **never a
    substitute hash**, so nothing claims a provenance it does not have. The
    helper is exported as `sha256(bytes | ArrayBuffer | Blob)` →
    `Promise<string | undefined>`; the grid hashes its exports with it
    (SR-GRID decision 6). Hashing is once per read or write, never per edit.

12. **Rich text (W-53):** `runs` maps a cell to its string's runs —
    `TextRun` `{ text, b?, i?, u?, strike?, color?, sz?, vertAlign? }` from
    each `<r>` and its `<rPr>`, through the same font reader as `styles.xml`
    — for shared (`<si>`) and inline (`<is>`) strings alike. **Only a rich
    string is listed:** two or more runs, or one run that carries formatting
    (a lone unformatted run, and a plain `<t>`, are not). A run with no
    `<rPr>` is `{ text }` alone (it takes the cell's font). Phonetic runs
    (`<rPh>`) are never runs; the family (`<rFont>`) is never read (L5). The
    runs' text joined is the cell's value — `rows` and `text` are unchanged.
    Cells sharing a string share one array (memory). A CSV has `{}`. The
    built-in XML reader reads the same (a parity test). The grid draws runs
    through the `decorate` hook (SR-GRID decision 17, SR-STYLES decision 9);
    an edit writes plain text, and an untouched rich cell is never rewritten
    (`patchXlsx` keeps `sharedStrings.xml` and the cell as they were).

13. **Excel tables (W-61):** `tables` lists the sheet's tables in
    `<tableParts>` order, each read from its own part
    (`xl/tables/tableN.xml`) through the sheet's relationship; a part or
    relationship that is missing is skipped. A `Table` is `{ name, id, ref,
    headerRowCount, totalsRowCount, columns, style, autoFilter?, path }`:
    `name` is `displayName` (the name structured references use; `name`
    when it is absent), `ref` the whole table, header and totals rows
    included, `headerRowCount` default 1, `totalsRowCount` default 0;
    `columns` are `{ name, totalsRowFunction?, totalsRowLabel? }` with
    `_xHHHH_` decoded; `style` is `tableStyleInfo`'s `name?` and its four
    switches (`showFirstColumn`, `showLastColumn`, `showRowStripes`,
    `showColumnStripes`, default `false`). A CSV has none. The built-in XML
    reader reads the same (a parity test).

14. **Rows and columns inserted or deleted (W-52):**
    `restructureWorkbook(book, op)` returns a new `ImportedWorkbook` (the one
    given is never changed) with every table moved by SR-EXPORT decision
    11's shift: `rows` and `text` spliced (a row or sheet ends at its last
    value, as a read leaves it), `styleIndex` and `formulas` rekeyed, every
    sheet's formulas, validation and conditional-format formulas and the
    defined names rewritten, `merges`, `freeze`, `hiddenRows` / `hiddenCols`,
    `rowOutline` / `colOutline`, `rowHeights`, `columnWidths`, `autoFilter`,
    `dataValidations` / `conditionalFormats` sqrefs, drawing anchors, notes,
    threaded comments and pivot tables moved, and `part()` serving chart
    parts with their series moved. `PivotTable.source` (W-52) is the cache's
    `worksheetSource` (`{ sheet, ref }`), read so a move of it can be
    refused. **Tables (W-61, decision 13):** `shiftTables(sheet, op)` moves
    each table's `ref` and its own `autoFilter` with their cells, and a delete
    of columns inside a table drops those `columns` — as `patchXlsx` moves
    the table parts (SR-EXPORT decision 11). A cut a table cannot follow
    (`tableRefusal`: all of it, its header or totals row, every data row, or
    columns inserted inside it) is the one thing it refuses, as `patchXlsx`
    does: `ExportError` `bad-structure` (SP-2016). Everything else — a merge
    cut, a pivot moved — it does not check; the grid's store asks first.
15. **Protection (W-62):** what the file protects is read; **the password
    never is** — only whether one is stored (`hasPassword`: a `password` /
    `hashValue` on a sheet, a `workbookPassword` / `workbookHashValue` on the
    workbook). A sheet's `protection` is present only while
    `<sheetProtection sheet="1">`: its fifteen switches as the file stores
    them — **`true` means the action is refused while the sheet is
    protected** — with the schema's defaults (`objects`, `scenarios`,
    `selectLockedCells`, `selectUnlockedCells` `false`; `formatCells`,
    `formatColumns`, `formatRows`, `insertColumns`, `insertRows`,
    `insertHyperlinks`, `deleteColumns`, `deleteRows`, `sort`,
    `autoFilter`, `pivotTables` `true`). The workbook's
    `workbookProtection` is `{ lockStructure, lockWindows, hasPassword }`,
    present when the file has `<workbookProtection>`. Each `cellXfs` entry
    carries `protection: { locked, hidden }` when its `<xf>` has a
    `<protection>` child (and `applyProtection`); absent means locked and
    not hidden, Excel's default. `rowStyles` (a `<row s>` with
    `customFormat="1"`) and `colStyles` (`<col style>`, spans expanded) are
    sparse, index 0 = row 1 / column A — the formats an empty cell takes.
    **`cellProtection(sheet, styles, row, col)`** is a cell's effective
    `{ locked, hidden }`: the cell's own format when the file stores the
    cell, else its row's, else its column's, else the default (`cellXfs[0]`).
    A CSV has none (`rowStyles` and `colStyles` `[]`). `patchXlsx` never
    writes `<sheetProtection>`, `<workbookProtection>` or `<protection>`, so
    a download keeps them as they were (SR-EXPORT). The built-in XML reader
    reads the same (a parity test). What the grid does with it: SR-GRID
    decision 21e.

**Codes (W-40):** `ImportError` gains `spCode` and `spDetail` (`code` unchanged); `password-or-legacy` maps to SP-1002, SP-1003 or SP-1004 by what the reader found (SR-CODES).

### Consequences

- **Enforced today:** `just test-pkg import` — Chromium per push, WebKit and
  Firefox nightly: the design sample and a round-trip property through
  `toXlsx`; an ExcelJS-written fixture (formats, dates, shared formulas,
  merges, hidden sheet / row / column, freeze, validations, conditional
  formats, a note, a picture), a 1904 fixture; hand-written edge packages
  (every refusal, prefixed namespaces, phonetic runs, `x14` validations,
  threaded comments and persons, a pivot location, a chartsheet); CSV
  dialects, a round-trip property with `toCsv`, the 250,000-row CSV (136 ms in
  Chromium on Arpit's MacBook). `test/ssr.test.ts` imports it in Node.
  `hash.test.ts` (W-65): the FIPS 180-2 vectors (`abc`, the empty message, the
  448-bit message) on bytes, a view, an `ArrayBuffer` and a Blob; `read()` of a
  CSV and an `.xlsx` however passed; no `crypto` or a failing digest → absent
  with SP-1009.
  `runs.test.ts` (W-53): runs of shared and inline strings, every run
  property, phonetic runs left out, a lone run listed only when formatted,
  shared arrays, CSV `{}`, and DOMParser–built-in reader parity.
  `protection.test.ts` (W-62): every sheet switch and its default, a
  `sheet="0"` and a missing element, the workbook lock, the password noticed
  and never in the object, each format's `<protection>`, row and column
  formats, `cellProtection`'s order, a CSV; `patchXlsx` with an edit, a
  freeze and a hidden row keeps both protection elements and `styles.xml`
  byte for byte; parity.
- **W-52:** `shift.test.ts` (10; with W-61, the tables moved, the refusals, and each
  operation's tables read as the moved file's) — each table moved by an insert and a
  delete on both axes, chart parts served moved, the upload untouched, and
  the fast-check property `restructureWorkbook(read(file), ops)` ≡
  `read(patchXlsx(file, [], { structure: ops }))` over random operations.
- **Owed by the decider:** files saved by Excel, Google Sheets, LibreOffice
  and Numbers (W-30) — none of those programs is on the build machine.
  A rich-text cell saved by Excel is part of it (W-30 DoD 3).
  Until then the reader is proven on ExcelJS output and hand-written XML, and
  the reading verdict's "1 in 100" trigger cannot be measured.
- Non-UTF-8 CSV (Windows-1252) decodes with replacement characters; the
  verdict names UTF-8 only.

### Alternatives considered

- A library reader (SheetJS, ExcelJS) — rejected by the reading verdict.
- Typed CSV cells (numbers from numerals) — rejected: "plain text, as stored";
  a typed reading is a plugin's job.

### Reference (required)

- [`packages/import/src/`](../packages/import/src/) · [`packages/import/test/`](../packages/import/test/)
- [`work/compare/xlsx-csv-reading.compare.md`](../work/compare/xlsx-csv-reading.compare.md)

### Veto condition

**Reopen this decision if:** a real file from Excel, Google Sheets or
LibreOffice is refused or misread and the fix is not a bounded bug, or the
subset misreads more than 1 in 100 numeric cells across the fixtures.

**How to check it:** `just test-pkg import`

---

## References

*Every source this record cites, gathered in one place. An archived document
is never listed here.*

**Records** — [SR-EXPORT](0103_EXPORT.md) · [SR-LAW-3](0005_LAW-3-xlsx-and-csv-only.md) · [SR-LAW-6](0008_LAW-6-edits-in-memory-export-with-changes.md) · [SR-LAW-8](0010_LAW-8-npm-package.md)

**Code**

- [`packages/import/src/read.ts`](../packages/import/src/read.ts) · [`hash.ts`](../packages/import/src/hash.ts) · [`protection.ts`](../packages/import/src/protection.ts) · [`xlsx.ts`](../packages/import/src/xlsx.ts) · [`csv.ts`](../packages/import/src/csv.ts) · [`numfmt.ts`](../packages/import/src/numfmt.ts)

**Project docs**

- [`work/compare/xlsx-csv-reading.compare.md`](../work/compare/xlsx-csv-reading.compare.md) · [`work/compare/plugins.compare.md`](../work/compare/plugins.compare.md) · [`packages/import/test/fixtures/FIXTURES.md`](../packages/import/test/fixtures/FIXTURES.md)
