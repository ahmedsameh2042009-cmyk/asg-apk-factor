/* غرفة الميتينج — presence comes from the server (GET /api/presence).
   The browser never decides who is in the room. Replies are still fixed
   placeholder lines in this pass; the streaming endpoint is not wired yet. */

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
const offIcon    = document.getElementById('offIcon');
const offSpin    = document.getElementById('offSpin');
const micPillTxt = document.getElementById('micPillText');
const meterBars  = [...document.querySelectorAll('#meter i')];
const taskModal  = document.getElementById('taskModal');
const taskInput  = document.getElementById('taskInput');

let stream = null;
let micOn = false;
let currentCamId = null;
const camPick = document.getElementById('camPick');
let camOn = false;
let speakerId = null;
let previewAt = null;          // Date, when previewing another time today
let presence = null;           // last server payload
let meetings = [];             // server meetings (all, filtered per use)
let loading = true;
let loadError = null;
let authError = false;
let audioCtx = null, analyser = null, meterRaf = 0;

let sending = false;
const sendBtn = document.querySelector('.send');

/* ---------------- server presence ---------------- */
function clockOf(d){ return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }

function agentsAt(when){
  const t = when.getTime();
  const ids = new Set();
  meetings.forEach(m => {
    const s = Date.parse(m.starts_at), e = Date.parse(m.ends_at);
    if (!isNaN(s) && !isNaN(e) && t >= s && t < e) ids.add(m.agent);
  });
  return AGENTS.filter(a => ids.has(a.id));
}

/* المنسّق شخص واحد: أدواره الأربعة تُجمع في مشارك واحد في الغرفة */
const COORD_TILE = { id:'coordinator', name:'المنسّق', role:'مدير الشركة · يدير الغرفة', glyph:'hub', avatar:false, always:true };
function roomPresent(){
  const list = presentAgents(presence);
  const hasCoord = list.some(a => ['mail','code','schedule','projects'].includes(a.id));
  const rest = list.filter(a => !['mail','code','schedule','projects'].includes(a.id));
  return hasCoord ? [COORD_TILE, ...rest] : rest;
}
function currentPresent(){
  if (previewAt) return agentsAt(previewAt);
  return roomPresent();
}

function meetingLabel(when){
  const t = when.getTime();
  const m = meetings.find(x => {
    const s = Date.parse(x.starts_at), e = Date.parse(x.ends_at);
    return !isNaN(s) && !isNaN(e) && t >= s && t < e;
  });
  return m || null;
}

function render(){
  const present = currentPresent();
  const when = previewAt || new Date();
  const running = previewAt ? meetingLabel(when) : ((presence && presence.present) || [])[0];

  presCount.textContent = present.length;
  const presBadge = presCount.parentElement;
  if (presBadge){
    presCount.hidden = present.length === 0;
    presBadge.lastChild.textContent = present.length ? ' في الغرفة' : 'الغرفة مفتوحة';
  }
  presDot.className = 'dot-live' + (present.length ? '' : ' is-idle');

  const sp = document.getElementById('stagePresence');
  if (sp){
    if (previewAt) sp.textContent = 'معاينة لوقت آخر، وليست الغرفة الآن';
    else if (loadError) sp.textContent = 'تعذّر قراءة الحضور الآن';
    else if (present.length) sp.textContent = 'في الغرفة الآن: ' + present.map(a => a.name || a.title || a.id).join('، ');
    else sp.textContent = 'المنسّق ليس في الغرفة الآن · الموعد يُتفق عليه من بوتّه';
  }

  if (previewAt){
    roomSub.textContent = `معاينة ${timeLabel(clockOf(previewAt))} · ${dateLabel(todayISO(previewAt))}`;
  } else if (loadError === 401){
    roomSub.textContent = 'رفض الخادم الطلب';
  } else if (loadError){
    roomSub.textContent = 'تعذّر الوصول إلى الخادم';
  } else if (running){
    roomSub.textContent = `${running.title || 'موعد'} · حتى ${running.to || ''}`.trim();
  } else if (presence && presence.coordinator && presence.coordinator.in_room){
    const u = new Date(presence.coordinator.until || '');
    roomSub.textContent = isNaN(u.getTime()) ? 'المنسّق في الغرفة الآن' : `المنسّق في الغرفة · حتى ${timeLabel(clockOf(u))}`;
  } else {
    roomSub.textContent = 'لا يوجد موعد في هذا الوقت';
  }

  tilesEl.innerHTML = '';
  present.forEach(a => {
    const t = el('button','tile');
    t.type = 'button';
    t.style.setProperty('--accent', a.accent);
    t.dataset.agent = a.id;
    if (a.always){
      t.classList.add('tile--coord');
      t.setAttribute('aria-label', a.name + ' — ' + a.desc);
    } else {
      t.setAttribute('aria-label', `تحدّث مع ${a.name}`);
    }

    const img = faceNode(a, 54);

    const bars = el('div','bars');
    bars.append(el('i'), el('i'), el('i'));

    const think = el('span','think');
    think.setAttribute('aria-hidden','true');
    think.append(el('i'), el('i'), el('i'), el('b', null, a.name + ' يفكّر'));
    t.append(img, bars, think, el('h3', null, a.name), el('p','role', a.role), el('span','accent'));
    if (a.always) t.addEventListener('click', () => { if (window.CoordChat) window.CoordChat.focus(); });
    else t.addEventListener('click', () => speak(a.id));
    tilesEl.append(t);
  });

  if (thinkingId) markThinking(thinkingId);
  tilesEl.dataset.count = String(present.length);
  const staff = present.filter(a => !a.always);
  emptyEl.hidden = true; /* الغرفة فيها المنسّق والمساعد دائمًا؛ لا كارت فراغ */
  /* كارت واحد لا يحتاج صفًّا للاختيار: الاختيار يبدأ من مشاركَيْن */
  tilesEl.hidden = present.length < 2;

  if (staff.length === 0){
    emptyEl.querySelector('h3').textContent = loadError === 401 ? 'رفض الخادم الطلب' : (loadError ? 'تعذّر الوصول إلى الخادم' : 'لا يوجد موظف في الغرفة الآن');
    emptyEl.querySelector('p').textContent = loadError
      ? 'تأخذ الغرفة الحضور من الخادم، وقد فشل الاتصال. حدّث الصفحة بعد قليل.'
      : 'تفتح الغرفة على المنسّق عند وجود موعد اتفقت عليه في بوتّه، في وقته. من غير موعد لا يكون موجودًا — لا يظهر باهتًا، بل لا يظهر إطلاقًا.';
    emptyEl.querySelector('.btn').textContent = loadError ? 'حاول مرة أخرى' : 'المواعيد';
    emptyEl.querySelector('.btn').setAttribute('href', loadError ? '#' : 'schedule.html');
    emptyEl.querySelector('.btn').onclick = loadError
      ? (e => { e.preventDefault(); loading = true; refresh(); })
      : null;
  }

  if (!present.some(a => a.id === speakerId && !a.always)) speakerId = (present.find(a => !a.always) || {}).id || null;
  markSpeaking();
  renderPreview();
}

