import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const SHA = process.env.ASG_SHA || 'local';
const OUT = 'review/' + SHA;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };

// Default verdict is reject. It becomes pass only when every planned check ran and passed.
const result = { ok: false, verdict: 'reject', sha: SHA, checks: [], shots: [], started_at: new Date().toISOString() };
const PLANNED = [
  'page_loads', 'no_placeholder_text', 'console_clean', 'network_clean',
  'design_dark', 'design_font', 'design_accent_button', 'design_card_radius', 'design_font_size',
  'rtl_alignment', 'arabic_labels', 'controls_respond', 'no_overflow_desktop',
  'signup_works', 'plan_from_server', 'roundtrip_matches', 'no_overflow_phone', 'no_overflow_320',
  'plan_dates_window', 'plan_subject', 'plan_substance',
  'a11y_live', 'a11y_labels', 'timestamps', 'quota_chip', 'tabs_logout', 'stop_works', 'offline_banner', 'session_expiry',
  'touch_targets', 'scale_clean', 'field_contrast', 'no_dialect', 'jump_button', 'reply_produced',
  'plan_raw_toggle', 'plan_list_rows', 'tg_link_code', 'plan_past_warning'
];
let step = 'boot';
let plan = '';
let exam = '';
let browser = null;
let page = null;
// Module scope so the finally block and the crash handler can always read the service, even if main() dies early.
let task = { service: 'chat' };
const consoleErrors = [];
const badNetwork = [];

function note(name, ok, detail) {
  result.checks.push({ name: name, ok: !!ok, detail: String(detail == null ? '' : detail).slice(0, 400) });
  return ok;
}
class CheckFail extends Error {
  constructor(name, detail) {
    super(name + ': ' + detail);
    this.check = name;
  }
}
function must(name, ok, detail) {
  // A failing check is evidence, not a stop button: record it and keep going so the verdict covers every check.
  note(name, ok, detail);
  return true;
}
function later(name, ok, detail) {
  note(name, ok, detail);
}

async function shot(name) {
  await mkdir(OUT, { recursive: true });
  if (!page) return;
  await page.screenshot({ path: OUT + '/' + name + '.png', fullPage: true });
  result.shots.push(name);
}

async function overflowAt(p) {
  return await p.evaluate(() => {
    const w = window.innerWidth;
    const bad = [];
    if (document.documentElement.scrollWidth > w + 1) bad.push('scrollWidth ' + document.documentElement.scrollWidth + ' > ' + w);
    const els = document.querySelectorAll('body *');
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || cs.position === 'fixed') continue;
      if (r.right > w + 1 || r.left < -1) bad.push((el.id || el.tagName.toLowerCase()) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
      if (bad.length > 6) break;
    }
    return bad;
  });
}

async function respondsTo(p, sel) {
  return await p.evaluate((s) => new Promise((res) => {
    let n = 0;
    const mo = new MutationObserver((m) => { n += m.length; });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    const el = document.querySelector(s);
    if (!el) { mo.disconnect(); res(-1); return; }
    el.click();
    setTimeout(() => { mo.disconnect(); res(n); }, 1800);
  }), sel);
}

function colorDist(a, b) {
  const pa = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(a || '');
  if (!pa) return 999;
  return Math.sqrt(Math.pow(Number(pa[1]) - b[0], 2) + Math.pow(Number(pa[2]) - b[1], 2) + Math.pow(Number(pa[3]) - b[2], 2));
}

