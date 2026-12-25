const DUMMY = '201000000777';
const FAILED = [];
import fs from 'fs';
const W = '/workspace/asg-apk-factor/savanot-bot/_worker.js';
let src = fs.readFileSync(W, 'utf8');
src = src.replace(/import\s*\{[^}]*\}\s*from\s*['"]cloudflare:sockets['"];?/g, 'const connect = () => { throw new Error("no sockets"); };');
fs.writeFileSync('/tmp/w104.mjs', src);

const store = new Map();
const KV = {
  async get(k, o) { const v = store.has(k) ? store.get(k) : null; if (v == null) return null; return v; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = '', limit = 1000 } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })), list_complete: true }; }
};

const kvRows = new Map();
const lib = [];
const rtask = [];
function like(v, pat) { return new RegExp('^' + String(pat).replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i').test(String(v || '')); }
function exec(sql, a) {
  const q = sql.replace(/\s+/g, ' ').trim();
  if (/sqlite_master/i.test(q)) return { rows: [{ name: 'kv' }] };
  if (/^CREATE/i.test(q)) return { rows: [] };
  if (/^SELECT v FROM kv WHERE k=\?/.test(q)) return { rows: kvRows.has(a[0]) ? [{ v: kvRows.get(a[0]) }] : [] };
  if (/^SELECT k FROM kv WHERE k LIKE \? LIMIT \?/.test(q)) { const pat = String(a[0]).replace(/%/g, ''); return { rows: [...kvRows.keys()].filter(k => k.indexOf(pat) === 0).slice(0, a[1]).map(k => ({ k })) }; }
  if (/^INSERT INTO kv/i.test(q)) { kvRows.set(a[0], a[1]); return { rows: [], changes: 1 }; }
  if (/^DELETE FROM kv WHERE k=\?/.test(q)) { kvRows.delete(a[0]); return { rows: [], changes: 1 }; }
  if (/^SELECT count\(\*\) AS n FROM kv/.test(q)) return { rows: [{ n: kvRows.size }] };
  if (/^INSERT INTO lib/i.test(q)) { lib.push({ id: a[0], phone: a[1], kind: a[2], text: a[3], at: a[4], updated_at: a[5] }); return { rows: [], changes: 1 }; }
  if (/^SELECT id FROM lib WHERE phone=\? AND lower\(trim\(text\)\)=lower\(trim\(\?\)\)/.test(q)) {
    const hit = lib.find(r => r.phone === a[0] && r.text.trim().toLowerCase() === String(a[1]).trim().toLowerCase());
    return { rows: hit ? [{ id: hit.id }] : [] };
  }
  if (/^SELECT id,kind,text,at FROM lib WHERE phone=\? AND kind=\?/.test(q)) {
    return { rows: lib.filter(r => r.phone === a[0] && r.kind === a[1]).slice(-a[2]).reverse() };
  }
  if (/^SELECT id,kind,text,at FROM lib WHERE phone=\? ORDER BY at DESC/.test(q)) {
    return { rows: lib.filter(r => r.phone === a[0]).slice(-a[1]).reverse() };
  }
  if (/^SELECT id,kind,text,at FROM lib WHERE phone=\? AND text LIKE \?/.test(q)) {
    return { rows: lib.filter(r => r.phone === a[0] && like(r.text, a[1])).slice(0, a[2]) };
  }
  if (/^SELECT id,kind,text,at FROM lib WHERE phone=\? AND \(/.test(q)) {
    const pats = a.slice(1, -1); const lim = a[a.length - 1];
    return { rows: lib.filter(r => r.phone === a[0] && pats.some(pp => like(r.text, pp))).slice(0, lim) };
  }
  if (/^DELETE FROM lib WHERE phone=\? AND text LIKE \?/.test(q)) {
    const before = lib.length;
    for (let i = lib.length - 1; i >= 0; i--) if (lib[i].phone === a[0] && like(lib[i].text, a[1])) lib.splice(i, 1);
    return { rows: [], changes: before - lib.length };
  }
  if (/^SELECT count\(\*\) AS n FROM lib WHERE phone=\?/.test(q)) return { rows: [{ n: lib.filter(r => r.phone === a[0]).length }] };
  if (/^INSERT INTO rtask/i.test(q)) { rtask.push(a); return { rows: [], changes: 1 }; }
  if (/^SELECT \* FROM lib/.test(q)) return { rows: lib };
  if (/^SELECT \* FROM rtask/.test(q)) return { rows: rtask };
  return { rows: [] };
}
const DB = {
  prepare(sql) {
    const st = { args: [], bind(...x) { this.args = x; return this; } };
    st.first = async () => { const r = exec(sql, st.args); return r.rows[0] || null; };
    st.all = async () => ({ results: exec(sql, st.args).rows });
    st.run = async () => ({ meta: { changes: exec(sql, st.args).changes || 1 } });
    return st;
  }
};

const OUT = [];
globalThis.fetch = async (url, init = {}) => {
  const u = typeof url === 'string' ? url : (url && url.url) || '';
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
  if (u.includes('generativelanguage.googleapis.com')) {
    let txt = '';
    try { const b = JSON.parse(init.body || '{}'); txt = JSON.stringify((b.contents || []).slice(-1)[0] || {}); } catch (e) {}
    if (txt.indexOf('remind') >= 0) {
      const when = new Date(Date.now() + 3 * 86400000).toISOString().replace('Z', '+00:00');
      return J({ candidates: [{ content: { parts: [{ text: JSON.stringify({ tool: 'remind', input: when, answer: 'MEETING' }) }] } }] });
    }
    return J({ candidates: [{ content: { parts: [{ text: JSON.stringify({ tool: 'none', answer: 'OK' }) }] } }] });
  }
  if (u.includes('graph.facebook.com')) {
    let j = {};
    try { j = JSON.parse(init.body || '{}'); } catch (e) {}
    const t = (j.text && j.text.body) || (j.audio ? '[audio]' : '');
    if (j.to === DUMMY) { if (t) FAILED.push(t); return J({ error: { message: 'Recipient phone number not in allowed list', code: 131030 } }, 400); }
    if (t) OUT.push(t);
    return J({ messages: [{ id: 'wamid.OUT' }] });
  }
  return new Response('', { status: 200 });
};

const mod = await import('/tmp/w104.mjs?' + Date.now());
const env = { BOT_KV: KV, BOT_DB: DB, CRON_SECRET: 'k', GEMINI_KEY: 'gk', WHATSAPP_TOKEN: 'tok', PHONE_NUMBER_ID: 'pid', AI: { run: async () => ({ response: 'x' }) } };
const FROM = '201000000777';

async function send(text) {
  const pending = [];
  const body = { entry: [{ changes: [{ field: 'messages', value: { messages: [{ from: FROM, id: 'wamid.T' + Math.random().toString(36).slice(2, 8), type: 'text', text: { body: text }, timestamp: '1' }], contacts: [{ profile: { name: 'Ahmed' }, wa_id: FROM }] } }] }] };
  await mod.default.fetch(new Request('https://savanot-bot.pages.dev/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, { waitUntil: (p) => pending.push(p) });
  await Promise.allSettled(pending);
  return OUT[OUT.length - 1] || '';
}


// ---- health activity test: start from a broken row that has only {day, used} ----
kvRows.set('logs', JSON.stringify({ day: new Date().toISOString().slice(0,10), used: 5 }));
const before = await send('ازيك يا سند');
const hr = await mod.default.fetch(new Request('https://savanot-bot.pages.dev/admin/health', { headers: { 'x-admin-key': 'k' } }), env, { waitUntil: () => {} });
const h = await hr.json();
console.log(JSON.stringify({ reply: String(before).slice(0, 80), status: hr.status, build: h.build, activity: h.activity, storage_day: h.storage && h.storage.day }, null, 1));

const out = {};
out.create = await send('remind me in 3 days about the meeting');
out.createReply = FAILED.slice(-1)[0] || '';
let remKey = null, remFrom = null;
for (const k of store.keys()) if (k.indexOf('rem:') === 0) { remKey = k; remFrom = 'kv'; }
for (const k of kvRows.keys()) if (k.indexOf('rem:') === 0) { remKey = k; remFrom = 'd1'; }
out.remKeyFound = !!remKey; out.remFrom = remFrom;
if (remKey) {
  const raw = remFrom === 'd1' ? kvRows.get(remKey) : store.get(remKey);
  const r = JSON.parse(raw); r.at = Date.now() - 5000; r.lastTry = 0;
  if (remFrom === 'd1') kvRows.set(remKey, JSON.stringify(r)); else store.set(remKey, JSON.stringify(r));
}
const tickRes = await mod.default.fetch(new Request('https://savanot-bot.pages.dev/tick', { headers: { 'x-admin-key': 'k' } }), env, { waitUntil: () => {} });
out.tick = await tickRes.json();
out.reminderSurvived = remKey ? (store.has(remKey) || kvRows.has(remKey)) : false;
out.reminderAfter = remKey ? JSON.parse((kvRows.get(remKey) || store.get(remKey)) || '{}') : null;
out.dfail = kvRows.get('dfail:' + DUMMY) || store.get('dfail:' + DUMMY) || null;
out.nextReply = await send('hello');
out.surfaced = FAILED.slice(-1)[0] || '';
console.log(JSON.stringify(out, null, 1));
