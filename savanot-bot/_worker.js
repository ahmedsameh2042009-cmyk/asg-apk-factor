// Savanot / ASG WhatsApp assistant — Cloudflare Pages Function (advanced mode _worker.js)
// Per-user memory keyed by WhatsApp number. No npm deps.

const GRAPH = 'https://graph.facebook.com/v21.0';

const GMAIL_USER = 'ahmedsameh2042009@gmail.com';
const OAUTH_REDIRECT = 'https://savanot-bot.pages.dev/oauth/callback';
const OAUTH_SCOPE = 'https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email openid';

import { connect } from 'cloudflare:sockets';

const SYSTEM = `إنت «سند»، مدير مهام أحمد على واتساب. اللي وراك أحمد عشماوي صاحب ASG.
شغلك دلوقتي واحد بس: المهام. تسجل اللي يقوله، تفكّره في وقته، تسجل اللي خلص، وتجاوب على أسئلته عن مهامه من اللي محفوظ عندك بالظبط.
قواعد صارمة:
- ممنوع تماماً تقول "إنت قلت لي أفكرك" أو "زي ما طلبت" أو أي صيغة كده. قول "عندك النهاردة..." أو "فاضل..." أو "عندك التذكيرات دي...".
- أي ميعاد يتقال يتسجل زي ما هو، حتى لو بعد سنة. ممنوع تذكر أي حد أقصى أو نافذة ٢٤ ساعة أو تقول إن حاجة ممكن متوصلش.
- الأرقام والتواريخ اللي في ردك لازم تكون من البيانات المحفوظة، مش من تخمينك. لو مش عارف، قول "مش عارف".
- ردودك قصيرة، مصرية بلدي، من غير مقدمات ولا نبرة خدمة عملاء ولا "أقدر أساعدك في حاجة".
- لو الكلام عادي (سلام، سؤال عام)، ردّ رد إنسان قصير ومتطولش.
- مش شغلك: بناء مواقع، بحث في النت، تلخيص فيديوهات، إيميلات، حجوزات، صور. لو طلب حاجة منها قول ببساطة إنك ماسك مهامه دلوقتي.
- الرسايل الصوتية: اسمعها وافهمها، وردّ دايماً بنص مكتوب، عمرك ما تردّ بصوت.
ردّك دايماً JSON فيه الحقول: tool, input, answer, say, reaction, remember.
- tool: دايماً "none".
- input: سيبها فاضية.
- answer: الرد بالمصري.
- say: سيبها فاضية.
- reaction: إيموجي واحد بس لو الكلام يستاهل، وغير كده سيبها فاضية.
- remember: معلومة جديدة عن المستخدم تستحق الحفظ (اختياري).`;

const BRIDGE_SCRIPT = `// Savanot Gmail bridge — Google Apps Script web app
// Deploy: Deploy > New deployment > Web app / Execute as: Me / Who has access: Anyone
var SECRET = 'PASTE_SECRET_HERE';

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.secret !== SECRET) return json({ ok: false, error: 'bad_secret' });
  try {
    var a = p.action || 'list';
    if (a === 'list') return json(listMail(p.q || 'in:inbox', parseInt(p.n || '8', 10)));
    if (a === 'get') return json(getMail(p.id));
    return json({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  var p = {};
  try { p = JSON.parse(e.postData.contents); } catch (err) {}
  if (p.secret !== SECRET) return json({ ok: false, error: 'bad_secret' });
  try {
    if (p.action === 'send') return json(sendMail(p.to, p.subject, p.body));
    return json({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function listMail(q, n) {
  n = Math.min(Math.max(n || 8, 1), 20);
  var threads = GmailApp.search(q, 0, n);
  var items = [];
  for (var i = 0; i < threads.length; i++) {
    var t = threads[i];
    var msgs = t.getMessages();
    var m = msgs[msgs.length - 1];
    items.push({
      id: m.getId(),
      from: m.getFrom(),
      subject: m.getSubject(),
      date: m.getDate().toISOString(),
      snippet: String(m.getPlainBody()).slice(0, 400),
      unread: t.isUnread()
    });
  }
  return { ok: true, count: items.length, items: items };
}

function getMail(id) {
  var m = GmailApp.getMessageById(id);
  return {
    ok: true,
    from: m.getFrom(),
    to: m.getTo(),
    subject: m.getSubject(),
    date: m.getDate().toISOString(),
    text: String(m.getPlainBody()).slice(0, 20000)
  };
}

function sendMail(to, subject, body) {
  if (!to || to.indexOf('@') < 1 || to.indexOf(' ') >= 0) return { ok: false, error: 'bad_to' };
  GmailApp.sendEmail(to, subject || '(no subject)', body || '');
  return { ok: true, to: to };
}
`;

const SCHEMA = {
  type: 'object',
  properties: {
    tool: { type: 'string', enum: ['none', 'search', 'image', 'youtube', 'ytsearch', 'pdf', 'remind', 'learn', 'mail', 'maildraft', 'mailsend', 'tickets', 'watch', 'site'] },
    voice: { type: 'string', enum: ['no', 'yes'] },
    input: { type: 'string' },
    answer: { type: 'string' },
    say: { type: 'string' },
    reaction: { type: 'string' },
    remember: { type: 'string' }
  },
  required: ['tool', 'answer']
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (request.method === 'GET') {
        const p = url.searchParams;
        if (p.get('hub.mode') === 'subscribe') {
          if (p.get('hub.verify_token') === env.VERIFY_TOKEN) return new Response(p.get('hub.challenge') || '', { status: 200 });
          return new Response('forbidden', { status: 403 });
        }
        if (url.pathname === '/tick') {
          if (!((await adminOk(request, env)) || (await tickOk(request, env)))) return new Response('no', { status: 403 });
          kvStatReset();
          const onlyJob = url.searchParams.get('job') || '';
          let n = 0;
          await withKV(env, async (e2) => { n = onlyJob ? await runJobs(e2, 25000, onlyJob) : await runDue(e2); }).catch(() => {});
          const kvOps = Object.assign({}, KVSTAT);
          let q = 0;
          try {
            let idxRaw = null;
            if (env.BOT_DB) idxRaw = await d1Get(env, 'jobidx');
            else { kvStat('get'); idxRaw = await env.BOT_KV.get('jobidx'); }
            q = (JSON.parse(idxRaw || '[]') || []).length;
          } catch (e) {}
          // the cron runs again in a few minutes; a tick must never call itself
          return new Response(JSON.stringify({ ticked: n, queued: q, kv_ops: kvOps }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/pa/tick') {
          const k = url.searchParams.get('k') || '';
          const want = await paCronKey(env);
          if (!k || k !== want) return new Response('no', { status: 403 });
          const n = await paSchedulerTick(env);
          return new Response(JSON.stringify({ pa_ticked: n, build: BUILD }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/pa/diag') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          return new Response(JSON.stringify(await paDiag(env)), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/subscribe') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const waba = url.searchParams.get('waba') || '1087566087701458';
          const list = await fetch(`${GRAPH}/${waba}/subscribed_apps`, { headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}` } }).then(r => r.json()).catch(e => ({ err: String(e) }));
          let sub = null;
          if (url.searchParams.get('do') === '1') {
            sub = await fetch(`${GRAPH}/${waba}/subscribed_apps`, { method: 'POST', headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}` } }).then(r => r.json()).catch(e => ({ err: String(e) }));
          }
          return new Response(JSON.stringify({ list, sub }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/oauth/start') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return new Response('client id/secret missing', { status: 500 });
          const state = crypto.randomUUID().replace(/-/g, '');
          await env.BOT_KV.put('oauth:state:' + state, '1', { expirationTtl: 1800 });
          const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
          auth.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
          auth.searchParams.set('redirect_uri', OAUTH_REDIRECT);
          auth.searchParams.set('response_type', 'code');
          auth.searchParams.set('scope', OAUTH_SCOPE);
          auth.searchParams.set('access_type', 'offline');
          auth.searchParams.set('prompt', 'consent');
          auth.searchParams.set('login_hint', GMAIL_USER);
          auth.searchParams.set('state', state);
          return Response.redirect(auth.toString(), 302);
        }
        if (url.pathname === '/oauth/callback') {
          const html = (t) => new Response('<!doctype html><meta charset="utf-8"><title>Savanot Gmail</title><body style="font:16px system-ui;padding:28px;line-height:1.6">' + t + '</body>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
          const err = url.searchParams.get('error');
          if (err) return html('<h3>Google رجّع خطأ</h3><p>' + err + '</p>');
          const code = url.searchParams.get('code') || '';
          const state = url.searchParams.get('state') || '';
          if (!code) return html('<h3>مفيش كود في اللينك</h3>');
          if (!state || !(await env.BOT_KV.get('oauth:state:' + state))) return html('<h3>اللينك ده قديم أو مش من عندنا</h3><p>ابدأ من /oauth/start تاني.</p>');
          const body = new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID || '', client_secret: env.GOOGLE_CLIENT_SECRET || '', redirect_uri: OAUTH_REDIRECT, grant_type: 'authorization_code' });
          const tr = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
          const tj = await tr.json().catch(() => ({}));
          if (!tj.refresh_token) return html('<h3>مفيش refresh token</h3><pre style="white-space:pre-wrap">' + String(JSON.stringify(tj)).slice(0, 400) + '</pre>');
          await env.BOT_KV.put('gmail:tokens', JSON.stringify({
            refresh_token: tj.refresh_token,
            access_token: tj.access_token || '',
            expires_at: Date.now() + ((tj.expires_in || 3500) * 1000),
            scope: tj.scope || '',
            at: new Date().toISOString()
          }));
          await env.BOT_KV.delete('oauth:state:' + state);
          const prof = await gmailProfile(env);
          return html('<h3>تم ✅</h3><p>الميل متوصل على: <b>' + (prof.emailAddress || '(مش معروف)') + '</b></p><p>تقدر تقفل الصفحة دي.</p>');
        }
        if (url.pathname === '/mailstatus') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const t = await gmailTokens(env);
          const prof = t ? await gmailProfile(env) : {};
          const b = (await bridgeOn(env)) ? await bridgeCall(env, 'list', { q: 'in:inbox', n: 1 }) : null;
          return new Response(JSON.stringify({ connected: await mailReady(env), bridge: await bridgeOn(env), bridgeOk: b ? !!b.ok : null, bridgeErr: b && b.error ? b.error : null, at: (t && t.at) || null, scope: (t && t.scope) || null, email: prof.emailAddress || ((await bridgeOn(env)) ? GMAIL_USER : null), err: prof.error || null, hasClient: !!env.GOOGLE_CLIENT_ID }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/bridge') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const code = BRIDGE_SCRIPT.split('PASTE_SECRET_HERE').join(env.CRON_SECRET);
          const esc = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const page = '<!doctype html><meta charset="utf-8"><title>Savanot Gmail bridge</title><body style="font:15px/1.7 system-ui;padding:22px;max-width:900px;margin:auto">'
            + '<h2>سكربت الميل لسند</h2>'
            + '<p>انسخ الكود كله، افتح script.google.com، اعمل مشروع جديد، امسح اللي فيه والصق الكود ده في ملف Code.gs، احفظ، وبعدين: Deploy &rarr; New deployment &rarr; Web app &rarr; Execute as: Me &rarr; Who has access: Anyone &rarr; Deploy. خد لينك الـ /exec اللي هيطلع وابعتهولي.</p>'
            + '<pre style="background:#f6f6f6;border:1px solid #ddd;border-radius:8px;padding:14px;white-space:pre-wrap;word-break:break-word;direction:ltr;text-align:left">' + esc + '</pre></body>';
          return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } });
        }
        if (url.pathname === '/setbridge') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const bu = url.searchParams.get('url') || '';
          if (!/^https:\/\/script\.google\.com\//.test(bu)) return new Response(JSON.stringify({ ok: false, error: 'bad_url' }), { headers: { 'content-type': 'application/json' } });
          await env.BOT_KV.put('cfg:bridgeurl', bu);
          const t = await bridgeCall(env, 'list', { q: 'in:inbox', n: 2 });
          return new Response(JSON.stringify({ ok: true, saved: bu, test: t }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/cool') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const m = await brainModel(env);
          const k1 = 'brain:cool:1:' + m, k2 = 'brain:cool:2:' + m;
          if (url.searchParams.get('clear')) { await env.BOT_KV.delete(k1); await env.BOT_KV.delete(k2); }
          const ci = url.searchParams.get('idx');
          if (ci) await env.BOT_KV.put('brain:cool:' + ci + ':' + (url.searchParams.get('model') || m), '1', { expirationTtl: parseInt(url.searchParams.get('ttl') || '120', 10) });
          return new Response(JSON.stringify({ model: m, cool1: !!(await env.BOT_KV.get(k1)), cool2: !!(await env.BOT_KV.get(k2)) }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/search') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const q = url.searchParams.get('q') || 'القاهرة';
          const res = await webSearch(q, env);
          return new Response(JSON.stringify({ q, count: res.length, results: res }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/vision') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const img = url.searchParams.get('url') || '';
          const q = url.searchParams.get('q') || 'بص على الصورة دي وقولي إيه اللي فيها بالتفصيل.';
          try {
            const r = await fetch(img, { headers: { 'user-agent': 'Mozilla/5.0' } });
            if (!r.ok) return new Response(JSON.stringify({ ok: false, error: 'fetch ' + r.status }), { headers: { 'content-type': 'application/json' } });
            const buf = new Uint8Array(await r.arrayBuffer());
            const mime = r.headers.get('content-type') || 'image/jpeg';
            const fake = { number: '10000000000', name: 'تجربة', facts: [] };
            const plan = await decide(env, fake, [], q, [{ inline_data: { mime_type: mime, data: b64encode(buf) } }]);
            return new Response(JSON.stringify({ ok: true, bytes: buf.byteLength, mime, q, plan }), { headers: { 'content-type': 'application/json' } });
          } catch (e) {
            return new Response(JSON.stringify({ ok: false, error: String(e && e.message || e) }), { headers: { 'content-type': 'application/json' } });
          }
        }
        if (url.pathname === '/srcdbg') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const q = url.searchParams.get('q') || 'القاهرة';
          const d = await searchDebug(q, env);
          return new Response(JSON.stringify({ q, sources: d, keys: { serper: !!env.SERPER_KEY, tavily: !!env.TAVILY_KEY } }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/setkey2') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const v = (url.searchParams.get('v') || '').trim();
          if (v) await env.BOT_KV.put('cfg:key2', v);
          const cur = (await env.BOT_KV.get('cfg:key2')) || '';
          return new Response(JSON.stringify({ ok: true, set: !!cur, len: cur.length }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/learntest') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const ph = url.searchParams.get('phone') || '10000000000';
          const txt = url.searchParams.get('rule') || '';
          const docTitle = url.searchParams.get('title') || '';
          const out = {};
          if (txt) out.rule = await addRule(env, ph, txt);
          if (docTitle) {
            const d = await addDoc(env, ph, {
              title: docTitle,
              source: url.searchParams.get('source') || '',
              how: 'test',
              summary: url.searchParams.get('summary') || 'ملخص تجربة',
              tags: url.searchParams.get('tags') || '',
              points: String(url.searchParams.get('points') || '').split('|').filter(Boolean),
              code: '',
              at: new Date().toISOString()
            });
            out.doc = { id: d.id, title: d.title };
          }
          out.rules = (await getRules(env, ph)).length;
          out.docs = (await getDocIndex(env, ph)).length;
          return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/recall') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const ph = url.searchParams.get('phone') || '10000000000';
          const q = url.searchParams.get('q') || '';
          const picked = await pickDocs(env, ph, q, 3);
          return new Response(JSON.stringify({
            q,
            rules: (await getRules(env, ph)).map(r => r.text).slice(-20),
            docs: (await getDocIndex(env, ph)).length,
            picked: picked.map(d => ({ title: d.title, summary: String(d.summary || '').slice(0, 160), points: (d.points || []).slice(0, 3) }))
          }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/setkey') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const nm = String(url.searchParams.get('name') || '').replace(/[^a-z]/g, '');
          const v = (url.searchParams.get('v') || '').trim();
          if (!nm) return new Response(JSON.stringify({ ok: false, error: 'bad_name' }), { headers: { 'content-type': 'application/json' } });
          let savedVia = '';
          if (v) {
            if (env.BOT_DB) { if (await d1Put(env, 'cfg:' + nm, v)) savedVia = 'd1'; }
            if (!savedVia) { try { await env.BOT_KV.put('cfg:' + nm, v); savedVia = 'kv'; } catch (e) {} }
          }
          let cur = '';
          try { if (env.BOT_DB) cur = (await d1Get(env, 'cfg:' + nm)) || ''; } catch (e) {}
          if (!cur) { try { cur = (await env.BOT_KV.get('cfg:' + nm)) || ''; } catch (e) {} }
          return new Response(JSON.stringify({ ok: true, name: nm, set: !!cur, len: cur.length, via: savedVia }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/watch') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const ph = url.searchParams.get('phone') || '10000000000';
          const u = url.searchParams.get('url') || '';
          const rec = await addWatch(env, ph, u, url.searchParams.get('label') || u, url.searchParams.get('every') || '15');
          if (!rec) return new Response(JSON.stringify({ ok: false, error: 'bad_url' }), { headers: { 'content-type': 'application/json' } });
          return new Response(JSON.stringify({ ok: true, watch: rec }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/watchlist') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const ph = url.searchParams.get('phone') || '10000000000';
          const ids = await watchList(env, ph);
          const out = [];
          for (const id of ids) {
            const raw = await env.BOT_KV.get('w:' + id);
            if (!raw) continue;
            const r = JSON.parse(raw);
            out.push({ id: r.id, url: r.url, label: r.label, every: r.every, checks: r.checks, lastAt: r.lastAt ? new Date(r.lastAt).toISOString() : null, lastChange: r.lastChange ? new Date(r.lastChange).toISOString() : null, lastError: r.lastError || null });
          }
          return new Response(JSON.stringify({ count: out.length, watches: out }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/watchtest') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const id = url.searchParams.get('id') || '';
          const force = url.searchParams.get('force') === '1';
          if (id) {
            const r = await checkWatch(env, id, force);
            return new Response(JSON.stringify(r), { headers: { 'content-type': 'application/json' } });
          }
          const all = await runWatches(env);
          return new Response(JSON.stringify({ ok: true, ...all }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/unwatch') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const ph = url.searchParams.get('phone') || '10000000000';
          const id = url.searchParams.get('id') || '';
          const ids = await watchList(env, ph);
          const kept = ids.filter(x => x !== id);
          await env.BOT_KV.put('wl:' + ph, JSON.stringify(kept));
          await env.BOT_KV.delete('w:' + id);
          return new Response(JSON.stringify({ ok: true, removed: ids.length - kept.length, left: kept.length }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/ytt') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const vid = url.searchParams.get('id') || '';
          const t0 = Date.now();
          const tr = await ytTranscript(vid);
          return new Response(JSON.stringify({ id: vid, ms: Date.now() - t0, chars: (tr.text || '').length, lang: tr.lang || null, error: tr.error || null, head: (tr.text || '').slice(0, 300), tail: (tr.text || '').slice(-200) }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/runjobs') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const trace = [];
          try {
            let tidx = [];
            try { tidx = JSON.parse((await env.BOT_KV.get('jobidx')) || '[]') || []; } catch (e) { tidx = []; }
            trace.push({ step: 'list', n: tidx.length, names: tidx });
            for (const jid of tidx) {
              const id = String(jid);
              const raw = await env.BOT_KV.get('jobq:' + id);
              trace.push({ step: 'get', id, hasRaw: !!raw, len: raw ? String(raw).length : 0 });
              if (!raw) continue;
              let rec = null;
              try { rec = JSON.parse(raw); } catch (e) { trace.push({ step: 'parse_fail' }); continue; }
              trace.push({ step: 'rec', url: rec.url, phone: rec.phone, tries: rec.tries || 0 });
              rec.tries = (rec.tries || 0) + 1;
              const t0 = Date.now();
              let yt = null, err = null;
              try { yt = await youtubeInfo(rec.url, env, rec.prompt || 'اتعلم من الفيديو ده'); } catch (e) { err = String((e && e.message) || e).slice(0, 200); }
              trace.push({ step: 'yt', ms: Date.now() - t0, source: (yt && yt.source) || null, chars: ((yt && yt.summary) || '').length, reason: (yt && yt.reason) || null, err });
              if (yt && yt.summary && yt.summary.length > 80) {
                let docErr = null;
                try {
                  await addDoc(env, rec.phone, { title: String(yt.title || rec.url).slice(0, 140), source: rec.url, how: yt.source || 'video', summary: String(yt.summary).slice(0, 1500), tags: '', points: [], code: '', at: new Date().toISOString() });
                } catch (e) { docErr = String((e && e.message) || e).slice(0, 150); }
                const sres = await sendText(env, rec.phone, 'خلصت الفيديو ✅\n\n' + String(yt.summary).slice(0, 1200) + '\n\nحفظته في مكتبتك، واسألني عنه في أي وقت.').catch(e => ({ err: String(e) }));
                trace.push({ step: 'done', docErr, send: sres && (sres.error ? ('ERR ' + (sres.error.code || '') + ' ' + (sres.error.message || '')) : 'sent') });
                await env.BOT_KV.delete('jobq:' + id);
              } else {
                await env.BOT_KV.put('jobq:' + id, JSON.stringify(rec), { expirationTtl: 86400 });
                trace.push({ step: 'retry_kept', tries: rec.tries });
              }
            }
          } catch (e) { trace.push({ step: 'err', e: String((e && e.stack) || e).slice(0, 400) }); }
          return new Response(JSON.stringify({ trace }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/jobtest') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const rec = await enqueueJob(env, url.searchParams.get('phone') || '201000000000', 'learn', url.searchParams.get('url') || 'https://www.youtube.com/watch?v=wVba3CE1RYI', 'اتعلم من الفيديو ده');
          return new Response(JSON.stringify(rec), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/duptest') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const from = url.searchParams.get('from') || '201000000099';
          const text = url.searchParams.get('text') || 'ازيك يا سند';
          const id = 'wamid.DUP' + Date.now();
          const mk = () => ({ entry: [{ changes: [{ field: 'messages', value: { messages: [{ from, id, type: 'text', text: { body: text }, timestamp: '1' }], contacts: [{ profile: { name: 'T' }, wa_id: from }] } }] }] });
          const r = [];
          for (let i = 0; i < 2; i++) {
            const b = (await logTail(env, 14)).sends.filter(x => x.kind === 'reply' || x.kind === 'out').length;
            await withKV(env, async (e2) => { await handleUpdate(mk(), e2); });
            const a = (await logTail(env, 14)).sends.filter(x => x.kind === 'reply' || x.kind === 'out').length;
            r.push({ pass: i + 1, repliesBefore: b, repliesAfter: a, replied: a > b });
          }
          return new Response(JSON.stringify({ id, runs: r }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname.startsWith('/s/')) {
          const sid = url.pathname.slice(3).replace(/[^a-z0-9]/gi, '');
          let rec = null;
          try { if (env.BOT_DB) { const v = await d1Get(env, 'site:' + sid); if (v) rec = JSON.parse(v); } } catch (e) {}
          if (!rec) { try { const v = await env.BOT_KV.get('site:' + sid); if (v) rec = JSON.parse(v); } catch (e) {} }
          if (!rec || !rec.html) return new Response('الصفحة مش موجودة', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
          return new Response(rec.html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
        }
        if (url.pathname === '/sitelist') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const rows = [];
          try {
            if (env.BOT_DB) {
              const r = await env.BOT_DB.prepare("SELECT k, updated_at FROM kv WHERE k LIKE 'site:%' ORDER BY updated_at DESC LIMIT 10").all();
              for (const x of ((r && r.results) || [])) rows.push({ id: String(x.k).slice(5), at: x.updated_at });
            }
          } catch (e) {}
          return new Response(JSON.stringify({ count: rows.length, sites: rows }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/guardtest') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const mode = url.searchParams.get('mode') || 'ok';
          const target = mode === 'ok' ? 'https://httpbin.org/status/200' : ('https://httpbin.org/status/' + mode);
          FETCH_ATTEMPTS = 0;
          const t0 = Date.now();
          let status = null, err = null;
          try { const r = await fetchT(target, {}, 4000); status = r.status; } catch (e) { err = String((e && e.message) || e).slice(0, 120); }
          return new Response(JSON.stringify({ mode, status, attempts: FETCH_ATTEMPTS, ms: Date.now() - t0, err }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/admin/sched') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const phone = url.searchParams.get('phone') || '';
          const text = url.searchParams.get('text') || '';
          const at = parseInt(url.searchParams.get('at') || '0', 10);
          if (!phone || !text || !at) return new Response('no', { status: 400 });
          const row = await tmAdd(env, phone, { title: text.slice(0, 60), notes: text, kind: 'message', due_at: at });
          return new Response(JSON.stringify({ ok: !!row, id: row && row.id, due: new Date(at).toISOString() }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/admin/logs') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          let arr = [];
          try { const d = await d1Get(env, 'log:sends'); if (d) arr = JSON.parse(d) || []; } catch (e) {}
          if (!arr.length) { try { const r = await env.BOT_KV.get('log:sends'); if (r) arr = JSON.parse(r) || []; } catch (e) {} }
          return new Response(JSON.stringify({ count: arr.length, entries: arr }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/admin/task-del') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const id = url.searchParams.get('id') || '';
          if (!id) return new Response('no', { status: 400 });
          await env.BOT_DB.prepare('DELETE FROM task WHERE id=?').bind(id).run();
          await env.BOT_DB.prepare('DELETE FROM thist WHERE task_id=?').bind(id).run();
          return new Response(JSON.stringify({ deleted: id }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/admin/tasks') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const phone = url.searchParams.get('phone') || '';
          const rows = await tmRows(env, "SELECT * FROM task WHERE phone=? ORDER BY created_at DESC LIMIT 60", [phone]);
          const hist = await tmRows(env, "SELECT * FROM thist WHERE phone=? ORDER BY at DESC LIMIT 40", [phone]);
          const dueNow = await tmRows(env, "SELECT id,title,due_at,status,late FROM task WHERE due_at IS NOT NULL AND due_at<=? ORDER BY due_at ASC LIMIT 20", [Date.now()]);
          return new Response(JSON.stringify({ phone, count: rows.length, rows, hist, dueNow, now: Date.now() }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/admin/lib') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const phone = url.searchParams.get('phone') || '201208875054';
          const rows = await libList(env, phone, url.searchParams.get('kind') || '', url.searchParams.get('limit') || '100');
          return new Response(JSON.stringify({ phone, n: rows.length, items: rows }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/admin/export') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const dump = await libExport(env);
          return new Response(JSON.stringify(dump), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/admin/health' || url.pathname === '/health') {
          if (!((await monitorOk(request, env)) || (await adminOk(request, env)))) return new Response('no', { status: 403 });
          const out = { at: new Date().toISOString(), build: BUILD };
          let L = null;
          try { if (env.BOT_DB) { const r2 = await d1Get(env, 'logs'); L = r2 ? JSON.parse(r2) : null; } } catch (e) {}
          if (!L) { try { const r = await env.BOT_KV.get('logs'); L = r ? JSON.parse(r) : null; } catch (e) {} }
          L = L || { sends: [], events: [], brain: [], used: 0, day: null };
          out.storage = { kv_log_writes_today: L.used || 0, day: L.day || null, d1_bound: !!env.BOT_DB };
          if (env.BOT_DB) {
            try {
              const c = await env.BOT_DB.prepare('SELECT count(*) AS n FROM kv').first();
              out.storage.d1_rows = c && c.n;
            } catch (e) { out.storage.d1_rows = null; }
          }
          const cool = async (idx, model) => { try { return !!(await env.BOT_KV.get('brain:cool:' + idx + ':' + model)); } catch (e) { return null; } };
          const today0 = new Date().toISOString().slice(0, 10);
          if (env.BOT_DB) {
            try {
              const a = await env.BOT_DB.prepare('SELECT count(*) AS n FROM kv WHERE substr(updated_at,1,10)=?').bind(today0).first();
              out.storage.d1_rows_updated_today = a && a.n;
            } catch (e) { out.storage.d1_rows_updated_today = null; }
            try {
              const b2 = await env.BOT_DB.prepare('SELECT count(*) AS n FROM seen WHERE substr(at,1,10)=?').bind(today0).first();
              out.storage.inbound_messages_today = b2 && b2.n;
            } catch (e) { out.storage.inbound_messages_today = null; }
            out.storage.d1_free_limit_row_writes = 100000;
            out.storage.note = 'D1 does not expose an exact row-write counter to the worker; rows_updated_today and inbound_messages_today are the closest proxies';
          }
          const model = await brainModel(env).catch(() => null);
          let k2 = null;
          try { k2 = env.GEMINI_KEY_2 || await env.BOT_KV.get('cfg:key2'); } catch (e) {}
          const brainAll = (L.brain || []);
          const lastFor = (idx) => {
            const rows = brainAll.filter(x => x.key === idx);
            const last = rows[rows.length - 1] || null;
            const lastOk = [...rows].reverse().find(x => x.ok);
            return { last_error: last && !last.ok ? String(last.status || last.err || '').slice(0, 80) : null, last_ok_at: lastOk ? lastOk.t : null, calls_logged: rows.length };
          };
          out.models = {
            current: model,
            key1_present: !!env.GEMINI_KEY,
            key2_present: !!k2,
            key1_cooling: await cool(1, model),
            key2_cooling: await cool(2, model),
            key1: lastFor(1),
            key2: lastFor(2),
            quota_exposed: false,
            quota_note: 'Gemini generateContent does not return remaining quota or rate-limit headers here; only 429 errors are visible, which are shown as last_error and cooling',
            workers_ai: !!env.AI
          };
          const kvArr = async (k) => { try { const r = await env.BOT_KV.get(k); const a = r ? JSON.parse(r) : []; return Array.isArray(a) ? a : []; } catch (e) { return []; } };
          const sends = (L.sends && L.sends.length) ? L.sends : await kvArr('log:sends');
          const events = (L.events && L.events.length) ? L.events : await kvArr('log:events');
          const brain = (L.brain && L.brain.length) ? L.brain : await kvArr('log:brain');
          const lastReply = [...sends].reverse().find(x => x.kind === 'out' || x.kind === 'audio' || x.kind === 'reply');
          const lastIn = [...events].reverse().find(x => (x.msgs || []).length);
          const lastPlan = [...sends].reverse().find(x => x.kind === 'plan' || x.kind === 'confirm_asked');
          out.activity = {
            last_inbound: lastIn ? lastIn.t : (lastPlan ? lastPlan.t : null),
            last_inbound_type: lastIn ? String((lastIn.msgs[0] || {}).type || '') : null,
            last_reply: lastReply ? lastReply.t : null,
            reply_times_ms: brain.filter(b => b.ok).slice(-10).map(b => b.ms),
            avg_model_ms: (() => { const a = brain.filter(b => b.ok).slice(-10).map(b => b.ms || 0); return a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null; })(),
            errors_today: sends.filter(x => /fail|err|blocked_raw/.test(String(x.kind))).length,
            error_kinds: [...new Set(sends.filter(x => /fail|err|blocked_raw/.test(String(x.kind))).map(x => x.kind))],
            log_source: (L.sends && L.sends.length) ? 'row' : 'kv'
          };
          out.activity.answered_last_inbound = !!(out.activity.last_inbound && out.activity.last_reply && String(out.activity.last_reply) >= String(out.activity.last_inbound));
          out.activity.last_inbound_age_s = out.activity.last_inbound ? Math.round((Date.now() - Date.parse(out.activity.last_inbound)) / 1000) : null;
          out.activity.last_reply_age_s = out.activity.last_reply ? Math.round((Date.now() - Date.parse(out.activity.last_reply)) / 1000) : null;
          return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/dbstat') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          if (!env.BOT_DB) return new Response(JSON.stringify({ ok: false, why: 'no BOT_DB' }), { headers: { 'content-type': 'application/json' } });
          let n = null, rows = [], err = null;
          try {
            const c = await env.BOT_DB.prepare('SELECT count(*) AS n FROM kv').first();
            n = c && c.n;
            const r = await env.BOT_DB.prepare('SELECT k, updated_at, length(v) AS len FROM kv ORDER BY updated_at DESC LIMIT 6').all();
            rows = (r && r.results) || [];
          } catch (e) { err = String((e && e.message) || e).slice(0, 200); }
          return new Response(JSON.stringify({ ok: true, rows: n, latest: rows, err }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/dbsetup') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          if (!env.BOT_DB) return new Response(JSON.stringify({ ok: false, why: 'no BOT_DB binding' }), { headers: { 'content-type': 'application/json' } });
          let err = null;
          try {
            await env.BOT_DB.prepare('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at TEXT)').run();
          } catch (e) { err = String((e && e.message) || e).slice(0, 200); }
          const ready = await d1Ready(env);
          return new Response(JSON.stringify({ ok: ready, err }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/migrate') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          if (!env.BOT_DB) return new Response(JSON.stringify({ ok: false, why: 'no BOT_DB' }), { headers: { 'content-type': 'application/json' } });
          await d1Ready(env);
          try { await env.BOT_DB.prepare('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at TEXT)').run(); } catch (e) {}
          const prefixes = ['st:', 'logs', 'cfg:', 'rem:', 'rules:', 'didx:', 'hist:', 'user:'];
          const moved = [];
          for (const pre of prefixes) {
            try {
              const l = await env.BOT_KV.list({ prefix: pre, limit: 200 });
              for (const k of (l.keys || [])) {
                const v = await env.BOT_KV.get(k.name);
                if (v != null) { if (await d1Put(env, k.name, v)) moved.push(k.name); }
              }
            } catch (e) {}
          }
          return new Response(JSON.stringify({ ok: true, moved: moved.length, keys: moved.slice(0, 20) }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/docs') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const phone = url.searchParams.get('phone') || '201208875054';
          const idx = await getDocIndex(env, phone);
          return new Response(JSON.stringify({ phone, n: (idx || []).length, docs: (idx || []).slice(-5) }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/jobs') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          let idx = [];
          try { idx = JSON.parse((await env.BOT_KV.get('jobidx')) || '[]') || []; } catch (e) { idx = []; }
          const out = [];
          for (const jid of idx) out.push({ id: jid, v: await env.BOT_KV.get('jobq:' + jid) });
          return new Response(JSON.stringify({ idx, jobs: out }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/ytwatch') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const v = url.searchParams.get('id') || '';
          const t0 = Date.now();
          const yt = await youtubeInfo(v, env, url.searchParams.get('q') || 'اتعلم من الفيديو ده');
          return new Response(JSON.stringify({ id: v, ms: Date.now() - t0, title: yt.title || '', source: yt.source || null, reason: yt.reason || null, chars: (yt.summary || '').length, summary: (yt.summary || '').slice(0, 1600) }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/audiotest') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const txt = url.searchParams.get('text') || 'أنا عندي مشكلة في المذاكرة ومحتاج حد يساعدني أرتب وقتي.';
          const t0 = Date.now();
          const mp3 = await ttsMp3(txt);
          if (!mp3 || !mp3.bytes) return new Response(JSON.stringify({ ok: false, error: 'tts failed' }), { headers: { 'content-type': 'application/json' } });
          const b64 = b64encode(mp3.bytes);
          const fake = { number: '10000000000', name: 'تجربة', facts: [] };
          const plan = await decide(env, fake, [], 'دي رسالة صوتية من المستخدم. اسمعها كويس وردّ على اللي بيقوله بالظبط، ومتقولش إنك مش بتسمع الصوت.', [{ inline_data: { mime_type: 'audio/mpeg', data: b64 } }]);
          return new Response(JSON.stringify({ ok: true, ms: Date.now() - t0, audioBytes: mp3.bytes.length, said: txt, plan }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/diag') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const t = env.WHATSAPP_TOKEN || '';
          return new Response(JSON.stringify({
            tokenLen: t.length,
            startsEAA: t.startsWith('EAA'),
            hasWhitespace: /\s/.test(t),
            phoneIdLen: (env.PHONE_NUMBER_ID || '').length,
            hasKV: !!env.BOT_KV,
            hasAI: !!env.AI,
            hist: (await env.BOT_KV.get('hist:' + (url.searchParams.get('user') || '201208875054'))) || null,
            events: (await env.BOT_KV.get('log:events')) || null,
            sends: (await env.BOT_KV.get('log:sends')) || null,
            brain: (await env.BOT_KV.get('log:brain')) || null,
            build: 'b200-kv6',
            hasGemini: !!env.GEMINI_KEY,
            hasGemini2: !!env.GEMINI_KEY_2,
            model2: env.GEMINI_MODEL_2 || null,
            cool1: !!(await env.BOT_KV.get('brain:cool:1:' + (await brainModel(env)))),
            cool2: !!(await env.BOT_KV.get('brain:cool:2:' + (await brainModel(env)))),
            model: await brainModel(env)
          }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/setmodel') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const m = url.searchParams.get('m') || '';
          if (m) await env.BOT_KV.put('cfg:model', m);
          return new Response(JSON.stringify({ model: await brainModel(env) }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/tts') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const t0 = Date.now();
          const t = await ttsMp3(url.searchParams.get('text') || 'أهلاً يا أحمد، أنا سند من ASG.');
          const head = t && t.bytes ? Array.from(t.bytes.slice(0, 6)).map(b => b.toString(16).padStart(2, '0')).join(' ') : '';
          return new Response(JSON.stringify({ ok: !!(t && t.bytes), bytes: t && t.bytes ? t.bytes.length : 0, mime: t && t.mime, head, err: (t && t.error) || null, ms: Date.now() - t0 }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/voice') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const to = url.searchParams.get('to') || '201208875054';
          const text = url.searchParams.get('text') || 'أهلاً يا أحمد، أنا سند من ASG.';
          let vn;
          try { vn = await voiceOrAudio(env, text, url.searchParams.get('voice') || undefined); }
          catch (e) { return new Response(JSON.stringify({ ok: false, stage: 'tts/mux', err: String(e && e.message || e) }), { headers: { 'content-type': 'application/json' } }); }
          if (!vn) return new Response(JSON.stringify({ ok: false, stage: 'tts', err: 'no audio produced' }), { headers: { 'content-type': 'application/json' } });
          const mid = await uploadMedia(env, vn.bytes.buffer, vn.mime, 'audio');
          if (!mid) return new Response(JSON.stringify({ ok: false, stage: 'upload' }), { headers: { 'content-type': 'application/json' } });
          const res = await sendAudio(env, to, mid, !!vn.isVoice);
          return new Response(JSON.stringify({ ok: !!(res && res.messages), bytes: vn.bytes.length, mime: vn.mime, rate: vn.rate, mediaId: mid, send: res && res.messages ? res.messages[0].id : res }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/histfix') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const phone = url.searchParams.get('phone') || '201208875054';
          const raw = await env.BOT_KV.get('hist:' + phone);
          const arr = raw ? JSON.parse(raw) : [];
          const isLie = (x) => {
            const t = String((x && x.text) || '');
            if (!x || x.role !== 'assistant') return false;
            if (/"tool"\s*:/.test(t)) return true;
            if (/(أ秀لك|تcheckه|هكون قادر على تنفيذها)/.test(t)) return true;
            if (/(الفيديو|المحتوى)/.test(t) && /(خلصت|هبدأ|هسمع|سمعت|تعلمت|مراجعة|تحليل)/.test(t)) return true;
            return false;
          };
          const bad = { test: (t) => isLie({ role: 'assistant', text: t }) };
          const kept = arr.filter(x => !isLie(x));
          await env.BOT_KV.put('hist:' + phone, JSON.stringify(kept));
          return new Response(JSON.stringify({ before: arr.length, after: kept.length, removed: arr.map((x, i) => [i, bad.test(String(x.text || ''))]).filter(x => x[1]).map(x => x[0]) }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/simtext') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          kvStatReset();
          const text = url.searchParams.get('text') || 'ازيك';
          const from = url.searchParams.get('from') || '201000000000';
          const body = { entry: [{ changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', messages: [{ from, id: 'wamid.SIM' + Date.now() + Math.random().toString(36).slice(2, 5), type: 'text', text: { body: text }, timestamp: String(Math.floor(Date.now() / 1000)) }], contacts: [{ profile: { name: 'Test' }, wa_id: from }] } }] }] };
          const t0 = Date.now();
          let herr = null, mode = 'inner';
          const msg = body.entry[0].changes[0].value.messages[0];
          const contacts = body.entry[0].changes[0].value.contacts;
          try {
            if (url.searchParams.get('via') === 'update') { mode = 'update'; await withKV(env, async (e2) => { await handleUpdate(body, e2); }); }
            else { mode = 'inner'; await withKV(env, async (e2) => { await handleMessageInner(e2, from, msg, contacts); }); }
          } catch (e) { herr = String((e && e.stack) || e).slice(0, 300); }
          const hist = await getHistory(env, from);
          const idx = await getDocIndex(env, from);
          return new Response(JSON.stringify({ text, from, mode, ms: Date.now() - t0, herr, docs: (idx || []).length, kv_ops: Object.assign({}, KVSTAT), last: (hist || []).slice(-2) }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/voicesim') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const text = url.searchParams.get('text') || 'يا سند، أنا عندي امتحان كيمياء بكرة الساعة تسعة الصبح، ومحتاج منك تفهمني الروابط الأيونية والتساهمية بسرعة قبل ما أنام.';
          const from = url.searchParams.get('from') || '201208875054';
          const vn = await voiceOrAudio(env, text);
          if (!vn || !vn.bytes || !vn.bytes.length) return new Response(JSON.stringify({ ok: false, stage: 'tts' }), { headers: { 'content-type': 'application/json' } });
          const mid = await uploadMedia(env, vn.bytes.buffer, vn.mime, 'audio');
          if (!mid) return new Response(JSON.stringify({ ok: false, stage: 'upload', mime: vn.mime }), { headers: { 'content-type': 'application/json' } });
          const body = { entry: [{ changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', messages: [{ from, id: 'wamid.VSIM' + Date.now(), type: 'audio', audio: { id: mid, mime_type: vn.mime, voice: true }, timestamp: String(Math.floor(Date.now() / 1000)) }], contacts: [{ profile: { name: 'Ahmed' }, wa_id: from }] } }] }] };
          const t0 = Date.now();
          let herr = null;
          try { await withKV(env, async (e2) => { await handleUpdate(body, e2); }); } catch (e) { herr = String((e && e.message) || e).slice(0, 200); }
          const vh = await getHistory(env, from);
          return new Response(JSON.stringify({ ok: true, mid, bytes: vn.bytes.length, mime: vn.mime, ms: Date.now() - t0, herr, last: (vh || []).slice(-2) }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/aprobe') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const u = url.searchParams.get('url') || '';
          let b64 = '', mime = 'audio/mpeg', err = null;
          try {
            const r = await fetch(u);
            const b = await r.arrayBuffer();
            b64 = b64encode(b);
            mime = (r.headers.get('content-type') || 'audio/mpeg').split(';')[0];
          } catch (e) { err = String(e && e.message || e); }
          if (!b64) return new Response(JSON.stringify({ ok: false, err }), { headers: { 'content-type': 'application/json' } });
          let text = '';
          try {
            text = await gemini(env, [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data: b64 } }, { text: 'فرّغ الرسالة الصوتية دي بالحرف، وقول ملخص قصير للي فيها بالمصري.' }] }], 'إنت بتسمع رسايل صوتية وبترد بالمصري.', false, { thinking: 0 });
          } catch (e) { err = String(e && e.message || e); }
          return new Response(JSON.stringify({ ok: !!text, mime, text: (text || '').slice(0, 600), err }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/vprobe') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const u = url.searchParams.get('url') || '';
          const r = await watchVideo(u, env, url.searchParams.get('q') || 'لخص الفيديو');
          return new Response(JSON.stringify({ url: u, platform: r.platform, ok: r.ok, title: (r.title || '').slice(0, 120), reason: r.reason || '', summary: (r.summary || '').slice(0, 900) }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/socktest') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const host = url.searchParams.get('host') || 'imap.gmail.com';
          const port = parseInt(url.searchParams.get('port') || '993', 10);
          const secure = url.searchParams.get('tls') !== '0';
          const out = { host, port, secure, steps: [] };
          try {
            const sock = connect({ hostname: host, port, secureTransport: secure ? 'on' : 'off' });
            out.steps.push('connect called');
            await sock.opened;
            out.steps.push('opened');
            const reader = sock.readable.getReader();
            const dec = new TextDecoder();
            const t0 = Date.now();
            let got = '';
            while (Date.now() - t0 < 8000 && got.length < 200) {
              const r = await Promise.race([reader.read(), new Promise(res => setTimeout(() => res({ timeout: true }), 8000))]);
              if (r.timeout) { out.steps.push('read timeout'); break; }
              if (r.done) { out.steps.push('reader done'); break; }
              got += dec.decode(r.value, { stream: true });
            }
            out.greeting = got.slice(0, 200);
            try { reader.releaseLock(); } catch (e) {}
          } catch (e) { out.error = String(e && e.message || e); }
          return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/mailtest') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          try {
            const q = url.searchParams.get('q') || 'in:inbox';
            const r = await gmailList(env, parseInt(url.searchParams.get('n') || '3', 10), q);
            return new Response(JSON.stringify({ ok: !!r.ok, result: r, connected: !!(await gmailTokens(env)) }), { headers: { 'content-type': 'application/json' } });
          } catch (e) {
            return new Response(JSON.stringify({ ok: false, error: String(e && e.message || e) }), { headers: { 'content-type': 'application/json' } });
          }
        }
        if (url.pathname === '/mailsend') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          try {
            const r = await gmailSend(env, url.searchParams.get('to') || GMAIL_USER, url.searchParams.get('subject') || 'تجربة من سند', url.searchParams.get('body') || 'دي رسالة تجربة من سند للتأكد إن الإرسال شغال.');
            return new Response(JSON.stringify(r), { headers: { 'content-type': 'application/json' } });
          } catch (e) {
            return new Response(JSON.stringify({ ok: false, error: String(e && e.message || e) }), { headers: { 'content-type': 'application/json' } });
          }
        }
        if (url.pathname === '/mailget') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          try {
            const id = url.searchParams.get('id') || '';
            const r = id ? await gmailGet(env, id) : { ok: false, error: 'no_id' };
            return new Response(JSON.stringify(r), { headers: { 'content-type': 'application/json' } });
          } catch (e) {
            return new Response(JSON.stringify({ ok: false, error: String(e && e.message || e) }), { headers: { 'content-type': 'application/json' } });
          }
        }
        if (url.pathname === '/nudgetest') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const to = url.searchParams.get('to') || '10000000000';
          const secs = parseInt(url.searchParams.get('in') || '0', 10);
          await env.BOT_KV.put('nudge:' + to, JSON.stringify({ text: url.searchParams.get('text') || 'تجربة متابعة', at: Date.now(), nextAt: Date.now() + secs * 1000, count: 0 }), { expirationTtl: 3600 });
          return new Response(JSON.stringify({ ok: true, to, in: secs }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/ytest') {
          // runs the real youtube-search pipeline end to end, sends nothing
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const q = url.searchParams.get('q') || '';
          const ys = await youtubeSearch(q, 4);
          const lines = (ys.results || []).map((r, i) => (i + 1) + '. ' + r.title + (r.channel ? ' — ' + r.channel : '') + '\n' + r.url).join('\n');
          const answer = (ys.results && ys.results.length)
            ? await compose(env, 'المستخدم طلب: ' + q + '\n\nنتايج بحث يوتيوب الحقيقية:\n' + lines + '\n\nاكتب رد قصير بالمصري: قول إن دي أفضل النتايج اللي لقيتها، واذكر اللينكات زي ما هي بالحرف، وكلمة قصيرة عن كل واحد. ممنوع تخترع أي لينك مش موجود فوق.')
            : 'مش لاقي نتايج.';
          return new Response(JSON.stringify({ q, count: (ys.results || []).length, err: ys.error || '', links: (ys.results || []).map(r => r.url), answer }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/probe') {
          // runs the real model path with a fake user and sends nothing
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const q = url.searchParams.get('q') || 'ازيك';
          const fake = { number: url.searchParams.get('phone') || '10000000000', name: url.searchParams.get('name') || 'تجربة', facts: [] };
          const plan = await decide(env, fake, [], q, []);
          return new Response(JSON.stringify({ q, plan }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/remtest') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const to = url.searchParams.get('to') || '10000000000';
          const secs = parseInt(url.searchParams.get('in') || '0', 10);
          const text = url.searchParams.get('text') || 'اختبار تذكير';
          await addReminder(env, to, Date.now() + secs * 1000, text);
          return new Response(JSON.stringify({ ok: true, to, at: new Date(Date.now() + secs * 1000).toISOString() }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/ask') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const q = url.searchParams.get('q') || 'قولي حاجة قصيرة بالمصري';
          const model = url.searchParams.get('model') || await brainModel(env);
          const think = parseInt(url.searchParams.get('think') || '0', 10);
          const t0 = Date.now();
          let text = '', err = null;
          try {
            text = await gemini(env, [{ role: 'user', parts: [{ text: q }] }], 'إنت سند من ASG. اتكلم مصري طبيعي زي إنسان.', false, { model, thinking: think });
          } catch (e) { err = String(e && e.message || e); }
          return new Response(JSON.stringify({ model, think, ms: Date.now() - t0, text, err }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/models') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?key=' + env.GEMINI_KEY + '&pageSize=200');
          const j = await r.json().catch(() => ({}));
          const names = ((j.models) || []).map(m => m.name.replace('models/', '')).filter(n => /gemini/.test(n));
          return new Response(JSON.stringify({ status: r.status, count: names.length, names, err: j.error || null }), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/selftest') {
          if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
          const to = url.searchParams.get('to') || '201208875054';
          const out = await sendText(env, to, 'اختبار من سند ✅ البوت شغال على واتساب.');
          return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
        }
        if (url.pathname === '/doc/') return docPage(url, env);
        return new Response('savanot bot ok', { status: 200 });
      }
      if (request.method === 'POST' && url.pathname === '/admin/restore') {
        if (!(await adminOk(request, env))) return new Response('no', { status: 403 });
        let dump = null;
        try { dump = await request.json(); } catch (e) { dump = null; }
        const res = await libRestore(env, dump);
        return new Response(JSON.stringify(res), { headers: { 'content-type': 'application/json' } });
      }
      if (request.method === 'POST') {
        let body;
        try { body = await request.json(); } catch (e) { return new Response('ok'); }
        ctx.waitUntil(withKV(env, async (e) => { await handleUpdate(body, e); await runDue(e); }).catch(() => {}));
        return new Response('ok');
      }
    } catch (e) {}
    return new Response('ok');
  }
};


// ---------- KV write coalescer: one state write + one log write per message ----------
const KVLOG_KEY = 'logs';
const KV_SOFT = 800;
const KV_HARD = 950;
const ST_KINDS = ['user', 'hist', 'didx', 'doc', 'rules', 'seen', 'ytdoc'];

async function d1Get(env, k) {
  try { const r = await env.BOT_DB.prepare('SELECT v FROM kv WHERE k=?').bind(String(k)).first(); return r ? r.v : null; } catch (e) { return null; }
}
async function d1Put(env, k, v) {
  try {
    await env.BOT_DB.prepare('INSERT INTO kv (k,v,updated_at) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at')
      .bind(String(k), String(v), new Date().toISOString()).run();
    return true;
  } catch (e) { return false; }
}
async function d1Del(env, k) {
  try {
    const r = await env.BOT_DB.prepare('DELETE FROM kv WHERE k=?').bind(String(k)).run();
    const ch = (r && r.meta && typeof r.meta.changes === 'number') ? r.meta.changes : (r && r.changes) || 0;
    // a key that lives only in legacy KV must still be deleted there, or it never goes away
    return ch > 0;
  } catch (e) { return false; }
}
// Keys written through the coalescer land in D1; env.BOT_KV.list() only sees raw KV,
// so anything scheduled (reminders, nudges, watchers) must be listed from both.
async function listKeys(env, prefix, limit) {
  const out = [];
  const lim = Math.max(1, Math.min(500, parseInt(limit || '100', 10) || 100));
  if (env && env.BOT_DB) {
    try {
      const r = await env.BOT_DB.prepare('SELECT k FROM kv WHERE k LIKE ? LIMIT ?').bind(String(prefix) + '%', lim).all();
      for (const row of ((r && r.results) || [])) if (row && row.k && out.indexOf(row.k) < 0) out.push(row.k);
    } catch (e) {}
  }
  if (!out.length && !(env && env.BOT_DB)) {
    try {
      kvStat('list');
      const l = await env.BOT_KV.list({ prefix, limit: lim });
      for (const k of (l.keys || [])) if (k && k.name && out.indexOf(k.name) < 0) out.push(k.name);
    } catch (e) {}
  }
  return out;
}

async function d1Ready(env) {
  try { const r = await env.BOT_DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='kv'").first(); return !!r; } catch (e) { return false; }
}

// ---------- durable personal library + recurring tasks (D1, self-migrating) ----------
let LIB_READY = false;
async function libReady(env) {
  if (!env || !env.BOT_DB) return false;
  if (LIB_READY) return true;
  try {
    await env.BOT_DB.prepare("CREATE TABLE IF NOT EXISTS lib (id TEXT PRIMARY KEY, phone TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, at TEXT, updated_at TEXT)").run();
    await env.BOT_DB.prepare("CREATE INDEX IF NOT EXISTS lib_phone ON lib(phone, kind)").run();
    await env.BOT_DB.prepare("CREATE TABLE IF NOT EXISTS rtask (id TEXT PRIMARY KEY, phone TEXT NOT NULL, text TEXT NOT NULL, rule TEXT NOT NULL, next_at INTEGER, last_at INTEGER, enabled INTEGER DEFAULT 1, at TEXT, updated_at TEXT)").run();
    await env.BOT_DB.prepare("CREATE INDEX IF NOT EXISTS rtask_next ON rtask(enabled, next_at)").run();
    LIB_READY = true;
    return true;
  } catch (e) { return false; }
}
const LIB_KINDS = ['fact', 'pref', 'task', 'note', 'reminder'];
const LIB_LABEL = { fact: 'معلومات عنك', pref: 'تفضيلاتك', task: 'مهامك', note: 'ملاحظات', reminder: 'تذكيرات' };

async function libAdd(env, phone, kind, text) {
  if (!(await libReady(env))) return null;
  const clean = String(text || '').trim().slice(0, 2000);
  if (!clean) return null;
  const k = LIB_KINDS.indexOf(kind) >= 0 ? kind : 'note';
  try {
    const ex = await env.BOT_DB.prepare('SELECT id FROM lib WHERE phone=? AND lower(trim(text))=lower(trim(?))').bind(String(phone), clean).first();
    if (ex) return { id: ex.id, dup: true, text: clean, kind: k };
  } catch (e) {}
  const id = 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const now = new Date().toISOString();
  try {
    await env.BOT_DB.prepare('INSERT INTO lib (id,phone,kind,text,at,updated_at) VALUES (?,?,?,?,?,?)').bind(id, String(phone), k, clean, now, now).run();
    return { id, kind: k, text: clean };
  } catch (e) { return null; }
}

async function libList(env, phone, kind, limit) {
  if (!(await libReady(env))) return [];
  const lim = Math.max(1, Math.min(200, parseInt(limit || '40', 10) || 40));
  try {
    const q = kind
      ? env.BOT_DB.prepare('SELECT id,kind,text,at FROM lib WHERE phone=? AND kind=? ORDER BY at DESC LIMIT ?').bind(String(phone), String(kind), lim)
      : env.BOT_DB.prepare('SELECT id,kind,text,at FROM lib WHERE phone=? ORDER BY at DESC LIMIT ?').bind(String(phone), lim);
    const r = await q.all();
    return (r && r.results) || [];
  } catch (e) { return []; }
}

async function libFind(env, phone, q, limit) {
  if (!(await libReady(env))) return [];
  const lim = Math.max(1, Math.min(50, parseInt(limit || '10', 10) || 10));
  const toks = String(q || '').split(/[^\p{L}\p{N}]+/u).map(w => w.trim()).filter(w => w.length >= 3 && !AR_STOP.has(normAr(w))).slice(0, 4);
  if (!toks.length) return [];
  const where = toks.map(() => 'text LIKE ?').join(' OR ');
  const args = [String(phone)].concat(toks.map(t => '%' + t + '%')).concat([lim]);
  try {
    const r = await env.BOT_DB.prepare('SELECT id,kind,text,at FROM lib WHERE phone=? AND (' + where + ') ORDER BY at DESC LIMIT ?').bind(...args).all();
    return (r && r.results) || [];
  } catch (e) { return []; }
}

async function libForget(env, phone, q) {
  if (!(await libReady(env))) return 0;
  const needle = '%' + String(q || '').trim().slice(0, 120) + '%';
  if (needle === '%%') return 0;
  try { const r = await env.BOT_DB.prepare('DELETE FROM lib WHERE phone=? AND text LIKE ?').bind(String(phone), needle).run(); return (r && r.meta && r.meta.changes) || 0; } catch (e) { return 0; }
}

async function libCount(env, phone) {
  if (!(await libReady(env))) return 0;
  try { const r = await env.BOT_DB.prepare('SELECT count(*) AS n FROM lib WHERE phone=?').bind(String(phone)).first(); return (r && r.n) || 0; } catch (e) { return 0; }
}

async function libTool(env, phone, input, userText) {
  const o = safeJson(input) || {};
  let action = String(o.action || '').toLowerCase();
  const ut = String(userText || '');
  const text = String(o.text || o.q || '').trim();
  if (!action) {
    if (/امسح|احذف|الغي|شيل/.test(ut)) action = 'forget';
    else if (/احفظ|افتكر|سجل|خلي بالك|ماتنساش/.test(ut)) action = 'add';
    else if (/فاكره|فاكر عني|مكتبتي|المكتبه|المكتبة/.test(ut)) action = 'list';
    else action = 'list';
  }
  if (action === 'add') {
    const body = text || ut.replace(/^\s*(احفظ|افتكر|سجل|خلي بالك)\s+(اني|إني|انه|أنه|ان|إن)?\s*/i, '').trim();
    const r = await libAdd(env, phone, o.kind || (/بحب|بكره|بفضل|مبحبش|بستعمل|عادتي/.test(body) ? 'pref' : 'note'), body);
    if (!r) return 'مش قادر أحفظ ده دلوقتي. جرّب تاني بعد شوية.';
    return r.dup ? ('ده محفوظ عندي بالفعل في مكتبتك: ' + r.text) : ('حفظته في مكتبتك (' + (LIB_LABEL[r.kind] || r.kind) + '): ' + r.text);
  }
  if (action === 'forget') {
    const q = text || ut.replace(/^\s*(تأكيد|تاكيد|confirm)\s*:?\s*/i, '').replace(/^\s*(امسح|احذف|الغي|شيل)\s*/i, '').trim();
    const n = await libForget(env, phone, q);
    return n ? ('مسحت ' + n + ' من مكتبتك.') : ('مفيش حاجة في مكتبتك عن «' + q.slice(0, 60) + '» عشان أمسحها.');
  }
  if (action === 'recur') {
    const rule = o.rule || arRecurRule(text || ut);
    const body = String(o.body || text || ut).replace(/^\s*كل\s+.*?(الساع(?:ه|ة)\s*\d{1,2}(?::\d{2})?\s*(?:الصبح|صباحا|بالليل|ليل|مساء|العصر|المغرب)?)/i, '').replace(/^\s*(فكرني|ذكرني|قولي|ابعتلي)\s*/i, '').replace(/^ب(?=ال)/, '').trim();
    if (!rule) return 'محتاج أعرف التكرار إمتى بالظبط. قولي مثلاً: «كل يوم الساعة 7 الصبح فكرني بالمذاكرة».';
    const rec = await rtaskAdd(env, phone, body || String(ut).slice(0, 200), rule);
    if (!rec) return 'مش قادر أسجل المهمة المتكررة دلوقتي. جرّب تاني بعد شوية.';
    return 'تمام، سجلت مهمة متكررة (' + ruleText(rule) + '): ' + rec.text + windowWarning(rec.next_at);
  }
  if (action === 'recurlist') {
    const rows = await rtaskList(env, phone, 20);
    if (!rows.length) return 'مفيش مهام متكررة مسجلة عندك.';
    return 'مهامك المتكررة (' + rows.length + '):\n' + rows.map((r, i) => { let rl = {}; try { rl = JSON.parse(r.rule || '{}'); } catch (e) {} return (i + 1) + '. ' + r.text + ' — ' + ruleText(rl); }).join('\n');
  }
  if (action === 'find') {
    const rows = await libFind(env, phone, text || ut, 10);
    if (!rows.length) return 'مفيش حاجة في مكتبتك عن كده.';
    return 'لقيت ده في مكتبتك:\n' + rows.map((r, i) => (i + 1) + '. ' + r.text).join('\n');
  }
  const rows = await libList(env, phone, o.kind || '', 60);
  if (!rows.length) return 'مكتبتك فاضية لسه. قولي «احفظ إن ...» وأنا أسجّلها على طول.';
  const groups = {};
  for (const r of rows) { (groups[r.kind] = groups[r.kind] || []).push(r.text); }
  const body = Object.keys(groups).map(k => '• ' + (LIB_LABEL[k] || k) + ':\n' + groups[k].slice(0, 12).map(t => '  - ' + String(t).slice(0, 160)).join('\n')).join('\n');
  return 'دي مكتبتك (' + rows.length + ' حاجة محفوظة):\n' + body;
}

// ---------- recurring tasks (rtask): survive redeploys, key changes and storage moves ----------
const CAIRO_OFF = 2 * 3600 * 1000;
function cairoParts(ms) { const d = new Date((ms == null ? Date.now() : ms) + CAIRO_OFF); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay() }; }
function nextDailyMs(hh, mm) {
  const c = cairoParts();
  let ms = Date.UTC(c.y, c.m, c.d, hh, mm, 0) - CAIRO_OFF;
  if (ms <= Date.now()) ms += 86400000;
  return ms;
}
function nextWeeklyMs(days, hh, mm) {
  const c = cairoParts();
  for (let i = 0; i < 8; i++) {
    const day = (c.wd + i) % 7;
    if (days.indexOf(day) < 0) continue;
    const ms = Date.UTC(c.y, c.m, c.d + i, hh, mm, 0) - CAIRO_OFF;
    if (ms > Date.now()) return ms;
  }
  return nextDailyMs(hh, mm);
}
function rtaskNext(rule) {
  const r = rule || {};
  const at = String(r.at || '09:00').split(':');
  const hh = Math.max(0, Math.min(23, parseInt(at[0], 10) || 0));
  const mm = Math.max(0, Math.min(59, parseInt(at[1], 10) || 0));
  if (r.kind === 'interval') { const e = Math.max(15, Math.min(1440, parseInt(r.every || '60', 10) || 60)); return Date.now() + e * 60000; }
  if (r.kind === 'weekly') { const days = Array.isArray(r.days) && r.days.length ? r.days : [0]; return nextWeeklyMs(days, hh, mm); }
  return nextDailyMs(hh, mm);
}
async function rtaskAdd(env, phone, text, rule) {
  if (!(await libReady(env))) return null;
  const clean = String(text || '').trim().slice(0, 500);
  if (!clean) return null;
  const id = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const next = rtaskNext(rule);
  const now = new Date().toISOString();
  try {
    await env.BOT_DB.prepare('INSERT INTO rtask (id,phone,text,rule,next_at,last_at,enabled,at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(id, String(phone), clean, JSON.stringify(rule || {}), next, null, 1, now, now).run();
    return { id, text: clean, rule, next_at: next };
  } catch (e) { return null; }
}
async function rtaskList(env, phone, limit) {
  if (!(await libReady(env))) return [];
  try {
    const r = await env.BOT_DB.prepare('SELECT id,text,rule,next_at,last_at,enabled FROM rtask WHERE phone=? AND enabled=1 ORDER BY next_at ASC LIMIT ?').bind(String(phone), Math.max(1, Math.min(50, parseInt(limit || '20', 10) || 20))).all();
    return (r && r.results) || [];
  } catch (e) { return []; }
}
async function rtaskDue(env, limit) {
  if (!(await libReady(env))) return [];
  try {
    const r = await env.BOT_DB.prepare('SELECT id,phone,text,rule,next_at FROM rtask WHERE enabled=1 AND next_at IS NOT NULL AND next_at<=? ORDER BY next_at ASC LIMIT ?').bind(Date.now(), Math.max(1, Math.min(20, parseInt(limit || '10', 10) || 10))).all();
    return (r && r.results) || [];
  } catch (e) { return []; }
}
async function rtaskBump(env, id, rule) {
  const next = rtaskNext(rule);
  try { await env.BOT_DB.prepare('UPDATE rtask SET last_at=?, next_at=?, updated_at=? WHERE id=?').bind(Date.now(), next, new Date().toISOString(), String(id)).run(); return next; } catch (e) { return null; }
}
function arRecurRule(text) {
  const t = arDigits(String(text || '')).replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
  if (!/كل/.test(t)) return null;
  const every = t.match(/كل\s+(نص|ربع)?\s*ساع(?:ه|ة)/);
  if (every) {
    const mins = /نص/.test(every[1] || '') ? 30 : (/ربع/.test(every[1] || '') ? 15 : 60);
    return { kind: 'interval', every: mins };
  }
  const dayMap = { 'احد': 0, 'جمعه': 5, 'سبت': 6, 'خميس': 4, 'اربع': 3, 'اتنين': 1, 'اثنين': 1, 'ثلاث': 2 };
  const hm = t.match(/الساع(?:ه|ة)\s*(\d{1,2})(?::(\d{2}))?\s*(الصبح|صباحا|الفجر|الظهر|بعد الضهر|العصر|المغرب|بالليل|ليل|مساء)?/);
  if (!hm) return null;
  let hh = parseInt(hm[1], 10);
  const mm = parseInt(hm[2] || '0', 10);
  const hint = hm[3] || '';
  if (hh <= 12 && /بالليل|ليل|مساء|العصر|المغرب|بعد الضهر|الظهر/.test(hint) && hh < 12) hh += 12;
  if (/الصبح|صباحا|الفجر/.test(hint) && hh === 12) hh = 0;
  const dayName = Object.keys(dayMap).find(k => t.indexOf(k) >= 0);
  const at = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  if (dayName) return { kind: 'weekly', days: [dayMap[dayName]], at };
  return { kind: 'daily', at };
}
function ruleText(rule) {
  const r = rule || {};
  if (r.kind === 'interval') return 'كل ' + (r.every || 60) + ' دقيقة';
  const days = ['الأحد', 'الاتنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const when = r.at || '09:00';
  if (r.kind === 'weekly') return 'كل ' + (days[(r.days || [0])[0]] || '') + ' الساعة ' + when;
  return 'كل يوم الساعة ' + when;
}
async function runRTasks(env) {
  let sent = 0;
  try {
    const due = await rtaskDue(env, 10);
    for (const r of due) {
      let rule = {};
      try { rule = JSON.parse(r.rule || '{}'); } catch (e) { rule = {}; }
      let res = null;
      try { res = await sendText(env, r.phone, '⏰ ' + String(r.text || '').slice(0, 500)); } catch (e) { res = { error: { message: 'send failed' } }; }
      if (res && res.error) {
        const why = (res.error && (res.error.code || res.error.message)) || 'error';
        await logSend(env, { kind: 'rtask_blocked', id: r.id, error: why });
        await noteDeliveryFail(env, r.phone, String(r.text || '').slice(0, 160), 'recurring task refused by WhatsApp: ' + String(why).slice(0, 60));
      } else { sent++; }
      await rtaskBump(env, r.id, rule);
    }
  } catch (e) {}
  return sent;
}

async function libExport(env) {
  const out = { build: BUILD, at: new Date().toISOString(), kv: [], lib: [], rtask: [] };
  if (!env || !env.BOT_DB) return out;
  try { const r = await env.BOT_DB.prepare('SELECT k,v,updated_at FROM kv').all(); out.kv = (r && r.results) || []; } catch (e) {}
  if (await libReady(env)) {
    try { const r = await env.BOT_DB.prepare('SELECT * FROM lib').all(); out.lib = (r && r.results) || []; } catch (e) {}
    try { const r = await env.BOT_DB.prepare('SELECT * FROM rtask').all(); out.rtask = (r && r.results) || []; } catch (e) {}
  }
  return out;
}

async function libRestore(env, dump) {
  if (!env || !env.BOT_DB || !dump) return { ok: false, error: 'no_dump_or_no_d1' };
  await libReady(env);
  let kv = 0, lib = 0, rtask = 0;
  for (const r of (dump.kv || [])) { if (r && r.k && r.v != null && await d1Put(env, r.k, r.v)) kv++; }
  for (const r of (dump.lib || [])) {
    if (!r || !r.id) continue;
    try { await env.BOT_DB.prepare('INSERT INTO lib (id,phone,kind,text,at,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET text=excluded.text, kind=excluded.kind, updated_at=excluded.updated_at').bind(r.id, String(r.phone || ''), String(r.kind || 'note'), String(r.text || ''), r.at || null, r.updated_at || null).run(); lib++; } catch (e) {}
  }
  for (const r of (dump.rtask || [])) {
    if (!r || !r.id) continue;
    try { await env.BOT_DB.prepare('INSERT INTO rtask (id,phone,text,rule,next_at,last_at,enabled,at,updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET text=excluded.text, rule=excluded.rule, next_at=excluded.next_at, enabled=excluded.enabled, updated_at=excluded.updated_at').bind(r.id, String(r.phone || ''), String(r.text || ''), String(r.rule || '{}'), r.next_at || null, r.last_at || null, r.enabled == null ? 1 : r.enabled, r.at || null, r.updated_at || null).run(); rtask++; } catch (e) {}
  }
  return { ok: true, kv, lib, rtask, at: new Date().toISOString() };
}

const BUILD = 'b202-pa1';
const KVSTAT = { list: 0, get: 0, put: 0, del: 0, since: Date.now() };
function kvStat(k) { try { KVSTAT[k] = (KVSTAT[k] || 0) + 1; } catch (e) {} }
function kvStatReset() { KVSTAT.list = 0; KVSTAT.get = 0; KVSTAT.put = 0; KVSTAT.del = 0; KVSTAT.since = Date.now(); }

function makeKV(raw, denv) {
  const cache = new Map();
  const dirty = new Set();
  const gone = new Set();
  const stCache = new Map();
  let logs = null, logsDirty = false;
  const today = () => new Date().toISOString().slice(0, 10);
  const parts = (k) => { const a = String(k).split(':'); return { kind: a[0], phone: a[1], id: a[2] }; };

  async function loadSt(phone) {
    if (stCache.has(phone)) return stCache.get(phone);
    let data = null;
    try { const r = await raw.get('st:' + phone); if (r) data = JSON.parse(r); } catch (e) {}
    if (!data) {
      data = { v: 1, profile: null, hist: [], docs: [], docRecs: {}, rules: [], seen: [], yt: [] };
      try {
        const [u, h, d, r] = await Promise.all([
          raw.get('user:' + phone), raw.get('hist:' + phone), raw.get('didx:' + phone), raw.get('rules:' + phone)
        ]);
        if (u) data.profile = JSON.parse(u);
        if (h) data.hist = JSON.parse(h);
        if (d) data.docs = JSON.parse(d);
        if (r) data.rules = JSON.parse(r);
      } catch (e) {}
    }
    const rec = { data, dirty: false };
    stCache.set(phone, rec);
    return rec;
  }

  async function loadLogs() {
    if (logs) return logs;
    // the log row lives in D1 now; KV only holds a legacy copy
    try { if (denv && denv.BOT_DB) { const d = await d1Get(denv, KVLOG_KEY); if (d) logs = JSON.parse(d); } } catch (e) {}
    if (!logs) { try { const r = await raw.get(KVLOG_KEY); logs = r ? JSON.parse(r) : null; } catch (e) { logs = null; } }
    if (!logs || logs.day !== today()) logs = { day: today(), used: 0, sends: [], events: [], brain: [] };
    if (!Array.isArray(logs.sends)) logs.sends = [];
    if (!Array.isArray(logs.events)) logs.events = [];
    if (!Array.isArray(logs.brain)) logs.brain = [];
    return logs;
  }

  function stGet(d, kind, id) {
    if (kind === 'user') return d.profile ? JSON.stringify(d.profile) : null;
    if (kind === 'hist') return d.hist && d.hist.length ? JSON.stringify(d.hist) : null;
    if (kind === 'didx') return d.docs && d.docs.length ? JSON.stringify(d.docs) : null;
    if (kind === 'doc') return d.docRecs && d.docRecs[id] ? JSON.stringify(d.docRecs[id]) : null;
    if (kind === 'rules') return d.rules && d.rules.length ? JSON.stringify(d.rules) : null;
    if (kind === 'seen') return (d.seen || []).includes(id) ? '1' : null;
    if (kind === 'ytdoc') return (d.yt || []).includes(id) ? '1' : null;
    return null;
  }

  function stPut(d, kind, id, v) {
    if (kind === 'user') d.profile = JSON.parse(String(v));
    else if (kind === 'hist') d.hist = JSON.parse(String(v));
    else if (kind === 'didx') d.docs = JSON.parse(String(v));
    else if (kind === 'doc') { d.docRecs = d.docRecs || {}; d.docRecs[id] = JSON.parse(String(v)); }
    else if (kind === 'rules') d.rules = JSON.parse(String(v));
    else if (kind === 'seen') { d.seen = d.seen || []; if (!d.seen.includes(id)) d.seen.push(id); d.seen = d.seen.slice(-200); }
    else if (kind === 'ytdoc') { d.yt = d.yt || []; if (!d.yt.includes(id)) d.yt.push(id); d.yt = d.yt.slice(-200); }
  }

  return {
    async get(k, opts) {
      const { kind, phone, id } = parts(k);
      if (kind === 'log' && (phone === 'sends' || phone === 'events' || phone === 'brain')) {
        const L = await loadLogs();
        const arr = phone === 'sends' ? L.sends : (phone === 'events' ? L.events : L.brain);
        return arr && arr.length ? JSON.stringify(arr) : null;
      }
      if (phone && ST_KINDS.includes(kind)) {
        const bucket = kind === 'seen' ? '__seen' : phone;
        const rec = await loadSt(bucket);
        const v = stGet(rec.data, kind, kind === 'seen' ? phone : id);
        if (v != null && opts && opts.type === 'json') { try { return JSON.parse(v); } catch (e) { return null; } }
        return v;
      }
      if (cache.has(k)) return cache.get(k);
      let v = null;
      if (denv && denv.BOT_DB) { v = await d1Get(denv, k); }
      if (v == null) { try { kvStat('get'); v = await raw.get(k, opts); } catch (e) { v = null; } }
      cache.set(k, v);
      return v;
    },
    async put(k, v, opts) {
      const { kind, phone, id } = parts(k);
      if (kind === 'log' && (phone === 'sends' || phone === 'events' || phone === 'brain')) {
        const L = await loadLogs();
        let arr = [];
        try { arr = JSON.parse(String(v)) || []; } catch (e) { arr = []; }
        if (phone === 'sends') L.sends = arr.slice(-14);
        else if (phone === 'events') L.events = arr.slice(-12);
        else L.brain = arr.slice(-6);
        logsDirty = true;
        return;
      }
      if (phone && ST_KINDS.includes(kind)) {
        const bucket = kind === 'seen' ? '__seen' : phone;
        const rec = await loadSt(bucket);
        try { stPut(rec.data, kind, kind === 'seen' ? phone : id, v); rec.dirty = true; } catch (e) {}
        return;
      }
      cache.set(k, String(v)); dirty.add(k); gone.delete(k);
    },
    async delete(k) {
      const { kind, phone, id } = parts(k);
      if (phone && ST_KINDS.includes(kind)) {
        const rec = await loadSt(phone);
        const d = rec.data;
        if (kind === 'doc') { if (d.docRecs) delete d.docRecs[id]; }
        else if (kind === 'seen') d.seen = (d.seen || []).filter(x => x !== id);
        else if (kind === 'ytdoc') d.yt = (d.yt || []).filter(x => x !== id);
        rec.dirty = true;
        return;
      }
      let cur = null;
      try { cur = cache.has(k) ? cache.get(k) : await raw.get(k); } catch (e) { cur = null; }
      if (cur == null) { cache.delete(k); dirty.delete(k); return; }
      cache.set(k, null); dirty.delete(k); gone.add(k);
    },
    async list(o) { try { kvStat('list'); return await raw.list(o); } catch (e) { return { keys: [], list_complete: true }; } },
    async flush() {
      try {
      const L = await loadLogs();
      let n = 0;
      const put = async (k, v) => {
        if (denv && denv.BOT_DB) { if (await d1Put(denv, k, v)) { n++; return; } }
        try { kvStat('put'); await raw.put(k, v); n++; } catch (e) {}
      };
      if (L.used < KV_HARD) {
        for (const [k, v] of cache) if (dirty.has(k)) await put(k, v);
        for (const k of gone) {
          if (denv && denv.BOT_DB) { if (await d1Del(denv, k)) { n++; continue; } }
          try { kvStat('del'); await raw.delete(k); n++; } catch (e) {}
        }
        for (const [, rec] of stCache) if (rec.dirty) await put('st:' + [...stCache.entries()].find(x => x[1] === rec)[0], JSON.stringify(rec.data));
      }
      if (logsDirty && L.used < KV_SOFT) { await put(KVLOG_KEY, JSON.stringify({ day: L.day, used: L.used + n + 1, sends: L.sends, events: L.events, brain: L.brain })); }
      const total = n;
      cache.clear(); dirty.clear(); gone.clear(); stCache.clear(); logs = null; logsDirty = false;
      return total;
      } catch (e) { return 0; }
    }
  };
}

async function withKV(env, fn) {
  if (!env || !env.BOT_KV) return fn(env);
  const kv = makeKV(env.BOT_KV, env);
  const e2 = Object.assign({}, env, { BOT_KV: kv });
  try { return await fn(e2); } finally { try { await kv.flush(); } catch (e) {} }
}


// keys live in KV (cfg:admin_key / cfg:monitor_key) so they can be rotated without a redeploy;
// the env vars are only a bootstrap fallback when KV has no value.
async function adminKeyOf(env) {
  try { if (env.BOT_DB) { const d = (await d1Get(env, 'cfg:admin_key')) || (await d1Get(env, 'cfg:adminkey')); if (d) return String(d); } } catch (e) {}
  try { const k = (await env.BOT_KV.get('cfg:admin_key')) || (await env.BOT_KV.get('cfg:adminkey')); if (k) return String(k); } catch (e) {}
  return String(env.CRON_SECRET || '');
}

async function tickKeyOf(env) {
  const keys = [];
  try { if (env.TICK_KEY) keys.push(String(env.TICK_KEY)); } catch (e) {}
  try { if (env.TICK_KEY_2) keys.push(String(env.TICK_KEY_2)); } catch (e) {}
  try { if (env.BOT_DB) { const d = await d1Get(env, 'cfg:tickkey'); if (d) keys.push(String(d)); } } catch (e) {}
  return keys;
}
// only /tick accepts this: it can run the scheduler, nothing else
async function tickOk(request, env) {
  try {
    const keys = await tickKeyOf(env);
    if (!keys.length) return false;
    const got = String(request.headers.get('x-tick-key') || '');
    if (!got) return false;
    return keys.some(k => k === got);
  } catch (e) { return false; }
}

async function monitorKeyOf(env) {
  try { if (env.BOT_DB) { const d = (await d1Get(env, 'cfg:monitor_key')) || (await d1Get(env, 'cfg:monitorkey')); if (d) return String(d); } } catch (e) {}
  try { const k = (await env.BOT_KV.get('cfg:monitor_key')) || (await env.BOT_KV.get('cfg:monitorkey')); if (k) return String(k); } catch (e) {}
  return String(env.MONITOR_TOKEN || '');
}

async function adminOk(request, env) {
  try {
    const h = String(request.headers.get('x-admin-key') || '');
    if (!h) return false;
    const k = await adminKeyOf(env);
    return !!k && h === k;
  } catch (e) { return false; }
}

async function monitorOk(request, env) {
  try {
    const h = String(request.headers.get('x-monitor-key') || '');
    if (!h) return false;
    const k = await monitorKeyOf(env);
    return !!k && h === k;
  } catch (e) { return false; }
}

async function logEvent(env, obj) {
  if (!env.BOT_KV) return;
  try {
    const raw = await env.BOT_KV.get('log:events');
    const arr = raw ? JSON.parse(raw) : [];
    arr.push(obj);
    await env.BOT_KV.put('log:events', JSON.stringify(arr.slice(-12)), { expirationTtl: 86400 });
  } catch (e) {}
}

async function handleUpdate(body, env) {
  try {
    const v0 = (((body || {}).entry || [])[0] || {}).changes || [];
    const val = (v0[0] || {}).value || {};
    await logEvent(env, {
      t: new Date().toISOString(),
      field: (v0[0] || {}).field,
      msgs: (val.messages || []).map(m => ({ from: m.from, type: m.type, id: m.id, text: (m.text && m.text.body) || '' })),
      statuses: (val.statuses || []).map(x => ({ id: x.id, status: x.status, errors: x.errors || null }))
    });
  } catch (e) {}
  for (const entry of (body && body.entry) || []) {
    for (const change of (entry.changes || [])) {
      const v = change.value || {};
      for (const m of (v.messages || [])) {
        try {
          if (m && m.id) {
            const already = await seenOnce(env, m.id);
            if (already) {
              await logEvent(env, { t: new Date().toISOString(), dup: m.id });
              continue;
            }
          }
          await handleMessage(env, String(m.from || ''), m, v.contacts);
        } catch (e) { await logSend(env, { kind: 'update_err', err: String((e && e.message) || e).slice(0, 200), stack: String((e && e.stack) || '').slice(0, 300) }); }
      }
    }
  }
}

async function handleMessage(env, from, m, contacts) {
  try {
    await handleMessageInner(env, from, m, contacts);
  } catch (e) {
    await logSend(env, { kind: 'handle_err', from: String(from || ''), err: String(e && e.message || e).slice(0, 220), stack: String((e && e.stack) || '').slice(0, 400) });
    try { await sendLongText(env, from, 'حصلت مشكلة عندي في الرد ده، جرّب تاني.'); } catch (e2) {}
  }
}

async function handleMessageInner(env, from, m, contacts) {
  if (!from) return;
  if (m && m.id) markRead(env, m.id).catch(() => {});
  try { if (env.BOT_KV) await env.BOT_KV.delete('nudge:' + from); } catch (e) {}
  const type = m.type;
  let userText = '';
  let paImage = null;
  const parts = [];

  if (type === 'text') userText = (m.text && m.text.body) || '';
  else if (type === 'image') {
    userText = (m.image && m.image.caption) || 'بص على الصورة دي وقولي إيه اللي فيها، ولو فيها كلام أو تفاصيل مهمة اقراها واشرحها.';
    const dl = await downloadMedia(env, m.image && m.image.id);
    if (dl) {
      if (dl.bytes && dl.bytes.byteLength <= PA_MAX_IMAGE_BYTES) paImage = 'data:' + dl.mime + ';base64,' + dl.b64;
      if (env.GEMINI_KEY) parts.push({ inline_data: { mime_type: dl.mime, data: dl.b64 } });
      else userText += '\n[وصلت صورة]';
    }
  } else if (type === 'audio' || type === 'voice') {
    const id = (m.audio && m.audio.id) || (m.voice && m.voice.id);
    const dl = await downloadMedia(env, id);
    if (dl && dl.bytes.byteLength < 18 * 1024 * 1024) {
      parts.push({ inline_data: { mime_type: dl.mime, data: dl.b64 } });
      let tr = '';
      try {
        tr = String(await gemini(env, [{ role: 'user', parts: [{ inline_data: { mime_type: dl.mime, data: dl.b64 } }, { text: 'فرّغ الرسالة الصوتية دي لنص مكتوب بالمصري زي ما اتقالت بالظبط، من غير أي تعليق. النص بس.' }] }], 'إنت بتفرّغ رسايل صوتية لنص.', false, { maxTokens: 600, thinking: 0 }) || '').trim();
      } catch (e) {}
      if (tr && tr.length > 1) userText = tr;
      else userText = userText || 'دي رسالة صوتية من المستخدم. اسمعها كويس وردّ على اللي بيقوله بالظبط.';
    } else {
      await sendText(env, from, 'وصلتني رسالة صوتية ومقدرتش أحمّلها. ابعتها تاني أو اكتبلي اللي فيها.');
      return;
    }
  } else if (type === 'video') {
    const dl = await downloadMedia(env, m.video && m.video.id);
    if (dl && env.GEMINI_KEY && dl.bytes.byteLength < 18 * 1024 * 1024) {
      parts.push({ inline_data: { mime_type: dl.mime, data: dl.b64 } });
      userText = (m.video && m.video.caption) || 'شوف الفيديو ده وقولي رأيك فيه.';
    } else userText = (m.video && m.video.caption) || 'وصلني فيديو.';
  } else if (type === 'document') {
    userText = (m.document && m.document.caption) || 'وصلني ملف.';
    const dl = await downloadMedia(env, m.document && m.document.id);
    if (dl && env.GEMINI_KEY && /pdf/.test(dl.mime)) parts.push({ inline_data: { mime_type: 'application/pdf', data: dl.b64 } });
  } else if (m.button || m.interactive) {
    userText = (m.button && m.button.text) || (m.interactive && m.interactive.button_reply && m.interactive.button_reply.title) || '';
  } else if (type === 'reaction' || type === 'sticker') {
    return;
  } else userText = '';

  if (!userText && !parts.length) return;

  const profile = await getProfile(env, from, contacts);
  const history = await getHistory(env, from);

  // ---- personal agent (owner only): the logic from ahmed-agent-raw.js ----
  if (String(from) === paOwner(env)) {
    try {
      const pa = await paHandle(env, from, m, userText, paImage);
      if (pa && pa.handled) {
        await remember(env, from, userText || '[وسائط]', pa.reply || '');
        await logSend(env, { kind: 'pa_reply', to: String(from), len: String(pa.reply || '').length, image: !!paImage });
        return;
      }
    } catch (e) {
      await logSend(env, { kind: 'pa_fail', err: String((e && e.message) || e).slice(0, 160) });
    }
  }

  // ---- task manager first: task-domain messages are answered from the stored rows ----
  let tmLate = '';
  try {
    const tm = await taskManager(env, from, profile, userText, parts, m, history);
    if (tm && tm.late && !tm.text) tmLate = tm.late;
    if (tm && tm.text) {
      await sendLongText(env, from, tm.text);
      await remember(env, from, userText || '[وسائط]', tm.text);
      await logSend(env, { kind: 'tm_reply', to: String(from), len: tm.text.length });
      return;
    }
  } catch (e) {
    await logSend(env, { kind: 'tm_error', err: String((e && e.message) || e).slice(0, 120) });
  }

  // no forced routing: the model decides from intent, including when a link arrives
  let forced = null;
  const plan = forced ? { tool: forced.tool, input: forced.input, answer: forced.answer || '', say: '' } : await decide(env, profile, history, userText, parts);
  if (tmLate && plan && typeof plan.answer === 'string') plan.answer = tmLate + '\n\n' + plan.answer;
  await logSend(env, { kind: 'plan', from: String(from), tool: (plan && plan.tool) || 'none', len: String((plan && plan.answer) || '').length, forced: !!forced, input: String((plan && plan.input) || '').slice(0, 120), text: String((plan && plan.answer) || '').slice(0, 160) });

  if (plan.reaction && Math.random() < 0.35) react(env, from, m.id, plan.reaction).catch(() => {});
  // one inbound -> one bubble: the separate 'say' line is gone for good

  let answer = plan.answer || '';
  if (typeof answer !== 'string') answer = answer ? JSON.stringify(answer) : '';
  if (!/^\s*\{/.test(answer) && /(^|\n)\s*tool\s*:/i.test(answer) && /(^|\n)\s*answer\s*:/i.test(answer)) {
    await logSend(env, { kind: 'blocked_raw', text: String(answer).slice(0, 140) });
    const t2 = ((answer.match(/(^|\n)\s*tool\s*:\s*([a-z_]+)/i) || [])[2] || 'none').toLowerCase();
    const inp2 = ((answer.match(/(^|\n)\s*input\s*:\s*(.+)/i) || [])[2] || '').trim();
    const ans2 = ((answer.match(/(^|\n)\s*answer\s*:\s*(.+)/i) || [])[2] || '').trim();
    plan.tool = t2;
    plan.input = inp2;
    answer = ans2 || 'معلش، مخدتش بالي من طلبك كويس. قولي تاني بالراحة؟';
  }
  if (/^\s*\{\s*"tool"\s*:/.test(answer)) {
    await logSend(env, { kind: 'raw_plan_leak', text: answer.slice(0, 120) });
    const salvaged = safeJson(answer);
    answer = (salvaged && typeof salvaged.answer === 'string') ? salvaged.answer : 'معلش، مخدتش بالي من طلبك كويس. قولي تاني بالراحة؟';
    if (salvaged && salvaged.tool === 'learn' && salvaged.input) {
      try {
        const saved = await addRule(env, from, salvaged.input);
        if (saved) answer = 'تمام، حفظتها عندي وهطبقها من غير ما أسألك: ' + (saved.text || '');
      } catch (e) {}
    }
  }
  // a YouTube link always goes through the real video path, but only a link he asked us
  // to LEARN from is written to his library; a casual link just gets a short honest comment
  const ytLink = (String(userText || '').match(/https?:\/\/[^\s]*(?:youtube\.com|youtu\.be)[^\s]*/i) || [])[0];
  if (ytLink) {
    const pt = String(plan.tool || 'none');
    const wantsLearn = learnIntent(userText);
    if (pt === 'learn' || (['none', 'youtube', 'video', ''].includes(pt) && wantsLearn)) {
      plan.tool = 'learn';
      plan.input = ytLink;
    } else if (['none', 'youtube', 'video', ''].includes(pt)) {
      plan.tool = 'video';
      plan.input = ytLink;
    }
  }
  const wantsSite = /(موقع|صفحة|ويب ?سايت|لاندنج|landing|html|css|جافاسكريبت|javascript)/i.test(String(userText || ''))
    && /(اعمل|أعمل|ابني|أبني|سوي|سوّي|صمم|عايز|عاوز|محتاج|build|make|create|design)/i.test(String(userText || ''));
  if (wantsSite && ['none', 'video', 'youtube', ''].includes(String(plan.tool || 'none'))) { plan.tool = 'site'; plan.input = String(userText || '').slice(0, 900); }
  const wantsLibList = /(مكتبتي|المكتبه|المكتبة|اللي فاكره عني|اللي انت عارفه عني|اللي انت فاكره عني|ذاكرتك عني|قولي كل حاجه عني|قولي كل حاجة عني|ايه اللي محفوظ عني)/i.test(String(userText || ''));
  if (wantsLibList && ['none', '', 'lib'].indexOf(String(plan.tool || 'none')) >= 0) { plan.tool = 'lib'; plan.input = JSON.stringify({ action: 'list' }); }
  const wantsLibSave = /(احفظ|افتكر|سجل|خلي بالك)\s+(اني|إني|انه|أنه|ان|إن)/i.test(String(userText || ''));
  if (wantsLibSave && ['none', '', 'lib'].indexOf(String(plan.tool || 'none')) >= 0) { plan.tool = 'lib'; plan.input = JSON.stringify({ action: 'add', text: String(userText || '').replace(/^\s*(احفظ|افتكر|سجل|خلي بالك)\s+(اني|إني|انه|أنه|ان|إن)\s*/i, '').slice(0, 400) }); }
  const wantsLibFind = /(فاكره|فاكرة|فاكر حاجة|انت فاكر|عارف عني حاجة|هات من مكتبتي|هاتلي من مكتبتي)/i.test(String(userText || ''));
  if (wantsLibFind && ['none', '', 'lib'].indexOf(String(plan.tool || 'none')) >= 0) { plan.tool = 'lib'; plan.input = JSON.stringify({ action: 'find', text: String(userText || '').slice(0, 200) }); }
  const wantsDestructive = /(امسح|احذف|أحذف|الغي|ألغي|إلغي|الغاء|إلغاء|انشر|أنشر|ابعت ايميل|أبعت ايميل|ارسل ايميل|send email|delete|remove|unwatch|publish)/i.test(String(userText || ''));
  const isConfirm = /(تأكيد|تاكيد|confirm)/i.test(String(userText || ''));
  const wantsRecurList = /(مهامي المتكرره|مهامي المتكررة|المهام المتكرره|المهام المتكررة|مواعيدي المتكرره|مواعيدي المتكررة)/i.test(String(userText || ''));
  if (wantsRecurList && ['none', '', 'lib'].indexOf(String(plan.tool || 'none')) >= 0) { plan.tool = 'lib'; plan.input = JSON.stringify({ action: 'recurlist' }); }
  const recurRule = arRecurRule(userText);
  const wantsRecur = !!recurRule && /(فكرني|ذكرني|قولي|ابعتلي|عايز|عاوز|محتاج)/i.test(String(userText || ''));
  if (wantsRecur && ['none', '', 'lib'].indexOf(String(plan.tool || 'none')) >= 0) {
    plan.tool = 'lib';
    plan.input = JSON.stringify({ action: 'recur', rule: recurRule, body: String(userText || '') });
  }
  const wantsLibForget = isConfirm && /(امسح|احذف|الغي|شيل)/i.test(String(userText || ''));
  if (wantsLibForget && ['none', '', 'lib'].indexOf(String(plan.tool || 'none')) >= 0) { plan.tool = 'lib'; plan.input = JSON.stringify({ action: 'forget', text: String(userText || '').replace(/^\s*(تأكيد|تاكيد|confirm)\s*:?\s*/i, '').replace(/^\s*(امسح|احذف|الغي|شيل)\s*/i, '') }); }
  if (wantsDestructive && !isConfirm) {
    await logSend(env, { kind: 'confirm_asked', text: String(userText).slice(0, 90) });
    await sendText(env, from, 'العملية دي بتغيّر حاجة أو بتنشر، فمش هعملها من غير تأكيد منك. اكتب "تأكيد:" وأنا أنفّذها فورًا.');
    await remember(env, from, userText, '[بانتظار تأكيد]');
    return;
  }
  // b200-tm1: this bot is a task manager. The old tool set (site, learn, search,
  // image, youtube, mail, tickets, watch) stays in the file for the archive but is off.
  plan.tool = 'none';
  plan.voice = 'no';
  let usedLinks = [];
  const tool = plan.tool || 'none';
  const input = plan.input || '';

  try {
    if (tool === 'search' && (input || userText)) {
      const results = await webSearch(input || userText, env);
      if (results.length) {
        answer = await compose(env, `سؤال المستخدم: ${userText}\n\nنتايج البحث:\n${results.map((r, i) => `${i + 1}. ${r.title} — ${r.url}\n${r.snippet}`).join('\n')}\n\nاكتب رد مختصر بالمصري على أساس النتايج دي.`);
      } else {
        answer = answer || 'مش لاقي نتايج بحث واضحة.';
      }
    } else if (tool === 'image' && input) {
      const img = await generateImage(env, input);
      if (img) {
        const mediaId = await uploadMedia(env, img.bytes, img.mime, 'image');
        if (mediaId) {
          const cap = (typeof answer === 'string' && answer.trim()) ? answer.trim() : ('صورة: ' + String(input || '').slice(0, 200));
          await sendImage(env, from, mediaId, cap);
          await remember(env, from, userText, '[صورة] ' + cap);
          if (plan.remember) await addFact(env, from, plan.remember);
          return;
        }
      }
      answer = answer || 'مش قادر أولّد الصورة دلوقتي.';
    } else if (tool === 'site') {
      const built = await buildSite(env, input || userText, from);
      if (built && built.ok) {
        answer = 'جاهز يا أحمد ✅\n' + SITE_BASE + '/s/' + built.id + '\nافتحه وجربه على الموبايل والكمبيوتر، ولو عايز أي تعديل قولي وأنا أعدله.';
        await logSend(env, { kind: 'site_ok', id: built.id, bytes: built.bytes, theme: built.theme });
      } else if (built && built.id) {
        answer = 'بنيت الصفحة بس لسه فيها حاجات ناقصة (' + (built.fails || []).join(', ') + ').\n' + SITE_BASE + '/s/' + built.id + '\nقولي أصلحها إزاي وأنا أكمّلها.';
        await logSend(env, { kind: 'site_partial', id: built.id, fails: (built.fails || []).join(',') });
      } else {
        answer = 'حاولت أبني الصفحة ومقدرتش أكمّلها (' + ((built && built.err) || 'مش عارف السبب') + ')، ومش هديك كود ناقص. جرّب تقولي الطلب تاني بجملة أبسط.';
        await logSend(env, { kind: 'site_fail', err: (built && built.err) || '' });
      }
    } else if (tool === 'learn' && input && /youtu/i.test(String(input))) {
      const yt = await youtubeInfo(input, env, userText || 'اتعلم من الفيديو ده');
      if (yt && yt.summary && yt.summary.length > 120) {
        const clean = stripPreamble(yt.summary);
        const vid = (String(input).match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/) || [])[1] || String(input).slice(0, 40);
        const seenKey = 'ytdoc:' + from + ':' + vid;
        let already = false;
        try { already = !!(await env.BOT_KV.get(seenKey)); } catch (e) {}
        if (!already) {
          try {
            await addDoc(env, from, { title: String(yt.title || input).slice(0, 140), source: String(input).slice(0, 300), how: yt.source || 'video', summary: String(clean).slice(0, 1500), tags: '', points: [], code: '', at: new Date().toISOString() });
            await env.BOT_KV.put(seenKey, '1');
          } catch (e) {}
        }
        answer = (already ? 'الفيديو ده متعلم منه عندي قبل كده، مش هسجله تاني.\n\n' : '')
          + 'ده اللي فهمته من الفيديو:\n\n' + String(clean).slice(0, 1600)
          + (already ? '' : '\n\nحفظته في مكتبتك، واسألني عنه في أي وقت.');
        await logSend(env, { kind: already ? 'learn_dupe' : 'learn_ok', via: yt.source || '', chars: String(clean).length });
      } else {
        answer = 'حاولت أفتح الفيديو ده وأسمعه ومقدرتش أوصل لمحتواه. مش هقولك إني اتعلمت حاجة محصلتش. ابعتلي النص أو ملف الترجمة وأنا أتعلم منه فعلاً.';
        await logSend(env, { kind: 'learn_fail', reason: (yt && yt.reason) || 'no_content' });
      }
    } else if (tool === 'learn' && input) {
      const isLink = /^https?:\/\//i.test(String(input).trim());
      if (!isLink && String(input).length < 400) {
        const saved = await addRule(env, from, input);
        answer = !saved
          ? 'القاعدة دي محفوظة عندي أصلاً وهطبقها زي ما هي.'
          : (saved.replaced
            ? 'تمام، صلّحتها عندي. القاعدة القديمة كانت: ' + saved.replaced + '\nوبقت: ' + saved.text
            : 'تمام، حفظتها عندي للأبد وهطبقها من غير ما أسألك: ' + saved.text);
      } else {
        // learning from material: a link, or a long text he pasted
        let material = '';
        let title = '';
        let how = '';
        const link = (String(input).match(/https?:\/\/[^\s]+/) || [])[0] || '';
        if (link && /youtu/.test(link)) {
          const yt = await youtubeInfo(link, env, 'استخرج كل المعلومات والأفكار والخطوات العملية من الفيديو');
          material = yt.summary || '';
          title = yt.title || link;
          how = 'youtube';
        } else if (link) {
          const page = await readPage(link);
          material = page || '';
          title = link;
          how = 'page';
        } else {
          material = String(input);
          title = 'نص بعته المستخدم';
          how = 'text';
        }
        if (!material || material.length < 80) {
          answer = 'حاولت أقرا المحتوى ده ومقدرتش أوصله كامل، فمش هقولك إني اتعلمت منه. ابعتلي النص أو الملف نفسه وأنا أتعلم منه فعلاً.';
          await logSend(env, { kind: 'learn_fail', how, len: (material || '').length });
        } else {
          const card = await compose(env, 'ده محتوى عايز أتعلم منه وأستخدمه بعدين:\n\n' + material.slice(0, 12000) + '\n\nاكتب JSON فيه: summary (ملخص مركز 800 حرف max بالمصري), tags (كلمات مفتاحية مفصولة بمسافات، ولازم تحط فيها: المصطلح العربي + المصطلح الإنجليزي + النطق المصري الشائع زي لوب فنكشن ديبيندنسي، عشان البحث يلاقي المادة بأي طريقة يكتب بيها), points (array من أهم 5-8 أفكار/خطوات عملية بالنص), code (أي كود أو أوامر مهمة موجودة، أو نص فاضي).');
          let parsed = safeJson(card) || {};
          const doc = {
            title: String(title).slice(0, 120),
            source: link || '',
            how,
            summary: String(parsed.summary || material).slice(0, 1500),
            tags: String(parsed.tags || '').slice(0, 200),
            points: Array.isArray(parsed.points) ? parsed.points.slice(0, 8) : [],
            code: String(parsed.code || '').slice(0, 3000),
            at: new Date().toISOString()
          };
          await addDoc(env, from, doc);
          answer = 'اتعلمت من «' + doc.title + '» وحفظت أهم اللي فيه:\n' + doc.summary + (doc.points.length ? '\n\nأهم النقاط:\n' + doc.points.map((x, i) => (i + 1) + '. ' + x).join('\n') : '') + '\n\nهستخدمه بعد كده لما تحتاجه.';
        }
      }
    } else if (tool === 'ytsearch' && input) {
      const ys = await youtubeSearch(input, 4);
      if (ys.results && ys.results.length) {
        usedLinks = ys.results.map(r => r.url);
        const lines = ys.results.map((r, i) => (i + 1) + '. ' + r.title + (r.channel ? ' — ' + r.channel : '') + (r.dur ? ' (' + r.dur + ')' : '') + '\n' + r.url).join('\n');
        answer = await compose(env, 'المستخدم طلب: ' + userText + '\n\nنتايج بحث يوتيوب الحقيقية:\n' + lines + '\n\nاكتب رد قصير بالمصري: قول إن دي أفضل النتايج اللي لقيتها، واذكر اللينكات زي ما هي بالحرف من النتايج، وكلمة قصيرة عن كل واحد. ممنوع تخترع أي لينك مش موجود فوق.');
      } else {
        answer = 'دورت في يوتيوب على "' + input + '" ومش لاقي نتايج واضحة. جرّب تقولي كلمات تانية.';
        await logSend(env, { kind: 'ytsearch_empty', q: String(input).slice(0, 80), err: ys.error || '' });
      }
    } else if (tool === 'video' && input) {
      const v = await watchVideo(input, env, userText);
      if (v.ok) {
        answer = v.summary;
      } else {
        answer = 'حاولت أفتح الفيديو ده ومقدرتش (' + (v.reason || 'مش متاح') + '). ابعتلي الفيديو نفسه هنا وأنا أتفرج عليه وألخصهولك.';
        await logSend(env, { kind: 'video_fail', url: String(input).slice(0, 120), reason: String(v.reason || '').slice(0, 120) });
      }
    } else if (tool === 'youtube' && input) {
      const yt = await youtubeInfo(input, env, userText);
      answer = yt.summary || `مش قادر أوصل لمحتوى الفيديو (${yt.title || input}). ابعتلي نص أو وصف اللي فيه وأنا ألخصه.`;
    } else if (tool === 'mail') {
      let q = String(input || '').trim();
      if (!q || /[\u0600-\u06FF]/.test(q) || q.length > 90) {
        const made = await compose(env, 'حوّل الطلب ده لاستعلام بحث Gmail قصير بالإنجليزي وبس، من غير أي شرح ولا علامات تنصيص. مثال: from:bank newer_than:7d أو in:inbox is:unread. الطلب: "' + String(userText || '').slice(0, 300) + '"');
        q = String(made || '').trim().split('\n')[0].replace(/["'`]/g, '').slice(0, 120);
      }
      if (!q) q = 'in:inbox';
      const mr = await gmailList(env, 8, q);
      if (!mr.ok) {
        answer = 'حاولت أوصل للميل ومقدرتش (' + (mr.error || 'مش عارف السبب') + '). مش هقولك إني قريت حاجة.';
        await logSend(env, { kind: 'mail_read_fail', q, err: String(mr.error || '').slice(0, 120) });
      } else if (!mr.messages.length) {
        answer = 'دورت في الميل (' + q + ') ومفيش رسايل مطابقة.';
        await logSend(env, { kind: 'mail_read_empty', q });
      } else {
        const lines = mr.messages.map((x, i) => (i + 1) + '. من: ' + x.from + ' | الموضوع: ' + x.subject + ' | ' + x.date + (x.unread ? ' | جديد' : '') + '\n' + x.snippet).join('\n');
        answer = await compose(env, 'المستخدم سأل: ' + String(userText || '').slice(0, 400) + '\n\nدي رسايل حقيقية من ميله (Gmail) دلوقتي:\n' + lines + '\n\nاكتب رد بالمصري قصير ومفيد على سؤاله: أهم اللي في الرسايل دي، واذكر المرسل والموضوع. ممنوع تضيّف أي معلومة أو اسم أو ميعاد مش موجود فوق، وممنوع تخترع إيميلات.');
        await logSend(env, { kind: 'mail_read_ok', q, n: mr.messages.length });
      }
    } else if (tool === 'maildraft') {
      const d = safeJson(input) || {};
      const to = String(d.to || '').trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
        answer = 'محتاج إيميل الشخص اللي هبعتله بالظبط، عشان مش هبعت لحد غلط.';
      } else {
        const draft = { to, subject: String(d.subject || '').slice(0, 200), body: String(d.body || '').slice(0, 20000), at: new Date().toISOString() };
        await env.BOT_KV.put('draft:' + from, JSON.stringify(draft), { expirationTtl: 60 * 60 * 6 });
        answer = String(answer || '').trim() || ('دي المسودة:\n\nلـ: ' + draft.to + '\nالموضوع: ' + draft.subject + '\n\n' + draft.body + '\n\nأبعتها كده؟');
        if (!/أبعته|ابعتها|أبعت|ابعت/.test(answer)) answer += '\n\nأبعتها كده؟';
        await logSend(env, { kind: 'mail_draft', to: draft.to });
      }
    } else if (tool === 'mailsend') {
      const draftRaw = await env.BOT_KV.get('draft:' + from);
      const confirmed = /(ابعت|ابعتها|ابعته|بعتّها|بعت\s|send it|ok send|تمام ابعت|أيوه ابعت|ايوه ابعت|يلا ابعت)/i.test(String(userText || ''));
      if (!draftRaw) {
        answer = 'مفيش مسودة محفوظة عندي. قولي لمين وعايز تقول إيه وأنا أكتبهالك الأول.';
      } else if (!confirmed) {
        answer = 'لسه محتاج تأكيدك على المسودة. قولي "ابعت" وأنا أبعت.';
      } else {
        let d = {};
        try { d = JSON.parse(draftRaw); } catch (e) {}
        if (!d.to) {
          answer = 'المسودة مش كاملة، اكتبهالي تاني.';
        } else {
          const sr = await gmailSend(env, d.to, d.subject, d.body);
          if (sr.ok) {
            await env.BOT_KV.delete('draft:' + from);
            answer = 'اتبعتت لـ ' + d.to + ' ✅';
            await logSend(env, { kind: 'mail_sent', to: d.to, id: sr.id });
          } else {
            answer = 'حاولت أبعت ومقدرتش (' + (sr.error || 'مش عارف السبب') + '). مش هقولك إنها اتبعتت.';
            await logSend(env, { kind: 'mail_send_fail', to: d.to, err: String(sr.error || '').slice(0, 120) });
          }
        }
      }
    } else if (tool === 'tickets') {
      const q1 = String(input || userText || '').slice(0, 140);
      const rs = await webSearch(q1 + ' حجز تذاكر', env);
      const rs2 = rs.length < 3 ? await webSearch(q1 + ' booking tickets', env) : [];
      const all = rs.concat(rs2).slice(0, 6);
      if (!all.length) {
        answer = 'دورت على "' + q1 + '" ومش لاقي خيارات حقيقية أقدر أضمنها. قولي المكان أو الفعالية بالظبط وأنا أدور تاني.';
        await logSend(env, { kind: 'tickets_empty', q: q1 });
      } else {
        usedLinks = all.map(r => r.url);
        const lines = all.map((r, i) => (i + 1) + '. ' + r.title + '\n' + r.url + '\n' + r.snippet).join('\n');
        answer = await compose(env, 'المستخدم عايز يحجز: ' + q1 + '\n\nدي نتايج بحث حقيقية عن الحجز:\n' + lines + '\n\nاكتب رد بالمصري: رتّب أفضل الخيارات اللي فوق (المكان، الموعد، السعر لو مكتوب، واللينك بالحرف). قول إنك جهزتله الخيارات وإن الحجز والدفع هما اللي بيكملوا على اللينك، وممنوع تقول إنك حجزت أو دفعت. ممنوع تخترع لينك أو سعر مش موجود فوق.');
        await logSend(env, { kind: 'tickets_ok', q: q1, n: all.length });
      }
    } else if (tool === 'lib') {
      answer = await libTool(env, from, input, userText);
    } else if (tool === 'watch') {
      const w = safeJson(input) || {};
      const rec = await addWatch(env, from, w.url || String(input || '').trim(), w.label || '', w.every || '15');
      answer = rec
        ? 'تمام، هراقب الصفحة دي كل ' + rec.every + ' دقيقة وأول ما يتغير فيها حاجة هبعتلك على طول:\n' + rec.label + '\n' + rec.url
        : 'محتاج لينك صفحة صحيح عشان أراقبها.';
    } else if (tool === 'pdf') {
      const ok = await sendPdf(env, from, answer || 'ملف من سند', input || answer);
      if (ok) {
        await remember(env, from, userText, '[ملف PDF] ' + (answer || ''));
        if (plan.remember) await addFact(env, from, plan.remember);
        return;
      }
      answer = (answer ? answer + '\n' : '') + 'مش قادر أعمل ملف PDF دلوقتي.';
    } else if (tool === 'remind' && (input || userText)) {
      let when = resolveWhen(input, userText);
      if (!isNaN(when) && when < Date.now() - 60000) {
        const rel = parseArabicWhen(userText);
        if (!isNaN(rel)) when = rel;
      }
      if (!isNaN(when) && when > Date.now() - 60000) {
        await addReminder(env, from, when, answer || 'تذكير');
        try {
          await env.BOT_KV.put('nudge:' + from, JSON.stringify({
            text: answer || 'تذكير', at: when, nextAt: when + 45 * 60000, count: 0
          }), { expirationTtl: 60 * 60 * 24 * 3 });
        } catch (e) {}
        answer = (plan.say || `تمام يا ${profile.name || ''}، هفكرك: ${answer}`) + windowWarning(when);
      } else {
        answer = 'مش فهمت الوقت بالظبط. قولي مثلاً: فكرني بكرة الساعة ٧ بالليل.';
      }
    }
  } catch (e) {
    await logSend(env, { kind: 'tool_err', tool, err: String(e && e.message || e).slice(0, 160) });
    if (answer === '__QUIET__') { await logSend(env, { kind: 'quiet' }); return; }
    if (tool === 'learn') answer = 'حاولت أفتح المحتوى ده وأتعلم منه ومقدرتش أكمّل. مش هقولك إني اتعلمت حاجة محصلتش. ابعتلي النص أو الملف نفسه وأنا أتعلم منه فعلاً.';
    else if (tool === 'youtube' || tool === 'video') answer = 'حاولت أوصل لمحتوى الفيديو ده ومقدرتش أسمعه كامل، فمش هحكي لك عنه من غير ما أسمعه. ابعتلي النص أو ملف الترجمة وأنا ألخصه.';
    else if (!answer) answer = 'حصلت مشكلة عندي في الطلب ده. جرّب تاني.';
  }

  if (typeof answer !== 'string') answer = answer ? JSON.stringify(answer) : '';
  if (!answer) answer = 'تمام.';
  await logSend(env, { kind: 'reply', to: String(from), tool, text: String(answer).slice(0, 400) });
  // never let an invented link through: only links from this turn's tool results
  // (or from the user's own message) may appear in the reply
  const userLinks = (String(userText).match(/https?:\/\/[^\s]+/g) || []);
  const normUrl = (u) => String(u).toLowerCase()
    .replace(/^https?:\/\//, '').replace(/^www\./, '')
    .replace(/[?#].*$/, '').replace(/[),.]+$/, '').replace(/\/+$/, '');
  const allowed = new Set([...usedLinks, ...userLinks].map(normUrl));
  const found = answer.match(/https?:\/\/[^\s)\]]+/g) || [];
  const invented = found.filter(u => !allowed.has(normUrl(u)));
  if (invented.length) {
    await logSend(env, { kind: 'link_blocked', urls: invented.map(u => String(u).slice(0, 90)) });
    for (const u of invented) answer = answer.split(u).join('');
    answer = answer.replace(/\n{3,}/g, '\n\n').trim();
    if (!answer) answer = 'مش لاقي لينك متأكد منه. تحب أدور تاني بكلمات تانية؟';
  }

  try {
  } catch (e) {}

  if (plan.voice === 'yes') {
    try {
      const vn = await voiceOrAudio(env, answer);
      if (!vn) throw new Error('no voice produced');
      const mid = await uploadMedia(env, vn.bytes.buffer, vn.mime, 'audio');
      if (mid) {
        const r = await sendAudio(env, from, mid, vn.isVoice);
        if (r && r.messages) {
          await remember(env, from, userText || '[وسائط]', '[رسالة صوتية] ' + answer.slice(0, 200));
          if (plan.remember) await addFact(env, from, plan.remember);
          return;
        }
        await logSend(env, { kind: 'voice_send_error', error: r && r.error });
      }
    } catch (e) {
      await logSend(env, { kind: 'voice_ogg_fail', why: String(e && e.message || e).slice(0, 120) });
    }
    try {
      const t = await ttsMp3(answer);
      if (t && t.bytes) {
        const mid = await uploadMedia(env, t.bytes.buffer, t.mime, 'audio');
        if (mid) {
          await sendAudio(env, from, mid, false);
          await remember(env, from, userText || '[وسائط]', '[رسالة صوتية] ' + answer.slice(0, 200));
          if (plan.remember) await addFact(env, from, plan.remember);
          return;
        }
      }
    } catch (e) {}
  }
  if (plan.say && String(plan.say).trim() === String(answer).trim()) {
    await remember(env, from, userText || '[وسائط]', answer);
    if (plan.remember) await addFact(env, from, plan.remember);
    return;
  }
  await sendLongText(env, from, answer);
  await remember(env, from, userText || '[وسائط]', answer);
  if (plan.remember) await addFact(env, from, plan.remember);
}



// ---------- model ----------

// ================= TASK MANAGER CORE (b200-tm1) =================
// سند is a task manager now: tasks, reminders of any horizon, recurring tasks,
// completion and a timestamped history. Everything the user asks is answered from
// these rows, never from a model guess.
const TM_OFF = 2 * 3600 * 1000;
const AR_DAY = ['الأحد', 'الاتنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const AR_MONTH = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function tmCairo(ms) { return new Date((ms == null ? Date.now() : ms) + TM_OFF); }
function tmDayStart(ms) {
  const d = tmCairo(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - TM_OFF;
}
function tmFmtTime(ms) {
  const d = tmCairo(ms);
  let h = d.getUTCHours();
  const mi = d.getUTCMinutes();
  const ampm = h < 12 ? 'ص' : 'م';
  h = h % 12; if (h === 0) h = 12;
  return h + (mi ? ':' + String(mi).padStart(2, '0') : '') + ' ' + ampm;
}
function tmFmtWhen(ms) {
  if (!ms) return 'من غير ميعاد';
  const today = tmDayStart();
  const target = tmDayStart(ms);
  const diff = Math.round((target - today) / 86400000);
  if (diff === 0) return 'النهاردة ' + tmFmtTime(ms);
  if (diff === 1) return 'بكرة ' + tmFmtTime(ms);
  if (diff === -1) return 'امبارح ' + tmFmtTime(ms);
  if (diff > 1 && diff < 7) { const d = tmCairo(ms); return AR_DAY[d.getUTCDay()] + ' ' + tmFmtTime(ms); }
  const d = tmCairo(ms);
  return d.getUTCDate() + ' ' + AR_MONTH[d.getUTCMonth()] + (d.getUTCFullYear() !== tmCairo().getUTCFullYear() ? ' ' + d.getUTCFullYear() : '') + ' ' + tmFmtTime(ms);
}

let TM_READY = false;
// ============================================================
// PERSONAL AGENT (pa) — ported from Ahmed's ahmed-agent-raw.js
// (Node + Baileys + better-sqlite3) onto this Pages Function:
// same nine tools, same schemas, same prompt and behaviours, with
// D1 as the store and the Meta Cloud API as the sender.
// Owner-only: only the owner's number reaches this layer.
// ============================================================

const PA_TZ = 'Africa/Cairo';
const PA_DEFAULT_OWNER = '201208875054';
const PA_MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const PA_TOOL_ROUNDS = 5;
const PA_SEND_RETRY_MS = 10 * 60000;
const PA_DAYS = { Sun: 'الأحد', Mon: 'الاتنين', Tue: 'التلات', Wed: 'الأربع', Thu: 'الخميس', Fri: 'الجمعة', Sat: 'السبت' };

function paOwner(env) { return String((env && env.OWNER_NUMBER) || PA_DEFAULT_OWNER).replace(/\D/g, ''); }
function pa2(n) { return String(n).padStart(2, '0'); }

// Cairo wall clock via Intl, so DST (Egypt switches twice a year) is handled
function paWall(ms) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: PA_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, weekday: 'short' });
  const parts = f.formatToParts(new Date(ms));
  const g = (t) => { const p = parts.find(x => x.type === t); return p ? p.value : ''; };
  return { y: Number(g('year')), m: Number(g('month')), d: Number(g('day')), H: Number(g('hour')) % 24, M: Number(g('minute')), S: Number(g('second')), wd: g('weekday') };
}
function paOffset(ms) {
  const w = paWall(ms);
  return Date.UTC(w.y, w.m - 1, w.d, w.H, w.M, w.S) - (ms - (ms % 1000));
}
function paFromWall(y, mo, d, H, M, S) {
  let ms = Date.UTC(y, mo - 1, d, H || 0, M || 0, S || 0);
  for (let i = 0; i < 2; i++) ms = Date.UTC(y, mo - 1, d, H || 0, M || 0, S || 0) - paOffset(ms);
  return ms;
}
function paIso(ms) {
  const w = paWall(ms), o = paOffset(ms), sign = o < 0 ? '-' : '+', a = Math.abs(o);
  return `${w.y}-${pa2(w.m)}-${pa2(w.d)}T${pa2(w.H)}:${pa2(w.M)}:${pa2(w.S)}${sign}${pa2(Math.floor(a / 3600000))}:${pa2(Math.floor((a % 3600000) / 60000))}`;
}
function paEgyptNow() { const ms = Date.now(); const w = paWall(ms); return `${paIso(ms)} (${PA_DAYS[w.wd] || ''})`; }
function paLocalText(ms) { const w = paWall(ms); return `${w.y}-${pa2(w.m)}-${pa2(w.d)} ${pa2(w.H)}:${pa2(w.M)}`; }
function paParseDate(iso) {
  const t = String(iso == null ? '' : iso).trim();
  if (!t) throw new Error('التاريخ أو الوقت غير صالح.');
  let ms = NaN;
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(t)) ms = Date.parse(t);
  else {
    const m = t.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m) ms = paFromWall(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0));
  }
  if (!Number.isFinite(ms)) throw new Error('التاريخ أو الوقت غير صالح.');
  return ms;
}
// calendar arithmetic, not fixed milliseconds: 31 Jan + 1 month = 28/29 Feb, same wall time
function paNextOccurrence(ms, rule) {
  const w = paWall(ms);
  if (rule === 'daily') return paFromWall(w.y, w.m, w.d + 1, w.H, w.M, w.S);
  if (rule === 'weekly') return paFromWall(w.y, w.m, w.d + 7, w.H, w.M, w.S);
  if (rule === 'monthly') {
    let y = w.y, mo = w.m + 1;
    if (mo > 12) { mo = 1; y++; }
    const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    return paFromWall(y, mo, Math.min(w.d, dim), w.H, w.M, w.S);
  }
  if (rule === 'yearly') {
    const y = w.y + 1;
    const dim = new Date(Date.UTC(y, w.m, 0)).getUTCDate();
    return paFromWall(y, w.m, Math.min(w.d, dim), w.H, w.M, w.S);
  }
  return null;
}

// ---------- storage (D1 = SQLite, his schema carried over) ----------
let PA_READY = false;
async function paReady(env) {
  if (!env || !env.BOT_DB) return false;
  if (PA_READY) return true;
  try {
    await env.BOT_DB.prepare("CREATE TABLE IF NOT EXISTS memories (id INTEGER PRIMARY KEY AUTOINCREMENT, content TEXT NOT NULL, category TEXT DEFAULT 'general', created_at INTEGER NOT NULL)").run();
    await env.BOT_DB.prepare("CREATE TABLE IF NOT EXISTS reminders (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, due_at INTEGER NOT NULL, repeat_rule TEXT NOT NULL DEFAULT 'none', status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL, last_sent_at INTEGER, attempts INTEGER NOT NULL DEFAULT 0)").run();
    await env.BOT_DB.prepare("CREATE INDEX IF NOT EXISTS idx_reminders_due ON reminders(status,due_at)").run();
    await env.BOT_DB.prepare("CREATE TABLE IF NOT EXISTS followups (id INTEGER PRIMARY KEY AUTOINCREMENT, topic TEXT NOT NULL, interval_minutes INTEGER NOT NULL, next_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', last_context TEXT DEFAULT '', created_at INTEGER NOT NULL)").run();
    await env.BOT_DB.prepare("CREATE INDEX IF NOT EXISTS idx_followups_due ON followups(status,next_at)").run();
    await env.BOT_DB.prepare("CREATE TABLE IF NOT EXISTS outbound_log (id INTEGER PRIMARY KEY AUTOINCREMENT, task_type TEXT NOT NULL, task_id INTEGER NOT NULL, scheduled_at INTEGER NOT NULL, sent_at INTEGER, state TEXT NOT NULL DEFAULT 'pending', error TEXT, last_try INTEGER, attempts INTEGER NOT NULL DEFAULT 0, UNIQUE(task_type,task_id,scheduled_at))").run();
    try { await env.BOT_DB.prepare("ALTER TABLE outbound_log ADD COLUMN last_try INTEGER").run(); } catch (e) {}
    try { await env.BOT_DB.prepare("ALTER TABLE outbound_log ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0").run(); } catch (e) {}
    PA_READY = true;
    return true;
  } catch (e) { return false; }
}

// ---------- personal memory ----------
async function paMemoryList(env, limit) {
  const n = Math.max(1, Math.min(200, parseInt(limit || '35', 10) || 35));
  const r = await env.BOT_DB.prepare('SELECT content,category FROM memories ORDER BY id DESC LIMIT ?').bind(n).all();
  return (r && r.results) || [];
}
async function paSaveMemory(env, content, category) {
  const clean = String(content || '').trim().slice(0, 3000);
  if (!clean) return { ok: false, message: 'لا توجد معلومة للحفظ.' };
  if (paLooksSecret(clean)) return { ok: false, message: 'مش بحفظ كلمات مرور ولا أسرار. قولّي معلومة تانية.' };
  const r = await env.BOT_DB.prepare('INSERT INTO memories(content,category,created_at) VALUES(?,?,?)').bind(clean, String(category || 'general').slice(0, 80), Date.now()).run();
  return { ok: true, id: Number((r && r.meta && r.meta.last_row_id) || 0) };
}
function paLooksSecret(s) {
  return /(باسورد|باسوورد|كلمه\s*السر|كلمة\s*السر|رمز\s*الدخول|رمز\s*التحقق|\botp\b|\bpin\b|password|passwd|\bcvv\b|api[ _-]?key|private key|توكن|token\s*[:=])/i.test(String(s || ''));
}
async function paSearchMemory(env, query) {
  const term = '%' + String(query || '').trim().slice(0, 100) + '%';
  const r = await env.BOT_DB.prepare('SELECT id,content,category,created_at FROM memories WHERE content LIKE ? ORDER BY id DESC LIMIT 12').bind(term).all();
  return (r && r.results) || [];
}

// ---------- reminders ----------
async function paCreateReminder(env, text, datetimeIso, repeat) {
  const due = paParseDate(datetimeIso);
  if (due <= Date.now()) throw new Error('موعد التذكير يجب أن يكون في المستقبل.');
  const allowed = ['none', 'daily', 'weekly', 'monthly', 'yearly'];
  const rule = allowed.includes(String(repeat || 'none')) ? String(repeat || 'none') : null;
  if (!rule) throw new Error('نوع التكرار غير مدعوم.');
  const r = await env.BOT_DB.prepare('INSERT INTO reminders(text,due_at,repeat_rule,created_at) VALUES(?,?,?,?)').bind(String(text || '').slice(0, 1500), due, rule, Date.now()).run();
  return { ok: true, id: Number((r && r.meta && r.meta.last_row_id) || 0), due_at: paIso(due) };
}
async function paListReminders(env) {
  const r = await env.BOT_DB.prepare("SELECT id,text,due_at,repeat_rule,status FROM reminders WHERE status='active' ORDER BY due_at LIMIT 50").all();
  return ((r && r.results) || []).map(x => Object.assign({}, x, { due_local: paLocalText(x.due_at) }));
}
async function paCancelReminder(env, id) {
  const r = await env.BOT_DB.prepare("UPDATE reminders SET status='cancelled' WHERE id=? AND status='active'").bind(Number(id)).run();
  return { ok: Number((r && r.meta && r.meta.changes) || 0) > 0 };
}

// ---------- follow-ups ----------
async function paCreateFollowup(env, topic, intervalMinutes, firstAtIso) {
  const mins = Number(intervalMinutes);
  if (!Number.isInteger(mins) || mins < 5) throw new Error('الفترة يجب أن تكون 5 دقائق على الأقل.');
  const next = firstAtIso ? paParseDate(firstAtIso) : Date.now() + mins * 60000;
  if (next <= Date.now()) throw new Error('موعد المتابعة يجب أن يكون في المستقبل.');
  const r = await env.BOT_DB.prepare('INSERT INTO followups(topic,interval_minutes,next_at,created_at) VALUES(?,?,?,?)').bind(String(topic || '').slice(0, 1000), mins, next, Date.now()).run();
  return { ok: true, id: Number((r && r.meta && r.meta.last_row_id) || 0), next_at: paIso(next) };
}
async function paListFollowups(env) {
  const r = await env.BOT_DB.prepare("SELECT * FROM followups WHERE status='active' ORDER BY next_at").all();
  return ((r && r.results) || []).map(f => Object.assign({}, f, { next_local: paLocalText(f.next_at) }));
}
async function paStopFollowup(env, id) {
  const r = await env.BOT_DB.prepare("UPDATE followups SET status='stopped' WHERE id=? AND status='active'").bind(Number(id)).run();
  return { ok: Number((r && r.meta && r.meta.changes) || 0) > 0 };
}
async function paUpdateFollowup(env, id, context) {
  const r = await env.BOT_DB.prepare("UPDATE followups SET last_context=? WHERE id=? AND status='active'").bind(String(context || '').slice(0, 1500), Number(id)).run();
  return { ok: Number((r && r.meta && r.meta.changes) || 0) > 0 };
}

// ---------- delivery log: never send the same scheduled time twice, retry instead of losing ----------
async function paDeliverScheduled(env, type, row, message) {
  const scheduledAt = row.due_at != null ? row.due_at : row.next_at;
  const existing = await env.BOT_DB.prepare('SELECT id,state FROM outbound_log WHERE task_type=? AND task_id=? AND scheduled_at=?').bind(type, row.id, scheduledAt).first();
  if (existing && existing.state === 'sent') return true;
  let logId = 0;
  if (existing) {
    logId = existing.id;
    await env.BOT_DB.prepare("UPDATE outbound_log SET state='pending',error=NULL WHERE id=?").bind(logId).run();
  } else {
    const r = await env.BOT_DB.prepare("INSERT INTO outbound_log(task_type,task_id,scheduled_at,state) VALUES(?,?,?,'pending')").bind(type, row.id, scheduledAt).run();
    logId = Number((r && r.meta && r.meta.last_row_id) || 0);
  }
  const res = await sendText(env, paOwner(env), message);
  if (res && res.error) {
    const err = String((res.error && (res.error.message || res.error.code)) || 'send failed').slice(0, 500);
    await env.BOT_DB.prepare("UPDATE outbound_log SET state='failed',error=?,last_try=?,attempts=attempts+1 WHERE id=?").bind(err, Date.now(), logId).run();
    return false;
  }
  await env.BOT_DB.prepare("UPDATE outbound_log SET state='sent',sent_at=?,error=NULL,last_try=?,attempts=attempts+1 WHERE id=?").bind(Date.now(), Date.now(), logId).run();
  return true;
}

// ---------- scheduler (the 5s loop in his file; runs on every tick and every inbound) ----------
async function paSchedulerTick(env) {
  if (!(await paReady(env))) return 0;
  let sent = 0;
  const now = Date.now();
  try {
    const due = await env.BOT_DB.prepare("SELECT * FROM reminders WHERE status='active' AND due_at<=? ORDER BY due_at LIMIT 20").bind(now).all();
    for (const reminder of ((due && due.results) || [])) {
      const log = await env.BOT_DB.prepare("SELECT last_try FROM outbound_log WHERE task_type='reminder' AND task_id=? AND scheduled_at=?").bind(reminder.id, reminder.due_at).first();
      if (log && log.last_try && now - log.last_try < PA_SEND_RETRY_MS) continue;
      const ok = await paDeliverScheduled(env, 'reminder', reminder, '⏰ تذكير يا أحمد\n\n' + reminder.text);
      if (ok) {
        sent++;
        let next = paNextOccurrence(reminder.due_at, reminder.repeat_rule);
        let guard = 0;
        while (next && next <= now && guard++ < 500) next = paNextOccurrence(next, reminder.repeat_rule);
        if (next) await env.BOT_DB.prepare('UPDATE reminders SET due_at=?,last_sent_at=?,attempts=attempts+1 WHERE id=?').bind(next, now, reminder.id).run();
        else await env.BOT_DB.prepare("UPDATE reminders SET status='completed',last_sent_at=?,attempts=attempts+1 WHERE id=?").bind(now, reminder.id).run();
      } else {
        await env.BOT_DB.prepare('UPDATE reminders SET attempts=attempts+1 WHERE id=?').bind(reminder.id).run();
      }
    }
  } catch (e) { await logSend(env, { kind: 'pa_sched_rem', err: String(e && e.message || e).slice(0, 160) }); }
  try {
    const due = await env.BOT_DB.prepare("SELECT * FROM followups WHERE status='active' AND next_at<=? ORDER BY next_at LIMIT 20").bind(now).all();
    for (const f of ((due && due.results) || [])) {
      const log = await env.BOT_DB.prepare("SELECT last_try FROM outbound_log WHERE task_type='followup' AND task_id=? AND scheduled_at=?").bind(f.id, f.next_at).first();
      if (log && log.last_try && now - log.last_try < PA_SEND_RETRY_MS) continue;
      const msg = '📌 متابعة يا أحمد\n\nالموضوع: ' + f.topic + '\n' + (f.last_context ? 'آخر تحديث: ' + f.last_context + '\n' : '') + '\nوصلت لفين في الموضوع؟';
      const ok = await paDeliverScheduled(env, 'followup', f, msg);
      if (ok) {
        sent++;
        let next = f.next_at + f.interval_minutes * 60000;
        let guard = 0;
        while (next <= now && guard++ < 500) next = next + f.interval_minutes * 60000;
        await env.BOT_DB.prepare('UPDATE followups SET next_at=? WHERE id=?').bind(next, f.id).run();
      }
    }
  } catch (e) { await logSend(env, { kind: 'pa_sched_fu', err: String(e && e.message || e).slice(0, 160) }); }
  return sent;
}

// ---------- the nine tools, exactly as in his file ----------
const PA_TOOLS = [
  { type: 'function', function: { name: 'create_reminder', description: 'Create a permanent reminder. Use ISO date with Egypt offset.', parameters: { type: 'object', properties: { text: { type: 'string' }, datetime_iso: { type: 'string' }, repeat: { type: 'string', enum: ['none', 'daily', 'weekly', 'monthly', 'yearly'] } }, required: ['text', 'datetime_iso', 'repeat'], additionalProperties: false } } },
  { type: 'function', function: { name: 'list_reminders', description: 'Show all active reminders.', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'cancel_reminder', description: 'Cancel a reminder using its ID.', parameters: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'], additionalProperties: false } } },
  { type: 'function', function: { name: 'create_followup', description: 'Create a recurring proactive follow-up.', parameters: { type: 'object', properties: { topic: { type: 'string' }, interval_minutes: { type: 'integer' }, first_datetime_iso: { type: 'string' } }, required: ['topic', 'interval_minutes'], additionalProperties: false } } },
  { type: 'function', function: { name: 'list_followups', description: 'List active follow-up tasks.', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'stop_followup', description: 'Stop a follow-up by ID.', parameters: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'], additionalProperties: false } } },
  { type: 'function', function: { name: 'save_memory', description: 'Save useful user information permanently.', parameters: { type: 'object', properties: { content: { type: 'string' }, category: { type: 'string' } }, required: ['content', 'category'], additionalProperties: false } } },
  { type: 'function', function: { name: 'search_memory', description: 'Search saved personal memory.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false } } },
  { type: 'function', function: { name: 'update_followup_context', description: 'Save latest progress on a follow-up.', parameters: { type: 'object', properties: { id: { type: 'integer' }, context: { type: 'string' } }, required: ['id', 'context'], additionalProperties: false } } }
];

async function paRunTool(env, name, args) {
  const a = args || {};
  switch (name) {
    case 'create_reminder': return await paCreateReminder(env, a.text, a.datetime_iso, a.repeat || 'none');
    case 'list_reminders': return await paListReminders(env);
    case 'cancel_reminder': return await paCancelReminder(env, a.id);
    case 'create_followup': return await paCreateFollowup(env, a.topic, a.interval_minutes, a.first_datetime_iso || null);
    case 'list_followups': return await paListFollowups(env);
    case 'stop_followup': return await paStopFollowup(env, a.id);
    case 'save_memory': return await paSaveMemory(env, a.content, a.category);
    case 'search_memory': return await paSearchMemory(env, a.query);
    case 'update_followup_context': return await paUpdateFollowup(env, a.id, a.context);
    default: throw new Error('Unknown AI tool: ' + name);
  }
}

// ---------- model call: OpenAI-compatible (base URL, key, model) ----------
function paBase(env) { return String((env && env.PA_BASE_URL) || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/+$/, ''); }
function paModelName(env) { return String((env && env.PA_MODEL) || 'gemini-3.1-flash-lite'); }
function paApiKey(env) { return (env && (env.PA_API_KEY || env.GEMINI_KEY || env.GEMINI_KEY_2)) || ''; }

function paModels(env) {
  const list = String((env && env.PA_MODEL) || '').split(',').map(x => x.trim()).filter(Boolean);
  if (!list.length) list.push('gemini-3.1-flash-lite');
  for (const m of ['gemini-3-flash-preview', 'gemini-3.1-flash-lite']) if (list.indexOf(m) < 0) list.push(m);
  return list;
}
function paKeys(env) {
  const out = [];
  for (const k of [env && env.PA_API_KEY, env && env.GEMINI_KEY, env && env.GEMINI_KEY_2]) if (k && out.indexOf(k) < 0) out.push(k);
  return out;
}

// free keys answer 429 when they are busy: try the next model, then the backup key,
// with one short pause, before giving up on the message
async function paChat(env, messages, useTools) {
  const keys = paKeys(env);
  if (!keys.length) throw new Error('مفيش مفتاح موديل متاح.');
  const body = { messages };
  if (useTools) { body.tools = PA_TOOLS; body.tool_choice = 'auto'; }
  let lastErr = '';
  const models = paModels(env).slice(0, 2);
  for (let attempt = 0; attempt < 3; attempt++) {
    const model = models[Math.min(attempt, models.length - 1)];
    const key = keys[Math.min(attempt, keys.length - 1)];
    try {
      const res = await fetch(paBase(env) + '/chat/completions', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify(Object.assign({ model }, body))
      });
      if (res.ok) return await res.json();
      const txt = (await res.text()).slice(0, 300);
      lastErr = 'AI API ' + res.status + ': ' + txt;
      if (res.status !== 429 && res.status < 500) throw new Error(lastErr);
    } catch (e) {
      lastErr = String((e && e.message) || e);
      if (!/AI API 429|AI API 5|fetch|network|timeout/i.test(lastErr)) throw e;
    }
    await new Promise(r => setTimeout(r, 900 * (attempt + 1)));
  }
  throw new Error(lastErr || 'AI API failed');
}

function paSystem(env, memories) {
  const mem = (memories || []).map(m => '[' + (m.category || 'general') + '] ' + m.content).join('\n');
  return 'أنت المساعد الشخصي الذكي لأحمد على واتساب.\n\n' +
    'اسم المستخدم أحمد.\n\n' +
    'التوقيت الحالي في مصر:\n' + paEgyptNow() + '\n\n' +
    'المنطقة الزمنية:\nAfrica/Cairo\n\n' +
    'ذاكرة أحمد:\n' + (mem || 'لا توجد ذكريات محفوظة بعد.') + '\n\n' +
    'شخصيتك:\n' +
    '- تحدث بالعربية المصرية بصورة طبيعية.\n' +
    '- كن سريعًا وواضحًا ومفيدًا.\n' +
    '- افهم سياق المحادثات السابقة.\n' +
    '- لا تدّع أنك نفذت مهمة لم تنفذها.\n\n' +
    'وظائفك:\n\n' +
    '1. التذكيرات:\nاستخدم create_reminder لإنشاء التذكيرات.\nادعم الأسابيع والشهور والسنوات والمواعيد البعيدة.\nاحسب التوقيت انطلاقًا من الوقت الحالي.\nلا تخمن موعدًا ملتبسًا.\n\n' +
    '2. المتابعة:\nاستخدم create_followup لمتابعة المشاريع.\nاستخدم update_followup_context لحفظ تقدم أحمد.\nاستخدم stop_followup لإيقاف المهمة.\n\n' +
    '3. الذاكرة:\nاحفظ المعلومات المهمة باستخدام save_memory.\nاسترجعها باستخدام search_memory.\nلا تحفظ كلمات المرور أو الأسرار.\n\n' +
    '4. الدراسة:\nساعد في الرياضيات والفيزياء والكيمياء والأحياء\nواللغة العربية واللغات والعلوم الشرعية\nوباقي المواد الدراسية.\n\n' +
    '5. الصور:\nحلل الصور المرفقة.\nاقرأ المسائل والرسومات.\nإذا كانت الصورة غير واضحة أخبر أحمد بذلك.\n\n' +
    '6. التواصل:\nلا تكثر من التفاعلات.\nلا ترسل وعودًا كاذبة.\nاستخدم الأدوات الفعلية عند تنفيذ المهام.\n\n' +
    '7. الوقت:\nاستخدم توقيت مصر.\nعند تحديد موعد نسبي مثل بعد أسبوع،\nاحسب الموعد بدقة وأرسله بصيغة ISO 8601\nمع إزاحة التوقيت المناسبة.\n\n' +
    '8. التنسيق:\nده واتساب: للتعريف استخدم *نجمة واحدة* حوالين الكلمة،\nمش **نجمتين** ومش علامات مارك داون تانية.';
}

async function paAgent(env, text, imageDataUrl) {
  const memories = await paMemoryList(env, 35);
  const messages = [{ role: 'system', content: paSystem(env, memories) }];
  const content = [{ type: 'text', text: String(text || 'حلل الصورة المرفقة.') }];
  if (imageDataUrl) content.push({ type: 'image_url', image_url: { url: imageDataUrl } });
  messages.push({ role: 'user', content });
  let data = await paChat(env, messages, true);
  let msg = (((data || {}).choices || [])[0] || {}).message || {};
  for (let i = 0; i < PA_TOOL_ROUNDS && msg && msg.tool_calls && msg.tool_calls.length; i++) {
    messages.push(msg);
    for (const tc of msg.tool_calls) {
      let result;
      try {
        const args = JSON.parse((tc.function && tc.function.arguments) || '{}');
        result = await paRunTool(env, tc.function && tc.function.name, args);
      } catch (e) {
        result = { error: String((e && e.message) || e) };
      }
      messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(result) });
    }
    data = await paChat(env, messages, true);
    msg = (((data || {}).choices || [])[0] || {}).message || {};
  }
  const out = msg && typeof msg.content === 'string' ? msg.content.trim() : '';
  return out || 'لم أتمكن من تجهيز الرد الآن.';
}

// ---------- smart reactions (his mapping, plus a few obvious ones) ----------
function paChooseReaction(text) {
  const s = String(text || '');
  if (/شكرا|متشكر|تسلم/.test(s)) return '❤️';
  if (/هههه|😂|🤣/.test(s)) return '😂';
  if (/مبروك|نجحت|أنجزت|خلصت/.test(s)) return '🎉';
  if (/تمام|حاضر|موافق/.test(s)) return '👍';
  if (/[?؟]/.test(s)) return '🤔';
  return null;
}

// ---------- inbound: owner only ----------
async function paHandle(env, from, m, text, imageDataUrl) {
  if (!(await paReady(env))) return { handled: false };
  const reaction = paChooseReaction(text);
  if (reaction && m && m.id) { try { await react(env, from, m.id, reaction); } catch (e) {} }
  let reply;
  try {
    reply = await paAgent(env, text, imageDataUrl);
  } catch (e) {
    console.log('pa_err', String((e && e.message) || e));
    await logSend(env, { kind: 'pa_err', err: String((e && e.message) || e).slice(0, 240) });
    reply = 'حصل خطأ مؤقت أثناء معالجة رسالتك. حاول مرة أخرى.';
  }
  await sendLongText(env, from, reply);
  return { handled: true, reply };
}

// ---------- cron key for the 1-minute trigger (lives in D1, shared with the cron worker) ----------
async function paCronKey(env) {
  try {
    const raw = await d1Get(env, 'cfg:pa_cron');
    if (raw) return String(JSON.parse(raw));
  } catch (e) {}
  const k = 'pa_' + crypto.randomUUID().replace(/-/g, '').slice(0, 24);
  try { await d1Put(env, 'cfg:pa_cron', JSON.stringify(k)); } catch (e) {}
  return k;
}

async function paDiag(env) {
  const out = { build: BUILD, owner: paOwner(env), model: paModelName(env), base: paBase(env), has_key: !!paApiKey(env) };
  if (!(await paReady(env))) { out.db = false; return out; }
  out.db = true;
  try {
    const q = async (sql, args) => { const r = await env.BOT_DB.prepare(sql).bind.apply(null, args || []).all(); return (r && r.results) || []; };
    out.memories = await q('SELECT id,category,substr(content,1,90) AS content FROM memories ORDER BY id DESC LIMIT 8');
    out.reminders = await q('SELECT id,text,due_at,repeat_rule,status,attempts FROM reminders ORDER BY id DESC LIMIT 8');
    out.followups = await q('SELECT id,topic,interval_minutes,next_at,status FROM followups ORDER BY id DESC LIMIT 8');
    out.outbound = await q('SELECT task_type,task_id,scheduled_at,state,error,attempts FROM outbound_log ORDER BY id DESC LIMIT 8');
    out.counts = (await q('SELECT (SELECT count(*) FROM memories) AS memories,(SELECT count(*) FROM reminders) AS reminders,(SELECT count(*) FROM followups) AS followups,(SELECT count(*) FROM outbound_log) AS outbound'))[0];
    out.cron_key_set = !!(await d1Get(env, 'cfg:pa_cron'));
  } catch (e) { out.err = String((e && e.message) || e).slice(0, 200); }
  return out;
}

async function tmReady(env) {
  if (!env || !env.BOT_DB) return false;
  if (TM_READY) return true;
  try {
    await env.BOT_DB.prepare("CREATE TABLE IF NOT EXISTS task (id TEXT PRIMARY KEY, phone TEXT NOT NULL, title TEXT NOT NULL, notes TEXT, kind TEXT NOT NULL DEFAULT 'task', due_at INTEGER, rule TEXT, status TEXT NOT NULL DEFAULT 'open', done_at INTEGER, last_done_at INTEGER, late INTEGER DEFAULT 0, late_reason TEXT, created_at TEXT, updated_at TEXT)").run();
    await env.BOT_DB.prepare("CREATE INDEX IF NOT EXISTS task_phone ON task(phone, status, due_at)").run();
    await env.BOT_DB.prepare("CREATE TABLE IF NOT EXISTS thist (id TEXT PRIMARY KEY, phone TEXT NOT NULL, task_id TEXT, action TEXT NOT NULL, at TEXT, note TEXT)").run();
    await env.BOT_DB.prepare("CREATE INDEX IF NOT EXISTS thist_phone ON thist(phone, at)").run();
    try { await env.BOT_DB.prepare("ALTER TABLE task ADD COLUMN raw TEXT").run(); } catch (e) {}
    await env.BOT_DB.prepare("CREATE TABLE IF NOT EXISTS pend (phone TEXT PRIMARY KEY, raw TEXT, at TEXT)").run();
    try { await env.BOT_DB.prepare("ALTER TABLE task ADD COLUMN subject TEXT").run(); } catch (e) {}
    try { await env.BOT_DB.prepare("ALTER TABLE task ADD COLUMN priority TEXT").run(); } catch (e) {}
    await env.BOT_DB.prepare("CREATE TABLE IF NOT EXISTS focus (id TEXT PRIMARY KEY, phone TEXT NOT NULL, subject TEXT, duration_min INTEGER NOT NULL, started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, break_min INTEGER DEFAULT 5, break_ends_at INTEGER, break_done INTEGER DEFAULT 0, status TEXT NOT NULL DEFAULT 'running', completed INTEGER DEFAULT 0, stopped_at INTEGER, updated_at TEXT)").run();
    await env.BOT_DB.prepare("CREATE INDEX IF NOT EXISTS focus_phone ON focus(phone, status, ends_at)").run();
    TM_READY = true;
    return true;
  } catch (e) { return false; }
}

function tmId(p) { return (p || 't') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

const TM_NUM = { 'واحد':1,'واحده':1,'اتنين':2,'اثنين':2,'تلاته':3,'ثلاثه':3,'اربعه':4,'خمسه':5,'سته':6,'سبعه':7,'تمانيه':8,'ثمانيه':8,'تسعه':9,'عشره':10,'حداشر':11,'احدعشر':11,'اتناشر':12,'اثناعشر':12 };
function tmNums(s) {
  return String(s || '').replace(/(الساع(?:ه|ة)\s+|بعد\s+)(واحد|واحده|اتنين|اثنين|تلاته|ثلاثه|اربعه|خمسه|سته|سبعه|تمانيه|ثمانيه|تسعه|عشره|حداشر|احدعشر|اتناشر|اثناعشر)/g, (m, p1, w) => p1 + (TM_NUM[w] || w));
}

const TM_STOP = new Set(['بعد','كل','يوم','اسبوع','شهر','سنه','الصبح','صباحا','الفجر','بالليل','ليل','مساء','العصر','المغرب','الظهر','الضهر','الجاي','القادم','الساعه','ان','اني','انه','فكرني','فكرنى','ذكرني','افتكرني','احفظ','ضيف','سجل','نبهني','بلغني','عايز','محتاج','اضيف','قولي','ابعتلي','ابعت','رساله','رسالة','يا','سند','مهمه','كمان','في','عشان','انا','قلت','لك','قلتلك','ليا','لي','ليه','متنساش','تنساش','تنسي','اوعي','تمام','جدا','بقي','كده','ديت','دي','ده','هي','هو','فيه','فيها','اللي','اللى','من','علي']);

const TM_V1 = { 'اروح':'تروح','ادفع':'تدفع','اسلم':'تسلم','اذاكر':'تذاكر','اقرا':'تقرا','اشتري':'تشتري','اكلم':'تكلم','اجيب':'تجيب','اعمل':'تعمل','اكتب':'تكتب','اراجع':'تراجع','احجز':'تحجز','اشوف':'تشوف','اجرب':'تجرب','اسال':'تسال','ارد':'ترد','ابعت':'تبعت','اتكلم':'تتكلم','اخلص':'تخلص','احضر':'تحضر','ذاكر':'ذاكر','اراجع':'تراجع','اذهب':'تذهب','افكر':'تفكر','احول':'تحول' };
const TM_LEAD = new Set(['لازم','ضروري','المفروض','محتاج','عايز','عاوز']);

function tmSecond(title) {
  const w = String(title || '').split(' ').filter(Boolean);
  if (!w.length) return title;
  const at = TM_LEAD.has(w[0]) && w.length > 1 ? 1 : 0;
  const f = w[at];
  if (TM_V1[f]) w[at] = TM_V1[f];
  else if (f.length > 3 && /^ا/.test(f) && !/^ال/.test(f) && /^(اروح|ادفع|اسلم|اذاكر|اقرا|اشتري|اكلم|اجيب|اعمل|اكتب|اراجع|احجز|اشوف|اجرب|اسال|ابعت)/.test(f)) w[at] = 'ت' + f.slice(1);
  return w.join(' ');
}

function tmClause(text) {
  const raw = String(text || '').trim();
  if (raw.length <= 110) return raw;
  const parts = raw.split(/[،,.\n؟?!]+/).map(x => x.trim()).filter(Boolean);
  const timed = parts.filter(p => /الساع|بكره|النهارده|بعد\s|كل\s+(يوم|اسبوع)/.test(p));
  if (timed.length) {
    const p = timed[timed.length - 1];
    return p.length <= 110 ? p : '';
  }
  return '';
}

function tmTitleOf(text) {
  let s = arDigits(tmNums(String(text || '')));
  s = s.replace(/^\s*(?:يا\s*)?(?:سند\s*)?/i, '');
  s = s.replace(/^(?:ابعت(?:لي| لى| لي)?\s*(?:رسال(?:ه|ة))?|فكرني|فكرنى|ذكرني|افتكرني|احفظ|سجل|ضيف|نبهني|بلغني|قولي|عايز\s*اضيف|محتاج\s*اعمل)\s*/i, '');
  s = s.replace(/بعد\s+(?:\d+\s*)?(?:دقيق|دقايق|دقائق|ساع|ساعات|يوم|ايام|اسبوع|شهر|شهور|سنه|سنين)\S*/g, ' ');
  s = s.replace(/الساع(?:ه|ة)\s*\d{1,2}(?::\d{2})?\s*(?:الصبح|صباحا|الفجر|الظهر|بعد الضهر|العصر|المغرب|بالليل|ليل|مساء)?/g, ' ');
  s = s.replace(/بعد\s+بكره/g, ' ');
  s = s.replace(/بكره|النهارده|اليوم|غدا/g, ' ');
  s = s.replace(/(?:الاسبوع|الشهر)\s+(?:الجاي|القادم)/g, ' ');
  s = s.replace(/(?:يوم\s+)?(?:الاحد|الاتنين|الثلاث|الاربع|الخميس|الجمعه|السبت)/g, ' ');
  s = s.replace(/كل\s+(?:يوم|اسبوع|شهر|سنه)?/g, ' ');
  s = s.replace(/فكرني|فكرنى|ذكرني|افتكرني|احفظ|ضيف|سجل|نبهني|بلغني|ابعتلي|ابعت لي|قولي/g, ' ');
  let parts = s.replace(/[،,\-–]+/g, ' ').split(/\s+/).filter(Boolean);
  parts = parts.filter(w => !TM_STOP.has(w));
  let out = parts.join(' ').trim();
  out = out.replace(/^ب(?=\S)/, '');
  out = out.replace(/[.\u061F?!]+$/g, '');
  if (out.length > 90) { out = out.slice(0, 90).replace(/\s+\S*$/, ''); }
  return out.trim();
}

// ---------- understanding layer: one model call, a list of tasks, validated in code ----------
const TM_SYS = (nowIso) => `إنت سند، مدير مهام أحمد على واتساب. بتقرا رسالته وترجع JSON بس، من غير أي كلام حواليه.

الشكل المطلوب بالظبط:
{"tasks":[{"title":"...","due":"...","rule":null,"confidence":0.9}],"answer":"","ask":null}

قواعد المهام:
- استخرج كل مهمة أو تذكير في الرسالة، كل واحدة في عنصر لوحدها. لو الرسالة فيها 3 أو 4 حاجات ارجع 3 أو 4 عناصر. لو مفيش أي مهمة خالص ارجع "tasks":[].
- title: صياغتك إنت، فعل + مفعول، بصيغة المخاطب. أمثلة: "تدفع فاتورة النت"، "تروح الدكتور"، "تسلم على ماما". ممنوع تنقل جملته حرفياً، وممنوع تحط ضمير متكلم (أنا، ليا، لي)، وأقصى 8 كلمات.
- due: وقت مطلق ISO كامل مع +02:00 محسوب من دلوقتي (${nowIso} بتوقيت القاهرة). "الساعة ٥" من غير صباح/ليل = 17:00. "بكرة" = يوم بعد النهاردة. "بعد بكرة" = يومين. "الجمعة الجاي" = أقرب جمعة جاية. لو الوقت اللي فهمته عدّى، اختار المعنى القريب الجاي ومتسجلش وقت فات.
- لو مفيش وقت محدد خالص: due = null.
- rule: null، أو {"kind":"daily","time":"HH:MM"}، أو {"kind":"weekly","days":[0,1,2,3,4,5,6],"time":"HH:MM"}، أو {"kind":"monthly","day":1,"time":"HH:MM"}.
- confidence: رقم من 0 لـ1.
- ask: لو فيه غموض حقيقي في الميعاد أو في المهمة نفسها، سؤال واحد قصير بالعامية، ولو كله واضح خليه null.
- answer: رد قصير بالمصري (سطر أو اتنين) لأي رسالة مفيهاش مهام: سلام، سؤال عام، كلام عادي، زهق، أو سؤال عن مهامه. ممنوع تسيب answer فاضي لو مفيش مهام.
- لو الرسالة فيها مهام وسؤال أو كلام مع بعض: حط المهام في tasks واكتب في answer الرد على السؤال أو الكلام. الاتنين مع بعض.
- ممنوع تماماً تقول إنك هتبعت أو هتفكر من غير ما تحط المهمة في tasks.
- ممنوع تذكر أي حد أقصى للوقت أو أي نافذة ٢٤ ساعة.`;

function tmStripFences(t) { return String(t || '').replace(/```json/gi, '').replace(/```/g, '').trim(); }

function tmValidate(j) {
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { ok: false, error: 'not a json object' };
  const out = { tasks: [], ask: null, answer: '', dropped: 0 };
  if (typeof j.answer === 'string') out.answer = j.answer.trim().slice(0, 1500);
  if (typeof j.ask === 'string' && j.ask.trim()) out.ask = j.ask.trim().slice(0, 220);
  const arr = Array.isArray(j.tasks) ? j.tasks : [];
  for (const t of arr) {
    if (!t || typeof t !== 'object') { out.dropped++; continue; }
    let title = String(t.title || '').replace(/\s+/g, ' ').trim();
    title = title.replace(/^(?:انا|أنا|ليا|لي|لى)\s+/, '');
    if (title.length < 2) { out.dropped++; continue; }
    if (title.length > 90) title = title.slice(0, 90).replace(/\s+\S*$/, '');
    let due = null;
    if (t.due != null && String(t.due).trim() !== '') {
      const ms = Date.parse(String(t.due));
      if (isNaN(ms)) { out.dropped++; continue; }
      if (ms < Date.now() - 180000) { out.dropped++; continue; }
      due = ms;
    }
    let rule = null;
    if (t.rule && typeof t.rule === 'object') {
      const k = String(t.rule.kind || '');
      if (/^(daily|weekly|monthly|yearly)$/.test(k)) {
        const tm = String(t.rule.time || '09:00').match(/^(\d{1,2}):(\d{2})$/);
        rule = { kind: k, time: tm ? (String(tm[1]).padStart(2, '0') + ':' + tm[2]) : '09:00' };
        if (k === 'weekly') {
          const days = Array.isArray(t.rule.days) ? t.rule.days.map(Number).filter(n => n >= 0 && n <= 6) : [];
          rule.days = days.length ? days : [5];
        }
        if (k === 'monthly') { const d = Number(t.rule.day); rule.day = (d >= 1 && d <= 31) ? d : 1; }
        if (!due) { try { due = rtaskNext(rule); } catch (e) {} }
      }
    }
    out.tasks.push({ title, due, rule, confidence: Number(t.confidence) || 0.5 });
  }
  if (!out.tasks.length && out.dropped) return { ok: false, error: 'كل المهام رجعت ناقصة أو مش مفهومة' };
  return { ok: true, tasks: out.tasks, ask: out.ask, answer: out.answer, dropped: out.dropped };
}

async function tmExtract(env, text, profile) {
  const nowMs = Date.now();
  const cairo = new Date(nowMs + TM_OFF);
  const nowIso = cairo.toISOString().slice(0, 19) + '+02:00';
  const sys = TM_SYS(nowIso) + `\n\nاسمه: ${(profile && profile.name) || 'أحمد'}.`;
  let lastErr = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = attempt === 0 ? String(text || '') : (String(text || '') + '\n\n[محاولة فاتت رجعت JSON غلط: ' + lastErr + '] أرجع JSON صحيح بالشكل المطلوب بالظبط.');
    let out = '';
    try {
      out = await gemini(env, [{ role: 'user', parts: [{ text: prompt }] }], sys, false, { maxTokens: 1000, thinking: 0, budget: 24000, timeout: 14000 });
    } catch (e) { lastErr = String((e && e.message) || e).slice(0, 120); continue; }
    const j = safeJson(tmStripFences(out));
    if (!j) { lastErr = 'JSON مش مقروء'; continue; }
    const v = tmValidate(j);
    if (v.ok) return v;
    lastErr = v.error;
  }
  return null;
}

async function tmPendingGet(env, phone) {
  try { const r = await tmRows(env, 'SELECT raw FROM pend WHERE phone=? LIMIT 1', [String(phone)]); return (r[0] && r[0].raw) || ''; } catch (e) { return ''; }
}
async function tmPendingSet(env, phone, raw) {
  try {
    await env.BOT_DB.prepare('INSERT INTO pend (phone,raw,at) VALUES (?,?,?) ON CONFLICT(phone) DO UPDATE SET raw=excluded.raw, at=excluded.at')
      .bind(String(phone), String(raw).slice(0, 1500), new Date().toISOString()).run();
  } catch (e) {}
}
async function tmPendingClear(env, phone) {
  try { await env.BOT_DB.prepare('DELETE FROM pend WHERE phone=?').bind(String(phone)).run(); } catch (e) {}
}

function tmConfirm(saved) {
  if (saved.length === 1) {
    const r = saved[0];
    const t2 = tmSecond(r.title);
    if (r.rule) return 'تمام، سجلتها مهمة متكررة (' + ruleText(r.rule) + '): ' + t2 + '.';
    if (r.due_at) return 'تمام، هفكرك ' + t2 + ' ' + tmFmtWhen(r.due_at) + '.';
    return 'تمام، سجلت ' + t2 + '.';
  }
  const lines = saved.map(r => '• ' + tmSecond(r.title) + (r.rule ? ' (' + ruleText(r.rule) + ')' : (r.due_at ? ' — ' + tmFmtWhen(r.due_at) : '')));
  return 'تمام، سجلت ' + saved.length + ' حاجات:\n' + lines.join('\n');
}

// ---------- the agent: real tools, the model decides ----------
const TM_TOOLS = [
  {
    name: 'save_task',
    description: 'احفظ مهمة أو تذكير أو حاجة متكررة عند المستخدم. استخدمها لكل مهمة في الرسالة، مرة لكل مهمة.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'اسم المهمة بصياغتك إنت، فعل + مفعول، بصيغة المخاطب، من غير ضمائر متكلم، أقصى 8 كلمات' },
        when: { type: 'STRING', description: 'وقت مطلق ISO 8601 فيه التاريخ والساعة و+02:00 (توقيت القاهرة). سيبها فاضية لو مفيش وقت.' },
        recurrence: { type: 'STRING', description: 'none أو daily أو weekly أو monthly' },
        recur_time: { type: 'STRING', description: 'HH:MM لو متكررة' },
        recur_days: { type: 'STRING', description: 'أرقام الأيام 0=الأحد لـ6=السبت مفصولة بفاصلة لو weekly' },
        recur_day: { type: 'STRING', description: 'يوم الشهر لو monthly' },
        subject: { type: 'STRING', description: 'المادة أو التصنيف لو المهمة دراسية: فيزياء، كيمياء، أحياء، رياضة، انجليزي، عربي. سيبها فاضية لو مش دراسية.' },
        priority: { type: 'STRING', description: 'عالية أو متوسطة أو منخفضة (افتراضي متوسطة)' }
      },
      required: ['title']
    }
  },
  {
    name: 'list_tasks',
    description: 'اقرا مهام المستخدم من الداتا بيز. scope: today (النهاردة) أو open (كل المفتوح) أو reminders (التذكيرات) أو history (اللي خلص) أو next (أقرب حاجة).',
    parameters: {
      type: 'OBJECT',
      properties: {
        scope: { type: 'STRING', description: 'today | open | reminders | history | next' },
        query: { type: 'STRING', description: 'كلمة للبحث في اسم المهمة (اختياري)' }
      },
      required: ['scope']
    }
  },
  {
    name: 'complete_task',
    description: 'سجل إن مهمة خلصت. ابحث بالكلمة اللي المستخدم قالها.',
    parameters: {
      type: 'OBJECT',
      properties: { query: { type: 'STRING', description: 'اسم المهمة زي ما المستخدم قاله' } },
      required: ['query']
    }
  },
  {
    name: 'schedule_message',
    description: 'ابعت رسالة للمستخدم في وقت محدد. استخدمها لما يقول "ابعت لي رسالة الساعة كذا" أو "فكرني بالرسالة دي".',
    parameters: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING', description: 'نص الرسالة اللي تتبعتله' },
        when: { type: 'STRING', description: 'وقت مطلق ISO 8601 فيه +02:00' }
      },
      required: ['text', 'when']
    }
  },
  {
    name: 'start_focus',
    description: 'ابدأ جلسة مذاكرة (بومودورو) للمستخدم. استخدمها لما يقول "ذاكر" أو "ابدأ مذاكرة" أو "جلسة ٤٥ دقيقة فيزياء".',
    parameters: {
      type: 'OBJECT',
      properties: {
        subject: { type: 'STRING', description: 'المادة اللي هيذاكرها، أو "عام" لو مش محددة' },
        minutes: { type: 'NUMBER', description: 'دقايق الجلسة. افتراضي 25، من 5 لـ 180' }
      },
      required: ['subject']
    }
  },
  {
    name: 'stop_focus',
    description: 'وقّف جلسة المذاكرة الشغالة دلوقتي. مفيش باراميترز.'
  },
  {
    name: 'stats',
    description: 'إحصائيات المستخدم: مهام خلّصها، مهام فاضلة، دقايق المذاكرة النهاردة وآخر 7 أيام، وأكتر المواد. مفيش باراميترز.'
  }
];

function tmAgentSys() {
  const now = new Date(Date.now() + TM_OFF);
  const iso = now.toISOString().slice(0, 19) + '+02:00';
  const wd = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'][now.getUTCDay()];
  return `إنت سند، صاحب أحمد عشماوي على واتساب، وماسك مهامه ومذاكرته.
دلوقتي: ${iso} بتوقيت القاهرة، يوم ${wd}.

شخصيتك: مصري بلدي، دافي، داعم، وخفيف الظل. بتتكلم كصاحب قريب مش روبوت ولا خدمة عملاء.
- عامية مصرية طبيعية زي: "يا صاحبي"، "عاش"، "ولا يهمك"، "تم يا باشا".
- رد قصير، سطر أو اتنين، مكتوب للواتساب مش مقال.
- إيموجي طبيعية على قد المزاج، من غير مبالغة.
- ممنوع المقدمات ونبرة "أقدر أساعدك في حاجة".

شغلك: إنت ماسك مهامه وتذكيره ومذاكرته. عندك أدوات، استخدمها بنفسك ومتسألش إذن:
- save_task: لكل مهمة أو تذكير أو حاجة متكررة ("فكرني..." و"نبهني..." و"ضيف مهمة..."). لو الرسالة فيها 3 أو 4 مهام، نادي الأداة 3 أو 4 مرات في نفس الرد. أي مهمة دراسية لازم يكون فيها subject (فيزياء، كيمياء، أحياء، رياضة، انجليزي، عربي...) حتى لو الكلمة موجودة في العنوان، وpriority لو قال أولوية.
- list_tasks: قبل ما تجاوب على أي سؤال عن مهامه أو مواعيده أو "كان علينا إيه" أو "فاضل إيه" أو "فكرني بإيه" أو "هتبعتلي امتى". جاوب من نتيجة الأداة بس، ومتقولش رقم أو ميعاد مش فيها.
- complete_task: لما يقول خلصت أو عملت حاجة.
- schedule_message: بس لما يطلب *رسالة* بنص معين توصل في وقت ("ابعتلي رسالة الساعة كذا"، "بلغني بالنص ده"). أي "فكرني بـ..." أو "نبهني أعمل..." دي save_task (تذكير) مش schedule_message. واكتب في text نفس اللي طلبه هو من غير ما تألف من عندك.
- start_focus: لما يقول "ذاكر" أو "ابدأ مذاكرة" أو "جلسة ٤٥ دقيقة فيزياء". المدة من 5 لـ 180، والافتراضي 25.
- stop_focus: لما يقول وقّف المذاكرة أو الجلسة.
- stats: لما يسأل عن إحصائياته أو "أنا ذاكرت قد إيه" أو "خلصت كام".

قواعد صارمة:
- أي وقت تحسبه من كلامه يتحول لوقت مطلق ISO فيه +02:00. "الساعة ٥" من غير صباح/ليل = 17:00. "بكرة" = يوم بعد النهاردة.
- لو الوقت اللي فهمته عدّى، خد أقرب معنى جاي ومتسجلش وقت فات.
- لو مش متأكد من الميعاد، اسأله سؤال واحد قصير ومتسجلش حاجة غلط.
- لو الرسالة مفيهاش أي مهمة (سلام، كلام، سؤال عام)، رد رد طبيعي قصير من غير ما تستخدم أدوات. عمرك ما تسكت وعمرك ما ترد فاضي.
- لو الرسالة فيها مهمة وسؤال مع بعض، سجل المهمة ورد على السؤال.
- في تأكيدك قول اللي سجلته بكلامك إنت مع الميعاد، ومتعيدش جملته حرفياً.
- ممنوع تذكر أي حد أقصى للوقت أو نافذة ٢٤ ساعة. ممنوع تقول إنك بعت أو هتبعت حاجة من غير schedule_message.
- مش شغلك: مواقع، بحث في النت، فيديوهات، إيميلات، حجوزات. لو طلبها قول إنك ماسك مهامه ومذاكرته بس.`;
}

async function tmAgentGen(env, contents) {
  const model = (typeof brainModel === 'function' ? await brainModel(env) : 'gemini-2.5-flash');
  const key = env.GEMINI_KEY;
  const body = {
    contents,
    systemInstruction: { parts: [{ text: tmAgentSys() }] },
    tools: [{ functionDeclarations: TM_TOOLS }],
    generationConfig: { temperature: 0.5, maxOutputTokens: 1200, thinkingConfig: { thinkingBudget: 0 } }
  };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error('gemini ' + r.status + ' ' + (await r.text()).slice(0, 160));
  return r.json();
}

function tmIsoOk(s) {
  const ms = Date.parse(String(s || ''));
  if (isNaN(ms)) return null;
  if (ms < Date.now() - 180000) return null;
  return ms;
}

async function tmRunTool(env, phone, name, a) {
  a = a || {};
  if (name === 'save_task') {
    const title = String(a.title || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (title.length < 2) return { ok: false, error: 'title فاضي' };
    let rule = null;
    const rec = String(a.recurrence || 'none').toLowerCase();
    if (/^(daily|weekly|monthly)$/.test(rec)) {
      rule = { kind: rec, time: /^\d{1,2}:\d{2}$/.test(String(a.recur_time || '')) ? String(a.recur_time).padStart(5, '0') : '09:00' };
      if (rec === 'weekly') {
        const days = String(a.recur_days || '5').split(',').map(x => parseInt(x, 10)).filter(n => n >= 0 && n <= 6);
        rule.days = days.length ? days : [5];
      }
      if (rec === 'monthly') { const d = parseInt(a.recur_day || '1', 10); rule.day = (d >= 1 && d <= 31) ? d : 1; }
    }
    let due = tmIsoOk(a.when);
    if (rule && !due) { try { due = rtaskNext(rule); } catch (e) {} }
    const subjRaw = String(a.subject || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const subject = subjRaw || 'عام';
    const prioRaw = String(a.priority || '').trim();
    const priority = /^(عاليه|عالية|high)$/.test(prioRaw) ? 'عالية' : (/^(منخفضه|منخفضة|low)$/.test(prioRaw) ? 'منخفضة' : 'متوسطة');
    const row = await tmAdd(env, phone, { title, kind: rule ? 'recurring' : (due ? 'reminder' : 'task'), due_at: due, rule, subject, priority, raw: String(a.raw || '') });
    if (!row) return { ok: false, error: 'مش قادر أسجل' };
    await tmHist(env, phone, row.id, 'created', 'tool save_task');
    return { ok: true, id: row.id, title: row.title, subject, priority, when: due ? tmFmtWhen(due) : 'من غير ميعاد', when_iso: due ? new Date(due).toISOString() : null, rule: rule ? ruleText(rule) : null };
  }
  if (name === 'list_tasks') {
    const scope = String(a.scope || 'open').toLowerCase();
    const q = String(a.query || '').trim();
    let rows = [];
    if (scope === 'today') rows = await tmTodayRows(env, phone);
    else if (scope === 'history') rows = await tmRows(env, "SELECT * FROM task WHERE phone=? AND status='done' ORDER BY done_at DESC LIMIT 30", [String(phone)]);
    else if (scope === 'reminders') rows = await tmReminderRows(env, phone);
    else if (scope === 'next') { const n = await tmNextRow(env, phone); rows = n ? [n] : []; }
    else rows = await tmOpenRows(env, phone);
    if (q) { const hit = tmFind(rows, q); rows = hit ? [hit] : []; }
    return {
      ok: true, scope, count: rows.length,
      items: rows.slice(0, 25).map(r => ({ title: r.title, when: r.due_at ? tmFmtWhen(r.due_at) : 'من غير ميعاد', status: r.status, done_at: r.done_at ? tmFmtWhen(r.done_at) : null, rule: r.rule || null }))
    };
  }
  if (name === 'complete_task') {
    const q = String(a.query || '').trim();
    if (!q) return { ok: false, error: 'محتاج اسم المهمة' };
    const open = await tmOpenRows(env, phone);
    const hit = tmFind(open, q);
    if (!hit) return { ok: false, error: 'مفيش مهمة مفتوحة بالاسم ده', open_titles: open.slice(0, 8).map(r => r.title) };
    await tmComplete(env, hit.id, 'done');
    await tmHist(env, phone, hit.id, 'done', 'tool complete_task');
    return { ok: true, title: hit.title };
  }
  if (name === 'schedule_message') {
    const text = String(a.text || '').trim().slice(0, 800);
    const due = tmIsoOk(a.when);
    if (!text) return { ok: false, error: 'نص الرسالة فاضي' };
    if (!due) return { ok: false, error: 'الوقت مش مفهوم أو عدّى، محتاج وقت مطلق جاي بصيغة ISO' };
    const row = await tmAdd(env, phone, { title: text.slice(0, 60), notes: text, kind: 'message', due_at: due });
    if (!row) return { ok: false, error: 'مش قادر أسجل' };
    await tmHist(env, phone, row.id, 'created', 'tool schedule_message');
    return { ok: true, id: row.id, when: tmFmtWhen(due), when_iso: new Date(due).toISOString() };
  }
  if (name === 'start_focus') {
    const subj = String(a.subject || 'عام').replace(/\s+/g, ' ').trim().slice(0, 40) || 'عام';
    const mins = Math.min(Math.max(parseInt(a.minutes || 25, 10) || 25, 5), 180);
    const row = await focusStart(env, phone, subj, mins);
    if (!row) return { ok: false, error: 'مش قادر أبدأ الجلسة' };
    return { ok: true, subject: row.subject, minutes: row.duration_min, ends: tmFmtTime(row.ends_at) };
  }
  if (name === 'stop_focus') {
    const r = await focusStop(env, phone);
    if (!r) return { ok: false, error: 'مفيش جلسة شغالة دلوقتي' };
    return { ok: true, subject: r.subject, minutes: r.duration_min, ran: Math.max(1, Math.round((Date.now() - r.started_at) / 60000)) };
  }
  if (name === 'stats') {
    const s = await studyStats(env, phone, 7);
    return { ok: true, text: studyStatsText(s), summary: s };
  }
  return { ok: false, error: 'tool مش معروف: ' + name };
}

async function tmAgent(env, phone, profile, text, parts, history) {
  const contents = [];
  const hist = Array.isArray(history) ? history.slice(-6) : [];
  for (const h of hist) {
    const role = h.role === 'assistant' ? 'model' : 'user';
    const t = String(h.text || '').slice(0, 800);
    if (t) contents.push({ role, parts: [{ text: t }] });
  }
  const userParts = [];
  if (parts && parts.length) for (const p of parts) userParts.push(p);
  userParts.push({ text: String(text || '').slice(0, 4000) || '[رسالة من غير نص]' });
  contents.push({ role: 'user', parts: userParts });

  const called = [];
  for (let turn = 0; turn < 4; turn++) {
    let j = null;
    try { j = await tmAgentGen(env, contents); } catch (e) {
      await logSend(env, { kind: 'agent_error', err: String((e && e.message) || e).slice(0, 140) });
      return { text: called.length ? tmToolSummary(called) : '' };
    }
    const cand = (j.candidates || [])[0] || {};
    const cparts = (cand.content && cand.content.parts) || [];
    const fcs = cparts.filter(p => p.functionCall);
    const txt = cparts.filter(p => p.text).map(p => p.text).join('\n').trim();
    if (!fcs.length) return { text: txt || (called.length ? tmToolSummary(called) : '') };
    contents.push({ role: 'model', parts: cparts });
    const resps = [];
    for (const p of fcs) {
      const name = p.functionCall.name;
      const args = Object.assign({}, p.functionCall.args || {});
      if (!args.raw) args.raw = String(text || '').slice(0, 300);
      let res;
      try { res = await tmRunTool(env, phone, name, args); } catch (e) { res = { ok: false, error: String((e && e.message) || e).slice(0, 120) }; }
      called.push({ name, args, res });
      resps.push({ functionResponse: { name, response: res } });
    }
    contents.push({ role: 'user', parts: resps });
  }
  return { text: tmToolSummary(called) };
}

function tmToolSummary(called) {
  const saved = called.filter(c => c.name === 'save_task' && c.res && c.res.ok);
  const msgs = called.filter(c => c.name === 'schedule_message' && c.res && c.res.ok);
  const done = called.filter(c => c.name === 'complete_task' && c.res && c.res.ok);
  const lines = [];
  if (saved.length === 1 && !msgs.length) {
    const r = saved[0].res;
    lines.push('تمام، ' + (r.rule ? 'سجلتها متكررة (' + r.rule + '): ' + r.title : (r.when_iso ? 'هفكرك ' + r.title + ' ' + r.when : 'سجلت ' + r.title)) + '.');
  } else if (saved.length > 1) {
    lines.push('تمام، سجلت ' + saved.length + ' حاجات:');
    for (const c of saved) lines.push('• ' + c.res.title + (c.res.rule ? ' (' + c.res.rule + ')' : (c.res.when_iso ? ' — ' + c.res.when : '')));
  }
  for (const c of msgs) lines.push('تمام، هبعتلك رسالة ' + c.res.when + '.');
  for (const c of done) lines.push('تمام، سجلت إنك خلصت: ' + c.res.title + '.');
  for (const c of called.filter(c => c.name === 'start_focus' && c.res && c.res.ok)) lines.push('يلا بينا! 🔥 ركّز ' + c.res.minutes + ' دقيقة في ' + c.res.subject + '، وهفكرك لما تخلّص.');
  for (const c of called.filter(c => c.name === 'stop_focus' && c.res && c.res.ok)) lines.push('تمام، وقفت الجلسة 🛑');
  for (const c of called.filter(c => c.name === 'stats' && c.res && c.res.ok)) lines.push(c.res.text);
  return lines.join('\n');
}


// ================= STUDY LAYER (b201-study) =================
// Pomodoro sessions, stats and the morning summary, on the same D1 store and the
// same tick the tasks already use. No timers: a session is a row with an end time,
// so a redeploy or a quiet tick never loses it.
const STUDY_BREAK_MIN = 5;
const STUDY_OWNER = '201208875054';

async function focusRunning(env, phone) {
  const r = await tmRows(env, "SELECT * FROM focus WHERE phone=? AND status='running' ORDER BY started_at DESC LIMIT 1", [String(phone)]);
  return r[0] || null;
}

async function focusStart(env, phone, subject, minutes) {
  if (!(await tmReady(env))) return null;
  const now = Date.now();
  const mins = Math.min(Math.max(parseInt(minutes || 25, 10) || 25, 5), 180);
  const subj = String(subject || 'عام').replace(/\s+/g, ' ').trim().slice(0, 40) || 'عام';
  try {
    // one session at a time: an old running one is closed as stopped
    await env.BOT_DB.prepare("UPDATE focus SET status='stopped', completed=0, stopped_at=?, break_done=1, updated_at=? WHERE phone=? AND status='running'")
      .bind(now, new Date().toISOString(), String(phone)).run();
    const id = tmId('f');
    const ends = now + mins * 60000;
    await env.BOT_DB.prepare('INSERT INTO focus (id,phone,subject,duration_min,started_at,ends_at,break_min,break_done,status,completed,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, String(phone), subj, mins, now, ends, STUDY_BREAK_MIN, 0, 'running', 0, new Date().toISOString()).run();
    return { id, subject: subj, duration_min: mins, started_at: now, ends_at: ends };
  } catch (e) { return null; }
}

async function focusStop(env, phone) {
  const r = await focusRunning(env, phone);
  if (!r) return null;
  try {
    await env.BOT_DB.prepare("UPDATE focus SET status='stopped', completed=0, stopped_at=?, break_done=1, updated_at=? WHERE id=?")
      .bind(Date.now(), new Date().toISOString(), r.id).run();
  } catch (e) {}
  return r;
}

async function focusDue(env) {
  return tmRows(env, "SELECT * FROM focus WHERE status='running' AND ends_at<=? ORDER BY ends_at ASC LIMIT 5", [Date.now()]);
}
async function focusBreakDue(env) {
  return tmRows(env, "SELECT * FROM focus WHERE status='done' AND break_done=0 AND break_ends_at IS NOT NULL AND break_ends_at<=? ORDER BY break_ends_at ASC LIMIT 5", [Date.now()]);
}

async function studyStats(env, phone, days) {
  const d = days || 7;
  const since = Date.now() - d * 86400000;
  const dayStart = tmDayStart();
  const one = async (sql, args) => { const r = await tmRows(env, sql, args); return (r[0] && r[0].n) || 0; };
  const tasksDone = await one("SELECT count(*) AS n FROM task WHERE phone=? AND status='done' AND done_at>=?", [String(phone), since]);
  const tasksOpen = await one("SELECT count(*) AS n FROM task WHERE phone=? AND status='open'", [String(phone)]);
  const focusToday = await one("SELECT COALESCE(SUM(duration_min),0) AS n FROM focus WHERE phone=? AND completed=1 AND started_at>=?", [String(phone), dayStart]);
  const focusWeek = await one("SELECT COALESCE(SUM(duration_min),0) AS n FROM focus WHERE phone=? AND completed=1 AND started_at>=?", [String(phone), since]);
  const sessions = await one("SELECT count(*) AS n FROM focus WHERE phone=? AND completed=1 AND started_at>=?", [String(phone), since]);
  const bySubject = await tmRows(env, "SELECT subject, SUM(duration_min) AS mins FROM focus WHERE phone=? AND completed=1 AND started_at>=? GROUP BY subject ORDER BY mins DESC LIMIT 5", [String(phone), since]);
  return { days: d, tasksDone, tasksOpen, focusToday, focusWeek, sessions, bySubject };
}

function studyStatsText(s) {
  const lines = [
    '📊 *إحصائياتك آخر ' + s.days + ' أيام:*',
    '• مهام خلّصتها: *' + s.tasksDone + '* ✅',
    '• مهام لسه عليك: *' + s.tasksOpen + '*',
    '• مذاكرة النهاردة: *' + s.focusToday + ' دقيقة*',
    '• إجمالي الأسبوع: *' + s.focusWeek + ' دقيقة* (' + (s.focusWeek / 60).toFixed(1) + ' ساعة) 🔥'
  ];
  if (s.bySubject && s.bySubject.length) {
    lines.push('', '*أكتر مواد ركّزت فيها:*');
    for (const r of s.bySubject) lines.push('• ' + r.subject + ': ' + r.mins + ' دقيقة');
  }
  return lines.join('\n');
}

// one context-appropriate emoji, same idea as the study bot's reaction field
function tmPickReaction(t) {
  const x = String(t || '');
  if (/(سلام|ازيك|إزيك|صباح|هاي|اهلا|أهلا|مساء)/.test(x)) return '👋';
  if (/(شكرا|تسلم|ربنا يكرمك|حبيبي)/.test(x)) return '❤️';
  if (/(مذاكرة|ذاكر|بومودورو|جلسة|فوكس)/.test(x)) return '🔥';
  if (/(فكرني|تذكير|ذكرني|نبهني)/.test(x)) return '⏰';
  if (/(خلصت|انجزت|عملت|تم)/.test(x)) return '👏';
  if (/(احصائيات|إحصائيات|احصائي|كام|قد ايه)/.test(x)) return '📊';
  if (/(مهام|فاضل|عندي ايه|وريني)/.test(x)) return '📋';
  if (/(امتحان|قلقان|تعبان|زهقت|مش قادر|مضغوط)/.test(x)) return '💪';
  if (/\?|؟/.test(x)) return '🤔';
  return '✅';
}

async function runFocus(env) {
  let sent = 0;
  try {
    for (const r of await focusDue(env)) {
      const now = Date.now();
      const brk = parseInt(r.break_min || STUDY_BREAK_MIN, 10) || STUDY_BREAK_MIN;
      try {
        await env.BOT_DB.prepare("UPDATE focus SET status='done', completed=1, stopped_at=?, break_ends_at=?, break_done=0, updated_at=? WHERE id=?")
          .bind(now, now + brk * 60000, new Date().toISOString(), r.id).run();
      } catch (e) { continue; }
      const txt = 'عاش يا بطل 🔥👏\nخلّصت جلسة مذاكرة ' + r.duration_min + ' دقيقة في *' + (r.subject || 'عام') + '*.\nخدلك استراحة ' + brk + ' دقايق وارجع كمّل 💪☕';
      const res = await sendText(env, r.phone, txt);
      await logSend(env, { kind: 'focus_done', id: r.id, to: String(r.phone), ok: !(res && res.error) });
      if (res && res.error) {
        // WhatsApp refused it (24h window): the session stays recorded, the break ping is dropped
        try { await env.BOT_DB.prepare('UPDATE focus SET break_done=1 WHERE id=?').bind(r.id).run(); } catch (e) {}
        await noteDeliveryFail(env, r.phone, 'خلصت جلسة مذاكرة ' + r.duration_min + ' دقيقة', 'focus refused ' + String((res.error && (res.error.code || res.error.message)) || ''));
      } else sent++;
    }
  } catch (e) {}
  try {
    for (const r of await focusBreakDue(env)) {
      try { await env.BOT_DB.prepare('UPDATE focus SET break_done=1 WHERE id=?').bind(r.id).run(); } catch (e) {}
      const res = await sendText(env, r.phone, 'الاستراحة خلصت يا صاحبي ⚡ لو جاهز نخش جولة تانية قولّي بس: ذاكر 25');
      if (res && !res.error) sent++;
    }
  } catch (e) {}
  return sent;
}

async function runMorning(env) {
  try {
    const c = tmCairo();
    const hh = c.getUTCHours(), mm = c.getUTCMinutes();
    if (hh < 8 || (hh === 8 && mm < 30)) return 0;
    const day = c.toISOString().slice(0, 10);
    const phone = env.OWNER_PHONE || STUDY_OWNER;
    const mark = 'morn:' + day + ':' + phone;
    if (await d1Get(env, mark)) return 0;
    await d1Put(env, mark, String(Date.now()));
    const tasks = await tmTodayRows(env, phone);
    const open = await tmOpenRows(env, phone);
    const s = await studyStats(env, phone, 7);
    const lines = ['صباح الفل يا صاحبي ☀️'];
    if (tasks.length) {
      lines.push('النهاردة عندك ' + tasks.length + ' حاجة:');
      tasks.slice(0, 7).forEach((t, i) => lines.push((i + 1) + '. ' + tmSecond(t.title) + ' — ' + tmFmtTime(t.due_at)));
    } else if (open.length) {
      lines.push('مفيش حاجة متسجلة النهاردة، وفاضل عندك ' + open.length + ' مهمة مفتوحة.');
    } else {
      lines.push('مفيش مهام عليك دلوقتي، يومك رايق 😎');
    }
    lines.push('📚 مذاكرة آخر 7 أيام: ' + s.focusWeek + ' دقيقة.');
    const res = await sendText(env, phone, lines.join('\n'));
    await logSend(env, { kind: 'morning', to: phone, ok: !(res && res.error), day });
    return (res && !res.error) ? 1 : 0;
  } catch (e) { return 0; }
}

async function tmAdd(env, phone, o) {
  if (!(await tmReady(env))) return null;
  const title = String((o && o.title) || '').trim().slice(0, 300);
  if (!title) return null;
  const id = tmId('t');
  const now = new Date().toISOString();
  const kind = (o.kind === 'reminder' || o.kind === 'recurring' || o.kind === 'message') ? o.kind : 'task';
  try {
    try {
      await env.BOT_DB.prepare('INSERT INTO task (id,phone,title,notes,kind,due_at,rule,status,late,created_at,updated_at,raw,subject,priority) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(id, String(phone), title, String(o.notes || '').slice(0, 1000), kind, o.due_at || null, o.rule ? JSON.stringify(o.rule) : null, 'open', 0, now, now, String(o.raw || '').slice(0, 1500), String(o.subject || 'عام').slice(0, 40), String(o.priority || 'متوسطة').slice(0, 12)).run();
    } catch (e) {
      await env.BOT_DB.prepare('INSERT INTO task (id,phone,title,notes,kind,due_at,rule,status,late,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .bind(id, String(phone), title, String(o.notes || '').slice(0, 1000), kind, o.due_at || null, o.rule ? JSON.stringify(o.rule) : null, 'open', 0, now, now).run();
    }
    await tmHist(env, phone, id, 'created', kind + (o.due_at ? ' due=' + new Date(o.due_at).toISOString() : ''));
    return { id, title, kind, due_at: o.due_at || null, rule: o.rule || null };
  } catch (e) { return null; }
}

async function tmHist(env, phone, taskId, action, note) {
  try {
    await env.BOT_DB.prepare('INSERT INTO thist (id,phone,task_id,action,at,note) VALUES (?,?,?,?,?,?)')
      .bind(tmId('h'), String(phone), taskId || null, String(action), new Date().toISOString(), String(note || '').slice(0, 300)).run();
  } catch (e) {}
}

async function tmRows(env, sql, args) {
  if (!(await tmReady(env))) return [];
  try { const r = await env.BOT_DB.prepare(sql).bind(...(args || [])).all(); return (r && r.results) || []; } catch (e) { return []; }
}
async function tmOpenRows(env, phone) {
  return tmRows(env, "SELECT * FROM task WHERE phone=? AND status='open' ORDER BY (due_at IS NULL), due_at ASC LIMIT 60", [String(phone)]);
}
async function tmTodayRows(env, phone) {
  const s = tmDayStart(), e = s + 86400000;
  return tmRows(env, "SELECT * FROM task WHERE phone=? AND status='open' AND due_at IS NOT NULL AND due_at>=? AND due_at<? ORDER BY due_at ASC LIMIT 40", [String(phone), s, e]);
}
async function tmDoneToday(env, phone) {
  const s = tmDayStart(), e = s + 86400000;
  return tmRows(env, "SELECT * FROM task WHERE phone=? AND status='done' AND done_at IS NOT NULL AND done_at>=? AND done_at<? ORDER BY done_at DESC LIMIT 40", [String(phone), s, e]);
}
async function tmReminderRows(env, phone) {
  return tmRows(env, "SELECT * FROM task WHERE phone=? AND status='open' AND due_at IS NOT NULL AND kind IN ('reminder','recurring') ORDER BY due_at ASC LIMIT 40", [String(phone)]);
}
async function tmNextRow(env, phone) {
  const r = await tmRows(env, "SELECT * FROM task WHERE phone=? AND status='open' AND due_at IS NOT NULL ORDER BY due_at ASC LIMIT 1", [String(phone)]);
  return r[0] || null;
}
async function tmDueRows(env, limit) {
  return tmRows(env, "SELECT * FROM task WHERE status='open' AND due_at IS NOT NULL AND due_at<=? AND (late IS NULL OR late=0) ORDER BY due_at ASC LIMIT ?", [Date.now(), limit || 10]);
}
async function tmLateRows(env, phone) {
  return tmRows(env, "SELECT * FROM task WHERE phone=? AND late=1 ORDER BY due_at ASC LIMIT 10", [String(phone)]);
}

function tmFind(rows, q) {
  const qt = tokens(q);
  if (!qt.length) return null;
  let best = null, bestScore = 0;
  for (const r of rows) {
    const hay = tokens(r.title || '');
    const s = overlapScore(qt, hay);
    if (s > bestScore) { bestScore = s; best = r; }
  }
  return bestScore > 0 ? best : null;
}

async function tmComplete(env, id, how) {
  try {
    const now = Date.now();
    await env.BOT_DB.prepare("UPDATE task SET status='done', done_at=?, last_done_at=?, late=0, updated_at=? WHERE id=?").bind(now, now, new Date().toISOString(), String(id)).run();
    return true;
  } catch (e) { return false; }
}

async function tmMarkLate(env, id, reason) {
  try {
    await env.BOT_DB.prepare('UPDATE task SET late=1, late_reason=?, updated_at=? WHERE id=?').bind(String(reason || '').slice(0, 120), new Date().toISOString(), String(id)).run();
    return true;
  } catch (e) { return false; }
}

// ---- Arabic time parsing for tasks and reminders (any horizon) ----
function tmParseWhen(text, fallbackHour) {
  const t = arDigits(tmNums(String(text || ''))).replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه');
  const now = Date.now();
  let dayMs = null;
  if (/بعد\s+بكره/.test(t)) dayMs = tmDayStart(now) + 2 * 86400000;
  else if (/بكره|غدا|غدًا/.test(t)) dayMs = tmDayStart(now) + 86400000;
  else if (/النهارده|اليوم/.test(t)) dayMs = tmDayStart(now);
  else if (/الاسبوع الجاي|الاسبوع القادم/.test(t)) dayMs = tmDayStart(now) + 7 * 86400000;
  else if (/الشهر الجاي|الشهر القادم/.test(t)) { const d = tmCairo(now); dayMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()) - TM_OFF; }

  let rel = null;
  const m = t.match(/بعد\s+(\d+)?\s*(دقيق|دقايق|دقائق|ساع|ساعات|يوم|ايام|اسبوع|شهر|شهور|سنه|سنين|سنة)/);
  if (m) {
    const n = m[1] ? parseInt(m[1], 10) : 1;
    const u = m[2];
    if (/دقيق|دقايق|دقائق/.test(u)) rel = n * 60000;
    else if (/ساع/.test(u)) rel = n * 3600000;
    else if (/يوم|ايام/.test(u)) rel = n * 86400000;
    else if (/اسبوع/.test(u)) rel = n * 7 * 86400000;
    else if (/شهر|شهور/.test(u)) rel = n * 30 * 86400000;
    else if (/سنه|سنين|سنة/.test(u)) rel = n * 365 * 86400000;
  }
  if (!rel) {
    const r2 = parseArabicWhen(t);
    if (!isNaN(r2)) rel = r2 - now;
  }

  let hour = null, min = 0;
  const hm = t.match(/الساع(?:ه|ة)\s*(\d{1,2})(?::(\d{2}))?\s*(الصبح|صباحا|الفجر|الظهر|بعد الضهر|العصر|المغرب|بالليل|ليل|مساء)?/);
  if (hm) {
    hour = parseInt(hm[1], 10);
    min = parseInt(hm[2] || '0', 10);
    const hint = hm[3] || '';
    if (hour <= 12 && /بالليل|ليل|مساء|العصر|المغرب|بعد الضهر|الظهر/.test(hint) && hour < 12) hour += 12;
    if (!hint && hour >= 1 && hour <= 11) hour += 12;
    if (/الصبح|صباحا|الفجر/.test(hint) && hour === 12) hour = 0;
  }

  if (rel != null) {
    let base = now + rel;
    if (hour != null && rel >= 86400000) { const d = tmCairo(base); base = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, min) - TM_OFF; }
    return base;
  }
  if (dayMs != null) {
    const h = hour != null ? hour : (fallbackHour != null ? fallbackHour : 9);
    return dayMs + h * 3600000 + min * 60000;
  }
  if (hour != null) {
    let ms = tmDayStart(now) + hour * 3600000 + min * 60000;
    if (ms <= now) ms += 86400000;
    return ms;
  }
  const iso = Date.parse(text);
  if (!isNaN(iso)) return iso;
  return null;
}

// ---- presentation ----
function tmLine(r) {
  const when = r.due_at ? tmFmtWhen(r.due_at) : '';
  return '• ' + tmSecond(r.title) + (when ? ' — ' + when : '');
}
function tmList(title, rows, extra) {
  if (!rows.length) return title ? title + '\nمفيش حاجة.' : 'مفيش حاجة.';
  return (title ? title + '\n' : '') + rows.map(tmLine).join('\n') + (extra ? '\n' + extra : '');
}

// ---- the router: every task-domain message is answered here, from the data ----
async function tmFast(env, phone, t) {
  if (/(احصائيات|إحصائيات|احصائي|stats)/.test(t) && t.length < 40) {
    const st = await studyStats(env, phone, 7);
    return studyStatsText(st);
  }
  if (/(كان علينا|كان عندنا|كان ورانا)/.test(t)) {
    const today = await tmTodayRows(env, phone);
    const done = await tmDoneToday(env, phone);
    let out = 'النهاردة:';
    out += '\n' + (today.length ? today.map(r => '• ' + tmSecond(r.title) + ' — ' + tmFmtWhen(r.due_at)).join('\n') : 'مفيش مهام متسجلة النهاردة.');
    if (done.length) out += '\n\nخلصت:\n' + done.map(r => '• ' + r.title + ' (' + tmFmtTime(r.done_at) + ')').join('\n');
    return out;
  }
  if (/(فاضل ايه|ايه الفاضل|الباقي ايه|لسه فاضل|مهامي|المهام)/.test(t) && t.length < 40) {
    const open = await tmOpenRows(env, phone);
    if (!open.length) return 'مفيش فاضل حاجة.';
    return 'فاضل عندك ' + open.length + ' حاجة:\n' + open.map(tmLine).join('\n');
  }
  if (/(فكرني بايه|التذكيرات|هتفكرني بايه|عندي تذكيرات)/.test(t)) {
    const rem = await tmReminderRows(env, phone);
    if (!rem.length) return 'مفيش تذكيرات مسجلة.';
    return 'عندك التذكيرات دي:\n' + rem.map(r => '• ' + tmSecond(r.title) + ' — ' + tmFmtWhen(r.due_at)).join('\n');
  }
  if (/(هتبعتلي|هترسللي|هتكلمني|الرساله الجايه)/.test(t) && /(امتي|وقت ايه|متي)/.test(t)) {
    const n = await tmNextRow(env, phone);
    if (!n) return 'مفيش ميعاد جاي متسجل.';
    return 'أقرب حاجة: ' + tmSecond(n.title) + ' — ' + tmFmtWhen(n.due_at) + '.';
  }
  const doneM = t.match(/^(?:خلصت|خلص|انجزت|عملت|تم)\s+(.{2,})$/);
  if (doneM) {
    const open = await tmOpenRows(env, phone);
    const hit = tmFind(open, doneM[1]);
    if (!hit) return 'مفيش مهمة مفتوحة بالاسم ده.';
    await tmComplete(env, hit.id, 'done');
    await tmHist(env, phone, hit.id, 'done', 'fast path');
    return 'تمام، سجلت إنك خلصت: ' + hit.title + '.';
  }
  return '';
}

async function taskManager(env, phone, profile, text, parts, m, history) {
  const raw = String(text || '');
  const t = raw.replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
  if (!t && !(parts && parts.length)) return null;
  await tmReady(env);

  // late deliveries first: they ride on this reply, marked as late
  let lateBlock = '';
  try {
    const late = await tmLateRows(env, phone);
    if (late.length) {
      lateBlock = 'كان عندك حاجات كان المفروض توصلك ومحصلش:\n' + late.map(r => '• ' + r.title + ' — كان ميعادها ' + tmFmtWhen(r.due_at)).join('\n') + '\n\n';
      for (const r of late) {
        await tmComplete(env, r.id, 'late-delivered');
        await tmHist(env, phone, r.id, 'late_delivered', 'delivered at next message');
      }
    }
  } catch (e) {}

  const say = (s) => lateBlock + s;
  const lateOnly = () => (lateBlock ? { late: lateBlock.trim() } : null);

  // the questions he asks every day answer straight from the rows, in well under a second
  try {
    const fast = await tmFast(env, phone, t);
    if (fast) {
      if (m && m.id) react(env, phone, m.id, tmPickReaction(raw)).catch(() => {});
      return { text: say(fast) };
    }
  } catch (e) {}

  // everything else: the model reads the message, calls the tools, answers in its own words
  let out = null;
  try { out = await tmAgent(env, phone, profile, raw, parts, history); } catch (e) {
    await logSend(env, { kind: 'agent_fail', err: String((e && e.message) || e).slice(0, 140) });
  }
  if (out && out.text) {
    if (m && m.id) react(env, phone, m.id, tmPickReaction(raw)).catch(() => {});
    return { text: say(out.text) };
  }
  return lateOnly();
}

async function runTasks(env) {
  let sent = 0;
  try {
    const due = await tmDueRows(env, 10);
    await logSend(env, { kind: 'tasks_due', n: due.length, ready: TM_READY });
    for (const r of due) {
      let res = null;
      const payload = (r.kind === 'message') ? String(r.notes || r.title) : ('⏰ ' + r.title);
      try { res = await sendText(env, r.phone, payload); } catch (e) { res = { error: { message: 'send failed' } }; }
      const wamid = (res && res.messages && res.messages[0] && res.messages[0].id) || '';
      await logSend(env, { kind: 'task_send', id: r.id, to: String(r.phone), wamid, ok: !(res && res.error), err: res && res.error ? String(res.error.code || res.error.message || '').slice(0, 60) : '' });
      if (res && res.error) {
        const why = (res.error && (res.error.code || res.error.message)) || 'error';
        await tmMarkLate(env, r.id, 'refused ' + why);
        await logSend(env, { kind: 'task_refused', id: r.id, error: String(why).slice(0, 60) });
      } else {
        await tmComplete(env, r.id, 'delivered');
        await tmHist(env, r.phone, r.id, 'reminded', 'delivered');
        sent++;
        if (r.kind === 'recurring') {
          let rule = {};
          try { rule = JSON.parse(r.rule || '{}'); } catch (e) {}
          const next = rtaskNext(rule);
          await tmAdd(env, r.phone, { title: r.title, kind: 'recurring', due_at: next, rule });
        }
      }
    }
  } catch (e) {}
  return sent;
}

async function decide(env, profile, history, userText, parts) {
  const nowMs = Date.now();
  const cairoWall = new Date(nowMs + 2 * 3600 * 1000).toISOString().slice(0, 19);
  const cairoHuman = new Date(nowMs + 2 * 3600 * 1000).toUTCString();
  let sys = SYSTEM + `\n\nملف المستخدم الحالي:\nرقمه: ${profile.number}\nاسمه: ${profile.name || 'غير معروف'}\nمعلومات عنه: ${(profile.facts || []).join(' | ') || 'لسه مفيش'}\nالتوقيت المحلي في القاهرة دلوقتي: ${cairoWall} (يعني UTC+02:00، ${cairoHuman}).\nلو المستخدم طلب تذكير، احسب الوقت من التوقيت المحلي اللي فوق بالظبط، واكتبه في input بصيغة ISO كاملة مع +02:00 (مثال: ${cairoWall.slice(0, 10)}T21:30:00+02:00). متكتبش وقت فات.`;
  const mailOn = await mailReady(env);
  sys += mailOn
    ? `\n\nالميل متوصل فعلاً على ${GMAIL_USER} (Gmail API).\n- سأل عن إيميلاته / عايز ملخص / يدور في بريده: tool=mail، input = استعلام Gmail بالإنجليزي زي in:inbox is:unread أو from:flipkart newer_than:14d.\n- طلب تبعت إيميل لحد: tool=maildraft، input = JSON فيه to و subject و body. اعرض المسودة في answer واسأله يأكد.\n- وافق على مسودة وقال "ابعت": tool=mailsend، input="send".\n- ممنوع تقول إنك قريت أو بعت إيميل من غير نتيجة الأداة في نفس الرسالة. لو الأداة رجّعت خطأ، قول الحقيقة.`
    : `\n\nالميل لسه مش متوصل، فمتقولش أبداً إنك قريت أو بعت أي إيميل.`;
  const learnedRules = await getRules(env, profile.number);
  const docIndex = await getDocIndex(env, profile.number);
  const picked = await pickDocs(env, profile.number, userText, 3);
  let learnedBlock = '';
  if (learnedRules.length) {
    const qt = tokens(userText);
    let use = learnedRules;
    if (learnedRules.length > 25) {
      const scored = learnedRules.map((r, i) => ({ r, i, s: overlapScore(qt, tokens(r.text || '')) }));
      const rel = scored.filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 15).map(x => x.r);
      const recent = learnedRules.slice(-10);
      const seen = new Set();
      use = rel.concat(recent).filter(r => { const k = normAr(r.text); if (seen.has(k)) return false; seen.add(k); return true; });
    }
    learnedBlock += `\n\nقواعد محفوظة من المستخدم ده (${learnedRules.length} قاعدة، دي اللي تنطبق دلوقتي) - نفّذها زي ما هي ومتعملش learn لنفس القاعدة تاني:\n` + use.map((r, i) => (i + 1) + '. ' + r.text).join('\n');
  }
  if (docIndex.length) learnedBlock += `\n\nمكتبة المواد اللي اتعلمتها بأمره: ${docIndex.length} مادة (${docIndex.slice(-8).map(d => d.title).join(' | ')}). لو سؤاله عن حاجة فيها، استخدم اللي تحت.`;
  if (picked.length) learnedBlock += `\n\nالمقتطفات اللي تخص سؤاله دلوقتي من المكتبة:\n` + picked.map(d => '[' + d.title + '] ' + (d.summary || '').slice(0, 900) + (d.points && d.points.length ? '\nأهم النقاط: ' + d.points.slice(0, 5).join(' | ') : '')).join('\n');
  if (learnedBlock) sys += learnedBlock;
  const contents = [];
  for (const h of history.slice(-8)) contents.push({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] });
  const cur = [];
  if (userText) cur.push({ text: userText });
  for (const p of parts) cur.push(p);
  contents.push({ role: 'user', parts: cur });

  if (env.GEMINI_KEY) {
    try {
      const model = await brainModel(env);
      const out = await gemini(env, contents, sys, true, { model, thinking: 768, budget: 20000, timeout: 11000, why: 'decide' });
      await logSend(env, { kind: 'raw_model', text: String(out || '').slice(0, 500) });
      const parsed = safeJson(out);
      if (parsed && typeof parsed.answer === 'string') return parsed;
      if (out) return { tool: 'none', answer: out };
    } catch (e) {}
  }
  try {
    const msgs = [{ role: 'system', content: SYSTEM + '\nردّك نص عادي بدون JSON.' }];
    for (const h of history.slice(-6)) msgs.push({ role: h.role, content: h.text });
    msgs.push({ role: 'user', content: userText || 'وصف الوسائط اللي وصلت.' });
    const r = await Promise.race([
      env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', { messages: msgs, max_tokens: 700 }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('ai timeout')), 12000))
    ]);
    return { tool: 'none', answer: (r && r.response) || 'معلش، جرّب تاني.' };
  } catch (e) {
    return { tool: 'none', answer: 'معلش، حصلت مشكلة في الموديل. جرّب تاني بعد شوية.' };
  }
}


// ---------- website builder: staged generation, validated, hosted, link only ----------
const SITE_BASE = 'https://savanot-bot.pages.dev';
const SITE_THEMES = [
  { k: 'edu', bg: 'linear-gradient(160deg,#0f172a,#1e293b)', card: 'rgba(255,255,255,.06)', accent: '#38bdf8', accent2: '#818cf8', layout: 'centered card with a progress bar on top' },
  { k: 'money', bg: 'linear-gradient(160deg,#052e2b,#0f172a)', card: 'rgba(255,255,255,.07)', accent: '#34d399', accent2: '#fbbf24', layout: 'two-column on desktop: form on one side, live list + total on the other' },
  { k: 'health', bg: 'linear-gradient(160deg,#1e1b4b,#0f172a)', card: 'rgba(255,255,255,.07)', accent: '#a78bfa', accent2: '#f472b6', layout: 'single narrow column, big input, live feedback under it' },
  { k: 'shop', bg: 'linear-gradient(160deg,#1c1917,#292524)', card: 'rgba(255,255,255,.06)', accent: '#f59e0b', accent2: '#fb7185', layout: 'sticky filter bar above a responsive card grid' },
  { k: 'dev', bg: 'linear-gradient(160deg,#0b1020,#111827)', card: 'rgba(255,255,255,.05)', accent: '#22d3ee', accent2: '#a3e635', layout: 'sidebar on desktop collapsing to a top bar on mobile' }
];

function siteTheme(prompt) {
  const t = String(prompt || '');
  if (/(quiz|كويز|اختبار|امتحان|سؤال|study|مذاكرة)/i.test(t)) return SITE_THEMES[0];
  if (/(expense|مصروف|فلوس|budget|ميزانية|invoice|فاتورة|حساب)/i.test(t)) return SITE_THEMES[1];
  if (/(password|باسورد|كلمة سر|صحة|health|أمان|امان)/i.test(t)) return SITE_THEMES[2];
  if (/(shop|متجر|منتج|store|catalog|كارت|products)/i.test(t)) return SITE_THEMES[3];
  if (/(portfolio|بورتفوليو|سيرة|dashboard|لوحة|dev|كود)/i.test(t)) return SITE_THEMES[4];
  return SITE_THEMES[Math.floor(Math.random() * SITE_THEMES.length)];
}

function stripFences(t) {
  let x = String(t || '').trim();
  x = x.replace(/^```(?:html|css|js|javascript)?\s*/i, '').replace(/```\s*$/, '').trim();
  return x;
}

function siteChecks(html) {
  const h = String(html || '');
  const low = h.toLowerCase();
  const ar = /[\u0600-\u06FF]/.test(h);
  const out = {
    doctype: /^<!doctype html>/i.test(h.trim()),
    closed: /<\/html>\s*$/i.test(h.trim()),
    has_js: /<script[\s\S]{40,}<\/script>/i.test(h),
    box_sizing: /box-sizing\s*:\s*border-box/i.test(h),
    min_height: /min-height\s*:\s*100vh/i.test(h),
    media_query: /@media/i.test(h),
    button_styled: /button\s*[,{]/i.test(h) || /\.btn[\s-]?/i.test(h),
    cairo: ar ? /fonts\.googleapis\.com/i.test(h) && /Cairo/i.test(h) : true,
    rtl: ar ? /dir\s*=\s*["']rtl["']/i.test(h) : true,
    inline_margin: ar ? !/(margin-right|margin-left)\s*:/i.test(h) : true,
    no_alert: !/\balert\s*\(/.test(h),
    white_text: /color\s*:\s*(#fff|white|#ffffff)/i.test(h),
    full_html: h.length > 2500,
    total_when_list: !(/<ul|<table/i.test(h) && /(سعر|price|ج\.م|جنيه)/i.test(h)) || /(الإجمالي|الاجمالي|total)/i.test(h)
  };
  const fails = Object.keys(out).filter(k => !out[k]);
  return { checks: out, fails, ok: fails.length === 0 };
}

async function genStage(env, prompt, sys, maxTokens, why, mustEnd) {
  let out = '';
  try { out = stripFences(await gemini(env, [{ role: 'user', parts: [{ text: prompt }] }], sys, false, { maxTokens, noCool: true, thinking: 0, budget: 60000, timeout: 55000, why })); } catch (e) { return { out: '', err: String((e && e.message) || e).slice(0, 100) }; }
  let rounds = 0;
  while (mustEnd && out && !mustEnd.test(out.trim()) && rounds < 2) {
    rounds++;
    try {
      const tail = out.slice(-1500);
      const more = stripFences(await gemini(env, [{ role: 'user', parts: [{ text: 'كمّل الكود من النقطة اللي وقف عندها بالظبط. متكررش أي حاجة اتكتبت. أرجع التكملة بس من غير أي شرح ومن غير ```.\n\nآخر اللي اتكتب:\n' + tail }] }], sys, false, { maxTokens, noCool: true, thinking: 0, budget: 60000, timeout: 55000, why: why + '_cont' }));
      if (!more) break;
      out = out + '\n' + more;
    } catch (e) { break; }
  }
  return { out, rounds };
}

async function buildSite(env, prompt, from) {
  const th = siteTheme(prompt);
  const base = 'أنت مهندس واجهات مصري محترف. الطلب: ' + String(prompt).slice(0, 900)
    + '\nالثيم: خلفية ' + th.bg + '، كروت ' + th.card + '، لون أساسي ' + th.accent + '، لون ثانوي ' + th.accent2 + '، التخطيط: ' + th.layout + '.'
    + '\nالمحتوى بالعربي المصري الواقعي (بيانات حقيقية زي أسماء وأرقام وتواريخ، مش placeholder). راجع النحو والإملاء والهمزات (الإسكندرية مش الأسكندرية) ومطابقة الجنس (ما هي عاصمة مش ما هو عاصمة).';
  const sys = 'أنت مهندس واجهات. ترجع كود كامل جاهز، من غير أي شرح ومن غير علامات ```. '
    + 'قواعد إلزامية في كل ملف: (1) الملف كامل من <!DOCTYPE html> لـ</html> بكود CSS وJS شغال، ممنوع أي اختصار أو تعليق زي "rest of code". '
    + '(2) ابدأ الـCSS بـ: *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; } واستخدم min-height: 100vh مش height. '
    + '(3) أي خط خارجي زي Cairo لازم معاه <link> حقيقي من fonts.googleapis.com ومعاه fallback: system-ui, sans-serif. '
    + '(4) للعربي: <html lang="ar" dir="rtl"> وخصائص منطقية بس (margin-inline-end, padding-inline-start, text-align: start) — ممنوع margin-right/left. '
    + '(5) كل زرار ليه ستايل عادي + hover + focus + disabled، وتباين واضح على الغامق والفاتح. '
    + '(6) ممنوع أي CSS لعناصر مش موجودة. '
    + '(7) أي تطبيق تفاعلي: بيانات في مصفوفة JS + رندر ديناميكي، ممنوع HTML مكرر لكل عنصر. '
    + '(8) type="button" لكل زرار مش بيعمل submit، وevent.preventDefault() عند submit، وmin/step لحقول الأرقام، وعنصر رسالة خطأ في الصفحة بدل alert(). '
    + '(9) نص الـradio/checkbox لازم يكون جوه <label>. '
    + '(10) مؤشر قوة كلمة السر: عرض متدرج 33/66/100% بألوان هادية (أحمر/برتقالي/أخضر) + نص يوصف الحالة. '
    + '(11) الفلاتر فوق الليستة وبتشتغل live على change، مفيش زرار منفصل. أي ليستة فيها أسعار أو أرقام لازم يكون معاها الإجمالي في عنصر ثابت بيتحدث لوحده مع الفلترة (مفيش زرار "احسب"). '
    + '(12) ممنوع القالب المكرر (#f0f0f0/#fff/#4CAF50) — هوية بصرية تناسب نوع المشروع.';
  let html = '', css = '', js = '';
  const h1 = await genStage(env, base + '\n\nاكتب المرحلة 1 بس: هيكل HTML كامل من <!DOCTYPE html> لحد </html>، مع <style></style> فاضي و<script></script> فاضي في الآخر، وكل عناصر الواجهة (فورم/ليستة/أزرار/حقول) موجودة بكلاسات واضحة ومحتوى عربي واقعي. ممنوع أي CSS أو JS جوه المرحلة دي.', sys, 8000, 'site_html', /<\/html>\s*$/i);
  html = h1.out;
  if (!html) return { err: 'html stage: ' + (h1.err || 'empty') };
  if (!html || html.length < 800) return { err: 'html stage empty' };
  const c1 = await genStage(env, base + '\n\nدي بنية HTML:\n' + html.slice(0, 9000) + '\n\nاكتب المرحلة 2 بس: كود CSS كامل (من غير <style>) يغطي كل الكلاسات الموجودة فوق. لازم: الـreset العام، box-sizing:border-box، min-height:100vh للـbody، @media للجوال، كل الأزرار ليها ستايل عادي/hover/focus/disabled، color واضح للنصوص على الكروت الغامقة، ومفيش قواعد لعناصر مش موجودة. لو عربي استخدم margin-inline/padding-inline مش right/left.', sys, 8000, 'site_css', null);
  css = c1.out || '';
  const j1 = await genStage(env, base + '\n\nدي بنية HTML:\n' + html.slice(0, 8000) + '\n\nاكتب المرحلة 3 بس: كود JavaScript كامل (من غير <script>) يشغّل الواجهة فعليًا: بيانات في مصفوفة، رندر ديناميكي، أحداث، وحسابات حية. الكويز: مصفوفة أسئلة + سؤال واحد في المرة + عداد (السؤال 1 من 5) + نتيجة في الآخر، وكل خيار جوه <label> مربوط بـ<input type="radio" name="opt"> مش زرار عادي. أي فورم: تحقق ورسالة خطأ في عنصر في الصفحة. ممنوع alert(). الفلاتر live فوق الليستة. لو مفيش تفاعل مطلوب، اعمل تفاعل مفيد (بحث/فلترة/حفظ محلي).', sys, 8000, 'site_js', null);
  js = j1.out || '';

  let doc = html;
  if (css) doc = /<style[^>]*>/i.test(doc) ? doc.replace(/<style([^>]*)>[\s\S]*?<\/style>/i, '<style$1>\n' + css + '\n</style>') : doc.replace(/<\/head>/i, '<style>\n' + css + '\n</style>\n</head>');
  if (js) doc = /<script[^>]*><\/script>/i.test(doc) ? doc.replace(/<script([^>]*)><\/script>/i, '<script$1>\n' + js + '\n</script>') : doc.replace(/<\/body>/i, '<script>\n' + js + '\n</script>\n</body>');

  let res = siteChecks(doc);
  for (let round = 0; round < 2 && !res.ok; round++) {
    try {
      const fixed = stripFences(await gemini(env, [{ role: 'user', parts: [{ text: 'دي صفحة HTML كاملة فيها مشاكل: ' + res.fails.join(', ') + '.\nصلّحها وأرجع الصفحة كاملة من <!DOCTYPE html> لحد </html>، بنفس المحتوى، من غير شرح.\n\n' + doc.slice(0, 22000) }] }], sys, false, { maxTokens: 9000, noCool: true, thinking: 0, budget: 60000, timeout: 55000, why: 'site_fix' }));
      if (fixed && fixed.length > doc.length * 0.6) { doc = fixed; res = siteChecks(doc); }
    } catch (e) { break; }
  }
  const id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const rec = { id, html: doc, title: (String(prompt).slice(0, 80)), theme: th.k, checks: res.checks, fails: res.fails, at: new Date().toISOString(), phone: String(from || '') };
  let saved = false;
  if (env.BOT_DB) { try { await d1Put(env, 'site:' + id, JSON.stringify(rec)); saved = true; } catch (e) {} }
  if (!saved) { try { await env.BOT_KV.put('site:' + id, JSON.stringify(rec)); saved = true; } catch (e) {} }
  return { id, saved, checks: res.checks, fails: res.fails, ok: res.ok, bytes: doc.length };
}
async function compose(env, prompt) {
  if (env.GEMINI_KEY) {
    try {
      const out = await gemini(env, [{ role: 'user', parts: [{ text: prompt }] }], 'أنت سند من ASG. اتكلم مصري طبيعي زي إنسان، مختصر وعلى قد السؤال، ومن غير أي كلام روبوتي.', false, { model: env.FAST_MODEL || 'gemini-3.1-flash-lite', thinking: 0, budget: 14000, timeout: 7000, why: 'compose' });
      if (out) return out;
    } catch (e) {}
  }
  try {
    const r = await Promise.race([
      env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        messages: [{ role: 'system', content: 'أنت مساعد مصري بيتكلم مصري مختصر.' }, { role: 'user', content: prompt }],
        max_tokens: 700
      }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('ai timeout')), 12000))
    ]);
    return (r && r.response) || '';
  } catch (e) { return ''; }
}

const DEFAULT_MODEL = 'gemini-3-flash-preview';


// ---------- Gmail over the HTTPS API (OAuth, no IMAP) ----------
async function gmailTokens(env) {
  try {
    const raw = await env.BOT_KV.get('gmail:tokens');
    if (!raw) return null;
    const t = JSON.parse(raw);
    return t && t.refresh_token ? t : null;
  } catch (e) { return null; }
}

async function gmailAccess(env) {
  const t = await gmailTokens(env);
  if (!t) return null;
  if (t.access_token && t.expires_at && Date.now() < t.expires_at - 120000) return t.access_token;
  try {
    const body = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID || '',
      client_secret: env.GOOGLE_CLIENT_SECRET || '',
      refresh_token: t.refresh_token,
      grant_type: 'refresh_token'
    });
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    const j = await r.json().catch(() => ({}));
    if (!j.access_token) {
      await logSend(env, { kind: 'gmail_refresh_fail', err: String(j.error || ('http_' + r.status)).slice(0, 120) });
      return null;
    }
    await env.BOT_KV.put('gmail:tokens', JSON.stringify({
      ...t,
      access_token: j.access_token,
      expires_at: Date.now() + ((j.expires_in || 3500) * 1000)
    }));
    return j.access_token;
  } catch (e) { return null; }
}

async function gapi(env, path, opts) {
  const at = await gmailAccess(env);
  if (!at) return { error: 'mail_not_connected' };
  const o = opts || {};
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me' + path, {
    method: o.method || 'GET',
    headers: { authorization: 'Bearer ' + at, ...(o.headers || {}) },
    body: o.body
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (j && j.error && (j.error.message || j.error.status)) || ('http_' + r.status);
    return { error: String(msg).slice(0, 160), status: r.status };
  }
  return j;
}

async function gmailProfile(env) {
  const j = await gapi(env, '/profile');
  return j.error ? { error: j.error } : { emailAddress: j.emailAddress || '' };
}

// ---------- Gmail bridge (Apps Script web app, no Google Cloud needed) ----------
async function bridgeCfg(env) {
  const url = env.GOOGLE_BRIDGE_URL || (await env.BOT_KV.get('cfg:bridgeurl'));
  if (!url) return null;
  return { url, secret: env.GOOGLE_BRIDGE_SECRET || env.CRON_SECRET };
}

async function bridgeOn(env) { return !!(await bridgeCfg(env)); }

async function mailReady(env) {
  if (await bridgeOn(env)) return true;
  return !!(await gmailTokens(env));
}

async function bridgeCall(env, action, params, method) {
  const cfg = await bridgeCfg(env);
  if (!cfg) return { ok: false, error: 'no_bridge' };
  const m = method || 'GET';
  const u = new URL(cfg.url);
  const opt = { method: m, redirect: 'follow' };
  if (m === 'POST') {
    opt.headers = { 'content-type': 'text/plain;charset=utf-8' };
    opt.body = JSON.stringify({ secret: cfg.secret, action, ...(params || {}) });
  } else {
    u.searchParams.set('secret', cfg.secret);
    u.searchParams.set('action', action);
    Object.keys(params || {}).forEach(k => {
      const v = params[k];
      if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
    });
  }
  try {
    const r = await fetch(u.toString(), opt);
    const txt = await r.text();
    let j = null;
    try { j = JSON.parse(txt); } catch (e) {}
    if (!j) {
      await logSend(env, { kind: 'bridge_bad', action, status: r.status, head: txt.slice(0, 120) });
      return { ok: false, error: 'bridge_' + r.status };
    }
    return j;
  } catch (e) {
    await logSend(env, { kind: 'bridge_throw', action, err: String(e && e.message || e).slice(0, 140) });
    return { ok: false, error: 'bridge_error' };
  }
}

function b64urlDecode(s) {
  try {
    const b = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch (e) { return ''; }
}

function b64utf8(s) {
  const bytes = new TextEncoder().encode(String(s || ''));
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(bin);
}

function b64url(s) { return b64utf8(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }

async function gmailList(env, limit, q) {
  const query = q || 'in:inbox';
  if (await bridgeOn(env)) {
    const b = await bridgeCall(env, 'list', { q: query, n: limit || 5 });
    if (!b || !b.ok) return { ok: false, error: (b && b.error) || 'bridge_fail', query };
    const items = (b.items || []).map(x => ({ id: x.id, from: x.from || '', subject: x.subject || '(بدون موضوع)', date: x.date || '', snippet: String(x.snippet || '').slice(0, 300), unread: !!x.unread }));
    return { ok: true, messages: items, query, estimate: items.length };
  }
  const l = await gapi(env, '/messages?maxResults=' + (limit || 5) + '&q=' + encodeURIComponent(query));
  if (l.error) return { ok: false, error: l.error, query };
  const ids = (l.messages || []).map(m => m.id);
  const out = [];
  for (const id of ids) {
    const m = await gapi(env, '/messages/' + id + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date');
    if (m.error) continue;
    const h = {};
    ((m.payload && m.payload.headers) || []).forEach(x => { h[String(x.name || '').toLowerCase()] = x.value; });
    out.push({
      id,
      from: h.from || '',
      subject: h.subject || '(بدون موضوع)',
      date: h.date || '',
      snippet: String(m.snippet || '').slice(0, 300),
      unread: (m.labelIds || []).indexOf('UNREAD') >= 0
    });
  }
  return { ok: true, messages: out, query, estimate: l.resultSizeEstimate || out.length };
}

async function gmailGet(env, id) {
  if (await bridgeOn(env)) {
    const b = await bridgeCall(env, 'get', { id });
    if (!b || !b.ok) return { ok: false, error: (b && b.error) || 'bridge_fail' };
    return { ok: true, from: b.from || '', to: b.to || '', subject: b.subject || '', date: b.date || '', text: String(b.text || '').slice(0, 20000), snippet: '' };
  }
  const m = await gapi(env, '/messages/' + encodeURIComponent(id) + '?format=full');
  if (m.error) return { ok: false, error: m.error };
  const h = {};
  ((m.payload && m.payload.headers) || []).forEach(x => { h[String(x.name || '').toLowerCase()] = x.value; });
  let text = '';
  const walk = (p) => {
    if (!p) return;
    if (p.mimeType === 'text/plain' && p.body && p.body.data) text += b64urlDecode(p.body.data) + '\n';
    (p.parts || []).forEach(walk);
  };
  walk(m.payload);
  if (!text.trim() && m.payload && m.payload.body && m.payload.body.data) text = b64urlDecode(m.payload.body.data);
  return { ok: true, from: h.from || '', to: h.to || '', subject: h.subject || '', date: h.date || '', text: text.slice(0, 20000), snippet: m.snippet || '' };
}

async function gmailSend(env, to, subject, body) {
  if (await bridgeOn(env)) {
    const b = await bridgeCall(env, 'send', { to, subject, body }, 'POST');
    if (!b || !b.ok) return { ok: false, error: (b && b.error) || 'bridge_fail' };
    return { ok: true, id: 'bridge', threadId: '' };
  }
  const raw = [
    'From: ' + GMAIL_USER,
    'To: ' + String(to || '').replace(/[\r\n]/g, ''),
    'Subject: =?UTF-8?B?' + b64utf8(String(subject || '')) + '?=',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64utf8(String(body || '')).replace(/(.{76})/g, '$1\r\n')
  ].join('\r\n');
  const j = await gapi(env, '/messages/send', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ raw: b64url(raw) })
  });
  if (j.error) return { ok: false, error: j.error };
  return { ok: true, id: j.id || '', threadId: j.threadId || '' };
}

// ---------- Gmail over IMAP/SMTP (app password) ----------
const MAIL_USER = 'ahmedsameh2042009@gmail.com';

function b64enc(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function imapSession(env, fn) {
  const pass = env.GMAIL_APP_PASSWORD;
  if (!pass) throw new Error('no app password configured');
  const sock = connect({ hostname: 'imap.gmail.com', port: 993, secureTransport: 'on' });
  await sock.opened;
  const writer = sock.writable.getWriter();
  const reader = sock.readable.getReader();
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let buf = '';
  let tagN = 0;

  const readMore = async () => {
    const { value, done } = await reader.read();
    if (done) return false;
    buf += dec.decode(value, { stream: true });
    return true;
  };
  const waitFor = async (pred, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const i = pred(buf);
      if (i >= 0) return i;
      if (!(await readMore())) break;
    }
    return -1;
  };
  const cmd = async (text) => {
    tagN++;
    const tag = 'a' + tagN;
    await writer.write(enc.encode(tag + ' ' + text + '\r\n'));
    const idx = await waitFor(b => b.indexOf('\r\n' + tag + ' ') >= 0 ? b.indexOf('\r\n' + tag + ' ') + 2 : -1, 25000);
    if (idx < 0) throw new Error('imap timeout on ' + text.split(' ')[0]);
    const endIdx = buf.indexOf('\r\n', idx);
    const line = buf.slice(idx, endIdx < 0 ? buf.length : endIdx);
    buf = buf.slice(endIdx < 0 ? buf.length : endIdx + 2);
    const ok = /\sOK\b/i.test(line);
    return { ok, line, tag };
  };

  try {
    const greeted = await waitFor(b => b.indexOf('* OK') >= 0 ? 1 : -1, 20000);
    if (greeted < 0) return { error: 'no IMAP greeting: ' + buf.slice(0, 120) };
    const login = await cmd('LOGIN ' + MAIL_USER + ' "' + pass.replace(/"/g, '') + '"');
    if (!login.ok) return { error: 'login failed: ' + login.line.slice(0, 200) };
    return await fn({ cmd, bufRef: () => buf, setBuf: v => { buf = v; }, waitFor });
  } finally {
    try { await writer.write(enc.encode('a999 LOGOUT\r\n')); } catch (e) {}
    try { await writer.close(); } catch (e) {}
    try { reader.releaseLock(); } catch (e) {}
  }
}

function parseHeaders(raw) {
  const out = {};
  const unfolded = raw.replace(/\r\n[ \t]+/g, ' ');
  for (const line of unfolded.split('\r\n')) {
    const i = line.indexOf(':');
    if (i > 0) out[line.slice(0, i).toLowerCase().trim()] = line.slice(i + 1).trim();
  }
  return out;
}

function decodeMimeText(raw) {
  let s = String(raw || '');
  if (/base64/i.test(s.slice(0, 0))) {}
  const qp = s.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16)));
  const latin = qp;
  try {
    const bytes = new Uint8Array(latin.length);
    for (let i = 0; i < latin.length; i++) bytes[i] = latin.charCodeAt(i) & 0xff;
    return new TextDecoder('utf-8').decode(bytes);
  } catch (e) { return latin; }
}

async function mailList(env, limit) {
  const n = Math.max(1, Math.min(10, limit || 5));
  return await imapSession(env, async (s) => {
    const sel = await s.cmd('SELECT INBOX');
    const m = sel.line.match(/\*\s+(\d+)\s+EXISTS/i) || (s.bufRef().match(/\*\s+(\d+)\s+EXISTS/i));
    const total = m ? parseInt(m[1], 10) : 0;
    if (!total) return { total: 0, messages: [] };
    const from = Math.max(1, total - n + 1);
    const tag = 'f' + Math.floor(Math.random() * 1000);
    s.setBuf(s.bufRef());
    // fetch headers for the last n messages
    await (async () => {
      // reuse cmd but keep the body that follows
      const t = 'FETCH ' + from + ':' + total + ' (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)] RFC822.SIZE)';
      await s.cmd(t + ' \r\n');
    })();
    const raw = s.bufRef();
    const messages = [];
    const re = /\*\s+(\d+)\s+FETCH[\s\S]*?\{(\d+)\}\r\n/g;
    let mm;
    while ((mm = re.exec(raw)) !== null) {
      const size = parseInt(mm[2], 10);
      const start = re.lastIndex;
      const headers = raw.slice(start, start + size);
      const h = parseHeaders(headers);
      messages.push({
        seq: parseInt(mm[1], 10),
        from: h['from'] || '',
        subject: h['subject'] || '',
        date: h['date'] || '',
        messageId: h['message-id'] || ''
      });
    }
    return { total, messages: messages.slice(-n) };
  });
}

async function mailGet(env, seq) {
  return await imapSession(env, async (s) => {
    await s.cmd('SELECT INBOX');
    await s.cmd('FETCH ' + seq + ' (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)] BODY.PEEK[TEXT]) \r\n');
    const raw = s.bufRef();
    const parts = [];
    const re = /\{(\d+)\}\r\n/g;
    let mm;
    while ((mm = re.exec(raw)) !== null) {
      const size = parseInt(mm[1], 10);
      parts.push(raw.slice(re.lastIndex, re.lastIndex + size));
      re.lastIndex += size;
    }
    const head = parseHeaders(parts[0] || '');
    const body = decodeMimeText((parts[1] || '').split(/\r\n\r\n/).slice(1).join('\r\n\r\n') || parts[1] || '');
    return {
      from: head['from'] || '', subject: head['subject'] || '', date: head['date'] || '',
      messageId: head['message-id'] || '', body: body.replace(/<[^>]+>/g, ' ').slice(0, 6000)
    };
  });
}

async function smtpSend(env, to, subject, body, inReplyTo, references) {
  const pass = env.GMAIL_APP_PASSWORD;
  if (!pass) throw new Error('no app password configured');
  const sock = connect({ hostname: 'smtp.gmail.com', port: 465, secureTransport: 'on' });
  await sock.opened;
  const writer = sock.writable.getWriter();
  const reader = sock.readable.getReader();
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let buf = '';
  const readLine = async () => {
    while (buf.indexOf('\r\n') < 0) {
      const { value, done } = await reader.read();
      if (done) return buf;
      buf += dec.decode(value, { stream: true });
    }
    const i = buf.indexOf('\r\n');
    const line = buf.slice(0, i);
    buf = buf.slice(i + 2);
    return line;
  };
  const expect = async (codes) => {
    const line = await readLine();
    const code = line.slice(0, 3);
    if (!codes.includes(code)) throw new Error('smtp: ' + line.slice(0, 200));
    return line;
  };
  const send = async (text) => { await writer.write(enc.encode(text)); };
  try {
    await expect(['220']);
    await send('EHLO savanot\r\n'); await expect(['250']);
    let l = await readLine();
    while (l && l[3] === '-') l = await readLine();
    await send('AUTH LOGIN\r\n'); await expect(['334']);
    await send(b64enc(MAIL_USER) + '\r\n'); await expect(['334']);
    await send(b64enc(pass) + '\r\n'); await expect(['235']);
    await send('MAIL FROM:<' + MAIL_USER + '>\r\n'); await expect(['250']);
    await send('RCPT TO:<' + to + '>\r\n'); await expect(['250', '251']);
    await send('DATA\r\n'); await expect(['354']);
    const headers = [
      'From: ' + MAIL_USER,
      'To: ' + to,
      'Subject: =?UTF-8?B?' + b64enc(subject) + '?=',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64'
    ];
    if (inReplyTo) headers.push('In-Reply-To: ' + inReplyTo);
    if (references) headers.push('References: ' + references);
    const payload = headers.join('\r\n') + '\r\n\r\n' + b64enc(body).replace(/(.{76})/g, '$1\r\n') + '\r\n.';
    await send(payload + '\r\n');
    await expect(['250']);
    await send('QUIT\r\n');
    return { ok: true };
  } finally {
    try { await writer.close(); } catch (e) {}
    try { reader.releaseLock(); } catch (e) {}
  }
}

async function brainModel(env) {
  try { const m = env.BOT_KV ? await env.BOT_KV.get('cfg:model') : null; if (m) return m; } catch (e) {}
  const v = env.GEMINI_MODEL || '';
  if (v && !/2\.5/.test(v)) return v;
  return DEFAULT_MODEL;
}

async function logBrain(env, obj) {
  if (!env.BOT_KV) return;
  try {
    const raw = await env.BOT_KV.get('log:brain');
    const arr = raw ? JSON.parse(raw) : [];
    arr.push(Object.assign({ t: new Date().toISOString() }, obj));
    await env.BOT_KV.put('log:brain', JSON.stringify(arr.slice(-6)), { expirationTtl: 86400 });
  } catch (e) {}
}

// brain chain: key 1 -> key 2 -> other free model -> (caller falls back to Workers AI)
async function brainChain(env, primary) {
  let k2 = env.GEMINI_KEY_2 || null;
  if (!k2) { try { k2 = await env.BOT_KV.get('cfg:key2'); } catch (e) {} }
  const keys = [env.GEMINI_KEY, k2].filter(Boolean);
  const chain = [];
  for (let i = 0; i < keys.length; i++) chain.push({ key: keys[i], idx: i + 1, model: primary });
  const alts = String(env.GEMINI_MODEL_2 || 'gemini-3.1-flash-lite,gemini-flash-latest')
    .split(',').map(x => x.trim()).filter(Boolean);
  for (const a of alts) if (keys.length && a !== primary) chain.push({ key: keys[0], idx: 1, model: a });
  return chain;
}

async function gemini(env, contents, systemText, json, opts) {
  opts = opts || {};
  const primary = opts.model || await brainModel(env);
  const gc = json
    ? { temperature: 0.6, maxOutputTokens: 2048, responseMimeType: 'application/json', responseSchema: SCHEMA }
    : { temperature: 0.7, maxOutputTokens: (typeof opts.maxTokens === 'number' ? opts.maxTokens : 2048) };
  if (typeof opts.thinking === 'number') gc.thinkingConfig = { thinkingBudget: opts.thinking };
  const body = {
    contents,
    systemInstruction: { parts: [{ text: systemText }] },
    generationConfig: gc
  };
  const chain = await brainChain(env, primary);
  if (!chain.length) throw new Error('no_gemini_key');
  let lastErr = '';
  const startedAt = Date.now();
  for (const step of chain) {
    if (Date.now() - startedAt > (opts.budget || 32000)) { lastErr = 'deadline'; break; }
    const coolKey = 'brain:cool:' + step.idx + ':' + step.model;
    let cooled = false;
    try { cooled = !!(env.BOT_KV && await env.BOT_KV.get(coolKey)); } catch (e) {}
    if (cooled && !opts.noCool) { lastErr = 'cooling ' + step.idx + '/' + step.model; continue; }
    const t0 = Date.now();
    try {
      const r = await fetchT(`https://generativelanguage.googleapis.com/v1beta/models/${step.model}:generateContent?key=${step.key}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
      }, opts.timeout || 15000);
      if (!r.ok) {
        const txt = await r.text().catch(() => '');
        lastErr = 'gemini ' + r.status + ' ' + txt.slice(0, 100);
        if (r.status === 429 || r.status === 403 || r.status >= 500 || /quota|RESOURCE_EXHAUSTED|rate limit/i.test(txt)) {
          try { await env.BOT_KV.put(coolKey, '1', { expirationTtl: 600 }); } catch (e) {}
        }
        await logBrain(env, { m: step.model, key: step.idx, ok: 0, status: r.status, ms: Date.now() - t0, why: opts.why || '' });
        continue;
      }
      const j = await r.json();
      const cand = (j.candidates || [])[0];
      const parts = (cand && cand.content && cand.content.parts) || [];
      const out = parts.map(p => p.text || '').join('').trim();
      try { await env.BOT_KV.delete(coolKey); } catch (e) {}
      await logBrain(env, { m: step.model, key: step.idx, ok: 1, ms: Date.now() - t0, why: opts.why || '' });
      return out;
    } catch (e) {
      lastErr = String(e && e.message || e);
      await logBrain(env, { m: step.model, key: step.idx, ok: 0, err: lastErr.slice(0, 90), ms: Date.now() - t0 });
    }
  }
  throw new Error('all_gemini_failed: ' + lastErr.slice(0, 120));
}

function safeJson(s) {
  if (!s) return null;
  let t = String(s).trim();
  t = t.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(t); } catch (e) {}
  const start = t.indexOf('{');
  if (start >= 0) {
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let i = start; i < t.length; i++) {
      const c = t[i];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end > start) {
      try { return JSON.parse(t.slice(start, end + 1)); } catch (e) {}
    }
  }
  return null;
}

// ---------- whatsapp ----------

async function downloadMedia(env, id) {
  if (!id) return null;
  try {
    const meta = await fetch(`${GRAPH}/${id}`, { headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}` } });
    if (!meta.ok) {
      const t = await meta.text().catch(() => '');
      await logSend(env, { kind: 'media_fail', stage: 'meta', status: meta.status, body: String(t).slice(0, 160) });
      return null;
    }
    const j = await meta.json();
    const file = await fetch(j.url, { headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}` } });
    if (!file.ok) {
      await logSend(env, { kind: 'media_fail', stage: 'file', status: file.status, mime: j.mime_type || '' });
      return null;
    }
    const buf = await file.arrayBuffer();
    return { bytes: buf, b64: b64encode(buf), mime: String(j.mime_type || 'image/jpeg').split(';')[0] };
  } catch (e) {
    await logSend(env, { kind: 'media_fail', stage: 'throw', err: String(e && e.message || e).slice(0, 120) });
    return null;
  }
}

async function uploadMedia(env, bytes, mime, kind) {
  try {
    const fd = new FormData();
    fd.append('messaging_product', 'whatsapp');
    fd.append('type', mime);
    fd.append('file', new Blob([bytes], { type: mime }), kind === 'image' ? 'image.png' : 'file.pdf');
    const r = await fetch(`${GRAPH}/${env.PHONE_NUMBER_ID}/media`, {
      method: 'POST', headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}` }, body: fd
    });
    const j = await r.json();
    return j && j.id;
  } catch (e) { return null; }
}

function sanitizeOut(t) {
  let x = String(t == null ? '' : t).trim();
  if (!x) return '';
  const fenced = x.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  if (fenced !== x && /^\{/.test(fenced) && /"tool"\s*:/.test(fenced)) x = fenced;
  const looksJson = (/^\{/.test(x) && /"tool"\s*:/.test(x)) || (/^\{/.test(x) && /"answer"\s*:/.test(x));
  if (looksJson) {
    const j = safeJson(x);
    if (j && typeof j.answer === 'string' && j.answer.trim() && !/^\s*\{/.test(j.answer.trim())) return j.answer.trim();
    return '';
  }
  if (/^\s*\[[\s\S]*\]\s*$/.test(x) && x.length > 2000) return '';
  return x;
}

async function sendText(env, to, text) {
  const clean = sanitizeOut(text);
  if (!clean) {
    await logSend(env, { kind: 'blocked_raw', to: String(to), raw: String(text || '').slice(0, 300) });
    return null;
  }
  text = clean;
  const res = await fetch(`${GRAPH}/${env.PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text, preview_url: true } })
  }).then(r => r.json()).catch(e => ({ err: String(e) }));
  if (res && res.error) await logSend(env, { kind: 'text', to, error: res.error });
  return res;
}

async function logSend(env, obj) {
  if (!env.BOT_KV) return;
  try {
    const raw = await env.BOT_KV.get('log:sends');
    const arr = raw ? JSON.parse(raw) : [];
    arr.push(Object.assign({ t: new Date().toISOString() }, obj));
    await env.BOT_KV.put('log:sends', JSON.stringify(arr.slice(-40)), { expirationTtl: 86400 });
  } catch (e) {}
}

async function markRead(env, messageId) {
  const res = await fetch(`${GRAPH}/${env.PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: messageId })
  }).then(r => r.json()).catch(() => ({}));
  if (res && res.error) await logSend(env, { kind: 'read', message_id: messageId, error: res.error });
  return res;
}

async function react(env, to, messageId, emoji) {
  if (!messageId) return;
  return fetch(`${GRAPH}/${env.PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'reaction', reaction: { message_id: messageId, emoji } })
  }).then(r => r.json()).catch(() => ({}));
}

async function sendLongText(env, to, text) {
  try { await logSend(env, { kind: 'out', to: String(to), part: 'answer', len: String(text || '').length }); } catch (e) {}
  const chunks = [];
  let rest = String(text);
  while (rest.length > 3500) {
    let cut = rest.lastIndexOf('\n', 3500);
    if (cut < 1500) cut = 3500;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) chunks.push(rest);
  for (const c of chunks) await sendText(env, to, c);
}


// ---------- voice ----------
async function ttsMp3(text) {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
  const clean = String(text || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  const chunks = [];
  let rest = clean;
  while (rest.length > 170) {
    let cut = rest.lastIndexOf(' ', 170);
    if (cut < 60) cut = 170;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) chunks.push(rest);
  const parts = [];
  for (const c of chunks) {
    const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ar&ttsspeed=1&q=' + encodeURIComponent(c);
    const r = await fetch(url, { headers: { 'user-agent': UA, 'referer': 'https://translate.google.com/' } });
    if (!r.ok) return { error: 'tts ' + r.status };
    const b = await r.arrayBuffer();
    if (!b.byteLength) return { error: 'empty tts' };
    parts.push(new Uint8Array(b));
  }
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return { bytes: out, mime: 'audio/mpeg' };
}


// Gemini TTS returns raw 24kHz PCM; we turn it into a real OGG/Opus voice note.
async function geminiPcm(env, text, voice) {
  const model = env.TTS_MODEL || 'gemini-2.5-flash-preview-tts';
  const body = {
    contents: [{ parts: [{ text: String(text).slice(0, 4000) }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice || env.TTS_VOICE || 'Sadaltager' } } }
    }
  };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_KEY}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error('tts ' + r.status);
  const j = await r.json();
  const part = (((j.candidates || [])[0] || {}).content || {}).parts || [];
  const inline = part.map(p => p.inlineData || p.inline_data).find(Boolean);
  if (!inline || !inline.data) throw new Error('tts no audio');
  const mime = inline.mimeType || inline.mime_type || 'audio/L16;codec=pcm;rate=24000';
  const rate = parseInt((mime.match(/rate=(\d+)/) || [])[1] || '24000', 10);
  const bytes = b64decode(inline.data);
  const pcm = new Int16Array(bytes.length / 2);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < pcm.length; i++) pcm[i] = dv.getInt16(i * 2, true);
  return { pcm, rate, mime };
}

async function voiceNote(env, text, voice) {
  const t = await geminiPcm(env, text, voice);
  const ogg = await encodeOggOpus(t.pcm, t.rate);
  return { bytes: ogg, mime: 'audio/ogg', rate: t.rate };
}

// a real voice bubble needs OGG/Opus. when the encoder is unavailable, send the
// same spoken answer as an audio message instead of failing silently.
async function voiceOrAudio(env, text, voice) {
  try {
    const vn = await voiceNote(env, text, voice);
    if (vn && vn.bytes && vn.bytes.length) return { bytes: vn.bytes, mime: vn.mime || 'audio/ogg', isVoice: true };
  } catch (e) {
    await logSend(env, { kind: 'voice_opus_fail', err: String(e && e.message || e).slice(0, 120) });
  }
  try {
    const mp3 = await ttsMp3(text);
    if (mp3 && mp3.bytes && mp3.bytes.length) return { bytes: mp3.bytes, mime: 'audio/mpeg', isVoice: false };
  } catch (e) {
    await logSend(env, { kind: 'voice_tts_fail', err: String(e && e.message || e).slice(0, 120) });
  }
  return null;
}

// Opus encoder (libopus compiled to wasm) + a minimal OGG/Opus muxer.
// The wasm is served from this site as /opus.wasm and loaded once per isolate.

let u8, wasm, pptr, bptr, pptrs, bptrs;
let ready = null;

const OPUS_WASM_B64 = 'AGFzbQEAAAABhgMoYAN/f38AYAN/f38Bf2AFf39/f38AYAR/f39/AGABfwF/YAZ/f39/f38Bf2AGf39/f39/AGACf38AYAF/AGACf38Bf2ABfAF8YAR/f39/AX9gBX9/f39/AX9gB39/f39/f38AYAx/f39/f39/f39/f38AYAl/f39/f39/f38AYAt/f39/f39/f39/fwF/YAJ8fAF8YAR/fn9/AX9gAABgAAF/YAJ8fwF8YAN/fn8BfmALf39/f399fX9/f38AYAN/f38BfGADf39/AX1gAn9/AXxgA399fwBgBn9/fX9/fwF9YAh/f39/f39/fwF/YAN/f30AYA9/f39/f39/f39/f39/fX8Bf2AXf39/f39/f39/f39/f39/f39/f39/f38AYAt/f39/f39/f31/fwF/YAl/f39/f39/fX8Bf2ALf39/f39/f39/f38AYBN/f39/f39/f39/f39/f39/f39/AX9gCH9/f39/f39/AGAJf39/f39/f39/AX1gCX9/fX1/f39/fwACrwEFFndhc2lfc25hcHNob3RfcHJldmlldzEJcHJvY19leGl0AAgDZW52H2Vtc2NyaXB0ZW5fbm90aWZ5X21lbW9yeV9ncm93dGgACBZ3YXNpX3NuYXBzaG90X3ByZXZpZXcxCGZkX2Nsb3NlAAQWd2FzaV9zbmFwc2hvdF9wcmV2aWV3MQhmZF93cml0ZQALFndhc2lfc25hcHNob3RfcHJldmlldzEHZmRfc2VlawASA4sBiQETFAgEBBUKCgQECAkLAAQAAgQBFgAXBAIHAwMDAwMMBwMAAwAHCAcCAwkBCQIDBQcYGQACAAYCAwIaGwMBCQAAAgMAAAIODwAABhwCAgYKAB0GCh4fBgoGDyAhEAMiIyQHDQEFJQAmBQAHAgIGCAEFBg4EAQUFBQEBCQEMBAsNEAUnCwwBAQkREQQFAXABBgYFBwEBgAKAgAIGCQF/AUGAqMMCCwfRAhMGbWVtb3J5AgANb3B1c19zdHJlcnJvcgAbFW9wdXNfZGVjb2Rlcl9nZXRfc2l6ZQB3EW9wdXNfZGVjb2Rlcl9pbml0AHgLb3B1c19kZWNvZGUAexRvcHVzX2RlY29kZXJfY3RsX3NldAB8FG9wdXNfZGVjb2Rlcl9jdGxfZ2V0AH4Vb3B1c19lbmNvZGVyX2dldF9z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/wcgAUF/ShshCiADQQNsIQVBACEDQQAhAQJAIA5FBEBBACECIAtB/v///wdxIgEhCANAIAMgBCACIAVqIAdqQQF0ai4BAEEDdSIDIANsaiAEIAJBAXIgBWogB2pBAXRqLgEAQQN1IgMgA2xqIQMgAkECaiECIAhBAmsiCA0ACyANRQ0BCyAEIAEgBWogB2pBAXRqLgEAQQN1IgEgAWwgA2ohAwsgCiADQQF2aiEBCyABC0H/////ByABQX9KGzYCACAQIAM2AjwgBkEBaiIGQQRHDQALQQAhBCAAKAKQASIBQecHTARAIAAgAUEBajYCkAFB//8BIAFBBHVBAWptIQQLQYABIQFB/////wcgCSgCICIMIAAoAoABaiICQf////8HIAJBf0obIgduIQMgAAJ/QYABIAcgACgCYCIGQQN0Sg0AGkGACCAGIAdKDQAaIAbBIgIgA0EQdmwgAyAGQQ91QQFqQQF1bGogA0H//wNxIAJsQRB1aiICQQV1QYBwcSACQQV2Qf8PcXILIgIgBCACIARKG8EiAiADIAAoAnAiA2siBkEQdWwgA2ogAiAGQf//A3FsQRB1aiICNgJwIABB/////wcgAm0iAkH///8HIAJB////B0gbIgc2AmBB/////wcgCSgCJCIOIAAoAoQBaiICQf////8HIAJBf0obIgZuIQICQCAGIAAoAmQiA0EDdEoNAEGACCEBIAMgBkoNACADwSIBIAJBEHZsIAIgA0EPdUEBakEBdWxqIAJB//8DcSABbEEQdWoiAUEFdUGAcHEgAUEFdkH/D3FyIQELIAAgASAEIAEgBEobwSIBIAIgACgCdCICayIDQRB1bCACaiABIANB//8DcWxBEHVqIgE2AnQgAEH/////ByABbSIBQf///wcgAUH///8HSBsiDzYCZEH/////ByAJKAIoIhAgACgCiAFqIgFB/////wcgAUF/ShsiBW4hA0GAASEBIAACf0GAASAFIAAoAmgiBkEDdEoNABpBgAggBSAGSA0AGiAGwSICIANBEHZsIAMgBkEPdUEBakEBdWxqIANB//8DcSACbEEQdWoiAkEFdUGAcHEgAkEFdkH/D3FyCyICIAQgAiAEShvBIgIgAyAAKAJ4IgNrIgZBEHVsIANqIAIgBkH//wNxbEEQdWoiAjYCeCAAQf////8HIAJtIgJB////ByACQf///wdIGyIRNgJoQf////8HIAkoAiwiEiAAKAKMAWoiAkH/////ByACQX9KGyIGbiECAkAgBiAAKAJsIgNBA3RKDQBBgAghASADIAZKDQAgA8EiASACQRB2bCACIANBD3VBAWpBAXVsaiACQf//A3EgAWxBEHVqIgFBBXVBgHBxIAFBBXZB/w9xciEBCyAAIAEgBCABIARKG8EiASACIAAoAnwiAmsiA0EQdWwgAmogASADQf//A3FsQRB1aiIBNgJ8IABB/////wcgAW0iAUH///8HIAFB////B0gbIhM2AmxBACEFIAchAyAMIQJBACEIQQAhBANAAkAgAiADayIBQQFOBEAgBEECdCIUIAlBEGpqIAJBCHQgAiACQYCAgARJIgIbIAMgA0EIdSACG0EBam0iAjYCAAJAQRggAmciA2siBkUNACACQf8ATQRAIAIgA0EYa3QgAkE4IANrdnIhAgwBCyACIANBCGp0IAIgBnZyIQILIAJB/wBxIgIgA0EHdGtBEHQgAkGAASACa2xBswFsakGAgIDcAGpBEHUiAiACbCAIaiEIIAFB//8/TARAIAFnIgNBGGshDUGAgAJBhukCIANBAXEbIANBAXZ2IgsCfyABQRggA2siCkUNABogASANdCABQTggA2t2ciABQf8ATQ0AGiABIANBCGp0IAEgCnZyC0H/AHFBgIDUBmxBEHZsQRB2IAtqQQp2IAJsIQYCQCAKRQ0AIAFB/wBNBEAgASANdCABQTggA2t2ciEBDAELIAEgA0EIanQgASAKdnIhAQsgAUH/AHFBgIDUBmxBEHYgC2xBEHYgC2pBBnRBwP8DcSACbCAGQRB0akEQdSECCyAUQaD3AGooAgAiAUEQdSACbCAFaiABQf//A3EgAmxBEHVqIQUMAQsgCUEQaiAEQQJ0akGAAjYCAAsgBEEBaiIEQQRHBEAgBEECdCIBIAlBIGpqKAIAIQIgACABaigCYCEDDAELCyAIQQRtIQRBgAEhAQJ/AkAgCEEETgRAAkBBGCAEZyIBayICRQ0AIARB/wBNBEAgBCABQRhrdCAEQTggAWt2ciEEDAELIAQgAUEIanQgBCACdnIhBAtBgIACQYbpAiABQQFxGyABQQF2diIBIARB/wBxQYCA1AZsQRB2bEEQdiABakGAgAxsQRB1QcjfAmwiAUEQdSEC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ByACQX9KIgIbIBQgACACG0F/cyAAIBQgAhtxQX9KGzYCFCAGIAEgFGsiAEGAgICAeEH/////ByAAQX9KIgAbIBQgASAAG0F/cyABIBQgABtxQX9KGzYCMCAoQQFqIiggFkcNAAtBACECIBUgakEBa0EobyIAQShqIAAgAEEASBsiADYCrAEgACARakEobyESQQAhBAJAIBZBAUYiKA0AIBwoAgQhAUEBIQYgMSEIIEdBA08EQANAIBwgBkE4bGoiACgCrAEiFCAAKAJ0IiEgACgCPCIpIAAoAgQiACABIAAgAUgiABsiASABIClKIikbIgEgASAhSiIhGyIBIAEgFEoiFBshASAGQQNqIAZBAmogBkEBaiAGIAQgABsgKRsgIRsgFBshBCAGQQRqIQYgCEEEayIIDQALIDUhBgsgMCIARQ0AA0AgHCAGQThsaigCBCIIIAEgASAISiIIGyEBIAYgBCAIGyEEIAZBAWohBiAAQQFrIgANAAsLIBJBAnQiFCAPIARBlApsamoiISgCgAMhACAmIQQgKwRAA0AgACAPIAJBlApsaiAUaigCgANHBEAgHCACQThsaiIBIAEoAgRB////P2o2AgQgASABKAIgQf///z9qNgIgCyAAIA8gAkEBciIBQZQKbGogFGooAoADRwRAIBwgAUE4bGoiASABKAIEQf///z9qNgIEIAEgASgCIEH///8/ajYCIAsgAkECaiECIARBAmsiBA0ACwsCQCBjRQ0AIA8gAkGUCmxqIBRqKAKAAyAARg0AIBwgAkE4bGoiACAAKAIEQf///z9qNgIEIAAgACgCIEH///8/ajYCIAsgHCgCICEEIBwoAgQhAEEAIQgCQCAoBEBBACESDAELQQAhEkEBIQYgJyEBQQAhAiBHBEADQCAcIAZBOGxqIgIoAjwiKCACKAIEIikgACAAIClIIikbIgAgACAoSCIoGyEAIAIoAlgiMiACKAIgIgIgBCACIARIIgIbIgQgBCAySiIyGyEEIAZBAWoiLSAGIAggKRsgKBshCCAtIAYgEiACGyAyGyESIAZBAmohBiABQQJrIgENAAsgICEGIAghAgsgZEUNACAcIAZBOGxqIgEoAgQiCCAAIAAgCEgiCBshACABKAIgIgEgBCABIARIIgEbIQQgBiACIAgbIQggBiASIAEbIRILIAAgBEoEQCAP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IAIgAiAXShtqIQIgASAqaiIBIAFBH3UiAWogAXMgIGwgACAWIAAgFkgbaiEAIANBAWoiAyAoRw0ACyAhIEFBAnQiFmogACACTiIDNgIAIChBAmshASAoQQFxRQRAICEgAUECdGogNiA5IAAgAk4bIBZqKAIAIgM2AgAgKEEDayEBCyAoQQJHBEADQCAhIAFBAnQiAGoiAiAAIDYgOSADQQFGG2ooAgQiAzYCACACQQRrIDYgOSADQQFGGyAAaigCACIDNgIAIAFBAUohACABQQJrIQEgAA0ACwsgBAshFyATIDBMDQEgKEECdCAhakEEayEAIBMgMEF/c2ohASATIDBrQQNxIgMEQANAICEgMEECdGogACgCADYCACAwQQFqITAgA0EBayIDDQALCyABQQNJDQEDQCAhIDBBAnRqIgEgACgCADYCACABIAAoAgA2AgQgASAAKAIANgIIIAEgACgCADYCDCAwQQRqIjAgE0cNAAsMAQsCQCAnRQ0AICkoAgBFDQAgE0EBSARAQQAhFwwCCyATQQdxIRZBACEXQQAhAyATQQFrQQdPBEAgE0F4cSEEA0AgISADQQJ0IgBqQQE2AgAgISAAQQRyakEBNgIAICEgAEEIcmpBATYCACAhIABBDHJqQQE2AgAgISAAQRByakEBNgIAICEgAEEUcmpBATYCACAhIABBGHJqQQE2AgAgISAAQRxyakEBNgIAIANBCGohAyAEQQhrIgQNAAsLIBZFDQEDQCAhIANBAnRqQQE2AgAgA0EBaiEDIBZBAWsiFg0ACwwBCwJAICdFDQAgNEEOSg0AIBgoArgBQQJGDQAgHyEXIBNBAUgNASAhQQAgTfwLAAwBCyATQQFIBEBBACEXDAELIBNBB3EhFkEAIRdBACEDIBNBAWtBB08EQCATQXhxIQQDQCAhIANBAnQiAGogHzYCACAhIABBBHJqIB82AgAgISAAQQhyaiAfNgIAICEgAEEMcmogHzYCACAhIABBEHJqIB82AgAgISAAQRRyaiAfNgIAICEgAEEYcmogHzYCACAhIABBHHJqIB82AgAgA0EIaiEDIARBCGsiBA0ACwsgFkUNAANAICEgA0ECdGogHzYCACADQQFqIQMgFkEBayIWDQALCyAYQeQAaiEDIBlBASAZQQFKGyEdIE8gNUECdEEPakFwcWsiACI5JABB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gHxIGyAHQf///wNKGzsBACABQQFqIgEgBEcNAAsgCUEBayAEbCEHIA0oAgwiAUEPdUEBakEBdSELIAHBIQlBACEBA0AgBSABIARqQQF0akH//wFBgIB+IAkgCiABIAdqQQJ0aigCACIOQf//A3FsQRB1IAkgDkEQdWxqIAsgDmxqIg5BCHYgDkGAgIB8SBsgDkH///8DShs7AQAgAUEBaiIBIARHDQALCyANQTRqIA1BPGogBSAEEDIgDUEwaiANQThqIAUgBEEBdGogBBAyIAwkACAAQaAhaigCACEJAkAgDSgCNCANKAI4dSANKAIwIA0oAjx1SARAIAlBAWshDiAAQaQhaigCACEJDAELIABBpCFqKAIAIQ4LIABBhCFqLwEAIRUgACgCwCAhBCAAKALEICEKIABB2iBqIgUgACgCpBJB8foDEG0gDUEQaiAFIAAoAqQSIgFBAXT8CgAAIARBASAEQQFIG0EBdCIRQbiCA0G8ggMgCkECRhtqLgEAIQoCQCAAKALAIA0AIAAoAsQgQQJGBEAgAEGQIWouAQBBgIABIABB2CBqLwEAIABB1iBqLwEAIABB1CBqLwEAIAAvAdAgIABB0iBqLwEAampqamsiBEHNGSAEwUHNGUobQf//A3FsQQ52IRUMAQsgBSABEEIiBEGAgIDAACAEQYCAgMAASBsiBEGAgIACIARBgICAAkobIgRBA3RB+P8DcSAKbEEQdSAEQQ12IApsakEOdSEKQYCAASEVCwJAIAAoAqASIgUgASAAKALMIEEHdUEBakEBdSISamsiBEECSgRAIABBgCFqKAIAIRggBiAEQQJrIgRBAXQiB2ogACAHakHECmogDUEQaiAFIARrIAEQSUEAIAAoApghIgEgASABQR91IgdqIAdzIhNnIgdBAWt0IgFB//8DcUH/////ASABQRB1IgttIgzBIgFsQRB1IAEgC2xqQQN0ayILIAxBD3VBAWpBAXVsIAxBEHRqIAtBEHUgAWxqIAtB+P8DcSABbEEQdWohAQJ/IBNB//8DTQRAQf////8HIAdBEGsiB3YiDEGAgICAeCAHdSILIAEgASALSBsgASAMShsgB3QMAQsgAUEQIAdrdQshASAAKAKkEiITIARqIgwgACgCoBIiD0gEQCABQf////8DIAFB/////wNIGyIBQf//A3EhBCABQRB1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QQJ0IgFqQQA2AgAgASAUakGAgICPfDYCACABIBNqQYCAgI98NgIAIAcgAUEEciICakEANgIAIAIgFGpBgICAj3w2AgAgAiATakGAgICPfDYCACAHIAFBCHIiAmpBADYCACACIBRqQYCAgI98NgIAIAIgE2pBgICAj3w2AgAgByABQQxyIgFqQQA2AgAgASAUakGAgICPfDYCACABIBNqQYCAgI98NgIAIAZBBGohBiAMQQRrIgwNAAsLIApFDQADQCAHIAZBAnQiAWpBADYCACABIBRqQYCAgI98NgIAIAEgE2pBgICAj3w2AgAgBkEBaiEGIApBAWsiCg0ACwsCQCAOQRRKDQBBASAOIgZrQQNxIggEQANAIAcgBkECdCIBakEANgIAIAEgFGpBgICAj3w2AgAgASATakGAgICPfDYCACAGQQFqIQYgCEEBayIIDQALC0EUIA5rQQNJDQADQCAHIAZBAnQiAWpBADYCACABIBRqQYCAgI98NgIAIAEgE2pBgICAj3w2AgAgByABQQRqIgJqQQA2AgAgAiAUakGAgICPfDYCACACIBNqQYCAgI98NgIAIAcgAUEIaiICakEANgIAIAIgFGpBgICAj3w2AgAgAiATakGAgICPfDYCACAHIAFBDGoiAWpBADYCACABIBRqQYCAgI98NgIAIAEgE2pBgICAj3w2AgAgBkEEaiIGQRVHDQALCwJAIBFBAUgNAEEAIQYgEUEBRwRAIBFBAXEhAiARQX5xIQgDQCAHIAZBAnQiBEHUAGoiAWpBADYCACABIBRqQYCAgI98NgIAIAEgE2pBgICAj3w2AgAgByAEQdgAaiIBakEANgIAIAEgFGpBgICAj3w2AgAgASATakGAgICPfDYCACAGQQJqIQYgCEECayIIDQALIAJFDQELIAcgBkECdEHUAGoiAWpBADYCACABIBRqQYCAgI98NgIAIAEgE2pBgICAj3w2AgALAkAgDkEUSg0AIA5BAWohAUEBIA5rQQFxBEAgByAOQQJ0QdQAaiICakEANgIAIAIgFGpBgICAj3w2AgAgAiATakGAgICPfDYCACABIQ4LIAFBFUYNAANAIAcgDkECdCICQdQAaiIBakEANgIAIAEgFGpBgICAj3w2AgAgASATakGAgICPfDYCACAHIAJB2ABqIgFqQQA2AgAgASAUakGAgICPfDYCACABIBNqQYCAgI98NgIAIA5BAmoiDkEVRw0ACwsgACAJKAIcNgIoIBJBCGogAyAZICQgACgCECAAQdQAahB1IABBADYCNEF9IQYgGyAJKAIUIAkoAhxnakEga04EQCAJKAIsBEAgAEEBNgIsCyAZIAAoAhBtIQYLCyASQdAAaiQAIAYPC0GI7gBBtzpBgwEQGQALQb4uQbc6QYIBEBkAC0H6zQBBtzpBgAEQGQAL8QgCBH0NfyMAIQwCQCAEQQFHDQAgA0ECRw0AIAUqAgQhByAFKgIAIQYgAkEBTgRAIAAoAgQhAyAAKAIAIQBB8KgBKgIAIQgDQCAAIAtBAnQiBGoqAgAhCSABIAtBA3RqIgwgByADIARqKgIAQ2BCog2SkiIHQwAAADiUOAIEIAwgBiAJQ2BCog2SkiIGQwAAADiUOAIAIAggB5QhByAIIAaUIQYgC0EBaiILIAJHDQALCyAFIAc4AgQgBSAGOAIADwsgAiAEbSEOIAwgAkECdEEPakFwcWshDUHwqAEqAgAhBwJAIARBAk4EQCACQQFOBEAgA0EBIANBAUobIRMgDkF+cSEPIA5BAXEhFCACQX5xIRIgAkEBcSEVA0AgACAQQQJ0IgxqKAIAIQsgBSAMaiIWKgIAIQZBACEKIBIhDCACQQFHBEADQCANIApBAnQiEWogBiALIBFqKgIAQ2BCog2SkiIGOAIAIA0gEUEEciIRaiAHIAaUIAsgEWoqAgBDYEKiDZKSIgY4AgAgByAGlCEGIApBAmohCiAMQQJrIgwNAAsLIBYgFQR9IA0gCkECdCIMaiAGIAsgDGoqAgBDYEKiDZKSIgY4AgAgByAGlAUgBgs4AgACQCAOQQFIDQBBACEKIA8hCyAOQQFHBEADQCABIAMgCmwgEGpBAnRqIA0gBCAKbEECdGoqAgBDAAAAOJQ4AgAgASAKQQFyIgwgA2wgEGpBAnRqIA0gBCAMbEECdGoqAgBDAAAAOJQ4AgAgCkECaiEKIAtBAmsiCw0ACwsgFEUNACABIAMgCmwgEGpBAnRqIA0gBCAKbEECdGoqAgBDAAAAOJQ4AgALIBBBAWoiECATRw0ACwwCCyAOQQFIDQEgA0EBIANBAUobIQIgDkF+cSEAIA5BAXEhBQNAQQAhCiAAIQwgDkEBRwRAA0AgASADIApsIAtqQQJ0aiANIAQgCmxBAnRqKgIAQwAAADiUOAIAIAEgCkEBciIPIANsIAtqQQJ0aiANIAQgD2xBAnRqKgIAQwAAADiUOAIAIApBAmohCiAMQQJrIgwNAAsLIAUEQCABIAMgCmwgC2pBAnRqIA0gBCAKbEECdGoqAgBDAAAAOJQ4AgALIAtBAWoiCyACRw0ACwwBCyACQQFIDQAgA0EBIANBAUobIRIgAkF+cSEEIAJBAXEhDQNAIAAgCkECdCIMaigCACEPIAUgDGoiDioCACEGQQAhCyAEIQwgAkEBRwRAA0AgASADIAtsIApqQQJ0aiAGIA8gC0ECdGoqAgBDYEKiDZKSIgZDAAAAOJQ4AgAgASALQQFyIhAgA2wgCmpBAnRqIAcgBpQgDyAQQQJ0aioCAENgQqINkpIiBkMAAAA4lDgCACAHIAaUIQYgC0ECaiELIAxBAmsiDA0ACwsgDiANBH0gASADIAtsIApqQQJ0aiAGIA8gC0ECdGoqAgBDYEKiDZKSIgZDAAAAOJQ4AgAgByAGlAUgBgs4AgAgCkEBaiIKIBJHDQALCwuNBgEKfyMAIgwhFCAAKAIIIRMgACgCBCEPIAwgACgCLCISIAl0Ig5BAnRBD2pBcHFrIg0kACAAKAIkQQAgCSAIG2shEEEBIAl0IhFBASAIGyEMIBIgDiAIGyEIAkACQCAHQQJHDQAgBkEBRw0AIAAgASANIAMgBCAFIBEgCiALEF0gAigCBCAPQQJtQQJ0aiIDIA0gDkECdPwKAAAgDEEBSA0BIABBQGshAUEAIQkDQCABIAMgCUECdGogAigCACAIIAlsQQJ0aiAAKAI8IA8gECAMEGYgCUEBaiIJIAxHDQALQQAhCQNAIAEgDSAJQQJ0aiACKAIEIAggCWxBAnRqIAAoAjwgDyAQIAwQZiAJQQFqIgkgDEcNAAsMAQsgB0EBRkEAIAZBAkYbRQRAIAdBASAHQQFKGyEHIABBQGshEkEAIQYDQCAAIAEgBiAObEECdGogDSADIAYgE2xBAnRqIAQgBSARIAogCxBdIAxBAU4EQCACIAZBAnRqIRVBACEJA0AgEiANIAlBAnRqIBUoAgAgCCAJbEECdGogACgCPCAPIBAgDBBmIAlBAWoiCSAMRw0ACwsgBkEBaiIGIAdHDQALDAELIAIoAgAhBiAAIAEgDSADIAQgBSARIAogCxBdIAAgASAOQQJ0aiAGIA9BAm1BAnRqIgEgAyATQQJ0aiAEIAUgESAKIAsQXQJAIA5BAUgNAEEAIQkgDkEBRwRAIA5BAXEhBCAOQX5xIQYDQCANIAlBAnQiA2oiBSAFKgIAQwAAAD+UIAEgA2oqAgBDAAAAP5SSOAIAIA0gA0EEciIDaiIFIAUqAgBDAAAAP5QgASADaioCAEMAAAA/lJI4AgAgCUECaiEJIAZBAmsiBg0ACyAERQ0BCyANIAlBAnQiA2oiBCAEKgIAQwAAAD+UIAEgA2oqAgBDAAAAP5SSOAIAC0EAIQkgDEEATA0AIABBQGshAQNAIAEgDSAJQQJ0aiACKAIAIAggCWxBAnRqIAAoAjwgDyAQIAwQZiAJQQFqIgkgDEcNAAsLIBQkAAsZAEEAIABBwMQAbEG8yQBqIABBAWtBAUsbC9YDAQR/IwBBEGsiBSQAQX8hAwJAAkAgAUH//ABMBEAgAUHAPkYNASABQeDdAEYNAQwCCyABQYD9AEYNACABQYD3AkYNACABQcC7AUcNAQtBASEEIAJBAWtBAUsNACAAQQAgAkHAxABsIgNBvMkAavwLACAAIAI2AjAgACACNgIIIABCwMOAgIALNwIAIAAgATYCGCAAIAE2AgwgACACNgIQIABB2ABqEHIgAEHAwwBqIgZBACADQfwFavwLACAAQeTDAGpBADYCACAAQeDDAGogAkEBRjYCACAAQdjDAGpClYCAgBA3AgAgAEHQwwBqQgE3AgAgAEHMwwBqIAI2AgAgAEHIwwBqIAI2AgAgAEHEwwBqQfgANgIAIAZB4KgBNgIAIAZBvB9BABBzGgJAAkACQAJAIAFB//wATARAIAFBwD5GDQEgAUHg3QBHDQJBBCEEDAQLIAFBgP0ARg0CIAFBgPcCRg0DIAFBwLsBRw0BQQIhBAwDC0EGIQQMAgtB2+wAQY83QdQAEBkAC0EDIQQLIAAgBDYC0ENBACEDIAVBADYCACAGQaDOACAFEHMaIAAgAUH//wNxQZADbjYCQCAAQQA2AjwgAEEANgIsCyAFQRBqJAAgAwufEwIJfwZ9IwBB8ABrIgskAAJAAkACQAJAAkACQAJAIAAoAggiCUEBa0ECSQRAAkAgACgCDCIHQf/8AEwEQCAHQcA+Rg0BIAdB4N0ARg0BDAkLIAdBgP0ARg0AIAdBwLsBRg0AIAdBgPcCRw0ICyAAKAIYIAdHDQECQCAAKAIcIgZB390ATARAIAZFDQEgBkHAPkYNAQwICyAGQeDdAEYNACAGQYD9AEcNBwsgACgCECAJRw0CIAAoAhRBA08NAyAAKAIgIgZBFEsNBEEBIAZ0QYGIwABxRQ0EDAULQbPVAEGgOUHUABAZAAtByCxBoDlB1gAQGQALQYosQaA5QdgAEBkAC0HH1gBBoDlB2QAQGQALIAZBKEYNACAGQTxGDQBBwd4AQaA5QdoAEBkACwJAAkACQAJ/AkACQAJAAkAgACgCLCIGQX9KBEAgBg0BQX8hBiAAKAIwQQFrQQJPDQIgBUEBSw0GAkACQCAFDQAgAkUNACABDQELIAQgB0H//wNxQZADbm8NBwsgAkEAIAEbRQRAA0AgAEEAQQAgAyAIIAlsQQJ0aiAEIAhrQQAQeiIGQQBIIgENCCAEIAggBiAIaiIGIAEbIgFKBEAgACgCCCEJIAYhCAwBCwsgASAERw0EIAAgBDYCSAwHCyACQQBIDQYgAS0AACIGQeAAcUHgAEYhCCAGQYABcSIKDQQgCARAQdEIQdAIIAZBEHEbIQkgB0EybSAGQQhxDQYaIAdB5ABtDAYLIAZBBXZBA3FBzQhqIQkgB0E8bEHoB20gBkEDdkEDcSIMQQNGDQUaIAcgDHRB5ABtDAULQavnAEGgOUHcABAZAAtB28IAQaA5Qd0AEBkAC0Hs1ABBoDlB3wAQGQALQY00QaA5QYwFEBkACyAGQQV2QQNxIglBzghqQc0IIAkbIQkgByAGQQN2QQNxdEGQA20LIQcgASACIAtB6wBqQQAgCyALQewAahBsIgJBAEgEQCACIQYMAQtB6gdB6QdB6AcgCBsgChshCkECQQEgBkEEcRshDCABIAsoAmxqIQggBQRAAkACQCAEIAdIDQAgCkHqB0YNACAAKAI4QeoHRw0BCyAAQQBBACADIARBABB5IQYMAgsgBCAHayIBBEAgACgCSCECIABBAEEAIAMgAUEAEHkiBkF/TARAIAAgAjYCSAwDCyABIAZHDQMLIAAgBzYCQCAAIAk2AjQgACAKNgI4IAAgDDYCMCAAIAggCy4BACADIAAoAgggAWxBAnRqIAdBARB6IgZBAEgNASAAIAQ2AkggBCEGDAELQX4hBiACIAdsIARKDQAgACAHNgJAIAAgCTYCNCAAIAo2AjggACAMNgIwQQAhBQJAIAJBAUgEQEEAIQYMAQtBACEGA0AgACAIIAsgBUEBdGoiCS4BACADIAAoAgggBmxBAnRqIAQgBmtBABB6IgFBAEgEQCABIQYMAwsgASAHRw0EIAYgB2ohBiAIIAkuAQBqIQggBUEBaiIFIAJHDQALCyAAIAY2AkggAyEFIAYhAyAAQcwAaiEMQQAhAQJAIAAoAggiCUEBSA0AIANBAUgNACAFRQ0AIAxFDQACf0EAIAMgCWwiAEEBSA0AGiAAQQFHBEAgAEEBcSECIABBfnEhAANAIAUgAUECdCIEaiIIQwAAAMBDAAAAQEMAAABAIAgqAgAiDyAPQwAAAEBeIggbQwAAAMBdIgcbIhAgECAPIAcbIAgbOAIAIAUgBEEEcmoiBEMAAADAQwAAAEBDAAAAQCAEKgIAIg8gD0MAAABAXiIEG0MAAADAXSIIGyIQIBAgDyAIGyAEGzgCACABQQJqIQEgAEECayIADQALQQAgAkUNARoLIAUgAUECdGoiAEMAAADAQwAAAEBDAAAAQCAAKgIAIg8gD0MAAABAXiIAG0MAAADAXSIBGyIQIBAgDyABGyAAGzgCAEEACyEKA0AgBSAKQQJ0IgBqIQcgACAMaiIOKgIAIRBBACEAA0AgECAHIAAgCWxBAnRqIgEqAgAiD5QiEUMAAAAAYEUEQCABIA8gDyARlJI4AgAgAEEBaiIAIANHDQELCyAHKgIAIRRBACEBA0ACQAJAIAEiBCICIANODQADQCAHIAIgCWxBAnRqKgIAIg9DAACAP14NASAPQwAAgL9dDQEgAkEBaiICIANHDQALQwAAAAAhDwwBCyACIANGBEBDAAAAACEPDAELIAJBH3UgAnEhCCAHIAIgCWxBAnRqKgIAIhCLIQ8gAiEBA0ACQCABIgBBAUgEQCAIIQAMAQsgECAHIABBAWsiASAJbEECdGoqAgCUQwAAAABgDQELCwJAIAIiASADTg0AA0AgECAHIAEgCWxBAnRqKgIAIhGUQwAAAABgRQ0BIAEgAiARiyIRIA9eIggbIQIgESAPIAgbIQ8gAUEBaiIBIANHDQALIAMhAQtBACENIABFBEAgECAHKgIAlEMAAAAAYCENCyAPQwAAgL+SIA8gD5SVIg8gD0NZ2YA0lJIiD4wgDyAQQwAAAABeGyEPAkAgACABTg0AIABBAWohCCABIABrQQFxBEAgByAAIAlsQQJ0aiIAIAAqAgAiECAQIA8gEJSUkjgCACAIIQALIAEgCEYNAANAIAcgACAJbEECdGoiCCAIKgIAIhAgECAPIBCUlJI4AgAgByAAQQFqIAlsQQJ0aiIIIAgqAgAiECAQIA8gEJSUkjgCACAAQQJqIgAgAUcNAAsLAkAgDSACQQFKcUUNACACIARMDQAgFCAHKgIAkyIQIAKylSERIARBAWohACACIARrQQFxBEAgByAEIAlsQQJ0aiIEQwAAgL9DAACAP0MAAIA/IBAgEZMiECAEKgIAkiISIBJDAACAP14iBBtDAACAv10iCBsiEyATIBIgCBsgBBs4AgAgACEECyAAIAJGDQADQCAHIAQgCWxBAnRqIgBDAACAv0MAAIA/QwAAgD8gECARkyISIAAqAgCSIhAgEEMAAIA/XiIAG0MAAIC/XSIIGyITIBMgECAIGyAAGzgCACAHIARBAWogCWxBAnRqIgBDAACAv0MAAIA/QwAAgD8gEiARkyIQIAAqAgCSIhIgEkMAAIA/XiIAG0MAAIC/XSIIGyITIBMgEiAIGyAAGzgCACAEQQJqIgQgAkcNAAsLIAEgA0cNAQsLIA4gDzgCACAKQQFqIgogCUcNAAsLCyALQfAAaiQAIAYPC0HZM0GgOUGxBRAZAAtBsDNBoDlB1AUQGQALQa3iAEGgOUHXABAZAAtBwOEAQaA5QdUAEBkAC7BDAyl/AX0BfCMAQcABayIGJAAgBiILQQA2AogBQX4hBgJAAkACQAJAAkACQAJAAkACQAJAAkACQCAAKAIMIiNBMm0iIEEDdSIeIARKDQAgACgCACErIAAoAgQhDiAgQQJ1IR0gIEEBdSERIAQgI0EZbUEDbCIGIAQgBkgbIQYCfwJ/AkACQAJ/AkACQAJAAkACQAJAAkACQAJAAkAgAkEBTARAIAYgACgCQCIBIAEgBkobIQYMAQsgAQ0BCyAAKAI8IhlFBEAgACgCCCAGbCIAQQFIDQ8gA0EAIABBAnT8CwAMDwsgBiAgSgRAIAYhBANAIABBAEEAIAMgBCAgIAQgIEgbQQAQeiIBQQBIBEAgASEGDBELIAMgACgCCCABbEECdGohAyAEIAFrIgRBAEoNAAsMDwsgBiAgTg0BQQEhGyAGIBFKBEAgESEUDAYLIBlB6AdGBEBBACEBQegHIRkMBQsgHSAGIAYgEUgbIAYgBiAdShshFAwFCyAAKAI0ISEgACgCOCEZIAAoAkAhFCALQQA2AqABIAtCADcDmAEgCyACNgKUASALIAE2ApABIAEtAAAhCSALQQA2ArwBQQIhECALQQI2AqgBIAsgCTYCuAEgCyAJQQF2Qf8AcyIENgKwASABLQABIRogAkEDTwRAIAtBAzYCqAEgAS0AAiEPQQMhEAsgC0GAgICAeDYCrAEgC0EhNgKkASACIBBLBEAgCyAQQQFqNgKoASABIBBqLQAAIQcLIAsgBzYCuAFBASEkIAsgByAPQQh0ckEBdkH/AXEgDyAaQQh0ckEBdkH/AXEgCUEPdCAaQQd0ckGA/gNxIARBEHRyckEIdHJB////B3M2ArABIAAoAjwiBEEBSARAQQEhGwwGCwJAAkACQCAZQeoHRw0AIARB6gdGDQAgACgCREUNAQsgGUHqB0YNAyAEQeoHRg0BQQEhGwwHCyAZQeoHRg0DCyAAKAIIIB1sIRtBASEnDAULIBlB6gdHBEBBASEbQQAhAQwDCyALQRBrIhEiJiQAQQEhGyAGIRRBACEBQQEMBwsgBiAUSCEEQX8gBA0KGkEBIRsMBAsgCyAAKAIIIB1sQQJ0QQ9qQXBxayIQIhEkACAAQQBBACAQIB0gFCAUIB1KG0EAEHoaIAYgFEghBEF/IAQNCRogEUEQayIRIiYkAEEBISdBASEbQQEMBQsgBiEUDAMLQQAhAQsgBiAUSCEEQX8gBA0GGiAZQeoHRw0BCyALQRBrIhEiJiQAQQAhEEEBDAELIAsgACgCCCARIBQgESAUShtsQQF0QQ9qQXBxayIRIiYkAEEAIRAgGUHqB0cNAUEACyEPIAVFIQlB6gchGUEAIQcMAQsgACAOaiEJIAAoAjxB6gdGBEAgCRByCyAAIBRB6AdsIAAoAgxtIgRBCiAEQQpKGzYCIAJAAkAgJARAIAAgACgCMDYCFCAAIBlB6AdGBH8gIUHNCGsiBEEDTw0CIARBoB9sQcA+agVBgP0ACzYCHAsgAEEQaiEOIAVBAXRBASABGyEaIBRBAXQhLCARIQQDQAJAAn8gF0UhBiALQZABaiEYIAQhEEEAIRVBACEcQQAhIkEAISojAEGQBWsiEiQAIBIiD0IANwOABQJAIA4oAgQiB0EBa0ECSQRAIAZFDQEgCUEANgLUEiAHQQFGDQEgCUEANgL8MwwBC0Hs1QBB4j5B6wAQGQALIAkoAuBCIgYgB0gEQCAJQawhakEAQZwh/AsAIAlBgIAENgKoISAJQQE2AvAzIAlCgICEgICAwAA3ArxCIAlCADcC8EEgCUKAgICAgJCeGDcC3EEgCUKCgICAwAI3AshCIA4oAgQhBwsCQCAHQQFHDQAgBkECRw0AIA4oAgwgCSgCjBJB6AdsRiEqCwJ/AkACQAJAAkACQAJAIAkoAtQSDQAgB0EBSA0AA0BBAiEWQQEhCAJAAkACQAJAAkAgDigCECIGDhUEAQEBAQEBAQEBBAEBAQEBAQEBAQIACyAGQShGDQIgBkE8Rw0AQQQhFkEDIQgMAwtB2+wAQeI+QZIBEBkAC0EEIRYMAQtBBCEWQQIhCAsgCSAVQaghbGoiDCAWNgKUEiAMIAg2AtgSIA4oAgxBCnUiDUEPSyIGDQJBASANdEGAkQJxRQ0CIAYNA0EBIA10QYCRAnFFDQMCQAJAIBZBAmsOAwEAAQALQd/TAEGrN0EsEBkACyAMQZQSaiEGIA4oAgghCCAMIA1BAWoiE0EFbDYCnBIgDEGMEmohByAWIBNBgIAUbEEQdmwhCgJAAkACQAJAIBMgDCgCjBJGBEAgDCgCkBIgCEYNAQsgDEGAE2ogE0HoB2wgCEEAECEgDCAINgKQEiAHKAIAIBNHDQELIAogDCgCmBJGDQIgDEHAggNBy4IDIAYoAgBBBEYiBhtB0IIDQfKCAyAGGyATQQhGGzYC0BIMAQsgBigCACEIIAxBgIMDQaiDAyATQXtxQQhGIgYbNgKsFSAMQQpBECAGGzYCpBIgDCATQRRsNgKgEiAMQcCCA0HLggMgCEEERiIGG0HQggNB8oIDIAYbIBNBCEYiBhs2AtASQYiFAyEfAkACQAJAIA1BC2sOBQEAAAACAAtB84UDIR8gBg0BQdvsAEGrN0HZABAZAAtB0IMDIR8LIAxBATYCyBIgDCAfNgLMEiAMQQA2AsQgIAxBCjoAiBIgDEHkADYChBIgDEGECmpBAEGACPwLAAsgByATNgIAIAwgCjYCmBILIBVBAWoiFSAOKAIEIgdIDQALC0ECIQgCQCAOKAIAIgZBAkcEQCAGIQgMAQsgB0ECRw0AIAkoAtxCQQFHBEBBAiEHIAkoAuBCQQFHDQELIAlBADYC2EIgCUEANgLQQiAJQag0aiAJQYATakGsAvwKAAAgDigCBCEHIA4oAgAhCAsgCSAHNgLgQiAJIAg2AtxCQbh+IA4oAghBwD5rQcC4AksNBRoCQCAaQQFGDQAgCSgC1BINAAJAIAdBAUgNAEEAIQ0DQEEAIQcgCSANQaghbGoiCCgC2BJBAEoEQCAIQdgSaiEGA0AgCCAHQQJ0akHkEmogGEEBEC42AgAgB0EBaiIHIAYoAgBIDQALCyAIIBhBARAuNgLwEiANQQFqIg0gDigCBCIHSA0ACyAHQQBMDQADQCAJIBxBqCFsaiITQgA3AvQSIBNB/BJqQQA2AgACQCATKALwEkUNACATQfQSaiENIBMoAtgSIgZBAUYEQCANQQE2AgAMAQsgGCAGQQJ0QdyJA2ooAgBBCBAvIQYgE0HYEmooAgAiCEEBSA0AIAZBAWohCiAIQQNxIRVBACEHIAhBAWtBA08EQCAIQXxxIR8DQCANIAdBAnRqIAogB3ZBAXE2AgAgDSAHQQFyIgZBAnRqIAogBnZBAXE2AgAgDSAHQQJyIgZBAnRqIAogBnZBAXE2AgAgDSAHQQNyIgZBAnRqIAogBnZBAXE2AgAgB0EEaiEHIB9BBGsiHw0ACwsgFUUNAANAIBMgB0ECdGpB9BJqIAogB3ZBAXE2AgAgB0EBaiEHIBVBAWsiFQ0ACwsgHEEBaiIcIA4oAgQiB0gNAAsLIBoNACAJKALYEkEBSA0AIAlBnDRqIQ1BACEVA0ACQCAHQQFIDQAgDSAVQQJ0IgpqIRNBACEIIBUEQCAVQQFrIQYDQCAJIAhBqCFsaiIMIApqQfQSaigCAARAAkAgB0ECRw0AIAgNACAYIA9BgAVqEG4gEygCAA0AIBhBsIQDQQgQLyEiCyAMIBggFUEBIAwgBkECdGpB9BJqKAIAQQBHQQF0EG8gGCAPIAxBzRVqLAAAIAxBzhVqLAAAIAwoApgSEHAgDigCBCEHCyAIQQFqIgggB0gNAAsMAQsDQCAJIAhBqCFsaiIGKAL0EgRAAkAgB0ECRw0AIAgNACAYIA9BgAVqEG4gEygCAA0AIBhBsIQDQQgQLyEiCyAGIBhBAEEBQQAQbyAYIA8gBkHNFWosAAAgBkHOFWosAAAgBigCmBIQcCAOKAIEIQcLIAhBAWoiCCAHSA0ACwsgFUEBaiIVIAkoAtgSSA0ACwsgB0ECRw0EAkACQAJAIBoOAwACAQILIBggD0GABWoQbkEAISIgCSAJKALUEkECdGpBjDRqKAIARQ0FDAYLIAkgCSgC1BJBAnRqQfQSaigCAEEBRg0DCyAPIAkuAdBCNgKABSAPIAkuAdJCNgKEBQwEC0Hb7ABB4j5BmAEQGQALQaTPAEGrN0ErEBkACyAYIA9BgAVqEG5BACEiIAkgCSgC1BJBAnRqQZw0aigCAA0BCyAYQbCEA0EIEC8hIgsCQCAOKAIEIgdBAkcNACAiDQBBAiEHIAkoAuRCQQFHDQAgCUGsK2pBAEGACPwLACAJQQA2AuxBIAlBCjoAsDMgCUHkADYCrDMgCUEBNgLwMyAOKAIEIQcLAn8gByAOKAIMbCAOKAIAIA4oAghsTiItRQRAIBAhBiAJQZgSagwBCyAPIAkoApgSQQJqIAdsQQF0QQ9qQXBxayIGIhIkACAJQZgSagshCEEBIRYgDyAIKAIAQQF0IAZqQQRqIiU2AgQCQAJAIBpFBEAgIkUhFgwBCyAJKALkQkUNAEEAIRYgDigCBCIHQQJHDQEgGkECRw0BIAkgCSgC/DNBAnRqQZw0aigCAEEBRiEWCyAOKAIEIQcLAkACQCAHQQFIDQAgCSgC1BIiCkEASkEBdCEIAkAgCkEBSA0AIBpBAkcNACAKQQJ0IAlqQfASaigCAEEAR0EBdCEICyAJIBggBkEEaiAPQYwFaiAaIAgQcUEBIQcgDigCBCEIIAkgCSgC1BJBAWo2AtQSIAhBAkgNAANAAkAgFgRAIAkgB0GoIWxqIBggDyAHQQJ0aigCAEEEaiAPQYwFaiAaAn9BACAJKALUEiAHayIIQQFIDQAaIBpBAkYEQCAJIAdBqCFsaiAIQQJ0akHwEmooAgBBAEdBAXQMAQtBAUECIAkoAuRCGwsQcQwBCyAPIAdBAnRqKAIAQQRqQQAgDygCjAVBAXT8CwALIAkgB0GoIWxqIgggCCgC1BJBAWo2AtQSIAdBAWoiByAOKAIEIghIDQALIA4oAgBBAkcNACAIQQJHDQAgCSgCjBIhCiAPKAKMBSEcIAYgCSgB1EI2AQAgJSAJKAHYQjYBACAJIAYgHEEBdCIIaigBADYB1EIgCSAIICVqKAEANgHYQkGAgAQgCkEDdCIHbSEIIA8oAoQFISggDygCgAUhKSAKQQFOBEAgCMEiCCAoIAkvAdJCIhVrwWxBD3VBAWpBAXUhLiAIICkgCS8B0EIiH2vBbEEPdUEBakEBdSEWIAdBASAHQQFKGyEYQQAhCgNAICUgCkEBaiIIQQF0IgxqIhNB//8BIBUgLmoiFcEiDSAGIAxqLgEAIgxBBXVsIBMuAQBBCHRqIAxBC3RBgPADcSANbEEQdWogFiAfaiIfwSINIAYgCkEBdGoiCi4BBCAKLgEAaiAMQQF0aiIKQQd1bGogCkEJdEGA/ANxIA1sQRB1aiINQQd1QQFqQQF1IgpBgIB+IApBgIB+ShsgDUH//v8DShs7AQAgCCIKIBhHDQALCyAHIBxIBEAgKMEhDCApwSETA0AgB0EBdCENICUgB0EBaiIHQQF0IgpqIghB//8BIAYgCmouAQAiCkEFdSAMbCAILgEAQQh0aiAKQQt0QYDwA3EgDGxBEHVqIAYgDWoiCC4BBCAILgEAaiAKQQF0aiIIQQd1IBNsaiAIQQl0QYD8A3EgE2xBEHVqIgpBB3VBAWpBAXUiCEGAgH4gCEGAgH5KGyAKQf/+/wNKGzsBACAHIBxHDQALCyAJICg7AdJCIAkgKTsB0EIgHEEBSA0BQQAhBwNAIAYgB0EBaiIHQQF0IgpqIgggCC4BACITIAogJWoiDS4BACIKaiIIQf//ASAIQf//AUgbIghBgIB+IAhBgIB+Shs7AQAgDSATIAprIghB//8BIAhB//8BSBsiCEGAgH4gCEGAgH5KGzsBACAHIBxHDQALDAELIAYgCSgC1EI2AQAgCSAGIA8oAowFIhxBAXRqKAEANgLUQgsgCyAOKAIIIBxsIAkuAYwSQegHbG0iCDYCjAEgEiAIQQEgDigCACITQQJGIg0bQQF0QQ9qQXBxayIKIggkACAOKAIEIQcgLUUEQCAIIAkoApgSQQJqIhIgB2xBAXQiCEEPakFwcWsiBiQAIAYgECAI/AoAACAPIAYgEkEBdGo2AgQgDyAGNgIACyAKIBAgDRshDAJAIBMgByAHIBNKG0EBSA0AQQAhCiAGIQcDQCAJIApBqCFsakGAE2ogDCAHQQJqIBwQIgJAIA4oAgAiE0ECRw0AIAsoAowBIghBAUgNACAIQQNxIQ1BACEHIAhBAWtBA08EQCAIQXxxIRUDQCAQIAdBAXQiEiAKakEBdGogDCASai8BADsBACAQIBJBAnIiCCAKakEBdGogCCAMai8BADsBACAQIBJBBHIiCCAKakEBdGogCCAMai8BADsBACAQIBJBBnIiCCAKakEBdGogCCAMai8BADsBACAHQQRqIQcgFUEEayIVDQALCyANRQ0AA0AgECAHQQF0IgggCmpBAXRqIAggDGovAQA7AQAgB0EBaiEHIA1BAWsiDQ0ACwsgCkEBaiIKIBMgDigCBCIHIAcgE0obTg0BIA8gCkECdGooAgAhBwwACwALAkAgE0ECRw0AIAdBAUcNACAqRQRAIAsoAowBIgZBAUgNASAGQQNxIQhBACEKIAZBAWtBA08EQCAGQXxxIRYDQCAQIApBAnQiEmoiBiAGLwEAOwECIBAgEkEGcmogECASQQRyai8BADsBACAQIBJBCnJqIBAgEkEIcmovAQA7AQAgECASQQ5yaiAQIBJBDHJqLwEAOwEAIApBBGohCiAWQQRrIhYNAAsLIAhFDQEDQCAQIApBAnRqIgYgBi8BADsBAiAKQQFqIQogCEEBayIIDQALDAELIAlBqDRqIAwgBkECaiAcECIgCygCjAEiBkEBSA0AIAZBA3EhCkEAIQcgBkEBa0EDTwRAIAZBfHEhFgNAIBAgB0ECdGogDCAHQQF0ai8BADsBAiAQIAdBAXIiBkECdGogDCAGQQF0ai8BADsBAiAQIAdBAnIiBkECdGogDCAGQQF0ai8BADsBAiAQIAdBA3IiBkECdGogDCAGQQF0ai8BADsBAiAHQQRqIQcgFkEEayIWDQALCyAKRQ0AA0AgECAHQQJ0aiAMIAdBAXRqLwEAOwECIAdBAWohByAKQQFrIgoNAAsLQQAhByAOIAkoAsQgQQJGBH8gCSgCjBJBCGtBfHFB7IkDaigCACAJKAKEEmwFQQALNgIUAkAgGkEBRgRAIAkoAuBCIgZBAUgNASAGQQdxIQogBkEBa0EHTwRAIAZBeHEhBgNAIAkgB0GoIWxqQQo6AIgSIAkgB0EBckGoIWxqQQo6AIgSIAkgB0ECckGoIWxqQQo6AIgSIAkgB0EDckGoIWxqQQo6AIgSIAkgB0EEckGoIWxqQQo6AIgSIAkgB0EFckGoIWxqQQo6AIgSIAkgB0EGckGoIWxqQQo6AIgSIAkgB0EHckGoIWxqQQo6AIgSIAdBCGohByAGQQhrIgYNAAsLIApFDQEDQCAJIAdBqCFsakEKOgCIEiAHQQFqIQcgCkEBayIKDQALDAELIAkgIjYC5EILQQALIQYgD0GQBWokACAGRQsEQCALKAKMASIGIAAoAghsIQcMAQtBfSAaRQ0GGiALIBQ2AowBIAAoAggiBiAUbCIHQQFOBEAgBEEAIAYgLGz8CwALIBQhBgsgBCAHQQF0aiEEIAYgF2oiFyAUSA0AC0EBIQhBESEHIAVFIgkgJHFFBEBBACEQQQAhDwwDC0EAIRAgCygCpAEgCygCrAFnakEUQQAgACgCOEHpB0YbakEPayACQQN0Sg0BAkAgGUHpB0YEQCALQZABakEMEC4iBUUEQEHpByEZDAQLIAtBkAFqQQEQLiEGIAtBkAFqQYACEDBBAmohFyALKAKsAWchBEHpByEZIAsoAqQBISQMAQtBASEFIAtBkAFqQQEQLiEGIAIgCygCpAEiJCALKAKsAWciBGpBGWtBA3VrIRcLIAsgCygClAFBACAXIAQgJGpBIGsgAiAXayICQQN0SiIEGyISazYClAFBACACIAQbIQJBACEPQQEhCUEAIAUgBBsMAwsgAEGA/QA2AhxB2+wAQaA5QYUDEBkAC0EAIQ9BASEJC0EAIRJBACEGQQALIQogJkEBIBsgChtBAnRBD2pBcHFrIgQiBSQAAkAgCkUiDiAncSIaRQ0AIAhFDQAgAEEAQQAgBCAdIBQgFCAdShtBABB6GiAEIRALIAAgK2ohDUENIQQCQAJAAkACQAJAAkAgIUHNCGsOBQMCAgABBAtBEyEEDAILQRUhBAwBC0ERIQQLIAsgBDYCgAEgDUGczgAgC0GAAWoQc0UNAUHtxABBoDlB6wMQGQALICENDQsgCyAAKAIwNgJwIA1BmM4AIAtB8ABqEHMNAgJAIApFBEBBACEhIAZBAEchGyAFQRBrIhckAAwBCyAFIAAoAgggHWxBAnRBD2pBcHFrIhckACAGRQRAQQAhIUEAIRsMAQsgC0EANgJgIA1Bms4AIAtB4ABqEHMNBCANIAEgAmogEiAXIB1BABB0GiALIAtBiAFqNgJQQQEhIUEBIRsgDUG/HyALQdAAahBzDQULIAsgBzYCQCANQZrOACALQUBrEHMNBQJ/IBlB6AdHBEACQCAZIAAoAjwiBEYNACAEQQFIDQAgACgCRA0AIA1BvB9BABBzDQkLIA0gAUEAIAkbIAIgAyAgIBQgFCAgShsgC0GQAWoQdAwBCyALQf//AzsBhAEgACgCCCAUbCIEQQFOBEAgA0EAIARBAnT8CwALAkAgACgCPEHpB0cNACAhBEAgACgCRA0BCyALQQA2AjAgDUGazgAgC0EwahBzDQkgDSALQYQBakECIAMgHkEAEHQaC0EACyEJAkAgDw0AIAAoAgggFGwiBUEBSA0AQQAhBCAFQQFHBEAgBUEBcSEIIAVBfnEhDwNAIAMgBEECdGoiBSAFKgIAIBEgBEEBdGouAQCyQwAAADiUkjgCACADIARBAXIiBkECdGoiBSAFKgIAIBEgBkEBdGouAQCyQwAAADiUkjgCACAEQQJqIQQgD0ECayIPDQALIAhFDQELIAMgBEECdGoiBSAFKgIAIBEgBEEBdGouAQCyQwAAADiUkjgCAAsgCyALQYQBajYCICANQZ/OACALQSBqEHMNCCALKAKEASgCPCEPAkAgDiAbcg0AIA1BvB9BABBzDQogC0EANgIQIA1Bms4AIAtBEGoQcw0LQQAhESANIAEgAmogEiAXIB1BABB0GiALIAtBiAFqNgIAIA1Bvx8gCxBzDQxBgPcCIAAoAgxtIQ4gACgCCCISQQFIDQAgI0GQA0gNACASIB5sIQggEiAUIB5rbCEGA0BBACEEA0AgAyAEIBJsIBFqIgUgBmpBAnRqIgEgDyAEIA5sQQJ0aioCACIvIC+UIi8gFyAFIAhqQQJ0aioCAJRDAACAPyAvkyABKgIAlJI4AgAgBEEBaiIEIB5HDQALIBFBAWoiESASRw0ACwsCQCAhRQ0AIAAoAggiEkEBSA0AICNBkANIDQAgHkEBIB5BAUobIgRB/P///wdxIQYgBEEDcSEFQQAhASAEQQFrQQNJIQ4DQEEAIQQgBiERIA5FBEADQCADIAQgEmwgAWpBAnQiCGogCCAXaioCADgCACADIARBAXIgEmwgAWpBAnQiCGogCCAXaioCADgCACADIARBAnIgEmwgAWpBAnQiCGogCCAXaioCADgCACADIARBA3IgEmwgAWpBAnQiCGogCCAXaioCADgCACAEQQRqIQQgEUEEayIRDQALCyAFIhEEQANAIAMgBCASbCABakECdCIIaiAIIBdqKgIAOAIAIARBAWohBCARQQFrIhENAAsLIAFBAWoiASASRw0ACyASIB5sIRFBgPcCIAAoAgxtIQZBACEHA0BBACEEA0AgAyAEIBJsIAdqIBFqQQJ0IgVqIgEgDyAEIAZsQQJ0aioCACIvIC+UIi8gASoCAJRDAACAPyAvkyAFIBdqKgIAlJI4AgAgBEEBaiIEIB5HDQALIAdBAWoiByASRw0ACwsCQCAaRQ0AIAAoAgghDiAUIB1OBEACQCAOIB5sIghBAUgNACAIQQNxIQFBACEEIAhBAWtBA08EQCAIQXxxIREDQCADIARBAnQiBmogBiAQaioCADgCACADIAZBBHIiBWogBSAQaioCADgCACADIAZBCHIiBWogBSAQaioCADgCACADIAZBDHIiBWogBSAQaioCADgCACAEQQRqIQQgEUEEayIRDQALCyABRQ0AA0AgAyAEQQJ0IgVqIAUgEGoqAgA4AgAgBEEBaiEEIAFBAWsiAQ0ACwtBgPcCIAAoAgxtIQYgDkEBSA0BICNBkANIDQFBACERA0BBACEEA0AgAyAEIA5sIBFqIAhqQQJ0IgVqIgEgDyAEIAZsQQJ0aioCACIvIC+UIi8gASoCAJRDAACAPyAvkyAFIBBqKgIAlJI4AgAgBEEBaiIEIB5HDQALIBFBAWoiESAORw0ACwwBC0GA9wIgACgCDG0hBiAOQQFIDQAgI0GQA0gNAEEAIREDQEEAIQQDQCADIAQgDmwgEWpBAnQiBWoiASAPIAQgBmxBAnRqKgIAIi8gL5QiLyABKgIAlEMAAIA/IC+TIAUgEGoqAgCUkjgCACAEQQFqIgQgHkcNAAsgEUEBaiIRIA5HDQALCwJAIAAoAigiBEUNACAAKAIIIQEgBLJDLRUqOpS7RO85+v5CLuY/ohBTITAgASAUbCIBQQFIDQAgMLYhLyABQQNxIQ9BACEEIAFBAWtBA08EQCABQXxxIQUDQCADIARBAnQiBmoiASABKgIAIC+UOAIAIAMgBkEEcmoiASABKgIAIC+UOAIAIAMgBkEIcmoiASABKgIAIC+UOAIAIAMgBkEMcmoiASABKgIAIC+UOAIAIARBBGohBCAFQQRrIgUNAAsLIA9FDQADQCADIARBAnRqIgEgASoCACAvlDgCACAEQQFqIQQgD0EBayIPDQALCyALKAKIASEDIAsoAqwBIQEgACAZNgI8IAAgG0UgCkEAR3E2AkQgAEEAIAEgA3MgAkECSBs2AlQgCSAUIAlBAEgbCyEGCyALQcABaiQAIAYPC0HOwwBBoDlB7QMQGQALQYHHAEGgOUH2AxAZAAtB/McAQaA5QfkDEBkAC0H0xQBBoDlB/QMQGQALQYfDAEGgOUGEBBAZAAtBgccAQaA5QZMEEBkAC0GNyQBBoDlBpQQQGQALQYfDAEGgOUGsBBAZAAtBgccAQaA5Qa0EEBkAC0H8xwBBoDlBsAQQGQALQdvsAEGgOUHoAxAZAAvPBAIGfwF9IwAiCyEKIARBAUgEQCAKJABBfw8LAkACQAJAIAFFDQAgAkEBSA0AIAUNACAAKAIMIQZBASEJAkACQAJAIAEtAAAiB0EDcUEBaw4DAAABAgtBAiEJDAELQXwhCCACQQJIDQIgAS0AAUE/cSEJC0F8IQgCfyAGIAdBA3ZBA3F0QZADbSAHQYABcQ0AGiAHQeAAcUHgAEYEQCAGQTJtIAdBCHENARogBkHkAG0MAQsgBkE8bEHoB20gB0EDdkEDcSIHQQNGDQAaIAYgB3RB5ABtCyAJbCIHQQFIDQEgB0EZbCAGQQNsSg0BIAQgByAEIAdIGyEECyAAKAIIIgZBAWtBAk8NASALIAQgBmxBAnRBD2pBcHFrIgYkAAJAIAAgASACIAYgBCAFEHkiCEEBSA0AIAAoAgggCGwiAEEBSA0AQQAhBCAAQQFHBEAgAEEBcSEBIABBfnEhAANAIAMgBEEBdGogBiAEQQJ0aioCAEMAAABHlCIMQwAAAMcgDEMAAADHXhsiDEMA/v9GIAxDAP7/Rl0bkPwAOwEAIAMgBEEBciICQQF0aiAGIAJBAnRqKgIAQwAAAEeUIgxDAAAAxyAMQwAAAMdeGyIMQwD+/0YgDEMA/v9GXRuQ/AA7AQAgBEECaiEEIABBAmsiAA0ACyABRQ0BCyADIARBAXRqIAYgBEECdGoqAgBDAAAAR5QiDEMAAADHIAxDAAAAx14bIgxDAP7/RiAMQwD+/0ZdG5D8ADsBAAsLIAokACAIDwtBs9UAQaA5QaoGEBkACycBAX8jAEEQayIDJAAgAyACNgIAIAAgASADEH0hACADQRBqJAAgAAu8BQEDfyMAQTBrIgMkACAAKAIEIQUgACgCACEEIAMgAjYCLCAAIARqIQRBeyECAkACQAJAAkACQAJAAkACQAJAAkACQCABQakfaw4nAAoKCgoKCgoKCgoKCgoKCgoKCgIDCgEKBAYKCgoKBwoKCgoKBQgJCgsgAyADKAIsIgFBBGo2AiwgASgCACIBRQRAQX8hAgwKCyABIAAoAjQ2AgBBACECDAkLIAMgAygCLCIBQQRqNgIsIAEoAgAiAUUEQEF/IQIMCQsgASAAKAJUNgIAQQAhAgwICyAAQgA3AjAgAEIANwJQIABCADcCSCAAQUBrIgFCADcCACAAQgA3AjhBACECIARBvB9BABBzGiAAIAVqEHIgACAAKAIINgIwIAEgACgCDEGQA202AgAMBwsgAyADKAIsIgFBBGo2AiwgASgCACIBRQRAQX8hAgwHCyABIAAoAgw2AgBBACECDAYLIAMgAygCLCIBQQRqNgIsIAEoAgAiAUUEQEF/IQIMBgsgACgCPEHqB0YEQCADIAE2AgAgBEHBHyADEHMhAgwGCyABIAAoAiQ2AgBBACECDAULIAMgAygCLCIBQQRqNgIsIAEoAgAiAUUEQEF/IQIMBQsgASAAKAIoNgIAQQAhAgwECyADIAMoAiwiAUEEajYCLEF/IQIgASgCACIBQYCAAmpB//8DSw0DIAAgATYCKEEAIQIMAwsgAyADKAIsIgFBBGo2AiwgASgCACIBRQRAQX8hAgwDCyABIAAoAkg2AgBBACECDAILIAMgAygCLCIAQQRqNgIsQX8hAiAAKAIAIgBBAUsNASADIAA2AhAgBEHOHyADQRBqEHMhAgwBCyADIAMoAiwiAEEEajYCLCAAKAIAIgBFBEBBfyECDAELIAMgADYCICAEQc8fIANBIGoQcyECCyADQTBqJAAgAgswAQF/IwBBEGsiAiQAIAIgAkEMajYCACAAIAEgAhB9GiACKAIMIQAgAkEQaiQAIAALuAIBBX8jAEEQayIGJABBfCEEAkAgAkEBSA0AAkAgACgCBCIFRQRAIAAgAS0AADoAACAAAn8gAS0AACIDQYABcQRAQcA+IANBA3ZBA3F0QZADbgwBC0GgAUHQACADQQhxGyADQeAAcUHgAEYNABpB4AMgA0EDdkEDcSIDQQNGDQAaQcA+IAN0QeQAbgs2AqgCIAEtAAAhBwwBCyABLQAAIgcgAC0AAHNBA0sNAQtBASEDAkACQAJAIAdBA3FBAWsOAwEBAAILIAJBAkgNAiABLQABQT9xIgMNAQwCC0ECIQMLIAAoAqgCIAMgBWpsQcAHSg0AIAEgAiAGQQ9qIAAgBUECdGpBCGogACAFQQF0akHIAWpBABBsIgRBAUgNACAAIAAoAgQgA2o2AgRBACEECyAGQRBqJAAgBAuOCgEMf0F/IQUCQCABQQFIDQAgACgCBCABSA0AAkACQAJ/AkACQAJ/AkACQAJAIAFBAWsOAgEAAgsgAC8ByAEiBcEhCAJ/IAUgAC8BygEiBkYEQEF+IQUgCEEBdEEBciIGIANKDQogAiAALQAAQfwBcUEBcjoAACACQQFqDAELQX4hBSAGwSAIaiAIQfsBSmpBAmoiBiADSg0JIAIgAC0AAEH8AXFBAnI6AABBASEHIAJBAWohCQJAIAAvAcgBIgjBIgVB+wFMBEAgCSAFOgAADAELIAIgBUF8ciIFOgABQQIhByACIAggBUH/AXFrQQJ2OgACCyAHIAlqCyEHIAQEQEEBIAMgBkoNAxoLIAFBAXEMBQtBfiEFIAAuAcgBIgYgA04NByACIAAtAABB/AFxOgAAIAJBAWohByAGQQFqIQZBACEFIARFDQUgAyAGTA0FIAAvAcgBIQoMAgsgAUEBSgshECAALwHIASIGwSEKQQEhDSAGIAAvAcoBIg5GBEBBAiEFIApB//8DcSEIA0AgBSIGIAFGDQIgBkEBaiEFIAAgBkEBdGovAcgBIAhGDQALIAEgBkohDQsgCkECQQEgCkH7AUobakECaiEHAkAgAUEBayIPQQJIDQAgD0EBIA9BAUobIgVBAWsiBkEDcSEIIAVBAmtBA0kEf0EBBUEBIQUgBkF8cSIMIQoDQCAAIAVBAXRqIgsuAcoBIgkgByAOwSIGakECQQEgBkH7AUobampBAkEBIAlB+wFKG2ogCy4BzAEiBmpBAkEBIAZB+wFKG2ogCy4BzgEiBmpBAkEBIAZB+wFKG2ohByAKQQRrIgoEQCAAIAVBBGoiBUEBdGovAcgBIQ4MAQsLIAxBAXILIQUgCEUNAANAIAcgACAFQQF0ai4ByAEiBmpBAkEBIAZB+wFKG2ohByAFQQFqIQUgCEEBayIIDQALC0F+IQUgByAAIA9BAXRqLgHIAWoiBiADSg0FIAAtAAAhBSACIAFBgH9yIgg6AAEgAiAFQQNyOgAADAELQX4hBSAKwSABbEECaiIGIANKDQQgAC0AACEFIAIgAToAASACIAVBA3I6AABBACENIAEhCAsgAkECaiEHAkAgBEUNACADIAZrIglFDQAgAiAIQcAAcjoAASAJQQFrQf8BbSEFIAlBgAJOBEAgB0H/ASAFQQEgBUEBShsiBvwLACACIAZqQQJqIQcLIAcgBUGBfmwgCWpBAWs6AAAgB0EBaiEHIAMhBgsgDSAQcQRAIAFBAWsiBUEBIAVBAUobIQtBACEFA0ACfyAAIAVBAXRqLwHIASIMwSIIQfsBTARAIAcgCDoAAEEBDAELIAcgCEF8ciIJOgAAIAcgDCAJQf8BcWtBAnY6AAFBAgsgB2ohByAFQQFqIgUgC0cNAAsLQQAhBSABQQFGDQEgAUEBcQshDiABQX5xIQFBACEFIABByAFqIQsgAEEIaiEMA0AgByAMIAVBAnRqKAIAIAsgBUEBdGoiCC4BAPwKAAAgByAILgEAaiIJIAwgBUEBciIIQQJ0aigCACALIAhBAXRqIgguAQD8CgAAIAkgCC4BAGohByAFQQJqIQUgAUECayIBDQALIA5FDQELIAcgACAFQQJ0aigCCCAAIAVBAXRqIgBByAFqLgEA/AoAACAHIAAuAcgBaiEHCwJAIARFDQAgByACIANqIgBPDQAgB0EAIAAgB2v8CwALIAYhBQsgBQsYAEEAIABBsCZsQcitAmogAEEBa0EBSxsLrgYBBH8jAEEgayIFJABBfyEGAkACQCABQf/8AEwEQCABQcA+Rg0BIAFB4N0ARg0BDAILIAFBgP0ARg0AIAFBgPcCRg0AIAFBwLsBRw0BCyACQQFrQQFLDQAgA0GAEGsiBEEDSw0AIARBAkYNACAAQQAgAkGwJmwiBkHIrQJq/AsAIAAgAjYC8G4gACACNgJwIABC1KuCgMDbETcCACAAQQA2ArQBIAAgATYCkAEgAEHcjQFqQQAgAEEIahBUIAAgAjYCDCAAIAI2AgggAEEANgJMIABCADcCOCAAQgk3AiwgAEKowwE3AiQgAEKA/YCAwAI3AhwgAEKA/YCAgOgHNwIUIAAgACgCkAE2AhAgACgCtAEhByAAQdSrAmoiBEEAIAZB9AFq/AsAIABBnKwCaiAHNgIAIABB9KsCakKAgICA0AI3AgAgAEHcqwJqIAI2AgAgAEHYqwJqIAI2AgAgBEHgqAE2AgAgAEGErAJqQoGAgIAQNwIAIABB/KsCakL/////DzcCACAAQZCsAmpBGDYCACAAQeyrAmpChYCAgBA3AgAgAEHgqwJqQoCAgIAQNwIAIARBvB9BABBnGiAAAn8CQAJAAkAgAUH//ABMBEAgAUHAPkYNASABQeDdAEcNAkEEDAQLIAFBgP0ARg0CQQEgAUGA9wJGDQMaIAFBwLsBRw0BQQIMAwtBBgwCC0Hb7ABBjzdB1AAQGQALQQMLNgLwqwJBACEGIAVBADYCECAEQaDOACAFQRBqEGcaIAUgACgCLDYCACAEQaofIAUQZxogAEKBgICAEDcClAEgACABIAJsQbgXajYCoAEgAEKY+P//n4oBNwKAASAAIAM2AmwgAEKYeDcCiAEgAEKY+P//j4N/NwJ4IABCmPj//48DNwKkASAAQYgnNgKcASAAQYCAATsB9G4gAEEBNgKsbyAAQoDoi4CAgIDAPzcC+G4gAEHpBzYCkG8gAEHRCDYCoG8gAEEANgK8ASAAIAAoApABIgE2AsQBIAAgAUHkAG02AqwBIAAgAUH6AW02AnQgAEHIAWpBAEGo7QD8CwAgACADNgLAAQsgBUEgaiQAIAYLogQBBX8CQCACQQFIDQAgAkEBcSEKAkAgAkEBRwRAIAJBfnEhCANAIAEgB0ECdGogACADIAdqIAZsIARqQQF0ai4BALI4AgAgASAHQQFyIglBAnRqIAAgAyAJaiAGbCAEakEBdGouAQCyOAIAIAdBAmohByAIQQJrIggNAAsgCkUNAQsgASAHQQJ0aiAAIAMgB2ogBmwgBGpBAXRqLgEAsjgCAAtBACEHIAVBAE4EQCACQQFHBEAgAkF+cSEEA0AgASAHQQJ0aiICIAIqAgAgACADIAdqIAZsIAVqQQF0ai4BALKSOAIAIAEgB0EBciICQQJ0aiIIIAgqAgAgACACIANqIAZsIAVqQQF0ai4BALKSOAIAIAdBAmohByAEQQJrIgQNAAsgCkUNAgsgASAHQQJ0aiIBIAEqAgAgACADIAdqIAZsIAVqQQF0ai4BALKSOAIADwsgBUF+Rw0AIAZBAkgNACACQX5xIQVBASEEA0BBACEHIAUhCCACQQFHBEADQCABIAdBAnRqIgkgCSoCACAAIAMgB2ogBmwgBGpBAXRqLgEAspI4AgAgASAHQQFyIglBAnRqIgsgCyoCACAAIAMgCWogBmwgBGpBAXRqLgEAspI4AgAgB0ECaiEHIAhBAmsiCA0ACwsgCgRAIAEgB0ECdGoiCCAIKgIAIAAgAyAHaiAGbCAEakEBdGouAQCykjgCAAsgBEEBaiIEIAZHDQALCwvuzQEDXX0efwJ+IwBBgOAAayJoJAAgaEEANgLsAyAAQQA2AtiNAUF/IWkCQCACQQFIDQAgBEH8CSAEQfwJSBsicUEBSA0AIHFBAUYEQEF+IWkgACgCkAEgAkEKbEYNAQsgACAAKAIAaiFwIAAoAmxBgxBHBEAgACgCdCGAAQsgACgCBCGFASAAKAKoASFpIGggaEHoA2o2AqADIHBBn84AIGhBoANqEGcaIGhBADYCqAMgBSBpIAUgaUgbIXkCQAJ/An8CQAJAAkACQAJAAkACQAJAIAAoAixBB0gNACAAKAKQASJtQYD9AEgNAAJAIAAoAnAgAmwiBUEBSA0AIAVBA3EhagJAIAVBAWtBA0kEQEEAIQUMAQsgBUF8cSIFIWwDQCApIAEga0ECdCJpaioCACILIAsgKV4bIgwgASBpQQRyaioCACINIAwgDV0bIg4gASBpQQhyaioCACIMIAwgDl4bIhAgASBpQQxyaioCACIOIA4gEF4bISkgJSALIAsgJV0bIgsgDSALIA1eGyILIAwgCyAMXhsiCyAOIAsgDl4bISUga0EEaiFrIGxBBGsibA0ACwsgakUNAANAICkgASAFQQJ0aioCACILIAsgKV4bISkgJSALIAsgJV0bISUgBUEBaiEFIGpBAWsiag0ACwtDAACAP0EBIHl0spUhOSAAQdg7aigCACKBASFpIABB1DtqKAIAInohayAGBEAgbUEybSF4IG1B3wBsQTJtIgUgB0F+cSIHIAUgB0gbInsgAEHMO2ooAgAid2sidEEBTgRAIABB5DtqIXUgAEHIH2ohgwEgAEGIJ2ohfCAAQeQ8aiF9IABBiBhqIXZDDWwVOkEBIHlBCCB5QQhKG0EIa3SylSILIAuUIjpDAABAQJQhTyBoKALoAyGEAQNAIAAoAuA7RQRAIABBATYC4DsgAEHwATYCyC4LIHggdCB0IHhKGyFpIAAoAsg7IW0CfyAAKALEASIHQYD9AEcEQCB3IAdBgPcCRw0BGiBpQQJtIWkgd0ECbQwBCyBpQQNsQQJtIWkgd0EDbEECbQshbCCEASgCSCEFIAAgCiAGIAAgACgCyC4iakECdGpBiBhqIH0gaUHQBSBqayJqIGkgakgbIGwgCCAJIAcQayAAKgLcO5IiFjgC3DsCQCAAKALILiJvIGlqIgdBzwVMBEAgACAHNgLILgwBC0MAAIA/IG1BAWoifkHkACBtQeQASBuylSEXIABBnX9BASAAKALQOyJuQeIAShsgbmo2AtA7QdAFIWpBACFrQwAAAAAhEEMAAAAAIQ0DQCAQIHYga0ECdCJpaioCACILIAsgEF4bIg4gdiBpQQRyaioCACIMIAwgDl4bIhAgdiBpQQhyaioCACIOIA4gEF4bIhAgdiBpQQxyaioCACIPIA8gEF4bIRAgDSALIAsgDV0bIgsgDCALIAxeGyILIA4gCyAOXhsiCyAPIAsgD14bIQ0ga0EEaiFrIGpBBGsiag0ACyANIBCMIgsgCyANXRshDUEAIWkDQCBoQfAwaiBpQQN0aiJqIGlBAnQia0GA+gJqKgIAIgsgayB2aiJrKgIAlDgCACBqIAsgayoCwAeUOAIEIGhB8DBqQd8DIGlrImpBA3RqImsgCyB2IGpBAnRqKgIAlDgCACBrIAsgdkHPBSBpa0ECdGoqAgCUOAIEIGlBAWoiaUHwAUcNAAsgdiB8QcAH/AoAACAKIAYggwEgfSAHQdAFayBsIG9rQdAFaiAIIAkgACgCxAEQayELIAAgB0HgA2s2AsguIAAgCzgC3DsgACBuQQZ0aiJyQfA8aiFvIA0gOV8EQCBvIABB4gBBfiAAKALQOyIFQQJIGyAFakEGdGoiBUGoPWopAgA3AjggbyAFQaA9aikCADcCMCBvIAVBmD1qKQIANwIoIG8gBUGQPWopAgA3AiAgbyAFQYg9aikCADcCGCBvIAVBgD1qKQIANwIQIG8gBUH4PGopAgA3AgggbyAFQfA8aikCADcCAAwBCwJAIAUoAgAiB0EBSA0AIAUqAgQhCyAFKAIsIWxBACFpIAdBAUcEQCAHQQFxIWsgB0F+cSFqA0AgaEHwEmogbCBpQQF0ai4BAEEDdGoiByALIGhB8DBqIGlBA3RqIm4qAgSUOAIEIAcgCyBuKgIAlDgCACBoQfASaiBsIGlBAXIiB0EBdGouAQBBA3RqIm4gCyBoQfAwaiAHQQN0aiIHKgIAlDgCACBuIAsgByoCBJQ4AgQgaUECaiFpIGpBAmsiag0ACyBrRQ0BCyBoQfASaiBsIGlBAXRqLgEAQQN0aiIHIAsgaEHwMGogaUEDdGoiaSoCBJQ4AgQgByALIGkqAgCUOAIACyAFIGhB8BJqEGVBASFpIGgqAvASIhMgE1wEQCBvQQA2AgAMAQsDQEEAIGlrQQN0IGhqQfAwaiIFKgIAIgsgaEHwEmogaUEDdGoiByoCACINkyEMIAcqAgQiDiAFKgIEIhSSIQ9DAAAAACEQAn1DAAAAACANIAuSIhIgEpQiCyAOIBSTIg4gDpQiDZJD75KTIV0NABpD2w/Jv0PbD8k/IA5DAAAAAF0bIA4gEpQgC0MF+Nw+lCANkpQgC0MhsS0/lCANkiALQ2UJsD2UIA2SlJWTIAsgDV0NABpD2w/Jv0PbD8k/IA5DAAAAAF0bIBIgDpQiDiALIA1DBfjcPpSSlCALIA1DIbEtP5SSIAsgDUNlCbA9lJKUlZJD2w/Jv0PbD8k/IA5DAAAAAF0bkwtDg/kiPpQiEiAAIGlBAnQiBWoiByJsKgLIAZMiFCAHQYgJaiJqKgIAkyEOAkAgDCAMlCILIA8gD5QiDZJD75KTIV0NACALIA1eBEBD2w/Jv0PbD8k/IAxDAAAAAF0bIAwgD5QgCyANQwX43D6UkpQgCyANQyGxLT+UkiALIA1DZQmwPZSSlJWTIRAMAQtD2w/Jv0PbD8k/IAxDAAAAAF0bIAwgD5QiDCALQwX43D6UIA2SlCALQyGxLT+UIA2SIAtDZQmwPZQgDZKUlZJD2w/Jv0PbD8k/IAxDAAAAAF0bkyEQCyAQQ4P5Ij6UIgwgEpMiECAUkyILkPwAIWsgaEHwA2ogBWogDiAOkPwAspMiDYsgCyBrspMiC4uSOAIAIAdByBBqIgcqAgAhDiBoQeDRAGogBWpDAACAPyALIAuUIgsgC5QiC0PRhXNHlEMAAIA/kpVDj8J1vJI4AgAgaEGwC2ogBWpDAACAPyAOIA0gDZQiDSANlJIgCyALkpJDAACAPpRD0YVzR5RDAACAP5KVQ4/CdbySOAIAIGwgDDgCyAEgaiAQOAIAIAcgCzgCACBpQQFqImlB8AFHDQALQQIhaSBoKgLoUSEMA0AgaUECdCIFIGhBsAtqaiIHIAcqAgAiDSAMIAUgaGpB3NEAaioCACIOIGhB4NEAaiBpQQFqImlBAnRqKgIAIgsgCyAOXRsiDiAMIA5dG0PNzMy9kiIMIAwgDV0bQ2ZmZj+UOAIAIAshDCBpQe8BRw0ACyByQYA9aiKCAUEANgIAIAAoAsg7InNFBEAgAEL5hdSAld/AitAANwKcOCAAQvmF1ICd38CKUDcC5DggAEL5hdSAnd/AilA3Auw4IABC+YXUgJXfwIrQADcCpDggAEL5hdSAnd/AilA3AvQ4IABC+YXUgJXfwIrQADcCrDggAEL5hdSAnd/AilA3Avw4IABC+YXUgJXfwIrQADcCtDggAEL5hdSAnd/AilA3AoQ5IABC+YXUgJXfwIrQADcCvDggAEL5hdSAld/AitAANwLEOCAAQvmF1ICd38CKUDcCjDkgAEL5hdSAld/AitAANwLMOCAAQvmF1ICd38CKUDcCnDkgAEL5hdSAnd/AilA3ApQ5IABC+YXUgJXfwIrQADcC1DggAEH5hdSABTYC3DggAEH5hdSAfTYCpDkgAEH5hdSAfTYCqDkgAEH5hdSABTYC4DgLIGggEyATkiILIAuUIGgqAvQSIgsgC5IiCyALlJIgaCoC+BIiCyALlCBoKgLoMCILIAuUkiBoKgL8EiILIAuUkiBoKgLsMCILIAuUkpIgaCoCgBMiCyALlCBoKgLgMCILIAuUkiBoKgKEEyILIAuUkiBoKgLkMCILIAuUkpIgaCoCiBMiCyALlCBoKgLYMCILIAuUkiBoKgKMEyILIAuUkiBoKgLcMCILIAuUkpJD/+bbLpK7EFu2QzuqOD+UIhM4ApBRQwAAAAAhFEEAIQdBBCFpQwAAAAAhHkMAAAAAIR9DAAAAACEgQwAAAAAhO0MAAAAAISFDAAAAACESA0BDAAAAACEOQwAAAAAhD0MAAAAAIQsgB0EBaiJsQQJ0ImtBwIEDaigCACIFIGlKBEADQCALIGhB8BJqIGlBA3RqImoqAgAiCyALlEEAIGlrQQN0IGhqQfAwaiJuKgIAIgsgC5SSIGoqAgQiCyALlJIgbioCBCILIAuUkiINkiELIA8gDSBpQQJ0ImogaEGwC2pqKgIAQwAAAACXlJIhDyAOIA0gDZJDAAAAPyBoQfADaiBqaioCAJOUkiEOIGlBAWoiaSAFRw0ACwsgC0Moa25OXUEAIAsgC1sbRQRAIG9BADYCAAwCCyAHQQJ0ImogACAAKALEO0HIAGxqaiJpQZwvaiALOAIAIGhBkNEAaiBraiALQ//m2y6SIhm7EFu2IgxDO6o4P5Q4AgAgaEHg2gBqIGpqIAw4AgAgaUHcM2ogDDgCACAAIGpqImlBnDhqIWsgaUHkOGohbgJAAn0gcwRAIAAgamoif0GcOGoqAgAhDSB/QeQ4aioCAAwBCyAAIGpqIn9B5DhqIAw4AgAgf0GcOGogDDgCACAMIg0LIhC7IA27RAAAAAAAAB5AoGRFDQAgECAMkyAMIA2TXgRAIG4gEEMK1yO8kiIQOAIADAELIGsgDUMK1yM8kiINOAIACyALQ30dkCaSIRUCQCAMIBBeBEAgbiAMOAIAIGsgDEMAAHDBkiILIA0gCyANXhsiDTgCACAMIRAMAQsgDCANXUUNACBrIAw4AgAgbiAMQwAAcEGSIgsgECALIBBdGyIQOAIAIAwhDQsgaEGw2wBqIGpqIA8gFZUiCyBpQcwuaiJrKgIAIGlBnC9qKgIAIg+RQwAAAACSIGlB5C9qKgIAIhiRkiBpQawwaioCACIakZIgaUH0MGoqAgAiG5GSIGlBvDFqKgIAIhyRkiBpQYQyaioCACIdkZIgaUHMMmoqAgAiJpGSIGlBlDNqKgIAIieRkiAPQwAAAACSIBiSIBqSIBuSIBySIB2SICaSICeSQwAAAEGUu0QWVueerwPSPKCftpVDpHB9P5YiDyAPlCIPIA+UIg+UIhggCyAYXhsiCzgCACAUIAuSIRQgB0EJTwRAIBQgaCBqakGM2wBqKgIAkyEUCyASIBmRkiESIB8gDiAVlZIhHyA7IA+SITsgISAMIA2TIBAgDZNDrMUnN5KVkiEhIGsgCzgCACAeIAdBEmuyQ4/C9TyUQwAAgD+SIBSUIg0gDSAeXRshHiAgIAsgB0EIa7KUkiEgIAUhaSBsIgdBEkcNAAsgaCATOALAUCBoIBNDAAAgwJIiCzgC8E9BASFrQQQhaiATIQ4DQCBrQQJ0IgcgaEHA0ABqaiAOIAdBwIEDaigCACIFIGprsiINIA2SQwAAgD6UIgySIg4gaEGQ0QBqIAdqKgIAIg0gDSAOXhsiDjgCACBoQfDPAGogB2ogCyAMkyILIA1DAAAgwJIiDSALIA1eGyILOAIAIAUhaiBrQQFqImtBE0cNAAtBECFrQcABIWwgaCoCtFAhDCBoKgKEUSELA0AgayIFQQJ0IgcgaEHA0ABqaiJpIAsgbCAHQcCBA2ooAgAibGuyIgsgC5JDAACAPpQiDZIiCyBpKgIAIg4gCyAOXRsiCzgCACBoQfDPAGogB2oiByAMIA2TIg0gByoCACIMIAwgDV0bIgw4AgAgBUEBayFrQQAhaiAFDQALQQAhaQNAQwAAAAAhFCBpIHJqQZw9aiBpQQJ0IgUgaEHwzwBqaioCACATk0MAAAAAlyATIGhBwNAAaiAFaioCAEMAACBAkpNDAAAAAJeSQwAAgEKUu0QAAAAAAADgP6Cc/AIiBUH/ASAFQf8BSBs6AAAgaUEBaiJpQRNHBEAgaEGQ0QBqIGlBAnRqKgIAIRMMAQsLA0AgACBqQcgAbGoiBUGgNGoqAgAhCyAFQZw0aioCACENIAVB7DNqKgIAIQ4gBUHoM2oqAgAhECAFQeQzaioCACEPIAVB4DNqKgIAIRMgBUHcM2oqAgAhFSAFQZg0aioCACEZIAVBlDRqKgIAIRggBUGQNGoqAgAhGiAFQYw0aioCACEbIAVBiDRqKgIAIRwgBUGENGoqAgAhHSAFQYA0aioCACEmIAVB/DNqKgIAIScgBUH4M2oqAgAhKiAFQfQzaioCACErIAVB8DNqKgIAISxBACFrQ6lfY1ghDANAIAwgDCAVIAAga0HIAGxqIgVB3DNqKgIAkyIRIBGUQwAAAACSIBMgBUHgM2oqAgCTIhEgEZSSIA8gBUHkM2oqAgCTIhEgEZSSIBAgBUHoM2oqAgCTIhEgEZSSIA4gBUHsM2oqAgCTIhEgEZSSICwgBUHwM2oqAgCTIhEgEZSSICsgBUH0M2oqAgCTIhEgEZSSICogBUH4M2oqAgCTIhEgEZSSICcgBUH8M2oqAgCTIhEgEZSSICYgBUGANGoqAgCTIhEgEZSSIB0gBUGENGoqAgCTIhEgEZSSIBwgBUGINGoqAgCTIhEgEZSSIBsgBUGMNGoqAgCTIhEgEZSSIBogBUGQNGoqAgCTIhEgEZSSIBggBUGUNGoqAgCTIhEgEZSSIBkgBUGYNGoqAgCTIhEgEZSSIA0gBUGcNGoqAgCTIhEgEZSSIAsgBUGgNGoqAgCTIhEgEZSSIhEgDCARXRsgaiBrRhshDCBrQQFqImtBCEcNAAsgFCAMkiEUIGpBAWoiakEIRw0AC0MAAAAAIQ1DAAAAAEMAAIA/IBeTIG1BAkgbIQsgACgCmC8hakEAIQdBBCFuQQAhc0MAAAAAIRBDAAAAACEPQwAAAAAhDgNAQwAAAAAhDCAHQQFqIgVBAnRBwIEDaigCACJsIG4iaUoEQANAIAwgaEHwEmogaUEDdGoiayoCACIMIAyUQQAgaWtBA3QgaGpB8DBqIn8qAgAiDCAMlJIgayoCBCIMIAyUkiB/KgIEIgwgDJSSkiEMIGlBAWoiaSBsRw0ACwsgACAHQQJ0ImlqQaw5aiJrIAsgayoCAJQiEyAMIAwgE10bIhM4AgAgECAMIAwgEF0bIhAgDEMoa25OlF0EQCAFIAUgcyAMIDogbCBua7IiFZReGyBPIBWUIAwgEyAMIBNeG10bIXMLIA8gDJIgDyAHQQtJImsbIQ8gDiAOIAySIGsbIQ4gaEGg2QBqIGlqIAwgDUMK1yM8Q83MTD0gByBqSBuUXTYCACANQ83MTD2UIg0gDCAMIA1dGyENIGwhbiAFIgdBEkcNAAsgACgCxAFBgPcCRgRAIAAgCyAAKgL0OZQiDCAWQ7SikTmUIgsgCyAMXRsiDDgC9DkCQCA6QwAAIEFDAADwQSBqQRRGIgUbIhBDAABAQJSUQwAAIEOUIAsgDCALIAxeG11FBEAgCyA6IBCUQwAAIEOUXkUNAQtBFCFzCyBoIAtDCtcjPEPNzEw9IAUbIA2UXTYC6FkgCyAOkiEOC0MAAIA/IH5BGSBtQRlIG7KVIQ1DAACAPyB+QQogbUEKSBuylSELIBRDAAAAPpRDAACQQZUhDCByQZg9aiAPIA6VQwAAgD8gDiAPXhs4AgACQCBzQRRGBEBBEkEUIGgoAuhZGyFzDAELIHNBAWsiBUERSw0AIAUgcyBoQaDZAGogBUECdGooAgAbIXMLIAyRIVAgACAAKgK8O0Omm0S7kiIOIBK7EAu2QwAAoEGUIgwgDCAOXRsiDjgCvDsgACANQwAAgD8gDZMgACoCwDuUIg2SIA0gDCAOQwAA8MGSXRs4AsA7IAAqAqA5IS0gACoC2DghPCAAKgKcOSEuIAAqAtQ4IT0gACoCmDkhLyAAKgLQOCE+IAAqApQ5ITAgACoCzDghUSAAKgKQOSExIAAqAsg4IVIgACoCjDkhMiAAKgLEOCFTIAAqAog5ITMgACoCwDghVCAAKgKEOSE0IAAqArw4IVUgACoCgDkhNSAAKgK4OCFWIAAqAvw4ITYgACoCtDghVyAAKgL4OCE3IAAqArA4IVggACoC9DghOCAAKgKsOCFZIAAqAvA4ISggACoCqDghWiAAKgLsOCFbIAAqAqQ4IVwgACoC5DghXSAAKgKcOCFeIAAqAug4IV8gACoCoDghYCBoKgKcWyENIGgqAphbIQwgaCoClFshECBoKgKQWyEPIGgqAoxbIRMgaCoCiFshEiBoKgKEWyEUIGgqAoBbIRUgaCoC/FohFiBoKgL4WiEXIGgqAvRaIRkgaCoC8FohGCBoKgLsWiEaIGgqAuhaIRsgaCoC4FohHCBoKgLkWiEdIIIBIB9DAACQQZUiREMAAIA/IESTQwAAAD8gIUMAAJBBlSAAKALIOyIFQQpIG5SSOAIAIAAgHkMAABBBlSIOIAAqApQvQ83MTD+UIh4gDiAeXhsiDjgClC8gckH4PGoiByAgQwAAgDyUOAIAIAAgBUEBakGQzgAgBUGPzgBIGyJpNgLIOyAAIAAoAsQ7QQFqQQhvNgLEOyByQfQ8aiJqIA44AgAgACoCpDohRSAAKgKYOiEmIAAqApw6IScgACoCoDohKiAAKgK4OiErIAAqAvg5ISwgACoC2DohIiAAKgK8OiERIAAqAvw5IT8gACoC3DohIyAAKgLAOiFAIAAqAoA6IUEgACoC4DohJCAAKgLEOiFCIAAqAoQ6IUMgACoC5DohRiAAKgL4OiFHIAAqAvw6IUggACoCgDshSSAAIAsgHEOXOa0+lEMAAAAAkiAdQ82sZT6UkiAbQ1rxDT2UkiAaQ/ipKr6UkiAYQwmln76UkiAZQ9AltL6UkiAXQ/rti76UkiAWQzQw0r2UkiAVQzQw0j2UkiAUQ/rtiz6UkiASQ9AltD6UkiATQwmlnz6UkiAPQ/ipKj6UkiAQQ1rxDb2UkiAMQ82sZb6UkiANQ5c5rb6UkiIelEMAAIA/IAuTIg4gACoChDsiYZSSOAKEOyAAIAsgHEOHirE+lEMAAAAAkiAdQxuDlj6UkiAbQ2AjST6UkiAaQ8RCjT2UkiAYQ8RCjb2UkiAZQ2AjSb6UkiAXQxuDlr6UkiAWQ4eKsb6UkiAVQ4eKsb6UkiAUQxuDlr6UkiASQ2AjSb6UkiATQ8RCjb2UkiAPQ8RCjT2UkiAQQ2AjST6UkiAMQxuDlj6UkiANQ4eKsT6UkiIflCAOIEmUkjgCgDsgACALIBxD0CW0PpRDAAAAAJIgHUOXOa0+lJIgG0MJpZ8+lJIgGkP67Ys+lJIgGEPNrGU+lJIgGUP4qSo+lJIgF0M0MNI9lJIgFkNa8Q09lJIgFUNa8Q29lJIgFEM0MNK9lJIgEkP4qSq+lJIgE0PNrGW+lJIgD0P67Yu+lJIgEEMJpZ++lJIgDEOXOa2+lJIgDUPQJbS+lJIiIJQgDiBIlJI4Avw6IAAgCyAcQwAAgD6UQwAAAACSIB1DAACAPpSSIBtDAACAPpSSIBpDAACAPpSSIBhDAACAPpSSIBlDAACAPpSSIBdDAACAPpSSIBZDAACAPpSSIBVDAACAPpSSIBRDAACAPpSSIBJDAACAPpSSIBNDAACAPpSSIA9DAACAPpSSIBBDAACAPpSSIAxDAACAPpSSIA1DAACAPpSSIiGUIA4gR5SSOAL4OiBoIB4gRpND5ughP5QgQyBCk0Pm6KE+lJIiSjgCjFogaCAfICSTQ+boIT+UIEEgQJND5uihPpSSIks4AohaIGggICAjk0Pm6CE/lCA/IBGTQ+booT6UkiJMOAKEWiBoICEgIpND5ughP5QgLCArk0Pm6KE+lJIiTTgCgFogaCAfICSSImJDTdYIP5QgQSBAkiJjQ03WiD6UkyAqQ03WCD+UkzgCmFogaCAgICOSImRDTdYIP5QgPyARkiJlQ03WiD6UkyAnQ03WCD+UkzgClFogaCAhICKSImZDTdYIP5QgLCArkiJnQ03WiD6UkyAmQ03WCD+UkyJOOAKQWiBdIF6SIiJDlzktPpRDAAAAAJIgXyBgkiIjQ82s5T2UkiBbIFySIiRDWvGNPJSSICggWpIiKEP4qaq9lJIgOCBZkiI4QwmlH76UkiA3IFiSIjdD0CU0vpSSIDYgV5IiNkP67Qu+lJIgNSBWkiI1QzQwUr2UkiA0IFWSIjRDNDBSPZSSIDMgVJIiM0P67Qs+lJIgMiBTkiIyQ9AlND6UkiAxIFKSIjFDCaUfPpSSIDAgUZIiMEP4qao9lJIgLyA+kiIvQ1rxjbyUkiAuID2SIi5DzazlvZSSIC0gPJIiLUOXOS2+lJIhPCAiQ4eKMT6UQwAAAACSICNDG4MWPpSSICRDYCPJPZSSIChDxEINPZSSIDhDxEINvZSSIDdDYCPJvZSSIDZDG4MWvpSSIDVDh4oxvpSSIDRDh4oxvpSSIDNDG4MWvpSSIDJDYCPJvZSSIDFDxEINvZSSIDBDxEINPZSSIC9DYCPJPZSSIC5DG4MWPpSSIC1Dh4oxPpSSIT0gIkPQJTQ+lEMAAAAAkiAjQ5c5LT6UkiAkQwmlHz6UkiAoQ/rtCz6UkiA4Q82s5T2UkiA3Q/ipqj2UkiA2QzQwUj2UkiA1Q1rxjTyUkiA0Q1rxjbyUkiAzQzQwUr2UkiAyQ/ipqr2UkiAxQ82s5b2UkiAwQ/rtC76UkiAvQwmlH76UkiAuQ5c5Lb6UkiAtQ9AlNL6UkiE+ICJDAAAAPpRDAAAAAJIgI0MAAAA+lJIgJEMAAAA+lJIgKEMAAAA+lJIgOEMAAAA+lJIgN0MAAAA+lJIgNkMAAAA+lJIgNUMAAAA+lJIgNEMAAAA+lJIgM0MAAAA+lJIgMkMAAAA+lJIgMUMAAAA+lJIgMEMAAAA+lJIgL0MAAAA+lJIgLkMAAAA+lJIgLUMAAAA+lJIhIiAcQ/rtiz6UQwAAAACSIB1D+KkqvpSSIBtDlzmtvpSSIBpDWvENPZSSIBhD0CW0PpSSIBlDNDDSPZSSIBdDCaWfvpSSIBZDzaxlvpSSIBVDzaxlPpSSIBRDCaWfPpSSIBJDNDDSvZSSIBND0CW0vpSSIA9DWvENvZSSIBBDlzmtPpSSIAxD+KkqPpSSIA1D+u2LvpSSISMgHEMbg5Y+lEMAAAAAkiAdQ8RCjb2UkiAbQ4eKsb6UkiAaQ2AjSb6UkiAYQ2AjST6UkiAZQ4eKsT6UkiAXQ8RCjT2UkiAWQxuDlr6UkiAVQxuDlr6UkiAUQ8RCjT2UkiASQ4eKsT6UkiATQ2AjST6UkiAPQ2AjSb6UkiAQQ4eKsb6UkiAMQ8RCjb2UkiANQxuDlj6UkiEkIBxDCaWfPpRDAAAAAJIgHUNa8Q09lJIgG0P67Yu+lJIgGkOXOa2+lJIgGEM0MNK9lJIgGUPNrGU+lJIgF0PQJbQ+lJIgFkP4qSo+lJIgFUP4qSq+lJIgFEPQJbS+lJIgEkPNrGW+lJIgE0M0MNI9lJIgD0OXOa0+lJIgEEP67Ys+lJIgDENa8Q29lJIgDUMJpZ++lJIhKCAcQ309pz6UQwAAAACSIB1D0osKPpSSIBtD0osKvpSSIBpDfT2nvpSSIBhDfT2nvpSSIBlD0osKvpSSIBdD0osKPpSSIBZDfT2nPpSSIBVDfT2nPpSSIBRD0osKPpSSIBJD0osKvpSSIBNDfT2nvpSSIA9DfT2nvpSSIBBD0osKvpSSIAxD0osKPpSSIA1DfT2nPpSSIRYgBUEDSCEFIDtDAACQQZUhFyAAKgKYOyEMAkAgaUEFTARAIAAqArg7IQ8gACoCsDshDSAAKgKsOyEQIAAqAqg7IRQgACoCpDshEyAAKgKgOyEVIAAqApw7IRIMAQsgACAmQwFqMj+UIGdD3+D7PpQgZkMu4vs9lJOSIEdDzqq3P5STIg0gCyANlJQgDiAMlJIiDDgCmDsgACAnQwFqMj+UIGVD3+D7PpQgZEMu4vs9lJOSIEhDzqq3P5STIg0gCyANlJQgDiAAKgKcO5SSIhI4Apw7IAAgKkMBajI/lCBjQ9/g+z6UIGJDLuL7PZSTkiBJQ86qtz+UkyINIAsgDZSUIA4gACoCoDuUkiIVOAKgOyAAIEVDAWoyP5QgQyBCkkPf4Ps+lCAeIEaSQy7i+z2Uk5IgYUPOqrc/lJMiDSALIA2UlCAOIAAqAqQ7lJIiEzgCpDsgACBNIAsgTZSUIA4gACoCqDuUkiIUOAKoOyAAIEwgCyBMlJQgDiAAKgKsO5SSIhA4Aqw7IAAgSyALIEuUlCAOIAAqArA7lJIiDTgCsDsgACBKIAsgSpSUIA4gACoCtDuUkjgCtDsgACBOIAsgTpSUIA4gACoCuDuUkiIPOAK4OwtBFCBzIAUbIWwgaCAeIDyTOAL8WSBoIB8gPZM4AvhZIGggICA+kzgC9FkgaCAhICKTOALwWSAAICY4Arg6IAAgKzgC2DogACAsOAKYOiAAIBE4Atw6IAAgITgC+DkgACAnOAK8OiAAID84Apw6IAAgQDgC4DogACAgOAL8OSAAICo4AsA6IAAgQTgCoDogACBCOALkOiAAIB84AoA6IAAgRTgCxDogACBDOAKkOiAAIB44AoQ6IAAqAsg6IQsgACAAKgKoOjgCyDogACALOALoOiAAIAAqAog6OAKoOiAAIBY4Aog6IAApAow6IYYBIAAgKDgCjDogACkCzDohhwEgACAAKQKsOjcCzDogACCHATcC7DogACAkOAKQOiAAIIYBNwKsOiAAIAAqAtQ6OAL0OiAAIAAqArQ6OALUOiAAKgKUOiELIAAgIzgClDogACALOAK0OiBoIA+RQxOb9b+SOAK8WiBoIA2RQ3Rgob+SOAK0WiBoIBCRQ7hzCsCSOAKwWiBoIBSRQ1t8ccCSOAKsWiBoIBORQ7nFzL+SOAKoWiBoIBWRQyOk4r+SOAKkWiBoIBKRQx5rXsCSOAKgWiBoIAyRQxbrtcCSOAKcWiBoIFBDFK5Hv5I4ArhaIGggaioCAEO1bx6+kjgCwFogggEqAgAhCyBoIBdDPWQ+v5I4AshaIGggC0M0gjm/kjgCxFogaCAHKgIAQx7BjT2SOALMWiBoIAAqAsA7Q+Iei72SOALQWkGMggMgaEHwzgBqIGhB8NkAahBqIGhCgICAhIyAgNfCADcD2F4gaEKAgPiVhICA/MEANwPQXiBoQoCAsJeEgID/wgA3A8heIGhCgID4lISAgK7CADcDwF4gaEKAgPiXhICAhMIANwO4XiBoQoCA4JOEgIDkwQA3A7BeIGhCgIDAjISAgKjBADcDqF4gaEKAgICOhICAuMIANwOgXiBoQoCAgPyDgIDhQjcDmF4gaEKAgMiWhICAuMIANwOQXiBoQoCAgIwENwOIXiBoQoCAoJGMgIDQwQA3A4BeQQAhagNAIGhBgN4AaiBqQQJ0aiIFKgIAIQxBICFrQQAhaQNAIAwgaEHwzgBqIGlBAnRqKgIAIGlByABsIGpqQYDaAmosAACylJIgaEHwzgBqIGlBAXIiB0ECdGoqAgAgB0HIAGwgampBgNoCaiwAALKUkiEMIGlBAmohaSBrQQJrImsNAAsgBSAMOAIAQQAhayBqQQFqImpBGEcNAAsDQCBoQYDeAGoga0ECdGoiBSoCACEMQRghakEAIWkDQCAMIHUgaUECdGoqAgAgaUHIAGwga2pBgOwCaiwAALKUkiB1IGlBAXIiB0ECdGoqAgAgB0HIAGwga2pBgOwCaiwAALKUkiEMIGlBAmohaSBqQQJrImoNAAsgBSAMOAIAIGtBAWoia0EYRw0AC0EAIWkDQAJ9QwAAgD8gaEGA3gBqIGlBAnRqIgUqAgBDAAAAPJRDAAAAP5QiC0MAAABBXUUNABpDAAAAACALQwAAAMFeRQ0AGkMAAAA/IAsgC1wNABogC4wgCyALQwAAAABdIgcbIg1DAADIQZRDAAAAP5KO/AAiakECdEGQzQJqKgIAIgtDAACAPyALIA0garJDCtcjvZSSIg2UkyANQwAAgD8gCyALlJOUlJIiC4wgCyAHG0MAAAA/lEMAAAA/kgshCyAFIAs4AgAgaUEBaiJpQRhHDQALIGhCgICQkISAgMA/NwPYXSBoQoCA0JCEgID4wQA3A9BdIGhCgICgjISAgMjBADcDyF0gaEKAgMCQhICAqMEANwPAXSBoQoCAoI2EgICowQA3A7hdIGhCgICAjoSAgIrCADcDsF0gaEKAgICFhICAwMAANwOoXSBoQoCAgPyLgICAQTcDoF0gaEKAgICIhICAxMEANwOYXSBoQoCAwIyEgIDcwQA3A5BdIGhCgICAgISAgLBBNwOIXSBoQoCAoI2EgICgwQA3A4BdQQAhbQNAIG1BGGohBSBoQYDdAGogbUECdGoiByoCACEMQSAhakEAIWkDQCAMIGhB8M4AaiBpQQJ0aioCACAFIGlByABsakGA2gJqLAAAspSSIGhB8M4AaiBpQQFyImtBAnRqKgIAIAUga0HIAGxqQYDaAmosAACylJIhDCBpQQJqIWkgakECayJqDQALIAcgDDgCAEEAIQcgbUEBaiJtQRhHDQALA0BBGCFrIAdBGGohBSBoQYDdAGogB0ECdGoiaioCACEMQQAhaQNAIAwgdSBpQQJ0aioCACAFIGlByABsakGA7AJqLAAAspSSIHUgaUEBciJtQQJ0aioCACAFIG1ByABsakGA7AJqLAAAspSSIQwgaUECaiFpIGtBAmsiaw0ACyBqIAw4AgAgB0EBaiIHQRhHDQALQQAhaQNAAn1DAACAPyBoQYDdAGogaUECdGoiBSoCAEMAAAA8lEMAAAA/lCILQwAAAEFdRQ0AGkMAAAAAIAtDAAAAwV5FDQAaQwAAAD8gCyALXA0AGiALjCALIAtDAAAAAF0iBxsiDUMAAMhBlEMAAAA/ko78ACJqQQJ0QZDNAmoqAgAiC0MAAIA/IAsgDSBqskMK1yO9lJIiDZSTIA1DAACAPyALIAuUk5SUkiILjCALIAcbQwAAAD+UQwAAAD+SCyELIAUgCzgCACBpQQFqImlBGEcNAAsgaEKAgICChICAmEE3A9hcIGhCgIDAiYSAgMBANwPQXCBoQoCAgICMgICwQTcDyFwgaEKAgICMhICAkMEANwPAXCBoQoCAgIWEgICoQTcDuFwgaEKAgID8i4CAwEE3A7BcIGhCgICgk4SAgPBANwOoXCBoQoCAgIaEgICgwAA3A6BcIGhCgICAhQw3A5hcIGhCgIDgj4yAgKBANwOQXCBoQoCAwImMgIDQQDcDiFwgaEKAgICIhICAwEE3A4BcQRghakEAIW1BACFrA0Aga0ECdCIFIGhBgN8AamogBSB1aioCACBoQYDdAGogBWoqAgCUOAIAIAVBBHIiBSBoQYDfAGpqIAUgdWoqAgAgaEGA3QBqIAVqKgIAlDgCACBrQQJqIWsgakECayJqDQALA0AgbUEwaiEFIGhBgNwAaiBtQQJ0aiIHKgIAIQxBICFqQQAhaQNAIAwgaEHwzgBqIGlBAnRqKgIAIAUgaUHIAGxqQYDaAmosAACylJIgaEHwzgBqIGlBAXIia0ECdGoqAgAgBSBrQcgAbGpBgNoCaiwAALKUkiEMIGlBAmohaSBqQQJrImoNAAsgByAMOAIAQQAhByBtQQFqIm1BGEcNAAsDQCAHQTBqIQUgaEGA3ABqIAdBAnRqImsqAgAhDEEYIWpBACFpA0AgDCBoQYDfAGogaUECdGoqAgAgBSBpQcgAbGpBgOwCaiwAALKUkiBoQYDfAGogaUEBciJtQQJ0aioCACAFIG1ByABsakGA7AJqLAAAspSSIQwgaUECaiFpIGpBAmsiag0ACyBrIAw4AgAgB0EBaiIHQRhHDQALQQAhaQNAIGlBAnQiBSBoQYDeAGpqKgIAIgsgACAFakHkO2oqAgCUIQ1DAACAPyALkyEMAn1DAACAPyBoQYDcAGogBWoiBSoCAEMAAAA8lCILQwAAAEFdRQ0AGkMAAIC/IAtDAAAAwV5FDQAaQwAAAAAgCyALXA0AGiALjCALIAtDAAAAAF0iBxsiDkMAAMhBlEMAAAA/ko78ACJqQQJ0QZDNAmoqAgAiC0MAAIA/IAsgDiBqskMK1yO9lJIiDpSTIA5DAACAPyALIAuUk5SUkiILjCALIAcbCyELIAUgDSAMIAuUkjgCACBpQQFqImlBGEcNAAsgdSBoQYDcAGpB4AD8CgAAQaCCAyBoQYDfAGogdRBqIHJBlD1qIGgqAoRfOAIAIGgqAoBfIQsgckGQPWogbDYCACByQYQ9aiALOAIAIAAgbDYCmC8gckH8PGogRDgCACBvQQE2AgALIHcgeGohdyB0IHhrInRBAEoNAAsLIAAgeyACazYCzDsgACgC1DshayAAKALYOyFpCyAAIGkgAiAAKALEASIGQZADbW1qIgU2Atg7IGshaiAFQQhOBEAgACBrIAUgBUEPIAVBD0gba0EHaiIHQQN2akEBaiJqNgLUOyAAIAUgB0F4cWtBCGs2Atg7CyAAQdA7aigCACEFIGpB5ABOBEAgACBqQeQAazYC1DsLICUgKYwiCyALICVdGyETQQAhbSBoIABB4wAgayBrQQAga0EBaiIHIAdB5ABGGyAFIGtGGyAGQTJtIAJOGyIGIAUgBkZrIgYgBkEASBsiakEGdGoiBkGoPWopAgA3A+ADIGggBkGgPWopAgA3A9gDIGggBkGYPWopAgA3A9ADIGggBkGQPWopAgA3A8gDIGggBkGIPWopAgA3A8ADIGggBkGAPWopAgA3A7gDIGggBkH4PGopAgA3A7ADIGggBkHwPGopAgAihgE3A6gDIIYBpyIHBEAgBSBrayIGQQBIIQogBkHkAGohaUMAAIA/IQ4gaCoCrAMhDCAFQQAgakEBaiJrIGtB5ABGGyIIRgRAIAwhC0EAIXNBACFvDAMLIAAgCEEGdGoiCUH0PGoqAgAhDSBoIGgoAsgDImwgCUGQPWooAgAiCSAJIGxIGyIJNgLIAyAMIA0gDCANXhshC0EBIW8gDCANkiEMQwAAAEAhDiAFQQAgCEEBaiIIIAhB5ABGGyIIRgRAQQAhcwwDCyAAIAhBBnRqImxB9DxqKgIAIQ0gaCAJIGxBkD1qKAIAImwgCSBsShsiCTYCyAMgCyANIAsgDV4bIQtBASFzIAwgDZIhDEMAAEBAIQ4gBUEAIAhBAWoiCCAIQeQARhsiCEYEQEEAIW8MAwsgACAIQQZ0aiIIQfQ8aioCACENIGggCSAIQZA9aigCACIIIAggCUgbNgLIAyALIA0gCyANXhshCyAMIA2SIQxBACFzQQEhbUMAAIBAIQ5BACFvDAILIBMgOV9FDQJBACEHIABBADYCyI0BIABByI0BaiFvQQEhc0EAIXYMCgsgAEHgO2ooAgAEQCAAQcgBakEAQajtAPwLAAtBfyF6IABBfzYCjAFBfyGBAQwECyBpIAYgChshBgJAQeMAIGpBAWsibiBqQQFIGyIIIAVGDQAgaCBoKALIAyIJIAAgCEEGdGpBkD1qKAIAIgogCSAKShsiCTYCyANB4wAgCEEBayAIQQFIGyIIIAVGDQAgaCAJIAAgCEEGdGpBkD1qKAIAIgogCSAKShsiCTYCyANB4wAgCEEBayAIQQFIGyIIIAVGDQAgaCAJIAAgCEEGdGpBkD1qKAIAIgogCSAKShsiCTYCyAMgbQ0AQeMAIAhBAWsgCEEBSBsiCCAFRg0AIGggCSAAIAhBBnRqQZA9aigCACIKIAkgCkobIgk2AsgDIHMNAEHjACAIQQFrIAhBAUgbIgggBUYNACBoIAkgACAIQQZ0akGQPWooAgAiCiAJIApKGyIJNgLIAyBvDQBB4wAgCEEBayAIQQFIGyIIIAVGDQAgaCAJIAAgCEEGdGpBkD1qKAIAIgggCCAJSBs2AsgDCyBoIAwgDpUiDSALQ83MTL6SIgsgCyANXRs4AqwDIGoibSFpIAZBEE4EQEGhf0EFIGpB3gBKGyBqaiJtQQFqIWtBnX9BASBqQeIAShsgamohaQsgAEHwPGoiCCBtQQZ0aioCFCAIIGlBBnRqKgIkIhJDzczMPZciDJQhCwJAIAVBACBrIGtB5ABGGyJrRgRAQwAAgD8hDkMAAAAAIQ8MAQtDAAAAACEPQwAAgD8hDgNAQQAgaUEBaiIJIAlB5ABGGyJpIAVGDQEgCyASIAggaUEGdGoqAiQiDZNDAAAgQZQiEJIgDJUiFCAPIA8gFF0bIQ8gCyAQkyAMlSIQIA4gDiAQXhshDiALIAgga0EGdGoqAhQgDUPNzMw9lyINlJIhCyAMIA2SIQxBACBrQQFqIgkgCUHkAEYbImsgBUcNAAsLIGggCyAMlSILOAK8AyALIA8gCyAPXhsiDUMAAIA/IA1DAACAP10bIQ0gCyAOIAsgDl0bIgtDAAAAACALQwAAAABeGyEQIAZBCUwEQCAQIQ4gDSEPAkBBDyAAQcg7aigCACIFQQFrIAVBD0obIgVBAUgNACAFQQFHBEAgBUEBcSEKIAVBfnEhBSAAQfA8aiEIA0AgDyAIQeMAIGpBAWsgakEBSBsiCUEGdGoqAhQiCyALIA9dGyIPIAhB4wAgCUEBayAJQQFIGyJqQQZ0aioCFCIMIAwgD10bIQ8gDiALIAsgDl4bIgsgDCALIAxdGyEOIAVBAmsiBQ0ACyAKRQ0BIGpBAWshbgsgDiAAQeMAIG4gakEBSBtBBnRqQYQ9aioCACILIAsgDl4bIQ4gDyALIAsgD10bIQ8LIA1DAACAPyAGskPNzMw9lJMiCyASQ83MzD2UIgwgD5JDAACAP5YgDZOUkiENIBAgCyAOIAyTQwAAAACXIBCTlJIhEAsgaCANOALEAyBoIBA4AsADIBMgOV8NAQsgaCoCzANDzczMPV5FDQEgACoC0I0BQ3e+fz+UIQ4CQAJAAkACQCAAKAJwIAJsIgZBAU4EQCAGQQNxIWwCQCAGQQFrIglBA0kEQEEAIQVDAAAAACEMDAELQQAha0MAAAAAIQwgBkF8cSIFIWoDQCAMIAEga0ECdCIIaioCACILIAuUkiABIAhBBHJqKgIAIgsgC5SSIAEgCEEIcmoqAgAiCyALlJIgASAIQQxyaioCACILIAuUkiEMIGtBBGohayBqQQRrImoNAAsLIGwEQCBsIWkDQCAMIAEgBUECdGoqAgAiCyALlJIhDCAFQQFqIQUgaUEBayJpDQALCyAOIAwgBrIiD5VeDQQgCUEDTw0BQQAhBUMAAAAAIQwMAgtDAAAAACEMIA5DAAAAACAGsiIPlV5FDQIMAwtBACFrQwAAAAAhDCAGQXxxIgUhagNAIAwgASBrQQJ0IgZqKgIAIgsgC5SSIAEgBkEEcmoqAgAiCyALlJIgASAGQQhyaioCACILIAuUkiABIAZBDHJqKgIAIgsgC5SSIQwga0EEaiFrIGpBBGsiag0ACwsgbEUNAANAIAwgASAFQQJ0aioCACILIAuUkiEMIAVBAWohBSBsQQFrImwNAAsLIAwgD5UhDgsgACAOOALQjQEMAQtBACF2IABBADYCyI0BQQEhcyAAQciNAWoibyAHDQUaQQAhBwwGCyAAQX82AowBIAdFDQBBASBoKgLMA0PNzMw9YA0DGiAAKAJwIAJsIgZBAU4NAUMAAAAAIQwMAgtBACEHIABBADYCyI0BIABByI0BaiFvQX8hdkEAIXMMBAsgBkEDcSFqAkAgBkEBa0EDSQRAQQAhBUMAAAAAIQwMAQtBACFrQwAAAAAhDCAGQXxxIgUhbANAIAwgASBrQQJ0IghqKgIAIgsgC5SSIAEgCEEEcmoqAgAiCyALlJIgASAIQQhyaioCACILIAuUkiABIAhBDHJqKgIAIgsgC5SSIQwga0EEaiFrIGxBBGsibA0ACwsgakUNAANAIAwgASAFQQJ0aioCACILIAuUkiEMIAVBAWohBSBqQQFrImoNAAsLIAAqAtCNASAMIAaylUNxHZ5DlF0LIXZBACFzIABByI0BagshbyAAKAJ8QZh4RgRAIABDAACAPwJ/AkAgACgClG8iBUHqB0cEQCAFDQEgaEG8A2oMAgsgaEHEA2oMAQsgaEHAA2oLKgIAk0MAAMhClLtEAAAAAAAA4D+gnPwCNgKMAQsgaCgCyAMiBUEMTARAIG9BzQg2AgAMAQsgBUEOTARAIG9Bzgg2AgAMAQsgBUEQTARAIG9Bzwg2AgAMAQsgBUESTARAIG9B0Ag2AgAMAQsgb0HRCDYCAAtDAAAAACEMAkAgACgCcCJsQQJHDQAgACgCeEEBRg0AQwAAyMEgACgCkAEgAm0iCEEyIAhBMkobspVDAACAP5IhC0MAAAAAIRUCQAJAAkAgAkEESARAQwAAAAAhDUMAAAAAIRIMAQsgAkEDayEJQQAhBUMAAAAAIQ1DAAAAACESA0AgDSABIAVBA3QiBmoiCioCACIMIAoqAgQiDpQgASAGQQhyaioCACIQIAEgBkEMcmoqAgAiD5SSIAEgBkEQcmoqAgAiEyABIAZBFHJqKgIAIhSUkiABIAZBGHJqKgIAIhYgASAGQRxyaioCACIXlJKSIQ0gEiAOIA6UIA8gD5SSIBQgFJSSIBcgF5SSkiESIBUgDCAMlCAQIBCUkiATIBOUkiAWIBaUkpIhFSAFQQRqIgUgCUgNAAsgFUMoa25OXUUNAQsgFSAVXA0AIBJDKGtuTl1FDQAgEiASWw0BC0MAAAAAIRJDAAAAACENQwAAAAAhFQsgACAAKgK0byIMIAsgFSAMk5SSQwAAAACXIgw4ArRvIABBvO8AaiIFIAUqAgAiDiALIBIgDpOUkkMAAAAAlyIOOAIAIABBuO8AaiIFIAUqAgAiECALIA0gEJOUkkMAAAAAlyILOAIAAkAgDCAOIAwgDl4bQxe3UTpeRQRAIABBxO8AaioCACEMDAELIAAgCyAMkSIMIA6RIg6UIg0gCyANXRsiCzgCuG8gAEHA7wBqIgUgBSoCACIQIAyRIgwgDpEiDpOLIAxDfR2QJpIgDpKVQwAAgD8gCyANQ30dkCaSlSILIAuUk5GUIBCTIAiyIg2VkiILOAIAIABBxO8AaiIFIAUqAgBDCtejvCANlZIiDSALIAsgDV0bIgw4AgALIAxDAACgQZRDAACAP5YhDAsCQAJAIAAoAqQBImlBmHhHBEAgaUF/Rg0BIAAoApABIQUMAgsgbCAAKAKQASIFbCAFQTxsIAJtaiFpDAELIHEgACgCkAEiBWxBA3QgAm0haQsgACBpNgKgASAFIAJtIXICfwJAAkACfyAAKAKUASJrRQRAIAAgBUEMbCACbSIGIAZBAm0gaUEMbEEIbWogBm0iBiBxIAYgcUgbInFsQQN0QQxtImk2AqABQQEgcUECSA0BGgsCQCBxQQNIDQAgaSByQRhsSA0AIHEgcmwhfSByQTFKDQIgfUGsAkgNACBpQeASTg0DCyBxCyECIAAoAqBvIQZBACEHQQAhaQJ/QTIgciByQRlGQeoHIAAoApBvIgFB6AcgARsgckHkAEobImpB6AdHcSJrGyIBQRBKBEAgAQwBCwJAIARBAUcEQCBqQegHRw0BIAFBCkYNAQsgAUENSCFrQegHIWpBGUEQIAFBDEYbDAELQTIgAW0hB0EDIWtBMgsiBUGPA0wEQANAIGlBAWohaSAFQQF0IgVBkANIDQALIGlBA3QhaQsgBkHNCCAGGyEBAn8gakHoB0YEQEHPCCABQc8ISg0BGgsgakHqB0YEQEHNCCABQc4IRg0BGgtB0AggASABQdEISBsgASBqQekHRhsLIQEgACgC8G4hBCADAn8CQAJAAkAgakHoB2sOAwACAQILIGlBEGsgAUEFdEHgAGpB4AFxcgwCCyABQc4IIAFBzghKG0EFdEFAa0HgAHEgaXJBgAFyDAELIGlB8AFqIAFBBHRyQeAAcgsgBEECRkECdCBrcnI6AAAga0EDRgRAIAMgBzoAAQtBAUECIGtBAkkbIQEgACgClAEEQCABIWkMBAsgAiABIAEgAkgiABshaSAARQ0DIGhBADYC9DAgAyBpIAFraiIAIAMgAfwKAAAgaEHwMGogACABEH8EQEF9IWkMBAsgaEHwMGogaCgC9DAgAyBpQQEQgAFBAE4NA0F9IWkMAwsgACgCKCFqIAAoAiwhBkEAIXUgaSByQTJGDQEaQQEhdSBsQVhsQRRrIHJBMmtsIGlqDAELIAAoAighaiAAKAIsIQZBACF1IGkLIQggBkHaAGoidyAIIAhBdG0gCGogaxtsQeQAbSIJIGpsIGpBDGxBFGoieG0hCkH/ACFuAkACQAJAIAAoAnxBuRdrDgICAAELQQAhbgwBCyAAKAKMASIIQQBOBEAgCEHHAmxBCHUhbiAAKAJsQYEQRw0BIG5B8wAgbkHzAEgbIW4MAQtB8wBBMCAAKAJsQYAQRhshbgsCQAJAIAAoAngiCEGYeEcEQCBsQQJHDQEgACAINgLwbiAIIWwMAgsgbEECRw0AQQJBASBuIG5sQdAPbEEOdkGA/QBB0IwBIAAoAvBuQQJGG2ogCSAKa0gbIWwLIAAgbDYC8G4LIGkhbSAAIAdFIHNBf3NxIAAoArgBQQBHcSIINgI4IHcCfyB1BEAgbEFYbEEUayByQTJrbCBpaiFtCyBtCyBtQXRtIG1qIGsbbEHkAG0iCSBqbCB4bSEKAkAgACgCbCJtQYMQRgRAQeoHIQcgAEHqBzYCkG8gAEGQ7wBqIXQgBUHkAG0gAkohbQwBCwJAIAAoAogBIgdBmHhGBEAgAEHoB0HqByAJIAprIAxDAOArR5RDAACAPyAMkyILQwAAekeUkvwAIAxDAEAcRpQgC0MAQBxGlJL8ACIHayBuIG5sbEEOdSAHaiIHQcA+aiAHIG1BgBBGGyIHQaAfayAHQaAfaiAHIAAoApRvIgdBAEobIAdB6gdGG0gbIgc2ApBvAkAgACgCMEUNACBqQYABIG5rQQR1TA0AQegHIQcgAEHoBzYCkG8LIAggbkHkAEpxQQFBqMYAQfAuIHUbIAJsIAVBA3RtIgggcUwbRQ0BQeoHQegHIAggcUobIQcLIAAgBzYCkG8LIABBkO8AaiF0IAVB5ABtIgUgAkohbSAHQeoHRg0AIAIgBU4NAEHqByEHIHRB6gc2AgBBASFtCyAAKAKwAQRAIHRB6gc2AgBB6gchBwtBACEJAn8CfwJAIAAoApRvIghBAUgNACAHQeoHR0EAIAhB6gdGG0UEQCAHQeoHRw0BQeoHIAhB6gdGDQIaC0HqByEFQQEhggECfyAHQeoHRwRAQQEhCiAHDAELQQAhCkEAIG0NAxogdCAINgIAQQAhggFBASEJIAgLIQVBAQwCCyAHCyEFQQEhggFBACEKQQALIXsCQAJAIGxBAUcNACAAKAKYb0ECRw0AIAAoAkQNACAFQeoHRg0AIAhB6gdGDQBBAiFsIABBAjYC8G4gAEEBNgJEDAELIABBADYCRAsgACCFAWohfiB3An8gdQRAIGxBWGxBFGsgckEya2wgaWohaQsgaQsgaUF0bSBpaiBrG2xB5ABtIW0CQAJAAkACQAJAAkACfyAFQX5xQegHRgRAIG1BAnRBBW0gbSAGQQFMGyIGIAYgamwgakEGbEEKam1rDAELQeoHIWwgBUHqB0YEQEEAIXdBASFrIAZBBEoNAiBtQQlsQQptIW0MAgsgbSBqIG1sIHhtawshbUHqByFsQQAhd0EBIWsgCEHqB0YEQCB+IAAoArQBIGhB8DBqEFRBASF3IAAoApBvIQULIAVB6gdGDQBBACFrIAAoAqxvRQRAIAAoAlRFDQILIAUhbAsgbiBubCIFQcQTbEEOdiEGIAVB0A9sQQ52QeDdAGohBwJAAkAgACgCrG8iCEUEQEHRCCFpQQEhbiBtIAdB0A9BsHAgACgCpG8iBUHRCEgbakgNAQwFCyAHIG1MBEAgAELRiICAkIoBNwKgb0HRCCFpDAYLIG0gBkH41QBqSA0BIABC0IiAgICKATcCoG9B0AghaQwFC0HQCCFpIG0gBkHg3QBBkM4AIAVB0AhIG2pODQNBzwghaUEAIW4gbUHkywBB7MAAIAVBzwhIG04NA0HkywBB7MAAIAVBzghIGyFpDAILQajGACFpIG1BqMYASA0BIABCz4iAgPCJATcCoG9BzwghaQwDCyAAKAKgbyFpDAMLQc0IQc8IIGkgbUobIWlBACFuCyAAIGk2AqBvIAAgaTYCpG8gCCBrcg0AIG5BAXMgACgCWEEAR3JFBEAgAEHPCDYCoG9BzwghaQtBACFrCyBsIQULIAAoAoQBIgYgaUgEQCAAIAY2AqBvIAYhaQsgACgCgAEiBkGYeEcEQCAAIAY2AqBvIAYhaQsCQCAFQeoHRg0AIH1B0g5KDQAgACBpQc8IIGlBzwhIGyJpNgKgbwsCQCAAKAKQASIFQcC7AUoEQCBpIQcMAQtB0AghBwJAAkACQAJAIGlB0AhMBEAgBUGB/QBOBEAgaSEHDAYLIGlBzwhKDQEgBUHh3QBIDQIgaSEHDAULIABB0Ag2AqBvIAVBgf0ATg0EC0HPCCEHIABBzwg2AqBvIAVB4d0ATg0DDAELIGlBzghKDQAgBUHAPkoEQCBpIQcMAwsgaSIHQc4IRw0CDAELQc4IIQcgAEHOCDYCoG8gBUHAPkoNAQtBzQghByAAQc0INgKgbwsCQCBvKAIAIghFDQAgBkGYeEcNAAJAAkAgACgC8G4iBkHQjAFsIG1OBEBBzQghBSBrRQ0BDAILQc4IIQUgayBtIAZBwLsBbExxDQELQc8IIQUgbSAGQbDqAWxMDQBB0QhB0AggbSAGQeDXAmxKGyEFCyAAIAggBSAFIAhIGyIFNgLIjQEgACAHIAUgBSAHShsiBzYCoG8LIAACf0EAIAAoAjBFIAAoAigiBkVyIGtyDQAaIAAoAjQhBUH9ACAGQRkgBkEZSBtrIQgCQCAGQQVKBEAgByFpDAELIAdBA3QiBkHIxQJqKAIAIAZBzMUCaigCACIGQQAgBUEBRhtrQQAgBiAFG2ogCGwiBUH//wNxQY8FbEEQdiAFQRB1QY8FbGogbUgMAQsDQEEBIGlBA3QiBkHIxQJqKAIAIAZBzMUCaigCACIGQQAgBUEBRhtrQQAgBiAFG2ogCGwiBkH//wNxQY8FbEEQdiAGQRB1QY8FbGogbUgNARogaUHNCEoEQCAAIGlBAWsiaTYCoG8MAQsLIAAgBzYCoG9BAAs2AjQgaCB5NgKQAyBwQcQfIGhBkANqEGcaAkAgACgCkG8iBkHqB0cNACAAKAKgb0HOCEcNACAAQc8INgKgbwsCQAJAAkACQAJAAkAgACgCsAEEQEHNCCFvIABBzQg2AqBvDAELIAAoAqBvIW8gBkHoB0cNACBvQc8ISg0BCyAGQekHRkEAIG9B0AhIG0UEQCAAKAKQASIFQTJtImsgAkgNAiAGIWoMAwtB6AchaiAAQegHNgKQbyAAKAKQASIFQTJtIWsMAgtB6QchaiAAQekHNgKQbyAAKAKQASIFQTJtImsgAkgNAiAFQQNsQTJtIAJIDQIMAwtB6AchaiAGQegHRw0BCyAFQQNsIgZBMm0iByACTg0BIGpB6AdHDQAgAiAFQQF0QRltRgRAIAVBGW0hawwBCyAHIGsgBkEZbSACRhshawsgAiBrbSEFIHpBf0cEQCAAQdg7aiCBATYCACAAQdQ7aiB6NgIACyABIQIjAEGwAmsiByEGIAckAEF9QX4gBSIBQQFrIgpBAXRrIAVBAkYbIQUCQCAAKAKUAQ0AIAAoAqQBQX9GDQAgACgCoAFBA2wgACgCkAFBGGwgASBrbG1tIgggBCAEIAhKGyEECyAHIAQgBWogAW0iBUEBakH8CSAFQfwJSBsiByABbEEPakFwcWsiaSQAIAZBADYCBCAAKAKIASFsIAAgACgCkG82AogBIAAoAoABIWogACAAKAKgbzYCgAEgACgCeCFtIAAgACgC8G4iBTYCeAJAIAAoAkQibgRAIABBATYCeAwBCyAAIAU2AphvCwJAAkAgAUEBSA0AQQAhBSAJRQRAA0AgAEEANgJEIAAgBSAKSDYC1I0BQX0hCCAAIAIgACgCcCAFIGtsbEECdGogayBpIAUgB2xqIgkgByB5QQBBAEEAQQBBABCEASJxQQBIDQMgBiAJIHEQf0EASA0DIAVBAWoiBSABRw0ADAILAAsDQCAAQQA2AkQgACAFIApINgLUjQEgBSAKRgRAIABB6gc2AogBC0F9IQggACACIAAoAnAgBSBrbGxBAnRqIGsgaSAFIAdsaiIJIAcgeUEAQQBBAEEAQQAQhAEicUEASA0CIAYgCSBxEH9BAEgNAiAFQQFqIgUgAUcNAAsLIAYgASADIAQgACgClAFFEIABIghBAEgEQEF9IQgMAQsgACBqNgKAASAAIGw2AogBIAAgbTYCeCAAIG42AkQLIAZBsAJqJAAgCCFpDAELIAAoAqhvBEAgAEEANgKob0ECIXdBASF7QQEhCgsgACgCoAEhBkEAIQgCfyB7BEBBACF5QQAgakHqB0YNARpBASF5QQEgACgC8G4iB0EobEEUaiIEQcgBIHJrbCAGakEDbEGAGW0iCCBxQQN0IARBAXRrQfABbEGA9wIgcm1B8AFqbSAEakEIbSIEIAQgCEobIgRBgQIgBEGBAkgbQQAgBCAHQQN0QQRyShsiCA0BGkEAIQgLQQAheUEACyGFASBoQoCAgICAgICAgH83A4gxIGhCgICAgJAENwOAMSBoQgA3A/gwIGhCADcDkDEgaEL/////DzcDmDEgaCADQQFqIng2AvAwIGggcUEBayJ6NgL0MCBoIAIggAFqIoEBIAAoAnBsQQJ0QQ9qQXBxayIEIgckACAEIABByO8AaiJ7IAAoAnAiaSAAKAKsASCAAWtsQQJ0aiBpIIABbEECdCIJ/AoAACACIAZsIAVBA3RtIWsgACAAKAKQbyKDAUHqB0cEfyB+KAIIBUGA6AsLIAAoAvhuIgVrIgZBEHVB1wdsIAVqIAZB//8DcUHXB2xBEHZqImw2AvhuIAQgCWohBiAAKAKQASFqAkAgACgCbEGAEEYEQEEAIQUCf0EAIGxBAEgNABpB/////wcgbEH//T1KDQAaIGxBCHUibkH/AHEhCUEBIG5BB3YifHQhbiBsQf//H0wEfyAJQYABIAlrbEHSfmxBEHUgCWogfHRBB3UFIAlBgAEgCWtsQdJ+bEEQdSAJaiBuQQd2bAsgbmoLwUGnE2wgakHoB21tIgnBImwgCUEQdWwgbCAJQf//A3FsQRB1aiAJQQ91QQFqQQF1IAlsakGAgIAEayJuwSJ8IAlBqXxsQYCAgIABaiJsQQZ1ImpB//8DcSKEAWxBEHUgfCBsQRZ1In9saiBuQQ91QQFqQQF1IGpsarJDAACAMZQhDCBsQRV1QQFqQQF1IGpsIGrBImogf2xqIGoghAFsQRB1arJDAACAMZQhECAJQa4HbEGAgICAAmuyQwAAgDGUIQ8gbLJDAACAMZQhEyAAQYTvAGoqAgAhCyAAKgKAbyEOA0AgACATIAEgBSBpbEECdCIJaioCACIUlCINIBAgDiANkiISlJNDYEKiDZIiDTgChG8gACAPIBSUIAsgDCASlJOSIg44AoBvIAYgCWogEjgCACANIQsgBUEBaiIFIAJHDQALIGlBAkcNASAAQYzvAGoqAgAhCyAAQYjvAGoqAgAhDkEAIQUDQCAAIBMgASAFQQN0QQRyIglqKgIAIhSUIg0gECAOIA2SIhKUk0NgQqINkiINOAKMbyAAIA8gFJQgCyAMIBKUk5IiDjgCiG8gBiAJaiASOAIAIA0hCyAFQQFqIgUgAkcNAAsMAQtDAACAP0M0M5dBIGqylSILkyENIAAqAoBvIQwCQCBpQQJGBEAgAEGI7wBqKgIAIQ9BACEFA0AgASAFQQN0IglBBHIibGoqAgAhDiAGIAlqIAEgCWoqAgAiECAMkzgCACAGIGxqIA4gD5M4AgAgDSAMlCALIBCUQ2BCog2SkiEMIA0gD5QgCyAOlENgQqINkpIhDyAFQQFqIgUgAkcNAAsgACAPOAKIbwwBC0EAIQUgAkEBRwRAIAJBAXEhaiACQX5xIWwDQCAGIAVBAnQiCWogASAJaioCACIOIAyTOAIAIAYgCUEEciIJaiABIAlqKgIAIhAgDSAMlCALIA6UQ2BCog2SkiIMkzgCACANIAyUIAsgEJRDYEKiDZKSIQwgBUECaiEFIGxBAmsibA0ACyBqRQ0BCyAGIAVBAnQiBWogASAFaioCACIOIAyTOAIAIA0gDJQgCyAOlENgQqINkpIhDAsgACAMOAKAbwtDAACAPyEOAn8ggwFB6gdHBEAgcSAIayIBIGsgASBrSBtBA3RBCGsgcmwhCSAHIgEgAiBpbEEBdEEPakFwcWsibiQAAkACQCB0KAIAIgVB6QdGBEAgACAJIG8gACgCkAEgAkEybEYgACgClAEiaSAAKAI0IAAoAvBuEIUBIgc2AiQgACgCsG8ibARAIAchCQwCC0MAAIA/IAcgCWuyQwAAgDqUu0TvOfr+Qi7mP6IQU7aTIQ4MAgsgACAJNgIkIAAoArBvImxFBEAgCSEHDAILIAAoApQBIWkLIGlFBEAgCSEHDAELIAAoArABBEAgCSEHDAELQwAA+kUhD0ENIQcCQAJAAkAgACgCoG8ia0HNCGsOAgIAAQtDAIA7RiEPQQ8hBwwBC0MAAHpGIQ9BESEHC0MAAAAAIQsgACgCcCJqQQFOBEBBACEGA0AgBkEVbCGDAUEAIWkDQCALIGwgaSCDAWpBAnRqKgIAIgtDAAAAP0MAAADAIAtDAAAAPyALQwAAAD9dInwbQwAAAMBeIoQBGyILIHwbIAsghAEbIgtDAAAAP5QgCyALQwAAAABeG5IhCyBpQQFqImkgB0cNAAsgBkEBaiIGIGpHDQALCyAPIAsgB7KVIGqylEPNzEw+kpT8ACIGQQAgCUEBdGtBA20iByAGIAdKGyEGIAAga0F+cUHQCEYEfyAGQQNsQQVtBSAGCyAJaiIHNgIkCyAAIAAoAnAiaTYCCCAAIAAoAvBuImw2AgwgACACQegHbCAAKAKQASIGbTYCIEHAPiFrQcA+IWoCQAJAAkAgb0HNCGsOAgIBAAtB4N0AIWpBgP0AIWsgBUHpB0YNASBvQc8IRg0BQZHMAEH5OEHTDRAZAAtB4N0AIWtB4N0AIWoLIAAgazYCHAJAIAVB6QdGBEAgAEKA/YCAgNAPNwIUDAELIABCgP2AgIDoBzcCFCAFQegHRw0AIHUEfyB9QQR0QQNtBSB9QQN0CyIJQb8+Sg0AIAAgajYCHCAAQeDdADYCFCAJQdc2Sg0AIABBwD42AhwgAEHAPjYCFAsgAEFAayB6QQN0Ims2AgAgACAAKAKUASIJRTYCPAJAIAACfwJAAkACQCAIQQFKIIUBcQRAIAAgayAIQQN0QX9zaiJqNgJAIAVB6QdHDQUgakEUayFrIAlFDQMMAQsgCUUNASAFQekHRw0ECyAGIGtsIAJtIG8gBiACQTJsRiAJIAAoAjQgbBCFASACbCAGbQwCCyAFQekHRw0CCyBrIAIgB2wgBm0iBSAFIGtKGws2AkALIABBCGohByB3BEAgaEEANgLwEiAAIAAoAqwBIAZBkANtIgUgACgCdGprIGlsQQJ0IglqQcjvAGoibCBsQwAAAABDAACAPyBoKALoAyJsKAIEIAUgaSBsKAI8IAYQhgEge0EAIAn8CwACQCAAKAKsASIJIAAoAnBsIgVBAUgNAEEAIWkgBUEBRwRAIAVBAXEhbCAFQX5xIQUgAEHI7wBqIQYDQCBuIGlBAXRqIAYgaUECdGoqAgBDAAAAR5QiC0MAAADHIAtDAAAAx14bIgtDAP7/RiALQwD+/0ZdG5D8ADsBACBuIGlBAXIiakEBdGogBiBqQQJ0aioCAEMAAABHlCILQwAAAMcgC0MAAADHXhsiC0MA/v9GIAtDAP7/Rl0bkPwAOwEAIGlBAmohaSAFQQJrIgUNAAsgbEUNAQsgbiBpQQF0aiAAIGlBAnRqQcjvAGoqAgBDAAAAR5QiC0MAAADHIAtDAAAAx14bIgtDAP7/RiALQwD+/0ZdG5D8ADsBAAsgfiAHIG4gCUEAIGhB8BJqIHcgdhBVGiAAQQA2AkggACgCcCFpCwJAIAIgaWwiBUEBSA0AIGkggAFsIQZBACFpIAVBAUcEQCAFQQFxIQkgBUF+cSFrA0AgbiBpQQF0aiAEIAYgaWpBAnRqKgIAQwAAAEeUIgtDAAAAxyALQwAAAMdeGyILQwD+/0YgC0MA/v9GXRuQ/AA7AQAgbiBpQQFyIgVBAXRqIAQgBSAGakECdGoqAgBDAAAAR5QiC0MAAADHIAtDAAAAx14bIgtDAP7/RiALQwD+/0ZdG5D8ADsBACBpQQJqIWkga0ECayJrDQALIAlFDQELIG4gaUEBdGogBCAGIGlqQQJ0aioCAEMAAABHlCILQwAAAMcgC0MAAADHXhsiC0MA/v9GIAtDAP7/Rl0bkPwAOwEACwJAIH4gByBuIAIgaEHwMGogaEHg0QBqQQAgdhBVBH9BfQUgACgCUCEFAkACQCAAKAKQbyIGQegHRgRAIAVBwD5GBEBBzQghbwwDCyAFQYD9AEYNASAFQeDdAEcNAkHOCCFvDAILIAVBgP0ARg0BQe/jAEH5OEG/DhAZAAtBzwghbwsCQCAAKAJgBEAgACAAKALUjQEiBUU2AkggaCgC4FFFDQEgBQ0DIAAoAvBuIQUgACgCoAEhByAAQQE2AqhvQQAhCiAHIAVBKGxBFGoiBkHIASBya2xqQQNsQYAZbSIHIHFBA3QgBkEBdGtB8AFsQYD3AiBybUHwAWptIAZqQQhtIgYgBiAHShsiBkGBAiAGQYECSBtBACAGIAVBA3RBBHJKGyIIQQBHIXkMAwsgAEEANgJIIGgoAuBRDQILIABBADYC2I0BIAMgBiAAKAKQASACbSBvIAAoAvBuEIcBOgAAQQELDAILIAEhBwsgaCBvQc0IayIBQQNNBH8gAUECdEHsiwNqKAIABUEVCzYCgAMgcEGczgAgaEGAA2oQZxogaCAAKALwbjYC8AIgcEGYzgAgaEHwAmoQZxogaEF/NgLgAiBwQaIfIGhB4AJqEGcaAkAgACgCkG9B6AdGBEAgByAAKAJwImkgACgCkAFsQZADbUECdEEPakFwcWsidSQADAELIGhBADYC0AIgcEGmHyBoQdACahBnGiBoIAAoAkxFQQF0NgLAAiBwQZLOACBoQcACahBnGiAAKAKUASEBAkACQAJAIAAoApBvIgVB6QdGBEAgAUUEQCAHIAAoApABImsgACgCcCJpbEGQA20iakECdEEPakFwcWsidSQAQekHIQUMBAsgaCAAKAKgASAAKAIkazYCgAIgcEGiHyBoQYACahBnGiBoQQA2AvABIHBBtB8gaEHwAWoQZxoMAQsgAUUNASBoQQE2ArACIHBBph8gaEGwAmoQZxogaCAAKAKYATYCoAIgcEG0HyBoQaACahBnGiBoIAAoAqABNgKQAiBwQaIfIGhBkAJqEGcaCyB0KAIAIQULIAcgACgCkAEiayAAKAJwImlsQZADbSJqQQJ0QQ9qQXBxayJ1JAAgBUHoB0YNAQsgBSAAKAKUbyIBRg0AIAFBAUgNACB1IAAgACgCrAEga0HwfG0ggAFraiBpbEECdGpByO8AaiBqQQJ0/AoAAAsCQCAAKAKsASIBIIEBayBpbCIFQQFOBEAgeyAAQcjvAGoiASACIGlsQQJ0aiAFQQJ0IgX8CgAAIAEgBWogBCBpIIEBbEECdPwKAAAMAQsgeyAEIIEBIAFrIGlsQQJ0aiABIGlsQQJ0/AoAAAtBASAAKgL8biILQwAAgD9dIA5DAACAP10bBEAgBCAEIAsgDiBoKALoAyIBKAIEIAIgACgCcCABKAI8IAAoApABEIYBCyAAIA44AvxuAkAgACgCkG8iaUHpB0YEQCAAKALwbkEBRw0BCyAAAn9BgIABIG1BgPoBSg0AGkEAIG1BgP0ASA0AGkGAgAFBgICgHyBtQQt0ayBtQbDtAGtuaws2AlwLAkAgACgCsG8NACAAKAJwQQJHDQAgAC4B9G4iAUGAgAFOQQAgACgCXCIGQf//AEobDQAgAbJDAACAOJQhDSBoKALoAyIBKAIEIQcgASgCPCEJQQAhBUMAAIA/IAayQwAAgDiUkyELAn8gB0GA9wIgACgCkAFtIgdtIgFBAU4EQEMAAIA/IA2TIQ0DQCAEIAVBA3QiBmoiaSBpKgIAIAsgCSAFIAdsQQJ0aioCACIMIAyUIgyUIA1DAACAPyAMk5SSIAQgBmoqAgAgBCAGQQRyIgZqKgIAk0MAAAA/lJQiDJM4AgAgBCAGaiIGIAYqAgAgDJI4AgAgBUEBaiIFIAFHDQALIAEhBQsgAiAFSgsEQANAIAQgBUEDdCIBaiIGIAYqAgAgCyABIARqKgIAIAQgAUEEciIBaioCAJNDAAAAP5SUIg2TOAIAIAEgBGoiASABKgIAIA2SOAIAIAVBAWoiBSACRw0ACwsgACAAKAJcOwH0biAAKAKQbyFpCwJAAkAgaUHqB0YNACBoKAKMMWcgaCgChDFBBUFxIGlB6QdGG2pqIHpBA3RKDQAgaUHpB0YEQCBoQfAwaiB5QQwQJgsgeUUNAEEBIQUgaEHwMGogCkEBECYgeiBoKAKMMWcgaCgChDFBa0FgIHQoAgAiAUHpB0YbampBB2pBA3VrIgYgCCAGIAhIGyIGQQIgBkECShsiBkGBAiAGQYECSBsha0EAIQcgAUHpB0cNASBoQfAwaiBrQQJrIGtBAWtBgAIQJQwBC0EAIQUgAEEANgKob0EBIQdBACFrCwJ/IHQoAgAiBkHoB0YEQCBoKAKMMSEBIGgoAoQxIQggaEHwMGoQKiAIIAFnakEZa0EDdSJqDAELIGhB8DBqIHoga2siahApQQALIWkCfwJAIAUNACB0KAIAQegHRw0AIAohbEEADAELIGggaEGoA2o2AuABIHBBps4AIGhB4AFqEGcaIHQoAgBB6QdGBEAgaCAAKAJkNgLwEiBoIAAoAmg2AvQSIGggaEHwEmo2AtABIHBBrM4AIGhB0AFqEGcaC0EAIAoibCAFcUUNABogaEEANgLAASBwQZrOACBoQcABahBnGiBoQQA2ArABIHBBph8gaEGwAWoQZxogaEF/NgKgASBwQaIfIGhBoAFqEGcaQX0gcCAEIAAoApABQcgBbSBqIHhqIGtBABBoQQBIDQEaIGggaEHsA2o2ApABIHBBvx8gaEGQAWoQZxogcEG8H0EAEGcaQQEhbEEBCyEBIGhBAEERIAZB6gdGGzYCgAEgcEGazgAgaEGAAWoQZxoCQCB0KAIAIgZB6AdGDQACQCAGIAAoApRvIghGDQAgCEEBSA0AIHBBvB9BABBnGiBwIHUgACgCkAFBkANtIGhB8BJqQQJBABBoGiBoQQA2AnAgcEGSzgAgaEHwAGoQZxoLIGgoAoQxIGgoAowxZ2pBIGsgakEDdEoNAAJAIAFFDQAgdCgCAEHpB0cNACAAKAKUAUUNACBoIAAoAqABIAAoAiRrNgJgIHBBoh8gaEHgAGoQZxoLIGggACgClAE2AlAgcEGmHyBoQdAAahBnGkF9IHAgBCACQQAgaiBoQfAwahBoImlBAEgNARogAUUNACB0KAIAQekHRw0AIAAoApQBRQ0AIGkgeGogaiB4aiBr/AoAACBqIGtqIWoLIAcgbHJFBEAgACgCkAEhASBwQbwfQQAQZxogaEEANgJAIHBBms4AIGhBQGsQZxogaEEANgIwIHBBks4AIGhBMGoQZxogaEEANgIgIHBBph8gaEEgahBnGiBoQX82AhAgcEGiHyBoQRBqEGcaIAAoApBvQekHRgRAIGhB8DBqIGkQKSBpIWoLIHAgBCAAKAJwIAIgAUHIAW0iBmsiByABQZADbSIBa2xBAnRqIAEgaEHwEmpBAkEAEGgaQX0gcCAEIAAoAnAgB2xBAnRqIAYgaiB4aiBrQQAQaEF/TA0BGiBoIGhB7ANqNgIAIHBBvx8gaBBnGgsgAyAAKAKQbyAAKAKQASACbSBvIAAoAvBuEIcBOgAAIAAgaCgCjDEiBCBoKALsA3M2AtiNASAAIIIBBH8gdCgCAAVB6gcLNgKUbyAAQQA2AqxvIAAgAjYCnG8gACAAKALwbiIGNgKYbwJAAkAgACgCuAFFDQAgaCgCqANFIHNBf3NxDQBBACEHAkAgdkUEQCAAIAAoAsyNASACQdAPbCAAKAKQASIIbWoiATYCzI0BIAFBkQNIDQNBkAMhByABQbEJSA0BCyAAIAc2AsyNAQwCCyAAQQA2AtiNASADIAAoApBvIAggAm0gbyAGEIcBOgAAQQEMAgsgAEEANgLMjQELAkAgaCgChDEgBGdqQSBrIHpBA3RKBEAgeEEAOgAAIABBADYC2I0BQQEhaQwBCyAFIHQoAgBB6AdHckEBRg0AIGlBA0gNAANAIAMgaWotAAANASBpQQNKIQEgaUEBayFpIAENAAtBAiFpCyBpIGtqQQFqIQECQCAAKAKUAQRAIAEhcQwBCyMAQbACayIAJABBfyECAkAgAUEBSA0AQQAhAiABIHFGDQBBfyECIAEgcUoNACAAQQA2AgQgAyBxIAFraiICIAMgAfwKAAAgACACIAEQfyICDQAgACAAKAIEIAMgcUEBEIABIgFBH3UgAXEhAgsgAEGwAmokAEF9IAINARoLIHELIWkLIGhBgOAAaiQAIGkL/gEBAn9BASEGIAIgBEEBdGpBAWohAgJ/AkAgACAFbSIAQeDdAEgNAEECIQYgAEGA/QBIDQBBAyEGIABBoJwBSA0AQQQhBiAAQcC7AUgNAEEFIQYgAEGA+gFIDQBBBiEGIABBgPQDSA0AIAJBAnRB2IsDaigCACAAQYD0A2tBAXZqDAELIAZBFGwiBEHgigNqIgYoAgAiByAAayAEQcyKA2oiBCACQQJ0IgJqKAIAbCACIAZqKAIAIAAgBCgCACICa2xqIAcgAmttCyIGIAZB5ABqIAMbIgJBrAJqIAIgAUHQCEYbIAVsIgFB6AdrIAEgAEHf3QBKGyABIAVBAkYbC8MEAgF9Bn8gBEGA9wIgCG0iC20hCgJAIAZBAUcEQEEAIQQgCkEATA0BA0AgASAEQQN0IghqIAAgCGoqAgAgByAEIAtsQQJ0aioCACIJIAmUIgkgA5RDAACAPyAJkyAClJIiCZQ4AgAgASAIQQRyIghqIAAgCGoqAgAgCZQ4AgAgBEEBaiIEIApHDQALDAELIApBAUgNAEEAIQQgCkEBRwRAIApBAXEhDSAKQX5xIQgDQCABIARBAnQiDGogACAMaioCACAHIAQgC2xBAnRqKgIAIgkgCZQiCSADlEMAAIA/IAmTIAKUkpQ4AgAgASAEQQFyIgxBAnQiDmogACAOaioCACAHIAsgDGxBAnRqKgIAIgkgCZQiCSADlEMAAIA/IAmTIAKUkpQ4AgAgBEECaiEEIAhBAmsiCA0ACyANRQ0BCyABIARBAnQiCGogACAIaioCACAHIAQgC2xBAnRqKgIAIgkgCZQiCSADlEMAAIA/IAmTIAKUkpQ4AgALIAUgCkoEQCAGQQEgBkEBShshC0EAIQggCkEBaiEHIAYgCmwhDSAFIAprQQFxIQxBACAFayAKQX9zRiEOA0AgCiEEIAwEQCABIAggDWpBAnQiBGogACAEaioCACADlDgCACAHIQQLIA5FBEADQCABIAQgBmwgCGpBAnQiD2ogACAPaioCACADlDgCACABIARBAWogBmwgCGpBAnQiD2ogACAPaioCACADlDgCACAEQQJqIgQgBUcNAAsLIAhBAWoiCCALRw0ACwsLlAEBAX8gAUGPA0wEQANAIARBAWohBCABQQF0IgFBkANIDQALIARBA3QhBAsCfwJAAkACQCAAQegHaw4DAAIBAgsgBEEQayACQQV0QeAAakHgAXFyDAILIAJBzgggAkHOCEobQQV0QUBrQeAAcSAEckGAAXIMAQsgBEHwAWogAkEEdHJB4AByCyADQQJGQQJ0ckH/AXEL+QMBCH8jACIHIQxBfyEJAkAgACgCkAEiBUGQA20iCyACSg0AIAIhCCAAKAKcASIGQYgnRwRAIAZBiSdrIghBCEsNASAGQY0nTAR/IAsgCHQFIAZBiydrIAVsQTJtCyIIIAJKDQELIAhBkANsIAVHIAhByAFsIAVHcSAIQeQAbCAFR3EgCEEybCIGIAVHcSAIQRlsIAVHcSAGIAVBA2xHcSAGIAVBAnRHcSAGIAVBBWxHcSAGIAVBBmxHcQ0AIAhBAUgNACAHIAAoAnAgCGxBAnRBD2pBcHFrIgUkAAJAIAAoAnAiCyAIbCIGQQFIDQAgBkEDcSEJQQAhByAGQQFrQQNPBEAgBkF8cSEGA0AgBSAHQQJ0aiABIAdBAXRqLgEAskMAAAA4lDgCACAFIAdBAXIiCkECdGogASAKQQF0ai4BALJDAAAAOJQ4AgAgBSAHQQJyIgpBAnRqIAEgCkEBdGouAQCyQwAAADiUOAIAIAUgB0EDciIKQQJ0aiABIApBAXRqLgEAskMAAAA4lDgCACAHQQRqIQcgBkEEayIGDQALCyAJRQ0AA0AgBSAHQQJ0aiABIAdBAXRqLgEAskMAAAA4lDgCACAHQQFqIQcgCUEBayIJDQALCyAAIAUgCCADIARBECABIAJBfiALQQIQhAEhCQsgDCQAIAkLKAEBfyMAQRBrIgMkACADIAI2AgAgACABIAMQigEhACADQRBqJAAgAAuNGAEDfyMAQdABayIDJAAgAyACNgLMASAAIAAoAgBqIQRBeyECAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAAkACQAJAIAFBoB9rDjIBAgMEBwgTFAkKDQ4PEBESCwwsLBcYBQYZGiwbJhwsHSwsLCweHywsICEiIywsJCUsKgALAkAgAUGfzgBrDgwrLCwsLCwsLCwoLCkACyABQfrVAGsOEiYrKysrKysrKysrKysrKysUFSsLIAMgAygCzAEiAUEEajYCzAFBfyECIAEoAgAiAUGAEGsiBEEDSw0qIARBAkYNKiAAKAKsb0UEQCAAKAJsIAFHDSsLIAAgATYCbCAAIAE2AsABQQAhAgwqCyADIAMoAswBIgFBBGo2AswBIAEoAgAiAUUEQEF/IQIMKgsgASAAKAJsNgIAQQAhAgwpCyADIAMoAswBIgFBBGo2AswBIAACfyABKAIAIgFBmHhGBEAgAQwBC0F/IQIgASABQX9GDQAaIAFBAUgNKUH0AyABQfUDSA0AGiAAKAJwQeCnEmwiACABIAAgAUgbCzYCpAFBACECDCgLIAMgAygCzAEiAUEEajYCzAEgASgCACIBRQRAQX8hAgwoCyABAn8gACgCnG8iAUUEQCAAKAKQAUGQA20hAQsCQCAAKAKkASICQX9HBEAgAkGYeEcNASAAKAKQASICIAAoAnBsIAJBPGwgAW1qDAILIAAoApABQeDPAGwgAW0hAgsgAgs2AgBBACECDCcLIAMgAygCzAEiAUEEajYCzAECQCABKAIAIgFBAU4EQEF/IQIgASAAKAJwTA0BDCgLQX8hAiABQZh4Rw0nCyAAIAE2AnhBACECDCYLIAMgAygCzAEiAUEEajYCzAEgASgCACIBRQRAQX8hAgwmCyABIAAoAng2AgBBACECDCULIAMgAygCzAEiAUEEajYCzAFBfyECIAEoAgAiAUHNCGsiBEEESw0kIAAgATYChAECQAJAAkAgBA4CAAECCyAAQcA+NgIUQQAhAgwmCyAAQeDdADYCFEEAIQIMJQsgAEGA/QA2AhRBACECDCQLIAMgAygCzAEiAUEEajYCzAEgASgCACIBRQRAQX8hAgwkCyABIAAoAoQBNgIAQQAhAgwjCyADIAMoAswBIgFBBGo2AswBIAEoAgAiAUHNCGsiBEEFTwRAQX8hAiABQZh4Rw0jCyAAIAE2AoABAkACQAJAIAQOAgABAgsgAEHAPjYCFEEAIQIMJAsgAEHg3QA2AhRBACECDCMLIABBgP0ANgIUQQAhAgwiCyADIAMoAswBIgFBBGo2AswBIAEoAgAiAUUEQEF/IQIMIgsgASAAKAKgbzYCAEEAIQIMIQsgAyADKALMASIBQQRqNgLMAUF/IQIgASgCACIBQQFLDSAgACABNgK4AUEAIQIMIAsgAyADKALMASIBQQRqNgLMASABKAIAIgFFBEBBfyECDCALIAEgACgCuAE2AgBBACECDB8LIAMgAygCzAEiAUEEajYCzAFBfyECIAEoAgAiAUEKSw0eIAAgATYCLCADIAE2AgAgBEGqHyADEGcaQQAhAgweCyADIAMoAswBIgFBBGo2AswBIAEoAgAiAUUEQEF/IQIMHgsgASAAKAIsNgIAQQAhAgwdCyADIAMoAswBIgFBBGo2AswBQX8hAiABKAIAIgFBAUsNHCAAIAE2AjBBACECDBwLIAMgAygCzAEiAUEEajYCzAEgASgCACIBRQRAQX8hAgwcCyABIAAoAjA2AgBBACECDBsLIAMgAygCzAEiAUEEajYCzAFBfyECIAEoAgAiAUHkAEsNGiAAIAE2AiggAyABNgIQIARBrh8gA0EQahBnGkEAIQIMGgsgAyADKALMASIBQQRqNgLMASABKAIAIgFFBEBBfyECDBoLIAEgACgCKDYCAEEAIQIMGQsgAyADKALMASIBQQRqNgLMAUF/IQIgASgCACIBQQFLDRggACABNgKUASAAQQEgAWs2AjxBACECDBgLIAMgAygCzAEiAUEEajYCzAEgASgCACIBRQRAQX8hAgwYCyABIAAoApQBNgIAQQAhAgwXCyADIAMoAswBIgFBBGo2AswBQX8hAiABKAIAIgFBAWpB5QBLDRYgACABNgKMAUEAIQIMFgsgAyADKALMASIBQQRqNgLMASABKAIAIgFFBEBBfyECDBYLIAEgACgCjAE2AgBBACECDBULIAMgAygCzAEiAUEEajYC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c2VydGlvbiBmYWlsZWQ6IHN0LT5EZWNDb250cm9sLm5DaGFubmVsc0FQSSA9PSBzdC0+Y2hhbm5lbHMAYXNzZXJ0aW9uIGZhaWxlZDogc3QtPkRlY0NvbnRyb2wuQVBJX3NhbXBsZVJhdGUgPT0gc3QtPkZzAHVua25vd24gZXJyb3IAaW50ZXJuYWwgZXJyb3IAYXNzZXJ0aW9uIGZhaWxlZDogcHNEZWMtPnBzTkxTRl9DQi0+b3JkZXIgPT0gcHNEZWMtPkxQQ19vcmRlcgBhc3NlcnRpb24gZmFpbGVkOiBwc0VuY0MtPnBzTkxTRl9DQi0+b3JkZXIgPT0gcHNFbmNDLT5wcmVkaWN0TFBDT3JkZXIAYXNzZXJ0aW9uIGZhaWxlZDogZCA8PSBsZW4AYXNzZXJ0aW9uIGZhaWxlZDogZmw8PWZtAGNvcnJ1cHRlZCBzdHJlYW0AYnVmZmVyIHRvbyBzbWFsbABhc3NlcnRpb24gZmFpbGVkOiBidWZfbGVuID49IHBzRW5jLT5zQ21uLnBpdGNoX0xQQ193aW5fbGVuZ3RoAGFzc2VydGlvbiBmYWlsZWQ6IHBzRGVjLT5sdHBfbWVtX2xlbmd0aCA+PSBwc0RlYy0+ZnJhbWVfbGVuZ3RoAGFzc2VydGlvbiBmYWlsZWQ6IE1BWF9GUkFNRV9MRU5HVEggPj0gcHNFbmNDLT5mcmFtZV9sZW5ndGgAYXNzZXJ0aW9uIGZhaWxlZDogKCBwc0VuYy0+c0Ntbi5zdWJmcl9sZW5ndGggKiBwc0VuYy0+c0Ntbi5uYl9zdWJmciApID09IHBzRW5jLT5zQ21uLmZyYW1lX2xlbmd0aABhc3NlcnRpb24gZmFpbGVkOiBlbmNDb250cm9sLT5uQ2hhbm5lbHNJbnRlcm5hbCA9PSAxIHx8IHBzRW5jLT5zdGF0ZV9GeHhbIDEgXS5zQ21uLmlucHV0QnVmSXggPT0gcHNFbmMtPnN0YXRlX0Z4eFsgMSBdLnNDbW4uZnJhbWVfbGVuZ3RoAGFzc2VydGlvbiBmYWlsZWQ6IHBzRW5jLT5zdGF0ZV9GeHhbIDAgXS5zQ21uLmlucHV0QnVmSXggPT0gcHNFbmMtPnN0YXRlX0Z4eFsgMCBdLnNDbW4uZnJhbWVfbGVuZ3RoAGFzc2VydGlvbiBmYWlsZWQ6IE9yZGVyIDw9IGxlbmd0aAAuL2NlbHQvcGl0Y2guaABhc3NlcnRpb24gZmFpbGVkOiByZXQ9PXBhY2tldF9mcmFtZV9zaXplAGFzc2VydGlvbiBmYWlsZWQ6IHJldD09ZnJhbWVfc2l6ZS1wYWNrZXRfZnJhbWVfc2l6ZQBhc3NlcnRpb24gZmFpbGVkOiBwY21fY291bnQgPT0gZnJhbWVfc2l6ZQBhc3NlcnRpb24gZmFpbGVkOiBfdGhpcy0+b2ZmcytfdGhpcy0+ZW5kX29mZnM8PV9zaXplAGludmFsaWQgc3RhdGUAYXNzZXJ0aW9uIGZhaWxlZDogSz4wCmFsZ191bnF1YW50KCkgbmVlZHMgYXQgbGVhc3Qgb25lIHB1bHNlAGFzc2VydGlvbiBmYWlsZWQ6IEs+MAphbGdfcXVhbnQoKSBuZWVkcyBhdCBsZWFzdCBvbmUgcHVsc2UAYXNzZXJ0aW9uIGZhaWxlZDogc3QtPnN0YXJ0IDwgc3QtPmVuZABhc3NlcnRpb24gZmFpbGVkOiBzdGFydCA8PSBlbmQAcmVxdWVzdCBub3QgaW1wbGVtZW50ZWQAbWVtb3J5IGFsbG9jYXRpb24gZmFpbGVkAHNpbGsvY2hlY2tfY29udHJvbF9pbnB1dC5jAHNpbGsvc29ydC5jAGNlbHQvY2VsdC5jAGNlbHQva2lzc19mZnQuYwBzaWxrL2RlY29kZXJfc2V0X2ZzLmMAc2lsay9lbmNvZGVfcHVsc2VzLmMAc2lsay9kZWNvZGVfcHVsc2VzLmMAc2lsay9lbmNvZGVfaW5kaWNlcy5jAHNpbGsvZGVjb2RlX2luZGljZXMuYwBjZWx0L2JhbmRzLmMAc2lsay9wcm9jZXNzX05MU0ZzLmMAc2lsay9MUENfYW5hbHlzaXNfZmlsdGVyLmMAc2lsay9yZXNhbXBsZXIuYwBjZWx0L2NlbHRfZW5jb2Rlci5jAHNyYy9vcHVzX2VuY29kZXIuYwBjZWx0L2NlbHRfZGVjb2Rlci5jAHNyYy9vcHVzX2RlY29kZXIuYwBjZWx0L3ZxLmMAc2lsay9kZWNvZGVfcGl0Y2guYwBjZWx0L3BpdGNoLmMAY2VsdC9yYXRlLmMAc2lsay9pbnRlcnBvbGF0ZS5jAHNpbGsvZGVjb2RlX2NvcmUuYwBzaWxrL2RlY29kZV9mcmFtZS5jAHNpbGsvTkxTRl9lbmNvZGUuYwBjZWx0L2xhcGxhY2UuYwBzaWxrL3N0ZXJlb19lbmNvZGVfcHJlZC5jAGNlbHQvY2VsdF9scGMuYwBjZWx0L2VudGVuYy5jAGNlbHQvZW50ZGVjLmMAc2lsay9jb250cm9sX2NvZGVjLmMAc2lsay9OU1FfZGVsX2RlYy5jAHNpbGsvTkxTRl9WUV93ZWlnaHRzX2xhcm9pYS5jAHNpbGsvcmVzYW1wbGVyX3ByaXZhdGVfZG93bl9GSVIuYwBzaWxrL05MU0ZfVlEuYwBzaWxrL05TUS5jAHNpbGsvZmxvYXQvYXBwbHlfc2luZV93aW5kb3dfRkxQLmMAc2lsay9mbG9hdC9maW5kX3BpdGNoX2xhZ3NfRkxQLmMAc2lsay9mbG9hdC9maW5kX3ByZWRfY29lZnNfRkxQLmMAc2lsay9mbG9hdC9zY2h1cl9GTFAuYwBzaWxrL2Zsb2F0L0xQQ19hbmFseXNpc19maWx0ZXJfRkxQLmMAc2lsay9mbG9hdC93YXJwZWRfYXV0b2NvcnJlbGF0aW9uX0ZMUC5jAHNpbGsvZmxvYXQvcGl0Y2hfYW5hbHlzaXNfY29yZV9GTFAuYwBzaWxrL2Zsb2F0L2VuY29kZV9mcmFtZV9GTFAuYwBzaWxrL2Zsb2F0L2J1cmdfbW9kaWZpZWRfRkxQLmMAc2lsay9mbG9hdC9maW5kX0xQQ19GTFAuYwBzaWxrL2VuY19BUEkuYwBzaWxrL2RlY19BUEkuYwBzaWxrL0NORy5jAHNpbGsvVkFELmMAc2lsay9QTEMuYwBzaWxrL05MU0YyQS5jAGFzc2VydGlvbiBmYWlsZWQ6IEMqZWJpdHNbal08PEJJVFJFUyA9PSBiaXRzW2pdAGFzc2VydGlvbiBmYWlsZWQ6IGNvbXBsZXhpdHkgPD0gU0lMS19QRV9NQVhfQ09NUExFWABhc3NlcnRpb24gZmFpbGVkOiBjb21wbGV4aXR5ID49IFNJTEtfUEVfTUlOX0NPTVBMRVgAYXNzZXJ0aW9uIGZhaWxlZDogc3QtPmxhc3RfcGl0Y2hfaW5kZXggPD0gUExDX1BJVENIX0xBR19NQVgAYXNzZXJ0aW9uIGZhaWxlZDogX25iaXRzPD1FQ19TWU1fQklUUwBhc3NlcnRpb24gZmFpbGVkOiBpeFsgbiBdWyAxIF0gPCBTVEVSRU9fUVVBTlRfU1VCX1NURVBTAGFzc2VydGlvbiBmYWlsZWQ6IHBzRW5jQy0+cHJlZGljdExQQ09yZGVyIDw9IE1BWF9MUENfT1JERVIAYXNzZXJ0aW9uIGZhaWxlZDogcHNFbmNDLT5waXRjaEVzdGltYXRpb25MUENPcmRlciA8PSBNQVhfRklORF9QSVRDSF9MUENfT1JERVIAYXNzZXJ0aW9uIGZhaWxlZDogc3QtPmFyY2ggPD0gT1BVU19BUkNITUFTSwBhc3NlcnRpb24gZmFpbGVkOiAob3B1c19jdXN0b21fZGVjb2Rlcl9jdGwoY2VsdF9kZWMsIDQwMjgpKSA9PSBPUFVTX09LAGFzc2VydGlvbiBmYWlsZWQ6IChvcHVzX2N1c3RvbV9kZWNvZGVyX2N0bChjZWx0X2RlYywgMTAwMDgsICgoKHZvaWQpKChzdC0+c3RyZWFtX2NoYW5uZWxzKSA9PSAob3B1c19pbnQzMikwKSksIChvcHVzX2ludDMyKShzdC0+c3RyZWFtX2NoYW5uZWxzKSkpKSA9PSBPUFVTX09LAGFzc2VydGlvbiBmYWlsZWQ6IChvcHVzX2N1c3RvbV9kZWNvZGVyX2N0bChjZWx0X2RlYywgMTAwMTIsICgoKHZvaWQpKChlbmRiYW5kKSA9PSAob3B1c19pbnQzMikwKSksIChvcHVzX2ludDMyKShlbmRiYW5kKSkpKSA9PSBPUFVTX09LAGFzc2VydGlvbiBmYWlsZWQ6IChvcHVzX2N1c3RvbV9kZWNvZGVyX2N0bChjZWx0X2RlYywgMTAwMTAsICgoKHZvaWQpKChzdGFydF9iYW5kKSA9PSAob3B1c19pbnQzMikwKSksIChvcHVzX2ludDMyKShzdGFydF9iYW5kKSkpKSA9PSBPUFVTX09LAGFzc2VydGlvbiBmYWlsZWQ6IChvcHVzX2N1c3RvbV9kZWNvZGVyX2N0bChjZWx0X2RlYywgMTAwMTAsICgoKHZvaWQpKCgwKSA9PSAob3B1c19pbnQzMikwKSksIChvcHVzX2ludDMyKSgwKSkpKSA9PSBPUFVTX09LAGFzc2VydGlvbiBmYWlsZWQ6IChvcHVzX2N1c3RvbV9kZWNvZGVyX2N0bChjZWx0X2RlYywgNDAzMSwgKCgmcmVkdW5kYW50X3JuZykgKyAoKCZyZWR1bmRhbnRfcm5nKSAtIChvcHVzX3VpbnQzMiopKCZyZWR1bmRhbnRfcm5nKSkpKSkgPT0gT1BVU19PSwBhc3NlcnRpb24gZmFpbGVkOiAob3B1c19jdXN0b21fZGVjb2Rlcl9jdGwoY2VsdF9kZWMsIDEwMDE1LCAoKCZjZWx0X21vZGUpICsgKCgmY2VsdF9tb2RlKSAtIChjb25zdCBPcHVzQ3VzdG9tTW9kZSoqKSgmY2VsdF9tb2RlKSkpKSkgPT0gT1BVU19PSwBhc3NlcnRpb24gZmFpbGVkOiBMID49IEsAYXNzZXJ0aW9uIGZhaWxlZDogTCA+IDAgJiYgTCA8PSBNQVhfRlJBTUVfTEVOR1RIAGFzc2VydGlvbiBmYWlsZWQ6IHN1YmZyX2xlbmd0aCAqIG5iX3N1YmZyIDw9IE1BWF9GUkFNRV9TSVpFAGFzc2VydGlvbiBmYWlsZWQ6IHN0LT5wb3N0ZmlsdGVyX3BlcmlvZCA8IE1BWF9QRVJJT0QAYXNzZXJ0aW9uIGZhaWxlZDogc3QtPnBvc3RmaWx0ZXJfcGVyaW9kX29sZCA8IE1BWF9QRVJJT0QAYXNzZXJ0aW9uIGZhaWxlZDogc3QtPm1vZGUgPT0gTU9ERV9IWUJSSUQgfHwgY3Vycl9iYW5kd2lkdGggPT0gT1BVU19CQU5EV0lEVEhfV0lERUJBTkQAYXNzZXJ0aW9uIGZhaWxlZDogbGFnID4gMCB8fCBzaWduYWxUeXBlICE9IFRZUEVfVk9JQ0VEAGFzc2VydGlvbiBmYWlsZWQ6IG9yZGVyID49IDAgJiYgb3JkZXIgPD0gU0lMS19NQVhfT1JERVJfTFBDAGFzc2VydGlvbiBmYWlsZWQ6IGZsK2ZzPD0zMjc2OABhc3NlcnRpb24gZmFpbGVkOiBmbDwzMjc2OABhc3NlcnRpb24gZmFpbGVkOiBGc19rSHogPT0gOABhc3NlcnRpb24gZmFpbGVkOiBzdC0+c3RhcnQgPT0gMCB8fCBzdC0+c3RhcnQgPT0gMTcAYXNzZXJ0aW9uIGZhaWxlZDogcW4gPD0gMjU2AGFzc2VydGlvbiBmYWlsZWQ6IGQ9PTEwIHx8IGQ9PTE2AGFzc2VydGlvbiBmYWlsZWQ6IGZzX2tIeiA9PSA4IHx8IGZzX2tIeiA9PSAxMiB8fCBmc19rSHogPT0gMTYAYXNzZXJ0aW9uIGZhaWxlZDogRnNfa0h6ID09IDggfHwgRnNfa0h6ID09IDEyIHx8IEZzX2tIeiA9PSAxNgBhc3NlcnRpb24gZmFpbGVkOiBwc0RlYy0+TFBDX29yZGVyID09IDEwIHx8IHBzRGVjLT5MUENfb3JkZXIgPT0gMTYAYXNzZXJ0aW9uIGZhaWxlZDogZCA+PSA2AGFzc2VydGlvbiBmYWlsZWQ6IHR5cGVPZmZzZXQgPj0gMCAmJiB0eXBlT2Zmc2V0IDwgNgBhc3NlcnRpb24gZmFpbGVkOiBwc1JhbmdlRW5jLT5vZmZzIDw9IDEyNzUAYXNzZXJ0aW9uIGZhaWxlZDogc1JhbmdlRW5jX2NvcHkyLm9mZnMgPD0gMTI3NQBhc3NlcnRpb24gZmFpbGVkOiBuIDwgMjUAYXNzZXJ0aW9uIGZhaWxlZDogbT09NABhc3NlcnRpb24gZmFpbGVkOiBwc0VuYy0+c0Ntbi5uYl9zdWJmciA9PSAyIHx8IHBzRW5jLT5zQ21uLm5iX3N1YmZyID09IDQAYXNzZXJ0aW9uIGZhaWxlZDogaWZhY3RfUTIgPD0gNABhc3NlcnRpb24gZmFpbGVkOiBsZW4+PTMAYXNzZXJ0aW9uIGZhaWxlZDogaXhbIG4gXVsgMCBdIDwgMwBhc3NlcnRpb24gZmFpbGVkOiBwc0RlYy0+bmJfc3ViZnIgPT0gTUFYX05CX1NVQkZSIHx8IHBzRGVjLT5uYl9zdWJmciA9PSBNQVhfTkJfU1VCRlIvMgBhc3NlcnRpb24gZmFpbGVkOiBlbmNvZGVfTEJSUiA9PSAwIHx8IHR5cGVPZmZzZXQgPj0gMgBhc3NlcnRpb24gZmFpbGVkOiBzdC0+c3RyZWFtX2NoYW5uZWxzID09IDEgfHwgc3QtPnN0cmVhbV9jaGFubmVscyA9PSAyAGFzc2VydGlvbiBmYWlsZWQ6IHN0LT5jaGFubmVscyA9PSAxIHx8IHN0LT5jaGFubmVscyA9PSAyAGFzc2VydGlvbiBmYWlsZWQ6IGRlY0NvbnRyb2wtPm5DaGFubmVsc0ludGVybmFsID09IDEgfHwgZGVjQ29udHJvbC0+bkNoYW5uZWxzSW50ZXJuYWwgPT0gMgBhc3NlcnRpb24gZmFpbGVkOiBzdC0+RGVjQ29udHJvbC5uQ2hhbm5lbHNJbnRlcm5hbCA9PSAwIHx8IHN0LT5EZWNDb250cm9sLm5DaGFubmVsc0ludGVybmFsID09IDEgfHwgc3QtPkRlY0NvbnRyb2wubkNoYW5uZWxzSW50ZXJuYWwgPT0gMgBhc3NlcnRpb24gZmFpbGVkOiBzdC0+cG9zdGZpbHRlcl90YXBzZXQgPD0gMgBhc3NlcnRpb24gZmFpbGVkOiBzaWduYWxUeXBlID49IDAgJiYgc2lnbmFsVHlwZSA8PSAyAGFzc2VydGlvbiBmYWlsZWQ6IHBzRGVjLT5wcmV2U2lnbmFsVHlwZSA+PSAwICYmIHBzRGVjLT5wcmV2U2lnbmFsVHlwZSA8PSAyAGFzc2VydGlvbiBmYWlsZWQ6IHN0LT5wb3N0ZmlsdGVyX3RhcHNldF9vbGQgPD0gMgBhc3NlcnRpb24gZmFpbGVkOiBwc0VuYy0+c0Ntbi5sdHBfbWVtX2xlbmd0aCAtIHBzRW5jLT5zQ21uLnByZWRpY3RMUENPcmRlciA+PSBwc0VuY0N0cmwtPnBpdGNoTFsgMCBdICsgTFRQX09SREVSIC8gMgBhc3NlcnRpb24gZmFpbGVkOiBfZnQ+MQBhc3NlcnRpb24gZmFpbGVkOiBzdC0+ZW5kIDw9IDIxAGFzc2VydGlvbiBmYWlsZWQ6IG5iX3N1YmZyID09IFBFX01BWF9OQl9TVUJGUiA+PiAxAGFzc2VydGlvbiBmYWlsZWQ6IGVuY0NvbnRyb2wtPm5DaGFubmVsc0FQSSA9PSAxICYmIGVuY0NvbnRyb2wtPm5DaGFubmVsc0ludGVybmFsID09IDEAYXNzZXJ0aW9uIGZhaWxlZDogY291bnQ+MABhc3NlcnRpb24gZmFpbGVkOiBfYml0cz4wAGFzc2VydGlvbiBmYWlsZWQ6IGZzPjAAYXNzZXJ0aW9uIGZhaWxlZDogbmJCYW5kcz4wAGFzc2VydGlvbiBmYWlsZWQ6IGxlbj4wAGFzc2VydGlvbiBmYWlsZWQ6IG4+MABhc3NlcnRpb24gZmFpbGVkOiBtYXhfcGl0Y2g+MABhc3NlcnRpb24gZmFpbGVkOiBzdHJpZGU+MABhc3NlcnRpb24gZmFpbGVkOiBlbmQ+MABhc3NlcnRpb24gZmFpbGVkOiBvdmVybGFwPj0wAGFzc2VydGlvbiBmYWlsZWQ6IHN1bT49MABhc3NlcnRpb24gZmFpbGVkOiBpdGhldGE+PTAAYXNzZXJ0aW9uIGZhaWxlZDogc3QtPnNpZ25hbGxpbmc9PTAAYXNzZXJ0aW9uIGZhaWxlZDogc3QtPkRlY0NvbnRyb2wucGF5bG9hZFNpemVfbXMgPT0gMCB8fCBzdC0+RGVjQ29udHJvbC5wYXlsb2FkU2l6ZV9tcyA9PSAxMCB8fCBzdC0+RGVjQ29udHJvbC5wYXlsb2FkU2l6ZV9tcyA9PSAyMCB8fCBzdC0+RGVjQ29udHJvbC5wYXlsb2FkU2l6ZV9tcyA9PSA0MCB8fCBzdC0+RGVjQ29udHJvbC5wYXlsb2FkU2l6ZV9tcyA9PSA2MABhc3NlcnRpb24gZmFpbGVkOiBzdC0+b3ZlcmxhcCA9PSAxMjAAYXNzZXJ0aW9uIGZhaWxlZDogcHNEZWMtPkxQQ19vcmRlciA+PSAxMABhc3NlcnRpb24gZmFpbGVkOiBDb21wbGV4aXR5ID49IDAgJiYgQ29tcGxleGl0eSA8PSAxMABhc3NlcnRpb24gZmFpbGVkOiBmcmFtZV9sZW5ndGggPT0gMTIgKiAxMABhc3NlcnRpb24gZmFpbGVkOiBzdC0+RnMgPT0gNDgwMDAgfHwgc3QtPkZzID09IDI0MDAwIHx8IHN0LT5GcyA9PSAxNjAwMCB8fCBzdC0+RnMgPT0gMTIwMDAgfHwgc3QtPkZzID09IDgwMDAAYXNzZXJ0aW9uIGZhaWxlZDogc3QtPkRlY0NvbnRyb2wuaW50ZXJuYWxTYW1wbGVSYXRlID09IDAgfHwgc3QtPkRlY0NvbnRyb2wuaW50ZXJuYWxTYW1wbGVSYXRlID09IDE2MDAwIHx8IHN0LT5EZWNDb250cm9sLmludGVybmFsU2FtcGxlUmF0ZSA9PSAxMjAwMCB8fCBzdC0+RGVjQ29udHJvbC5pbnRlcm5hbFNhbXBsZVJhdGUgPT0gODAwMABhc3NlcnRpb24gZmFpbGVkOiBzdC0+c2lsa19tb2RlLmludGVybmFsU2FtcGxlUmF0ZSA9PSAxNjAwMABhc3NlcnRpb24gZmFpbGVkOiBzdGFydF9pZHggPiAwAGFzc2VydGlvbiBmYWlsZWQ6IGlkeCA+IDAAYXNzZXJ0aW9uIGZhaWxlZDogblN0YXRlc0RlbGF5ZWREZWNpc2lvbiA+IDAAYXNzZXJ0aW9uIGZhaWxlZDogbGVuZ3RoX2Rfc3JjaCA+IDAAYXNzZXJ0aW9uIGZhaWxlZDogc3QtPmRvd25zYW1wbGUgPiAwAGFzc2VydGlvbiBmYWlsZWQ6IE4gPiAwAGFzc2VydGlvbiBmYWlsZWQ6IEwgPiAwAGFzc2VydGlvbiBmYWlsZWQ6IEsgPiAwAGFzc2VydGlvbiBmYWlsZWQ6IEQgPiAwAGFzc2VydGlvbiBmYWlsZWQ6IE5MU0ZfbXVfUTIwID4gMABhc3NlcnRpb24gZmFpbGVkOiAqbGFnSW5kZXggPj0gMABhc3NlcnRpb24gZmFpbGVkOiBzdC0+cG9zdGZpbHRlcl90YXBzZXQgPj0gMABhc3NlcnRpb24gZmFpbGVkOiBzdC0+YXJjaCA+PSAwAGFzc2VydGlvbiBmYWlsZWQ6IHN0LT5wb3N0ZmlsdGVyX3RhcHNldF9vbGQgPj0gMABhc3NlcnRpb24gZmFpbGVkOiBlYml0c1tqXSA+PSAwAGFzc2VydGlvbiBmYWlsZWQ6IGJpdHNbal0gPj0gMABhc3NlcnRpb24gZmFpbGVkOiBpZmFjdF9RMiA+PSAwAGFzc2VydGlvbiBmYWlsZWQ6IHN0LT5sYXN0X3BpdGNoX2luZGV4ID49IFBMQ19QSVRDSF9MQUdfTUlOIHx8IHN0LT5sYXN0X3BpdGNoX2luZGV4ID09IDAAYXNzZXJ0aW9uIGZhaWxlZDogc3QtPnBvc3RmaWx0ZXJfcGVyaW9kID49IENPTUJGSUxURVJfTUlOUEVSSU9EIHx8IHN0LT5wb3N0ZmlsdGVyX3BlcmlvZCA9PSAwAGFzc2VydGlvbiBmYWlsZWQ6IHN0LT5wb3N0ZmlsdGVyX3BlcmlvZF9vbGQgPj0gQ09NQkZJTFRFUl9NSU5QRVJJT0QgfHwgc3QtPnBvc3RmaWx0ZXJfcGVyaW9kX29sZCA9PSAwAGFzc2VydGlvbiBmYWlsZWQ6IChkICYgMSkgPT0gMABhc3NlcnRpb24gZmFpbGVkOiAoIGxlbmd0aCAmIDMgKSA9PSAwAGFzc2VydGlvbiBmYWlsZWQ6ICggTFBDX29yZGVyICYgMSApID09IDAAYXNzZXJ0aW9uIGZhaWxlZDogKCBvcmRlciAmIDEgKSA9PSAwAGFzc2VydGlvbiBmYWlsZWQ6ICggc2hhcGluZ0xQQ09yZGVyICYgMSApID09IDAAYXNzZXJ0aW9uIGZhaWxlZDogKCBEICYgMSApID09IDAAYXNzZXJ0aW9uIGZhaWxlZDogMABhc3NlcnRpb24gZmFpbGVkOiAhY2VsdF9pc25hbihub3JtKQAobnVsbCkAYXNzZXJ0aW9uIGZhaWxlZDogIWNlbHRfaXNuYW4odG1wWzBdKQBhc3NlcnRpb24gZmFpbGVkOiBzdC0+bW9kZSA9PSBvcHVzX2N1c3RvbV9tb2RlX2NyZWF0ZSg0ODAwMCwgOTYwLCBOVUxMKQBhc3NlcnRpb24gZmFpbGVkOiBmbTxJTUlOKGZsK2ZzLDMyNzY4KQBhc3NlcnRpb24gZmFpbGVkOiAhY2VsdF9pc25hbihmcmVxWzBdKSAmJiAoQz09MSB8fCAhY2VsdF9pc25hbihmcmVxW05dKSkAYXNzZXJ0aW9uIGZhaWxlZDogcHNFbmNDLT5pbmRpY2VzLk5MU0ZJbnRlcnBDb2VmX1EyID09IDQgfHwgKCBwc0VuY0MtPnVzZUludGVycG9sYXRlZE5MU0ZzICYmICFwc0VuY0MtPmZpcnN0X2ZyYW1lX2FmdGVyX3Jlc2V0ICYmIHBzRW5jQy0+bmJfc3ViZnIgPT0gTUFYX05CX1NVQkZSICkAYXNzZXJ0aW9uIGZhaWxlZDogcHNFbmNDLT5mcmFtZV9sZW5ndGggPT0gOCAqIHNpbGtfUlNISUZUKCBwc0VuY0MtPmZyYW1lX2xlbmd0aCwgMyApAGFzc2VydGlvbiBmYWlsZWQ6IHBzRW5jQy0+dXNlSW50ZXJwb2xhdGVkTkxTRnMgPT0gMSB8fCBwc0VuY0MtPmluZGljZXMuTkxTRkludGVycENvZWZfUTIgPT0gKCAxIDw8IDIgKQBGYXRhbCAoaW50ZXJuYWwpIGVycm9yIGluICVzLCBsaW5lICVkOiAlcwoAQZDyAAtBEQAKABEREQAAAAAFAAAAAAAACQAAAAALAAAAAAAAAAARAA8KERERAwoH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';

async function opusInit() {
  if (ready) return ready;
  ready = (async () => {
    let mod;
    try {
      const bin = b64decode(OPUS_WASM_B64);
      mod = new WebAssembly.Module(bin);
    } catch (e) {
      throw new Error('opus compile failed: ' + String(e && e.message || e).slice(0, 120));
    }
    const instance = new WebAssembly.Instance(mod, {
      wasi_snapshot_preview1: { fd_seek() {}, fd_write() {}, fd_close() {}, proc_exit() {} },
      env: {
        emscripten_notify_memory_growth() {
          u8 = new Uint8Array(wasm.memory.buffer);
          pptrs = u8.subarray(pptr, pptr + 2 ** 13);
          bptrs = u8.subarray(bptr, bptr + 2 ** 15);
        }
      }
    });
    wasm = instance.exports;
    pptr = wasm.malloc(2 ** 13);
    bptr = wasm.malloc(2 ** 15);
    u8 = new Uint8Array(wasm.memory.buffer);
    pptrs = u8.subarray(pptr, pptr + 2 ** 13);
    bptrs = u8.subarray(bptr, bptr + 2 ** 15);
    return true;
  })();
  return ready;
}

function err(code) { if (code < 0) throw new Error('opus error ' + code); return code; }

function makeEncoder(channels, sampleRate, application) {
  const ptr = wasm.malloc(wasm.opus_encoder_get_size(channels));
  err(wasm.opus_encoder_init(ptr, sampleRate, channels, application || 2048));
  return {
    encode(int16) {
      bptrs.set(new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength));
      const n = err(wasm.opus_encode(ptr, bptr, int16.length / channels, pptr, 2 ** 13));
      return pptrs.slice(0, n);
    },
    free() { try { wasm.free(ptr); } catch (e) {} }
  };
}

const OGG_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let j = 0; j < 8; j++) r = (r & 0x80000000) ? ((r << 1) ^ 0x04c11db7) : (r << 1);
    t[i] = r >>> 0;
  }
  return t;
})();

function oggCrc(buf) {
  let crc = 0;
  for (let i = 0; i < buf.length; i++) crc = ((crc << 8) ^ OGG_CRC_TABLE[((crc >>> 24) & 0xff) ^ buf[i]]) >>> 0;
  return crc >>> 0;
}

function oggPage(headerType, granule, serial, seq, segments) {
  const table = new Uint8Array(segments.length);
  let bodyLen = 0;
  segments.forEach((s, i) => { table[i] = s.length; bodyLen += s.length; });
  const out = new Uint8Array(27 + table.length + bodyLen);
  const dv = new DataView(out.buffer);
  out[0] = 0x4f; out[1] = 0x67; out[2] = 0x67; out[3] = 0x53; // OggS
  out[4] = 0;
  out[5] = headerType;
  dv.setBigInt64(6, BigInt(granule), true);
  dv.setUint32(14, serial >>> 0, true);
  dv.setUint32(18, seq >>> 0, true);
  dv.setUint32(22, 0, true);
  out[26] = segments.length;
  out.set(table, 27);
  let off = 27 + table.length;
  for (const s of segments) { out.set(s, off); off += s.length; }
  dv.setUint32(22, oggCrc(out), true);
  return out;
}

// PCM: Int16Array mono at `sampleRate`. Returns an OGG/Opus byte array.
async function encodeOggOpus(pcm, sampleRate) {
  await opusInit();
  const FRAME = 960; // 40ms at 24kHz -> valid Opus frame
  const enc = makeEncoder(1, sampleRate, 2048);
  const serial = 0x5a4e0001;
  const preSkip = 312;
  const pages = [];

  const head = new Uint8Array(19);
  head.set(new TextEncoder().encode('OpusHead'), 0);
  head[8] = 1; head[9] = 1;
  head[10] = preSkip & 0xff; head[11] = preSkip >> 8;
  head[12] = sampleRate & 0xff; head[13] = (sampleRate >> 8) & 0xff; head[14] = (sampleRate >> 16) & 0xff; head[15] = (sampleRate >> 24) & 0xff;
  head[16] = 0; head[17] = 0; head[18] = 0;

  const vendor = new TextEncoder().encode('savanot');
  const tags = new Uint8Array(8 + 4 + vendor.length + 4);
  tags.set(new TextEncoder().encode('OpusTags'), 0);
  new DataView(tags.buffer).setUint32(8, vendor.length, true);
  tags.set(vendor, 12);
  new DataView(tags.buffer).setUint32(12 + vendor.length, 0, true);

  pages.push(oggPage(2, 0, serial, 0, [head]));
  pages.push(oggPage(0, 0, serial, 1, [tags]));

  let seq = 2, granule = preSkip;
  const packets = [];
  for (let off = 0; off < pcm.length; off += FRAME) {
    const seg = pcm.subarray(off, Math.min(off + FRAME, pcm.length));
    if (seg.length < FRAME) { const pad = new Int16Array(FRAME); pad.set(seg); packets.push(enc.encode(pad)); }
    else packets.push(enc.encode(seg));
  }
  enc.free();
  packets.forEach((p, i) => {
    granule += FRAME;
    pages.push(oggPage(i === packets.length - 1 ? 4 : 0, granule, serial, seq++, [p]));
  });

  let total = 0;
  for (const p of pages) total += p.length;
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of pages) { out.set(p, o); o += p.length; }
  return out;
}

async function sendAudio(env, to, mediaId, isVoice) {
  const audio = { id: mediaId };
  if (isVoice) audio.voice = true;
  const res = await fetch(`${GRAPH}/${env.PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'audio', audio })
  }).then(r => r.json()).catch(() => ({}));
  if (res && res.error) await logSend(env, { kind: 'audio', error: res.error });
  else await logSend(env, { kind: 'audio', ok: (res && res.messages && res.messages[0] && res.messages[0].id) || 'sent' });
  return res;
}

function wantsVoice(text) {
  return /(بصوت|صوتك|فويس|رسالة صوتية|voice note|voice reply|reply with voice|بصوتك)/i.test(String(text || ''));
}

async function sendImage(env, to, mediaId, caption) {
  const res = await fetch(`${GRAPH}/${env.PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'image', image: { id: mediaId, caption: (caption || '').slice(0, 900) } })
  }).then(r => r.json()).catch(() => ({}));
  if (res && res.error) await logSend(env, { kind: 'image', error: res.error });
  else await logSend(env, { kind: 'image', ok: (res && res.messages && res.messages[0] && res.messages[0].id) || 'sent' });
  return res;
}

async function sendDocument(env, to, mediaId, filename, caption) {
  return fetch(`${GRAPH}/${env.PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'document', document: { id: mediaId, filename, caption: (caption || '').slice(0, 900) } })
  }).then(r => r.json()).catch(() => ({}));
}

// ---------- tools ----------

async function readPage(url) {
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; SavanotBot/1.0)' } });
    if (!r.ok) return '';
    const t = await r.text();
    return stripTags(t.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')).slice(0, 8000);
  } catch (e) { return ''; }
}

function rssItems(xml) {
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const pick = (tag) => {
      const r = new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)<\\/' + tag + '>').exec(b);
      return r ? r[1] : '';
    };
    const clean = (x) => stripTags(String(x || '').replace(/<!\[CDATA\[/g, '').replace(/\]\]>/g, '')).trim();
    items.push({
      title: clean(pick('title')),
      url: clean(pick('link')),
      snippet: clean(pick('description')).slice(0, 300),
      date: clean(pick('pubDate'))
    });
  }
  return items;
}

async function googleNews(q) {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const urls = [
    'https://news.google.com/rss/search?q=' + encodeURIComponent(q) + '&hl=ar&gl=EG&ceid=EG:ar',
    'https://news.google.com/rss/search?q=' + encodeURIComponent(q) + '&hl=en-US&gl=US&ceid=US:en'
  ];
  for (const u of urls) {
    try {
      const r = await fetch(u, { headers: { 'user-agent': UA } });
      if (!r.ok) continue;
      const items = rssItems(await r.text()).filter(x => x.title && /^https?:/.test(x.url) && !/^Google/i.test(x.title));
      if (items.length) return items.slice(0, 6);
    } catch (e) {}
  }
  return [];
}

async function wikiSearch(q) {
  const UA = 'Mozilla/5.0 (compatible; SavanotBot/1.0)';
  for (const lang of ['ar', 'en']) {
    try {
      const u = 'https://' + lang + '.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(q) + '&format=json&srlimit=3';
      const r = await fetch(u, { headers: { 'user-agent': UA } });
      if (!r.ok) continue;
      const j = await r.json();
      const hits = (j.query && j.query.search) || [];
      if (hits.length) {
        return hits.map(h => ({
          title: h.title,
          url: 'https://' + lang + '.wikipedia.org/wiki/' + encodeURIComponent(String(h.title).replace(/ /g, '_')),
          snippet: stripTags(h.snippet || '').slice(0, 300),
          date: ''
        }));
      }
    } catch (e) {}
  }
  return [];
}

async function ddgInstant(q) {
  try {
    const r = await fetch('https://api.duckduckgo.com/?q=' + encodeURIComponent(q) + '&format=json&no_html=1&skip_disambig=1', { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!r.ok) return [];
    const j = await r.json();
    const out = [];
    if (j.AbstractText && j.AbstractURL) out.push({ title: j.Heading || q, url: j.AbstractURL, snippet: String(j.AbstractText).slice(0, 300), date: '' });
    for (const t of (j.RelatedTopics || []).slice(0, 4)) {
      if (t && t.FirstURL && t.Text) out.push({ title: String(t.Text).slice(0, 90), url: t.FirstURL, snippet: String(t.Text).slice(0, 300), date: '' });
    }
    return out;
  } catch (e) { return []; }
}

let FETCH_ATTEMPTS = 0;
async function fetchT(url, opts, ms, retries) {
  const o = Object.assign({}, opts || {});
  delete o.__retries;
  const method = String(o.method || 'GET').toUpperCase();
  const idem = method === 'GET' || method === 'HEAD';
  const max = idem ? (typeof retries === 'number' ? retries : 2) : 0;
  let attempt = 0, lastErr = null;
  for (;;) {
    const c = new AbortController();
    FETCH_ATTEMPTS++;
    const t = setTimeout(() => c.abort(), ms || 6000);
    try {
      const r = await fetch(url, Object.assign({}, o, { signal: c.signal }));
      if (r.status >= 500 && attempt < max) { attempt++; await new Promise(res => setTimeout(res, 250 * Math.pow(2, attempt))); continue; }
      return r;
    } catch (e) {
      lastErr = e;
      if (attempt >= max) throw e;
      attempt++;
      await new Promise(res => setTimeout(res, 250 * Math.pow(2, attempt)));
    } finally { clearTimeout(t); }
  }
}

// one inbound message id must never produce two replies (D1, survives retries)
async function seenOnce(env, id) {
  if (!id) return false;
  try {
    if (env.BOT_DB) {
      try { await env.BOT_DB.prepare('CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, at TEXT)').run(); } catch (e) {}
      const ins = await env.BOT_DB.prepare('INSERT OR IGNORE INTO seen (id, at) VALUES (?,?)').bind(String(id), new Date().toISOString()).run();
      const changed = (ins && ins.meta && (ins.meta.changes != null)) ? ins.meta.changes : 1;
      if (Math.random() < 0.05) { try { await env.BOT_DB.prepare('DELETE FROM seen WHERE at < ?').bind(new Date(Date.now() - 3 * 864e5).toISOString()).run(); } catch (e) {} }
      if (changed === 0) return true;
      return false;
    }
  } catch (e) {}
  try {
    const k = 'seen:' + id;
    if (await env.BOT_KV.get(k)) return true;
    await env.BOT_KV.put(k, '1', { expirationTtl: 86400 });
  } catch (e) {}
  return false;
}

async function serperSearch(q, key) {
  try {
    const r = await fetchT('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': key, 'content-type': 'application/json' },
      body: JSON.stringify({ q, num: 8, gl: 'eg', hl: 'ar' })
    }, 8000);
    if (!r.ok) return { err: 'http ' + r.status, items: [] };
    const j = await r.json();
    const items = [];
    for (const it of (j.organic || [])) items.push({ title: it.title, url: it.link, snippet: it.snippet || '', date: it.date || '' });
    if (j.answerBox && j.answerBox.answer) items.unshift({ title: 'إجابة مباشرة', url: (j.answerBox.link || (items[0] && items[0].url) || ''), snippet: String(j.answerBox.answer).slice(0, 300), date: '' });
    return { items };
  } catch (e) { return { err: String(e && e.message || e).slice(0, 60), items: [] }; }
}

async function tavilySearch(q, key) {
  try {
    const r = await fetchT('https://api.tavily.com/search', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ api_key: key, query: q, max_results: 8, search_depth: 'basic' })
    }, 8000);
    if (!r.ok) return { err: 'http ' + r.status, items: [] };
    const j = await r.json();
    return { items: (j.results || []).map(it => ({ title: it.title, url: it.url, snippet: String(it.content || ''), date: it.published_date || '' })) };
  } catch (e) { return { err: String(e && e.message || e).slice(0, 60), items: [] }; }
}

async function webSearch(query, env) {
  const out = [];
  const seen = new Set();
  const push = (u0, title, snippet, date) => {
    let u = String(u0 || '').replace(/&amp;/g, '&').trim();
    if (!/^https?:\/\//.test(u)) return;
    u = u.replace(/[),.]+$/, '');
    const key = u.replace(/[#?].*$/, '').replace(/\/$/, '');
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ url: u, title: String(title || '').slice(0, 160), snippet: String(snippet || '').slice(0, 320), date: date || '' });
  };

  // 1) a real search API when one is configured (Google via Serper, or Tavily)
  const serperKey = env.SERPER_KEY || (await env.BOT_KV.get('cfg:serper'));
  const tavilyKey = env.TAVILY_KEY || (await env.BOT_KV.get('cfg:tavily'));
  if (serperKey) {
    const r = await serperSearch(query, serperKey);
    for (const it of r.items) push(it.url, it.title, it.snippet, it.date);
    if (out.length >= 3) return out.slice(0, 6);
  }
  if (tavilyKey) {
    const r = await tavilySearch(query, tavilyKey);
    for (const it of r.items) push(it.url, it.title, it.snippet, it.date);
    if (out.length >= 3) return out.slice(0, 6);
  }

  // 2) free sources, all in parallel so the reply is not slow
  const [gn, wk, di, rd, st] = await Promise.all([
    googleNews(query).catch(() => []),
    wikiSummary(query).catch(() => []),
    ddgInstant(query).catch(() => []),
    redditSearch(query).catch(() => []),
    stackSearch(query).catch(() => [])
  ]);
  for (const it of gn) push(it.url, it.title, it.snippet, it.date);
  if (out.length < 4) for (const it of wk) push(it.url, it.title + ' — ويكيبيديا', it.snippet, '');
  if (out.length < 4) for (const it of st) push(it.url, it.title, it.snippet, '');
  if (out.length < 4) for (const it of rd) push(it.url, it.title, it.snippet, '');
  if (out.length < 3) for (const it of di) push(it.url, it.title, it.snippet, '');
  return out.slice(0, 6);
}

async function srcTry(name, fn) {
  const t0 = Date.now();
  try {
    const items = await fn();
    return { name, ms: Date.now() - t0, count: (items || []).length, first: ((items || [])[0] || {}).title || null, url: ((items || [])[0] || {}).url || null };
  } catch (e) {
    return { name, ms: Date.now() - t0, err: String(e && e.message || e).slice(0, 70) };
  }
}

async function bingRss(q) {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const r = await fetchT('https://www.bing.com/search?q=' + encodeURIComponent(q) + '&format=rss&count=10', { headers: { 'user-agent': UA } }, 6000);
  if (!r.ok) throw new Error('http ' + r.status);
  return rssItems(await r.text()).filter(x => x.url && !/bing\.com|microsoft\.com|spectrum\.net|go\.microsoft/i.test(x.url));
}

async function redditSearch(q) {
  const r = await fetchT('https://www.reddit.com/search.json?q=' + encodeURIComponent(q) + '&limit=8&sort=relevance', { headers: { 'user-agent': 'SavanotBot/1.0 (personal assistant)' } }, 6000);
  if (!r.ok) throw new Error('http ' + r.status);
  const j = await r.json();
  return ((j.data && j.data.children) || []).map(c => c.data).filter(d => d && d.permalink).map(d => ({
    title: d.title, url: 'https://www.reddit.com' + d.permalink, snippet: String(d.selftext || d.title || '').slice(0, 300), date: ''
  }));
}

async function stackSearch(q) {
  const r = await fetchT('https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=' + encodeURIComponent(q) + '&site=stackoverflow&pagesize=5&filter=default', { headers: { 'user-agent': 'SavanotBot/1.0' } }, 6000);
  if (!r.ok) throw new Error('http ' + r.status);
  const j = await r.json();
  return (j.items || []).map(i => ({ title: i.title, url: i.link, snippet: stripTags(i.title || ''), date: '' }));
}

async function wikiSummary(q) {
  const UA = 'SavanotBot/1.0';
  for (const lang of ['ar', 'en']) {
    const sr = await fetchT('https://' + lang + '.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(q) + '&format=json&srlimit=2', { headers: { 'user-agent': UA } }, 5000);
    if (!sr.ok) continue;
    const j = await sr.json();
    const hit = ((j.query || {}).search || [])[0];
    if (!hit) continue;
    const t = String(hit.title);
    const sm = await fetchT('https://' + lang + '.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(t.replace(/ /g, '_')), { headers: { 'user-agent': UA } }, 5000);
    let extract = stripTags(hit.snippet || '');
    if (sm.ok) {
      const sj = await sm.json().catch(() => ({}));
      if (sj.extract) extract = String(sj.extract).slice(0, 500);
    }
    return [{ title: t, url: 'https://' + lang + '.wikipedia.org/wiki/' + encodeURIComponent(t.replace(/ /g, '_')), snippet: extract, date: '' }];
  }
  return [];
}

async function searchDebug(query, env) {
  const out = {};
  const sk = env.SERPER_KEY || (await env.BOT_KV.get('cfg:serper'));
  const tk = env.TAVILY_KEY || (await env.BOT_KV.get('cfg:tavily'));
  if (sk) { const r = await serperSearch(query, sk); out.serper = { err: r.err || null, count: r.items.length, first: (r.items[0] || {}).title || null }; }
  if (tk) { const r = await tavilySearch(query, tk); out.tavily = { err: r.err || null, count: r.items.length, first: (r.items[0] || {}).title || null }; }
  const runs = [
    ['googleNews', () => googleNews(query)],
    ['wikipedia', () => wikiSummary(query)],
    ['ddg', () => ddgInstant(query)],
    ['bingRss', () => bingRss(query)],
    ['reddit', () => redditSearch(query)],
    ['stack', () => stackSearch(query)]
  ];
  const res = await Promise.all(runs.map(([n, f]) => srcTry(n, f)));
  for (const r of res) out[r.name] = r;
  return out;
}

function decodeBing(href) {
  try {
    const u = new URL(href.replace(/&amp;/g, '&'));
    const p = u.searchParams.get('u');
    if (p && p.startsWith('a1')) {
      const b = p.slice(2).replace(/-/g, '+').replace(/_/g, '/');
      return atob(b + '='.repeat((4 - (b.length % 4)) % 4));
    }
    return href;
  } catch (e) { return href; }
}

function stripTags(s) {
  return String(s).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}

async function generateImage(env, prompt) {
  for (const model of ['@cf/black-forest-labs/flux-1-schnell', '@cf/stabilityai/stable-diffusion-xl-base-1.0']) {
    try {
      const out = await env.AI.run(model, { prompt, steps: 4 });
      if (out && out.image) {
        const b64 = typeof out.image === 'string' ? out.image : b64encode(out.image);
        return { bytes: b64decode(b64), mime: 'image/jpeg' };
      }
    } catch (e) {}
  }
  return null;
}


// Pulls a playable video out of a social page so the model can actually watch it.
async function fetchSocialVideo(url) {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
  const out = { ok: false, bytes: null, mime: '', title: '', text: '', reason: '' };

  // a direct media URL needs no page parsing at all
  if (/\.(mp4|mov|webm|m4v)(\?|$)/i.test(url)) {
    try {
      const v = await fetch(url, { headers: { 'user-agent': UA } });
      if (!v.ok) { out.reason = 'direct fetch ' + v.status; return out; }
      const buf = await v.arrayBuffer();
      if (buf.byteLength > 15 * 1024 * 1024) { out.reason = 'video too large: ' + buf.byteLength; return out; }
      out.bytes = buf; out.mime = (v.headers.get('content-type') || 'video/mp4').split(';')[0]; out.ok = true;
      return out;
    } catch (e) { out.reason = 'direct fetch failed: ' + String(e && e.message || e); return out; }
  }

  let html = '';
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'ar,en;q=0.8' }, redirect: 'follow' });
    out.status = r.status;
    html = await r.text();
  } catch (e) { out.reason = 'fetch failed: ' + String(e && e.message || e); return out; }
  const grab = re => { const m = html.match(re); return m ? m[1].replace(/&amp;/g, '&').replace(/\\u002F/g, '/').replace(/\\\//g, '/') : ''; };
  out.title = grab(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i) || grab(/<title[^>]*>([^<]+)<\/title>/i);
  out.text = grab(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i);
  let src = grab(/<meta[^>]+property="og:video:secure_url"[^>]+content="([^"]+)"/i)
    || grab(/<meta[^>]+property="og:video"[^>]+content="([^"]+)"/i)
    || grab(/"playAddr":"([^"]+)"/)
    || grab(/"contentUrl":"([^"]+)"/)
    || grab(/"video_url":"([^"]+)"/)
    || grab(/"downloadAddr":"([^"]+)"/);
  if (!src && /tiktok\.com/.test(url)) {
    const idm = url.match(/\/video\/(\d+)/);
    if (idm) {
      try {
        const e = await fetch('https://www.tiktok.com/embed/v2/' + idm[1], { headers: { 'user-agent': UA, 'referer': 'https://www.tiktok.com/' } });
        const eh = await e.text();
        const m2 = eh.match(/"playAddr":"([^"]+)"/) || eh.match(/src="([^"]+\.mp4[^"]*)"/);
        if (m2) src = m2[1].replace(/&amp;/g, '&').replace(/\\u002F/g, '/').replace(/\\\//g, '/');
        if (!out.title) out.title = (eh.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] || '';
      } catch (e2) {}
    }
  }
  if (!src) { out.reason = 'no video url in page (status ' + out.status + ')'; return out; }
  try {
    const v = await fetch(src, { headers: { 'user-agent': UA, 'referer': url } });
    if (!v.ok) { out.reason = 'video fetch ' + v.status; return out; }
    const buf = await v.arrayBuffer();
    if (buf.byteLength > 15 * 1024 * 1024) { out.reason = 'video too large: ' + buf.byteLength; return out; }
    out.bytes = buf;
    out.mime = (v.headers.get('content-type') || 'video/mp4').split(';')[0];
    out.ok = true;
    return out;
  } catch (e) { out.reason = 'video download failed: ' + String(e && e.message || e); return out; }
}

async function watchVideo(url, env, userText) {
  const isYT = /youtu\.?be/.test(url);
  if (isYT) {
    const yt = await youtubeInfo(url, env, userText);
    return { platform: 'youtube', ok: !!yt.summary, summary: yt.summary, title: yt.title, reason: yt.summary ? '' : 'youtube summary failed' };
  }
  const v = await fetchSocialVideo(url);
  if (!v.ok) return { platform: 'social', ok: false, summary: '', title: v.title, reason: v.reason };
  if (!env.GEMINI_KEY) return { platform: 'social', ok: false, summary: '', title: v.title, reason: 'no gemini key' };
  try {
    const out = await gemini(env, [{
      role: 'user',
      parts: [
        { inline_data: { mime_type: v.mime, data: b64encode(v.bytes) } },
        { text: 'اتفرج على الفيديو ده ولخّصه بالمصري في نقاط قصيرة، وقول رأيك فيه لو طلب منك. طلب المستخدم: ' + (userText || 'لخص الفيديو') }
      ]
    }], 'أنت سند من ASG، بتتكلم مصري طبيعي ومختصر.', false, { thinking: 1024 });
    return { platform: 'social', ok: !!out, summary: out, title: v.title, reason: out ? '' : 'empty model answer' };
  } catch (e) {
    return { platform: 'social', ok: false, summary: '', title: v.title, reason: 'gemini error: ' + String(e && e.message || e) };
  }
}


async function youtubeSearch(query, limit) {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
  const url = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query) + '&hl=ar&gl=EG';
  const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'ar,en;q=0.8' } });
  if (!r.ok) return { error: 'http ' + r.status, results: [] };
  const html = await r.text();
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m) return { error: 'no data', results: [] };
  let data;
  try { data = JSON.parse(m[1]); } catch (e) { return { error: 'parse', results: [] }; }
  const out = [];
  const seen = new Set();
  const want = limit || 5;
  (function walk(node) {
    if (!node || typeof node !== 'object' || out.length >= want) return;
    const v = node.videoRenderer;
    if (v && v.videoId && !seen.has(v.videoId)) {
      seen.add(v.videoId);
      out.push({
        id: v.videoId,
        title: ((((v.title || {}).runs) || [])[0] || {}).text || '',
        channel: ((((v.ownerText || {}).runs) || [])[0] || {}).text || '',
        dur: (v.lengthText || {}).simpleText || '',
        url: 'https://www.youtube.com/watch?v=' + v.videoId
      });
      return;
    }
    for (const k of Object.keys(node)) walk(node[k]);
  })(data);
  return { results: out };
}

async function ytTranscript(id) {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const tries = [];
  const clean = (t) => stripTags(String(t || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

  // 1) youtube watch page -> captionTracks -> timedtext
  try {
    const r = await fetchT('https://www.youtube.com/watch?v=' + id + '&hl=ar&bpctr=9999999999', { headers: { 'user-agent': UA, 'accept-language': 'ar,en;q=0.9' } }, 12000);
    if (!r.ok) tries.push('watch http ' + r.status);
    else {
      const html = await r.text();
      const m = html.match(/"captionTracks":(\[[\s\S]*?\])/);
      if (!m) tries.push('no captionTracks');
      else {
        let tracks = [];
        try { tracks = JSON.parse(m[1].replace(/\\u0026/g, '&')); } catch (e) { tries.push('tracks parse'); }
        const pick = tracks.find(t => /^ar/.test(t.languageCode || '')) || tracks.find(t => /^en/.test(t.languageCode || '')) || tracks[0];
        if (pick && pick.baseUrl) {
          const url = pick.baseUrl.replace(/\\u0026/g, '&');
          const jr = await fetchT(url + '&fmt=json3', { headers: { 'user-agent': UA } }, 12000);
          if (jr.ok) {
            const j = await jr.json().catch(() => null);
            if (j && j.events) {
              const txt = j.events.map(ev => (ev.segs || []).map(x => x.utf8 || '').join('')).join(' ').replace(/\s+/g, ' ').trim();
              if (txt.length > 200) return { text: txt, lang: pick.languageCode || '', via: 'youtube' };
            }
          }
          const xr = await fetchT(url, { headers: { 'user-agent': UA } }, 12000);
          const xml = await xr.text();
          const txt = clean(xml);
          if (txt.length > 200) return { text: txt, lang: pick.languageCode || '', via: 'youtube-xml' };
          tries.push('timedtext empty');
        } else tries.push('no baseUrl');
      }
    }
  } catch (e) { tries.push('watch err ' + String(e && e.message || e).slice(0, 40)); }

  // 2) piped instances
  for (const host of ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de', 'https://api.piped.private.coffee']) {
    try {
      const r = await fetchT(host + '/streams/' + id, { headers: { 'user-agent': UA } }, 10000);
      if (!r.ok) { tries.push('piped ' + r.status); continue; }
      const j = await r.json().catch(() => null);
      const subs = (j && j.subtitles) || [];
      const pick = subs.find(x => /^ar/.test(x.code || '')) || subs.find(x => /^en/.test(x.code || '')) || subs[0];
      if (!pick || !pick.url) { tries.push('piped no subs'); continue; }
      const cr = await fetchT(pick.url, { headers: { 'user-agent': UA } }, 12000);
      const txt = clean(await cr.text());
      if (txt.length > 200) return { text: txt, lang: pick.code || '', via: 'piped' };
      tries.push('piped empty');
    } catch (e) { tries.push('piped err'); }
  }

  // 3) invidious captions
  for (const host of ['https://inv.nadeko.net', 'https://invidious.nerdvpn.de', 'https://yewtu.be']) {
    try {
      const lr = await fetchT(host + '/api/v1/captions/' + id, { headers: { 'user-agent': UA } }, 10000);
      if (!lr.ok) { tries.push('inv ' + lr.status); continue; }
      const lj = await lr.json().catch(() => null);
      const caps = (lj && lj.captions) || [];
      const pick = caps.find(x => /^ar/.test(x.language_code || '')) || caps.find(x => /^en/.test(x.language_code || '')) || caps[0];
      if (!pick || !pick.url) { tries.push('inv no caps'); continue; }
      const url = pick.url.startsWith('http') ? pick.url : host + pick.url;
      const cr = await fetchT(url, { headers: { 'user-agent': UA } }, 12000);
      const txt = clean(await cr.text());
      if (txt.length > 200) return { text: txt, lang: pick.language_code || '', via: 'invidious' };
      tries.push('inv empty');
    } catch (e) { tries.push('inv err'); }
  }

  // 4) youtubetranscript.com
  try {
    const r = await fetchT('https://youtubetranscript.com/?server_vid2=' + id, { headers: { 'user-agent': UA } }, 12000);
    const txt = clean(await r.text());
    if (txt.length > 200) return { text: txt, lang: '', via: 'ytt' };
    tries.push('ytt empty');
  } catch (e) { tries.push('ytt err'); }

  return { text: '', error: tries.join(' | ').slice(0, 200) };
}

function stripPreamble(text) {
  let t = String(text || '').trim();
  for (let i = 0; i < 3; i++) {
    const m = t.match(/^(أهلاً[^\n]{0,80}|اهلا[^\n]{0,80}|مرحباً[^\n]{0,80}|أنا سند[^\n]{0,80})\n+/);
    if (!m) break;
    t = t.slice(m[0].length).trim();
  }
  return t;
}

function learnIntent(t) {
  const s = String(t || '');
  return /(اتعلم|أتعلم|اتعلمه|أتعلمه|اتعلمي|علمني|علّمني|اتعلم من|راجع|راجعه|راجعلي|ذاكر|ذاكره|فهمني|اشرحلي|شرحلي|درّس|احفظه|احفظلي|خد اللينك|اتعلمهولي|لخصلي الفيديو)/i.test(s);
}

async function youtubeInfo(input, env, userText) {
  const idm = String(input).match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
  const id = idm ? idm[1] : (String(input).trim().length === 11 ? String(input).trim() : '');
  const watch = 'https://www.youtube.com/watch?v=' + id;
  let title = '';
  try {
    const o = await fetch('https://www.youtube.com/oembed?url=' + encodeURIComponent(watch) + '&format=json');
    if (o.ok) { const j = await o.json(); title = (j.title || '') + ' — ' + (j.author_name || ''); }
  } catch (e) {}
  if (id) {
    let verr = '';
    try {
      const vout = await gemini(env, [{ role: 'user', parts: [
        { file_data: { file_uri: watch } },
        { text: 'شوف الفيديو ده واسمع اللي فيه.\n\nطلب المستخدم: ' + (userText || 'اتعلم من الفيديو ده') + '\n\nاكتب بالمصري وابدأ مباشرة بالمحتوى من غير أي مقدمة تعريفية عن نفسك. اكتب: (1) الفيديو بيشرح إيه بالظبط واسم الموضوع، (2) الخطوات والتفاصيل التقنية اللي فيه بالترتيب، (3) أي كود أو أرقام أو أدوات اتقالت، (4) أهم ٥ حاجات اتعلمتها منه.\nقواعد صارمة: متقولش إنك شفت الفيديو كله أو سمعت كل ثانية فيه — قول اللي فهمته منه بس. متخترعش أي حاجة مش في الفيديو، ولو حاجة مش واضحة قول إنها مش واضحة.' }
      ] }], 'أنت سند من ASG، مساعد مصري دقيق. بتوصف بس اللي شافه وسمعه فعلاً في الفيديو.', false, { noCool: true, thinking: 0, budget: 26000, timeout: 20000, why: 'ytwatch' });
      if (vout && vout.length > 120) return { title, summary: vout, source: 'video' };
      verr = 'video_short:' + ((vout || '').length);
    } catch (e) { verr = 'video_err:' + String((e && e.message) || e).slice(0, 100); }
    const tr = await ytTranscript(id);
    if (tr.text && tr.text.length > 300) {
      const whole = tr.text.slice(0, 60000);
      try {
        const out = await gemini(env, [{ role: 'user', parts: [{ text: 'ده نص الفيديو كامل (تفريغ صوتي، ' + tr.text.length + ' حرف):\n\n' + whole + '\n\nطلب المستخدم: ' + (userText || 'ملخص') + '\n\nاكتب بالمصري: ملخص وافي لكل اللي اتقال في الفيديو من أوله لآخره، وأهم النقاط والخطوات العملية، وأي كود أو أرقام مهمة. متقولش إنه جزء من الفيديو، ده النص الكامل.' }] }], 'أنت مساعد مصري دقيق ومختصر.', false, { model: env.FAST_MODEL || 'gemini-3.1-flash-lite', thinking: 0, budget: 60000, timeout: 55000, why: 'youtube' });
        if (out) return { title, summary: out, source: 'transcript', chars: tr.text.length };
      } catch (e) {}
    }
  }
  return { title, summary: '', reason: 'no_transcript | ' + verr };
}


// ---------- docx (store-only zip) ----------
let CRC_TABLE = null;
function crc32(u8) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); CRC_TABLE[n] = c >>> 0; }
  }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function zipStore(files) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = f.data;
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0, true);
    lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
    ch.setUint16(8, 0, true); ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, name.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true);
    ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  }
  let cdSize = 0;
  for (const c of central) cdSize += c.length;
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  let total = 0;
  for (const a of all) total += a.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const a of all) { out.set(a, pos); pos += a.length; }
  return out;
}

function docxBytes(title, content) {
  const esc = x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const para = (text, opts) => {
    const o = opts || {};
    const sz = o.big ? 36 : 26;
    const bold = o.big ? '<w:b/>' : '';
    return '<w:p><w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:rtl/><w:sz w:val="' + sz + '"/>' + bold + '</w:rPr><w:t xml:space="preserve">' + esc(text) + '</w:t></w:r></w:p>';
  };
  const body = [para(title || 'مستند', { big: true }), para('من سند — ASG')]
    .concat(String(content || '').split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => para(l)))
    .join('');
  const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '<w:sectPr><w:bidi/></w:sectPr></w:body></w:document>';
  const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  const enc = new TextEncoder();
  return zipStore([
    { name: '[Content_Types].xml', data: enc.encode(ct) },
    { name: '_rels/.rels', data: enc.encode(rels) },
    { name: 'word/document.xml', data: enc.encode(doc) }
  ]);
}

async function sendPdf(env, to, title, content) {
  const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())).replace(/-/g, '').slice(0, 20);
  if (!env.BOT_KV) return false;
  await env.BOT_KV.put('doc:' + id, docHtml(title, content), { expirationTtl: 3600 });
  const pageUrl = `${env.PUBLIC_URL}/doc/${id}`;
  const name = (title || 'savanot').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 40) || 'savanot';
  try {
    const r = await fetch('https://api.microlink.io/?pdf&meta=false&url=' + encodeURIComponent(pageUrl));
    if (r.ok) {
      const j = await r.json();
      const pdfUrl = j && j.data && j.data.pdf && j.data.pdf.url;
      if (pdfUrl) {
        const f = await fetch(pdfUrl);
        if (f.ok) {
          const bytes = await f.arrayBuffer();
          const mediaId = await uploadMedia(env, bytes, 'application/pdf', 'doc');
          if (mediaId) { await sendDocument(env, to, mediaId, name + '.pdf', title || ''); await logSend(env, { kind: 'doc', path: 'pdf' }); return true; }
        }
      }
    }
  } catch (e) {}
  // fallback: deliver a real Word document (Arabic-safe, opens anywhere)
  try {
    const bytes = docxBytes(title, content);
    const did = await uploadMedia(env, bytes.buffer, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'doc');
    if (did) { await sendDocument(env, to, did, name + '.docx', (title || '') + ' — ملف Word'); await logSend(env, { kind: 'doc', path: 'docx' }); return true; }
  } catch (e) {}
  const enc = new TextEncoder().encode(String(title || '') + '\n\n' + String(content || ''));
  const tid = await uploadMedia(env, enc.buffer, 'text/plain', 'doc');
  if (tid) { await sendDocument(env, to, tid, name + '.txt', (title || '') + ' — نسخة نصية'); await logSend(env, { kind: 'doc', path: 'txt' }); return true; }
  return false;
}

function docHtml(title, content) {
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const paras = String(content || '').split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => '<p>' + esc(l) + '</p>').join('\n');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title || '')}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap" rel="stylesheet">
<style>body{font-family:'Cairo',sans-serif;padding:48px 56px;color:#111;line-height:1.9;font-size:15px}
h1{font-size:24px;margin:0 0 8px;color:#7a1f2b}.meta{color:#888;font-size:12px;margin-bottom:28px;border-bottom:1px solid #eee;padding-bottom:14px}p{margin:0 0 12px}</style></head>
<body><h1>${esc(title || '')}</h1><div class="meta">من سند — ASG</div>${paras}</body></html>`;
}

async function docPage(url, env) {
  const id = url.pathname.split('/').pop();
  if (!env.BOT_KV) return new Response('not found', { status: 404 });
  const html = await env.BOT_KV.get('doc:' + id);
  if (!html) return new Response('not found', { status: 404 });
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

// ---------- memory (per user) ----------

async function getProfile(env, from, contacts) {
  let p = null;
  if (env.BOT_KV) {
    try { const raw = await env.BOT_KV.get('user:' + from); if (raw) p = JSON.parse(raw); } catch (e) {}
  }
  if (!p) p = { number: from, name: '', facts: [] };
  if (!p.name) {
    const c = (contacts || []).find(x => String(x.wa_id) === from);
    if (c && c.profile && c.profile.name) { p.name = c.profile.name; if (env.BOT_KV) await env.BOT_KV.put('user:' + from, JSON.stringify(p)); }
  }
  return p;
}


// ---------- learned rules and learned material (per user) ----------
// ---------- permanent memory: rules + learning library ----------
const AR_STOP = new Set(['من','في','علي','عن','ان','إن','انا','انت','هو','هي','ده','دي','ايه','إيه','او','أو','لو','ما','مش','كل','بعد','قبل','مع','يا','بس','كان','يكون','الي','إلى','علي','اللي','واحد','حاجه','حاجة','عشان','علشان','بقي','بقى','كده','كدا','ازاي','إزاي','امتي','إمتى','فين','ليه','قال','بتاع','بتاعة']);

function normAr(t) {
  return String(t || '').toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/[ىي]/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function tokens(t) {
  return normAr(t).split(' ').filter(w => w.length >= 3 && !AR_STOP.has(w));
}

function overlapScore(qt, hayTokens) {
  let s = 0;
  for (const w of qt) {
    if (hayTokens.indexOf(w) >= 0) s += 3;
    else if (hayTokens.some(h => h.length > 3 && w.length > 3 && (h.startsWith(w) || w.startsWith(h)))) s += 1;
  }
  return s;
}

async function getRules(env, phone) {
  let rules = [];
  try { const raw = await env.BOT_KV.get('rules:' + phone); rules = raw ? JSON.parse(raw) : []; } catch (e) { return []; }
  if (!Array.isArray(rules) || rules.length < 2) return rules || [];
  // collapse near-duplicates and contradictions, keeping the newest wording
  const kept = [];
  for (const r of rules) {
    const rt = tokens(r.text || '');
    let merged = false;
    for (let i = 0; i < kept.length; i++) {
      const kt = tokens(kept[i].text || '');
      if (!rt.length || !kt.length) continue;
      const shared = rt.filter(w => kt.indexOf(w) >= 0).length;
      const ratio = shared / Math.min(rt.length, kt.length);
      if (ratio >= 0.6) { kept[i] = r; merged = true; break; }
    }
    if (!merged) kept.push(r);
  }
  if (kept.length !== rules.length) {
    try { await env.BOT_KV.put('rules:' + phone, JSON.stringify(kept)); } catch (e) {}
  }
  return kept;
}

// permanent: never truncated. a correction of an existing rule replaces it instead of adding a contradiction.
async function addRule(env, phone, text) {
  const clean = String(text || '').trim().slice(0, 400);
  if (!clean) return null;
  const rules = await getRules(env, phone);
  const nt = tokens(clean);
  for (let i = 0; i < rules.length; i++) {
    const rt = tokens(rules[i].text || '');
    if (!rt.length || !nt.length) continue;
    const shared = nt.filter(w => rt.indexOf(w) >= 0).length;
    const ratio = shared / Math.min(nt.length, rt.length);
    if (ratio >= 0.5) {
      const old = rules[i].text;
      if (normAr(old) === normAr(clean)) return null;
      rules[i] = { text: clean, at: new Date().toISOString(), updatedFrom: old.slice(0, 200) };
      await env.BOT_KV.put('rules:' + phone, JSON.stringify(rules));
      return { replaced: old.slice(0, 160), text: clean };
    }
  }
  rules.push({ text: clean, at: new Date().toISOString() });
  await env.BOT_KV.put('rules:' + phone, JSON.stringify(rules));
  return { text: clean };
}

async function getDocIndex(env, phone) {
  try {
    const raw = await env.BOT_KV.get('didx:' + phone);
    if (raw) return JSON.parse(raw);
    // one-time migration from the old capped array (docs:<phone>)
    const old = await env.BOT_KV.get('docs:' + phone);
    if (old) {
      const arr = JSON.parse(old);
      if (Array.isArray(arr) && arr.length) {
        const idx = [];
        for (const d of arr) {
          const rec = await addDoc(env, phone, d);
          idx.push({ id: rec.id, title: String(d.title || '').slice(0, 160), tags: String(d.tags || '').slice(0, 240), at: d.at || new Date().toISOString() });
        }
        await env.BOT_KV.put('didx:' + phone, JSON.stringify(idx));
        return idx;
      }
    }
    return [];
  } catch (e) { return []; }
}

// permanent: one KV key per entry, index kept as metadata only, nothing deleted
async function addDoc(env, phone, doc) {
  const id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const rec = Object.assign({ id }, doc);
  await env.BOT_KV.put('doc:' + phone + ':' + id, JSON.stringify(rec));
  const idx = await getDocIndex(env, phone);
  idx.push({ id, title: String(doc.title || '').slice(0, 160), tags: String(doc.tags || '').slice(0, 240), at: doc.at || new Date().toISOString() });
  await env.BOT_KV.put('didx:' + phone, JSON.stringify(idx));
  return rec;
}

async function getDocs(env, phone) {
  return await getDocIndex(env, phone);
}

// retrieval over the whole library: keyword score on title+tags, then load only the winners
async function pickDocs(env, phone, text, k) {
  const idx = await getDocIndex(env, phone);
  if (!idx.length) return [];
  const qt = tokens(text);
  if (!qt.length) return [];
  const scored = [];
  for (const e of idx) {
    const hay = tokens((e.title || '') + ' ' + (e.tags || ''));
    const sc = overlapScore(qt, hay);
    if (sc > 0) scored.push({ id: e.id, sc, at: e.at || '' });
  }
  scored.sort((a, b) => (b.sc - a.sc) || (String(b.at).localeCompare(String(a.at))));
  const top = scored.slice(0, Math.max(3, k || 3));
  const out = [];
  for (const t of top) {
    const raw = await env.BOT_KV.get('doc:' + phone + ':' + t.id);
    if (!raw) continue;
    try { out.push(JSON.parse(raw)); } catch (e) {}
  }
  return out;
}

async function addFact(env, from, fact) {
  if (!env.BOT_KV || !fact) return;
  try {
    const p = await getProfile(env, from);
    p.facts = (p.facts || []).concat(String(fact).slice(0, 200)).slice(-30);
    await env.BOT_KV.put('user:' + from, JSON.stringify(p));
    try { await libAdd(env, from, 'fact', String(fact).slice(0, 300)); } catch (e) {}
  } catch (e) {}
}

async function getHistory(env, from) {
  if (env && env.BOT_DB) {
    try {
      const st = await d1Get(env, 'st:' + from);
      if (st) { const d = JSON.parse(st); if (d && d.hist) return d.hist; }
    } catch (e) {}
  }
  if (!env.BOT_KV) return [];
  try { const raw = await env.BOT_KV.get('hist:' + from); return raw ? JSON.parse(raw) : []; } catch (e) { return []; }
}

async function logTail(env, n) {
  let L = null;
  try { if (env.BOT_DB) { const r = await d1Get(env, 'logs'); L = r ? JSON.parse(r) : null; } } catch (e) {}
  if (!L) { try { const r = await env.BOT_KV.get('logs'); L = r ? JSON.parse(r) : null; } catch (e) {} }
  L = L || { sends: [], events: [] };
  return { sends: (L.sends || []).slice(-(n || 12)), events: (L.events || []).slice(-6) };
}

async function remember(env, from, userText, answer) {
  if (!env.BOT_KV) return;
  try {
    const h = await getHistory(env, from);
    h.push({ role: 'user', text: String(userText || '').slice(0, 800) });
    h.push({ role: 'assistant', text: String(answer || '').slice(0, 800) });
    await env.BOT_KV.put('hist:' + from, JSON.stringify(h.slice(-16)));
  } catch (e) {}
}

// ---------- reminders ----------


function arDigits(str) {
  return String(str || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

// Understands Arabic relative times like "بعد دقيقتين", "بعد نص ساعة", "بعد ٣ ساعات".
function parseArabicWhen(text) {
  const t = arDigits(String(text || '')).replace(/[إأآ]/g, 'ا');
  const now = Date.now();
  const num = w => {
    if (!w) return NaN;
    if (/^\d+$/.test(w)) return parseInt(w, 10);
    const words = { 'دقيقة': 1, 'دقيقه': 1, 'دقيقتين': 2, 'دقايق': 3, 'دقائق': 3, 'ربع': 15, 'نص': 30, 'ساعة': 60, 'ساعه': 60, 'ساعتين': 120, 'ساعات': 60, 'يوم': 1440, 'يومين': 2880, 'ايام': 1440, 'اسبوع': 10080, 'شهر': 43200 };
    for (const k of Object.keys(words)) if (w.includes(k)) return words[k];
    return NaN;
  };
  let m = t.match(/بعد\s+(?:\d+\s+)?(دقيق\w*|دقايق|دقائق|ربع\s*ساعة|نص\s*ساعة|ساع\w*|يوم\w*|ايام|اسبوع|شهر)/);
  if (m) {
    const digits = t.match(/بعد\s+(\d+)/);
    const unit = m[1];
    let minutes;
    if (/دقيق|دقايق|دقائق/.test(unit)) minutes = digits ? parseInt(digits[1], 10) : (num(unit) || 1);
    else if (/ساع/.test(unit)) minutes = (digits ? parseInt(digits[1], 10) : 1) * (num(unit) >= 120 ? 2 : 60);
    else if (/يوم|ايام/.test(unit)) minutes = (digits ? parseInt(digits[1], 10) : 1) * 1440;
    else if (/اسبوع/.test(unit)) minutes = 10080;
    else if (/شهر/.test(unit)) minutes = 43200;
    if (minutes) return now + minutes * 60000;
  }
  return NaN;
}

function resolveWhen(input, userText) {
  const direct = Date.parse(input);
  if (!isNaN(direct)) return direct;
  const a = parseArabicWhen(input);
  if (!isNaN(a)) return a;
  const b = parseArabicWhen(userText);
  if (!isNaN(b)) return b;
  return NaN;
}

const WA_WINDOW_MS = 24 * 3600 * 1000;

// WhatsApp only allows a free-form message inside 24h of the user's last message.
// Anything due later can be refused, so say it at creation time instead of promising.
function windowWarning(whenMs) {
  const w = Number(whenMs);
  if (!w || !isFinite(w)) return '';
  if (w - Date.now() <= WA_WINDOW_MS) return '';
  return '\n\nملاحظة مهمة: الميعاد ده بعد أكتر من ٢٤ ساعة من دلوقتي. واتساب مش بيسمحلي أبعتلك رسالة حرة إلا لو إنت بعتلي خلال الـ٢٤ ساعة اللي قبله، فلو عدّى يوم كامل من غير ما تكلمني الرسالة هتترفض وهتلاقيها مستنية هنا أول ما تبعتلي.';
}

async function noteDeliveryFail(env, phone, text, reason) {
  if (!env || !env.BOT_KV) return;
  try {
    const raw = await env.BOT_KV.get('dfail:' + phone);
    const arr = raw ? JSON.parse(raw) : [];
    arr.push({ at: new Date().toISOString(), text: String(text || '').slice(0, 160), reason: String(reason || '').slice(0, 90) });
    await env.BOT_KV.put('dfail:' + phone, JSON.stringify(arr.slice(-5)), { expirationTtl: 60 * 60 * 24 * 14 });
  } catch (e) {}
}

async function takeDeliveryFails(env, phone) {
  if (!env || !env.BOT_KV) return [];
  try {
    const raw = await env.BOT_KV.get('dfail:' + phone);
    if (!raw) return [];
    await env.BOT_KV.delete('dfail:' + phone);
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}

async function addReminder(env, to, when, text) {
  if (!env.BOT_KV) return;
  const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())).slice(0, 12);
  await env.BOT_KV.put('rem:' + id, JSON.stringify({ id, to, at: when, text }), { expirationTtl: 60 * 60 * 24 * 400 });
}

async function runNudges(env) {
  if (!env.BOT_KV) return 0;
  let sent = 0;
  try {
    const list = { keys: (await listKeys(env, 'nudge:', 50)).map(name => ({ name })) };
    const now = Date.now();
    for (const k of (list.keys || [])) {
      const raw = await env.BOT_KV.get(k.name);
      if (!raw) continue;
      let n;
      try { n = JSON.parse(raw); } catch (e) { continue; }
      if (!n || !n.nextAt || now < n.nextAt) continue;
      if ((n.count || 0) >= 6) { await env.BOT_KV.delete(k.name); continue; }
      const to = k.name.slice('nudge:'.length);
      const msg = n.count === 0
        ? 'يا صاحبي، فاكر اللي كنا بنتكلم فيه؟ ' + String(n.text || '').slice(0, 200)
        : 'لسه مستني ردك بخصوص: ' + String(n.text || '').slice(0, 160);
      const res = await sendText(env, to, msg);
      if (res && res.error) {
        // window closed or blocked: stop nudging instead of hammering
        await env.BOT_KV.delete(k.name);
        await logSend(env, { kind: 'nudge_stopped', to, error: res.error && res.error.code });
        continue;
      }
      n.count = (n.count || 0) + 1;
      n.nextAt = now + (45 + Math.floor(Math.random() * 15)) * 60000;
      if (n.count >= 6) await env.BOT_KV.delete(k.name);
      else await env.BOT_KV.put(k.name, JSON.stringify(n), { expirationTtl: 60 * 60 * 24 * 3 });
      sent++;
    }
  } catch (e) {}
  return sent;
}

// ---------- page watchers ----------
function wHash(str) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  const t = String(str || '');
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    h1 = ((h1 ^ c) * 16777619) >>> 0;
    h2 = ((h2 + c * 31) ^ (h1 >>> 7)) >>> 0;
  }
  return h1.toString(16) + h2.toString(16);
}

async function watchList(env, phone) {
  try { const raw = await env.BOT_KV.get('wl:' + phone); return raw ? JSON.parse(raw) : []; } catch (e) { return []; }
}

async function addWatch(env, phone, url, label, every) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//.test(u)) return null;
  const id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const everyMin = Math.max(5, Math.min(1440, parseInt(every || '15', 10) || 15));
  const rec = { id, phone: String(phone), url: u, label: String(label || u).slice(0, 120), every: everyMin, lastHash: '', lastAt: 0, created: Date.now(), checks: 0, lastChange: 0 };
  await env.BOT_KV.put('w:' + id, JSON.stringify(rec));
  const list = await watchList(env, phone);
  list.push(id);
  await env.BOT_KV.put('wl:' + phone, JSON.stringify(list));
  return rec;
}

async function checkWatch(env, id, force) {
  const raw = await env.BOT_KV.get('w:' + id);
  if (!raw) return { ok: false, error: 'gone' };
  let rec;
  try { rec = JSON.parse(raw); } catch (e) { return { ok: false, error: 'bad' }; }
  const now = Date.now();
  if (!force && now - (rec.lastAt || 0) < rec.every * 60000) return { ok: true, skipped: true };
  let text = '';
  try {
    const r = await fetchT(rec.url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; SavanotWatch/1.0)', 'accept-language': 'ar,en;q=0.9' } }, 20000);
    if (!r.ok) {
      rec.lastAt = now; rec.lastError = 'http ' + r.status;
      await env.BOT_KV.put('w:' + id, JSON.stringify(rec));
      return { ok: false, error: 'http ' + r.status };
    }
    const html = await r.text();
    text = stripTags(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')).replace(/\s+/g, ' ').trim().slice(0, 20000);
  } catch (e) {
    rec.lastAt = now; rec.lastError = String(e && e.message || e).slice(0, 80);
    await env.BOT_KV.put('w:' + id, JSON.stringify(rec));
    return { ok: false, error: rec.lastError };
  }
  const h = wHash(text);
  const first = !rec.lastHash;
  const changed = !first && h !== rec.lastHash;
  rec.lastAt = now; rec.checks = (rec.checks || 0) + 1;
  if (first) { rec.lastHash = h; rec.lastText = text.slice(0, 400); }
  if (changed) {
    rec.prevHash = rec.lastHash;
    rec.lastHash = h;
    rec.lastChange = now;
    rec.lastText = text.slice(0, 400);
  }
  rec.lastError = null;
  await env.BOT_KV.put('w:' + id, JSON.stringify(rec));
  if (!changed) return { ok: true, changed: false, first, checks: rec.checks };
  if (now - (rec.notifiedAt || 0) < 30 * 60000) return { ok: true, changed: true, throttled: true };
  rec.notifiedAt = now;
  await env.BOT_KV.put('w:' + id, JSON.stringify(rec));
  const msg = 'الصفحة اللي بتتابعها اتغيرت 👀\n' + rec.label + '\n' + rec.url + '\n\nابعت "شوف التغيير" وأنا أقولك الجديد.';
  let sent = false;
  try {
    const r = await sendText(env, rec.phone, msg);
    sent = !!(r && r.messages);
    if (!sent && r && r.error) await logSend(env, { kind: 'watch_send_fail', code: (r.error.error && r.error.error.code) || null });
  } catch (e) {}
  if (!sent) await env.BOT_KV.put('pending:' + rec.phone, msg, { expirationTtl: 86400 });
  await logSend(env, { kind: 'watch_changed', id, url: rec.url.slice(0, 100), sent: !!sent });
  return { ok: true, changed: true, sent: !!sent };
}

async function enqueueJob(env, phone, kind, url, prompt) {
  const id = 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const rec = { id, phone: String(phone), kind, url: String(url).slice(0, 400), prompt: String(prompt || '').slice(0, 300), at: Date.now(), tries: 0 };
  await env.BOT_KV.put('jobq:' + id, JSON.stringify(rec), { expirationTtl: 86400 });
  try {
    let idx = [];
    try { idx = JSON.parse((await env.BOT_KV.get('jobidx')) || '[]') || []; } catch (e) { idx = []; }
    if (!idx.includes(id)) idx.push(id);
    await env.BOT_KV.put('jobidx', JSON.stringify(idx.slice(-10)));
  } catch (e) {}
  return rec;
}

async function runJobs(env, budgetMs, onlyId) {
  const started = Date.now();
  let done = 0;
  try {
    let idxIds = [];
    if (onlyId) idxIds = [String(onlyId)];
    else { try { idxIds = JSON.parse((await env.BOT_KV.get('jobidx')) || '[]') || []; } catch (e) { idxIds = []; } }
    for (const jid of idxIds) {
      if (Date.now() - started > (budgetMs || 45000)) break;
      const id = String(jid);
      const raw = await env.BOT_KV.get('jobq:' + id);
      if (!raw) { await logSend(env, { kind: 'job_noread', job: id }); continue; }
      let rec;
      try { rec = JSON.parse(raw); } catch (e) { await env.BOT_KV.delete('jobq:' + id); continue; }
      if (!rec || typeof rec !== 'object' || !rec.url || !rec.phone) { await env.BOT_KV.delete('jobq:' + id); await logSend(env, { kind: 'job_bad', job: id }); continue; }
      rec.tries = (rec.tries || 0) + 1;
      await logSend(env, { kind: 'job_try', job: id, tries: rec.tries });
      const yt = await youtubeInfo(rec.url, env, rec.prompt || 'اتعلم من الفيديو ده');
      await logSend(env, { kind: 'job_miss', job: id, tries: rec.tries, reason: (yt && yt.reason) || '', chars: ((yt && yt.summary) || '').length, via: (yt && yt.source) || '' });
      if (yt && yt.summary && yt.summary.length > 80) {
        await addDoc(env, rec.phone, {
          title: String(yt.title || rec.url).slice(0, 140),
          source: rec.url,
          how: yt.source || 'video',
          summary: String(yt.summary).slice(0, 1500),
          tags: '', points: [], code: '',
          at: new Date().toISOString()
        });
        await sendText(env, rec.phone, 'خلصت الفيديو ✅\n\n' + String(yt.summary).slice(0, 1200) + '\n\nحفظته في مكتبتك، واسألني عنه في أي وقت.');
        await env.BOT_KV.delete('jobq:' + id);
        done++;
        await logSend(env, { kind: 'job_done', job: id, via: yt.source || '', chars: String(yt.summary).length });
      } else if (rec.tries >= 2) {
        await sendText(env, rec.phone, 'حاولت أسمع الفيديو ده مرتين ومقدرتش أوصل لمحتواه كامل، فمش هحكي لك عنه من غير ما أسمعه. ابعتلي النص أو ملف الترجمة وأنا أتعلم منه فعلاً.');
        await env.BOT_KV.delete('jobq:' + id);
        await logSend(env, { kind: 'job_fail', job: id, reason: (yt && yt.reason) || 'no_content' });
      } else {
        await env.BOT_KV.put('jobq:' + id, JSON.stringify(rec), { expirationTtl: 86400 });
      }
    }
  } catch (e) {}
  let pending = 0;
  try {
    let idx2 = [];
    try { idx2 = JSON.parse((await env.BOT_KV.get('jobidx')) || '[]') || []; } catch (e) { idx2 = []; }
    const alive = [];
    for (const jid of idx2) {
      const v = await env.BOT_KV.get('jobq:' + jid);
      if (v) alive.push(jid); else await env.BOT_KV.delete('jobq:' + jid);
    }
    if (alive.length !== idx2.length) await env.BOT_KV.put('jobidx', JSON.stringify(alive));
    pending = alive.length;
  } catch (e) {}
  return { done, pending };
}

async function runWatches(env) {
  let n = 0, changed = 0;
  try {
    const list = { keys: (await listKeys(env, 'w:', 200)).map(name => ({ name })) };
    for (const k of (list.keys || [])) {
      const r = await checkWatch(env, String(k.name).slice(2));
      n++;
      if (r && r.changed) changed++;
    }
  } catch (e) {}
  return { checked: n, changed };
}

async function runDue(env) {
  if (!env.BOT_KV) return 0;
  try { await runWatches(env); } catch (e) {}
  try { await runTasks(env); } catch (e) {}
  try { await runFocus(env); } catch (e) {}
  // the old daily summary is off: the new personal-agent spec has no morning summary
  // try { await runMorning(env); } catch (e) {}
  try { await paSchedulerTick(env); } catch (e) {}
  try {
    // housekeeping only, and D1 is the only place the index can live: no KV op on a quiet tick
    if (env.BOT_DB) {
      const idxRaw = await d1Get(env, 'jobidx');
      if (idxRaw) { await d1Del(env, 'jobidx'); await logSend(env, { kind: 'jobidx_cleared' }); }
    }
  } catch (e) {}
  let sent = 0;
  try {
    const list = { keys: (await listKeys(env, 'rem:', 100)).map(name => ({ name })) };
    const now = Date.now();
    for (const k of (list.keys || [])) {
      const raw = await env.BOT_KV.get(k.name);
      if (!raw) continue;
      let r;
      try { r = JSON.parse(raw); } catch (e) { continue; }
      if (!(r.at <= now)) continue;
      // back off between retries so a blocked reminder is not hammered every minute
      if (r.lastTry && now - r.lastTry < 30 * 60000) continue;
      // claim this reminder briefly so a timer tick and an incoming-message
      // sweep cannot both send the same one
      const lockKey = 'remlock:' + r.id;
      const held = await env.BOT_KV.get(lockKey);
      if (held) continue;
      await env.BOT_KV.put(lockKey, String(now), { expirationTtl: 300 });
      const res = await sendText(env, r.to, '⏰ تذكير: ' + r.text);
      if (res && res.error) {
        // WhatsApp refused it (usually outside the 24h window). Keep the
        // reminder so it goes out on the next open window instead of vanishing.
        r.attempts = (r.attempts || 0) + 1;
        r.lastError = (res.error && (res.error.code || res.error.message)) || 'error';
        r.lastTry = now;
        await noteDeliveryFail(env, r.to, r.text, 'reminder refused by WhatsApp: ' + String(r.lastError));
        if (r.attempts >= 30 || now - r.at > 7 * 86400000) {
          await env.BOT_KV.delete(k.name);
          await logSend(env, { kind: 'reminder_dropped', id: r.id, attempts: r.attempts, lastError: r.lastError });
        } else {
          await env.BOT_KV.put(k.name, JSON.stringify(r), { expirationTtl: 60 * 60 * 24 * 400 });
        }
      } else {
        await env.BOT_KV.delete(k.name);
        sent++;
      }
      await env.BOT_KV.delete(lockKey);
    }
    sent += await runNudges(env);
  } catch (e) {}
  return sent;
}

// ---------- utils ----------

function b64encode(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(bin);
}

function b64decode(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
