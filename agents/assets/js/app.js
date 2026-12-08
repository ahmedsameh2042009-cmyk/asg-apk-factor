/* موظفين ASG — shared data, server API and small helpers.
   Presence comes from the backend, never from this browser. */

/* One employee only, by his instruction at 12:47 AM on Dec 9: أمين is the
   whole company now. The other four are gone from every view on the site.
   Their avatars are still in assets/img, unused, nothing deleted. */
const AGENTS = [
  { id:'amin',  name:'أمين',  role:'الإيميلات',  accent:'#2C8078',
    desc:'يقرا إيميلاتك، يرتّب اللي محتاج رد، ويرد بدالك.' }
];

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

function presentAgents(presence){
  const ids = new Set(((presence && presence.present) || []).map(p => p.agent));
  return AGENTS.filter(a => ids.has(a.id));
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
const faceOf = (id, size) => `assets/img/${id}-${size||256}.jpg`;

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
  return ['لخّص إيميلات النهاردة','رتّب مذاكرة الأسبوع','فكرة فيديو جديد','راجع ملف العميل'];
}
function loadTasks(){
  try{
    const raw = localStorage.getItem(TASKS_KEY);
    if (!raw){ const s = seedTasks(); localStorage.setItem(TASKS_KEY, JSON.stringify(s)); return s; }
    const list = JSON.parse(raw);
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