function markSpeaking(){
  [...tilesEl.children].forEach(t => t.classList.toggle('is-speaking', t.dataset.agent === speakerId));
}

/* the free model tier can take a while: show that the agent is working, and
   clear it the moment his voice actually starts */
let thinkingId = null;
function markThinking(agentId){
  thinkingId = agentId || null;
  [...tilesEl.children].forEach(t => {
    const on = !!thinkingId && t.dataset.agent === thinkingId;
    t.classList.toggle('is-thinking', on);
    t.setAttribute('aria-busy', on ? 'true' : 'false');
  });
}

function speak(id){
  const a = agentById(id);
  if (!a) return;
  speakerId = id;
  markSpeaking();
  setCaption('الغرفة', `تتحدّث الآن مع ${a.name} — اكتب رسالتك في الأسفل.`, { quiet:true });
}

function renderPreview(){
  const today = todayISO();
  const todays = meetings.filter(m => m.starts_at && todayISO(new Date(m.starts_at)) === today);
  previewRow.innerHTML = '';
  if (!todays.length){
    previewRow.hidden = true;
    return;
  }
  previewRow.hidden = false;
  previewRow.append(el('span', null, 'معاينة الوقت:'));

  const nowChip = el('button','chip' + (previewAt ? '' : ' is-on'), 'الآن');
  nowChip.type = 'button';
  nowChip.addEventListener('click', () => { previewAt = null; render(); });
  previewRow.append(nowChip);

  todays.forEach(m => {
    const at = new Date(Date.parse(m.starts_at) + 5*60000);
    const active = previewAt && Math.abs(previewAt.getTime() - at.getTime()) < 60000;
    const chip = el('button','chip' + (active ? ' is-on' : ''), timeLabel(m.from || clockOf(at)));
    chip.type = 'button';
    chip.title = m.title || '';
    chip.addEventListener('click', () => { previewAt = at; render(); });
    previewRow.append(chip);
  });
}

async function refresh(){
  try{
    const [p, m] = await Promise.all([
      getPresence(),
      getMeetings().catch(() => ({ meetings: [] }))
    ]);
    presence = p;
    meetings = (m && m.meetings) || [];
    loadError = null;
  }catch(e){
    loadError = e.status || 'offline';
    if (e && e.status === 401){ authError = true; }
  }
  loading = false;
  render();
}

/* ---------------- caption ---------------- */
const roomEl = document.querySelector('.room');

function setCaption(who, text, opts = {}){
  capWho.textContent = who;
  capLine.textContent = text;
  capLine.classList.toggle('is-you', !!opts.you);
  const quiet = !!(opts.you || opts.quiet);
  capBadge.hidden = quiet;
  if (!quiet){ capBadge.textContent = 'حي'; capBadge.classList.add('is-live'); }
}

/* ---------------- camera + mic ---------------- */
function setLoading(){
  stage.classList.remove('is-off','is-blocked');
  stage.classList.add('is-loading');
  offSpin.hidden = false; offIcon.hidden = true; offBtn.hidden = true;
  offTitle.textContent = 'جارٍ تشغيل الكاميرا…';
  offBody.textContent = 'إن سألك المتصفح عن إذن الكاميرا، فاختر السماح.';
}

