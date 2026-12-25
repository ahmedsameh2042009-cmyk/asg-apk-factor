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
  if (/^INSERT INTO rtask/i.test(q)) { rtask.push({ id: a[0], phone: a[1], text: a[2], rule: a[3], next_at: a[4], last_at: a[5], enabled: a[6], at: a[7], updated_at: a[8] }); return { rows: [], changes: 1 }; }
  if (/^SELECT id,text,rule,next_at,last_at,enabled FROM rtask WHERE phone=\? AND enabled=1/.test(q)) {
    return { rows: rtask.filter(r => r.phone === a[0] && r.enabled === 1).slice(0, a[1]) };
  }
  if (/^SELECT id,phone,text,rule,next_at FROM rtask WHERE enabled=1 AND next_at IS NOT NULL AND next_at<=\?/.test(q)) {
    return { rows: rtask.filter(r => r.enabled === 1 && r.next_at <= a[0]).slice(0, a[1]) };
  }
  if (/^UPDATE rtask SET last_at=\?, next_at=\?, updated_at=\? WHERE id=\?/.test(q)) {
    const row = rtask.find(r => r.id === a[3]); if (row) { row.last_at = a[0]; row.next_at = a[1]; row.updated_at = a[2]; }
    return { rows: [], changes: 1 };
  }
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
  if (u.includes('generativelanguage.googleapis.com')) return J({ candidates: [{ content: { parts: [{ text: JSON.stringify({ tool: 'none', answer: 'تمام يا أحمد.' }) }] } }] });
  if (u.includes('graph.facebook.com')) { try { const j = JSON.parse(init.body || '{}'); const t = (j.text && j.text.body) || (j.audio ? '[audio]' : ''); if (t) OUT.push(t); } catch (e) {} return J({ messages: [{ id: 'wamid.OUT' }] }); }
  return new Response('', { status: 200 });
};

const mod = await import('/tmp/w104.mjs?' + Date.now());
const env = { BOT_KV: KV, BOT_DB: DB, CRON_SECRET: 'k', GEMINI_KEY: 'gk', WHATSAPP_TOKEN: 'tok', PHONE_NUMBER_ID: 'pid', AI: { run: async () => ({ response: 'x' }) } };
const FROM = '201208875054';

async function send(text) {
  const pending = [];
  const body = { entry: [{ changes: [{ field: 'messages', value: { messages: [{ from: FROM, id: 'wamid.T' + Math.random().toString(36).slice(2, 8), type: 'text', text: { body: text }, timestamp: '1' }], contacts: [{ profile: { name: 'Ahmed' }, wa_id: FROM }] } }] }] };
  await mod.default.fetch(new Request('https://savanot-bot.pages.dev/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, { waitUntil: (p) => pending.push(p) });
  await Promise.allSettled(pending);
  return OUT[OUT.length - 1] || '';
}

const out = {};
out.recur = await send('كل يوم الساعة 7 الصبح فكرني بالمذاكرة');
out.recurList = await send('مهامي المتكررة');
out.recur2 = await send('كل جمعة الساعة 6 بالليل فكرني بأسبوع المراجعة');
out.save2 = await send('احفظ اني بفضل أذاكر بالليل');
out.list = await send('مكتبتي');
out.dup = await send('احفظ اني بحب القهوة السادة ومش بحب السكر');
out.find = await send('فاكره حاجة عن القهوة؟');
out.forgetAsk = await send('امسح القهوة');
out.forget = await send('تأكيد: امسح القهوة');
out.list2 = await send('مكتبتي');
out.rt = rtask.map(r => r.text + ' | ' + r.rule + ' | next=' + new Date(r.next_at).toISOString());
out.rows = lib.map(r => r.kind + ':' + r.text);
// force the daily task due, then send any message so runDue fires
if (rtask[0]) rtask[0].next_at = Date.now() - 60000;
const before = OUT.length;
await send('ازيك');
out.fired = OUT.slice(before).filter(t => t.indexOf('⏰') === 0);
out.afterBump = rtask.map(r => r.text + ' | next=' + new Date(r.next_at).toISOString());
console.log(JSON.stringify(out, null, 1));
