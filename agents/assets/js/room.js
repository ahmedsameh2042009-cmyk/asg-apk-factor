/* غرفة الميتينج — design pass only.
   Presence, camera, mic and quick tasks are real. The agents are not connected
   to any model, so every agent line here is a fixed placeholder on purpose. */

const stage      = document.getElementById('stage');
const video      = document.getElementById('cam');
const tilesEl    = document.getElementById('tiles');
const emptyEl    = document.getElementById('emptyRoom');
const presCount  = document.getElementById('presCount');
const presDot    = document.getElementById('presDot');
const roomSub    = document.getElementById('roomSub');
const previewRow = document.getElementById('previewRow');
const capWho     = document.getElementById('capWho');
const capLine    = document.getElementById('capLine');
const capBadge   = document.getElementById('capBadge');
const tasksRow   = document.getElementById('tasksRow');
const msgInput   = document.getElementById('msg');
const micBtn     = document.getElementById('micBtn');
const camBtn     = document.getElementById('camBtn');
const offBtn     = document.getElementById('offBtn');
const offTitle   = document.getElementById('offTitle');
const offBody    = document.getElementById('offBody');
const micPillTxt = document.getElementById('micPillText');
const meterBars  = [...document.querySelectorAll('#meter i')];
const taskModal  = document.getElementById('taskModal');
const taskInput  = document.getElementById('taskInput');

let stream = null;
let micOn = false;
let camOn = false;
let speakerId = null;
let previewAt = null;          // Date, when previewing another time

/* ?at=HH:MM opens the room as if it were that time today (for previewing who shows up) */
(function(){
  const at = new URLSearchParams(location.search).get('at');
  if (at && /^\d{1,2}:\d{2}$/.test(at)){
    const [h,m] = at.split(':').map(Number);
    const d = new Date(); d.setHours(h, m, 0, 0);
    previewAt = d;
  }
})();
let editTasks = false;
let audioCtx = null, analyser = null, meterRaf = 0;

const PLACEHOLDER = {
  amin:  'لو كنت متوصل بإيميلاتك، كنت قريت الجديد ورديت على اللي محتاج رد. دلوقتي دي جملة تجريبية بس.',
  sanad: 'لو كنت متوصل، كنت حوّلت اللي قلته لتذكير بوقت ومتابعة. دلوقتي دي جملة تجريبية بس.',
  yassin:'لو كنت متوصل، كنت قسّمت المذاكرة على أيام وبدأت أشرح. دلوقتي دي جملة تجريبية بس.',
  karim: 'لو كنت متوصل، كنت فتحت المشروع واشتغلت على الخطوة الجاية. دلوقتي دي جملة تجريبية بس.',
  nour:  'لو كنت متوصل، كنت كتبت النص وراجعته قبل ما أسلّمه. دلوقتي دي جملة تجريبية بس.'
};

/* ---------------- presence ---------------- */
function momentNow(){ return previewAt || new Date(); }
function clockOf(d){ return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }

function render(){
  const when = momentNow();
  const present = presentAt(when);
  const running = meetingNow(when);

  presCount.textContent = present.length;
  presDot.className = 'dot-live' + (present.length ? '' : ' is-idle');

  roomSub.textContent = previewAt
    ? `معاينة ${timeLabel(clockOf(previewAt))} · ${dateLabel(todayISO(previewAt))}`
    : (running ? `${running.title} · لحد ${timeLabel(running.to)}` : 'مفيش ميعاد في الوقت ده');

  /* tiles */
  tilesEl.innerHTML = '';
  present.forEach(a => {
    const t = el('button','tile');
    t.type = 'button';
    t.style.setProperty('--accent', a.accent);
    t.dataset.agent = a.id;
    t.setAttribute('aria-label', `اتكلم مع ${a.name}`);

    const img = document.createElement('img');
    img.className = 'face'; img.src = faceOf(a.id,256); img.alt = a.name;
    img.width = 54; img.height = 54; img.loading = 'lazy';

    const bars = el('div','bars');
    bars.append(el('i'), el('i'), el('i'));

    t.append(img, bars, el('h3', null, a.name), el('p','role', a.role), el('span','accent'));
    t.addEventListener('click', () => speak(a.id));
    tilesEl.append(t);
  });

  tilesEl.dataset.count = String(present.length);
  emptyEl.hidden = present.length > 0;
  tilesEl.hidden = present.length === 0;

  if (!present.some(a => a.id === speakerId)) speakerId = present[0] ? present[0].id : null;
  markSpeaking();

  renderPreview();
}

