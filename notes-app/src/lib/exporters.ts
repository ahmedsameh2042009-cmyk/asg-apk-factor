import { Platform } from 'react-native';
import type { Block, Folder, Note, Task } from '../types';
import { noteBodyText, notePlainText, noteToHtml, noteToMarkdown } from './noteUtils';

export type ExportFormat = 'md' | 'txt' | 'pdf';

function safeName(title: string): string {
  const base = (title || 'ASG-Note').replace(/[\\/:*?"<>|\n\r]/g, '-').trim().slice(0, 60);
  return base || 'ASG-Note';
}

function downloadWeb(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function nativeShare(filename: string, content: string, mime: string): Promise<void> {
  const { File, Paths } = require('expo-file-system');
  const { shareAsync } = require('expo-sharing');
  const file = new File(Paths.cache, filename);
  file.write(content);
  await shareAsync(file.uri, { mimeType: mime, dialogTitle: 'ASG Notes' });
}

export async function exportNote(
  note: Note,
  format: 'md' | 'txt',
  folderName?: string,
): Promise<{ ok: boolean; message: string }> {
  const content = format === 'md' ? noteToMarkdown(note) : notePlainText(note);
  const mime = format === 'md' ? 'text/markdown' : 'text/plain';
  const filename = `${safeName(note.title)}.${format}`;
  try {
    if (Platform.OS === 'web') {
      downloadWeb(filename, content, mime);
      return { ok: true, message: filename };
    }
    await nativeShare(filename, content, mime);
    return { ok: true, message: filename };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'export failed' };
  }
}

export async function exportNotePdf(
  note: Note,
  dir: 'rtl' | 'ltr',
  folderName?: string,
): Promise<{ ok: boolean; message: string }> {
  const html = noteToHtml(note, dir, folderName);
  try {
    const Print = require('expo-print');
    const Sharing = require('expo-sharing');
    if (Platform.OS === 'web') {
      const w = window.open('', '_blank');
      if (w) {
        w.document.write(html);
        w.document.close();
        setTimeout(() => {
          try { w.focus(); w.print(); } catch { /* popup blocked */ }
        }, 350);
        return { ok: true, message: 'print' };
      }
      return { ok: false, message: 'popup' };
    }
    const { uri } = await Print.printToFileAsync({ html });
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
    return { ok: true, message: uri };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'pdf failed' };
  }
}

export async function printNote(note: Note, dir: 'rtl' | 'ltr', folderName?: string): Promise<boolean> {
  const html = noteToHtml(note, dir, folderName);
  try {
    if (Platform.OS === 'web') {
      const w = window.open('', '_blank');
      if (w) {
        w.document.write(html);
        w.document.close();
        setTimeout(() => { try { w.focus(); w.print(); } catch { /* ignore */ } }, 350);
        return true;
      }
      return false;
    }
    const Print = require('expo-print');
    await Print.printAsync({ html });
    return true;
  } catch {
    return false;
  }
}

/* ------------------------- share link (self-contained) ------------------------- */

export interface SharePayload {
  app: 'ASG Notes';
  v: 1;
  note: { title: string; blocks: Block[]; tags: string[]; createdAt: number; updatedAt: number; cover?: Note['cover'] };
}

export function encodeShareLink(note: Note): string {
  const payload: SharePayload = {
    app: 'ASG Notes',
    v: 1,
    note: {
      title: note.title,
      blocks: note.blocks,
      tags: note.tags,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
      ...(note.cover ? { cover: note.cover } : {}),
    },
  };
  let b64: string;
  try {
    b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  } catch {
    b64 = '';
  }
  if (Platform.OS === 'web') {
    const { origin, pathname } = window.location;
    return `${origin}${pathname}#/shared/${b64}`;
  }
  return `asg-notes://shared/${b64}`;
}

export function decodeShareLink(hash: string): SharePayload | null {
  try {
    const m = /#\/shared\/([A-Za-z0-9+/=]+)/.exec(hash || '');
    if (!m) return null;
    const json = decodeURIComponent(escape(atob(m[1])));
    const payload = JSON.parse(json) as SharePayload;
    if (!payload || payload.app !== 'ASG Notes' || !payload.note) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function shareText(title: string, text: string): Promise<void> {
  try {
    if (Platform.OS === 'web' && navigator.share) {
      await navigator.share({ title, text });
      return;
    }
    if (Platform.OS !== 'web') {
      const { shareAsync } = require('expo-sharing');
      const { File, Paths } = require('expo-file-system');
      const file = new File(Paths.cache, `${safeName(title)}.txt`);
      file.write(text);
      await shareAsync(file.uri, { mimeType: 'text/plain' });
    }
  } catch {
    /* user cancelled */
  }
}

/* ------------------------------- backup ------------------------------- */

export interface BackupFile {
  app: 'ASG Notes';
  v: 1;
  exportedAt: number;
  notes: Note[];
  folders: Folder[];
  tasks: Task[];
}

export function buildBackup(notes: Note[], folders: Folder[], tasks: Task[]): BackupFile {
  return { app: 'ASG Notes', v: 1, exportedAt: Date.now(), notes, folders, tasks };
}

export async function exportBackup(backup: BackupFile): Promise<{ ok: boolean; message: string }> {
  const json = JSON.stringify(backup, null, 2);
  const filename = `ASG-Notes-backup-${new Date().toISOString().slice(0, 10)}.json`;
  try {
    if (Platform.OS === 'web') {
      downloadWeb(filename, json, 'application/json');
      return { ok: true, message: filename };
    }
    await nativeShare(filename, json, 'application/json');
    return { ok: true, message: filename };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'failed' };
  }
}

/* ------------------------------- import ------------------------------- */

export interface ImportedText {
  name: string;
  text: string;
}

export async function pickTextFile(): Promise<ImportedText | null> {
  if (Platform.OS === 'web') {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.txt,.md,.markdown,text/plain,text/markdown,.json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        const text = await file.text();
        resolve({ name: file.name.replace(/\.(txt|md|markdown|json)$/i, ''), text });
      };
      document.body.appendChild(input);
      input.click();
      input.remove();
    });
  }
  try {
    const DocPicker = require('expo-document-picker');
    const res = await DocPicker.getDocumentAsync({ type: ['text/plain', 'text/markdown', 'application/json'], multiple: false, copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.length) return null;
    const asset = res.assets[0];
    const { File } = require('expo-file-system');
    const file = new File(asset.uri.replace(/^file:\/\//, ''));
    if (!file.exists) return null;
    const text = file.text();
    return { name: (asset.name || 'Imported').replace(/\.(txt|md|markdown|json)$/i, ''), text };
  } catch {
    return null;
  }
}

export function textToBlocks(text: string): Block[] {
  const lines = (text || '').replace(/\r/g, '').split('\n');
  const blocks: Block[] = [];
  let codeBuffer: string[] | null = null;
  for (const line of lines) {
    if (/^```/.test(line.trim())) {
      if (codeBuffer === null) {
        codeBuffer = [];
        continue;
      }
      blocks.push({ id: `b_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, type: 'code', text: codeBuffer.join('\n') });
      codeBuffer = null;
      continue;
    }
    if (codeBuffer !== null) { codeBuffer.push(line); continue; }
    const t = line.trim();
    if (!t) continue;
    if (/^#{1}\s/.test(t)) blocks.push({ id: `b_${Math.random().toString(36).slice(2, 9)}`, type: 'h1', text: t.slice(2) });
    else if (/^#{2}\s/.test(t)) blocks.push({ id: `b_${Math.random().toString(36).slice(2, 9)}`, type: 'h2', text: t.slice(3) });
    else if (/^#{3,}\s/.test(t)) blocks.push({ id: `b_${Math.random().toString(36).slice(2, 9)}`, type: 'h3', text: t.replace(/^#+\s/, '') });
    else if (/^>\s?/.test(t)) blocks.push({ id: `b_${Math.random().toString(36).slice(2, 9)}`, type: 'quote', text: t.replace(/^>\s?/, '') });
    else if (/^[-*]\s\[( |x|X)\]\s/.test(t)) blocks.push({ id: `b_${Math.random().toString(36).slice(2, 9)}`, type: 'todo', text: t.replace(/^[-*]\s\[( |x|X)\]\s/, ''), checked: /\[(x|X)\]/.test(t) });
    else if (/^[-*]\s/.test(t)) blocks.push({ id: `b_${Math.random().toString(36).slice(2, 9)}`, type: 'bullets', text: t.slice(2) });
    else if (/^\d+[.)]\s/.test(t)) blocks.push({ id: `b_${Math.random().toString(36).slice(2, 9)}`, type: 'numbers', text: t.replace(/^\d+[.)]\s/, '') });
    else if (/^(---|\*\*\*|___)$/.test(t)) blocks.push({ id: `b_${Math.random().toString(36).slice(2, 9)}`, type: 'divider', text: '' });
    else blocks.push({ id: `b_${Math.random().toString(36).slice(2, 9)}`, type: 'p', text: line.trim() });
  }
  if (codeBuffer) blocks.push({ id: `b_${Math.random().toString(36).slice(2, 9)}`, type: 'code', text: codeBuffer.join('\n') });
  return blocks.length ? blocks : [{ id: `b_${Math.random().toString(36).slice(2, 9)}`, type: 'p', text: '' }];
}

export function noteToShareText(note: Note): string {
  return `${note.title || 'ASG Notes'}\n\n${noteBodyText(note)}`;
}