function setBlocked(title, body){
  stage.classList.remove('is-loading');
  stage.classList.add('is-blocked');
  offSpin.hidden = true; offIcon.hidden = false; offBtn.hidden = false;
  offTitle.textContent = title;
  offBody.textContent = body;
  offBtn.textContent = 'حاول مرة أخرى';
  camOn = false;
  camBtn.classList.remove('is-on');
  camBtn.classList.add('is-off');
  document.getElementById('camDot').className = 'dot-live is-idle';
}

async function startCamera(){
  stopStream();
  setLoading();

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
    setBlocked('المتصفح لا يسمح بالكاميرا هنا', 'يجب فتح الصفحة عبر https. إن استمرت المشكلة، فالغرفة تعمل بدون كاميرا.');
    return;
  }
  const ask = opts => Promise.race([
    navigator.mediaDevices.getUserMedia(opts),
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 7000))
  ]);
  try{
    const vid = currentCamId
      ? { deviceId:{ exact: currentCamId }, width:{ideal:1280}, height:{ideal:720} }
      : { facingMode:'user', width:{ideal:1280}, height:{ideal:720} };
    stream = await ask({
      video: vid,
      audio:{ echoCancellation:true, noiseSuppression:true }
    });
  }catch(err){
    try{
      stream = await ask({ video: currentCamId ? { deviceId:{ exact: currentCamId } } : { facingMode:'user' } });
    }catch(err2){
      stream = null;
      setBlocked('تعذّر تشغيل الكاميرا', 'رفض المتصفح الإذن أو لا توجد كاميرا. اسمح بالكاميرا من إعدادات الموقع وحاول مرة أخرى — أو تابع بدونها.');
      return;
    }
  }

  video.srcObject = stream;
  try{ await video.play(); }catch(e){}
  stage.classList.remove('is-loading');
  offSpin.hidden = true; offIcon.hidden = false; offBtn.hidden = false;

  camOn = stream.getVideoTracks().length > 0;
  micOn = stream.getAudioTracks().length > 0;
  const track = stream.getVideoTracks()[0];
  if (track && track.getSettings && track.getSettings().deviceId) currentCamId = track.getSettings().deviceId;
  syncCamBtn(); syncMicBtn();
  if (micOn) startMeter();
  refreshCameraList();
}

async function refreshCameraList(){
  if (!camPick || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  let cams = [];
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    cams = devs.filter(d => d.kind === 'videoinput');
  }catch(e){ return; }
  if (cams.length < 2){ camPick.hidden = true; return; }
  const chosen = currentCamId || (cams[0] && cams[0].deviceId) || '';
  camPick.innerHTML = '';
  cams.forEach((c, i) => {
    const o = document.createElement('option');
    o.value = c.deviceId;
    o.textContent = c.label || ('كاميرا ' + (i + 1));
    camPick.append(o);
  });
  camPick.value = chosen;
  camPick.hidden = false;
}

if (camPick) camPick.addEventListener('change', () => {
  currentCamId = camPick.value || null;
  startCamera();
});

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
    offTitle.textContent = 'الكاميرا مغلقة';
    offBody.textContent = 'الغرفة مكان للكلام. اتركها مغلقة وتحدّث بالصوت، أو شغّلها من الزرّ أدناه.';
    offBtn.textContent = 'تشغيل الكاميرا';
    offBtn.hidden = false; offSpin.hidden = true; offIcon.hidden = false;
  }
}

function syncMicBtn(){
  micBtn.classList.toggle('is-on', micOn);
  micBtn.classList.toggle('is-off', !micOn);
  micBtn.setAttribute('aria-pressed', String(micOn));
  micPillTxt.textContent = micOn ? 'الميكروفون يعمل' : 'الميكروفون مغلق';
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
      toast('رفض المتصفح الميكروفون. اسمح به من إعدادات الموقع.');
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
        toast('المهمة جاهزة — اضغط إرسال لإرسالها');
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
let editTasks = false;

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
  toast('تم الحفظ');
});
taskInput.addEventListener('keydown', e => {
  if (e.key === 'Enter'){ e.preventDefault(); document.getElementById('taskSave').click(); }
  if (e.key === 'Escape') closeTaskModal();
});

/* ---------------- voice out: browser speech synthesis ---------------- */
const capVoiceBtn = document.getElementById('capVoice');
const speech = window.speechSynthesis || null;
let voiceOn = true;
try { voiceOn = localStorage.getItem('asg.voice') !== '0'; } catch(e){}
let arVoice = null, speakToken = 0, idleTimer = 0, voiceWarned = false;

function pickArabicVoice(){
  if (!speech) return;
  let vs = [];
  try { vs = speech.getVoices() || []; } catch(e){ vs = []; }
  /* standard Arabic, not the Egyptian voice: ar-SA first, then any Arabic
     voice that is not ar-EG */
  arVoice = vs.find(v => /^ar[-_]?sa/i.test(v.lang))
         || vs.find(v => /^ar/i.test(v.lang) && !/^ar[-_]?eg/i.test(v.lang))
         || vs.find(v => /^ar/i.test(v.lang)) || null;
  if (typeof paintVoice === 'function') paintVoice();
}
if (speech){
  pickArabicVoice();
  const onVoices = () => pickArabicVoice();
  if (speech.addEventListener) speech.addEventListener('voiceschanged', onVoices);
  speech.onvoiceschanged = onVoices;
}

