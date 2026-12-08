/* Shared passcode lock for the ASG pages.
   Fail closed: nothing on a page runs until the server accepts the passcode.
   The passcode never lives in the page; the server returns a 12h token. */
(function(){
  const LOGIN_PATH   = '/api/room/login';
  const STATUS_PATH  = '/api/room/status';
  const REFRESH_PATH = '/api/room/refresh';
  const TOKEN_KEY = 'asg.session';
  const EXP_KEY   = 'asg.session.exp';

  let open = false;
  const queue = [];

  const lockEl = () => document.getElementById('lock');
  const formEl = () => document.getElementById('lockForm');
  const codeEl = () => document.getElementById('lockCode');
  const errEl  = () => document.getElementById('lockErr');
  const btnEl  = () => document.getElementById('lockBtn');
  const noteEl = () => document.querySelector('.lock-note');

  function storedToken(){ try { return localStorage.getItem(TOKEN_KEY) || ''; } catch(e){ return ''; } }
  function saveToken(t, secs){
    try {
      localStorage.setItem(TOKEN_KEY, t);
      if (secs) localStorage.setItem(EXP_KEY, String(Date.now() + secs * 1000));
    } catch(e){}
  }
  function clearToken(){
    try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(EXP_KEY); } catch(e){}
  }
  function token(){ return storedToken(); }

  function fail(msg){
    const e = errEl();
    if (!e) return;
    e.textContent = msg;
    e.hidden = false;
  }
  function clearFail(){
    const e = errEl();
    if (!e) return;
    e.hidden = true;
    e.textContent = '';
  }

  function txt(t){ return document.createTextNode(t); }
  function cmdNode(cmd){
    const s = document.createElement('span');
    s.className = 'cmd';
    s.dir = 'ltr';
    s.textContent = cmd;
    return s;
  }
  function failNodes(nodes){
    const e = errEl();
    if (!e) return;
    e.textContent = '';
    nodes.forEach(n => e.append(n));
    e.hidden = false;
  }

  function setNoPasscode(){
    const f = formEl(), c = codeEl(), b = btnEl();
    if (f) f.hidden = true;
    if (c) c.hidden = true;
    if (b) b.hidden = true;
    failNodes([
      txt('لسه مفيش باسكود.'),
      cmdNode('/passcode'),
      txt('ابعته للبوت بتاعك من تليجرام، وسيب مسافة بعده واكتب الكود اللي اخترته، وبعدها ارجع هنا.')
    ]);
    const n = noteEl();
    if (n) n.hidden = true;
  }

  function isOpen(){ return open; }

  function require(fn){
    if (open){ try { fn(); } catch(e){ console.error(e); } }
    else queue.push(fn);
  }

  function drain(){
    const q = queue.splice(0, queue.length);
    q.forEach(fn => { try { fn(); } catch(e){ console.error(e); } });
  }

  function openUp(){
    open = true;
    const l = lockEl();
    if (l) l.hidden = true;
    drain();
  }

  function relock(msg){
    open = false;
    clearToken();
    const l = lockEl();
    if (l) l.hidden = false;
    if (msg) fail(msg);
    const c = codeEl();
    if (c){ try { c.focus(); } catch(e){} }
    document.dispatchEvent(new CustomEvent('asg:locked'));
  }

  function statusFail(st){
    if (st === 400) return 'اكتب الكود الأول.';
    if (st === 401) return 'الكود غلط. جرّب تاني.';
    if (st === 409) return 'لسه مفيش باسكود. ابعته للبوت بتاعك من تليجرام، وبعدها ارجع هنا.';
    if (st === 429) return 'جرّبت كتير. استنى ربع ساعة وجرّب تاني.';
    return 'مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تاني.';
  }

  async function login(code){
    let res;
    try{
      res = await fetch(ASG_API + LOGIN_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ passcode: code })
      });
    }catch(e){
      return { ok: false, message: statusFail(0) };
    }
    let data = {};
    try { data = await res.json(); } catch(e){}
    if (res.ok && data && data.ok && data.token){
      saveToken(data.token, data.expires_in);
      return { ok: true };
    }
    if (res.status === 409){ setNoPasscode(); return { ok: false, quiet: true }; }
    return { ok: false, message: statusFail(res.status) };
  }

  async function refresh(){
    const t = storedToken();
    if (!t) return false;
    let res;
    try{
      res = await fetch(ASG_API + REFRESH_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-asg-session': t }
      });
    }catch(e){
      fail('مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تحديث الصفحة.');
      return false;
    }
    if (res.status === 401){ clearToken(); return false; }
    let data = {};
    try { data = await res.json(); } catch(e){}
    if (res.ok && data && data.token){ saveToken(data.token, data.expires_in); return true; }
    return false;
  }

  async function checkStatus(){
    try{
      const r = await fetch(ASG_API + STATUS_PATH, { cache: 'no-store' });
      const j = await r.json();
      if (j && j.passcode_set === false) setNoPasscode();
    }catch(e){}
  }

  function wire(){
    const f = formEl();
    if (!f || f.dataset.wired) return;
    f.dataset.wired = '1';
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const code = ((codeEl() || {}).value || '').trim();
      if (!code){ fail('اكتب الكود الأول.'); return; }
      const b = btnEl();
      if (b) b.disabled = true;
      clearFail();
      try{
        const r = await login(code);
        if (r.ok){
          const c = codeEl();
          if (c) c.value = '';
          openUp();
        } else if (!r.quiet){
          fail(r.message);
        }
      }finally{
        if (b) b.disabled = false;
      }
    });
  }

  async function boot(){
    wire();
    const l = lockEl();
    if (!l){ openUp(); return; }        /* page without lock markup: never block it */
    if (storedToken()){
      if (await refresh()){ openUp(); return; }
    }
    l.hidden = false;
    const c = codeEl();
    if (c){ try { c.focus(); } catch(e){} }
    checkStatus();
  }

  window.ASG_LOCK = { isOpen: isOpen, require: require, relock: relock, fail: fail, clearFail: clearFail, token: token };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