function markSpeaking(){
  [...tilesEl.children].forEach(t => {
    t.classList.toggle('is-speaking', t.dataset.agent === speakerId);
  });
}

function speak(id){
  const a = agentById(id);
  if (!a) return;
  speakerId = id;
  markSpeaking();
  setCaption(a.name, PLACEHOLDER[a.id], { sim:true });
}

function renderPreview(){
  previewRow.innerHTML = '';
  previewRow.append(el('span', null, 'معاينة وقت:'));
  const nowChip = el('button','chip' + (previewAt ? '' : ' is-on'), 'دلوقتي');
  nowChip.type = 'button';
  nowChip.addEventListener('click', () => { previewAt = null; render(); });
  previewRow.append(nowChip);

  meetingsToday().forEach(m => {
    const [h,mi] = m.from.split(':').map(Number);
    const when = new Date(); when.setHours(h, mi + 5, 0, 0);
    const active = previewAt && todayISO(previewAt) === m.date && clockOf(previewAt) === clockOf(when);
    const chip = el('button','chip' + (active ? ' is-on' : ''), timeLabel(m.from));
    chip.type = 'button';
    chip.title = m.title;
    chip.setAttribute('aria-label', `${m.title} · ${timeLabel(m.from)}`);
    chip.addEventListener('click', () => { previewAt = when; render(); });
    previewRow.append(chip);
  });
}

/* ---------------- caption ---------------- */
function setCaption(who, text, opts = {}){
  capWho.textContent = who;
  capLine.textContent = text;
  capLine.classList.toggle('is-you', !!opts.you);
  capBadge.hidden = !!opts.you;
  capBadge.textContent = opts.sim ? 'نموذج' : 'حي';
  capBadge.classList.toggle('is-live', !opts.sim);
}

/* ---------------- camera + mic ---------------- */
const offIcon  = document.getElementById('offIcon');
const offSpin  = document.getElementById('offSpin');

function setLoading(){
  stage.classList.remove('is-off','is-blocked');
  stage.classList.add('is-loading');
  offSpin.hidden = false; offIcon.hidden = true; offBtn.hidden = true;
  offTitle.textContent = 'بفتح الكاميرا…';
  offBody.textContent = 'لو المتصفح سألك عن إذن الكاميرا، اختار السماح.';
}

function setBlocked(title, body){
  stage.classList.remove('is-loading');
  stage.classList.add('is-blocked');
  offSpin.hidden = true; offIcon.hidden = false; offBtn.hidden = false;
  offTitle.textContent = title;
  offBody.textContent = body;
  offBtn.textContent = 'جرّب تاني';
  camOn = false;
  camBtn.classList.remove('is-on');
  camBtn.classList.add('is-off');
  document.getElementById('camDot').className = 'dot-live is-idle';
}