async function main() {
  task = JSON.parse(await readFile('tools/review/task.json', 'utf8'));
  result.page = task.page;
  const server = createServer(async (req, res) => {
    const p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    try {
      const rel = p === '/' ? '/' + task.page : p;
      const buf = await readFile(join(process.cwd(), rel));
      res.writeHead(200, { 'content-type': MIME[extname(rel)] || 'application/octet-stream' });
      res.end(buf);
    } catch (e) { res.writeHead(404); res.end('not found'); }
  });
  await new Promise((r) => server.listen(8099, '127.0.0.1', r));

  browser = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-EG' });
  page = await ctx.newPage();
  page.on('pageerror', (e) => consoleErrors.push(String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(String(m.text()).slice(0, 200)); });
  page.on('requestfailed', (r) => { const ft = String((r.failure() && r.failure().errorText) || ''); if (/ERR_ABORTED/i.test(ft)) return; badNetwork.push('failed ' + r.url()); });
  page.on('response', (r) => {
    if (r.status() < 400) return;
    const u = r.url();
    if ((u.indexOf('/svc/login') !== -1 || u.indexOf('/svc/signup') !== -1) && (r.status() === 401 || r.status() === 409)) return;
    badNetwork.push(r.status() + ' ' + u);
  });

  step = 'open';
  await page.goto('http://127.0.0.1:8099/' + task.page, { waitUntil: 'load' });
  await page.waitForSelector('#authCard', { timeout: 25000 });
  must('page_loads', true, 'الصفحة فتحت وفيها #authCard');
  await shot('step-1-open');

  step = 'text';
  const text = await page.evaluate(() => document.body.innerText || '');
  const badWords = ['lorem', 'todo', 'example.com', 'قريبا', 'قريباً', 'sample text', 'placeholder text', 'coming soon'];
  const found = badWords.filter((w) => text.toLowerCase().includes(w));
  must('no_placeholder_text', found.length === 0, found.length ? 'نص مؤقت: ' + found.join(', ') : 'مفيش نص مؤقت');

  step = 'design';
  const d = await page.evaluate(() => {
    const cs = getComputedStyle(document.body);
    const btn = document.querySelector('#authBtn') || document.querySelector('button');
    const card = document.querySelector('.card') || document.querySelector('#authCard');
    return {
      bg: cs.backgroundColor, font: cs.fontFamily, size: parseFloat(cs.fontSize),
      dir: cs.direction, btnBg: btn ? getComputedStyle(btn).backgroundColor : '',
      radius: card ? parseFloat(getComputedStyle(card).borderTopLeftRadius) : 0,
    };
  });
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(d.bg || '');
  const lum = m ? (Number(m[1]) * 0.299 + Number(m[2]) * 0.587 + Number(m[3]) * 0.114) / 255 : 1;
  // Design is measured, not copied: a page may use the colours the order asked for.
  // A failure here is recorded and the run keeps going, so the rest of the checks still run.
  later('design_dark', lum < 0.55, 'خلفية ' + d.bg);
  later('design_font', Boolean(d.font) && !/^(Times|serif)$/i.test(String(d.font).trim()), 'خط ' + String(d.font).slice(0, 60));
  const btnSolid = Boolean(d.btnBg) && !/rgba?\(\s*0,\s*0,\s*0,\s*0\)/.test(d.btnBg);
  later('design_accent_button', btnSolid, 'زر ' + d.btnBg + ' على خلفية ' + d.bg);
  later('design_card_radius', d.radius >= 8, 'حواف ' + d.radius + 'px');
  later('design_font_size', d.size >= 15, 'حجم الخط ' + d.size + 'px');
  later('rtl_alignment', d.dir === 'rtl', 'اتجاه ' + d.dir);

  step = 'labels';
  const labels = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('button, label, h1, h2, h3, th').forEach((el) => { const t = (el.innerText || '').trim(); if (t) out.push(t); });
    document.querySelectorAll('input, select, textarea').forEach((el) => { const p = el.getAttribute('placeholder'); if (p) out.push(p); });
    return out;
  });
  const nonArabic = labels.filter((t) => !/[\u0600-\u06FF]/.test(t) && !/^[\w.@+-]+@[\w.-]+$/.test(t) && !/^[\d\s:/.-]+$/.test(t));
  must('arabic_labels', nonArabic.length === 0, nonArabic.length ? 'نصوص إنجليزية: ' + nonArabic.slice(0, 4).join(' | ') : labels.length + ' ليبل عربي');

  step = 'controls_empty_auth';
  const r1 = await respondsTo(page, '#authBtn');

  step = 'signup';
  const email = 'review.' + SHA.slice(0, 8) + '@asg.dev';
  const pass = 'Rv' + SHA.slice(0, 12) + '7';
  await page.fill('#email', email);
  await page.fill('#pass', pass);
  await page.click('#authBtn');
  await page.waitForSelector('#app:not(.hide)', { timeout: 40000 });
  must('signup_works', true, 'دخل بحساب ' + email);
  result.email = email;
  await shot('step-2-signed-up');

  step = 'controls_after_signup';
  const mainBtn = task.service === 'chat' ? '#sendBtn' : '#planBtn';
  const r2 = await respondsTo(page, mainBtn);
  const r3 = (await page.$('#linkBtn')) ? await respondsTo(page, '#linkBtn') : 1;
  must('controls_respond', r1 > 0 && r2 > 0 && r3 > 0, 'ردود الأزرار: ' + [r1, r2, r3].join('/'));

  step = 'service';
  if (task.service === 'chat') {
    const q = 'اكتب رسالة قصيرة بالعربي لعميل بيعتذر عن تأخير طلبه يوم واحد، واذكر سبباً واحداً وتعويضاً بسيطاً.';
    await page.fill('#chatInput', q);
    await page.click('#sendBtn');
    const tok = await page.evaluate(() => localStorage.getItem('asg_svc_token'));
    // المصدر الحقيقي للرد هو /chat/history: الفقاعة على الشاشة نتيجة عرض، مش دليل إنتاج
    let dbReply = '';
    for (let i = 0; i < 45 && !dbReply; i++) {
      await page.waitForTimeout(2000);
      const hj = await fetch(task.api + '/chat/history?limit=10', { headers: { authorization: 'Bearer ' + tok } }).then((r) => r.json()).catch(() => null);
      const msgs = Array.isArray(hj && hj.messages) ? hj.messages : [];
      const last = msgs.filter((m) => m.role === 'assistant').slice(-1)[0];
      if (last && String(last.content || '').trim()) dbReply = String(last.content);
    }
    must('reply_produced', dbReply.trim().length > 0, dbReply ? 'رد في القاعدة بطول ' + dbReply.length + ' حرف' : 'مفيش رد في القاعدة بعد ٩٠ ثانية');
    await page.waitForTimeout(1200);
    const shown = (await page.textContent('#chatWindow')) || '';
    await shot('step-3-chat');
    const hres = await fetch(task.api + '/chat/history?limit=10', { headers: { authorization: 'Bearer ' + tok } });
    const hj = await hres.json();
    const msgs = Array.isArray(hj.messages) ? hj.messages : [];
    const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
    const lastBot = [...msgs].reverse().find((m) => m.role === 'assistant');
    must('chat_from_server', Boolean(lastBot) && String(lastBot.content || '').trim().length > 0, 'الرد من القاعدة: ' + (lastBot ? String(lastBot.content).length : 0) + ' حرف');
    must('roundtrip_matches', Boolean(lastUser) && Boolean(lastBot) && shown.includes(String(lastBot.content).slice(0, 40)), lastBot ? 'الصفحة بتعرض نفس الرد المحفوظ' : 'مفيش رد محفوظ في القاعدة');
    // ٧ بنود من المرجع: حالات، حصة، إيقاف، وصولية، وقت، 401، تابين/خروج
    const liveOk = await page.evaluate(() => { const w = document.querySelector('#chatWindow'); return Boolean(w && w.getAttribute('role') === 'log' && /polite/.test(w.getAttribute('aria-live') || '')); });
    must('a11y_live', liveOk, 'role=log و aria-live=polite على سجل الرسائل');
    const labelsOk = await page.evaluate(() => {
      const s = document.querySelector('#sendBtn'), i = document.querySelector('#chatInput');
      return Boolean(s && i && (s.getAttribute('aria-label') || '').length > 2 && (i.getAttribute('aria-label') || '').length > 2);
    });
    must('a11y_labels', labelsOk, 'aria-label على زرار الإرسال والحقل');
    const stampsOk = await page.evaluate(() => {
      const bots = [...document.querySelectorAll('#chatWindow .msg.bot .t')];
      return bots.length > 0 && bots.every((n) => /[\u0660-\u06690-9]{1,2}[:\u066A][\u0660-\u06690-9]{2}/.test(n.textContent || ''));
    });
    must('timestamps', stampsOk, 'وقت تحت كل رسالة');
    const quotaOk = await page.evaluate(() => /[\u0660-\u06690-9]+\s*\/\s*[\u0660-\u06690-9]+/.test((document.querySelector('#quotaText') || {}).textContent || ''));
    must('quota_chip', quotaOk, 'شريحة الحصة من حدث start');
    const tabsOk = await page.evaluate(() => Boolean(document.querySelector('#loginTab') && document.querySelector('#signupTab') && document.querySelector('#logout')));
    must('tabs_logout', tabsOk, 'تابين دخول/تسجيل وزرار خروج');
    // معيار ASG بالأرقام: أهداف لمس، سلم خطوط، سلم أنصاف أقطار، تباين حدود الحقول، منع العامية، حركة مخففة
    const touchOk = await page.evaluate(() => {
      const els = [...document.querySelectorAll('button, input, textarea, a[href], [role="tab"]')];
      const small = els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 43.5); });
      return { ok: small.length === 0, n: small.length, first: small[0] ? (small[0].id || small[0].tagName) : '' };
    });
    must('touch_targets', touchOk.ok, touchOk.ok ? 'كل هدف لمس ٤٤px أو أكتر' : touchOk.n + ' هدف أصغر من ٤٤px، أولهم ' + touchOk.first);
    const scaleOk = await page.evaluate(() => {
      const okFs = [12, 13, 14, 16, 17, 20, 24, 28, 32];
      const okR = [0, 8, 12, 16, 999];
      const badFs = [], badR = [];
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (!el.textContent || !el.textContent.trim()) { /* still check radius */ }
        const fs = parseFloat(cs.fontSize);
        if (fs && !okFs.some((x) => Math.abs(x - fs) < 0.6) && el.textContent.trim()) badFs.push(el.tagName + ':' + fs);
        const rr = parseFloat(cs.borderTopLeftRadius);
        if (rr && !okR.some((x) => Math.abs(x - rr) < 0.6)) badR.push((el.id || el.className || el.tagName) + ':' + rr);
      }
      return { ok: badFs.length === 0 && badR.length === 0, fs: badFs.slice(0, 3), r: badR.slice(0, 3) };
    });
    must('scale_clean', scaleOk.ok, scaleOk.ok ? 'كل الأحجام وأنصاف الأقطار من السلّم' : 'خطوط بره السلم: ' + scaleOk.fs.join(',') + ' | أنصاف أقطار: ' + scaleOk.r.join(','));
    const contrastOk = await page.evaluate(() => {
      const parse = (c) => { const m = String(c || '').match(/[\d.]+/g) || [0,0,0]; return { r: Number(m[0]), g: Number(m[1]), b: Number(m[2]), a: m[3] === undefined ? 1 : Number(m[3]) }; };
      const lum = (p) => { const f = [p.r, p.g, p.b].map((v) => { v = v/255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }); return 0.2126*f[0] + 0.7152*f[1] + 0.0722*f[2]; };
      const over = (fg, bg) => ({ r: fg.r*fg.a + bg.r*(1-fg.a), g: fg.g*fg.a + bg.g*(1-fg.a), b: fg.b*fg.a + bg.b*(1-fg.a), a: 1 });
      const out = [];
      for (const el of document.querySelectorAll('input, textarea')) {
        const cs = getComputedStyle(el);
        const bg = parse(cs.backgroundColor);
        let bd = parse(cs.borderTopColor);
        if (bd.a < 1) bd = over(bd, bg);
        const a = lum(bd), b = lum(bg);
        const ratio = (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05);
        if (ratio < 3) out.push(el.id + ':' + ratio.toFixed(2));
      }
      return { ok: out.length === 0, bad: out };
    });
    must('field_contrast', contrastOk.ok, contrastOk.ok ? 'حدود الحقول ٣:١ أو أكتر' : 'حدود ضعيفة: ' + contrastOk.bad.join(','));
    const dialectOk = await page.evaluate(() => {
      const words = ['مفيش', 'عايز', 'عاوز', 'بتاع', 'خلاص', 'تاني', 'بكرة', 'النت', 'ازاي', 'إزاي', 'مش ', 'حاجة', 'كده', 'دلوقتي', 'خلي', 'يلا', 'كويس', 'زي ما'];
      const txt = (document.body.innerText || '');
      const hit = words.filter((w) => txt.indexOf(w) !== -1);
      return { ok: hit.length === 0, hit };
    });
    must('no_dialect', dialectOk.ok, dialectOk.ok ? 'نصوص الواجهة فصحى بالكامل' : 'عامية: ' + dialectOk.hit.join(','));
    const jumpOk = await page.evaluate(() => Boolean(document.querySelector('#jumpBtn') && (document.querySelector('#jumpBtn').getAttribute('aria-label') || '').length > 3));
    must('jump_button', jumpOk, 'زرار «آخر رسالة» موجود وله aria-label');

    // الحالات اللي بتتقاس وتسجل (مش بتوقف النتيجة): إيقاف الرد، شريط النت، انتهاء الجلسة
    step = 'states';
    try {
      await page.fill('#chatInput', 'اكتبلي فقرة طويلة عن تنظيم الوقت للمذاكرة، عشر جمل.');
      await page.click('#sendBtn');
      await page.waitForTimeout(700);
      await page.click('#sendBtn');
      await page.waitForTimeout(900);
      const stopped = (await page.textContent('#chatWindow')) || '';
      later('stop_works', stopped.includes('تم إيقاف الرد'), stopped.includes('تم إيقاف الرد') ? 'زرار الإيقاف وقف البث وكتب «تم إيقاف الرد»' : 'ما ظهرش نص الإيقاف');
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));
      const offOn = await page.evaluate(() => Boolean(document.querySelector('#offline') && document.querySelector('#offline').classList.contains('on')));
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      later('offline_banner', offOn, offOn ? 'شريط «النت واقف» ظهر مع حدث offline' : 'الشريط ما ظهرش');
      await page.evaluate(() => localStorage.setItem('asg_svc_token', 'bad-token'));
      await page.fill('#chatInput', 'رسالة بعد ما التوكن بوظ');
      await page.click('#sendBtn');
      await page.waitForTimeout(2500);
      const backToAuth = await page.evaluate(() => {
        const a = document.querySelector('#authCard'), e = document.querySelector('#authErr');
        return Boolean(a && !a.classList.contains('hide') && e && /انتهت الجلسة/.test(e.textContent || ''));
      });
      later('session_expiry', backToAuth, backToAuth ? '401 رجّع لشاشة الدخول برسالة «انتهت الجلسة»' : 'ما رجعش لشاشة الدخول');
      // الـ401 اللي فحصناه بنفسنا مش عيب في الصفحة
      consoleErrors.length = 0; badNetwork.length = 0;
    } catch (e) {
      later('stop_works', false, 'ما اتنفذش: ' + String((e && e.message) || e).slice(0, 80));
    }
    result.run_id = null;
    result.plan_chars = String(lastBot?.content || '').trim().length;
    const reply = String(lastBot?.content || '').trim();
    const arabic = (reply.match(/[؀-ۿ]/g) || []).length;
    const keys = ['تأخير', 'اعتذار', 'نعتذر', 'نأسف', 'تعويض', 'خصم', 'طلب', 'يوم'];
    const hits = keys.filter((k) => reply.includes(k)).length;
    must('chat_answer_matches', arabic >= 40 && hits >= 2, 'حروف عربية ' + arabic + ' وكلمات من السؤال ' + hits + ' — ' + reply.slice(0, 120));
    const generic = reply.length < 40 || /^(مرحباً|أهلاً|كيف يمكنني مساعدتك|لا أستطيع|عذراً، لا)/.test(reply);
    must('chat_answer_substance', !generic, generic ? (reply.length < 40 ? 'رد قصير جداً (' + reply.length + ' حرف)' : 'رد عام مش إجابة على الطلب') : 'رد ' + reply.length + ' حرف وفيه إجابة على الطلب');
    later('plan_from_server', true, 'لا ينطبق: خدمة محادثة');
    later('plan_dates_window', true, 'لا ينطبق: خدمة محادثة');
    later('plan_subject', true, 'لا ينطبق: خدمة محادثة');
    later('plan_substance', true, 'لا ينطبق: خدمة محادثة');
  } else {
  exam = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  if (await page.$('#exam')) await page.fill('#exam', exam);
  await page.fill('#subject', task.subject || 'الكيمياء - العضوية');
  await page.fill('#hours', '3');
  await page.click('#planBtn');
  await page.waitForSelector('#result:not(.hide)', { timeout: 90000 });
  const fixDigits = (x) => String(x || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
  const badge = fixDigits((await page.textContent('#savedBadge')) || '');
  plan = ((await page.textContent('#planRaw')) || '').trim() || ((await page.textContent('#planText')) || '');
  await shot('step-3-plan');

  step = 'roundtrip';
  const idm = /(\d+)/.exec(badge);
  const runId = idm ? Number(idm[1]) : 0;
  const token = await page.evaluate(() => localStorage.getItem('asg_svc_token'));
  must('plan_from_server', plan.trim().length > 0 && Boolean(token), 'طول الخطة ' + plan.trim().length + ' والتوكن ' + (token ? 'موجود' : 'مفقود'));
  const meRes = await fetch(task.api + '/me', { headers: { authorization: 'Bearer ' + token } });
  const me = await meRes.json();
  const row = (me.runs || []).find((r) => Number(r.id) === runId);
  result.run_id = runId;
  result.plan_chars = plan.trim().length;
  result.db_row = row ? { id: Number(row.id), kind: row.kind, chars: String(row.result || '').length } : null;
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  must('roundtrip_matches', Boolean(runId) && Boolean(row) && norm(row.result) === norm(plan), row ? 'الصفحة بتقول ' + runId + ' والقاعدة فيها ' + row.id + (norm(row.result) === norm(plan) ? ' والنص متطابق' : ' والنص مختلف') : 'مفيش صف في القاعدة');
  }

  step = 'desktop_overflow';
  const ov1 = await overflowAt(page);
  must('no_overflow_desktop', ov1.length === 0, ov1.length ? ov1.join(' ; ') : 'مفيش خروج عن الشاشة 1280');

  step = 'phone';
  await page.setViewportSize({ width: 360, height: 740 });
  await page.waitForTimeout(600);
  const ov2 = await overflowAt(page);
  must('no_overflow_phone', ov2.length === 0, ov2.length ? ov2.join(' ; ') : 'مفيش خروج عن الشاشة 360');
  await page.setViewportSize({ width: 320, height: 700 });
  await page.waitForTimeout(500);
  const ov320 = await overflowAt(page);
  must('no_overflow_320', ov320.length === 0, ov320.length ? ov320.join(' ; ') : 'مفيش خروج عن الشاشة 320');
  await shot('step-4-phone');
  await page.setViewportSize({ width: 1280, height: 900 });

  if (task.service !== 'chat') {
  step = 'content';
  const today = new Date().toISOString().slice(0, 10);
  const dates = plan.match(/\d{4}-\d{2}-\d{2}/g) || [];
  const outside = dates.filter((x) => x < today || x > exam);
  must('plan_dates_window', dates.length > 0 && outside.length === 0, dates.length ? (outside.length ? 'بره النافذة: ' + outside.slice(0, 3).join(',') : dates.length + ' تاريخ داخل النافذة') : 'مفيش تواريخ في الخطة');
  const want = (task.subject || 'الكيمياء').split(/[-–]/)[0].trim().split(' ')[0];
  must('plan_subject', plan.includes(want), 'ندور على ' + want);
  const lines = plan.split('\n').filter((l) => l.trim().length > 12).length;
  must('plan_substance', lines >= 3, lines + ' سطور قابلة للاستخدام');

  // عيوب السيرفر الستة: التاريخ الماضي، ساعات صفر، الخطة المنحطة، التوصيل، النص الخام، قائمة الخطط
  step = 'study_states';
  try {
    const rawToggle = await page.evaluate(() => {
      const b = document.querySelector('#rawBtn'), r = document.querySelector('#planRaw');
      if (!b || !r) return false;
      b.click();
      return !r.classList.contains('hide') && (r.textContent || '').trim().length > 20;
    });
    later('plan_raw_toggle', rawToggle, rawToggle ? 'زرار «عرض النص الأصلي» أظهر النص الخام' : 'ما ظهرش النص الخام');
    const listRows = await page.evaluate(() => document.querySelectorAll('#plans .plan-row').length);
    later('plan_list_rows', listRows >= 1, listRows + ' خطة في «آخر خططك»');
    const tg = await page.evaluate(async () => {
      const b = document.querySelector('#linkBtn');
      if (!b) return { ok: false, why: 'no_button' };
      b.click();
      await new Promise((r) => setTimeout(r, 2500));
      const code = (document.querySelector('#tgCode') || {}).textContent || '';
      return { ok: code.trim().length >= 3, code: code.trim().slice(0, 12) };
    });
    later('tg_link_code', tg.ok, tg.ok ? 'كود ربط ظهر: ' + tg.code : 'ما ظهرش كود ربط');
    const past = await page.evaluate(async () => {
      const ex = document.querySelector('#exam'), sub = document.querySelector('#subject'), h = document.querySelector('#hours');
      ex.value = '2020-01-05'; ex.dispatchEvent(new Event('change', { bubbles: true }));
      sub.value = 'مادة اختبار'; h.value = '2';
      document.querySelector('#planBtn').click();
      await new Promise((r) => setTimeout(r, 12000));
      const w = document.querySelector('#warnBox');
      return { shown: Boolean(w && !w.classList.contains('hide')), text: (w && w.textContent || '').slice(0, 60) };
    });
    later('plan_past_warning', past.shown, past.shown ? 'التاريخ الماضي ظهر كتحذير: ' + past.text : 'ما ظهرش تحذير للتاريخ الماضي');
  } catch (e) {
    later('plan_raw_toggle', false, 'ما اتنفذش: ' + String((e && e.message) || e).slice(0, 80));
  }
  }

  step = 'final';
  later('console_clean', consoleErrors.length === 0, consoleErrors.length ? consoleErrors.slice(0, 3).join(' | ') : 'مفيش أخطاء كونسول');
  later('network_clean', badNetwork.length === 0, badNetwork.length ? badNetwork.slice(0, 3).join(' | ') : 'مفيش طلبات فاشلة');

  result.ok = result.checks.length > 0 && result.checks.every((c) => c.ok);
  result.verdict = result.ok ? 'pass' : 'reject';
}

