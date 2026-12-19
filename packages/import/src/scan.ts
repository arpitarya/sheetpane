// A forward scanner for the two parts that hold nearly all of a workbook's bytes — a sheet's
// `<sheetData>` and `sharedStrings.xml` (W-72). Building a DOM for them cost half of a large
// load and walking it the other half; this reads the text once, left to right, and hands back
// only what the reader keeps. Every other part (and the rest of a sheet, which is small) still
// goes through `parseXml`, so the reader has one meaning for every element.
//
// It checks what the DOM path checked: tags must nest and close, attributes must be quoted,
// entities must be the five XML ones or a character reference, and no DOCTYPE is read — a
// malformed part is refused as `corrupt`, never half-read. Anything rich (`<r>` runs, phonetic
// `<rPh>`) is handed back as raw XML for the DOM path, so rich text keeps one implementation.

/** A tag's attributes, flat: `[name, value, name, value, …]`, values decoded. */
export type Attrs = string[];

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

/** Decodes the five XML entities and character references; throws on anything else. */
export function decodeEntities(s: string): string {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&([^;&\s]*);?/g, (whole, name: string) => {
    if (!whole.endsWith(';')) throw new Error('a bare &');
    if (name[0] === '#') {
      const cp = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) throw new Error(`a bad character reference &${name};`);
      return String.fromCodePoint(cp);
    }
    const v = ENTITIES[name];
    if (v === undefined) throw new Error(`an unknown entity &${name};`);
    return v;
  });
}

/** Text content as a DOM would hold it: line ends normalised to `\n`, entities decoded. */
export function textOf(raw: string): string {
  return decodeEntities(raw.indexOf('\r') < 0 ? raw : raw.replace(/\r\n?/g, '\n'));
}

/** An attribute value as a DOM would hold it: literal tabs and line ends become spaces, then entities decoded. */
function attrValue(raw: string): string {
  return decodeEntities(/[\t\n\r]/.test(raw) ? raw.replace(/\r\n|[\t\n\r]/g, ' ') : raw);
}

/** The local part of a tag name: `x:row` → `row`. */
const local = (name: string) => { const i = name.indexOf(':'); return i < 0 ? name : name.slice(i + 1); };

/** One tag, as the scanner reports it. */
export interface Tag {
  /** `start`, `end` or `empty` (a self-closing start tag). */
  kind: 'start' | 'end' | 'empty';
  /** The local name (`row`, `c`, `v`). */
  name: string;
  /** Index of the `<` that opens the tag. */
  at: number;
  /** Index just past the `>` that closes the tag. */
  end: number;
}

/**
 * Walks `text[from, to)` tag by tag, checking nesting, calling `onTag` for every tag and `onText` for every run of
 * character data (CDATA included, comments and processing instructions skipped). Attributes are parsed into `attrs`
 * only when `wantAttrs(name)` says so.
 *
 * @throws Error with a short reason when the slice is not well-formed XML.
 */
