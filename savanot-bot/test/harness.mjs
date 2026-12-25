import fs from 'fs';

const GOOD = 'VIDEO-SUMMARY-MARKER: الفيديو بيشرح 3D Glassmorphism باستخدام CSS فقط. خطوات: loader div + 3 span + backdrop-filter blur(24px).';
const BAD_ID = 'zzzzzzzzzzz';

const store = new Map();
let writes = 0; const WKEYS = [];
const KV = {
  async get(k, o) { if (process.env.FAIL_READS) throw new Error('KV read failed'); const v = store.has(k) ? store.get(k) : null; if (v == null) return null; if (o && o.type === 'json') { try { return JSON.parse(v); } catch (e) { return null; } } return v; },
  async put(k, v) { writes++; WKEYS.push('put:' + k); if (process.env.FAIL_WRITES) throw new Error('KV put() limit exceeded for the day.'); store.set(k, String(v)); },
  async delete(k) { writes++; WKEYS.push('del:' + k); if (process.env.FAIL_WRITES) throw new Error('KV put() limit exceeded for the day.'); store.delete(k); },
  async list({ prefix = '', limit = 1000 } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })), list_complete: true }; }
};

let geminiCalls = [];
const OUT = [];
globalThis.fetch = async (url, init = {}) => {
  const u = typeof url === 'string' ? url : (url && url.url) || '';
  const body = init && init.body ? String(init.body) : '';
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
  if (u.includes('generativelanguage.googleapis.com')) {
    geminiCalls.push({ hasVideo: body.includes('file_data'), hasBad: body.includes(BAD_ID) });
    if (body.includes('file_data')) {
      if (body.includes(BAD_ID)) return J({ error: { code: 400, message: 'Unable to process input' } }, 400);
      return J({ candidates: [{ content: { parts: [{ text: GOOD }] } }] });
    }
    return J({ candidates: [{ content: { parts: [{ text: JSON.stringify({ tool: 'none', answer: 'تمام يا أحمد، شفت اللينك.' }) }] } }] });
  }
  if (u.includes('oembed')) return J({ title: 'CSS 3D Glassmorphism', author_name: 'Online Tutorials' });
  if (u.includes('graph.facebook.com')) { try { const j = JSON.parse(body || '{}'); const t = (j.text && j.text.body) || (j.audio ? '[audio]' : ''); if (t) OUT.push(t); } catch (e) {} return J({ messages: [{ id: 'wamid.OUT' + Math.random().toString(36).slice(2, 6) }] }); }
  if (u.includes('youtube.com') || u.includes('pipedapi') || u.includes('invidious')) return new Response('nope', { status: 429 });
  return new Response('', { status: 200 });
};

const mod = await import('/workspace/savanot-bot/test/w.mjs?' + Date.now());
const env = { BOT_KV: KV, CRON_SECRET: 'k', GEMINI_KEY: 'gk', WHATSAPP_TOKEN: 'tok', WHATSAPP_PHONE_ID: 'pid', FAST_MODEL: 'gemini-3.1-flash-lite', AI: { run: async () => ({ response: 'x' }) } };

async function send(from, text, tag) {
  const w0 = writes; const k0 = WKEYS.length;
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const body = { entry: [{ changes: [{ field: 'messages', value: { messages: [{ from, id: 'wamid.H' + tag + Math.random().toString(36).slice(2, 6), type: 'text', text: { body: text }, timestamp: '1' }], contacts: [{ profile: { name: 'T' }, wa_id: from }] } }] }] };
  await mod.default.fetch(new Request('https://savanot-bot.pages.dev/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, ctx);
  await Promise.allSettled(pending);
  const st = JSON.parse(store.get('st:' + from) || '{}');
  const hist = st.hist || [];
  const idx = st.docs || [];
  return { sent: OUT.slice(-1)[0] ? OUT.slice(-1)[0].slice(0, 220) : '', reply: (hist[hist.length - 1] || {}).text || '', docs: idx.length, writes: writes - w0, keys: WKEYS.slice(k0) };
}

const out = {};
// case 1: casual link, no learning intent
out.case1 = await send('201000000011', 'بص على الفيديو ده كده سريع http://www.youtube.com/watch?v=wVba3CE1RYI', 'c1');
// case 2: learn intent + unavailable video
out.case2 = await send('201000000012', 'اتعلم من الفيديو ده وخزنهولي https://www.youtube.com/watch?v=' + BAD_ID, 'c2');
// case 3: learn intent + real video, then repeat (retry)
out.case3a = await send('201000000013', 'خد اللينك ده واتعلم منه تعلم تفصيلي: http://www.youtube.com/watch?v=wVba3CE1RYI', 'c3a');
out.case3b = await send('201000000013', 'خد اللينك ده واتعلم منه تعلم تفصيلي: http://www.youtube.com/watch?v=wVba3CE1RYI', 'c3b');
console.log(JSON.stringify({ ...out, kvWrites: writes, geminiCalls: geminiCalls.length }, null, 1));
