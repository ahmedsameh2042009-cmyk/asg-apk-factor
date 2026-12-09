/* المواعيد — read-only view of the meetings agreed on the server. */

const meetList = document.getElementById('meetList');
const meetCount= document.getElementById('meetCount');

function whenOf(m){
  const d = m.starts_at ? new Date(m.starts_at) : null;
  return {
    date: d ? dateLabel(todayISO(d)) : '',
    from: m.from || (d ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}` : ''),
    to: m.to || ''
  };
}

function renderRows(meetings){
  meetList.innerHTML = '';
  meetCount.textContent = meetings.length ? `${meetings.length} مواعيد` : '';

  if (!meetings.length){
    const empty = el('div','card');
    empty.style.padding = '22px';
    empty.style.textAlign = 'center';
    const p = el('p', null, 'مفيش مواعيد متفق عليها دلوقتي. اتفق مع أي موظف من بوتّه على تليجرام، وهتلاقي الميعاد هنا وفي الغرفة.');
    p.style.cssText = 'font-size:13.5px;color:var(--text-3);line-height:1.9';
    empty.append(p);
    meetList.append(empty);
    return;
  }

  meetings.forEach(m => {
    const w = whenOf(m);
    const now = Date.now();
    const isNow = m.starts_at && m.ends_at && now >= Date.parse(m.starts_at) && now < Date.parse(m.ends_at);

    const row = el('div','meet' + (isNow ? ' is-now' : ''));
    const when = el('div','when');
    when.append(el('p','t num', w.from ? timeLabel(w.from) : ''), el('p','d', w.date));

    const mid = el('div','mid');
    const h3 = el('h3', null, m.title || 'ميعاد');
    if (isNow) h3.append(' ', el('span','tag-now','شغال دلوقتي'));
    const who = el('div','who-row');
    const a = agentById(m.agent);
    if (a){
      const im = document.createElement('img');
      if (a.avatar === false){ const m = document.createElement('span'); m.className='mono'; m.style.width='20px'; m.style.height='20px'; m.style.fontSize='9px'; m.textContent = a.mono || a.name.slice(0,1); im.replaceWith(m); }
      else { im.src = faceOf(a.id,256); im.alt = a.name; im.title = a.name; im.width = 20; im.height = 20; }
      who.append(im, el('span', null, a.name));
    }
    if (w.to) who.append(el('span', null, `· لحد ${timeLabel(w.to)}`));
    mid.append(h3, who);

    const del = el('button','del');
    del.type = 'button';
    del.setAttribute('aria-label','الغي الميعاد');
    del.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>';
    del.addEventListener('click', async () => {
      if (!confirm('تلغي الميعاد ده؟ الموظف هيخرج من الغرفة على طول.')) return;
      del.disabled = true;
      try{
        await apiPost('/api/meeting/cancel', { id: m.id });
        toast('الميعاد اتلغى');
        load();
      }catch(e){
        del.disabled = false;
        toast(e.status === 404 ? 'الميعاد مش موجود' : 'مش قادر ألغي دلوقتي، جرّب تاني');
      }
    });

    row.append(when, mid, del);
    meetList.append(row);
  });
}

function renderError(status){
  meetList.innerHTML = '';
  meetCount.textContent = '';
  const box = el('div','card');
  box.style.padding = '22px';
  box.style.textAlign = 'center';
  const p = el('p', null, status === 429
    ? 'في طلبات كتير في الدقيقة. استنى شوية وجرّب تحديث الصفحة.'
    : (status === 401
      ? 'السيرفر رفض الطلب (401). جرّب تحديث الصفحة بعد شوية.'
      : 'مش قادر أجيب المواعيد من السيرفر دلوقتي. جرّب تحديث الصفحة.'));
  p.style.cssText = 'font-size:13.5px;color:var(--text-3);line-height:1.9';
  box.append(p);
  meetList.append(box);
}

async function load(){
  try{
    const data = await getMeetings();
    renderRows((data.meetings || []).slice().sort((a,b) => (a.starts_at||'').localeCompare(b.starts_at||'')));
  }catch(e){
    renderError(e.status);
  }
}

load();
setInterval(load, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
