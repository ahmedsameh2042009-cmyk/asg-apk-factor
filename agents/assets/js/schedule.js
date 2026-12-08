/* المواعيد — local only in this pass. */

const picker   = document.getElementById('agentPicker');
const meetList = document.getElementById('meetList');
const meetCount= document.getElementById('meetCount');
const form     = document.getElementById('meetForm');
const dateInp  = document.getElementById('date');
const fromInp  = document.getElementById('from');
const toInp    = document.getElementById('to');
const titleInp = document.getElementById('title');

const params = new URLSearchParams(location.search);
const chosen = new Set(params.get('agent') ? [params.get('agent')] : []);

function nextSlot(){
  const d = new Date();
  d.setMinutes(d.getMinutes() + (30 - (d.getMinutes() % 30)), 0, 0);
  const from = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  d.setHours(d.getHours() + 1);
  const to = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return { from, to };
}

/* --- agent picker --- */
function renderPicker(){
  picker.innerHTML = '';
  AGENTS.forEach(a => {
    const b = el('button','pick' + (chosen.has(a.id) ? ' is-on' : ''));
    b.type = 'button';
    b.setAttribute('aria-pressed', String(chosen.has(a.id)));
    const img = document.createElement('img');
    img.src = faceOf(a.id,256); img.alt = ''; img.width = 22; img.height = 22;
    b.append(img, document.createTextNode(a.name));
    b.addEventListener('click', () => {
      if (chosen.has(a.id)) chosen.delete(a.id); else chosen.add(a.id);
      renderPicker();
    });
    picker.append(b);
  });
  const all = el('button','pick' + (chosen.size === AGENTS.length ? ' is-on' : ''), 'الفريق كله');
  all.type = 'button';
  all.addEventListener('click', () => {
    if (chosen.size === AGENTS.length) chosen.clear();
    else AGENTS.forEach(a => chosen.add(a.id));
    renderPicker();
  });
  picker.append(all);
}

/* --- list --- */
function renderList(){
  const list = loadMeetings().slice().sort((a,b) => (a.date + a.from).localeCompare(b.date + b.from));
  meetList.innerHTML = '';
  meetCount.textContent = list.length ? `${list.length} مواعيد` : '';

  if (!list.length){
    const empty = el('div','card');
    empty.style.padding = '22px';
    empty.style.textAlign = 'center';
    empty.innerHTML = '<p style="font-size:13.5px;color:var(--text-3);line-height:1.8">مفيش مواعيد لسه. اعمل ميعاد من الشمال وهيبان هنا وفي الغرفة.</p>';
    meetList.append(empty);
    return;
  }

  list.forEach(m => {
    const isNow = meetingIsNow(m);
    const row = el('div','meet' + (isNow ? ' is-now' : ''));

    const when = el('div','when');
    when.append(el('p','t num', timeLabel(m.from)), el('p','d', dateLabel(m.date)));

    const mid = el('div','mid');
    const h3 = el('h3', null, m.title || 'اجتماع');
    if (isNow){
      const tag = el('span','tag-now','شغال دلوقتي');
      h3.append(' ', tag);
    }
    const who = el('div','who-row');
    m.agents.forEach(id => {
      const a = agentById(id);
      if (!a) return;
      const im = document.createElement('img');
      im.src = faceOf(id,256); im.alt = a.name; im.title = a.name; im.width = 20; im.height = 20;
      who.append(im);
    });
    who.append(el('span', null, `لحد ${timeLabel(m.to)}`));
    mid.append(h3, who);

    const del = el('button','del');
    del.type = 'button';
    del.setAttribute('aria-label','امسح الميعاد');
    del.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>';
    del.addEventListener('click', () => {
      saveMeetings(loadMeetings().filter(x => x.id !== m.id));
      renderList();
      toast('اتمسح');
    });

    row.append(when, mid, del);
    meetList.append(row);
  });
}

/* --- submit --- */
form.addEventListener('submit', e => {
  e.preventDefault();
  const ids = [...chosen];
  if (!ids.length){ toast('اختار موظف واحد على الأقل'); return; }
  const date = dateInp.value || todayISO();
  const from = fromInp.value;
  const to   = toInp.value;
  if (!from || !to){ toast('حدد من إمتى لإمتى'); return; }
  if (minutesOf(to) <= minutesOf(from)){ toast('وقت النهاية لازم يكون بعد البداية'); return; }

  const title = titleInp.value.trim() || (ids.length === AGENTS.length ? 'اجتماع الفريق' : 'ميعاد مع ' + ids.map(i => agentById(i).name).join(' و '));
  const list = loadMeetings();
  list.push({ id: uid(), title, date, from, to, agents:ids });
  saveMeetings(list);

  titleInp.value = '';
  renderList();
  toast('الميعاد اتحفظ — الغرفة هتفتح عليه');
});

/* --- init --- */
dateInp.value = todayISO();
const slot = nextSlot();
fromInp.value = slot.from;
toInp.value = slot.to;
renderPicker();
renderList();
