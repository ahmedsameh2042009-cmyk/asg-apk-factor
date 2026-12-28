// Live-model test: the real _worker.js, a real SQLite (D1 stand-in), and the REAL Gemini
// model with its real function-calling. Only WhatsApp is simulated (fake Graph endpoint),
// so nothing is delivered to anyone.
import fs from 'fs';
import { DatabaseSync } from 'node:sqlite';

const SRC = '/workspace/sb/_worker.js';
const TEST_MOD = '/workspace/sb/test/w.mjs';
let code = fs.readFileSync(SRC, 'utf8');
code = code.replace("import { connect } from 'cloudflare:sockets';", "import { connect } from './sockets-shim.mjs';");
fs.writeFileSync(TEST_MOD, code);

const KEY = fs.readFileSync('/home/sandbox/.vault/gemini-api-key-2-e590e4/password', 'utf8').trim();
const MODEL = 'gemini-3.1-flash-lite';
const VOICE = fs.readFileSync('/tmp/v.ogg');

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at TEXT)');
db.exec('CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, at TEXT)');
function stmt(sql, args) {
  const st = db.prepare(sql);
  const norm = (a) => a.map(v => (v === undefined ? null : (typeof v === 'boolean' ? (v ? 1 : 0) : v)));
  return {
    bind(...a) { return stmt(sql, norm(a)); },
    async all() { return { results: st.all(...args).map(r => ({ ...r })), success: true, meta: {} }; },
    async first() { const r = st.get(...args); return r ? { ...r } : null; },
    async run() { const r = st.run(...args); const ch = Number(r.changes || 0); return { success: true, changes: ch, meta: { changes: ch } }; }
  };
}
const D1 = { prepare(sql) { return stmt(sql, []); } };
const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = '', limit = 1000 } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })), list_complete: true }; }
};

const realFetch = globalThis.fetch.bind(globalThis);
const out = [];
const model = [];
let t0 = Date.now();
globalThis.fetch = async (url, init = {}) => {
  const u = typeof url === 'string' ? url : (url && url.url) || '';
  const body = init && init.body ? String(init.body) : '';
  if (u.includes('lookaside.test')) return new Response(VOICE, { status: 200, headers: { 'content-type': 'audio/ogg' } });
  if (u.includes('graph.facebook.com') && (!init.method || init.method === 'GET')) return new Response(JSON.stringify({ url: 'https://lookaside.test/voice.ogg', mime_type: 'audio/ogg; codecs=opus' }), { status: 200, headers: { 'content-type': 'application/json' } });
  if (u.includes('graph.facebook.com')) {
    let j = {}; try { j = JSON.parse(body); } catch (e) {}
    if (j.type === 'text') out.push({ kind: 'text', text: j.text.body });
    else if (j.type === 'reaction') out.push({ kind: 'reaction', emoji: j.reaction.emoji });
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.OUT1' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (u.includes('generativelanguage.googleapis.com')) {
    const real = u.replace(/key=[^&]*/, 'key=' + KEY);
    const started = Date.now();
    const r = await realFetch(real, { method: init.method || 'POST', headers: { 'content-type': 'application/json' }, body });
    const text = await r.text();
    model.push({ ms: Date.now() - started, status: r.status, tools: body.includes('functionDeclarations'), err: r.ok ? null : text.slice(0, 200) });
    return new Response(text, { status: r.status, headers: { 'content-type': 'application/json' } });
  }
  return new Response('', { status: 200 });
};

