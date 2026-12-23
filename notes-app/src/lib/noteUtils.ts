import type { Block, Folder, Note, Priority, Task } from '../types';
import { parseInline, stripInline } from './markup';
import { normalizeText, uid } from './util';

export function newBlock(type: Block['type'] = 'p', text = ''): Block {
  const b: Block = { id: uid('b_'), type, text };
  if (type === 'todo') b.checked = false;
  return b;
}

export function newNote(partial: Partial<Note> = {}): Note {
  const ts = Date.now();
  return {
    id: uid('n_'),
    title: '',
    blocks: [newBlock('p', '')],
    folderId: null,
    tags: [],
    pinned: false,
    favorite: false,
    archived: false,
    trashed: false,
    trashedAt: null,
    createdAt: ts,
    updatedAt: ts,
    revisions: [],
    ...partial,
  };
}

export function newTask(partial: Partial<Task> = {}): Task {
  const ts = Date.now();
  return {
    id: uid('t_'),
    title: '',
    done: false,
    createdAt: ts,
    updatedAt: ts,
    completedAt: null,
    dueAt: null,
    priority: 'medium',
    noteId: null,
    reminder: false,
    ...partial,
  };
}

/* ------------------------------ plain text ------------------------------ */

export function blockToPlain(b: Block): string {
  switch (b.type) {
    case 'divider': return '— — —';
    case 'image': return b.meta?.caption || '[image]';
    case 'table':
      return (b.meta?.rows || []).map((r) => r.join(' | ')).join('\n');
    default:
      return stripInline(b.text || '');
  }
}

export function notePlainText(n: Note): string {
  return [n.title, ...n.blocks.map(blockToPlain)].filter(Boolean).join('\n\n');
}

export function noteBodyText(n: Note): string {
  return n.blocks.map(blockToPlain).join('\n\n');
}

/* ------------------------------ statistics ------------------------------ */

export function countWords(s: string): number {
  const t = s.trim();
  if (!t) return 0;
  return t.split(/\s+/).filter(Boolean).length;
}

export interface NoteStats {
  words: number;
  chars: number;
  blocks: number;
  tasksTotal: number;
  tasksDone: number;
  readMinutes: number;
}

export function noteStats(n: Note): NoteStats {
  const body = n.blocks.map((b) => blockToPlain(b)).join(' ');
  const words = countWords(`${n.title} ${body}`);
  let tasksTotal = 0;
  let tasksDone = 0;
  for (const b of n.blocks) {
    if (b.type === 'todo') {
      tasksTotal++;
      if (b.checked) tasksDone++;
    }
  }
  return {
    words,
    chars: body.length + n.title.length,
    blocks: n.blocks.length,
    tasksTotal,
    tasksDone,
    readMinutes: Math.max(1, Math.round(words / 220)),
  };
}

export function noteExcerpt(n: Note, max = 120): string {
  for (const b of n.blocks) {
    const t = blockToPlain(b).trim();
    if (t) return t.length > max ? `${t.slice(0, max).trimEnd()}…` : t;
  }
  return '';
}

/* ------------------------------ markdown ------------------------------ */

function inlineToMarkdown(text: string): string {
  return parseInline(text)
    .map((s) => {
      let out = s.text;
      if (s.bold) out = `**${out}**`;
      if (s.italic) out = `*${out}*`;
      if (s.underline) out = `<u>${out}</u>`;
      if (s.strike) out = `~~${out}~~`;
      if (s.highlight) out = `==${out}==`;
      if (s.color) out = out;
      if (s.code) out = '`' + out + '`';
      if (s.link) out = `[${out}](${s.link})`;
      return out;
    })
    .join('');
}

