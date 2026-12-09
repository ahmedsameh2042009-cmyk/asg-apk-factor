/* صفحة التعاون: محادثة واحدة فيها ثلاثة أطراف — أنت، المنسّق، والدور المسمّى.
   القناة على الخادم: pair:<roleA>:<roleB>  (تُقرأ من ?a=&b= أو ?role=)
   العقد نفسه: GET/POST {base}/svc/room/chat?channel=pair:... */
(function(){
  if (typeof AGENTS === 'undefined') return;
  const qs = new URLSearchParams(location.search);
  const BASE = (qs.get('api') || ASG_API).replace(/\/+$/, '');
  const AR = '٠١٢٣٤٥٦٧٨٩';
  const ar = v => String(v).replace(/[0-9]/g, d => AR[+d]);
  const clock = iso => {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    try { return ar(d.toLocaleTimeString('ar-EG', { hour:'2-digit', minute:'2-digit' })); }
    catch(e){ return ar(d.getHours()) + ':' + ar(String(d.getMinutes()).padStart(2,'0')); }
  };
  const COORD = ['mail','code','schedule','projects'];
  const pickEl = document.getElementById('pairPick');
  const thread = document.getElementById('pairThread');
  const whoEl = document.getElementById('pairWho');
  const honestEl = document.getElementById('pairHonest');
  const logEl = document.getElementById('pairLog');
  const form = document.getElementById('pairForm');
  const input = document.getElementById('pairInput');
  const sendBt = document.getElementById('pairSend');
  const stateEl = document.getElementById('pairState');
  const subEl = document.getElementById('pairSub');

  let api = '', channel = '', seen = new Map(), pollTimer = null, fastUntil = 0, open = false;

  function headers(){
    const h = { 'Content-Type':'application/json' };
    const t = (typeof deviceToken === 'function' && deviceToken()) || '';
    if (t) h['X-Room-Device'] = t;
    return h;
  }
  function setState(t, err){ stateEl.textContent = t; stateEl.classList.toggle('err', !!err); }

  function nameOf(role){
    if (role === 'user') return 'أنت';
    const a = AGENTS.find(x => x.id === role);
    if (a) return a.name;
    if (role === 'coordinator') return 'المنسّق';
    return String(role || '').replace(/^pair:/, '');
  }

  function bubble(role, text, at, opts){
    opts = opts || {};
    const w = document.createElement('div');
    w.className = 'msg' + (role === 'user' ? ' me' : '') + (opts.failed ? ' failed' : '');
    const b = document.createElement('p'); b.className = 'b'; b.textContent = String(text == null ? '' : text).replace(/\*\*/g, '');
    const m = document.createElement('p'); m.className = 'm';
    const who = document.createElement('b'); who.textContent = nameOf(role);
    m.append(who, document.createTextNode(at ? ' · ' + clock(at) : ''));
    if (opts.status){ const s = document.createElement('span'); s.className='st'; s.textContent = ' · ' + opts.status; m.append(s); }
    w.append(b, m);
    if (opts.id) w.dataset.id = opts.id;
    logEl.append(w);
    logEl.scrollTop = logEl.scrollHeight;
    return w;
  }

  function norm(m){
    if (!m || typeof m !== 'object') return null;
    const text = m.text || m.body || m.content || '';
    if (!text) return null;
    const role = (m.role || m.from || m.who || '');
    return { id: m.id ? String(m.id) : null, role: role === 'user' ? 'user' : role, text: String(text),
             at: m.at || m.ts || m.created_at || null, status: m.status || null };
  }

  async function load(silent){
    if (!api) return;
    if (!silent) setState('جارٍ التحميل…');
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(api, { headers: headers(), signal: ctl.signal, cache:'no-store' });
      clearTimeout(t);
      if (r.status === 401){ setState('تحتاج رابط الدخول لهذه المحادثة.', true); return; }
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      const list = Array.isArray(d) ? d : (d.messages || d.items || []);
      const msgs = list.map(norm).filter(Boolean);
      if (!msgs.length){ setState('لا رسائل بعد — ابدأ أنت.'); return; }
      msgs.forEach(m => {
        if (m.id && seen.has(m.id)) return;
        const w = bubble(m.role, m.text, m.at, { id: m.id, status: m.role === 'user' ? (m.status === 'pending' ? 'لم يُقرأ بعد' : 'وصلت') : null });
        if (m.id) seen.set(m.id, w);
      });
      setState('متصل');
    } catch(e){
      clearTimeout(t);
      setState(navigator.onLine ? 'تعذّر التحميل' : 'انقطع الاتصال', true);
    }
  }

  function scheduleNext(){
    clearTimeout(pollTimer);
    pollTimer = setTimeout(async () => {
      if (open && document.visibilityState === 'visible') await load(true);
      scheduleNext();
    }, Date.now() < fastUntil ? 4000 : 8000);
  }

  async function send(text){
    sendBt.disabled = true; sendBt.textContent = 'جارٍ الإرسال…';
    const local = bubble('user', text, null, { status:'لم يُقرأ بعد' });
    input.value = '';
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await fetch(api, { method:'POST', headers: headers(), signal: ctl.signal, body: JSON.stringify({ text }) });
      clearTimeout(t);
      if (r.status === 401){ setState('تحتاج رابط الدخول لهذه المحادثة.', true); local.classList.add('failed'); return; }
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      const echo = norm(d && d.user_message);
      const reply = norm(d && (d.reply || d.message));
      // الفقاعة المحلية بتاخد رقم صفها الحقيقي، فالسؤال الدوري مايعرضهاش تاني
      if (echo && echo.id){
        if (seen.has(echo.id) && seen.get(echo.id) !== local) local.remove();
        else { local.dataset.id = echo.id; seen.set(echo.id, local); }
      }
      if (reply && reply.id && !seen.has(reply.id)){
        seen.set(reply.id, bubble(reply.role === 'user' ? 'user' : 'coordinator', reply.text, reply.at, { id: reply.id }));
        setState('وصل الردّ');
      } else setState('وصلت الرسالة');
      fastUntil = Date.now() + 180000;
    } catch(e){
      clearTimeout(t); local.classList.add('failed');
      setState(navigator.onLine ? 'تعذّر الإرسال' : 'انقطع الاتصال', true);
    } finally {
      sendBt.disabled = false; sendBt.textContent = 'إرسال'; input.focus();
    }
  }

  function faceNode(id, name, size){
    if (COORD.includes(id) || id === 'coordinator'){
      const s = document.createElement('span');
      s.className = 'pair-face pair-glyph';
      s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.1"/><circle cx="12" cy="4.4" r="1.5"/><circle cx="18.6" cy="16" r="1.5"/><circle cx="5.4" cy="16" r="1.5"/><path d="M12 7.5v1.4M13.9 14.1l3.2 1.2M10.1 14.1l-3.2 1.2"/></svg>';
      return s;
    }
    const img = document.createElement('img');
    img.className = 'pair-face'; img.src = faceOf(id, 64); img.alt = name; img.width = size; img.height = size;
    return img;
  }

  function start(roleA, roleB){
    const a = AGENTS.find(x => x.id === roleA) || null;
    const b = roleB ? (AGENTS.find(x => x.id === roleB) || null) : null;
    const ids = [roleA, roleB].filter(Boolean);
    channel = 'pair:' + ids.join(':');
    api = BASE + '/svc/room/chat?channel=' + encodeURIComponent(channel);
    seen = new Map(); logEl.innerHTML = '';
    whoEl.innerHTML = '';
    const labelFor = id => id === 'coordinator' ? 'المنسّق' : ((AGENTS.find(x => x.id === id) || {}).name || id);
    const people = [{ id:'you', name:'أنت' }].concat(ids.map(id => ({ id, name: labelFor(id) })));
    people.forEach(p => {
      const c = document.createElement('span');
      c.className = 'pair-person';
      if (p.id === 'you'){ const g = document.createElement('span'); g.className='pair-face pair-you'; g.textContent='أنت'; c.append(g); }
      else c.append(faceNode(p.id, p.name, 28));
      const n = document.createElement('b'); n.textContent = p.name;
      c.append(n);
      whoEl.append(c);
    });
    const both = ids.length === 2;
    const twoRoles = both && COORD.includes(ids[0]) && COORD.includes(ids[1]);
    const withAssistant = both && ids.includes('assistant');
    honestEl.textContent = twoRoles
      ? 'تنبيه صادق: الاثنان هنا المنسّق نفسه بأدوار مختلفة — صوت واحد باسمين، لا نظامان.'
      : withAssistant
        ? 'المساعد نظام مستقل، والمنسّق صوت آخر — هذا تعاون بين اثنين فعلًا.'
        : 'المنسّق هو من ينفّذ، والدور المسمّى هو عينه على هذا الجانب.';
    subEl.textContent = 'محادثة ' + people.map(p => p.name).join(' و') + ' في خيط واحد.';
    thread.hidden = false;
    pickEl.hidden = true;
    open = true;
    setState('جارٍ التحميل…');
    load(false);
    if (!pollTimer) scheduleNext();
  }

  /* اختيار الدور لو لم يُحدَّد في الرابط */
  AGENTS.forEach(a => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'pair-pick-btn';
    btn.append(faceNode(a.id, a.name, 34));
    const t = document.createElement('span'); t.innerHTML = '<b></b><i></i>';
    t.querySelector('b').textContent = a.name; t.querySelector('i').textContent = a.role || '';
    btn.append(t);
    btn.addEventListener('click', () => { start('coordinator', a.id); history.replaceState(null,'','?a=coordinator&b=' + a.id); });
    pickEl.append(btn);
  });

  form.addEventListener('submit', ev => { ev.preventDefault(); const v = input.value.trim(); if (v) send(v); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(true); });

  const a = qs.get('a') || (qs.get('role') ? 'coordinator' : '');
  const b = qs.get('b') || qs.get('role') || '';
  if (a && b) start(a, b);
})();
