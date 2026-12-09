/* محادثة المنسّق داخل الغرفة — واجهة فقط.
   العقد: GET  {base}/svc/room/chat  → {ok, messages:[{id, role, text, at}]}
          POST {base}/svc/room/chat  {text} → {ok, message:{role:'coordinator', text, at}}
   base افتراضيًا ASG_API، ويمكن تجاوزه من الرابط: ?api=https://…/functions/v1/agents
   الصفحة لا تنفّذ أي شيء نيابة عن المنسّق، ولا تنشئ حضورًا. */
(function(){
  const panel = document.getElementById('coordChat');
  if (!panel) return;
  const logEl  = document.getElementById('ccLog');
  const form   = document.getElementById('ccForm');
  const input  = document.getElementById('ccInput');
  const sendBt = document.getElementById('ccSend');
  const stateEl= document.getElementById('ccState');
  const toggle = document.getElementById('ccToggle');

  const qs = new URLSearchParams(location.search);
  const rawBase = (qs.get('api') || (typeof ASG_API === 'string' ? ASG_API : '')).replace(/\/+$/, '');
  const API = rawBase ? (/\/svc\/room\/chat$/.test(rawBase) ? rawBase : rawBase + '/svc/room/chat') : '';

  const AR = '٠١٢٣٤٥٦٧٨٩';
  const ar = v => String(v).replace(/[0-9]/g, d => AR[+d]);
  const clock = iso => {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    try { return ar(d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })); }
    catch (e) { return ar(d.getHours()) + ':' + ar(String(d.getMinutes()).padStart(2, '0')); }
  };

  function setState(text, kind){
    stateEl.textContent = text;
    stateEl.classList.toggle('err', kind === 'err');
  }

  function headers(){
    const h = { 'Content-Type': 'application/json' };
    const t = (typeof deviceToken === 'function' && deviceToken()) || '';
    if (t) h['X-Room-Device'] = t;
    return h;
  }

  function bubble(role, text, at, opts){
    const wrap = document.createElement('div');
    wrap.className = 'msg' + (role === 'user' ? ' me' : '');
    const b = document.createElement('p');
    b.className = 'b';
    b.textContent = text;
    const m = document.createElement('p');
    m.className = 'm';
    if (role !== 'user'){
      const who = document.createElement('b');
      who.textContent = 'المنسّق';
      m.append(who, document.createTextNode(' · '));
    }
    m.append(document.createTextNode(clock(at)));
    wrap.append(b, m);
    if (opts && opts.failed){
      wrap.classList.add('failed');
      const r = document.createElement('button');
      r.type = 'button';
      r.className = 'retry';
      r.textContent = 'إعادة المحاولة';
      r.addEventListener('click', () => { wrap.remove(); send(text); });
      wrap.append(r);
    }
    logEl.append(wrap);
    logEl.scrollTop = logEl.scrollHeight;
    return wrap;
  }

  function notice(text, retryFn){
    const p = document.createElement('p');
    p.className = 'm';
    p.textContent = text;
    logEl.append(p);
    if (retryFn){
      const r = document.createElement('button');
      r.type = 'button';
      r.className = 'retry';
      r.textContent = 'إعادة المحاولة';
      r.addEventListener('click', () => { p.remove(); r.remove(); retryFn(); });
      logEl.append(r);
    }
  }

  function norm(m){
    if (!m || typeof m !== 'object') return null;
    const text = m.text || m.body || m.content || '';
    if (!text) return null;
    const role = (m.role || m.from || m.who || '') === 'user' ? 'user' : 'coordinator';
    return { role, text: String(text), at: m.at || m.ts || m.created_at || null };
  }

  async function loadHistory(){
    if (!API){ setState('لم يُضبط عنوان الخادم', 'err'); return; }
    setState('جارٍ التحميل…');
    logEl.innerHTML = '';
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(API, { headers: headers(), signal: ctl.signal, cache: 'no-store' });
      clearTimeout(timer);
      if (r.status === 401){
        setState('الغرفة تحتاج رابط الدخول', 'err');
        notice('افتح الغرفة من رابط الدخول الخاص بك، ثم أعد المحاولة.', loadHistory);
        return;
      }
      if (!r.ok){ throw new Error('http ' + r.status); }
      const d = await r.json();
      const list = Array.isArray(d) ? d : (d.messages || d.items || []);
      const msgs = list.map(norm).filter(Boolean);
      if (!msgs.length){ setState('لا رسائل بعد'); notice('لا توجد رسائل بعد. اكتب أول رسالة إلى المنسّق.'); return; }
      msgs.forEach(m => bubble(m.role, m.text, m.at));
      setState('متصل');
    } catch (e){
      clearTimeout(timer);
      const off = !navigator.onLine;
      setState(off ? 'انقطع الاتصال' : 'تعذّر التحميل', 'err');
      notice(off ? 'انقطع الاتصال بالشبكة. تحقّق من الاتصال ثم أعد المحاولة.' : 'تعذّر جلب المحادثة من الخادم.', loadHistory);
    }
  }

  async function send(text){
    if (!API){ setState('لم يُضبط عنوان الخادم', 'err'); return; }
    const body = String(text || '').trim();
    if (!body) return;
    sendBt.disabled = true;
    setState('جارٍ الإرسال…');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await fetch(API, {
        method: 'POST', headers: headers(), signal: ctl.signal,
        body: JSON.stringify({ text: body })
      });
      clearTimeout(timer);
      if (r.status === 401){
        setState('الغرفة تحتاج رابط الدخول', 'err');
        bubble('user', body, null, { failed: true });
        return;
      }
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      const reply = norm(d && (d.message || d.reply || d.answer)) ||
                    (typeof (d && (d.reply || d.text)) === 'string' ? { role: 'coordinator', text: d.reply || d.text, at: null } : null);
      if (!reply) throw new Error('empty');
      bubble('coordinator', reply.text, reply.at);
      setState('متصل');
    } catch (e){
      clearTimeout(timer);
      const off = !navigator.onLine;
      setState(off ? 'انقطع الاتصال' : 'تعذّر الإرسال', 'err');
      bubble('user', body, null, { failed: true });
    } finally {
      sendBt.disabled = false;
      input.value = '';
      input.focus();
    }
  }

  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const v = input.value.trim();
    if (!v) { input.focus(); return; }
    bubble('user', v, null);
    input.value = '';
    send(v);
  });

  function setCollapsed(collapsed){
    panel.classList.toggle('is-collapsed', collapsed);
    document.body.classList.toggle('cc-open', !collapsed);
    toggle.textContent = collapsed ? 'إظهار' : 'إخفاء';
    toggle.setAttribute('aria-expanded', String(!collapsed));
  }
  toggle.addEventListener('click', () => {
    const collapsed = !panel.classList.contains('is-collapsed');
    setCollapsed(collapsed);
    if (!collapsed) input.focus();
  });

  /* على الموبايل يبدأ مطويًا حتى تبقى الغرفة في شاشة واحدة */
  if (window.matchMedia('(max-width: 740px)').matches) setCollapsed(true);

  window.addEventListener('offline', () => setState('انقطع الاتصال', 'err'));
  window.addEventListener('online', () => { setState('جارٍ التحميل…'); loadHistory(); });

  window.CoordChat = {
    focus(){ setCollapsed(false); input.focus(); }
  };

  loadHistory();
})();
