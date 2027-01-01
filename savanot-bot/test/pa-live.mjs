// Live-model test: the real _worker.js (b202-pa1) with the real Gemini key through the
// OpenAI-compatible endpoint. Only Meta's Graph API is faked, so nothing is sent to WhatsApp.
import fs from 'fs';
import { DatabaseSync } from 'node:sqlite';

const SRC = process.env.SRC || '/workspace/sb/_worker.js';
const TEST_MOD = '/workspace/sb/test/wl.mjs';
let code = fs.readFileSync(SRC, 'utf8');
code = code.replace("import { connect } from 'cloudflare:sockets';", "import { connect } from './sockets-shim.mjs';");
fs.writeFileSync(TEST_MOD, code);
fs.writeFileSync('/workspace/sb/test/sockets-shim.mjs', 'export function connect(){ throw new Error("sockets not available in the simulator"); }\n');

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
    async run() { const r = st.run(...args); const ch = Number(r.changes || 0); return { success: true, changes: ch, meta: { changes: ch, last_row_id: Number(r.lastInsertRowid || 0) } }; }
  };
}
const D1 = { prepare(sql) { return stmt(sql, []); } };
const store = new Map();
const KV = {
  async get(k, o) { const v = store.has(k) ? store.get(k) : null; if (v == null) return null; if (o && o.type === 'json') { try { return JSON.parse(v); } catch (e) { return null; } } return v; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = '', limit = 1000 } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })), list_complete: true }; }
};
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAeUlEQVR4nO3PQQkAMAzAwIqof2UTMxF7HINABFzm7H7dcEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFj12qxUDxeFqrFAAAAABJRU5ErkJggg==';
const out = [];
const calls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = typeof url === 'string' ? url : (url && url.url) || '';
  const body = init && init.body ? String(init.body) : '';
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
  if (u.includes('lookaside.test')) return new Response(Buffer.from(PNG_B64, 'base64'), { status: 200, headers: { 'content-type': 'image/png' } });
  if (u.includes('graph.facebook.com') && (!init.method || init.method === 'GET')) return J({ url: 'https://lookaside.test/media/img.png', mime_type: 'image/png', id: 'MEDIA1' });
  if (u.includes('graph.facebook.com')) {
    let j = {}; try { j = JSON.parse(body); } catch (e) {}
    if (j.type === 'text') out.push({ kind: 'text', text: j.text.body });
    else if (j.type === 'reaction') out.push({ kind: 'reaction', emoji: j.reaction.emoji });
    else if (j.status === 'read') out.push({ kind: 'read' });
    return J({ messages: [{ id: 'wamid.OUT' + Math.random().toString(36).slice(2, 8) }] });
  }
  if (u.includes('/chat/completions')) { calls.push({ at: Date.now(), body: JSON.parse(body) }); return realFetch(url, init); }
  return J({});
};

