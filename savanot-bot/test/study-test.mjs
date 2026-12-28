// Offline WhatsApp simulator for savanot-bot.
// Runs the real _worker.js against a real SQLite (D1 stand-in), a KV stand-in and a
// fake Meta Graph endpoint, and drives it through synthetic webhooks + /tick.
import fs from 'fs';
import { DatabaseSync } from 'node:sqlite';

const SRC = '/workspace/sb/_worker.js';
const TEST_MOD = '/workspace/sb/test/w.mjs';
let code = fs.readFileSync(SRC, 'utf8');
code = code.replace("import { connect } from 'cloudflare:sockets';", "import { connect } from './sockets-shim.mjs';");
fs.writeFileSync(TEST_MOD, code);
fs.writeFileSync('/workspace/sb/test/sockets-shim.mjs', 'export function connect(){ throw new Error("sockets not available in the simulator"); }\n');

// ---------- D1 stand-in (real SQLite) ----------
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

// ---------- KV stand-in ----------
const store = new Map();
let kvWrites = 0;
const KV = {
  async get(k, o) { const v = store.has(k) ? store.get(k) : null; if (v == null) return null; if (o && o.type === 'json') { try { return JSON.parse(v); } catch (e) { return null; } } return v; },
  async put(k, v) { kvWrites++; store.set(k, String(v)); },
  async delete(k) { kvWrites++; store.delete(k); },
  async list({ prefix = '', limit = 1000 } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })), list_complete: true }; }
};

// ---------- fake Meta Graph + fake Gemini ----------
const out = [];          // everything the bot tried to send
const gemini = [];       // every model call
let agentQueue = [];     // scripted agent turns: array of parts arrays
let decideScript = null; // scripted decide() answer
let graphFail = false;   // make Meta refuse text sends (24h window)
const AGENT_DEFAULT = [{ text: 'تمام يا صاحبي 👍' }];

globalThis.fetch = async (url, init = {}) => {
  const u = typeof url === 'string' ? url : (url && url.url) || '';
  const body = init && init.body ? String(init.body) : '';
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
  if (u.includes('lookaside.test')) {
    return new Response(new Uint8Array(2048), { status: 200, headers: { 'content-type': 'audio/ogg' } });
  }
  if (u.includes('graph.facebook.com') && (!init.method || init.method === 'GET')) {
    return J({ url: 'https://lookaside.test/media/voice1.ogg', mime_type: 'audio/ogg; codecs=opus', id: 'MEDIA1' });
  }
  if (u.includes('graph.facebook.com')) {
    let j = {};
    try { j = JSON.parse(body); } catch (e) {}
    if (j.type === 'text' && graphFail) { out.push({ kind: 'text_refused', to: j.to, text: j.text.body }); return J({ error: { code: 131047, message: 'Re-engagement message' } }, 400); }
    if (j.type === 'text') out.push({ kind: 'text', to: j.to, text: j.text.body });
    else if (j.type === 'reaction') out.push({ kind: 'reaction', to: j.to, emoji: j.reaction.emoji });
    else if (j.status === 'read') out.push({ kind: 'read', id: j.message_id });
    else out.push({ kind: 'other', raw: body.slice(0, 120) });
    return J({ messages: [{ id: 'wamid.OUT' + Math.random().toString(36).slice(2, 8) }] });
  }
  if (u.includes('generativelanguage.googleapis.com')) {
    let j = {};
    try { j = JSON.parse(body); } catch (e) {}
    const isAgent = !!j.tools;
    const isTranscribe = body.includes('فرّغ الرسالة الصوتية');
    const hasAudio = body.includes('inline_data') && body.includes('audio/ogg');
    gemini.push({ isAgent, isTranscribe, hasAudio, model: (u.match(/models\/([^:]+):/) || [])[1] || '' });
    if (isTranscribe) return J({ candidates: [{ content: { parts: [{ text: 'يا سند أنا عندي امتحان كيمياء بكرة الساعة تسعة الصبح وفاضللي مراجعة الفصل الرابع، فكرني الساعة سبعة بالليل أراجع' }] } }] });
    if (isAgent) {
      const parts = agentQueue.length ? agentQueue.shift() : AGENT_DEFAULT;
      return J({ candidates: [{ content: { role: 'model', parts } }] });
    }
    const plan = decideScript || { tool: 'none', answer: 'أهلاً يا أحمد 😄', reaction: '👋' };
    return J({ candidates: [{ content: { parts: [{ text: JSON.stringify(plan) }] } }] });
  }
  return new Response('', { status: 200 });
};