function paintVoice(){
  if (!capVoiceBtn) return;
  capVoiceBtn.classList.toggle('is-off', !voiceOn);
  capVoiceBtn.setAttribute('aria-pressed', String(voiceOn));
  const t = voiceOn ? 'الصوت يعمل — اضغط لإيقافه' : 'الصوت مغلق — اضغط لتشغيله';
  capVoiceBtn.title = t;
  capVoiceBtn.setAttribute('aria-label', t);
}
paintVoice();

if (capVoiceBtn) capVoiceBtn.addEventListener('click', () => {
  voiceOn = !voiceOn;
  try { localStorage.setItem('asg.voice', voiceOn ? '1' : '0'); } catch(e){}
  paintVoice();
  if (!voiceOn){ try { speech && speech.cancel(); } catch(e){} }
  else if (speech && !arVoice){
    setCaption('الغرفة', 'هذا المتصفح لا يجد صوتًا عربيًا. إن خرج الصوت غريبًا فأوقفه من زرّ الصوت.', { quiet:true });
  }
});

function idleCaption(){
  const p = currentPresent();
  setCaption('الغرفة', p.length
    ? 'اضغط الميكروفون وتحدّث، أو اكتب في الأسفل، وستسمعه يرد عليك.'
    : 'لا أحد من الموظفين في الغرفة الآن. الموعد يُتفق عليه من بوت المنسّق على تليجرام.', { quiet:true });
}

let ttsAudio = null, ttsQueue = [], ttsPlaying = false, ttsWaiters = [], spokeAnything = false, speakingName = '';
let speakRate = 1.25;
try { const r0 = parseFloat(localStorage.getItem('asg.rate') || '1.25'); if (r0) speakRate = r0; } catch(e){}

let speechGen = 0, streamAbort = null;

/* barge-in: he talks, the agent stops mid-word and nothing queued survives */
function interruptSpeech(){
  speechGen++;
  ttsQueue.length = 0;
  markThinking(null);
  dropTtsCache();
  try { speech && speech.cancel(); } catch(e){}
  if (ttsAudio){
    try { ttsAudio.pause(); ttsAudio.currentTime = 0; } catch(e){}
    ttsAudio = null;
  }
  ttsPlaying = false;
  if (streamAbort){ try { streamAbort.abort(); } catch(e){} streamAbort = null; }
  const w = ttsWaiters.splice(0);
  w.forEach(fn => fn());
}

function stopSpeech(){ interruptSpeech(); }

function drainSpeech(){
  if (!ttsPlaying && !ttsQueue.length) return Promise.resolve();
  return new Promise(res => ttsWaiters.push(res));
}

/* clause audio is cached by its text, so the next clause can be fetched while
   the current one is still playing and the speech does not stutter */
let ttsCache = new Map();
function fetchTtsUrl(text){
  if (ttsCache.has(text)) return ttsCache.get(text);
  const p = fetch(ASG_API + '/api/tts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: text })
  }).then(res => {
    if (!res.ok) throw new Error('tts_' + res.status);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.indexOf('audio') !== 0) throw new Error('tts_shape');
    return res.blob();
  }).then(blob => URL.createObjectURL(blob))
    .catch(err => { ttsCache.delete(text); throw err; });
  ttsCache.set(text, p);
  if (ttsCache.size > 10){
    const oldest = ttsCache.keys().next().value;
    const url = ttsCache.get(oldest);
    ttsCache.delete(oldest);
    url.then(u => { try { URL.revokeObjectURL(u); } catch(e){} }).catch(() => {});
  }
  return p;
}
function dropTtsCache(){
  const urls = Array.from(ttsCache.values());
  ttsCache.clear();
  urls.forEach(p => p.then(u => { try { URL.revokeObjectURL(u); } catch(e){} }).catch(() => {}));
}

function speakViaServer(text){
  return fetchTtsUrl(text).then(src => new Promise((resolve, reject) => {
    const a = new Audio(src);
    a.playbackRate = speakRate;
    ttsAudio = a;
    const done = ok => { ttsAudio = null; ok ? resolve(true) : reject(new Error('tts_play')); };
    a.onplaying = () => { markThinking(null); };
    a.onended = () => done(true);
    a.onerror = () => done(false);
    a.play().catch(() => done(false));
  }));
}

function speakWithDevice(text, preferArabic){
  if (!speech) return Promise.resolve(false);
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ar-SA';
    if (preferArabic && arVoice) u.voice = arVoice;
    u.rate = speakRate;
    u.pitch = 1;
    let started = false;
    u.onstart = () => { started = true; markThinking(null); };
    u.onend = () => resolve(started);
    u.onerror = () => resolve(false);
    try { speech.speak(u); } catch(e){ resolve(false); }
  });
}

