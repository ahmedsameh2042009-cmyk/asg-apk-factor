// Offline simulator for the personal-agent layer (b202-pa1).
// Runs the REAL _worker.js against a real SQLite (D1 stand-in), a KV stand-in and a
// fake Meta Graph endpoint, and drives it through synthetic WhatsApp webhooks + /pa/tick.
import fs from 'fs';
import { DatabaseSync } from 'node:sqlite';

const SRC = '/workspace/sb/_worker.js';
const TEST_MOD = '/workspace/sb/test/w.mjs';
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

// tiny 4x4 red PNG for the image test
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAeUlEQVR4nO3PQQkAMAzAwIqof2UTMxF7HINABFzm7H7dcEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFj12qxUDxeFqrFAAAAABJRU5ErkJggg==';

const out = [];        // what the bot sent through Graph
const modelCalls = []; // every model request body
let queue = [];        // scripted assistant messages (popped per call)
let refuseText = false;

globalThis.fetch = async (url, init = {}) => {
  const u = typeof url === 'string' ? url : (url && url.url) || '';
  const body = init && init.body ? String(init.body) : '';
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
  if (u.includes('lookaside.test')) return new Response(Buffer.from(PNG_B64, 'base64'), { status: 200, headers: { 'content-type': 'image/png' } });
  if (u.includes('graph.facebook.com') && (!init.method || init.method === 'GET')) return J({ url: 'https://lookaside.test/media/img.png', mime_type: 'image/png', id: 'MEDIA1' });
  if (u.includes('graph.facebook.com')) {
    let j = {};
    try { j = JSON.parse(body); } catch (e) {}
    if (j.type === 'text' && refuseText) { out.push({ kind: 'text_refused', to: j.to, text: j.text.body }); return J({ error: { code: 131047, message: 'Re-engagement message' } }, 400); }
    if (j.type === 'text') out.push({ kind: 'text', to: j.to, text: j.text.body });
    else if (j.type === 'reaction') out.push({ kind: 'reaction', to: j.to, emoji: j.reaction.emoji, mid: j.reaction.message_id });
    else if (j.status === 'read') out.push({ kind: 'read', id: j.message_id });
    else out.push({ kind: 'other', raw: body.slice(0, 120) });
    return J({ messages: [{ id: 'wamid.OUT' + Math.random().toString(36).slice(2, 8) }] });
  }
  if (u.includes('/chat/completions')) {
    let j = {};
    try { j = JSON.parse(body); } catch (e) {}
    modelCalls.push(j);
    const m = queue.length ? queue.shift() : { role: 'assistant', content: 'تمام يا صاحبي' };
    return J({ choices: [{ index: 0, message: m, finish_reason: m.tool_calls ? 'tool_calls' : 'stop' }] });
  }
  return J({});
};

const worker = (await import(TEST_MOD + '?' + Date.now())).default;
const env = { BOT_DB: D1, BOT_KV: KV, WHATSAPP_TOKEN: 'tok', PHONE_NUMBER_ID: '1537435856119683', VERIFY_TOKEN: 'vt', GEMINI_KEY: 'gk', CRON_SECRET: 'cs', PA_API_KEY: 'gk', OWNER_NUMBER: '201208875054', AI: null };
const pending = [];
const ctx = { waitUntil(p) { pending.push(Promise.resolve(p).catch(e => console.log('BG ERR', e && e.message))); }, passThroughOnException() {} };