const mod = await import(TEST_MOD + '?live=' + Date.now());
const PHONE = '201208875054';
const env = { BOT_DB: D1, BOT_KV: KV, CRON_SECRET: 'k', TICK_KEY: 'tk', GEMINI_KEY: KEY, GEMINI_MODEL: MODEL, WHATSAPP_TOKEN: 'tok', PHONE_NUMBER_ID: 'pid', OWNER_PHONE: PHONE };
let seq = 0, cursor = 0;
async function inbound(text) {
  seq++;
  const body = { entry: [{ changes: [{ field: 'messages', value: { messages: [{ from: PHONE, id: 'wamid.L' + seq, type: 'text', text: { body: text }, timestamp: '1' }], contacts: [{ profile: { name: 'أحمد' }, wa_id: PHONE }] } }] }] };
  const pending = [];
  const s = Date.now();
  await mod.default.fetch(new Request('https://savanot-bot.pages.dev/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, { waitUntil: p => pending.push(p) });
  await Promise.allSettled(pending);
  return { ms: Date.now() - s, got: out.splice(cursor) };
}
async function inboundVoice() {
  seq++;
  const body = { entry: [{ changes: [{ field: 'messages', value: { messages: [{ from: PHONE, id: 'wamid.V' + seq, type: 'audio', audio: { id: 'MEDIA1', mime_type: 'audio/ogg', voice: true }, timestamp: '1' }], contacts: [{ profile: { name: 'أحمد' }, wa_id: PHONE }] } }] }] };
  const pending = [];
  const s = Date.now();
  await mod.default.fetch(new Request('https://savanot-bot.pages.dev/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, { waitUntil: p => pending.push(p) });
  await Promise.allSettled(pending);
  return { ms: Date.now() - s, got: out.splice(cursor) };
}
const rows = (sql, ...a) => db.prepare(sql).all(...a).map(r => ({ ...r }));

const results = [];
function check(name, ok, detail) { results.push({ name, ok }); console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '\n        ' + detail : '')); }

// 1. task by text
let r = await inbound('فكرني بعد 20 دقيقة أراجع الفصل التالت');
let t = rows('SELECT * FROM task ORDER BY created_at DESC LIMIT 1')[0];
check('LIVE 1 task saved by the real model', !!t && t.kind === 'reminder' && Math.abs(t.due_at - (Date.now() + 20 * 60000)) < 5 * 60000,
  t ? `title=${t.title} | kind=${t.kind} | due=+${Math.round((t.due_at - Date.now()) / 60000)}m | reply="${(r.got.find(x => x.kind === 'text') || {}).text}"` : 'no row');

// 2. pomodoro by text
r = await inbound('ابدأ جلسة مذاكرة 45 دقيقة فيزياء');
let f = rows("SELECT * FROM focus WHERE status='running' ORDER BY started_at DESC LIMIT 1")[0];
check('LIVE 2 focus session started', !!f && f.duration_min === 45 && /فيزياء/.test(f.subject || ''),
  f ? `subject=${f.subject} min=${f.duration_min} | reply="${(r.got.find(x => x.kind === 'text') || {}).text}"` : 'no row');

// 3. stats fast path
const m0 = model.length;
r = await inbound('احصائياتي');
check('LIVE 3 stats from the rows, no model call', model.length === m0 && (r.got.find(x => x.kind === 'text') || {}).text?.includes('إحصائياتك'),
  (r.got.find(x => x.kind === 'text') || {}).text?.replace(/\n/g, ' | ').slice(0, 160));

// 4. plain chat
r = await inbound('ازيك يا سند عامل ايه');
check('LIVE 4 natural chat reply', !!r.got.find(x => x.kind === 'text' && x.text.length > 3),
  (r.got.find(x => x.kind === 'text') || {}).text?.slice(0, 140));

// 5. voice note -> requirements extracted (real audio, real transcription, real tools)
r = await inboundVoice();
const voiceTask = rows("SELECT * FROM task WHERE title LIKE '%الفصل الرابع%' ORDER BY created_at DESC LIMIT 1")[0];
check('LIVE 5 voice note understood and turned into a task', !!voiceTask,
  voiceTask ? `title=${voiceTask.title} | due=${new Date(voiceTask.due_at).toISOString()} | subject=${voiceTask.subject} | reply="${(r.got.find(x => x.kind === 'text') || {}).text}"` : 'no row: ' + JSON.stringify(r.got).slice(0, 300));

// 6. the tick still works with real rows
const st = await mod.default.fetch(new Request('https://savanot-bot.pages.dev/tick', { method: 'GET', headers: { 'x-tick-key': 'tk' } }), env, { waitUntil: () => {} });
const tickJson = await st.json();
check('LIVE 6 /tick runs', st.status === 200 && typeof tickJson.ticked === 'number', JSON.stringify(tickJson));

console.log('\nmodel calls: ' + model.length + ' | errors: ' + model.filter(m => m.err).length + ' | avg ' + Math.round(model.reduce((a, m) => a + m.ms, 0) / Math.max(1, model.length)) + 'ms');
for (const m of model.filter(x => x.err)) console.log('  model error: ' + m.err);
const failed = results.filter(x => !x.ok).length;
console.log((results.length - failed) + '/' + results.length + ' passed');
process.exit(failed ? 1 : 0);
