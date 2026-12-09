/* موظفين ASG — shared data, server API and small helpers.
   Presence comes from the backend, never from this browser. */

/* أسماء الشركة في مكان واحد: تعديل سطر واحد لكل اسم. */
const NAMES = {
  mail: 'المُرسِل',
  code: 'المُهندس',
  schedule: 'المُنظِّم',
  projects: 'المُدير',
  assistant: 'المساعد'
};

/* الشركة: أربعة أدوار يقوم بها المنسّق نفسه — شخص واحد بأربع قبعات —
   والخامس مساعد مستقل يعرف صورة الشركة كاملة. لا مفاتيح ولا بيانات دخول هنا. */
const AGENTS = [
  { id:'mail', name:NAMES.mail, role:'البريد', accent:'#C98A5B',
    desc:'أراجع بريدك، وأقرأ الرسائل، وأتصرّف فيها كما تطلب.' },
  { id:'code', name:NAMES.code, role:'البرمجة', accent:'#B9925B',
    desc:'أكتب الكود بنفسي، من غير وسطاء: صفحات ومواقع وإصلاحات.' },
  { id:'schedule', name:NAMES.schedule, role:'المواعيد والتذكيرات', accent:'#A8A27A',
    desc:'أضبط المواعيد والتذكيرات، وأتابعها في وقتها.' },
  { id:'projects', name:NAMES.projects, role:'مدير المشاريع', accent:'#C9B489',
    desc:'أتابع كل مشروع منذ أن بدأت معك، وأرفع لك ما يستحق فقط.',
    projects:['ASG Commons','بوت ASG على تليجرام','تحدّي السرعة','مصنع التطبيقات (APK)','ASG Build','المكتب الافتراضي','غرفة الاجتماعات'] },
  { id:'assistant', name:NAMES.assistant, role:'المساعد', accent:'#8AA79B',
    desc:'مساعد مستقل يعرف صورة الشركة كاملة، وتتحدّث معه عن تطويرها.' }
];

/* the backend may name the supervisor differently; map the likely ids to one */
const AGENT_ALIASES = { supervisor:'supervisor', karim:'supervisor', amin:'amin', moshref:'supervisor', admin:'supervisor', moshrf:'supervisor' };
function canonAgentId(id){
  const k = String(id || '').trim().toLowerCase();
  return AGENT_ALIASES[k] || k;
}

/* ---- backend ---- */
const ASG_API = 'https://gsfopnsiyqiwthfvpbli.supabase.co/functions/v1/agents';

/* the room is open: no key, no passcode. The only header is the device claim
   token, which the server issues once through a link (?claim=<token>). */
function deviceToken(){
  try { return localStorage.getItem('asg.device') || ''; } catch(e){ return ''; }
}

function authHeaders(){
  const h = {};
  const d = deviceToken();
  if (d) h['X-Room-Device'] = d;
  return h;
}

/* a one-time claim link vouches for this device; the token stays on it */
function handleClaimLink(){
  try{
    const u = new URL(location.href);
    const c = u.searchParams.get('claim');
    if (!c) return;
    localStorage.setItem('asg.device', c);
    u.searchParams.delete('claim');
    history.replaceState(null, '', u.pathname + (u.search || '') + (u.hash || ''));
    window.__asgClaimed = true;
  }catch(e){}
}
handleClaimLink();

