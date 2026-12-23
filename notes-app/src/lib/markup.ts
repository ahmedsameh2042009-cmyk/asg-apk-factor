/** Inline rich-text markup engine.
 *
 * Text inside a block can carry inline formatting using readable markers:
 *   **bold**   *italic*   __underline__   ~~strike~~   `code`
 *   ==highlight==   ==#ffcc00:highlight==
 *   [c:#d93036]colored text[/c]
 *   [link text](https://example.com)
 */

export type MarkKind = 'bold' | 'italic' | 'underline' | 'strike' | 'highlight' | 'color' | 'code' | 'link';

export interface Span {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  highlight?: string;
  color?: string;
  code?: boolean;
  link?: string;
}

export interface TokenRange {
  start: number;
  end: number;
  innerStart: number;
  innerEnd: number;
  kind: MarkKind;
  value?: string;
}

const RE = new RegExp(
  [
    '==(#[0-9a-fA-F]{6}):([^=\n]+)==',
    '==([^=\n]+)==',
    '\\*\\*([^*\n]+)\\*\\*',
    '\\*([^*\n]+)\\*',
    '__([^_\n]+)__',
    '~~([^~\n]+)~~',
    '`([^`\n]+)`',
    '\\[([^\\]\n]*)\\]\\((https?://[^)\s]+|mailto:[^)\s]+|tel:[^)\s]+)\\)',
    '\\[c:(#[0-9a-fA-F]{6})\\]([^\\[\n]+)\\[/c\\]',
    '\\[h(:(#[0-9a-fA-F]{6}))?\\]([^\\[\n]+)\\[/h\\]',
  ].join('|'),
  'g',
);

interface RawMatch {
  0: string;
  index?: number;
  groups: {
    bold?: string; italic?: string; underline?: string; strike?: string; code?: string;
    hlColored?: string; hlColoredText?: string; hl?: string;
    linkText?: string; linkUrl?: string;
    colorValue?: string; colorText?: string;
    hCol?: string; hCol2?: string; hText?: string;
  };
}

function toSpans(text: string): Span[] {
  const spans: Span[] = [];
  let last = 0;
  RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  const raw = RE as unknown as { exec(s: string): RawMatch | null };
  let guard = 0;
  while ((m = raw.exec(text)) !== null && guard++ < 4000) {
    const idx = m.index ?? 0;
    if (idx > last) spans.push({ text: text.slice(last, idx) });
    const g = m.groups;
    const full = m[0];
    if (g.hlColored !== undefined) spans.push({ text: g.hlColoredText ?? '', highlight: g.hlColored });
    else if (g.hl !== undefined) spans.push({ text: g.hl ?? '', highlight: '#FFE380' });
    else if (g.bold !== undefined) spans.push({ text: g.bold ?? '', bold: true });
    else if (g.italic !== undefined) spans.push({ text: g.italic ?? '', italic: true });
    else if (g.underline !== undefined) spans.push({ text: g.underline ?? '', underline: true });
    else if (g.strike !== undefined) spans.push({ text: g.strike ?? '', strike: true });
    else if (g.code !== undefined) spans.push({ text: g.code ?? '', code: true });
    else if (g.linkUrl !== undefined) spans.push({ text: g.linkText || g.linkUrl, link: g.linkUrl });
    else if (g.colorValue !== undefined) spans.push({ text: g.colorText ?? '', color: g.colorValue });
    else if (g.hText !== undefined) spans.push({ text: g.hText ?? '', highlight: g.hCol2 || '#FFE380' });
    else spans.push({ text: full });
    last = idx + full.length;
  }
  if (last < text.length) spans.push({ text: text.slice(last) });
  return spans.filter((s) => s.text.length > 0);
}

const spanCache = new Map<string, Span[]>();

export function parseInline(text: string): Span[] {
  if (!text) return [];
  const cached = spanCache.get(text);
  if (cached) return cached;
  const spans = toSpans(text);
  if (spanCache.size > 600) spanCache.clear();
  spanCache.set(text, spans);
  return spans;
}

export function stripInline(text: string): string {
  return parseInline(text)
    .map((s) => s.text)
    .join('');
}