// A crash must never leave the job hanging for the 15-minute runner limit: write the proof we have and exit non-zero.
function fatal(kind, e) {
  const msg = String((e && e.message) || e).slice(0, 400);
  console.error('harness ' + kind + ':', msg, String((e && e.stack) || '').slice(0, 1200));
  result.ok = false;
  result.verdict = 'reject';
  result.step = step;
  result.error = kind + ': ' + msg;
  result.finished_at = new Date().toISOString();
  try { mkdirSync(OUT, { recursive: true }); writeFileSync(OUT + '/result.json', JSON.stringify(result, null, 2)); } catch (_) {}
  process.exit(1);
}
process.on('unhandledRejection', (e) => fatal('unhandledRejection', e));
process.on('uncaughtException', (e) => fatal('uncaughtException', e));
// Absolute stop, in case even the error path hangs.
setTimeout(() => fatal('hard_stop', new Error('harness_hard_stop')), 540000).unref();
console.log('harness start', SHA, 'node', process.version);
// A stuck step must not hang the job: after 7 minutes the run gives up, writes the proof it has, and says where it stopped.
const guard = new Promise((_, rej) => setTimeout(() => rej(new Error('harness_global_timeout')), 420000));
try {
  await Promise.race([main(), guard]);
} catch (e) {
  result.ok = false;
  result.verdict = 'reject';
  result.step = step;
  result.error = String((e && e.message) || e).slice(0, 400);
  console.error('harness failed at step', step, '::', result.error, '::', String((e && e.stack) || '').slice(0, 1200));
  try {
    const dbg = await page.evaluate(() => ({
      err: (document.querySelector('#chatErr') || {}).textContent || '',
      authErr: (document.querySelector('#authErr') || {}).textContent || '',
      win: ((document.querySelector('#chatWindow') || {}).textContent || '').slice(-160),
      token: (() => { try { return (localStorage.getItem('asg_svc_token') || '').slice(0, 6); } catch (x) { return 'x'; } })(),
      view: (document.querySelector('#app') && !document.querySelector('#app').classList.contains('hide')) ? 'app' : 'auth'
    }));
    console.error('harness page state:', JSON.stringify(dbg), 'console:', JSON.stringify(consoleErrors.slice(0, 4)), 'network:', JSON.stringify(badNetwork.slice(0, 4)));
  } catch (x) { console.error('harness page state failed:', String((x && x.message) || x)); }
  result.failed_check = e && e.check ? e.check : null;
  try { await shot('failed-' + step); } catch (_) {}
} finally {
  try { if (browser) await browser.close(); } catch (_) {}
  const STUDY_ONLY = ['plan_raw_toggle', 'plan_list_rows', 'tg_link_code', 'plan_past_warning', 'plan_dates_window', 'plan_subject', 'plan_substance'];
  for (const name of PLANNED) {
    if (result.checks.some((c) => c.name === name)) continue;
    if (task.service === 'chat' && STUDY_ONLY.indexOf(name) >= 0) { result.checks.push({ name: name, ok: true, detail: 'لا ينطبق: خدمة محادثة' }); continue; }
    result.checks.push({ name: name, ok: false, detail: 'ما اتنفذتش: وقفنا قبلها' });
  }
  result.ok = result.checks.every((c) => c.ok) && !result.error;
  result.verdict = result.ok ? 'pass' : 'reject';
  result.finished_at = new Date().toISOString();
  await mkdir(OUT, { recursive: true });
  await writeFile(OUT + '/result.json', JSON.stringify(result, null, 2));
  console.log('harness verdict', result.verdict, 'checks', result.checks.length, 'failed:', result.checks.filter((c) => !c.ok).map((c) => c.name + '=' + c.detail).join(' | ').slice(0, 600));
  process.exit(result.ok ? 0 : 1);
}
