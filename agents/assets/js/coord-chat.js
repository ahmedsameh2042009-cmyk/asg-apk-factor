/* محادثة المنسّق داخل الغرفة — واجهة فقط.
   العقد:
     GET  {base}/svc/room/chat → {ok:true, messages:[{id, role:'user'|'coordinator', text, at, status?}]}
     POST {base}/svc/room/chat {text} → {ok:true, message:{id, role:'user', text, at, status:'pending'}}
   الردّ مش فوري: الرسالة بتتخزن، والمنسّق بيرد بعد دقايق. الصفحة بتسأل كل ٢٠ ثانية.
   base افتراضيًا ASG_API، ويمكن تجاوزه: ?api=<base>   و?wait=<ثواني> لتقصير مهلة «المنسّق يراجع». */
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
  const CHAT_URL = rawBase ? (/\/svc\/room\/chat$/.test(rawBase) ? rawBase : rawBase + '/svc/room/chat') : '';
  let channel = 'coordinator';
  const apiFor = id => CHAT_URL ? CHAT_URL + '?channel=' + encodeURIComponent(id || channel) : '';
  let API = apiFor(channel);
  const WAIT_MS = Math.max(5, Number(qs.get('wait')) || 120) * 1000;
  const POLL_MS = 8000;        /* السؤال الدوري العادي */
  const POLL_FAST_MS = 4000;   /* بعد إرسال رسالة: ننتظر الردّ، فنسأل أسرع */
  let fastUntil = 0;

  const AR = '٠١٢٣٤٥٦٧٨٩';
  const ar = v => String(v).replace(/[0-9]/g, d => AR[+d]);
  const clock = iso => {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    try { return ar(d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })); }
    catch (e) { return ar(d.getHours()) + ':' + ar(String(d.getMinutes()).padStart(2, '0')); }
  };

  const seen = new Map();      // id → عنصر الرسالة
  let pollTimer = null, waitTimer = null, waiting = false;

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

  function statusText(st){
    if (!st) return 'وصلت للمنسّق';
    if (st === 'pending' || st === 'queued' || st === 'unread') return 'وصلت · المنسّق هيراجع';
    return 'وصلت للمنسّق';
  }

  // النص بيتقسم لفقرة وكود: الكود جوه <pre dir="ltr"> عشان الحروف والمسافات تتعرض صح في صفحة عربية
  function renderBody(host, text){
    const raw = String(text == null ? '' : text);
    const re = /```([a-zA-Z0-9+#._-]*)[ \t]*\n?([\s\S]*?)```/g;
    let last = 0, m;
    const addProse = s => {
      const t = String(s).replace(/\*\*/g, '').replace(/^\n+|\n+$/g, '');
      if (!t.trim()) return;
      const p = document.createElement('p');
      p.className = 'b';
      p.textContent = t;
      host.append(p);
    };
    const addCode = s => {
      const pre = document.createElement('pre');
      pre.className = 'code';
      pre.setAttribute('dir', 'ltr');
      const cd = document.createElement('code');
      cd.textContent = String(s).replace(/^\n+|\n+$/g, '');
      pre.append(cd);
      host.append(pre);
      try { pre.scrollLeft = 0; } catch (e) {}
      // السطر بيفضل سطر واحد (مفيش لف بيكسر السلاسل العربية)؛ لو فيه سكرول بنقولها بصراحة
      requestAnimationFrame(() => {
        try {
          pre.scrollLeft = 0;
          if (pre.scrollWidth > pre.clientWidth + 4){
            const hint = document.createElement('div');
            hint.className = 'codehint';
            hint.textContent = '← اسحب جوه البلوك تشوف باقي السطر';
            host.insertBefore(hint, pre.nextSibling);
          }
        } catch (e) {}
      });
    };
    while ((m = re.exec(raw))){
      addProse(raw.slice(last, m.index));
      addCode(m[2]);
      last = m.index + m[0].length;
    }
    const tail = raw.slice(last);
    const kf = tail.indexOf('```');
    if (kf >= 0){
      addProse(tail.slice(0, kf));
      addCode(tail.slice(kf + 3).replace(/^[a-zA-Z0-9+#._-]*[ \t]*\n?/, ''));
    } else addProse(tail);
  }

  function bubble(role, text, at, opts){
    opts = opts || {};
    const wrap = document.createElement('div');
    wrap.className = 'msg' + (role === 'user' ? ' me' : '');
    const b = document.createElement('div');
    b.className = 'bwrap';
    renderBody(b, text);
    const m = document.createElement('p');
    m.className = 'm';
    if (role !== 'user'){
      const who = document.createElement('b');
      who.textContent = opts.who || 'المنسّق';
      m.append(who, document.createTextNode(' · '));
    }
    m.append(document.createTextNode(clock(at)));
    const st = document.createElement('span');
    st.className = 'st';
    if (role === 'user'){
      if (opts.failed){
        st.textContent = 'لم تُرسل';
        wrap.classList.add('failed');
      } else if (opts.answered){
        st.textContent = '';
      } else {
        st.textContent = statusText(opts.status);
      }
      if (st.textContent) m.append(document.createTextNode(' · '), st);
    }
    wrap.append(b, m);
    if (opts.failed){
      const r = document.createElement('button');
      r.type = 'button';
      r.className = 'retry';
      r.textContent = 'إعادة المحاولة';
      r.addEventListener('click', () => { wrap.remove(); send(text); });
      wrap.append(r);
    }
    wrap.dataset.role = role;
    if (opts.id) { wrap.dataset.id = opts.id; seen.set(opts.id, wrap); }
    logEl.append(wrap);
    logEl.scrollTop = logEl.scrollHeight;
    return wrap;
  }

  function notice(text, retryFn){
    const p = document.createElement('p');
    p.className = 'note-line';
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
    logEl.scrollTop = logEl.scrollHeight;
  }

  function norm(m){
    if (!m || typeof m !== 'object') return null;
    const text = m.text || m.body || m.content || '';
    if (!text) return null;
    const role = (m.role || m.from || m.who || '') === 'user' ? 'user' : 'coordinator';
    return { id: m.id ? String(m.id) : null, role, text: String(text),
             at: m.at || m.ts || m.created_at || null, status: m.status || null,
             author: m.author || null };
  }

  function clearWaiting(){
    if (waitTimer){ clearTimeout(waitTimer); waitTimer = null; }
    waiting = false;
  }

  function startWaiting(){
    clearWaiting();
    waiting = true;
    waitTimer = setTimeout(() => {
      if (!waiting) return;
      notice('المنسّق يراجع الآن، والردّ يستغرق بعض الوقت.');
    }, WAIT_MS);
  }

  function apply(m){
    const id = m.id;
    if (id && seen.has(id)){
      const w = seen.get(id);
      const st = w.querySelector('.st');
      if (st && m.role === 'user') st.textContent = statusText(m.status);
      return;
    }
    bubble(m.role, m.text, m.at, { id, status: m.status, who: m.author });
    if (m.role === 'coordinator'){
      clearWaiting();
      setState('ردّ المنسّق');
      if (panel.classList.contains('is-collapsed')){
        setState('ردّ جديد من المنسّق');
        toggle.classList.add('has-new');
      }
    }
  }

  async function loadHistory(silent){
    if (!API){ setState('لم يُضبط عنوان الخادم', 'err'); return; }
    if (!silent) setState('جارٍ التحميل…');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(API, { headers: headers(), signal: ctl.signal, cache: 'no-store' });
      clearTimeout(timer);
      if (r.status === 401){
        setState('الغرفة تحتاج رابط الدخول', 'err');
        if (!silent && !logEl.querySelector('.note-line')) notice('افتح الغرفة من رابط الدخول الخاص بك، ثم أعد المحاولة.', loadHistory);
        return;
      }
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      const list = Array.isArray(d) ? d : (d.messages || d.items || []);
      const msgs = list.map(norm).filter(Boolean);
      if (!msgs.length){
        setState('لا رسائل بعد');
        if (!silent && !logEl.children.length) notice('لا توجد رسائل بعد. اكتب أول رسالة إلى المنسّق.');
        return;
      }
      const before = logEl.querySelectorAll('.msg').length;
      msgs.forEach(apply);
      const after = logEl.querySelectorAll('.msg').length;
      if (silent && after === before) return;
      if (!toggle.classList.contains('has-new')) setState('متصل');
    } catch (e){
      clearTimeout(timer);
      const off = !navigator.onLine;
      setState(off ? 'انقطع الاتصال' : 'تعذّر التحميل', 'err');
      if (!silent) notice(off ? 'انقطع الاتصال بالشبكة. تحقّق من الاتصال ثم أعد المحاولة.' : 'تعذّر جلب المحادثة من الخادم.', loadHistory);
    }
  }

  /* سؤال دوري لا يتوقّف لأن اللوحة مطويّة: الردّ يجب أن يظهر من نفسه،
     ومطويّة أو مفتوحة لا يهم — الردّ الذي وُجد ولم يظهر كأنه لم يوجد. */
  function scheduleNext(){
    clearTimeout(pollTimer);
    const delay = Date.now() < fastUntil ? POLL_FAST_MS : POLL_MS;
    pollTimer = setTimeout(async () => {
      if (document.visibilityState === 'visible') await loadHistory(true);
      scheduleNext();
    }, delay);
  }
  function startPolling(){
    if (pollTimer || !API) return;
    scheduleNext();
  }
  function stopPolling(){
    if (pollTimer){ clearTimeout(pollTimer); pollTimer = null; }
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
      const echo0 = norm(d && d.user_message);
      const reply0 = norm(d && (d.reply || d.message));
      const ack = reply0 || echo0;
      const isUserEcho = !ack || ack.role === 'user';
      if (isUserEcho){
        /* الرسالة اتخزنت: بتظهر «وصلت للمنسّق»، والردّ بييجي في السؤال اللي بعده */
        const last = [...logEl.querySelectorAll('.msg.me')].pop();
        if (last){
          const st = last.querySelector('.st');
          if (st) st.textContent = statusText(ack && ack.status);
          if (ack && ack.id){ last.dataset.id = ack.id; seen.set(ack.id, last); }
          const mm = last.querySelector('.m');
          if (mm && ack && ack.at){
            mm.textContent = clock(ack.at);
            const sp = document.createElement('span'); sp.className = 'st';
            sp.textContent = statusText(ack.status);
            mm.append(document.createTextNode(' · '), sp);
          }
        }
        setState('وصلت الرسالة · ننتظر ردّ المنسّق');
        fastUntil = Date.now() + 180000;
        startPolling();
        startWaiting();
      } else {
        if (echo0 && echo0.id){
          const mine = [...logEl.querySelectorAll('.msg.me')].pop();
          if (mine && !seen.has(echo0.id)){ mine.dataset.id = echo0.id; seen.set(echo0.id, mine); }
        }
        if (!seen.has(ack.id)) seen.set(ack.id, bubble('coordinator', ack.text, ack.at, { id: ack.id }));
        clearWaiting();
        setState('ردّ المنسّق');
      }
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
    bubble('user', v, null, { status: 'pending' });
    input.value = '';
    send(v);
  });

  function setCollapsed(collapsed){
    panel.classList.toggle('is-collapsed', collapsed);
    document.body.classList.toggle('cc-open', !collapsed);
    toggle.textContent = collapsed ? 'إظهار' : 'إخفاء';
    toggle.setAttribute('aria-expanded', String(!collapsed));
    if (!collapsed){
      toggle.classList.remove('has-new');
      loadHistory(true);
      startPolling();
    }
  }
  toggle.addEventListener('click', () => {
    const collapsed = !panel.classList.contains('is-collapsed');
    setCollapsed(collapsed);
    if (!collapsed) input.focus();
  });

  /* على الموبايل يبدأ مطويًا حتى تبقى الغرفة في شاشة واحدة */
  setCollapsed(false);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible'){ loadHistory(true); startPolling(); }
    else stopPolling();
  });

  window.addEventListener('offline', () => setState('انقطع الاتصال', 'err'));
  window.addEventListener('online', () => { setState('جارٍ التحميل…'); loadHistory(true); startPolling(); });

  const titleEl = panel.querySelector('.cc-id b');
  const roleEl  = panel.querySelector('.cc-id i');
  const ROSTER  = (typeof AGENTS !== 'undefined') ? AGENTS : [];
  function metaFor(id){
    if (id === 'group') return { title:'الاجتماع المجمع', role:'الخمسة معك في اجتماع واحد' };
    const a = ROSTER.find(x => x.id === id);
    return a ? { title:a.name, role:a.role || '' } : { title:'المنسّق', role:'مدير الشركة · يدير الغرفة' };
  }
  function setChannel(id){
    channel = id || 'coordinator';
    API = apiFor(channel);
    const m = metaFor(channel);
    if (titleEl) titleEl.textContent = m.title;
    if (roleEl) roleEl.textContent = m.role;
    document.body.dataset.channel = channel;
    seen.clear();
    [...logEl.querySelectorAll('.msg')].forEach(n => n.remove());
    clearWaiting();
    setState('جارٍ التحميل…');
    loadHistory(false);
    try { localStorage.setItem('asg.channel', channel); } catch(e){}
  }
  window.CoordChat = {
    focus(){ setCollapsed(false); input.focus(); },
    refresh(){ loadHistory(true); },
    setChannel,
    channel(){ return channel; }
  };

  loadHistory(false);
  startPolling();
})();