export function scan(
  text: string, from: number, to: number,
  onTag: (t: Tag, attrs: Attrs | undefined) => void,
  onText: (raw: string, cdata: boolean) => void,
  wantAttrs: (name: string) => boolean,
): void {
  const stack: string[] = [];
  let i = from;
  const fail = (why: string): never => { throw new Error(why); };
  while (i < to) {
    const lt = text.indexOf('<', i);
    if (lt < 0 || lt >= to) { if (i < to) onText(text.slice(i, to), false); break; }
    if (lt > i) onText(text.slice(i, lt), false);
    const c1 = text.charCodeAt(lt + 1);
    if (c1 === 63 /* ? */) { const e = text.indexOf('?>', lt + 2); if (e < 0 || e >= to) fail('an unclosed processing instruction'); i = e + 2; continue; }
    if (c1 === 33 /* ! */) {
      if (text.startsWith('<!--', lt)) { const e = text.indexOf('-->', lt + 4); if (e < 0 || e >= to) fail('an unclosed comment'); i = e + 3; continue; }
      if (text.startsWith('<![CDATA[', lt)) {
        const e = text.indexOf(']]>', lt + 9); if (e < 0 || e >= to) fail('an unclosed CDATA section');
        onText(text.slice(lt + 9, e), true); i = e + 3; continue;
      }
      fail('a DOCTYPE or declaration (not read, so no entity is ever expanded)');
    }
    if (c1 === 47 /* / */) {
      const e = text.indexOf('>', lt + 2); if (e < 0 || e >= to) fail('an unclosed end tag');
      const full = text.slice(lt + 2, e).trim();
      const open = stack.pop();
      if (open !== full) fail(`</${full}> does not close <${open ?? ''}>`);
      onTag({ kind: 'end', name: local(full), at: lt, end: e + 1 }, undefined);
      i = e + 1; continue;
    }
    // a start tag: its name, then attributes up to `>` or `/>`, quotes respected
    let j = lt + 1;
    while (j < to) { const ch = text.charCodeAt(j); if (ch === 32 || ch === 9 || ch === 10 || ch === 13 || ch === 62 || ch === 47) break; j++; }
    const full = text.slice(lt + 1, j);
    if (!full) fail('a tag with no name');
    const name = local(full);
    const attrs: Attrs | undefined = wantAttrs(name) ? [] : undefined;
    let closed = false;
    for (;;) {
      while (j < to) { const ch = text.charCodeAt(j); if (ch !== 32 && ch !== 9 && ch !== 10 && ch !== 13) break; j++; }
      if (j >= to) fail(`an unclosed <${full}>`);
      const ch = text.charCodeAt(j);
      if (ch === 62 /* > */) { j++; break; }
      if (ch === 47 /* / */) { if (text.charCodeAt(j + 1) !== 62) fail(`a stray / in <${full}>`); j += 2; closed = true; break; }
      const an = j;
      while (j < to) { const c = text.charCodeAt(j); if (c === 61 || c === 32 || c === 9 || c === 10 || c === 13 || c === 62 || c === 47) break; j++; }
      const aname = text.slice(an, j);
      if (!aname) fail(`a bad attribute in <${full}>`);
      while (j < to && /\s/.test(text[j]!)) j++;
      if (text.charCodeAt(j) !== 61) fail(`attribute ${aname} in <${full}> has no value`);
      j++;
      while (j < to && /\s/.test(text[j]!)) j++;
      const q = text[j];
      if (q !== '"' && q !== "'") fail(`attribute ${aname} in <${full}> is not quoted`);
      const end = text.indexOf(q!, j + 1);
      if (end < 0 || end >= to) fail(`attribute ${aname} in <${full}> is not closed`);
      const raw = text.slice(j + 1, end);
      if (raw.indexOf('<') >= 0) fail(`attribute ${aname} in <${full}> holds a <`);
      if (attrs) {
        for (let k = 0; k < attrs.length; k += 2) if (attrs[k] === aname) fail(`attribute ${aname} repeats in <${full}>`);
        attrs.push(aname, attrValue(raw));
      }
      j = end + 1;
    }
    onTag({ kind: closed ? 'empty' : 'start', name, at: lt, end: j }, attrs);
    if (!closed) stack.push(full);
    i = j;
  }
  if (stack.length) fail(`an unclosed <${stack[stack.length - 1]}>`);
}

/** An attribute's value from a flat list, or `null`. Matches the full name (`r`, `t`, `xml:space`). */
export function attr(a: Attrs | undefined, name: string): string | null {
  if (!a) return null;
  for (let k = 0; k < a.length; k += 2) if (a[k] === name) return a[k + 1]!;
  return null;
}

/**
 * The bounds of the first element with this local name: `[start of its tag, end of its close tag]`, the inside
 * `[innerFrom, innerTo)` (empty for a self-closing tag), and its full tag name. Undefined when the part has none.
 * Uses a quick text search, so it only works for elements that do not nest inside themselves (`sheetData`, `sst`).
 */
export function elementBounds(text: string, localName: string): { at: number; end: number; innerFrom: number; innerTo: number; full: string } | undefined {
  const re = new RegExp(`<((?:[A-Za-z_][\\w.-]*:)?${localName})(?=[\\s/>])`, 'g');
  const m = re.exec(text);
  if (!m) return undefined;
  const full = m[1]!;
  // the end of the start tag, quotes respected
  let j = m.index + 1 + full.length, q = '';
  for (; j < text.length; j++) {
    const ch = text[j]!;
    if (q) { if (ch === q) q = ''; continue; }
    if (ch === '"' || ch === "'") { q = ch; continue; }
    if (ch === '>') break;
  }
  if (j >= text.length) return undefined;
  if (text[j - 1] === '/') return { at: m.index, end: j + 1, innerFrom: j + 1, innerTo: j + 1, full };
  const close = `</${full}>`;
  const c = text.indexOf(close, j + 1);
  if (c < 0) return undefined;
  return { at: m.index, end: c + close.length, innerFrom: j + 1, innerTo: c, full };
}

/** The root element's start tag, so a fragment cut from the part can be parsed with its namespace declarations. */
export function rootStartTag(text: string): { open: string; close: string } | undefined {
  let i = 0;
  for (;;) {
    const lt = text.indexOf('<', i);
    if (lt < 0) return undefined;
    const c1 = text[lt + 1];
    if (c1 === '?') { i = text.indexOf('?>', lt) + 2; if (i < 2) return undefined; continue; }
    if (c1 === '!') { const e = text.indexOf('>', lt); if (e < 0) return undefined; i = e + 1; continue; }
    const e = text.indexOf('>', lt);
    if (e < 0) return undefined;
    const name = /^<([^\s/>]+)/.exec(text.slice(lt))?.[1];
    if (!name) return undefined;
    const open = text.slice(lt, e + 1);
    return { open: open.endsWith('/>') ? `${open.slice(0, -2)}>` : open, close: `</${name}>` };
  }
}
