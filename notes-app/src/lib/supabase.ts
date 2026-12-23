import type { SyncItem } from '../types';

export const SUPABASE_SQL = `-- ASG Notes sync schema (run once in Supabase → SQL editor)
create table if not exists asg_data (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('note','folder','task')),
  item_id text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  unique (user_id, kind, item_id)
);
alter table asg_data enable row level security;
drop policy if exists "asg own rows" on asg_data;
create policy "asg own rows" on asg_data
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);`;

export interface SupaCreds {
  url: string;
  anonKey: string;
}

export function hasCreds(c: SupaCreds): boolean {
  return /^https:\/\/([a-z0-9-]+\.)?supabase\.co/i.test(c.url.trim()) && c.anonKey.trim().length > 20;
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function headers(anonKey: string, token: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

export class SupabaseError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface RemoteUser {
  id: string;
  email: string;
  name: string;
  token: string;
}

async function readError(res: Response): Promise<string> {
  try {
    const j = await res.json();
    return j.msg || j.error_description || j.message || j.error || JSON.stringify(j).slice(0, 200);
  } catch {
    return `HTTP ${res.status}`;
  }
}

export async function sbSignUp(creds: SupaCreds, email: string, password: string, name: string): Promise<RemoteUser> {
  const url = normalizeUrl(creds.url);
  const res = await fetch(`${url}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: creds.anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, data: { full_name: name, display_name: name } }),
  });
  if (!res.ok) throw new SupabaseError(res.status, await readError(res));
  const data = await res.json();
  if (!data?.access_token) {
    throw new SupabaseError(400, data?.msg || 'Signup requires email confirmation. Confirm it, then sign in.');
  }
  return {
    id: data.user?.id || data.id,
    email,
    name,
    token: data.access_token,
  };
}

export async function sbSignIn(creds: SupaCreds, email: string, password: string): Promise<RemoteUser> {
  const url = normalizeUrl(creds.url);
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: creds.anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new SupabaseError(res.status, await readError(res));
  const data = await res.json();
  const meta = data.user?.user_metadata || {};
  return {
    id: data.user?.id,
    email,
    name: meta.display_name || meta.full_name || (email.split('@')[0] || 'User'),
    token: data.access_token,
  };
}

/** Upsert changed rows. Returns number of rows pushed. */
export async function sbPush(creds: SupaCreds, userId: string, token: string, items: SyncItem[]): Promise<number> {
  if (!items.length) return 0;
  const url = normalizeUrl(creds.url);
  const res = await fetch(`${url}/rest/v1/asg_data?on_conflict=user_id,kind,item_id`, {
    method: 'POST',
    headers: headers(creds.anonKey, token, {
      Prefer: 'resolution=merge-duplicates,return=minimal',
    }),
    body: JSON.stringify(
      items.map((i) => ({
        user_id: userId,
        kind: i.kind,
        item_id: i.id,
        payload: i.payload,
        deleted: i.deleted,
        updated_at: new Date(i.updatedAt).toISOString(),
      })),
    ),
  });
  if (!res.ok) throw new SupabaseError(res.status, await readError(res));
  return items.length;
}

/** Pull rows changed after `since` (epoch ms). */
export async function sbPull(
  creds: SupaCreds,
  userId: string,
  token: string,
  since: number,
): Promise<SyncItem[]> {
  const url = normalizeUrl(creds.url);
  const sinceISO = new Date(since || 1).toISOString();
  const res = await fetch(
    `${url}/rest/v1/asg_data?select=kind,item_id,payload,updated_at,deleted&user_id=eq.${userId}&updated_at=gt.${sinceISO}&order=updated_at.asc&limit=2000`,
    { headers: headers(creds.anonKey, token) },
  );
  if (!res.ok) throw new SupabaseError(res.status, await readError(res));
  const rows = (await res.json()) as Array<{
    kind: 'note' | 'folder' | 'task';
    item_id: string;
    payload: unknown;
    updated_at: string;
    deleted: boolean;
  }>;
  return rows.map((r) => ({
    kind: r.kind,
    id: r.item_id,
    payload: r.payload,
    updatedAt: new Date(r.updated_at).getTime(),
    deleted: !!r.deleted,
  }));
}