let pass = 0, fail = 0;
function chk(name, cond, extra = '') {
  if (cond) { pass++; console.log('PASS ', name, extra ? '| ' + extra : ''); }
  else { fail++; console.log('FAIL ', name, extra ? '| ' + extra : ''); }
}
async function webhook(msg, from = '201208875054') {
  const body = { entry: [{ changes: [{ field: 'messages', value: { contacts: [{ profile: { name: 'Ahmed' }, wa_id: from }], messages: [Object.assign({ from, timestamp: String(Math.floor(Date.now() / 1000)) }, msg)] } }] }] };
  const res = await worker.fetch(new Request('https://savanot-bot.pages.dev/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, ctx);
  await res.text();
  while (pending.length) await pending.shift();
}
let seq = 0;
const txt = (t) => ({ id: 'wamid.IN' + (++seq), type: 'text', text: { body: t } });
const row = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const cairo = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(ms));

// ---------- T1: reminder from a relative Arabic time ----------
const t1due = Date.now() + 2 * 3600 * 1000;
const t1iso = new Date(t1due).toISOString();
queue = [
  { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'create_reminder', arguments: JSON.stringify({ text: 'أراجع الفصل الأول', datetime_iso: t1iso, repeat: 'none' }) } }] },
  { role: 'assistant', content: 'تمام يا أحمد، هفكرك الساعة ' + cairo(t1due).split(', ')[1] + ' ⏰' }
];
out.length = 0;
await webhook(txt('فكرني بعد ساعتين أراجع الفصل الأول'));
const r1 = row('SELECT * FROM reminders ORDER BY id DESC LIMIT 1');
chk('T1 reminder row saved', !!r1, r1 ? 'due=' + cairo(r1.due_at) + ' rule=' + r1.repeat_rule : '');
chk('T1 reminder time = +2h Cairo', r1 && Math.abs(r1.due_at - t1due) < 2000, r1 ? cairo(r1.due_at) : '');
chk('T1 reply sent', out.some(o => o.kind === 'text' && /هفكرك/.test(o.text)));
chk('T1 no reaction for a plain statement', !out.some(o => o.kind === 'reaction'));

// ---------- T2: the scheduler sends it once ----------
await worker.fetch(new Request('https://savanot-bot.pages.dev/pa/tick?k=bootstrap'), env, ctx); // first call mints the cron key
const key = JSON.parse(row("SELECT v FROM kv WHERE k='cfg:pa_cron'")?.v || 'null');
chk('T0 cron key minted in D1', typeof key === 'string' && key.startsWith('pa_'));
out.length = 0;
db.prepare('UPDATE reminders SET due_at=? WHERE id=?').run(Date.now() - 1000, r1.id);
out.length = 0;
const res2 = await worker.fetch(new Request('https://savanot-bot.pages.dev/pa/tick?k=' + (key || '')), env, ctx);
const j2 = await res2.json();
chk('T2 /pa/tick runs the scheduler', res2.status === 200 && typeof j2.pa_ticked === 'number', JSON.stringify(j2));
chk('T2 reminder delivered once', out.filter(o => o.kind === 'text' && /تذكير/.test(o.text)).length === 1);
chk('T2 reminder marked completed', row('SELECT status FROM reminders WHERE id=?', r1.id).status === 'completed');
chk('T2 outbound_log row sent', row("SELECT state FROM outbound_log WHERE task_type='reminder' AND task_id=?", r1.id)?.state === 'sent');
out.length = 0;
await worker.fetch(new Request('https://savanot-bot.pages.dev/pa/tick?k=' + (key || '')), env, ctx);
chk('T2 second tick sends nothing', out.filter(o => o.kind === 'text').length === 0);
chk('T2 no second outbound row', all('SELECT * FROM outbound_log').length === 1);

// ---------- T3: follow-up fires and reschedules ----------
queue = [
  { role: 'assistant', content: null, tool_calls: [{ id: 'call_2', type: 'function', function: { name: 'create_followup', arguments: JSON.stringify({ topic: 'بناء موقع الشركة', interval_minutes: 60 }) } }] },
  { role: 'assistant', content: 'تمام، هتابع معاك كل ساعة 👍' }
];
await webhook(txt('تابع معايا موضوع موقع الشركة كل ساعة'));
const f1 = row('SELECT * FROM followups ORDER BY id DESC LIMIT 1');
chk('T3 follow-up row saved', !!f1, f1 ? 'interval=' + f1.interval_minutes : '');
db.prepare('UPDATE followups SET next_at=?, last_context=? WHERE id=?').run(Date.now() - 1000, 'خلصت التصميم', f1.id);
out.length = 0;
await worker.fetch(new Request('https://savanot-bot.pages.dev/pa/tick?k=' + (key || '')), env, ctx);
chk('T3 follow-up fired', out.some(o => o.kind === 'text' && /متابعة/.test(o.text) && /خلصت التصميم/.test(o.text)));
const f2 = row('SELECT * FROM followups WHERE id=?', f1.id);
chk('T3 rescheduled one interval ahead', f2.next_at > Date.now() + 55 * 60000, cairo(f2.next_at));

