import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Settings, StoredUser, SyncItem } from '../types';
import { sha256 } from './crypto';

const KEYS = {
  users: 'asg:v1:users',
  session: 'asg:v1:session',
  settings: 'asg:v1:settings',
  data: (uid: string) => `asg:v1:data:${uid}`,
  dirty: (uid: string) => `asg:v1:dirty:${uid}`,
  remote: 'asg:v1:remote-token',
};

export interface PersistedData {
  notes: Record<string, import('../types').Note>;
  folders: Record<string, import('../types').Folder>;
  tasks: Record<string, import('../types').Task>;
  templates: Record<string, import('../types').Template>;
}

export const emptyData: PersistedData = { notes: {}, folders: {}, tasks: {}, templates: {} };

async function getJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function setJSON(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable — ignore, in-memory state still works */
  }
}

export async function loadUsers(): Promise<StoredUser[]> {
  return getJSON<StoredUser[]>(KEYS.users, []);
}

export async function saveUsers(users: StoredUser[]): Promise<void> {
  await setJSON(KEYS.users, users);
}

export async function loadSession(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(KEYS.session);
  } catch {
    return null;
  }
}

export async function saveSession(userId: string | null): Promise<void> {
  try {
    if (userId === null) await AsyncStorage.removeItem(KEYS.session);
    else await AsyncStorage.setItem(KEYS.session, userId);
  } catch {
    /* ignore */
  }
}

export const defaultSettings: Settings = {
  theme: 'system',
  lang: 'en',
  fontSize: 16,
  sort: 'edited',
  geminiModel: 'gemini-2.5-flash',
  lastSyncAt: 0,
  supabaseUrl: '',
  supabaseAnonKey: '',
  geminiKey: '',
};

export async function loadSettings(): Promise<Settings> {
  const partial = await getJSON<Partial<Settings>>(KEYS.settings, {});
  return { ...defaultSettings, ...partial };
}

export async function saveSettings(s: Settings): Promise<void> {
  await setJSON(KEYS.settings, s);
}

export async function loadData(userId: string): Promise<PersistedData> {
  const data = await getJSON<PersistedData>(KEYS.data(userId), emptyData);
  return {
    notes: data.notes || {},
    folders: data.folders || {},
    tasks: data.tasks || {},
    templates: data.templates || {},
  };
}

export async function saveData(userId: string, data: PersistedData): Promise<void> {
  await setJSON(KEYS.data(userId), data);
}

export async function loadDirty(userId: string): Promise<Record<string, SyncItem>> {
  return getJSON<Record<string, SyncItem>>(KEYS.dirty(userId), {});
}

export async function saveDirty(userId: string, dirty: Record<string, SyncItem>): Promise<void> {
  await setJSON(KEYS.dirty(userId), dirty);
}

export async function saveRemoteToken(token: string | null): Promise<void> {
  try {
    if (token) await AsyncStorage.setItem(KEYS.remote, sha256(token).slice(0, 32) + token);
    else await AsyncStorage.removeItem(KEYS.remote);
  } catch {
    /* ignore */
  }
}

export async function loadRemoteToken(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.remote);
    if (!raw) return null;
    return raw.slice(32);
  } catch {
    return null;
  }
}

export async function wipeUserData(userId: string): Promise<void> {
  try {
    await AsyncStorage.multiRemove([KEYS.data(userId), KEYS.dirty(userId)]);
  } catch {
    /* ignore */
  }
}
