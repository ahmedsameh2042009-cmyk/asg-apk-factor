/* موظفين ASG — shared state, storage and small helpers.
   Everything is local for this design pass: no server, no model, no bot. */

const AGENTS = [
  { id:'amin',  name:'أمين',  role:'الإيميلات',  accent:'#2C8078',
    desc:'يقرا إيميلاتك، يرتّب اللي محتاج رد، ويرد بدالك.' },
  { id:'sanad', name:'سند',   role:'التذكيرات',  accent:'#C4762A',
    desc:'يظبّط تذكيراتك ومتابعاتك، ومش بينسى حاجة.' },
  { id:'yassin',name:'ياسين', role:'المذاكرة',   accent:'#3E7350',
    desc:'يقسّم المذاكرة، يشرح، ويسألك لحد ما تفهم.' },
  { id:'karim', name:'كريم',  role:'مشاريع ASG', accent:'#3559B5',
    desc:'يشتغل على مشاريع ASG ويسلّم الشغل جاهز.' },
  { id:'nour',  name:'نور',   role:'الكتابة',    accent:'#A9353F',
    desc:'يكتب النصوص، يراجعها، ويسلّمها بصيغتها النهائية.' }
];

const STORE = { meetings:'asg.meetings.v1', tasks:'asg.tasks.v1' };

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
  const d = new Date(iso + 'T00:00:00');
  const today = todayISO();
  const tomorrow = todayISO(new Date(Date.now() + 86400000));
  if (iso === today) return 'النهاردة';
  if (iso === tomorrow) return 'بكرة';
  const days = ['الأحد','الاتنين','التلات','الأربع','الخميس','الجمعة','السبت'];
  const months = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  return `${days[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]}`;
}

/* ---------- meetings (local only for now) ---------- */
function seedMeetings(){
  const now = new Date();
  const from = new Date(now.getTime() - 20*60000);
  const to   = new Date(now.getTime() + 100*60000);
  return [
    { id:uid(), title:'مراجعة الإيميلات', date:todayISO(now),
      from:`${pad2(from.getHours())}:${pad2(from.getMinutes())}`,
      to:`${pad2(to.getHours())}:${pad2(to.getMinutes())}`,
      agents:['amin','sanad'] },
    { id:uid(), title:'اجتماع الفريق', date:todayISO(now),
      from:'20:00', to:'21:00', agents:AGENTS.map(a => a.id) }
  ];
}
function loadMeetings(){
  try{
    const raw = localStorage.getItem(STORE.meetings);
    if (!raw){ const s = seedMeetings(); localStorage.setItem(STORE.meetings, JSON.stringify(s)); return s; }
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : seedMeetings();
  }catch(e){ return seedMeetings(); }
}
function saveMeetings(list){
  try{ localStorage.setItem(STORE.meetings, JSON.stringify(list)); }catch(e){}
}
function meetingIsNow(m, when = new Date()){
  if (m.date !== todayISO(when)) return false;
  const mins = when.getHours()*60 + when.getMinutes();
  return mins >= minutesOf(m.from) && mins < minutesOf(m.to);
}
function presentAt(when = new Date()){
  const ids = new Set();
  loadMeetings().forEach(m => { if (meetingIsNow(m, when)) m.agents.forEach(a => ids.add(a)); });
  return AGENTS.filter(a => ids.has(a.id));
}
function meetingNow(when = new Date()){
  return loadMeetings().find(m => meetingIsNow(m, when)) || null;
}
function nextMeeting(when = new Date()){
  const today = todayISO(when);
  const mins = when.getHours()*60 + when.getMinutes();
  const list = loadMeetings()
    .filter(m => (m.date > today) || (m.date === today && minutesOf(m.from) > mins))
    .sort((a,b) => (a.date + a.from).localeCompare(b.date + b.from));
  return list[0] || null;
}
function meetingsToday(when = new Date()){
  return loadMeetings().filter(m => m.date === todayISO(when))
    .sort((a,b) => minutesOf(a.from) - minutesOf(b.from));
}

/* ---------- quick tasks ---------- */
function seedTasks(){
  return ['لخّص إيميلات النهاردة','رتّب مذاكرة الأسبوع','فكرة فيديو جديد','راجع ملف العميل'];
}
function loadTasks(){
  try{
    const raw = localStorage.getItem(STORE.tasks);
    if (!raw){ const s = seedTasks(); localStorage.setItem(STORE.tasks, JSON.stringify(s)); return s; }
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : seedTasks();
  }catch(e){ return seedTasks(); }
}
function saveTasks(list){
  try{ localStorage.setItem(STORE.tasks, JSON.stringify(list)); }catch(e){}
}

/* ---------- ui helpers ---------- */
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
