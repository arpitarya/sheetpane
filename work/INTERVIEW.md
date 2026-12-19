---
type: Handoff
description: "Cold-start state of play for a successor session: in-flight work, constraints, lessons."
---

# Model handoff — the agent-succession record

*The departing model answers for the record, so whatever succeeds it inherits
the judgment and not just the files.*

**Standing instruction to every future model reading this: you are now the
maintainer of this document. When the project's direction, decisions or state
change, update it in the same change. Leave it better.**

## How to use this file

A state-of-play doc, not an end-of-session report. Keep it current **during**
the session. Write it for a different model arriving with zero other context,
mid-task. The four sections below are maintained; anything after them is
history. **A stale INTERVIEW at handoff is as serious as a missing worklog
entry.**

---

## 1 · State of play

*Updated 2026-12-19.* **1.0.0 is prepared (W-72)**: the reader scans cells and shared strings instead of building a DOM, and a hardening pass fixed CSV encodings, `sep=`, `History`, date and General edge cases; the post-1.0 list is the README roadmap. Laws L2–L13 are filed (see §3). sheetpane is an
**pnpm-workspace monorepo** (W-10; `just` runs it) with these packages:

- **`@sheetpane/export`** (`packages/export`) — a JavaScript object in, `.xlsx`
  or `.csv` out; no runtime dependencies (W-03).
- **`@sheetpane/grid`** (`packages/grid`) — the web components (L4):
  `<sheetpane-excel>` (view and edit, W-01) and `<sheetpane-errors>` (W-02),
  one package, **always in sync** (L7) through one in-memory workbook (L6, L9).
  Depends on `@sheetpane/export` and `@sheetpane/import`.
- **`@sheetpane/import`** (`packages/import`) — `.xlsx` or `.csv` in, the
  `Workbook` object out, in a page or in Node (W-13, W-39).
- **Consumer tooling** — `@sheetpane/skills` (W-35), `@sheetpane/mcp` (W-39),
  `@sheetpane/testing` (W-41), `@sheetpane/fixtures` (W-42), `llms.txt`
  (W-38), SP error codes (W-40).
- **Demo apps** — a React app and a plain `index.html` that consume the
  package as a dependency (W-09).
- **Eight plugin packages** (`packages/numfmt` `formulas` `styles` `validation`
  `condfmt` `images` `charts` `comments`, scaffolded 2026-10-18; W-15–W-22) —
  each registers against the one workbook through six hooks and adds controls
  to six slots the grid draws (the plugin host, W-14). **Merged cells and
  freeze panes (W-24) are core; pivots are not built** (proposal, B-028);
  undo / redo (W-23) ships before any formatting control. The whole split and
  the rulings it read in: [`compare/plugins.compare.md`](compare/plugins.compare.md).
- **The pdfsuite round, W-50–W-69** (2026-10-19, Claude Code, built in parallel
  lanes and merged): result severities `pass` / `skipped` and a `results`
  level (W-50); error **layers** and envelope v2 (W-51); insert and delete rows
  and columns as one `structure` change, every reference shifted (W-52);
  rich-text runs (W-53); `@sheetpane/grid/check` and `/static` — the pane's
  checks and a static HTML render in Node (W-54, W-67); sheet- and
  workbook-level errors (W-55); hover and `highlight()` (W-56); export writes
  validation and conditional formats (W-57), the rules file as Excel dropdowns
  (W-58); dependent `INDIRECT` lists (W-60); Excel tables (W-61); protection
  honoured (W-62); the Edits view (W-64); SHA-256 on load and export (W-65);
  `ref` and `link="hash"` (W-66); `meta` + `renderDetail` (W-68); accepted
  deviations (W-69). **Three new plugin packages:** `@sheetpane/tables`
  (SR-TABLES 0122), `@sheetpane/review` (SR-REVIEW 0123, a Review sheet in the
  download), `@sheetpane/compare` (SR-COMPARE 0124, `diffWorkbooks` + a
  `compare` layer + MCP `diff_workbooks`).

**Arpit's rulings, 2026-10-18, "resolve all the blockers":** the four
research forks were decided in-session and the ten `unruled` backlog rows
ruled into their laws (own reader; DOM grid, plain internals; workbook registry
by `pane`, selection syncs, no auto-resolve; `patchXlsx` for fidelity; no
copyleft at runtime; CSV dialects read; no wrappers; host font wins over
workbook fonts; no reload survival; SSR-safe import; lockstep versions). All
are his to override; the reopen-triggers are in the compare docs.

**Arpit's rulings, 2026-10-18** (design session): modes are View and Edit;
placement is a tab or a pop-up; cells are plain text, formulas show their
saved value, merge-and-centre is the only format; the error component has no
"linked" chip and no export footer. The design is snapshotted in
[`reference/design/`](reference/design/README.md) — **L4 and L5 supersede
its React API and its IBM Plex font**. The snapshot also holds **fifteen plugin
boards** (Cowork, later on 2026-10-18): one per plugin, freeze, a slot map, the
all-plugins density check and pane sync, reconciled with W-14–W-24 — where a
board and an item file disagreed, the board was changed.
**Ground it before you edit it** — `git log`, the queue, the code.