async function startCamera(){
  stopStream();
  setLoading();

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
    setBlocked('المتصفح مش سامح بالكاميرا هنا', 'الصفحة لازم تفتح بـ https. لو المشكلة مستمرة، الغرفة شغالة من غير كاميرا.');
    return;
  }
  const ask = opts => Promise.race([
    navigator.mediaDevices.getUserMedia(opts),
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 7000))
  ]);
  try{
    stream = await ask({
      video:{ facingMode:'user', width:{ideal:1280}, height:{ideal:720} },
      audio:{ echoCancellation:true, noiseSuppression:true }
    });
  }catch(err){
    try{
      stream = await ask({ video:{ facingMode:'user' } });
    }catch(err2){
      stream = null;
      setBlocked('مش قادر أفتح الكاميرا', 'المتصفح رفض الإذن أو مفيش كاميرا. اسمح بالكاميرا من إعدادات الموقع وجرّب تاني — أو كمّل من غيرها.');
      return;
    }
  }

  video.srcObject = stream;
  try{ await video.play(); }catch(e){}
  stage.classList.remove('is-loading');
  offSpin.hidden = true; offIcon.hidden = false; offBtn.hidden = false;

  camOn = stream.getVideoTracks().length > 0;
  micOn = stream.getAudioTracks().length > 0;
  syncCamBtn(); syncMicBtn();
  if (micOn) startMeter();
}

function stopStream(){
  if (stream){ stream.getTracks().forEach(t => t.stop()); stream = null; }
  stopMeter();
}

function syncCamBtn(){
  camBtn.classList.toggle('is-on', camOn);
  camBtn.classList.toggle('is-off', !camOn);
  camBtn.setAttribute('aria-pressed', String(camOn));
  const blocked = stage.classList.contains('is-blocked');
  stage.classList.toggle('is-off', !camOn && !blocked && !stage.classList.contains('is-loading'));
  document.getElementById('camDot').className = 'dot-live' + (camOn ? '' : ' is-idle');
  if (!camOn && !blocked){
    offTitle.textContent = 'الكاميرا مقفولة';
    offBody.textContent = 'تقدر تشغّلها من الزرار اللي تحت. الغرفة شغالة عادي من غير كاميرا.';
    offBtn.textContent = 'شغّل الكاميرا';
    offBtn.hidden = false; offSpin.hidden = true; offIcon.hidden = false;
  }
}

function syncMicBtn(){
  micBtn.classList.toggle('is-on', micOn);
  micBtn.classList.toggle('is-off', !micOn);
  micBtn.setAttribute('aria-pressed', String(micOn));
  micPillTxt.textContent = micOn ? 'الميك شغال' : 'الميك مقفول';
  if (!micOn) meterBars.forEach(b => b.style.height = '3px');
}

async function toggleMic(){
  if (stream && stream.getAudioTracks().length){
    micOn = !micOn;
    stream.getAudioTracks().forEach(t => t.enabled = micOn);
  } else {
    try{
      const a = await navigator.mediaDevices.getUserMedia({ audio:true });
      if (stream) a.getAudioTracks().forEach(t => stream.addTrack(t));
      else { stream = a; video.srcObject = stream; }
      micOn = true;
      startMeter();
    }catch(e){
      toast('المتصفح رفض الميك. اسمح بيه من إعدادات الموقع.');
      micOn = false;
    }
  }
  syncMicBtn();
}

function toggleCam(){
  if (!stream || !stream.getVideoTracks().length){ startCamera(); return; }
  camOn = !camOn;
  stream.getVideoTracks().forEach(t => t.enabled = camOn);
  syncCamBtn();
}

function startMeter(){
  stopMeter();
  try{
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const src = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    const buf = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i=0;i<buf.length;i++){ const v = (buf[i]-128)/128; sum += v*v; }
      const rms = Math.sqrt(sum/buf.length);
      const lvl = Math.min(1, rms*7);
      meterBars.forEach((b,i) => {
        const h = 3 + Math.round(lvl * 10 * (0.55 + 0.45*Math.sin((i+1)*1.3)));
        b.style.height = Math.max(3, Math.min(12, h)) + 'px';
      });
      meterRaf = requestAnimationFrame(tick);
    };
    tick();
  }catch(e){}
}
function stopMeter(){
  if (meterRaf) cancelAnimationFrame(meterRaf);
  meterRaf = 0;
  if (audioCtx){ try{ audioCtx.close(); }catch(e){} audioCtx = null; }
}

