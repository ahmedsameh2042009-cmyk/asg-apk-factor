/* المساعد في الغرفة — حاضر دائمًا، تقريره ظاهر من أول دخول.
   GET  {base}/svc/assistant/greeting            → تقرير الحالة (من سجل العمل الحقيقي)
   POST {base}/svc/assistant/chat {"message":"…"} → رد المساعد
   base افتراضيًا ASG_API، ويمكن تجاوزه من الرابط: ?api=<base>
   الصفحة لا تخترع تقريرًا: لو مفيش تقرير، تقول ذلك بصراحة. */
(function(){
  const box = document.getElementById('assistBlock');
  if (!box) return;
  const report = document.getElementById('asReport');
  const stateEl= document.getElementById('asState');
  const form   = document.getElementById('asForm');
  const input  = document.getElementById('asInput');
  const sendBt = document.getElementById('asSend');
  const toggle = document.getElementById('asToggle');

  const qs = new URLSearchParams(location.search);
  const rawBase = (qs.get('api') || (typeof ASG_API === 'string' ? ASG_API : '')).replace(/\/+$/, '');
  const API = rawBase || '';
  const AR='٠١٢٣٤٥٦٧٨٩';
  const ar = v => String(v).replace(/[0-9]/g, d => AR[+d]);
  const clock = () => { const d=new Date(); return ar(d.getHours())+':'+ar(String(d.getMinutes()).padStart(2,'0')); };

  function setState(t, err){ stateEl.textContent = t; stateEl.classList.toggle('err', !!err); }
  function headers(){
    const h = {'Content-Type':'application/json'};
    const t = (typeof deviceToken === 'function' && deviceToken()) || '';
    if (t) h['X-Room-Device'] = t;
    return h;
  }
  function line(text, cls){
    const p = document.createElement('p');
    p.className = 'as-line' + (cls ? ' ' + cls : '');
    p.textContent = String(text == null ? '' : text).replace(/\*\*/g, '');
    report.append(p);
    return p;
  }
  function pickText(d){
    if (!d) return '';
    if (typeof d === 'string') return d.trim();
    const v = d.greeting || d.report || d.text || d.message || d.reply || d.summary;
    if (typeof v === 'string') return v.trim();
    if (v && typeof v === 'object' && typeof v.text === 'string') return v.text.trim();
    return '';
  }

  async function loadReport(silent){
    if (!API){ setState('لم يُضبط عنوان الخادم', true); report.innerHTML=''; line('لا يوجد تقرير بعد.'); return; }
    if (!silent){ setState('جارٍ التحميل…'); report.innerHTML=''; }
    const ctl = new AbortController();
    const timer = setTimeout(()=>ctl.abort(), 15000);
    try {
      const r = await fetch(API + '/svc/assistant/greeting', {headers: headers(), signal: ctl.signal, cache:'no-store'});
      clearTimeout(timer);
      if (r.status === 401){ setState('يحتاج رابط الدخول', true); report.innerHTML=''; line('افتح الغرفة من رابط الدخول ليظهر تقرير المساعد.'); return; }
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      const text = pickText(d);
      report.innerHTML = '';
      if (!text){ setState('لا تقرير بعد'); line('لا يوجد تقرير بعد. سيظهر هنا ملخّص ما أُنجز، وما هو جديد، وأين وصلنا.'); return; }
      text.split(/\n{2,}/).forEach(par => line(par.trim()));
      setState('محدَّث ' + clock());
    } catch(e){
      clearTimeout(timer);
      const off = !navigator.onLine;
      setState(off ? 'انقطع الاتصال' : 'تعذّر التحميل', true);
      report.innerHTML = '';
      line(off ? 'انقطع الاتصال بالشبكة. تحقّق من الاتصال ثم أعد المحاولة.' : 'تعذّر جلب تقرير المساعد.', 'muted');
      const b = document.createElement('button');
      b.type='button'; b.className='retry'; b.textContent='إعادة المحاولة';
      b.addEventListener('click', ()=>loadReport(false));
      report.append(b);
    }
  }

  async function send(text){
    const body = String(text||'').trim();
    if (!body || !API) return;
    sendBt.disabled = true;
    line('أنت: ' + body, 'me');
    input.value = '';
    try {
      const r = await fetch(API + '/svc/assistant/chat', {
        method:'POST', headers: headers(), body: JSON.stringify({message: body})
      });
      if (r.status === 401) throw new Error('401');
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      const reply = pickText(d) || 'لم يصل ردّ.';
      line('المساعد: ' + reply);
      setState('محدَّث ' + clock());
    } catch(e){
      line('المساعد: تعذّر الوصول إليه الآن. أعد المحاولة بعد قليل.', 'muted');
      setState('تعذّر الإرسال', true);
    } finally {
      sendBt.disabled = false;
      input.focus();
      report.scrollTop = report.scrollHeight;
    }
  }

  form.addEventListener('submit', ev => { ev.preventDefault(); send(input.value); });
  toggle.addEventListener('click', () => {
    const collapsed = box.classList.toggle('is-collapsed');
    toggle.textContent = collapsed ? 'إظهار' : 'إخفاء';
    toggle.setAttribute('aria-expanded', String(!collapsed));
    document.body.classList.toggle('as-open', !collapsed);
  });
  if (window.matchMedia('(max-width: 740px)').matches){
    box.classList.add('is-collapsed');
    toggle.textContent = 'إظهار';
    toggle.setAttribute('aria-expanded','false');
  }
  window.addEventListener('online', () => loadReport(true));
  loadReport(false);
})();
