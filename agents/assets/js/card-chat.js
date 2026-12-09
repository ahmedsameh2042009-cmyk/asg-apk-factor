/* محادثة كل دور على حدة — نفس عقد الغرفة، مع channel:
     GET  {base}/svc/room/chat?channel=<id> → {ok:true, messages:[{id,role,text,at,status}]}
     POST {base}/svc/room/chat?channel=<id> {text} → {ok:true, message:{...}}
   لوحة واحدة تُفتح من كارت الموظف، لكل دور فيها وجهه واسمه ولونه. */
(function(){
  if (typeof ASG_API !== 'string' || typeof AGENTS === 'undefined') return;
  const qs = new URLSearchParams(location.search);
  const BASE = (qs.get('api') || ASG_API).replace(/\/+$/, '');

  const POLL_MS = 8000, POLL_FAST_MS = 4000, FAST_WINDOW = 180000;
  const AR = '٠١٢٣٤٥٦٧٨٩';
  const ar = v => String(v).replace(/[0-9]/g, d => AR[+d]);
  const clock = iso => {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    try { return ar(d.toLocaleTimeString('ar-EG', { hour:'2-digit', minute:'2-digit' })); }
    catch(e){ return ar(d.getHours()) + ':' + ar(String(d.getMinutes()).padStart(2,'0')); }
  };

  let sheet = null, el = {}, agent = null, api = '', seen = new Map();
  let pollTimer = null, fastUntil = 0, open = false;

  function headers(){
    const h = { 'Content-Type':'application/json' };
    const t = (typeof deviceToken === 'function' && deviceToken()) || '';
    if (t) h['X-Room-Device'] = t;
    return h;
  }

  function build(){
    sheet = document.createElement('div');
    sheet.className = 'csheet';
    sheet.hidden = true;
    sheet.innerHTML = `
      <div class="csheet-back" data-close></div>
      <section class="csheet-in" role="dialog" aria-modal="true" aria-labelledby="csTitle">
        <header class="cc-head">
          <img class="csheet-face" alt="" width="34" height="34">
          <span class="cc-id"><b id="csTitle"></b><i id="csRole"></i></span>
          <span class="cc-state" id="csState" aria-live="polite"></span>
          <button class="cc-toggle" type="button" data-close aria-label="إغلاق">إغلاق</button>
        </header>
        <div class="cc-log csheet-log" id="csLog" role="log" aria-live="polite" aria-relevant="additions text"></div>
        <form class="cc-form" id="csForm">
          <label class="cc-label" for="csInput">اكتب رسالتك</label>
          <input id="csInput" type="text" autocomplete="off" enterkeyhint="send" maxlength="600">
          <button type="submit" class="cc-send" id="csSend">إرسال</button>
        </form>
      </section>`;
    document.body.append(sheet);
    el = {
      log: sheet.querySelector('#csLog'), form: sheet.querySelector('#csForm'),
      input: sheet.querySelector('#csInput'), send: sheet.querySelector('#csSend'),
      state: sheet.querySelector('#csState'), title: sheet.querySelector('#csTitle'),
      role: sheet.querySelector('#csRole'), face: sheet.querySelector('.csheet-face')
    };
    sheet.addEventListener('click', ev => { if (ev.target.hasAttribute('data-close')) close(); });
    const syncVV = () => {
      if (window.visualViewport) sheet.style.setProperty('--vvh', window.visualViewport.height + 'px');
    };
    syncVV();
    if (window.visualViewport){
      window.visualViewport.addEventListener('resize', syncVV);
      window.visualViewport.addEventListener('scroll', syncVV);
    }
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && open) close(); });
    el.form.addEventListener('submit', ev => { ev.preventDefault(); const v = el.input.value.trim(); if (v) send(v); });
    /* متابعة آخر رسالة دائمًا */
    el.log.addEventListener('scroll', () => {});
  }

  function setState(t, err){ el.state.textContent = t; el.state.classList.toggle('err', !!err); }

  function nameOf(role){
    if (role === 'user') return 'أنت';
    const a = AGENTS.find(x => x.id === role);
    if (a) return a.name;
    if (role === 'coordinator') return 'المنسّق';
    return role || '';
  }

  function bubble(role, text, at, opts){
    opts = opts || {};
    const w = document.createElement('div');
    w.className = 'msg' + (role === 'user' ? ' me' : '') + (opts.failed ? ' failed' : '');
    const m = document.createElement('p');
    m.className = 'm';
    const who = document.createElement('b');
    who.textContent = nameOf(role);
    m.append(who, document.createTextNode(at ? ' · ' + clock(at) : ''));
    if (opts.status){
      const st = document.createElement('span');
      st.className = 'st';
      st.textContent = ' · ' + opts.status;
      m.append(st);
    }
    const b = document.createElement('p');
    b.className = 'b';
    b.textContent = String(text == null ? '' : text).replace(/\*\*/g, '');
    w.append(b, m);
    if (opts.id) w.dataset.id = opts.id;
    el.log.append(w);
    follow();
    return w;
  }

  function follow(){ el.log.scrollTop = el.log.scrollHeight; }

  function norm(m){
    if (!m || typeof m !== 'object') return null;
    const text = m.text || m.body || m.content || '';
    if (!text) return null;
    const role = (m.role || m.from || m.who || '') === 'user' ? 'user' : (m.role || m.from || m.who || agent.id);
    return { id: m.id ? String(m.id) : null, role, text: String(text), at: m.at || m.ts || m.created_at || null, status: m.status || null };
  }

  async function load(silent){
    if (!api) return;
    if (!silent) setState('جارٍ التحميل…');
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(api, { headers: headers(), signal: ctl.signal, cache:'no-store' });
      clearTimeout(t);
      if (r.status === 401){
        setState('تحتاج رابط الدخول', true);
        if (!el.log.children.length){
          const p = document.createElement('p');
          p.className = 'csheet-empty';
          p.textContent = 'افتح الغرفة من رابط الدخول الخاص بك، ثم أعد المحاولة.';
          el.log.append(p);
        }
        return;
      }
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      const list = Array.isArray(d) ? d : (d.messages || d.items || []);
      const msgs = list.map(norm).filter(Boolean);
      if (!msgs.length){
        setState('لا رسائل بعد');
        if (!el.log.children.length){
          const p = document.createElement('p');
          p.className = 'csheet-empty';
          p.textContent = 'لا محادثة بعد. اكتب أول رسالة.';
          el.log.append(p);
        }
        return;
      }
      const before = el.log.querySelectorAll('.msg').length;
      msgs.forEach(m => {
        if (m.id && seen.has(m.id)){
          const w = seen.get(m.id), st = w && w.querySelector('.st');
          if (st && m.role === 'user') st.textContent = ' · ' + (m.status === 'pending' ? 'لم يُقرأ بعد' : 'وصلت');
          return;
        }
        const w = bubble(m.role, m.text, m.at, { id: m.id, status: m.role === 'user' ? (m.status === 'pending' ? 'لم يُقرأ بعد' : 'وصلت') : null });
        if (m.id) seen.set(m.id, w);
      });
      const empty = el.log.querySelector('.csheet-empty');
      if (empty) empty.remove();
      const after = el.log.querySelectorAll('.msg').length;
      if (!silent || after !== before) setState('متصل');
    } catch(e){
      clearTimeout(t);
      setState(navigator.onLine ? 'تعذّر التحميل' : 'انقطع الاتصال', true);
    }
  }

  function scheduleNext(){
    clearTimeout(pollTimer);
    const delay = Date.now() < fastUntil ? POLL_FAST_MS : POLL_MS;
    pollTimer = setTimeout(async () => {
      if (open && document.visibilityState === 'visible') await load(true);
      scheduleNext();
    }, delay);
  }

  async function send(text){
    el.send.disabled = true;
    el.send.textContent = 'جارٍ الإرسال…';
    setState('جارٍ الإرسال…');
    const local = bubble('user', text, null, { status:'لم يُقرأ بعد' });
    el.input.value = '';
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await fetch(api, { method:'POST', headers: headers(), signal: ctl.signal, body: JSON.stringify({ text }) });
      clearTimeout(t);
      if (r.status === 401){ setState('تحتاج رابط الدخول', true); local.classList.add('failed'); return; }
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      const ack = norm(d && (d.message || d.reply || d.answer));
      if (ack && ack.role !== 'user'){
        bubble(ack.role, ack.text, ack.at);
        setState('وصل الردّ');
      } else {
        if (ack && ack.id){ local.dataset.id = ack.id; seen.set(ack.id, local); }
        const st = local.querySelector('.st');
        if (st) st.textContent = ' · ' + (ack && ack.status === 'pending' ? 'لم يُقرأ بعد' : 'وصلت');
        setState('وصلت الرسالة');
      }
      fastUntil = Date.now() + FAST_WINDOW;
    } catch(e){
      clearTimeout(t);
      local.classList.add('failed');
      setState(navigator.onLine ? 'تعذّر الإرسال' : 'انقطع الاتصال', true);
    } finally {
      el.send.disabled = false;
      el.send.textContent = 'إرسال';
      el.input.focus();
    }
  }

  function close(){
    open = false;
    sheet.hidden = true;
    document.body.classList.remove('csheet-open');
    clearTimeout(pollTimer); pollTimer = null;
  }

  function openFor(id){
    const a = AGENTS.find(x => x.id === id);
    if (!a) return;
    if (!sheet) build();
    agent = a;
    api = BASE + '/svc/room/chat?channel=' + encodeURIComponent(a.id);
    seen = new Map();
    el.log.innerHTML = '';
    el.title.textContent = a.name;
    el.role.textContent = a.role || '';
    el.face.src = (typeof faceOf === 'function') ? faceOf(a.id, 64) : '';
    el.face.alt = a.name;
    el.input.placeholder = 'اكتب رسالتك إلى ' + a.name + '…';
    el.input.setAttribute('aria-label', 'اكتب رسالتك إلى ' + a.name);
    sheet.style.setProperty('--accent', a.accent || '#C98A5B');
    sheet.hidden = false;
    document.body.classList.add('csheet-open');
    open = true;
    setState('جارٍ التحميل…');
    load(false);
    if (!pollTimer) scheduleNext();
    setTimeout(() => el.input.focus(), 120);
  }

  window.CardChat = { open: openFor, close };
})();