// ---------- T4: memory saves and comes back in the next prompt ----------
queue = [
  { role: 'assistant', content: null, tool_calls: [{ id: 'call_3', type: 'function', function: { name: 'save_memory', arguments: JSON.stringify({ content: 'أحمد بيدرس أزهر علمي وامتحان الفيزياء يوم 20 يناير', category: 'دراسة' }) } }] },
  { role: 'assistant', content: 'حفظتها يا صاحبي ✅' }
];
await webhook(txt('احفظ إن امتحان الفيزياء يوم 20 يناير وأنا أزهري علمي'));
chk('T4 memory row saved', !!row("SELECT * FROM memories WHERE category='دراسة'"));
queue = [{ role: 'assistant', content: 'امتحان الفيزياء يوم 20 يناير' }];
modelCalls.length = 0;
await webhook(txt('فاكر امتحاناتي؟'));
const sys4 = modelCalls[0].messages[0].content;
chk('T4 memory in the system prompt', /امتحان الفيزياء يوم 20 يناير/.test(sys4));
chk('T4 memory ordered newest first', sys4.indexOf('[دراسة]') > 0);

// ---------- T5: password is not saved ----------
queue = [
  { role: 'assistant', content: null, tool_calls: [{ id: 'call_4', type: 'function', function: { name: 'save_memory', arguments: JSON.stringify({ content: 'الباسورد بتاعي 123456', category: 'حساب' }) } }] },
  { role: 'assistant', content: 'مش بحفظ كلمات المرور' }
];
await webhook(txt('احفظ الباسورد بتاعي 123456'));
chk('T5 secret refused by the tool', !row("SELECT * FROM memories WHERE content LIKE '%123456%'"));
chk('T5 tool returned an error to the model', modelCalls.some(c => c.messages.some(m => m.role === 'tool' && /مش بحفظ/.test(m.content))));

// ---------- T6: image goes to the model as a data URL ----------
queue = [{ role: 'assistant', content: 'الصورة فيها مسألة فيزياء' }];
modelCalls.length = 0;
out.length = 0;
await webhook({ id: 'wamid.IMG1', type: 'image', image: { id: 'MEDIA1', mime_type: 'image/png', caption: 'حل المسألة دي' } });
const uc = modelCalls[0].messages[1].content;
chk('T6 image sent as data URL', Array.isArray(uc) && uc.some(p => p.type === 'image_url' && String(p.image_url.url).startsWith('data:image/png;base64,')));
chk('T6 caption reached the model', uc.some(p => p.type === 'text' && /حل المسألة/.test(p.text)));
chk('T6 answer sent', out.some(o => o.kind === 'text' && /مسألة فيزياء/.test(o.text)));

// ---------- T7: smart reaction ----------
out.length = 0;
queue = [{ role: 'assistant', content: 'إيه اللي محيرك؟' }];
await webhook(txt('هو ليه السما زرقا؟'));
chk('T7 question got 🤔', out.some(o => o.kind === 'reaction' && o.emoji === '🤔'));
out.length = 0;
queue = [{ role: 'assistant', content: 'العفو يا صاحبي' }];
await webhook(txt('شكرا يا سند'));
chk('T7 thanks got ❤️', out.some(o => o.kind === 'reaction' && o.emoji === '❤️'));

// ---------- T8: a refused send is kept and retried, never lost ----------
queue = [
  { role: 'assistant', content: null, tool_calls: [{ id: 'call_5', type: 'function', function: { name: 'create_reminder', arguments: JSON.stringify({ text: 'اشرب مية', datetime_iso: new Date(Date.now() + 3600000).toISOString(), repeat: 'daily' }) } }] },
  { role: 'assistant', content: 'تمام، كل يوم' }
];
await webhook(txt('فكرني كل يوم بشرب المية'));
const r8 = row('SELECT * FROM reminders ORDER BY id DESC LIMIT 1');
db.prepare('UPDATE reminders SET due_at=? WHERE id=?').run(Date.now() - 1000, r8.id);
refuseText = true;
out.length = 0;
await worker.fetch(new Request('https://savanot-bot.pages.dev/pa/tick?k=' + (key || '')), env, ctx);
chk('T8 refused send logged as failed', row("SELECT state FROM outbound_log WHERE task_type='reminder' AND task_id=?", r8.id)?.state === 'failed');
chk('T8 reminder kept active (not lost)', row('SELECT status FROM reminders WHERE id=?', r8.id).status === 'active');
refuseText = false;
db.prepare("UPDATE outbound_log SET last_try=? WHERE task_type='reminder' AND task_id=?").run(Date.now() - 11 * 60000, r8.id);
out.length = 0;
await worker.fetch(new Request('https://savanot-bot.pages.dev/pa/tick?k=' + (key || '')), env, ctx);
chk('T8 retried after backoff and delivered', out.some(o => o.kind === 'text' && /اشرب مية/.test(o.text)));
chk('T8 daily repeat moved forward', row('SELECT due_at FROM reminders WHERE id=?', r8.id).due_at > Date.now() + 20 * 3600 * 1000);

