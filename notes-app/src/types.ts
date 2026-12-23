export type Lang = 'ar' | 'en';
export type ThemeMode = 'system' | 'light' | 'dark';
export type SortKey = 'edited' | 'created' | 'title';
export type Priority = 'low' | 'medium' | 'high';

export type BlockType =
  | 'p'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bullets'
  | 'numbers'
  | 'todo'
  | 'quote'
  | 'code'
  | 'divider'
  | 'image'
  | 'table';

export interface BlockMeta {
  uri?: string;
  caption?: string;
  rows?: string[][];
  lang?: string;
}

export interface Block {
  id: string;
  type: BlockType;
  text: string;
  checked?: boolean;
  meta?: BlockMeta;
}

export interface Revision {
  id: string;
  at: number;
  title: string;
  blocks: Block[];
  words: number;
}

export interface NoteCover {
  kind: 'color' | 'image';
  value: string;
}

export interface Note {
  id: string;
  title: string;
  blocks: Block[];
  folderId: string | null;
  tags: string[];
  pinned: boolean;
  favorite: boolean;
  archived: boolean;
  trashed: boolean;
  trashedAt: number | null;
  createdAt: number;
  updatedAt: number;
  cover?: NoteCover;
  fontSize?: number;
  revisions: Revision[];
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
  icon: string;
  createdAt: number;
  updatedAt: number;
}

export interface Task {
  id: string;
  title: string;
  done: boolean;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
  dueAt: number | null;
  priority: Priority;
  noteId: string | null;
  reminder: boolean;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  icon: string;
  blocks: Block[];
  builtin: boolean;
  createdAt: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: number;
  color: string;
  remote: boolean;
}

export interface Settings {
  theme: ThemeMode;
  lang: Lang;
  fontSize: number;
  sort: SortKey;
  geminiModel: string;
  lastSyncAt: number;
  supabaseUrl: string;
  supabaseAnonKey: string;
  geminiKey: string;
}

export interface StoredUser extends User {
  salt: string;
  hash: string;
}

export type SyncKind = 'note' | 'folder' | 'task';

export interface SyncItem {
  kind: SyncKind;
  id: string;
  payload: unknown;
  updatedAt: number;
  deleted: boolean;
}

export type SyncState =
  | { status: 'idle' }
  | { status: 'syncing' }
  | { status: 'synced'; at: number }
  | { status: 'offline'; pending: number }
  | { status: 'error'; message: string };

export interface AIResult {
  id: string;
  action: string;
  input: string;
  output: string;
  at: number;
}
