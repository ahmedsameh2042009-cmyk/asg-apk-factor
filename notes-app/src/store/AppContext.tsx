import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme } from 'react-native';
import { makeI18n, translate, type I18n, type Lang, type TKey } from '../i18n';
import { createTheme, type Theme, type ThemeMode } from '../theme';
import type {
  Block,
  Folder,
  Note,
  Priority,
  Settings,
  SortKey,
  StoredUser,
  SyncItem,
  SyncKind,
  SyncState,
  Task,
  Template,
  User,
} from '../types';
import { hashPassword, makeSalt } from '../lib/crypto';
import { saveRemoteToken, loadRemoteToken } from '../lib/storage';
import * as store from '../lib/storage';
import { newNote, newTask } from '../lib/noteUtils';
import { hasCreds, sbPull, sbPush, sbSignIn, sbSignUp, SupabaseError } from '../lib/supabase';
import { configureHandler, syncReminders } from '../lib/reminders';
import { uid } from '../lib/util';

/* --------------------------------- state --------------------------------- */

interface DataState {
  notes: Record<string, Note>;
  folders: Record<string, Folder>;
  tasks: Record<string, Task>;
  templates: Record<string, Template>;
}

type DataAction =
  | { type: 'hydrate'; data: DataState }
  | { type: 'noteUpsert'; note: Note; silent?: boolean }
  | { type: 'notePatch'; id: string; patch: Partial<Note> }
  | { type: 'notesUpsert'; notes: Note[] }
  | { type: 'folderUpsert'; folder: Folder }
  | { type: 'folderPatch'; id: string; patch: Partial<Folder> }
  | { type: 'folderDelete'; id: string; childIds: string[] }
  | { type: 'taskUpsert'; task: Task }
  | { type: 'taskPatch'; id: string; patch: Partial<Task> }
  | { type: 'taskDelete'; id: string }
  | { type: 'tasksUpsert'; tasks: Task[] }
  | { type: 'foldersUpsert'; folders: Folder[] }
  | { type: 'templateUpsert'; template: Template }
  | { type: 'templateDelete'; id: string }
  | { type: 'clearData' }
  | { type: 'replaceAll'; data: DataState };

function reducer(state: DataState, action: DataAction): DataState {
  switch (action.type) {
    case 'hydrate':
    case 'replaceAll':
      return action.data;
    case 'noteUpsert':
      return { ...state, notes: { ...state.notes, [action.note.id]: action.note } };
    case 'notesUpsert':
      return { ...state, notes: { ...state.notes, ...Object.fromEntries(action.notes.map((n) => [n.id, n])) } };
    case 'notePatch': {
      const n = state.notes[action.id];
      if (!n) return state;
      return {
        ...state,
        notes: {
          ...state.notes,
          [action.id]: { ...n, ...action.patch, updatedAt: action.patch.updatedAt ?? Date.now() },
        },
      };
    }
    case 'folderUpsert':
      return { ...state, folders: { ...state.folders, [action.folder.id]: action.folder } };
    case 'foldersUpsert':
      return { ...state, folders: { ...state.folders, ...Object.fromEntries(action.folders.map((f) => [f.id, f])) } };
    case 'folderPatch': {
      const f = state.folders[action.id];
      if (!f) return state;
      return { ...state, folders: { ...state.folders, [action.id]: { ...f, ...action.patch, updatedAt: Date.now() } } };
    }
    case 'folderDelete': {
      const folders = { ...state.folders };
      for (const id of [action.id, ...action.childIds]) delete folders[id];
      const notes = { ...state.notes };
      for (const n of Object.values(notes)) {
        if (n.folderId && (n.folderId === action.id || action.childIds.includes(n.folderId))) {
          notes[n.id] = { ...n, folderId: null, updatedAt: Date.now() };
        }
      }
      return { ...state, folders, notes };
    }
    case 'taskUpsert':
      return { ...state, tasks: { ...state.tasks, [action.task.id]: action.task } };
    case 'tasksUpsert':
      return { ...state, tasks: { ...state.tasks, ...Object.fromEntries(action.tasks.map((t) => [t.id, t])) } };
    case 'taskPatch': {
      const t = state.tasks[action.id];
      if (!t) return state;
      return { ...state, tasks: { ...state.tasks, [action.id]: { ...t, ...action.patch, updatedAt: Date.now() } } };
    }
    case 'taskDelete': {
      const tasks = { ...state.tasks };
      delete tasks[action.id];
      return { ...state, tasks };
    }
    case 'templateUpsert':
      return { ...state, templates: { ...state.templates, [action.template.id]: action.template } };
    case 'templateDelete': {
      const templates = { ...state.templates };
      delete templates[action.id];
      return { ...state, templates };
    }
    case 'clearData':
      return { notes: {}, folders: {}, tasks: {}, templates: state.templates };
    default:
      return state;
  }
}