/** Find all token ranges in a text (used for active-format detection & toolbar state). */
export function tokenRanges(text: string): TokenRange[] {
  const out: TokenRange[] = [];
  RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  const raw = RE as unknown as { exec(s: string): RawMatch | null };
  let guard = 0;
  while ((m = raw.exec(text)) !== null && guard++ < 4000) {
    const idx = m.index ?? 0;
    const g = m.groups;
    let kind: MarkKind = 'bold';
    let value: string | undefined;
    let innerStart = idx;
    let innerEnd = idx + m[0].length;
    if (g.hlColored !== undefined) {
      kind = 'highlight'; value = g.hlColored; innerStart += 10; innerEnd -= 2;
    } else if (g.hl !== undefined) {
      kind = 'highlight'; value = '#FFE380'; innerStart += 2; innerEnd -= 2;
    } else if (g.bold !== undefined) { kind = 'bold'; innerStart += 2; innerEnd -= 2; }
    else if (g.italic !== undefined) { kind = 'italic'; innerStart += 1; innerEnd -= 1; }
    else if (g.underline !== undefined) { kind = 'underline'; innerStart += 2; innerEnd -= 2; }
    else if (g.strike !== undefined) { kind = 'strike'; innerStart += 2; innerEnd -= 2; }
    else if (g.code !== undefined) { kind = 'code'; innerStart += 1; innerEnd -= 1; }
    else if (g.linkUrl !== undefined) {
      kind = 'link'; value = g.linkUrl;
      innerStart = idx + 1; innerEnd = innerStart + (g.linkText || '').length;
    } else if (g.colorValue !== undefined) {
      kind = 'color'; value = g.colorValue; innerStart += 10; innerEnd -= 4;
    } else if (g.hText !== undefined) {
      kind = 'highlight'; value = g.hCol2 || '#FFE380';
      innerStart = idx + (g.hCol2 ? 10 : 3); innerEnd -= 4;
    }
    out.push({ start: idx, end: idx + m[0].length, innerStart, innerEnd, kind, value });
  }
  return out;
}

export function activeMarksAt(text: string, pos: number): { kind: MarkKind; value?: string }[] {
  return tokenRanges(text)
    .filter((r) => pos >= r.innerStart && pos <= r.innerEnd + 1)
    .map((r) => ({ kind: r.kind, value: r.value }));
}

export function clearFormatting(text: string, start: number, end: number): { text: string; start: number; end: number } {
  const ranges = tokenRanges(text).filter((r) => r.start < end && r.end > start);
  let out = text;
  let shift = 0;
  for (const r of ranges) {
    const s = r.start + shift;
    const e = r.end + shift;
    out = out.slice(0, s) + out.slice(r.innerStart, r.innerEnd) + out.slice(e);
    shift += r.innerStart - r.start + (r.innerEnd - r.end);
  }
  const len = out.length;
  return { text: out, start: Math.min(start, len), end: Math.min(end, len) };
}

function wrapRange(text: string, start: number, end: number, open: string, close: string) {
  const next = text.slice(0, start) + open + text.slice(start, end) + close + text.slice(end);
  return { text: next, start: start + open.length, end: end + open.length };
}

function unwrapRange(text: string, start: number, end: number, open: string, close: string) {
  const next = text.slice(0, start - open.length) + text.slice(start, end) + text.slice(end + close.length);
  return { text: next, start: start - open.length, end: end - open.length };
}

export interface InlineEdit {
  text: string;
  start: number;
  end: number;
}

/** Expand an empty selection to the surrounding word. */
function expandToWord(text: string, start: number, end: number): { start: number; end: number } {
  if (start !== end) return { start, end };
  let s = start;
  let e = end;
  const isWord = (ch: string) => /[\s\u060C،]/.test(ch);
  while (s > 0 && !isWord(text[s - 1])) s--;
  while (e < text.length && !isWord(text[e])) e++;
  return { start: s, end: e };
}

function markersFor(kind: MarkKind, value?: string): { open: string; close: string } {
  switch (kind) {
    case 'bold': return { open: '**', close: '**' };
    case 'italic': return { open: '*', close: '*' };
    case 'underline': return { open: '__', close: '__' };
    case 'strike': return { open: '~~', close: '~~' };
    case 'code': return { open: '`', close: '`' };
    case 'highlight': return value && value !== '#FFE380'
      ? { open: `==${value}:`, close: '==' }
      : { open: '==', close: '==' };
    case 'color': return { open: `[c:${value || '#D93036'}]`, close: '[/c]' };
    case 'link': return { open: '[', close: `](${value || 'https://'})` };
  }
}

/** Toggle a marker around the selection (or the caret word when nothing is selected). */
export function applyMark(
  text: string,
  selStart: number,
  selEnd: number,
  kind: MarkKind,
  value?: string,
): InlineEdit {
  const { open, close } = markersFor(kind, value);
  const { start, end } = expandToWord(text, selStart, selEnd);
  if (start === end) return { text, start: selStart, end: selEnd };

  const before = text.slice(Math.max(0, start - open.length), start);
  const after = text.slice(end, Math.min(text.length, end + close.length));
  if (before === open && after === close) return unwrapRange(text, start, end, open, close);

  const inner = text.slice(start, end);
  if (inner.startsWith(open) && inner.endsWith(close) && inner.length >= open.length + close.length) {
    return unwrapRange(text, start + open.length, end - close.length, open, close);
  }

  // unwrap same-kind token fully containing the selection
  const containing = tokenRanges(text).find(
    (r) => r.kind === kind && (value ? r.value === value : true) && r.innerStart <= start && r.innerEnd >= end,
  );
  if (containing) {
    return unwrapRange(text, containing.innerStart, containing.innerEnd, open, close);
  }

  return wrapRange(text, start, end, open, close);
}

export function insertLinkMarkup(text: string, pos: number, label: string, url: string): InlineEdit {
  const markup = `[${label}](${url})`;
  const next = text.slice(0, pos) + markup + text.slice(pos);
  return { text: next, start: pos + markup.length, end: pos + markup.length };
}