const worker = (await import(TEST_MOD + '?' + Date.now())).default;
const env = { BOT_DB: D1, BOT_KV: KV, WHATSAPP_TOKEN: 'tok', PHONE_NUMBER_ID: '1537435856119683', VERIFY_TOKEN: 'vt', GEMINI_KEY: process.env.GK, PA_API_KEY: process.env.GK, OWNER_NUMBER: '201208875054', AI: null };
const pending = [];
const ctx = { waitUntil(p) { pending.push(Promise.resolve(p).catch(e => console.log('BG ERR', e && e.message))); }, passThroughOnException() {} };
async function drain() { while (pending.length) { const p = pending.shift(); await p; } }
let pass = 0, fail = 0;
const chk = (n, c, x = '') => { if (c) { pass++; console.log('PASS ', n, x ? '| ' + x : ''); } else { fail++; console.log('FAIL ', n, x ? '| ' + x : ''); } };
let seq = 0;
const pause = (ms) => new Promise(r => setTimeout(r, ms));
async function say(text) {
  await pause(2500);
  const from = '201208875054';
  const body = { entry: [{ changes: [{ field: 'messages', value: { contacts: [{ profile: { name: 'Ahmed' }, wa_id: from }], messages: [{ id: 'wamid.L' + (++seq), from, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }] };
  const t0 = Date.now();
  await (await worker.fetch(new Request('https://savanot-bot.pages.dev/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, ctx)).text();
  await drain();
  return Date.now() - t0;
}
async function image(caption) {
  await pause(2500);
  const from = '201208875054';
  const body = { entry: [{ changes: [{ field: 'messages', value: { contacts: [{ profile: { name: 'Ahmed' }, wa_id: from }], messages: [{ id: 'wamid.LI' + (++seq), from, timestamp: String(Math.floor(Date.now() / 1000)), type: 'image', image: { id: 'MEDIA1', mime_type: 'image/png', caption } }] } }] }] };
  await (await worker.fetch(new Request('https://savanot-bot.pages.dev/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, ctx)).text();
  await drain();
}
const row = (sql, ...a) => db.prepare(sql).get(...a);
const cairo = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(ms));
const lastReply = () => (out.filter(o => o.kind === 'text').slice(-1)[0] || {}).text || '';
const logs = () => { try { return JSON.parse(store.get('log:sends') || '[]').slice(-6); } catch (e) { return []; } };

if (process.env.DEBUG) {
  const from='201208875054';
  const body={entry:[{changes:[{field:'messages',value:{contacts:[{profile:{name:'A'},wa_id:from}],messages:[{id:'wamid.D1',from,timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:'فكرني بكرة الساعة 7 الصبح أراجع الفصل التالت'}}]}}]}]};
  await (await worker.fetch(new Request('https://savanot-bot.pages.dev/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),env,ctx)).text();
  await drain();
  console.log('LOGS:', store.get('log:sends'));
  console.log('OUT:', JSON.stringify(out).slice(0,600));
  process.exit(0);
}

// L1 — a relative time in Arabic ("بكرة الساعة 7 الصبح")
let ms1 = await say('فكرني بكرة الساعة 7 الصبح أراجع الفصل التالت');
const r1 = row("SELECT * FROM reminders ORDER BY id DESC LIMIT 1");
const want1 = cairo(Date.now() + 86400000);
const day1 = want1.split(', ')[0];
chk('L1 reminder created by the real model', !!r1 && r1.text.includes('الفصل'), r1 ? r1.text : 'none');
chk('L1 lands tomorrow at 07:00 Cairo', r1 && cairo(r1.due_at).endsWith('07:00') && cairo(r1.due_at).startsWith(day1), r1 ? cairo(r1.due_at) : '');
console.log('     reply:', lastReply().slice(0, 90), '|', ms1 + 'ms');

// L2 — "بعد ساعتين"
await say('فكرني بعد ساعتين أذاكر رياضة');
const r2 = row("SELECT * FROM reminders ORDER BY id DESC LIMIT 1");
chk('L2 +2h reminder', r2 && Math.abs(r2.due_at - (Date.now() + 7200000)) < 3 * 60000, r2 ? cairo(r2.due_at) : '');

// L3 — memory save then recall
await say('احفظ إن أنا بحب القهوة السادة وبذاكر بالليل');
chk('L3 memory saved', !!row("SELECT * FROM memories WHERE content LIKE '%قهوة%'"));
out.length = 0; calls.length = 0;
await say('أنا بحب إيه؟ وبدأت أذاكر إمتى؟');
const sys = calls[0] && calls[0].body.messages[0].content;
chk('L3 memory injected into the system prompt', /قهوة/.test(String(sys)));
chk('L3 answer uses the memory', /قهوة/.test(lastReply()), lastReply().slice(0, 80));

// L4 — a photo gets a real answer
out.length = 0; calls.length = 0;
await image('إيه لون الصورة دي؟');
const imgPart = calls[0] && calls[0].body.messages[1].content.find(p => p.type === 'image_url');
chk('L4 image reached the model as a data URL', !!imgPart && String(imgPart.image_url.url).startsWith('data:image/png;base64,'));
chk('L4 model described the image', /أحمر|حمر|red/i.test(lastReply()), lastReply().slice(0, 80));
if (!/أحمر|حمر|red/i.test(lastReply())) console.log('     logs:', JSON.stringify(logs()));

// L5 — a smart reaction
out.length = 0;
await say('شكرا يا سند، تعبت معايا');
chk('L5 thanks got a ❤️ reaction', out.some(o => o.kind === 'reaction' && o.emoji === '❤️'));

// L6 — a monthly reminder
await say('فكرني كل شهر يوم 15 الساعة 9 الصبح بقسط النت');
const r6 = row("SELECT * FROM reminders ORDER BY id DESC LIMIT 1");
chk('L6 monthly reminder', r6 && r6.repeat_rule === 'monthly' && cairo(r6.due_at).endsWith('09:00'), r6 ? cairo(r6.due_at) + ' ' + r6.repeat_rule : '');

// L7 — a follow-up
await say('تابع معايا موضوع المذاكرة كل ساعة');
const f7 = row("SELECT * FROM followups ORDER BY id DESC LIMIT 1");
chk('L7 follow-up every 60 min', f7 && f7.interval_minutes === 60, f7 ? String(f7.interval_minutes) : 'none');
if (!f7) console.log('     logs:', JSON.stringify(logs()), 'reply:', lastReply().slice(0,80));

// L8 — listing
out.length = 0; calls.length = 0;
await say('عندي كام تذكير؟');
const toolUsed = calls.some(c => c.body.messages.some(m => m.role === 'tool'));
chk('L8 list answered from the store', toolUsed && /تذكير|الفصل|رياضة|قسط/.test(lastReply()), lastReply().slice(0, 90));
if (!toolUsed) console.log('     logs:', JSON.stringify(logs()));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