/* --------------------------------- context --------------------------------- */

export interface ToastMsg {
  id: string;
  message: string;
  kind?: 'info' | 'error' | 'success';
  action?: { label: string; run: () => void };
}

interface AppContextValue {
  ready: boolean;
  user: User | null;
  data: DataState;
  settings: Settings;
  theme: Theme;
  i18n: I18n;
  sync: SyncState;
  online: boolean;
  pendingCount: number;
  toasts: ToastMsg[];
  toast: (message: string, kind?: ToastMsg['kind'], action?: ToastMsg['action']) => void;
  dismissToast: (id: string) => void;
  setSettings: (patch: Partial<Settings>) => void;
  setLanguage: (lang: Lang) => void;
  setThemeMode: (mode: ThemeMode) => void;
  t: (key: TKey, vars?: Record<string, string | number>) => string;
  // auth
  signUp: (name: string, email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  updateProfile: (name: string) => Promise<void>;
  // notes
  createNote: (partial?: Partial<Note>) => Note;
  updateNote: (id: string, patch: Partial<Note>, opts?: { silent?: boolean }) => void;
  replaceNoteBlocks: (id: string, title: string, blocks: Block[], extra?: Partial<Note>) => void;
  deleteNote: (id: string) => void;
  restoreNote: (id: string) => void;
  purgeNote: (id: string) => void;
  duplicateNote: (id: string) => Note | null;
  toggleNoteFlag: (id: string, flag: 'pinned' | 'favorite' | 'archived') => void;
  addRevision: (id: string) => void;
  // folders
  createFolder: (name: string, parentId: string | null, color: string, icon: string) => Folder;
  updateFolder: (id: string, patch: Partial<Folder>) => void;
  deleteFolder: (id: string) => void;
  // tasks
  createTask: (partial: Partial<Task>) => Task;
  updateTask: (id: string, patch: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  toggleTask: (id: string) => void;
  createTasksFromText: (items: { title: string; dueAt?: number | null; priority?: Priority }[], noteId?: string | null) => number;
  // templates
  saveTemplate: (name: string, blocks: Block[], icon?: string) => void;
  deleteTemplate: (id: string) => void;
  // data
  clearAllData: () => Promise<void>;
  importBackup: (payload: { notes?: Note[]; folders?: Folder[]; tasks?: Task[] }) => number;
  // sync
  runSync: (opts?: { silent?: boolean }) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

const SYNC_DEBOUNCE = 6000;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [data, dispatch] = useReducer(reducer, { notes: {}, folders: {}, tasks: {}, templates: {} });
  const [settings, setSettingsState] = useState<Settings>(store.defaultSettings);
  const [sync, setSync] = useState<SyncState>({ status: 'idle' });
  const [online, setOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const dirtyRef = useRef<Record<string, SyncItem>>({});
  const userRef = useRef<User | null>(null);
  const settingsRef = useRef<Settings>(settings);
  const dataRef = useRef<DataState>(data);
  const remoteTokenRef = useRef<string | null>(null);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remindersTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  userRef.current = user;
  settingsRef.current = settings;
  dataRef.current = data;

  const colorScheme = useColorScheme();
  const theme = useMemo(
    () => createTheme(settings.theme === 'system' ? (colorScheme === 'dark' ? 'dark' : 'light') : settings.theme),
    [settings.theme, colorScheme],
  );
  const i18n = useMemo(() => makeI18n(settings.lang), [settings.lang]);
  const t = i18n.t;

  /* ------------------------------ toasts ------------------------------ */
  const dismissToast = useCallback((id: string) => {
    setToasts((list) => list.filter((x) => x.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, kind: ToastMsg['kind'] = 'info', action?: ToastMsg['action']) => {
      const id = uid('toast_');
      setToasts((list) => [...list.slice(-2), { id, message, kind, action }]);
      setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), 3800);
    },
    [],
  );

  /* ------------------------------ persistence ------------------------------ */

  const persist = useCallback(() => {
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(async () => {
      const u = userRef.current;
      if (!u) return;
      await store.saveData(u.id, dataRef.current);
      await store.saveDirty(u.id, dirtyRef.current);
    }, 350);
  }, []);

  const markDirty = useCallback((kind: SyncKind, id: string, payload: unknown, deleted: boolean) => {
    dirtyRef.current[`${kind}:${id}`] = { kind, id, payload, updatedAt: Date.now(), deleted };
  }, []);

  useEffect(() => {
    if (!user) return;
    persist();
  }, [data, user, persist]);

  /* ------------------------------ boot ------------------------------ */

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [loadedSettings, sessionId, users] = await Promise.all([
        store.loadSettings(),
        store.loadSession(),
        store.loadUsers(),
      ]);
      const current = sessionId ? users.find((u) => u.id === sessionId) : undefined;
      if (cancelled) return;
      setSettingsState(loadedSettings);
      remoteTokenRef.current = await loadRemoteToken();
      if (current) {
        const loaded = await store.loadData(current.id);
        dirtyRef.current = await store.loadDirty(current.id);
        if (cancelled) return;
        const { salt: _s, hash: _h, ...pub } = current;
        setUser(pub);
        dispatch({ type: 'hydrate', data: loaded });
      }
      configureHandler();
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* ------------------------------ connectivity ------------------------------ */

  useEffect(() => {
    const update = () => setOnline(typeof navigator !== 'undefined' ? navigator.onLine !== false : true);
    update();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', update);
      window.addEventListener('offline', update);
      return () => {
        window.removeEventListener('online', update);
        window.removeEventListener('offline', update);
      };
    }
    return undefined;
  }, []);

  /* ------------------------------ reminders ------------------------------ */

  useEffect(() => {
    if (!user) return;
    if (remindersTimer.current) clearTimeout(remindersTimer.current);
    remindersTimer.current = setTimeout(() => {
      const tasks = Object.values(dataRef.current.tasks);
      syncReminders(tasks, {
        title: i18n.t('tasksTitle'),
        due: (task) => (task.dueAt ? new Date(task.dueAt).toLocaleString(settingsRef.current.lang === 'ar' ? 'ar' : 'en-US') : ''),
      });
    }, 2500);
    return () => {
      if (remindersTimer.current) clearTimeout(remindersTimer.current);
    };
  }, [data.tasks, user, i18n]);

  /* ------------------------------ sync engine ------------------------------ */

  const creds = useMemo(() => ({ url: settings.supabaseUrl, anonKey: settings.supabaseAnonKey }), [settings.supabaseUrl, settings.supabaseAnonKey]);
  const credsRef = useRef(creds);
  credsRef.current = creds;

  const applyRemote = useCallback((items: SyncItem[]) => {
    const notes: Note[] = [];
    const folders: Folder[] = [];
    const tasks: Task[] = [];
    for (const item of items) {
      if (item.deleted) continue;
      const p = item.payload as Partial<Note> & Partial<Folder> & Partial<Task>;
      if (!p || typeof p !== 'object' || !('id' in p)) continue;
      if (item.kind === 'note') notes.push(p as unknown as Note);
      else if (item.kind === 'folder') folders.push(p as unknown as Folder);
      else tasks.push(p as unknown as Task);
    }
    if (notes.length) {
      const map = { ...dataRef.current.notes };
      for (const n of notes) {
        const local = map[n.id];
        if (!local || (n.updatedAt || 0) > local.updatedAt) map[n.id] = { ...n, revisions: n.revisions || [] };
      }
      dispatch({ type: 'replaceAll', data: { ...dataRef.current, notes: map } });
    }
    if (folders.length) dispatch({ type: 'foldersUpsert', folders });
    if (tasks.length) {
      const map = { ...dataRef.current.tasks };
      for (const task of tasks) {
        const local = map[task.id];
        if (!local || (task.updatedAt || 0) > local.updatedAt) map[task.id] = task;
      }
      dispatch({ type: 'replaceAll', data: { ...dataRef.current, tasks: map } });
    }
  }, []);

  const runSync = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      const u = userRef.current;
      if (!u) return;
      const c = credsRef.current;
      if (!hasCreds(c)) {
        setSync({ status: 'idle' });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setSync({ status: 'offline', pending: Object.keys(dirtyRef.current).length });
        return;
      }
      const token = remoteTokenRef.current;
      if (!token) {
        if (!opts.silent) toast(translate(settingsRef.current.lang, 'syncNotConfigured'));
        return;
      }
      setSync({ status: 'syncing' });
      try {
        const since = settingsRef.current.lastSyncAt || 0;
        const remote = await sbPull(c, u.id, token, since);
        applyRemote(remote);

        // push anything dirty that survived the merge
        const dirtyEntries = Object.values(dirtyRef.current);
        if (dirtyEntries.length) {
          const snapshot = dataRef.current;
          const items: SyncItem[] = dirtyEntries
            .map((d) => {
              if (d.deleted) return d;
              const live =
                d.kind === 'note' ? snapshot.notes[d.id] : d.kind === 'folder' ? snapshot.folders[d.id] : snapshot.tasks[d.id];
              if (!live) return null;
              return { ...d, payload: live, updatedAt: live.updatedAt };
            })
            .filter(Boolean) as SyncItem[];
          if (items.length) await sbPush(c, u.id, token, items);
        }

        for (const key of Object.keys(dirtyRef.current)) delete dirtyRef.current[key];
        const next = { ...settingsRef.current, lastSyncAt: Date.now() };
        settingsRef.current = next;
        setSettingsState(next);
        await store.saveSettings(next);
        if (u) {
          await store.saveDirty(u.id, {});
          await store.saveData(u.id, dataRef.current);
        }
        setSync({ status: 'synced', at: Date.now() });
        setPendingCount(0);
      } catch (e) {
        const isOffline = e instanceof TypeError || (e instanceof Error && /network|fetch/i.test(e.message));
        const msg = e instanceof SupabaseError ? e.message : e instanceof Error ? e.message : 'sync error';
        if (isOffline) {
          setSync({ status: 'offline', pending: Object.keys(dirtyRef.current).length });
        } else {
          setSync({ status: 'error', message: msg });
          if (!opts.silent) toast(msg, 'error');
        }
      }
    },
    [applyRemote, toast],
  );

