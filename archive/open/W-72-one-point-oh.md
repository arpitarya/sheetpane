---
type: Handoff
name: W-72
description: "Arpit, 2026-12-19: the 1.0 major release, with must-haves only: fast xlsx import, a hard edge-case pass with fixes, the accessibility gap, and every package at 1.0.0. The good-to-haves wait until after 1.0."
item: W-72
filed: 2026-12-19
filed_by: "Arpit (Claude project thread, claude-opus-5-5)"
updated: 2026-12-19
updated_by: "Claude Code (claude-opus-5-5)"
ball: agent
closed: 2026-12-19
closed_by: "Claude Code (claude-opus-5-5)"
---

# W-72 — 1.0: fast import, a hardening pass, and the major version

## At a glance

| step | what we do | what it gives us | state |
|---|---|---|---|
| 1 | Read a sheet's cells and the shared strings with a forward scanner instead of a DOM | large files open several times faster | ✅ |
| 2 | Prove the new reader reads what the old one read, on random and malformed files | no silent change in what a file says | ✅ |
| 3 | Probe CSV, number display, export and patch at their edges; fix what is wrong | the bugs a 1.0 user would hit first | ✅ |
| 4 | Make the errors panel's screen-reader names match the screen (B-037) | the one axe rule no longer switched off | ✅ |
| 5 | Every package to 1.0.0, the changelog, the records | a major release ready to publish | ✅ (publishing is the decider's) |

**Arpit, 2026-12-19:** *"implement whatever is absolutely needed. the must have feature the good to have features lets implement it after the first major release. run as much test as possible most difficult ones as well. and edge cases too fix them and upgrade the version. lets aim for a major release"*. This followed the proposal *sheetpane: improvements and host customisation proposal* (a Claude Doc, the same day).

**Must-have, for this reading:** anything a 1.0 user hits first (speed on a big file, a wrong value, an accessibility failure) and anything that would be a breaking change later. The proposal's additive items wait: host strings and locale, toolbar and menu customisation, sort and filter in View, reading in a Worker with progress. They are on the README's roadmap.

**Model:** Opus: a reader rewrite that must not change one value.

## Goal

1.0.0 with the reader fast on large sheets and the edge cases found by a deliberate hard-test pass fixed. Nothing is published to npm without the decider.

## Definition of done

| DoD | what | state |
|---|---|---|
| 1 · scanner | `scan.ts`; `<sheetData>` and `sharedStrings.xml` read by it; rich strings batch-read by the DOM path | ✅ |
| 2 · parity | `test/legacy-xlsx.ts` (the v0.5.1 reader) as oracle; `scan-parity.test.ts`: 400 random workbooks per run (5,000 once, by hand), malformed cells refused as `corrupt`, DOCTYPE refused | ✅ |
| 3 · speed | `perf.test.ts`: 200,000 cells at least 3× faster than the v0.5.1 reader on the same bytes (5.1× measured in Chromium); 1M cells about 1.6 s in Node | ✅ |
| 4 · hard tests | `hard.test.ts`, `basics.test.ts`: UTF-16 and Windows-1252 CSV, `sep=`, `History`, dates after 9999, General rounding, edge numbers and 32,767-character text round-tripped | ✅ |
| 5 · B-037 | label-in-name passes; the rule is on in every axe test | ✅ |
| 6 · version | `node scripts/release.mjs 1.0.0`; 193 version sites agree; CHANGELOG 1.0.0 | ✅ |
| 7 · W-70 | Firefox and WebKit could not be installed on this machine (their download hosts are blocked here); W-70 stays open | ➡ W-70 |

## Blockers

None. Publishing (`just publish 1.0.0`) is the decider's step after the PR merges.

## Record affected

SR-IMPORT decisions 4, 5 and 8; SR-EXPORT (sheet names); SR-ERRORS Consequences (B-037 closed).

## Hazards

- The scanner and the DOM path must agree on every value: the parity fuzzer is the guard; keep `legacy-xlsx.ts` until the reader changes on purpose.
- Two style tests and the static-render fidelity test fail on an older Chromium (1243) than the lockfile's Playwright expects; CI's Chromium is the reference.

## Reference

`packages/import/src/scan.ts`, `packages/import/src/xlsx.ts`, `packages/import/src/csv.ts`, `packages/import/src/numfmt.ts`, `packages/export/src/validate.ts`, `packages/grid/src/errors/element.ts`.