async function apiGet(path){
  const r = await fetch(ASG_API + path, {
    headers: authHeaders(),
    cache: 'no-store'
  });
  if (!r.ok){
    const err = new Error('http_' + r.status);
    err.status = r.status;
    throw err;
  }
  return r.json();
}
async function apiPost(path, body){
  const r = await fetch(ASG_API + path, {
    method: 'POST',
    headers: Object.assign(authHeaders(), { 'content-type': 'application/json' }),
    body: JSON.stringify(body || {})
  });
  if (!r.ok){
    const err = new Error('http_' + r.status);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

/* who the server says is in the room right now: {present:[{agent,name,...}], upcoming:[...]} */
async function getPresence(){ return apiGet('/api/presence'); }
async function getMeetings(){
  const d = await apiGet('/api/meetings');
  /* only the employees who still exist: a leftover meeting for someone who
     is no longer in the company must not put their name back on the site */
  const ids = AGENTS.map(a => a.id);
  const list = (d && d.meetings) || [];
  return Object.assign({}, d, { meetings: list.filter(m => m && ids.indexOf(m.agent) > -1) });
}

/* الأربعة الأولى شخص واحد: المنسّق، بأربعة أدوار */
const COORD_ROLE_IDS = ['mail','code','schedule','projects'];
const isCoordId = id => id === 'coordinator' || id === 'coord' || id === 'المنسّق';

/* من في الغرفة الآن، من مصدر واحد: in_room هو الأصل، وpresent يبقى مدعومًا
   حتى لا ينكسر شيء قديم، ثم coordinator.in_room كخطّ ثالث. */
function presenceIds(presence){
  const p = presence || {};
  const raw = [];
  if (Array.isArray(p.in_room)) raw.push(...p.in_room);
  if (Array.isArray(p.present)) raw.push(...p.present.map(x => x && (x.agent || x.id || x.name)));
  if (p.coordinator && p.coordinator.in_room) raw.push('coordinator');
  const ids = new Set();
  raw.filter(Boolean).forEach(v => {
    const id = canonAgentId(v);
    if (isCoordId(id)) COORD_ROLE_IDS.forEach(r => ids.add(r));
    else ids.add(id);
  });
  return ids;
}

function presentAgents(presence){
  const ids = presenceIds(presence);
  return AGENTS.filter(a => ids.has(a.id));
}

/* الأشخاص الحقيقيون في الغرفة: المنسّق شخص واحد مهما تعدّدت أدواره */
function presencePeople(presence){
  const p = presence || {};
  const ids = presenceIds(p);
  const names = [];
  if (COORD_ROLE_IDS.some(r => ids.has(r))) names.push('المنسّق');
  if (ids.has('assistant')) names.push(NAMES.assistant);
  const known = new Set([...COORD_ROLE_IDS, 'assistant']);
  const inRoom = Array.isArray(p.in_room) ? p.in_room : [];
  const inNames = Array.isArray(p.in_room_names) ? p.in_room_names : [];
  inRoom.forEach((v, i) => {
    const id = canonAgentId(v);
    if (known.has(id) || isCoordId(id)) return;
    names.push(inNames[i] || String(v));
  });
  return names;
}

/* a tile's face: his portrait when we have one, a monogram when we do not */
function faceNode(a, size){
  const s = size || 54;
  if (a && a.glyph === 'hub'){
    const g = document.createElement('span');
    g.className = 'mono glyph';
    g.style.width = s + 'px';
    g.style.height = s + 'px';
    g.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.1"/><circle cx="12" cy="4.4" r="1.5"/><circle cx="18.6" cy="16" r="1.5"/><circle cx="5.4" cy="16" r="1.5"/><path d="M12 7.5v1.4M13.9 14.1l3.2 1.2M10.1 14.1l-3.2 1.2"/></svg>';
    g.setAttribute('aria-hidden','true');
    return g;
  }
  if (a && a.avatar === false){
    const m = document.createElement('span');
    m.className = 'mono';
    m.style.width = s + 'px';
    m.style.height = s + 'px';
    m.style.fontSize = Math.round(s * 0.42) + 'px';
    m.textContent = a.mono || (a.name || '').slice(0, 1);
    m.setAttribute('aria-hidden', 'true');
    return m;
  }
  const img = document.createElement('img');
  img.className = 'face';
  img.src = faceOf(a.id, 256);
  img.alt = a.name;
  img.width = s; img.height = s;
  img.loading = 'lazy';
  return img;
}
function upcomingLine(presence){
  const up = (presence && presence.upcoming) || [];
  if (!up.length) return '';
  const m = up[0];
  const who = (m.name || (agentById(m.agent) || {}).name || '');
  return `${m.title || 'ميعاد'} · ${who} ${m.from ? 'من ' + m.from : ''}`.trim();
}

/* ---- quick tasks (his own, stay on the device) ---- */
const TASKS_KEY = 'asg.tasks.v1';

const pad2 = n => String(n).padStart(2,'0');
const uid = () => Math.random().toString(36).slice(2,9);
const agentById = id => AGENTS.find(a => a.id === id);
/* الوجوه: شعار البرمجة الهندسي يُحمَّل PNG (أحدّ في ٤٠ بكسل)، والباقي صور JPG */
const FACE_EXT = { code: 'png' };
const faceOf = (id, size) => `assets/img/${id}-${size||256}.${FACE_EXT[id] || 'jpg'}`;

function todayISO(d = new Date()){
  return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
}
function minutesOf(hhmm){
  const [h,m] = String(hhmm).split(':').map(Number);
  return (h||0)*60 + (m||0);
}
function timeLabel(hhmm){
  const [h,m] = String(hhmm).split(':').map(Number);
  const period = h < 12 ? 'ص' : 'م';
  let hh = h % 12; if (hh === 0) hh = 12;
  return `${hh}:${pad2(m)} ${period}`;
}
function dateLabel(iso){
  if (!iso) return '';
  const d = new Date(String(iso).length > 10 ? iso : iso + 'T00:00:00');
  const day = todayISO(d);
  if (day === todayISO()) return 'النهاردة';
  const tomorrow = new Date(Date.now() + 86400000);
  if (day === todayISO(tomorrow)) return 'بكرة';
  const days = ['الأحد','الاتنين','التلات','الأربع','الخميس','الجمعة','السبت'];
  const months = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  return `${days[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]}`;
}

function seedTasks(){
  return ['لخّص إيميلات اليوم','رتّب جدول مذاكرة الأسبوع','فكرة فيديو جديدة','راجع ملف العميل'];
}
/* the chips used to be seeded in Egyptian Arabic; a device that still has the
   untouched old list is moved to the standard Arabic one */
const OLD_SEED = ['لخّص إيميلات النهاردة','رتّب مذاكرة الأسبوع','فكرة فيديو جديد','راجع ملف العميل'];
function loadTasks(){
  try{
    const raw = localStorage.getItem(TASKS_KEY);
    if (!raw){ const s = seedTasks(); localStorage.setItem(TASKS_KEY, JSON.stringify(s)); return s; }
    const list = JSON.parse(raw);
    if (Array.isArray(list) && list.length === OLD_SEED.length && list.every((t,i) => t === OLD_SEED[i])){
      const s = seedTasks(); saveTasks(s); return s;
    }
    return Array.isArray(list) ? list : seedTasks();
  }catch(e){ return seedTasks(); }
}
function saveTasks(list){
  try{ localStorage.setItem(TASKS_KEY, JSON.stringify(list)); }catch(e){}
}

/* ---- ui helpers ---- */
function toast(msg){
  let el = document.querySelector('.toast');
  if (!el){
    el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<div class="in"></div>';
    document.body.appendChild(el);
  }
  el.querySelector('.in').textContent = msg;
  el.classList.add('is-on');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('is-on'), 2400);
}
function el(tag, cls, text){
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