  // auto sync on boot, on reconnect, and after edits (debounced)
  useEffect(() => {
    if (!user || !ready) return;
    runSync({ silent: true });
  }, [user, ready, runSync]);

  useEffect(() => {
    if (!user || !online) return;
    runSync({ silent: true });
  }, [online, user, runSync]);

  useEffect(() => {
    if (!user) return;
    const pending = Object.keys(dirtyRef.current).length;
    setPendingCount(pending);
    if (!pending) return;
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => runSync({ silent: true }), SYNC_DEBOUNCE);
    return () => {
      if (syncTimer.current) clearTimeout(syncTimer.current);
    };
  }, [data, user, runSync]);

  useEffect(() => {
    if (!user) return;
    setPendingCount(Object.keys(dirtyRef.current).length);
  }, [user]);

  /* ------------------------------ settings ------------------------------ */

  const setSettings = useCallback((patch: Partial<Settings>) => {
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      settingsRef.current = next;
      void store.saveSettings(next);
      return next;
    });
  }, []);

  const setLanguage = useCallback((lang: Lang) => setSettings({ lang }), [setSettings]);
  const setThemeMode = useCallback((mode: ThemeMode) => setSettings({ theme: mode }), [setSettings]);

  /* ------------------------------ auth ------------------------------ */

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      const users = await store.loadUsers();
      if (users.some((u) => u.email === cleanEmail)) {
        return { ok: false, error: translate(settingsRef.current.lang, 'emailTaken') };
      }
      let remoteId: string | null = null;
      let token: string | null = null;
      let isRemote = false;
      const c = credsRef.current;
      if (hasCreds(c)) {
        try {
          const remote = await sbSignUp(c, cleanEmail, password, name);
          remoteId = remote.id;
          token = remote.token;
          isRemote = true;
        } catch (e) {
          if (e instanceof SupabaseError && (e.status === 400 || e.status === 422) && /exist|registered/i.test(e.message)) {
            return { ok: false, error: translate(settingsRef.current.lang, 'emailTaken') };
          }
          // cloud unavailable → create local account, it can be linked later
        }
      }
      const salt = makeSalt();
      const newUser: StoredUser = {
        id: remoteId || uid('u_'),
        name: name.trim(),
        email: cleanEmail,
        createdAt: Date.now(),
        color: '#D93036',
        remote: isRemote,
        salt,
        hash: hashPassword(password, salt),
      };
      const nextUsers = [...users, newUser];
      await store.saveUsers(nextUsers);
      await store.saveSession(newUser.id);
      if (token) await saveRemoteToken(token);
      remoteTokenRef.current = token;
      const { salt: _s, hash: _h, ...pub } = newUser;
      const fresh = { notes: {}, folders: {}, tasks: {}, templates: {} } as DataState;
      dirtyRef.current = {};
      dispatch({ type: 'hydrate', data: fresh });
      setUser(pub);
      await store.saveData(newUser.id, fresh);
      return { ok: true };
    },
    [],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      const users = await store.loadUsers();
      const found = users.find((u) => u.email === cleanEmail);
      const c = credsRef.current;
      let token: string | null = null;
      let remoteName: string | undefined;
      let remoteId: string | null = null;

      if (hasCreds(c)) {
        try {
          const remote = await sbSignIn(c, cleanEmail, password);
          token = remote.token;
          remoteName = remote.name;
          remoteId = remote.id;
        } catch {
          // fall back to the local account below
        }
      }

      if (!found && !token) {
        return { ok: false, error: translate(settingsRef.current.lang, 'wrongCreds') };
      }
      if (found && !token && found.hash !== hashPassword(password, found.salt)) {
        return { ok: false, error: translate(settingsRef.current.lang, 'wrongCreds') };
      }

      const id = remoteId || found!.id;
      if (token) await saveRemoteToken(token);
      remoteTokenRef.current = token;

      let mergedUsers = users;
      let account: StoredUser | undefined = found;
      if (!account && remoteId) {
        const salt = makeSalt();
        account = {
          id: remoteId,
          name: remoteName || cleanEmail.split('@')[0],
          email: cleanEmail,
          createdAt: Date.now(),
          color: '#D93036',
          remote: true,
          salt,
          hash: hashPassword(password, salt),
        };
        mergedUsers = [...users, account];
        await store.saveUsers(mergedUsers);
      } else if (account && remoteName && account.name !== remoteName) {
        account = { ...account, name: remoteName, remote: true };
        mergedUsers = users.map((u) => (u.id === account!.id ? account! : u));
        await store.saveUsers(mergedUsers);
      }

      await store.saveSession(id);
      const loaded = await store.loadData(id);
      dirtyRef.current = await store.loadDirty(id);
      dispatch({ type: 'hydrate', data: loaded });
      const { salt: _s, hash: _h, ...pub } = account!;
      setUser(pub);

      // restore from the cloud: pull everything when there is nothing local
      if (token && Object.keys(loaded.notes).length === 0 && Object.keys(loaded.folders).length === 0) {
        const freshSettings = { ...settingsRef.current, lastSyncAt: 0 };
        settingsRef.current = freshSettings;
        setSettingsState(freshSettings);
        await store.saveSettings(freshSettings);
        setTimeout(() => runSync({ silent: true }), 150);
      }
      return { ok: true };
    },
    [runSync],
  );

  const signOut = useCallback(async () => {
    const u = userRef.current;
    if (u) {
      await store.saveData(u.id, dataRef.current);
      await store.saveDirty(u.id, dirtyRef.current);
    }
    await store.saveSession(null);
    await saveRemoteToken(null);
    remoteTokenRef.current = null;
    dirtyRef.current = {};
    setUser(null);
    dispatch({ type: 'hydrate', data: { notes: {}, folders: {}, tasks: {}, templates: {} } });
  }, []);

  const updateProfile = useCallback(
    async (name: string) => {
      const u = userRef.current;
      if (!u) return;
      const users = await store.loadUsers();
      const nextUsers = users.map((x) => (x.id === u.id ? { ...x, name: name.trim() || x.name } : x));
      await store.saveUsers(nextUsers);
      setUser({ ...u, name: name.trim() || u.name });
    },
    [],
  );

  /* ------------------------------ notes ------------------------------ */

  const createNote = useCallback(
    (partial: Partial<Note> = {}) => {
      const note = newNote(partial);
      dispatch({ type: 'noteUpsert', note });
      markDirty('note', note.id, note, false);
      return note;
    },
    [markDirty],
  );

  const updateNote = useCallback(
    (id: string, patch: Partial<Note>, opts: { silent?: boolean } = {}) => {
      const existing = dataRef.current.notes[id];
      if (!existing) return;
      const next: Note = { ...existing, ...patch, updatedAt: Date.now() };
      dispatch({ type: 'noteUpsert', note: next });
      markDirty('note', id, next, false);
      void opts;
    },
    [markDirty],
  );

  const replaceNoteBlocks = useCallback(
    (id: string, title: string, blocks: Block[], extra: Partial<Note> = {}) => {
      const existing = dataRef.current.notes[id];
      if (!existing) return;
      const next: Note = { ...existing, title, blocks, ...extra, updatedAt: Date.now() };
      dispatch({ type: 'noteUpsert', note: next });
      markDirty('note', id, next, false);
    },
    [markDirty],
  );

  const deleteNote = useCallback(
    (id: string) => {
      const existing = dataRef.current.notes[id];
      if (!existing) return;
      const next: Note = { ...existing, trashed: true, trashedAt: Date.now(), pinned: false, updatedAt: Date.now() };
      dispatch({ type: 'noteUpsert', note: next });
      markDirty('note', id, next, false);
    },
    [markDirty],
  );

  const restoreNote = useCallback(
    (id: string) => {
      const existing = dataRef.current.notes[id];
      if (!existing) return;
      const next: Note = { ...existing, trashed: false, trashedAt: null, updatedAt: Date.now() };
      dispatch({ type: 'noteUpsert', note: next });
      markDirty('note', id, next, false);
    },
    [markDirty],
  );

  const purgeNote = useCallback(
    (id: string) => {
      const snapshot = dataRef.current;
      const existing = snapshot.notes[id];
      if (!existing) return;
      const notes = { ...snapshot.notes };
      delete notes[id];
      dispatch({ type: 'replaceAll', data: { ...snapshot, notes } });
      markDirty('note', id, { id }, true);
    },
    [markDirty],
  );

  const duplicateNote = useCallback(
    (id: string) => {
      const existing = dataRef.current.notes[id];
      if (!existing) return null;
      const copy = newNote({
        ...existing,
        id: undefined as unknown as string,
        title: existing.title ? `${existing.title} · ${i18n.t('duplicate')}` : i18n.t('duplicate'),
        pinned: false,
        revisions: [],
      });
      copy.id = uid('n_');
      copy.createdAt = Date.now();
      copy.updatedAt = Date.now();
      dispatch({ type: 'noteUpsert', note: copy });
      markDirty('note', copy.id, copy, false);
      return copy;
    },
    [markDirty, i18n],
  );

  const toggleNoteFlag = useCallback(
    (id: string, flag: 'pinned' | 'favorite' | 'archived') => {
      const existing = dataRef.current.notes[id];
      if (!existing) return;
      const patch: Partial<Note> = { [flag]: !existing[flag] };
      if (flag === 'archived' && !existing.archived) patch.pinned = false;
      const next: Note = { ...existing, ...patch, updatedAt: Date.now() };
      dispatch({ type: 'noteUpsert', note: next });
      markDirty('note', id, next, false);
    },
    [markDirty],
  );

  const addRevision = useCallback((id: string) => {
    const existing = dataRef.current.notes[id];
    if (!existing) return;
    const words = (existing.title + ' ' + existing.blocks.map((b) => b.text).join(' ')).trim().split(/\s+/).filter(Boolean).length;
    const revision = {
      id: uid('r_'),
      at: Date.now(),
      title: existing.title,
      blocks: existing.blocks.map((b) => ({ ...b })),
      words,
    };
    const revisions = [revision, ...existing.revisions].slice(0, 30);
    const next: Note = { ...existing, revisions, updatedAt: existing.updatedAt };
    dispatch({ type: 'noteUpsert', note: next });
    markDirty('note', id, next, false);
  }, [markDirty]);

  /* ------------------------------ folders ------------------------------ */

  const createFolder = useCallback(
    (name: string, parentId: string | null, color: string, icon: string) => {
      const ts = Date.now();
      const folder: Folder = { id: uid('f_'), name: name.trim(), parentId, color, icon, createdAt: ts, updatedAt: ts };
      dispatch({ type: 'folderUpsert', folder });
      markDirty('folder', folder.id, folder, false);
      return folder;
    },
    [markDirty],
  );

  const updateFolder = useCallback(
    (id: string, patch: Partial<Folder>) => {
      const existing = dataRef.current.folders[id];
      if (!existing) return;
      const next = { ...existing, ...patch, updatedAt: Date.now() };
      dispatch({ type: 'folderUpsert', folder: next });
      markDirty('folder', id, next, false);
    },
    [markDirty],
  );

  const deleteFolder = useCallback(
    (id: string) => {
      const folders = dataRef.current.folders;
      const childIds: string[] = [];
      let frontier = [id];
      let guard = 0;
      while (frontier.length && guard++ < 50) {
        const next: string[] = [];
        for (const f of Object.values(folders)) {
          if (f.parentId && frontier.includes(f.parentId) && !childIds.includes(f.id) && f.id !== id) {
            childIds.push(f.id);
            next.push(f.id);
          }
        }
        frontier = next;
      }
      dispatch({ type: 'folderDelete', id, childIds });
      markDirty('folder', id, { id }, true);
      for (const cid of childIds) markDirty('folder', cid, { id: cid }, true);
      const notes = dataRef.current.notes;
      for (const n of Object.values(notes)) {
        if (n.folderId && (n.folderId === id || childIds.includes(n.folderId))) {
          markDirty('note', n.id, { ...n, folderId: null, updatedAt: Date.now() }, false);
        }
      }
    },
    [markDirty],
  );

  /* ------------------------------ tasks ------------------------------ */

  const createTask = useCallback(
    (partial: Partial<Task>) => {
      const task = newTask(partial);
      dispatch({ type: 'taskUpsert', task });
      markDirty('task', task.id, task, false);
      return task;
    },
    [markDirty],
  );

  const updateTask = useCallback(
    (id: string, patch: Partial<Task>) => {
      const existing = dataRef.current.tasks[id];
      if (!existing) return;
      const next: Task = { ...existing, ...patch, updatedAt: Date.now() };
      dispatch({ type: 'taskUpsert', task: next });
      markDirty('task', id, next, false);
    },
    [markDirty],
  );

  const deleteTask = useCallback(
    (id: string) => {
      const existing = dataRef.current.tasks[id];
      dispatch({ type: 'taskDelete', id });
      if (existing) markDirty('task', id, { id }, true);
    },
    [markDirty],
  );

  const toggleTask = useCallback(
    (id: string) => {
      const existing = dataRef.current.tasks[id];
      if (!existing) return;
      const done = !existing.done;
      const next: Task = { ...existing, done, completedAt: done ? Date.now() : null, updatedAt: Date.now() };
      dispatch({ type: 'taskUpsert', task: next });
      markDirty('task', id, next, false);
    },
    [markDirty],
  );

  const createTasksFromText = useCallback(
    (items: { title: string; dueAt?: number | null; priority?: Priority }[], noteId: string | null = null) => {
      let count = 0;
      for (const item of items) {
        if (!item.title?.trim()) continue;
        const task = newTask({ title: item.title.trim(), dueAt: item.dueAt ?? null, priority: item.priority || 'medium', noteId });
        dispatch({ type: 'taskUpsert', task });
        markDirty('task', task.id, task, false);
        count++;
      }
      return count;
    },
    [markDirty],
  );

  /* ------------------------------ templates ------------------------------ */

  const saveTemplate = useCallback(
    (name: string, blocks: Block[], icon = 'document-text') => {
      const template: Template = {
        id: uid('tpl_'),
        name: name.trim() || i18n.t('untitled'),
        description: '',
        icon,
        blocks: blocks.map((b) => ({ ...b, id: uid('b_') })),
        builtin: false,
        createdAt: Date.now(),
      };
      dispatch({ type: 'templateUpsert', template });
    },
    [i18n],
  );

  const deleteTemplate = useCallback((id: string) => {
    dispatch({ type: 'templateDelete', id });
  }, []);

  /* ------------------------------ data ops ------------------------------ */

  const clearAllData = useCallback(async () => {
    const u = userRef.current;
    dispatch({ type: 'clearData' });
    dirtyRef.current = {};
    if (u) {
      await store.saveData(u.id, { notes: {}, folders: {}, tasks: {}, templates: {} });
      await store.saveDirty(u.id, {});
    }
  }, []);

  const importBackup = useCallback((payload: { notes?: Note[]; folders?: Folder[]; tasks?: Task[] }) => {
    let count = 0;
    const notes = (payload.notes || []).filter((n) => n && n.id);
    const folders = (payload.folders || []).filter((f) => f && f.id);
    const tasks = (payload.tasks || []).filter((x) => x && x.id);
    if (notes.length) {
      dispatch({ type: 'notesUpsert', notes });
      for (const n of notes) markDirty('note', n.id, n, false);
      count += notes.length;
    }
    if (folders.length) {
      dispatch({ type: 'foldersUpsert', folders });
      for (const f of folders) markDirty('folder', f.id, f, false);
    }
    if (tasks.length) {
      dispatch({ type: 'tasksUpsert', tasks });
      for (const x of tasks) markDirty('task', x.id, x, false);
    }
    return count;
  }, [markDirty]);

  const value: AppContextValue = {
    ready,
    user,
    data,
    settings,
    theme,
    i18n,
    sync,
    online,
    pendingCount,
    toasts,
    toast,
    dismissToast,
    setSettings,
    setLanguage,
    setThemeMode,
    t,
    signUp,
    signIn,
    signOut,
    updateProfile,
    createNote,
    updateNote,
    replaceNoteBlocks,
    deleteNote,
    restoreNote,
    purgeNote,
    duplicateNote,
    toggleNoteFlag,
    addRevision,
    createFolder,
    updateFolder,
    deleteFolder,
    createTask,
    updateTask,
    deleteTask,
    toggleTask,
    createTasksFromText,
    saveTemplate,
    deleteTemplate,
    clearAllData,
    importBackup,
    runSync,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