async function pumpSpeech(){
  if (ttsPlaying) return;
  const g = speechGen;
  ttsPlaying = true;
  while (ttsQueue.length){
    if (g !== speechGen) break;
    const t = ttsQueue.shift();
    if (!arVoice && ttsQueue.length) { fetchTtsUrl(ttsQueue[0]).catch(() => {}); }
    setCaption(speakingName || 'الغرفة', 'يتحدّث…', {});
    let ok = false;
    if (arVoice){
      ok = await speakWithDevice(t, true);
    } else {
      try { await speakViaServer(t); ok = true; }
      catch(e){ ok = await speakWithDevice(t, false); }
    }
    if (g !== speechGen) break;
    if (ok) spokeAnything = true;
  }
  ttsPlaying = false;
  const w = ttsWaiters.splice(0);
  w.forEach(fn => fn());
  if (!sending) idleCaption();
}

function enqueueSpeech(text){
  const t = (text || '').trim();
  if (!t || !voiceOn) return;
  ttsQueue.push(t);
  /* warm the next clause while the current one is still talking */
  if (ttsPlaying && !arVoice) { fetchTtsUrl(t).catch(() => {}); }
  pumpSpeech();
}

let sentenceBuf = '';
/* Speak as soon as there is a clause, not a whole sentence: a comma, a
   question mark, a full stop or a line break is enough. Short clauses reach
   /api/tts faster than full sentences, so the first sound starts sooner. */
function flushSentences(force){
  let m;
  const re = /^([\s\S]{6,}?[\.\!\?\؟،,؛;:\n])\s*/;
  while ((m = sentenceBuf.match(re))){
    const chunk = m[1].trim();
    sentenceBuf = sentenceBuf.slice(m[0].length);
    if (chunk) enqueueSpeech(chunk);
  }
  if (force && sentenceBuf.trim()){
    enqueueSpeech(sentenceBuf);
    sentenceBuf = '';
  }
}

const capRateBtn = document.getElementById('capRate');
const RATES = [1, 1.25, 1.5];
function paintRate(){ if (capRateBtn) capRateBtn.textContent = speakRate + '×'; }
paintRate();
if (capRateBtn) capRateBtn.addEventListener('click', () => {
  const i = RATES.indexOf(speakRate);
  speakRate = RATES[(i + 1) % RATES.length] || 1.25;
  try { localStorage.setItem('asg.rate', String(speakRate)); } catch(e){}
  paintRate();
  if (ttsAudio){ try { ttsAudio.playbackRate = speakRate; } catch(e){} }
});

/* ---------------- a reply as a PDF file ---------------- */
const capPdfBtn = document.getElementById('capPdf');
let lastReplyText = '', lastReplyAgent = '';

function looksLikeSummary(t){
  if (!t) return false;
  if (t.length >= 320) return true;
  return /(خلاصة|ملخص|تقرير|قايمة|قائمة)/.test(t);
}

function offerPdf(agentName, text){
  if (!capPdfBtn) return;
  lastReplyText = text || '';
  lastReplyAgent = agentName || '';
  capPdfBtn.hidden = !looksLikeSummary(lastReplyText);
}

if (capPdfBtn) capPdfBtn.addEventListener('click', () => {
  if (!lastReplyText) return;
  const id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try {
    localStorage.setItem('asg.sum.' + id, JSON.stringify({ agent: lastReplyAgent, text: lastReplyText, at: Date.now() }));
  } catch(e){}
  window.open('summary.html?id=' + encodeURIComponent(id), '_blank', 'noopener');
});

function scheduleIdle(ms){
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { if (!sending) idleCaption(); }, ms);
}

/* ---------------- voice in: browser speech recognition ---------------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
let recog = null, listening = false;

function dictationNote(t){ setCaption('الغرفة', t, { quiet:true }); }

function startDictation(){
  if (!SR || listening) return;
  try { recog = new SR(); } catch(e){ return; }
  recog.lang = 'ar-EG';
  recog.interimResults = true;
  recog.continuous = false;
  recog.maxAlternatives = 1;
  recog.onstart = () => {
    listening = true;
    micBtn.classList.add('is-listening');
    micPillTxt.textContent = 'أسمعك…';
    const p = currentPresent();
    const who = p.length ? (p.find(a => a.id === speakerId) || p[0]).name : null;
    setCaption('الغرفة', who ? ('أسمعك… تحدّث مع ' + who) : 'أسمعك…', { quiet:true });
  };
  recog.onspeechstart = () => { interruptSpeech(); };
  recog.onsoundstart = () => { interruptSpeech(); };
  recog.onresult = (e) => {
    let interim = '', final = '';
    for (let i = 0; i < e.results.length; i++){
      const r = e.results[i];
      if (r.isFinal) final += r[0].transcript;
      else interim += r[0].transcript;
    }
    if (interim.trim()) setCaption('أنت', '«' + interim.trim() + '»', { you:true });
    if (final.trim()){
      const said = final.trim();
      setCaption('أنت', '«' + said + '»', { you:true });
      try { recog.stop(); } catch(e){}
      setTimeout(() => sendMessage(said), 120);
    }
  };
  recog.onerror = (e) => {
    const c = e && e.error;
    if (c === 'not-allowed' || c === 'service-not-allowed') dictationNote('المتصفح غير مسموح له باستخدام الميكروفون. اسمح له من إعدادات الموقع وحاول مرة أخرى.');
    else if (c === 'no-speech') dictationNote('لم أسمع شيئًا. حاول مرة أخرى وتحدّث أقرب إلى الميكروفون.');
    else if (c === 'network') dictationNote('تحويل الكلام إلى نص يحتاج إنترنت ولا يعمل الآن. اكتب رسالتك.');
    else dictationNote('تحويل الكلام إلى نص لا يعمل على هذا المتصفح. اكتب رسالتك.');
  };
  recog.onend = () => {
    listening = false;
    micBtn.classList.remove('is-listening');
    micPillTxt.textContent = micOn ? 'الميكروفون يعمل' : 'الميكروفون مغلق';
  };
  try { recog.start(); } catch(e){ listening = false; }
}

function stopDictation(){
  try { recog && recog.stop(); } catch(e){}
  listening = false;
  micBtn.classList.remove('is-listening');
}

/* ---------------- message flow: POST /api/stream ---------------- */
async function streamReply(agent, text, retried){
  const myGen = speechGen;
  streamAbort = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const res = await fetch(ASG_API + '/api/stream', {
    method: 'POST',
    headers: Object.assign(authHeaders(), { 'content-type': 'application/json' }),
    body: JSON.stringify({ agent: agent.id, text }),
    signal: streamAbort ? streamAbort.signal : undefined
  });
  if (res.status === 502 && !retried) return streamReply(agent, text, true);
  if (!res.ok || !res.body) throw Object.assign(new Error('http_' + res.status), { status: res.status });

  return consumeReply(res, agent, myGen);
}

