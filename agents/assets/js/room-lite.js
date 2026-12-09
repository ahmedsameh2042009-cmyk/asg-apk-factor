/* الغرفة: صفّ الوجوه (الخمسة + الاجتماع المجمع)، خيط واحد، ومُرسِل واحد.
   هنا: بناء الصفّ، تقرير المساعد داخل خيطه، ونقطة الحضور. النصّ فقط — لا ميكروفون. */
(function(){
  const qs = new URLSearchParams(location.search);
  const BASE = (qs.get('api') || ASG_API).replace(/\/+$/, '');
  const hdr = () => {
    const h = { 'Content-Type':'application/json' };
    const t = (typeof deviceToken === 'function' && deviceToken()) || '';
    if (t) h['X-Room-Device'] = t;
    return h;
  };

  /* المساحة المرئية: مع لوحة المفاتيح يبقى المُرسِل ظاهرًا */
  const root = document.documentElement;
  const sync = () => { if (window.visualViewport) root.style.setProperty('--vvh', window.visualViewport.height + 'px'); };
  sync();
  if (window.visualViewport){
    window.visualViewport.addEventListener('resize', sync);
    window.visualViewport.addEventListener('scroll', sync);
  }

  const facesEl = document.getElementById('faces');
  const asFirst = document.getElementById('asFirst');
  const ROSTER = (typeof AGENTS !== 'undefined') ? AGENTS : [];
  const TILES = ROSTER.map(a => ({ id:a.id, name:a.name, role:a.role || '' }))
    .concat([{ id:'group', name:'المجمع', role:'الخمسة معك', group:true }]);

  const GLYPH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.1"/><circle cx="12" cy="4.4" r="1.5"/><circle cx="18.6" cy="16" r="1.5"/><circle cx="5.4" cy="16" r="1.5"/><path d="M12 7.5v1.4M13.9 14.1l3.2 1.2M10.1 14.1l-3.2 1.2"/></svg>';

  function tileNode(t){
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'face-btn';
    btn.dataset.id = t.id;
    btn.setAttribute('role','tab');
    btn.setAttribute('aria-selected','false');
    btn.setAttribute('aria-label', t.name + (t.role ? ' — ' + t.role : ''));
    if (t.group){
      const g = document.createElement('span');
      g.className = 'fg';
      g.innerHTML = GLYPH;
      btn.append(g);
    } else {
      const img = document.createElement('img');
      img.src = (typeof faceOf === 'function') ? faceOf(t.id, 64) : '';
      img.alt = ''; img.width = 40; img.height = 40;
      btn.append(img);
    }
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = t.name;
    btn.append(n);
    btn.addEventListener('click', () => select(t.id));
    facesEl.append(btn);
    return btn;
  }
  TILES.forEach(tileNode);

  function mark(id){
    [...facesEl.children].forEach(b => {
      const on = b.dataset.id === id;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', String(on));
    });
  }

  let reportLoaded = false, reportText = '';
  async function loadReport(){
    if (reportLoaded) return;
    reportLoaded = true;
    try {
      const r = await fetch(BASE + '/svc/assistant/greeting', { headers: hdr(), cache:'no-store' });
      if (r.status === 401){ asFirst.innerHTML = '<b>تقرير المساعد</b>افتح الغرفة من رابط الدخول ليظهر التقرير.'; return; }
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      const text = (d && (d.text || d.greeting || d.report || d.message)) || '';
      reportText = String(text).trim();
      asFirst.innerHTML = '';
      const b = document.createElement('b');
      b.textContent = 'تقرير المساعد';
      asFirst.append(b, document.createTextNode(reportText || 'لا تقرير بعد.'));
    } catch(e){
      asFirst.innerHTML = '<b>تقرير المساعد</b>تعذّر جلبه الآن.';
    }
  }

  function select(id){
    if (window.CoordChat && window.CoordChat.setChannel) window.CoordChat.setChannel(id);
    mark(id);
    asFirst.hidden = id !== 'assistant';
    if (id === 'assistant') loadReport();
    try { localStorage.setItem('asg.channel', id); } catch(e){}
  }

  /* نقطة الحضور في الصفّ: من الخادم فقط */
  async function loadPresence(){
    try {
      const r = await fetch(BASE + '/api/presence', { headers: hdr(), cache:'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      const ids = Array.isArray(d.in_room) ? d.in_room.map(String) : [];
      const anyCoord = ids.some(x => ['coordinator','mail','code','schedule','projects'].includes(x));
      [...facesEl.children].forEach(b => {
        const on = b.dataset.id === 'group'
          ? ids.length > 1
          : (anyCoord && ['mail','code','schedule','projects'].includes(b.dataset.id)) || ids.includes(b.dataset.id);
        b.classList.toggle('is-here', !!on);
      });
      facesEl.title = ids.length ? 'في الغرفة: ' + (Array.isArray(d.in_room_names) ? d.in_room_names.join('، ') : '') : 'لا أحد في الغرفة الآن';
    } catch(e){}
  }

  let start = 'mail';
  try { start = localStorage.getItem('asg.channel') || 'mail'; } catch(e){}
  if (!TILES.some(t => t.id === start)) start = 'mail';
  window.addEventListener('load', () => { select(start); loadPresence(); setInterval(loadPresence, 30000); });
})();