const mod = await import(TEST_MOD + '?' + Date.now());
const PHONE = '201208875054';
const env = {
  BOT_DB: D1, BOT_KV: KV, CRON_SECRET: 'k', TICK_KEY: 'tk',
  GEMINI_KEY: 'gk', WHATSAPP_TOKEN: 'tok', PHONE_NUMBER_ID: 'pid', OWNER_PHONE: PHONE
};

let seq = 0;
async function inbound(from, text) {
  seq++;
  const body = { entry: [{ changes: [{ field: 'messages', value: { messages: [{ from, id: 'wamid.T' + seq, type: 'text', text: { body: text }, timestamp: '1' }], contacts: [{ profile: { name: 'أحمد' }, wa_id: from }] } }] }] };
  const pending = [];
  await mod.default.fetch(new Request('https://savanot-bot.pages.dev/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, { waitUntil: p => pending.push(p) });
  await Promise.allSettled(pending);
  return repliesSince();
}
let cursor = 0;
function repliesSince() { const r = out.slice(cursor); cursor = out.length; return r; }
async function inboundVoice(from, mediaId) {
  seq++;
  const body = { entry: [{ changes: [{ field: 'messages', value: { messages: [{ from, id: 'wamid.V' + seq, type: 'audio', audio: { id: mediaId || 'MEDIA1', mime_type: 'audio/ogg', voice: true }, timestamp: '1' }], contacts: [{ profile: { name: 'أحمد' }, wa_id: from }] } }] }] };
  const pending = [];
  await mod.default.fetch(new Request('https://savanot-bot.pages.dev/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, { waitUntil: p => pending.push(p) });
  await Promise.allSettled(pending);
  return repliesSince();
}
async function tick() {
  const res = await mod.default.fetch(new Request('https://savanot-bot.pages.dev/tick', { method: 'GET', headers: { 'x-tick-key': 'tk' } }), env, { waitUntil: () => {} });
  return res.json();
}
function rows(sql, ...a) { return db.prepare(sql).all(...a).map(r => ({ ...r })); }

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  |  ' + detail : ''));
}
const isoIn = (min) => new Date(Date.now() + min * 60000 + 2 * 3600000).toISOString().slice(0, 19) + '+02:00';

// ================= T1: reminder =================
agentQueue = [
  [{ functionCall: { name: 'save_task', args: { title: 'تراجع الفصل التالت', when: isoIn(20) } } }],
  [{ text: 'تمام يا صاحبي، هفكرك تراجع الفصل التالت بعد ٢٠ دقيقة ⏰' }]
];
let r = await inbound(PHONE, 'فكرني بعد 20 دقيقة أراجع الفصل التالت');
let t = rows('SELECT * FROM task ORDER BY created_at DESC LIMIT 1')[0];
check('T1 reminder row saved', !!t && t.kind === 'reminder' && Math.abs(t.due_at - (Date.now() + 20 * 60000)) < 90000, t ? `kind=${t.kind} due=+${Math.round((t.due_at - Date.now()) / 60000)}m` : 'no row');
check('T1 reply sent', r.some(x => x.kind === 'text' && /الفصل التالت/.test(x.text)), r.filter(x => x.kind === 'text').map(x => x.text).join(' / ').slice(0, 80));
check('T1 reaction ⏰', r.some(x => x.kind === 'reaction' && x.emoji === '⏰'), r.filter(x => x.kind === 'reaction').map(x => x.emoji).join(''));

// ================= T2: two tasks with subject + priority =================
agentQueue = [
  [{ functionCall: { name: 'save_task', args: { title: 'تحل شيت داتا ستركشر', when: isoIn(60 * 20), subject: 'داتا ستركشر', priority: 'عالية' } } }],
  [{ text: 'تمام، سجلت شيت الداتا ستركشر بكرة بأولوية عالية 💪' }]
];
r = await inbound(PHONE, 'ضيفلي مهمة مذاكرة داتا ستركشر بكرة الساعة 6 وأولويتها عالية');
t = rows("SELECT * FROM task WHERE title LIKE '%داتا%' ORDER BY created_at DESC LIMIT 1")[0];
check('T2 subject saved', !!t && t.subject === 'داتا ستركشر', t ? 'subject=' + t.subject : 'no row');
check('T2 priority saved', !!t && t.priority === 'عالية', t ? 'priority=' + t.priority : 'no row');

// ================= T3: pomodoro start =================
agentQueue = [
  [{ functionCall: { name: 'start_focus', args: { subject: 'فيزياء', minutes: 45 } } }],
  [{ text: 'يلا بينا! ركّز ٤٥ دقيقة فيزياء وأنا هفكرك لما تخلّص 🔥' }]
];
r = await inbound(PHONE, 'ابدأ جلسة مذاكرة 45 دقيقة فيزياء');
let f = rows("SELECT * FROM focus ORDER BY started_at DESC LIMIT 1")[0];
check('T3 focus row running', !!f && f.status === 'running' && f.duration_min === 45, f ? `status=${f.status} min=${f.duration_min} subj=${f.subject}` : 'no row');
check('T3 focus reply', r.some(x => x.kind === 'text' && /فيزياء/.test(x.text)), r.filter(x => x.kind === 'text').map(x => x.text).join(' / ').slice(0, 70));
check('T3 reaction 🔥', r.some(x => x.kind === 'reaction' && x.emoji === '🔥'), r.filter(x => x.kind === 'reaction').map(x => x.emoji).join(''));

// ================= T4: focus finishes + break (via the tick) =================
db.prepare('UPDATE focus SET ends_at=? WHERE id=?').run(Date.now() - 1000, f.id);
await tick();
let after = rows('SELECT * FROM focus WHERE id=?', f.id)[0];
check('T4 session closed on tick', after.status === 'done' && after.completed === 1, `status=${after.status} completed=${after.completed}`);
check('T4 completion message', r = repliesSince(), r.some(x => x.kind === 'text' && /خلّصت جلسة مذاكرة/.test(x.text)), r.filter(x => x.kind === 'text').map(x => x.text).join(' / ').slice(0, 90));
check('T4 break scheduled', !!after.break_ends_at && after.break_ends_at > Date.now(), 'break_ends_at=+' + Math.round((after.break_ends_at - Date.now()) / 60000) + 'm');
db.prepare('UPDATE focus SET break_ends_at=? WHERE id=?').run(Date.now() - 1000, f.id);
await tick();
r = repliesSince();
check('T4 break-over message', r.some(x => x.kind === 'text' && /الاستراحة خلصت/.test(x.text)), r.filter(x => x.kind === 'text').map(x => x.text).join(' / ').slice(0, 80));
check('T4 break not repeated', rows('SELECT break_done FROM focus WHERE id=?', f.id)[0].break_done === 1);
await tick();
check('T4 tick idempotent', repliesSince().filter(x => x.kind === 'text' && /الاستراحة خلصت/.test(x.text)).length === 0);

// ================= T5: stop a session =================
agentQueue = [
  [{ functionCall: { name: 'start_focus', args: { subject: 'كيمياء', minutes: 30 } } }],
  [{ text: 'تمام، بدأنا كيمياء 🧪' }]
];
await inbound(PHONE, 'ذاكر 30 كيمياء');
agentQueue = [
  [{ functionCall: { name: 'stop_focus', args: {} } }],
  [{ text: 'تمام يا صاحبي، وقفت الجلسة 🛑' }]
];
r = await inbound(PHONE, 'وقّف المذاكرة');
const running = rows("SELECT * FROM focus WHERE status='running'");
const stopped = rows("SELECT * FROM focus WHERE subject='كيمياء' ORDER BY started_at DESC LIMIT 1")[0];
check('T5 no running session left', running.length === 0, 'running=' + running.length);
check('T5 session marked stopped', !!stopped && stopped.status === 'stopped' && stopped.completed === 0, stopped ? `status=${stopped.status} completed=${stopped.completed}` : 'none');

// ================= T6: stats straight from the rows (no model call) =================
const g0 = gemini.length;
r = await inbound(PHONE, 'احصائياتي');
check('T6 stats answered without the model', gemini.length === g0, 'model calls=' + (gemini.length - g0));
check('T6 stats text', r.some(x => x.kind === 'text' && /إحصائياتك/.test(x.text) && /دقيقة/.test(x.text)), (r.find(x => x.kind === 'text') || {}).text?.replace(/\n/g, ' | ').slice(0, 140));
check('T6 reaction 📊', r.some(x => x.kind === 'reaction' && x.emoji === '📊'), r.filter(x => x.kind === 'reaction').map(x => x.emoji).join(''));

// ================= T7: morning summary, once per day =================
r = await tick();
const morn = out.filter(x => x.kind === 'text' && /صباح الفل/.test(x.text));
check('T7 morning summary sent', morn.length >= 1, morn.length ? morn[0].text.replace(/\n/g, ' | ').slice(0, 120) : 'none');
const n1 = out.filter(x => x.kind === 'text' && /صباح الفل/.test(x.text)).length;
await tick();
const n2 = out.filter(x => x.kind === 'text' && /صباح الفل/.test(x.text)).length;
check('T7 morning not repeated', n1 === n2, n1 + ' -> ' + n2);

// ================= T8: list + complete (fast path, no model) =================
r = await inbound(PHONE, 'مهامي');
check('T8 list answered from rows', r.some(x => x.kind === 'text' && /فاضل|مهام/.test(x.text)), (r.find(x => x.kind === 'text') || {}).text?.replace(/\n/g, ' | ').slice(0, 120));
agentQueue = [];
const g1 = gemini.length;
r = await inbound(PHONE, 'خلصت تراجع الفصل التالت');
const doneRow = rows("SELECT status FROM task WHERE title LIKE '%الفصل التالت%' ORDER BY created_at DESC LIMIT 1")[0];
check('T8 task completed', !!doneRow && doneRow.status === 'done', doneRow ? doneRow.status : 'none');
check('T8 completion answered without the model', gemini.length === g1, 'model calls=' + (gemini.length - g1));

// ================= T9: duplicate webhook is ignored =================
agentQueue = [[{ text: 'أهلاً يا أحمد 😄 إيه الأخبار؟' }]];
const before = out.length;
const body = { entry: [{ changes: [{ field: 'messages', value: { messages: [{ from: PHONE, id: 'wamid.DUP', type: 'text', text: { body: 'ازيك يا سند' }, timestamp: '1' }], contacts: [{ profile: { name: 'أحمد' }, wa_id: PHONE }] } }] }] };
for (let i = 0; i < 2; i++) {
  const pending = [];
  await mod.default.fetch(new Request('https://savanot-bot.pages.dev/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, { waitUntil: p => pending.push(p) });
  await Promise.allSettled(pending);
}
const dupReplies = out.slice(before).filter(x => x.kind === 'text').length;
check('T9 duplicate wamid answered once', dupReplies === 1, 'replies=' + dupReplies);

// ================= T10: a refused send does not lose the session =================
agentQueue = [
  [{ functionCall: { name: 'start_focus', args: { subject: 'أحياء', minutes: 25 } } }],
  [{ text: 'تمام، بدأنا أحياء 🧬' }]
];
await inbound(PHONE, 'ذاكر 25 أحياء');
const f10 = rows("SELECT * FROM focus WHERE subject='أحياء' ORDER BY started_at DESC LIMIT 1")[0];
db.prepare('UPDATE focus SET ends_at=? WHERE id=?').run(Date.now() - 1000, f10.id);
graphFail = true;
await tick();
graphFail = false;
const after10 = rows('SELECT * FROM focus WHERE id=?', f10.id)[0];
check('T10 session still recorded as done', after10.status === 'done' && after10.completed === 1, `status=${after10.status}`);
check('T10 refused break ping dropped, no retry loop', after10.break_done === 1, 'break_done=' + after10.break_done);
const dfail = rows("SELECT v FROM kv WHERE k LIKE 'dfail:%'");
check('T10 failure queued for the next message', dfail.length > 0, 'dfail rows=' + dfail.length);

// ================= T11: state survives a restart (new isolate, same D1) =================
agentQueue = [
  [{ functionCall: { name: 'start_focus', args: { subject: 'رياضة', minutes: 20 } } }],
  [{ text: 'تمام، رياضة ٢٠ دقيقة 📐' }]
];
await inbound(PHONE, 'ذاكر 20 رياضة');
const f11 = rows("SELECT * FROM focus WHERE subject='رياضة' ORDER BY started_at DESC LIMIT 1")[0];
db.prepare('UPDATE focus SET ends_at=? WHERE id=?').run(Date.now() - 500, f11.id);
const mod2 = await import(TEST_MOD + '?restart=' + Date.now());
const pending2 = [];
await mod2.default.fetch(new Request('https://savanot-bot.pages.dev/tick', { method: 'GET', headers: { 'x-tick-key': 'tk' } }), env, { waitUntil: p => pending2.push(p) });
await Promise.allSettled(pending2);
r = repliesSince();
check('T11 session closed after a restart', rows('SELECT status FROM focus WHERE id=?', f11.id)[0].status === 'done', 'status=' + rows('SELECT status FROM focus WHERE id=?', f11.id)[0].status);
check('T11 completion message after restart', r.some(x => x.kind === 'text' && /رياضة/.test(x.text)), r.filter(x => x.kind === 'text').map(x => x.text).join(' / ').slice(0, 80));

// ================= T12: plain chat still gets a natural reply + reaction =================
agentQueue = [[{ text: 'أنا تمام يا صاحبي، ماسك مهامك ومذاكرتك 😄 إنت عامل إيه؟' }]];
r = await inbound(PHONE, 'ازيك يا سند');
check('T12 chat reply', r.some(x => x.kind === 'text' && /تمام/.test(x.text)), (r.find(x => x.kind === 'text') || {}).text?.slice(0, 80));
check('T12 chat reaction', r.some(x => x.kind === 'reaction'), r.filter(x => x.kind === 'reaction').map(x => x.emoji).join(''));

// ================= T13: a voice note -> understood -> task extracted =================
agentQueue = [
  [{ functionCall: { name: 'save_task', args: { title: 'تراجع الفصل الرابع كيمياء', when: isoIn(60 * 7), subject: 'كيمياء', priority: 'عالية' } } }],
  [{ text: 'تمام يا صاحبي، سمعتك. هفكرك تراجع الفصل الرابع كيمياء الساعة ٧ بالليل ⏰' }]
];
const gv0 = gemini.length;
r = await inboundVoice(PHONE, 'MEDIA1');
const calls = gemini.slice(gv0);
const voiceTask = rows("SELECT * FROM task WHERE title LIKE '%الفصل الرابع%' ORDER BY created_at DESC LIMIT 1")[0];
check('T13 media downloaded from Meta + sent to Gemini', calls.some(c => c.isTranscribe && c.hasAudio), 'transcribe call with audio=' + calls.some(c => c.isTranscribe && c.hasAudio));
check('T13 voice turned into a task', !!voiceTask, voiceTask ? voiceTask.title + ' | subject=' + voiceTask.subject + ' | ' + voiceTask.priority : 'no row');
check('T13 agent also heard the audio itself', calls.some(c => c.isAgent && c.hasAudio), 'agent call with audio=' + calls.some(c => c.isAgent && c.hasAudio));
check('T13 voice reply', r.some(x => x.kind === 'text' && /كيمياء/.test(x.text)), (r.find(x => x.kind === 'text') || {}).text?.slice(0, 90));

// ================= T14: scheduled message still works (tmAdd change) =================
agentQueue = [
  [{ functionCall: { name: 'schedule_message', args: { text: 'اشرب مية وارجع كمّل', when: isoIn(30) } } }],
  [{ text: 'تمام، هبعتلك رسالة بعد نص ساعة.' }]
];
r = await inbound(PHONE, 'ابعتلي رسالة بعد نص ساعة اشرب مية وارجع كمّل');
const msgRow = rows("SELECT * FROM task WHERE kind='message' ORDER BY created_at DESC LIMIT 1")[0];
check('T14 scheduled message row', !!msgRow && msgRow.notes === 'اشرب مية وارجع كمّل', msgRow ? 'kind=' + msgRow.kind : 'none');
db.prepare('UPDATE task SET due_at=? WHERE id=?').run(Date.now() - 1000, msgRow.id);
r = await tick();
check('T14 scheduled message delivered', out.some(x => x.kind === 'text' && /اشرب مية/.test(x.text)), (out.filter(x => x.kind === 'text' && /اشرب مية/.test(x.text))[0] || {}).text);

// ================= T15: recurring task still rolls forward =================
agentQueue = [
  [{ functionCall: { name: 'save_task', args: { title: 'تراجع كيمياء', recurrence: 'daily', recur_time: '19:00' } } }],
  [{ text: 'تمام، كل يوم ٧ بالليل هفكرك تراجع كيمياء.' }]
];
r = await inbound(PHONE, 'كل يوم الساعة 7 بالليل فكرني أراجع كيمياء');
const recRow = rows("SELECT * FROM task WHERE kind='recurring' ORDER BY created_at DESC LIMIT 1")[0];
check('T15 recurring row created', !!recRow && recRow.rule && /daily/.test(recRow.rule), recRow ? recRow.rule : 'none');
const recCount0 = rows("SELECT count(*) AS n FROM task WHERE kind='recurring'")[0].n;
db.prepare('UPDATE task SET due_at=? WHERE id=?').run(Date.now() - 1000, recRow.id);
r = await tick();
const recCount1 = rows("SELECT count(*) AS n FROM task WHERE kind='recurring'")[0].n;
check('T15 recurring fired and rescheduled', recCount1 > recCount0 && out.some(x => x.kind === 'text' && /تراجع كيمياء/.test(x.text)), recCount0 + ' -> ' + recCount1);

// ================= T16: three tasks in one message (multi tool-call) =================
const before16 = rows('SELECT count(*) AS n FROM task')[0].n;
agentQueue = [
  [
    { functionCall: { name: 'save_task', args: { title: 'تراجع فيزياء', when: isoIn(60 * 18), subject: 'فيزياء' } } },
    { functionCall: { name: 'save_task', args: { title: 'تدفع فاتورة النت', when: isoIn(60 * 60) } } },
    { functionCall: { name: 'save_task', args: { title: 'تشتري كتاب الأحياء', when: isoIn(60 * 30) } } }
  ],
  [{ text: 'تمام يا صاحبي، سجلت التلاتة: فيزياء بكرة، فاتورة النت، وكتاب الأحياء 💪' }]
];
r = await inbound(PHONE, 'عندي 3 حاجات: أراجع فيزياء بكرة 6، أدفع فاتورة النت الخميس، وأشتري كتاب الأحياء');
const after16 = rows('SELECT count(*) AS n FROM task')[0].n;
check('T16 three tasks from one message', after16 - before16 === 3, before16 + ' -> ' + after16);

// ================= summary =================
const failed = results.filter(x => !x.ok);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
console.log('thread sample:\n' + out.filter(x => x.kind === 'text').slice(-6).map(x => '  → ' + x.text.replace(/\n/g, ' ⏎ ').slice(0, 160)).join('\n'));
process.exit(failed.length ? 1 : 0);