/* ---------------- quick tasks ---------------- */
let editingIndex = -1;

function renderTasks(){
  [...tasksRow.querySelectorAll('.chip')].forEach(n => n.remove());
  const list = loadTasks();

  list.forEach((label, i) => {
    const chip = el('button','chip' + (editTasks ? ' edit' : ''));
    chip.type = 'button';
    chip.append(el('span','lbl', label));
    if (editTasks){
      const x = el('span','x','×');
      chip.append(x);
      chip.addEventListener('click', () => { editingIndex = i; openTaskModal(label); });
    } else {
      chip.addEventListener('click', () => {
        msgInput.value = label;
        msgInput.focus();
        toast('المهمة جاهزة — اضغط إرسال عشان تبعتها');
      });
    }
    tasksRow.append(chip);
  });

  const add = el('button','chip add','+ مهمة');
  add.type = 'button';
  add.addEventListener('click', () => { editingIndex = -1; openTaskModal(''); });
  tasksRow.append(add);

  document.getElementById('editTasks').textContent = editTasks ? 'خلصت' : 'تعديل';
}

function openTaskModal(value){
  taskInput.value = value || '';
  taskModal.classList.add('is-open');
  setTimeout(() => taskInput.focus(), 40);
}
function closeTaskModal(){ taskModal.classList.remove('is-open'); }

document.getElementById('editTasks').addEventListener('click', () => { editTasks = !editTasks; renderTasks(); });
document.getElementById('taskCancel').addEventListener('click', closeTaskModal);
taskModal.addEventListener('click', e => { if (e.target === taskModal) closeTaskModal(); });
document.getElementById('taskSave').addEventListener('click', () => {
  const v = taskInput.value.trim();
  if (!v){ closeTaskModal(); return; }
  const list = loadTasks();
  if (editingIndex >= 0) list[editingIndex] = v; else list.push(v);
  saveTasks(list);
  editingIndex = -1;
  closeTaskModal();
  renderTasks();
  toast('اتحفظت');
});
taskInput.addEventListener('keydown', e => {
  if (e.key === 'Enter'){ e.preventDefault(); document.getElementById('taskSave').click(); }
  if (e.key === 'Escape') closeTaskModal();
});

/* ---------------- message flow (placeholder) ---------------- */
document.getElementById('composer').addEventListener('submit', e => {
  e.preventDefault();
  const text = msgInput.value.trim();
  if (!text) return;
  const present = presentAt(momentNow());
  setCaption('أنت', text, { you:true });
  msgInput.value = '';

  if (!present.length){
    setTimeout(() => setCaption('الغرفة', 'مفيش حد في الغرفة دلوقتي، فمفيش حد هيرد. اتفق على وقت الأول وارجع.', { sim:true }), 500);
    return;
  }
  const target = present.find(a => a.id === speakerId) || present[0];
  setTimeout(() => { speakerId = target.id; markSpeaking(); setCaption(target.name, PLACEHOLDER[target.id], { sim:true }); }, 850);
});

/* ---------------- wiring ---------------- */
micBtn.addEventListener('click', toggleMic);
camBtn.addEventListener('click', toggleCam);
offBtn.addEventListener('click', () => startCamera());
window.addEventListener('pagehide', stopStream);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopMeter(); else if (micOn && stream) startMeter(); });

render();
renderTasks();
startCamera();

const first = presentAt();
if (first.length){
  setCaption(first[0].name, 'أهلاً أحمد. الغرفة دي لسه شكل — مفيش موديل ورا الكلام ده. جرّب اكتب تحت، أو دوس على أي حد في الفريق.', { sim:true });
} else {
  setCaption('الغرفة', 'مفيش حد في الغرفة دلوقتي. اتفق على وقت من صفحة المواعيد وارجع.', { sim:true });
}