/* reads a streamed reply from any endpoint that answers like /api/stream */
async function consumeReply(res, agent, myGen){
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', reply = '';
  while (true){
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines){
      if (!line.startsWith('data:')) continue;
      let ev;
      try { ev = JSON.parse(line.slice(5).trim()); } catch(e){ continue; }
      if (ev.type === 'delta'){
        if (myGen !== speechGen) return reply;   /* he cut in: drop the rest */
        reply += ev.t;
        sentenceBuf += ev.t;
        flushSentences(false);
      } else if (ev.type === 'done'){
        reply = ev.reply || reply;
        if (myGen === speechGen) flushSentences(true);
        if (ev.meeting) refresh();
      } else if (ev.type === 'error'){
        throw Object.assign(new Error('stream_error'), { status: 'stream' });
      }
    }
  }
  if (!reply) setCaption(agent.name, 'لم يردّ بكلام. حاول مرة أخرى.', { quiet:true });
  return reply;
}

/* ---- send a PDF from the room and let the agent read it back ---- */
const fileBtn = document.getElementById('fileBtn');
const fileIn  = document.getElementById('fileIn');
if (fileBtn && fileIn){
  fileBtn.addEventListener('click', () => fileIn.click());
  fileIn.addEventListener('change', () => {
    const f = fileIn.files && fileIn.files[0];
    fileIn.value = '';
    if (f) sendFile(f);
  });
}

async function sendFile(file){
  if (sending) return;
  const present = currentPresent();
  if (!present.length){
    setCaption('الغرفة', 'لا أحد من الموظفين في الغرفة الآن، فلن يقرأ أحد الملف. اتفق على موعد من بوت المنسّق ثم عُد.', { quiet:true });
    return;
  }
  const isPdf = /pdf$/i.test(file.type || '') || /\.pdf$/i.test(file.name || '');
  if (!isPdf){ setCaption('الغرفة', 'يجب أن يكون الملف PDF.', { quiet:true }); return; }
  if (file.size > 12 * 1024 * 1024){ setCaption('الغرفة', 'حجم الملف أكبر من 12 ميجابايت، صغّره وحاول مرة أخرى.', { quiet:true }); return; }

  /* المنسّق is the only employee now, so a file goes to him */
  const target = present.find(a => a.id === 'amin')
              || present.find(a => a.id === speakerId)
              || present[0];
  speakerId = target.id;
  markSpeaking();

  sending = true;
  sendBtn.disabled = true;
  clearTimeout(idleTimer);
  stopSpeech();
  spokeAnything = false;
  sentenceBuf = '';
  speakingName = target.name;
  markThinking(target.id);
  if (capPdfBtn) capPdfBtn.hidden = true;

  setCaption('أنت', '«أرسلت ملفًا: ' + (file.name || 'ملف') + '»', { you:true });
  await new Promise(r => setTimeout(r, 500));
  setCaption(target.name, 'يقرأ الملف…', {});

  const myGen = speechGen;
  try{
    const fd = new FormData();
    fd.append('file', file, file.name || 'file.pdf');
    fd.append('agent', target.id);
    fd.append('text', 'لخّص هذا الملف');
    const res = await fetch(ASG_API + '/api/file', { method: 'POST', headers: authHeaders(), body: fd });
    if (!res.ok) throw Object.assign(new Error('http_' + res.status), { status: res.status });

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    let reply = '';
    if (ct.indexOf('text/event-stream') > -1){
      reply = await consumeReply(res, target, myGen);
    } else {
      const data = await res.json().catch(() => null);
      reply = (data && (data.reply || data.text || data.summary)) || '';
      if (reply && myGen === speechGen){ sentenceBuf = reply; flushSentences(true); }
    }
    if (myGen !== speechGen) return;
    if (!reply){ setCaption(target.name, 'لم يردّ بشيء على الملف. حاول مرة أخرى.', { quiet:true }); return; }

    offerPdf(target.name, reply);
    await drainSpeech();
    if (myGen !== speechGen) return;
    if (!spokeAnything){ setCaption(target.name, reply, {}); scheduleIdle(9000); }
    else idleCaption();
  }catch(err){
    if (err && (err.name === 'AbortError' || err.status === 'aborted')) return;
    const st = err && err.status;
    if (st === 404) setCaption('الغرفة', 'الخادم لا يستقبل ملفات على هذا المسار بعد (404).', { quiet:true });
    else if (st === 413) setCaption('الغرفة', 'حجم الملف أكبر من الحد الذي يقبله الخادم.', { quiet:true });
    else if (st === 429) setCaption('الغرفة', 'هناك طلبات كثيرة في الدقيقة. انتظر قليلًا وحاول مرة أخرى.', { quiet:true });
    else if (st === 401) setCaption('الغرفة', 'رفض الخادم الطلب (401). حدّث الصفحة.', { quiet:true });
    else setCaption('الغرفة', 'تعذّر إرسال الملف. حاول مرة أخرى.', { quiet:true });
  }finally{
    sending = false;
    sendBtn.disabled = false;
    markThinking(null);
    setTimeout(refreshWork, 900);
  }
}