export function noteToMarkdown(n: Note): string {
  const lines: string[] = [];
  if (n.title) lines.push(`# ${n.title}`, '');
  if (n.tags.length) lines.push(n.tags.map((t) => `#${t.replace(/\s+/g, '-')}`).join(' '), '');
  let bulletIdx = 0;
  for (const b of n.blocks) {
    switch (b.type) {
      case 'h1': lines.push(`## ${b.text}`); bulletIdx = 0; break;
      case 'h2': lines.push(`### ${b.text}`); bulletIdx = 0; break;
      case 'h3': lines.push(`#### ${b.text}`); bulletIdx = 0; break;
      case 'p': lines.push(inlineToMarkdown(b.text)); bulletIdx = 0; break;
      case 'quote': lines.push(`> ${b.text}`); bulletIdx = 0; break;
      case 'code':
        lines.push('```' + (b.meta?.lang || ''), b.text, '```');
        bulletIdx = 0;
        break;
      case 'bullets': lines.push(`- ${b.text}`); break;
      case 'numbers': lines.push(`${++bulletIdx}. ${b.text}`); break;
      case 'todo': lines.push(`- [${b.checked ? 'x' : ' '}] ${b.text}`); break;
      case 'divider': lines.push('---'); break;
      case 'image':
        lines.push(b.meta?.caption ? `![${b.meta.caption}](${b.meta.uri || ''})` : `![](${b.meta?.uri || ''})`);
        break;
      case 'table': {
        const rows = b.meta?.rows || [];
        if (rows.length) {
          lines.push(`| ${rows[0].map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`);
          lines.push(`| ${rows[0].map(() => '---').join(' | ')} |`);
          for (const r of rows.slice(1)) lines.push(`| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`);
        }
        break;
      }
    }
    lines.push('');
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/* ------------------------------ html / print ------------------------------ */

function esc(s: string): string {
  return (s || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function inlineToHtml(text: string): string {
  return parseInline(text)
    .map((s) => {
      let inner = esc(s.text);
      if (s.bold) inner = `<b>${inner}</b>`;
      if (s.italic) inner = `<i>${inner}</i>`;
      if (s.underline) inner = `<u>${inner}</u>`;
      if (s.strike) inner = `<s>${inner}</s>`;
      if (s.code) inner = `<code>${inner}</code>`;
      if (s.highlight) inner = `<mark style="background:${s.highlight}">${inner}</mark>`;
      if (s.color) inner = `<span style="color:${s.color}">${inner}</span>`;
      if (s.link) inner = `<a href="${esc(s.link)}">${inner}</a>`;
      return inner;
    })
    .join('');
}

export function blocksToHtmlBody(blocks: Block[]): string {
  const out: string[] = [];
  let n = 0;
  for (const b of blocks) {
    switch (b.type) {
      case 'h1': out.push(`<h2>${inlineToHtml(b.text)}</h2>`); n = 0; break;
      case 'h2': out.push(`<h3>${inlineToHtml(b.text)}</h3>`); n = 0; break;
      case 'h3': out.push(`<h4>${inlineToHtml(b.text)}</h4>`); n = 0; break;
      case 'p': out.push(`<p>${inlineToHtml(b.text)}</p>`); n = 0; break;
      case 'quote': out.push(`<blockquote>${inlineToHtml(b.text)}</blockquote>`); n = 0; break;
      case 'code': out.push(`<pre><code>${esc(b.text)}</code></pre>`); n = 0; break;
      case 'bullets': out.push(`<ul><li>${inlineToHtml(b.text)}</li></ul>`); break;
      case 'numbers': out.push(`<ol start="${++n}"><li>${inlineToHtml(b.text)}</li></ol>`); break;
      case 'todo':
        out.push(`<div class="todo"><span class="box${b.checked ? ' on' : ''}"></span><span class="${b.checked ? 'done' : ''}">${inlineToHtml(b.text)}</span></div>`);
        break;
      case 'divider': out.push('<hr/>'); break;
      case 'image':
        out.push(`<figure><img src="${esc(b.meta?.uri || '')}" alt="${esc(b.meta?.caption || '')}"/>${b.meta?.caption ? `<figcaption>${esc(b.meta.caption)}</figcaption>` : ''}</figure>`);
        break;
      case 'table': {
        const rows = b.meta?.rows || [];
        if (rows.length) {
          const body = rows
            .map((r, i) => `<tr>${r.map((c) => `<${i === 0 ? 'th' : 'td'}>${inlineToHtml(c)}</${i === 0 ? 'th' : 'td'}>`).join('')}</tr>`)
            .join('');
          out.push(`<table>${body}</table>`);
        }
        break;
      }
    }
  }
  return out.join('\n');
}

export function noteToHtml(n: Note, dir: 'rtl' | 'ltr', folderName?: string): string {
  const cover = n.cover?.kind === 'color'
    ? `<div class="cover" style="background:${esc(n.cover.value)}"></div>`
    : n.cover?.kind === 'image'
      ? `<div class="cover img" style="background-image:url('${esc(n.cover.value)}')"></div>`
      : '';
  const tags = n.tags.length
    ? `<div class="tags">${n.tags.map((t) => `<span>#${esc(t)}</span>`).join('')}</div>`
    : '';
  return `<!doctype html><html dir="${dir}"><head><meta charset="utf-8"/>
<title>${esc(n.title || 'ASG Notes')}</title>
<style>
  @page { margin: 18mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', 'Noto Sans Arabic', sans-serif;
    color:#1c1c22; line-height:1.75; font-size:${n.fontSize || 16}px; max-width:760px; margin:0 auto; padding:0 8px 40px; }
  .cover { height:120px; border-radius:16px; margin:0 0 22px; }
  .cover.img { background-size:cover; background-position:center; }
  h1 { font-size:30px; line-height:1.3; margin:8px 0 6px; letter-spacing:-.02em; }
  h2 { font-size:23px; margin:26px 0 8px; }
  h3 { font-size:19px; margin:20px 0 6px; }
  h4 { font-size:17px; margin:16px 0 4px; }
  p { margin:8px 0; }
  .meta { color:#8a8a95; font-size:12.5px; margin-bottom:18px; }
  .tags span { display:inline-block; background:#fdeaea; color:#c03036; border-radius:999px; padding:2px 10px; font-size:12px; margin:0 6px 6px 0; }
  blockquote { border-inline-start:3px solid #d93036; background:#faf6f6; margin:12px 0; padding:10px 16px; border-radius:0 10px 10px 0; color:#3d3d46; }
  pre { background:#f4f4f7; border:1px solid #e8e8ee; border-radius:12px; padding:14px; overflow:auto; font-family:ui-monospace,Menlo,Consolas,monospace; font-size:13.5px; }
  code { font-family:ui-monospace,Menlo,Consolas,monospace; background:#f4f4f7; border-radius:5px; padding:1px 5px; }
  pre code { background:none; padding:0; }
  hr { border:none; border-top:1px dashed #d5d5df; margin:22px 0; }
  figure { margin:14px 0; text-align:center; }
  img { max-width:100%; border-radius:12px; }
  figcaption { color:#8a8a95; font-size:12.5px; margin-top:6px; }
  table { border-collapse:collapse; width:100%; margin:14px 0; font-size:14px; }
  th,td { border:1px solid #e2e2e9; padding:8px 10px; text-align:start; }
  th { background:#f8f8fb; }
  .todo { display:flex; align-items:center; gap:10px; margin:6px 0; }
  .box { width:17px; height:17px; border:2px solid #c5c5cf; border-radius:5px; flex:none; }
  .box.on { background:#d93036; border-color:#d93036; position:relative; }
  .box.on:after { content:'✓'; color:#fff; position:absolute; inset:0; text-align:center; font-size:12px; line-height:14px; }
  .done { text-decoration:line-through; color:#9a9aa4; }
  .footer { margin-top:36px; padding-top:12px; border-top:1px solid #ececf1; color:#a0a0aa; font-size:11.5px; display:flex; justify-content:space-between; }
</style></head><body>
${cover}
<h1>${esc(n.title || '')}</h1>
<div class="meta">${folderName ? esc(folderName) + ' · ' : ''}${new Date(n.updatedAt).toLocaleString(dir === 'rtl' ? 'ar' : 'en-US')}</div>
${tags}
${blocksToHtmlBody(n.blocks)}
<div class="footer"><span>ASG Notes</span><span>${new Date().toLocaleDateString(dir === 'rtl' ? 'ar' : 'en-US')}</span></div>
</body></html>`;
}

/* ------------------------------ search ------------------------------ */

export interface SearchHit {
  note: Note;
  score: number;
  titleHit: boolean;
  snippet: string;
}

export function searchNotes(
  notes: Note[],
  query: string,
  opts: { folderId?: string | null; tag?: string | null; since?: number } = {},
): SearchHit[] {
  const q = normalizeText(query);
  const hits: SearchHit[] = [];
  for (const n of notes) {
    if (n.trashed) continue;
    if (opts.folderId !== undefined && opts.folderId !== null && n.folderId !== opts.folderId) continue;
    if (opts.tag && !n.tags.includes(opts.tag)) continue;
    if (opts.since && n.updatedAt < opts.since) continue;
    if (!q) { hits.push({ note: n, score: 0, titleHit: false, snippet: noteExcerpt(n, 90) }); continue; }
    const titleHit = normalizeText(n.title).includes(q);
    let contentHit = false;
    let snippet = '';
    for (const b of n.blocks) {
      const plain = blockToPlain(b);
      if (normalizeText(plain).includes(q)) {
        contentHit = true;
        const idx = normalizeText(plain).indexOf(q);
        const from = Math.max(0, idx - 36);
        snippet = (from > 0 ? '…' : '') + plain.slice(from, from + 110).trim() + '…';
        break;
      }
    }
    const tagHit = n.tags.some((t) => normalizeText(t).includes(q));
    if (!titleHit && !contentHit && !tagHit) continue;
    const score = (titleHit ? 100 : 0) + (contentHit ? 40 : 0) + (tagHit ? 20 : 0) + (n.pinned ? 5 : 0);
    hits.push({ note: n, score, titleHit, snippet: snippet || noteExcerpt(n, 90) });
  }
  return hits.sort((a, b) => b.score - a.score || b.note.updatedAt - a.note.updatedAt);
}

/* ------------------------------ trees ------------------------------ */

export interface FolderNode extends Folder {
  children: FolderNode[];
  count: number;
  depth: number;
}

export function buildFolderTree(folders: Folder[], notes: Note[]): FolderNode[] {
  const map = new Map<string, FolderNode>();
  for (const f of folders) map.set(f.id, { ...f, children: [], count: 0, depth: 0 });
  const roots: FolderNode[] = [];
  for (const node of map.values()) {
    const parent = node.parentId ? map.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const counts = new Map<string, number>();
  for (const n of notes) {
    if (n.trashed) continue;
    if (n.folderId) counts.set(n.folderId, (counts.get(n.folderId) || 0) + 1);
  }
  const assignDepth = (nodes: FolderNode[], depth: number, inherited: number) => {
    for (const node of nodes) {
      node.depth = depth;
      node.count = (counts.get(node.id) || 0) + inherited;
      assignDepth(node.children, depth + 1, node.count);
    }
  };
  assignDepth(roots, 0, 0);
  const sortNodes = (nodes: FolderNode[]) => {
    nodes.sort((a, b) => a.name.localeCompare(b.name));
    for (const n of nodes) sortNodes(n.children);
  };
  sortNodes(roots);
  return roots;
}

export function folderPath(folders: Record<string, Folder>, folderId: string | null): string[] {
  const path: string[] = [];
  let cur = folderId ? folders[folderId] : undefined;
  let guard = 0;
  while (cur && guard++ < 20) {
    path.unshift(cur.name);
    cur = cur.parentId ? folders[cur.parentId] : undefined;
  }
  return path;
}

export function descendantFolderIds(folders: Record<string, Folder>, rootId: string): string[] {
  const out = [rootId];
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of Object.values(folders)) {
      if (f.parentId && out.includes(f.parentId) && !out.includes(f.id)) {
        out.push(f.id);
        changed = true;
      }
    }
  }
  return out;
}

export function sortNotes(notes: Note[], key: 'edited' | 'created' | 'title'): Note[] {
  const arr = [...notes];
  arr.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (key === 'title') return (a.title || '').localeCompare(b.title || '');
    if (key === 'created') return b.createdAt - a.createdAt;
    return b.updatedAt - a.updatedAt;
  });
  return arr;
}

export const priorityOrder: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