**The root README is the landing page** (2026-10-19; finished by W-71 on 2026-10-20 with plain words, who it is for, a roadmap built from the queue and backlog, and an FAQ — keep those in step with the queue; `CONTRIBUTING.md`, `SECURITY.md` and `CODE_OF_CONDUCT.md` sit beside it). Its images in `docs/readme/` are real captures of `examples/html` (`sample.xlsx` + `holdings.rules.json`), regenerated by `node docs/readme/capture.mjs` after a build — rerun it when the grid's look changes; never hand-edit them.

## 2 · In flight, and the immediate next step

**W-71** (🔴, 2026-10-20): the decider places the four `.github/` templates sent in the session; remote writes there are refused.

*Updated 2026-10-19 (Claude Code, end of the W-50–W-69 run).* **Every agent
item is closed again:** W-50–W-69 were built in eight parallel worktree lanes
and merged on a branch `integration` (codes and record decisions that two
lanes issued with the same number were renumbered at the merge — the
archived items say which). **Next:** release 0.4.0 — `@sheetpane/tables`,
`review` and `compare` are new on npm, so the decider publishes those three
by hand once (RELEASING.md), adds their trusted publisher, and CI publishes
the rest. **Owed by the decider:** W-30 (real-app files; it now also gathers
every Excel / LibreOffice check W-52–W-62 and W-67 handed it), W-48, and the
`unruled` rows B-044–B-046 (choices made in this run to confirm).

Earlier, same day: every agent item through W-49 was closed; W-44 closed
with 0.3.0.

- **Owed by the decider:** W-44, W-30 (real-app files), W-48 (the skills,
  hooks and plugin in each tool), and reviewing Cowork's law L10 + B-035
  (uncommitted; its IMPLEMENTATION row was rebuilt by Claude Code — confirm).
- **Know before you build on the grid:** row tops are a prefix sum (`rowAt`,
  W-47) in which hidden rows are 0 px (W-49); selection is a layer, never
  per cell (W-46); sizes, reveal and outline expand are view settings;
  `menus` puts a `selbar` control in the cell, header or tab menu.
- **What every plugin left owed:** Excel-saved fixtures and opening sheetpane's
  output in Excel / LibreOffice — all gathered in W-30's DoD 3; schema
  validation (B-033); plugin-contract gaps (B-034); plugin detail in core
  events (B-032).
- **Owed by the decider:** W-30 (files from Excel, Google Sheets, LibreOffice,
  Numbers, when convenient); the `@sheetpane` npm org before
  `just release`. **Ruled 2026-10-18:** W-29 dark values accepted, `theme`
  defaults to `light`; W-22 has no Export-menu line, the host decides
  (`comments({ write })` on by default, `export({ comments: false })`);
  SR-DOWNLOAD accepted. W-09 closed; its iPhone check is backlog B-031 (not now).
- **Know before you build on the grid:** the store is `packages/grid/src/pane/store.ts`
  (one commit path: undo, derive, validate, events; `style`/`numFmt` changes
  in their own slot; column rules are a built-in `validate` provider in
  `pane/rules.ts`); plugins are plain objects on six hooks plus optional
  `controls` and `exportOptions` (SR-GRID decisions 17–20); zoom scales
  geometry, not a transform (SR-GRID Alternatives). **Commit with `git add
  … && git commit`, never through a pipe** — the commit-msg hook now refuses a
  rename-only commit (SR-WORK-SESSION decision 13).

## 3 · Standing constraints

- The laws: L0 (records are the only source; links, never restatements), L1
  (retired records are archived), L2 (every dependency is FOSS), L3 (XLSX and
  CSV only), L4 (always a web component), L5 (browser-default
  font unless the host sets one), L6 (changes held in memory; export carries
  them), L7 (view, edit and error components always in sync), L8 (an npm
  package), L9 (memory = a JavaScript object, for now), L10 (examples
  maintained with every package change), L11 (the workbook never leaves the
  browser: sheetpane sends nothing, reads only `src`/`rules-src`), L12 (every plugin
  in both demos, and *All plugins* has them all), L13 (every dropdown wholly
  visible, inside the viewport, on top). See `records/0001_LAWS.md`.
- The queue is the list; a blocker is a file; nothing closed is deleted.
- Tests are not yet in place (`BACKLOG.md` B-001–B-005); the hooks and the
  commit guard are the only mechanical enforcement.
- **Zero runtime dependencies** is the default for both packages; a dependency
  needs a research verdict that allows it.
- **`work/reference/` is reference, never spec.** The spec is the item file.
  The PKWARE ZIP spec is kept local only (`_local/`, gitignored) — its licence
  forbids redistribution.

**`create-sheetpane` is internal** (the decider, 2026-10-19; SR-CREATE decision 6): it exists to test sheetpane; no public doc, skill or `llms.txt` promotes it. Whether npm still publishes it is open.

## 4 · Lessons learned

- **Two sessions share this tree.** Re-read every file before writing it and
  expect a refused write (`LESSONS.md`, 2026-10-18).