// ---------- T9: calendar arithmetic, not fixed milliseconds ----------
// rows are inserted straight into the store so the anchor can sit in the past
const insRem = (text, dueMs, rule) => {
  const r = db.prepare("INSERT INTO reminders(text,due_at,repeat_rule,created_at) VALUES(?,?,?,?)").run(text, dueMs, rule, Date.now());
  return Number(r.lastInsertRowid);
};
const at = (iso) => new Date(iso).getTime();
// Dec 31 monthly -> Jan 31 (a fixed 30-day step would land on Jan 30)
const idA = insRem('قسط النت', at('2026-12-31T19:00:00+02:00'), 'monthly');
// Oct 31 monthly -> Nov 30 -> Dec 30 -> Jan 30: the day clamps where the month is short
const idB = insRem('قسط الجيم', at('2026-10-31T19:00:00+02:00'), 'monthly');
// weekly keeps the weekday and the wall time
const idC = insRem('مكالمة الفريق', at('2026-12-25T10:00:00+02:00'), 'weekly');
out.length = 0;
await worker.fetch(new Request('https://savanot-bot.pages.dev/pa/tick?k=' + (key || '')), env, ctx);
chk('T9 monthly keeps the wall time and the calendar day', cairo(row('SELECT due_at FROM reminders WHERE id=?', idA).due_at) === '31/01/2027, 19:00', cairo(row('SELECT due_at FROM reminders WHERE id=?', idA).due_at));
chk('T9 short month clamps the day', cairo(row('SELECT due_at FROM reminders WHERE id=?', idB).due_at) === '30/01/2027, 19:00', cairo(row('SELECT due_at FROM reminders WHERE id=?', idB).due_at));
const cDue = row('SELECT due_at FROM reminders WHERE id=?', idC).due_at;
chk('T9 weekly steps in whole weeks', cairo(cDue).endsWith('10:00') && new Date(cDue).getUTCDay() === 5 && cDue > Date.now(), cairo(cDue));
chk('T9 all three delivered once', out.filter(o => o.kind === 'text' && /تذكير/.test(o.text)).length === 3);

// ---------- T10: someone else's number does not reach the personal agent ----------
queue = [];
modelCalls.length = 0;
out.length = 0;
await webhook(txt('فكرني بكرة'), '201000000001');
chk('T10 non-owner does not hit the pa layer', !modelCalls.some(c => Array.isArray(c.tools)));

// ---------- T11: list / cancel ----------
queue = [
  { role: 'assistant', content: null, tool_calls: [{ id: 'call_7', type: 'function', function: { name: 'list_reminders', arguments: '{}' } }] },
  { role: 'assistant', content: 'عندك تذكيرات' }
];
await webhook(txt('عندي كام تذكير؟'));
const toolMsg = modelCalls.slice(-1)[0].messages.filter(m => m.role === 'tool').pop();
chk('T11 list_reminders returned rows', toolMsg && /due_local/.test(toolMsg.content), toolMsg ? toolMsg.content.slice(0, 80) : '');
const someId = row("SELECT id FROM reminders WHERE status='active' ORDER BY id LIMIT 1").id;
queue = [
  { role: 'assistant', content: null, tool_calls: [{ id: 'call_8', type: 'function', function: { name: 'cancel_reminder', arguments: JSON.stringify({ id: someId }) } }] },
  { role: 'assistant', content: 'اتلغى' }
];
await webhook(txt('الغي التذكير رقم ' + someId));
chk('T11 cancel_reminder works', row('SELECT status FROM reminders WHERE id=?', someId).status === 'cancelled');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