async function sendMessage(raw){
  const text = (raw || '').trim();
  if (!text || sending) return;

  const present = currentPresent();
  if (!present.length){
    setCaption('الغرفة', 'لا أحد من الموظفين في الغرفة الآن، فلن يردّ أحد. اتفق على موعد من بوت المنسّق ثم عُد.', { quiet:true });
    return;
  }

  const target = present.find(a => a.id === speakerId) || present[0];
  speakerId = target.id;
  markSpeaking();
  msgInput.value = '';

  sending = true;
  sendBtn.disabled = true;
  clearTimeout(idleTimer);
  stopSpeech();
  spokeAnything = false;
  sentenceBuf = '';
  speakingName = target.name;
  markThinking(target.id);
  if (capPdfBtn) capPdfBtn.hidden = true;

  setCaption('أنت', '«' + text + '»', { you:true });
  await new Promise(r => setTimeout(r, 650));
  setCaption(target.name, 'يفكّر…', {});

  try{
    const reply = await streamReply(target, text);
    if (reply){
      offerPdf(target.name, reply);
      await drainSpeech();
      if (!spokeAnything){
        /* no voice at all on this device or from the server: show the words */
        setCaption(target.name, reply, {});
        scheduleIdle(9000);
      } else {
        idleCaption();
      }
    }
  }catch(err){
    if (err && (err.name === 'AbortError' || err.status === 'aborted')) return;
    const st = err && err.status;
    if (st === 429) setCaption('الغرفة', 'هناك رسائل كثيرة في الدقيقة. انتظر قليلًا وحاول مرة أخرى.', { quiet:true });
    else if (st === 401) setCaption('الغرفة', 'رفض الخادم الطلب (401). حدّث الصفحة.', { quiet:true });
    else if (st === 502) setCaption('الغرفة', 'المنسّق غير قادر على الرد الآن. حاول مرة أخرى بعد قليل.', { quiet:true });
    else setCaption('الغرفة', 'حدثت مشكلة في الاتصال. حاول مرة أخرى.', { quiet:true });
  }finally{
    sending = false;
    sendBtn.disabled = false;
    markThinking(null);
    setTimeout(refreshWork, 900);
  }
}

document.getElementById('composer').addEventListener('submit', e => {
  e.preventDefault();
  sendMessage(msgInput.value);
});

/* ---------------- device claim banner ---------------- */
const claimBanner = document.getElementById('claimBanner');
if (claimBanner){
  const hasToken = !!(typeof deviceToken === 'function' && deviceToken());
  if (hasToken){
    const msg = claimBanner.querySelector('span');
    if (msg && !window.__asgClaimed) msg.textContent = 'تم توثيق هذا الجهاز ✓ يستطيع المنسّق قراءة بريدك من داخل الغرفة.';
    claimBanner.hidden = false;
  }
  const closeBtn = document.getElementById('claimClose');
  if (closeBtn) closeBtn.addEventListener('click', () => { claimBanner.hidden = true; });
}

/* ---------------- wiring ---------------- */
micBtn.addEventListener('click', async () => {
  interruptSpeech();                     /* barge-in: stop the agent at once */
  if (listening){ stopDictation(); idleCaption(); return; }
  if (!SR){
    dictationNote('المتصفح ده مش بيدعم تحويل الكلام لنص. اكتب رسالتك، وهتتقرا بصوت عالي.');
    return;
  }
  if (!micOn){
    await toggleMic();
  }
  if (micOn) startDictation();
  else dictationNote('تعذّر فتح الميكروفون. اسمح للموقع باستخدامه وحاول مرة أخرى.');
});
if (!SR){ micBtn.classList.add('is-unsupported'); micBtn.title = 'المتصفح ده مش بيدعم تحويل الكلام لنص'; }
camBtn.addEventListener('click', toggleCam);
offBtn.addEventListener('click', () => startCamera());
window.addEventListener('pagehide', stopStream);
document.addEventListener('visibilitychange', () => {
  if (document.hidden){ stopMeter(); return; }
  if (micOn && stream) startMeter();
  refresh();
  refreshWork();
});

/* ---------------- board: what each agent has in hand (GET /api/work) ---------------- */
const workPanel = document.getElementById('workPanel');
const workList  = document.getElementById('workList');
const workCount = document.getElementById('workCount');
const workHead  = document.getElementById('workHead');
const WORK_LABEL = { new: 'جديد', doing: 'شغال عليه', waiting: 'مستني', done: 'خلص' };
let workItems = [];

function workTime(iso){
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

function renderWork(){
  if (!workPanel) return;
  if (!workItems.length){
    workPanel.hidden = true;
    if (roomEl) roomEl.classList.remove('has-work');
    return;
  }
  workPanel.hidden = false;
  if (roomEl) roomEl.classList.add('has-work');
  const open = workItems.filter(i => i && i.state !== 'done').length;
  workCount.textContent = open
    ? (workItems.length + ' مهمة · ' + open + ' لم تُنجز بعد')
    : (workItems.length + ' مهمة · كلها خلصت');
  workList.textContent = '';
  workItems.forEach(it => {
    if (!it) return;
    const li = document.createElement('li');
    li.className = 'work-item';
    li.dataset.state = it.state || 'new';
    const ag = document.createElement('span');
    ag.className = 'ag';
    ag.textContent = it.agent || '';
    const tm = document.createElement('span');
    tm.className = 'tm';
    tm.textContent = workTime(it.updated_at);
    const ttl = document.createElement('span');
    ttl.className = 'ttl';
    ttl.textContent = it.title || '';
    ttl.title = (it.from ? ('من ' + it.from + ' — ') : '') + (it.title || '');
    const st = document.createElement('span');
    st.className = 'st';
    const dot = document.createElement('i');
    dot.className = 'dot';
    st.append(dot, document.createTextNode(WORK_LABEL[it.state] || 'جديد'));
    li.append(ag, tm, ttl, st);
    workList.append(li);
  });
}

let workBusy = false;
async function refreshWork(){
  if (!workPanel || workBusy) return;
  if (sending || ttsPlaying || listening) return;   /* keep out of the way of the call */
  workBusy = true;
  try{
    const res = await fetch(ASG_API + '/api/work', { headers: authHeaders() });
    if (!res.ok){ workItems = []; renderWork(); return; }
    const data = await res.json();
    const known = AGENTS.map(a => a.name);
    workItems = ((data && Array.isArray(data.items)) ? data.items : [])
      .filter(it => it && (!it.agent || known.indexOf(it.agent) > -1));
    renderWork();
  }catch(e){
    /* no board data: stay hidden rather than put an error inside the call */
  }finally{
    workBusy = false;
  }
}

if (workHead && workPanel){
  let stored = null;
  try { stored = localStorage.getItem('asg.workCollapsed'); } catch(e){}
  /* on a phone the rows start folded so the agent tiles keep their room;
     a tap opens them and the choice is remembered */
  const tight = window.innerWidth < 600 || window.innerHeight < 720;
  const startCollapsed = stored === null ? tight : stored === '1';
  if (startCollapsed){
    workPanel.classList.add('is-collapsed');
    workHead.setAttribute('aria-expanded', 'false');
  }
  workHead.addEventListener('click', () => {
    const collapsed = workPanel.classList.toggle('is-collapsed');
    workHead.setAttribute('aria-expanded', String(!collapsed));
    try { localStorage.setItem('asg.workCollapsed', collapsed ? '1' : '0'); } catch(e){}
  });
}

let roomStarted = false;
function startRoom(){
  if (roomStarted) return;
  roomStarted = true;
  render();
  renderTasks();
  /* الكاميرا تبدأ مغلقة: لا بثّ ولا صورة وهمية. تُشغَّل بضغطة من الزرّ. */
  camOn = false; micOn = false;
  if (stream) stream.getVideoTracks().forEach(t => t.enabled = false);
  syncCamBtn(); syncMicBtn();
  refresh().then(() => {
    if (currentPresent().length){
      setCaption('الغرفة', 'اضغط الميكروفون وتحدّث، أو اكتب في الأسفل، وستسمعه يرد عليك.', { quiet:true });
    } else if (!loadError){
      setCaption('الغرفة', 'لا أحد من الموظفين في الغرفة الآن. الموعد يُتفق عليه من بوت المنسّق على تليجرام، وفور وجود موعد ستجده هنا.', { quiet:true });
    } else if (loadError === 429){
      setCaption('الغرفة', 'هناك طلبات كثيرة في الدقيقة. انتظر قليلًا وحدّث الصفحة.', { quiet:true });
    } else if (loadError === 401){
      setCaption('الغرفة', 'رفض الخادم الطلب (401). حدّث الصفحة بعد قليل.', { quiet:true });
    } else {
      setCaption('الغرفة', 'تعذّر الوصول إلى الخادم. تحقّق من الشبكة وحدّث الصفحة.', { quiet:true });
    }
  });
  refreshWork();
  setInterval(refreshWork, 30000);
  setInterval(() => { if (!previewAt) refresh(); }, 60000);
}

startRoom();
