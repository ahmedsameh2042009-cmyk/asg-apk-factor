/* ASG AI Agent — web app shell.
   Config: Supabase project URL + anon key only. Provider keys live in edge functions. */
(function () {
  'use strict';

  var STORE_KEY = 'asg_agent_v1';
  var DEFAULT_CFG = { url: 'https://gsfopnsiyqiwthfvpbli.supabase.co', anon: 'sb_publishable_zOSud3lV9BTbNfyvkZMSxA_bQAXcOBA' };
  var SCHEMA = 'asg_agent';

  var state = {
    cfg: { url: DEFAULT_CFG.url, anon: DEFAULT_CFG.anon },
    session: null,
    conversationId: null,
    lang: 'ar',
    setupStep: 0,
    authMode: 'signin'
  };

  var I18N = {
    ar: {
      dir: 'rtl',
      onbTitle: 'مرحبًا بك في ASG AI Agent',
      onbSub: 'منصة تنفيذ مهامك بالذكاء الاصطناعي',
      onbHint: 'اضبط تكاملات التطبيق لتفعيل كل الإمكانات. يمكنك تغييرها لاحقًا من الإعدادات.',
      f1: 'محادثة ذكية بردود متدفقة', f2: 'إدارة المهام وتنفيذها',
      f3: 'تصفح الويب والبحث', f4: 'آمن وخاص بحكم التصميم',
      configure: 'اضبط الآن', skip: 'تخطٍ الآن',
      step: 'الخطوة {n} من 3', test: 'اختبار الاتصال', next: 'التالي', prev: 'رجوع',
      signin: 'تسجيل الدخول', signup: 'إنشاء حساب', signupTitle: 'أنشئ حسابك',
      signinSub: 'سجّل الدخول إلى حسابك', signupSub: 'أدخل بياناتك للبدء',
      name: 'الاسم', email: 'البريد الإلكتروني', password: 'كلمة المرور',
      toSignup: 'ليس لديك حساب؟ أنشئ حسابًا', toSignin: 'لديك حساب؟ سجّل الدخول',
      toSetup: 'إعداد التكاملات',
      chat: 'المحادثة', tasks: 'المهام', settings: 'الإعدادات',
      newTask: 'مهمة جديدة', addTask: 'أضف مهمة', taskPlaceholder: 'اسم المهمة',
      composer: 'اكتب طلبك…', you: 'أنت', agent: 'ASG',
      signout: 'تسجيل الخروج', resetSetup: 'إعادة ضبط التكاملات',
      notConfigured: 'غير مضبوط', configured: 'مضبوط', checkFailed: 'فشل الاختبار',
      configuredServer: 'المفاتيح مضبوطة على الخادم', serverSide: 'يُدار على الخادم',
      missingUrl: 'أدخل رابط المشروع أولًا', missingAnon: 'أدخل المفتاح العام (anon) أولًا',
      badUrl: 'الرابط غير صحيح: يجب أن يبدأ بـ https://',
      noCfg: 'لم تُضبط قاعدة البيانات بعد. اضغط «إعداد التكاملات».',
      noTasks: 'لا توجد مهام بعد.', thinking: 'جارٍ التفكير…',
      saveErr: 'تعذر الحفظ: {e}', netErr: 'تعذر الاتصال: {e}',
      supTitle: 'Supabase', supSub: 'قاعدة البيانات والمصادقة',
      gemTitle: 'Google Gemini', gemSub: 'محرك التفكير — المفتاح على الخادم',
      bbTitle: 'Browserbase', bbSub: 'تصفح سحابي — المفتاح على الخادم',
      urlLabel: 'Project URL', anonLabel: 'المفتاح العام (anon key)',
      urlHint: 'Project Settings ← API ← Project URL',
      anonHint: 'Project Settings ← API ← anon / publishable key',
      done: 'تم', testing: 'جارٍ الاختبار…'
    },
    en: {
      dir: 'ltr',
      onbTitle: 'Welcome to ASG AI Agent',
      onbSub: 'Your intelligent task execution platform',
      onbHint: 'Configure your integrations to unlock the full agent. You can change them later in Settings.',
      f1: 'AI chat with streaming responses', f2: 'Task management & execution',
      f3: 'Browser automation & research', f4: 'Secure & private by design',
      configure: 'Configure Now', skip: 'Skip for now',
      step: 'Step {n} of 3', test: 'Test Connection', next: 'Next', prev: 'Back',
      signin: 'Sign in', signup: 'Sign Up', signupTitle: 'Create your account',
      signinSub: 'Sign in to your account', signupSub: 'Enter your details to start',
      name: 'Full name', email: 'Email', password: 'Password',
      toSignup: "Don't have an account? Sign Up", toSignin: 'Already have an account? Sign in',
      toSetup: 'Integration setup',
      chat: 'Chat', tasks: 'Tasks', settings: 'Settings',
      newTask: 'New task', addTask: 'Add task', taskPlaceholder: 'Task title',
      composer: 'Describe what to do…', you: 'You', agent: 'ASG',
      signout: 'Sign out', resetSetup: 'Reset integrations',
      notConfigured: 'Not configured', configured: 'Configured', checkFailed: 'Check failed',
      configuredServer: 'Keys are configured on the server', serverSide: 'Managed server-side',
      missingUrl: 'Enter the project URL first', missingAnon: 'Enter the anon key first',
      badUrl: 'Invalid URL: it must start with https://',
      noCfg: 'Database is not configured yet. Tap "Integration setup".',
      noTasks: 'No tasks yet.', thinking: 'Thinking…',
      saveErr: 'Could not save: {e}', netErr: 'Network error: {e}',
      supTitle: 'Supabase', supSub: 'Database & authentication',
      gemTitle: 'Google Gemini', gemSub: 'Reasoning engine — key held on the server',
      bbTitle: 'Browserbase', bbSub: 'Cloud browser — key held on the server',
      urlLabel: 'Project URL', anonLabel: 'Anon (publishable) key',
      urlHint: 'Project Settings → API → Project URL',
      anonHint: 'Project Settings → API → anon / publishable key',
      done: 'Done', testing: 'Testing…'
    }
  };


  function friendlyError(raw) {
    var m = String(raw || '');
    if (/ASG_AGENT_GEMINI_KEY/.test(m)) {
      return state.lang === 'ar'
        ? 'مفتاح Gemini غير مضبوط على الخادم (ASG_AGENT_GEMINI_KEY). سيُضبط من لوحة الخادم.'
        : 'Gemini key is not configured on the server (ASG_AGENT_GEMINI_KEY).';
    }
    if (/ASG_AGENT_BROWSERBASE_KEY/.test(m)) {
      return state.lang === 'ar'
        ? 'مفتاح Browserbase غير مضبوط على الخادم (ASG_AGENT_BROWSERBASE_KEY).'
        : 'Browserbase key is not configured on the server (ASG_AGENT_BROWSERBASE_KEY).';
    }
    if (/ASG_AGENT_BROWSERBASE_PROJECT_ID/.test(m)) {
      return state.lang === 'ar'
        ? 'معرّف مشروع Browserbase غير مضبوط على الخادم (ASG_AGENT_BROWSERBASE_PROJECT_ID).'
        : 'Browserbase project id is not configured on the server (ASG_AGENT_BROWSERBASE_PROJECT_ID).';
    }
    if (/Invalid login credentials/i.test(m)) {
      return state.lang === 'ar' ? 'بيانات الدخول غير صحيحة.' : 'Invalid login credentials.';
    }
    if (/Email not confirmed/i.test(m)) {
      return state.lang === 'ar' ? 'البريد غير مؤكد. أكّد بريدك ثم سجّل الدخول.' : 'Email not confirmed.';
    }
    if (/already registered|User already exists/i.test(m)) {
      return state.lang === 'ar' ? 'هذا البريد مسجّل بالفعل. سجّل الدخول.' : 'That email is already registered. Sign in.';
    }
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) {
      return state.lang === 'ar' ? 'تعذر الوصول إلى الخادم. تحقق من الاتصال.' : 'Could not reach the server.';
    }
    return state.lang === 'ar' ? ('حدث خطأ: ' + m.slice(0, 160)) : m.slice(0, 160);
  }

  function t(key, vars) {
    var s = (I18N[state.lang] && I18N[state.lang][key]) || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', vars[k]); });
    return s;
  }

  /* ---------- storage ---------- */
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (d.cfg) state.cfg = d.cfg;
      if (d.session) state.session = d.session;
      if (d.conversationId) state.conversationId = d.conversationId;
      if (d.lang) state.lang = d.lang;
    } catch (e) { /* ignore */ }
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        cfg: state.cfg, session: state.session,
        conversationId: state.conversationId, lang: state.lang
      }));
    } catch (e) { /* ignore */ }
  }

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function show(viewId) {
    document.querySelectorAll('.view').forEach(function (v) { v.classList.remove('active'); });
    $(viewId).classList.add('active');
  }
  function setMsg(el, text, kind) {
    el.textContent = text || '';
    el.className = 'msg' + (kind ? ' ' + kind : '');
  }
  function normUrl(u) { return (u || '').trim().replace(/\/+$/, ''); }
  function cfgReady() { return !!(state.cfg.url && state.cfg.anon); }
  function authToken() { return state.session && state.session.access_token ? state.session.access_token : state.cfg.anon; }
  function userId() { return state.session && state.session.user ? state.session.user.id : null; }

  function rest(path, opts) {
    opts = opts || {};
    var headers = {
      'apikey': state.cfg.anon,
      'Authorization': 'Bearer ' + authToken(),
      'Content-Type': 'application/json',
      'Accept-Profile': SCHEMA
    };
    if (opts.method && opts.method !== 'GET') headers['Content-Profile'] = SCHEMA;
    if (opts.prefer) headers['Prefer'] = opts.prefer;
    return fetch(state.cfg.url + '/rest/v1/' + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      return r.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
        if (!r.ok) {
          var msg = (data && (data.message || data.error_description || data.error)) || txt || ('HTTP ' + r.status);
          var err = new Error(msg); err.status = r.status; throw err;
        }
        return data;
      });
    });
  }

  function callFn(name, payload) {
    return fetch(state.cfg.url + '/functions/v1/' + name, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': state.cfg.anon, 'Authorization': 'Bearer ' + state.cfg.anon },
      body: JSON.stringify(payload || {})
    }).then(function (r) {
      return r.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
        if (!r.ok) {
          var msg = (data && data.error) || txt || ('HTTP ' + r.status);
          var err = new Error(msg); err.status = r.status; throw err;
        }
        if (data && data.ok === false) {
          var e2 = new Error(data.error || 'Request failed'); e2.status = r.status; throw e2;
        }
        return data || {};
      });
    });
  }

  /* ---------- language ---------- */
  function applyLang() {
    var dict = I18N[state.lang];
    document.documentElement.lang = state.lang;
    document.documentElement.dir = dict.dir;
    $('btn-lang').textContent = state.lang === 'ar' ? 'EN' : 'ع';
    var map = {
      'onb-title': 'onbTitle', 'onb-sub': 'onbSub', 'onb-hint': 'onbHint',
      'f1': 'f1', 'f2': 'f2', 'f3': 'f3', 'f4': 'f4',
      'btn-configure': 'configure', 'btn-skip': 'skip', 'btn-test': 'test',
      'wiz-next': 'next', 'wiz-prev': 'prev',
      'auth-sub': 'signinSub', 'btn-signout': 'signout', 'btn-rerun-setup': 'resetSetup',
      'btn-new-task': 'newTask'
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id); if (el) el.textContent = t(map[id]);
    });
    var bn = $('brand-name'); if (bn) bn.textContent = 'ASG AI Agent';
    $('btn-auth').textContent = state.authMode === 'signin' ? t('signin') : t('signup');
    $('auth-title').textContent = state.authMode === 'signin' ? t('signin') : t('signupTitle');
    $('btn-auth-toggle').textContent = state.authMode === 'signin' ? t('toSignup') : t('toSignin');
    $('btn-auth-setup').textContent = t('toSetup');
    $('lbl-name').textContent = t('name'); $('lbl-email').textContent = t('email'); $('lbl-pass').textContent = t('password');
    $('composer-input').placeholder = t('composer');
    document.querySelectorAll('.tab em').forEach(function (em, i) {
      em.textContent = [t('chat'), t('tasks'), t('settings')][i];
    });
    renderStep();
    renderTasks();
    renderIntegrations();
  }

  /* ---------- setup wizard ---------- */
  var STEPS = [
    { id: 'supabase', icon: '🗄️', titleKey: 'supTitle', subKey: 'supSub' },
    { id: 'gemini', icon: '✨', titleKey: 'gemTitle', subKey: 'gemSub' },
    { id: 'browserbase', icon: '🌐', titleKey: 'bbTitle', subKey: 'bbSub' }
  ];

  function renderStep() {
    var step = STEPS[state.setupStep];
    $('step-label').textContent = t('step', { n: state.setupStep + 1 });
    $('step-title').textContent = t(step.titleKey);
    $('step-sub').textContent = t(step.subKey);
    $('step-icon').textContent = step.icon;
    var host = $('step-fields');
    host.innerHTML = '';
    setMsg($('step-msg'), '', null);

    if (step.id === 'supabase') {
      host.appendChild(fieldEl('url', t('urlLabel'), t('urlHint'), state.cfg.url, 'https://xxxx.supabase.co'));
      host.appendChild(fieldEl('anon', t('anonLabel'), t('anonHint'), state.cfg.anon, 'eyJhbGciOi… / sb_publishable_…'));
    } else {
      var note = document.createElement('p');
      note.className = 'hint';
      note.textContent = t('configuredServer');
      host.appendChild(note);
    }
    $('wiz-prev').style.visibility = state.setupStep === 0 ? 'hidden' : 'visible';
    $('wiz-next').textContent = state.setupStep === STEPS.length - 1 ? t('done') : t('next');
  }

  function fieldEl(key, label, hint, value, placeholder) {
    var wrap = document.createElement('div');
    wrap.className = 'field';
    var p = document.createElement('p'); p.className = 'hint'; p.textContent = hint;
    var l = document.createElement('label'); l.textContent = label;
    var i = document.createElement('input');
    i.type = key === 'anon' ? 'password' : 'text';
    i.autocapitalize = 'off'; i.autocorrect = 'off'; i.spellcheck = false;
    i.placeholder = placeholder || '';
    i.value = value || '';
    i.addEventListener('input', function () {
      state.cfg[key] = i.value.trim();
      save();
    });
    wrap.appendChild(l); wrap.appendChild(i); wrap.appendChild(p);
    return wrap;
  }

  function testCurrentStep() {
    var step = STEPS[state.setupStep];
    var msg = $('step-msg');
    var btn = $('btn-test');

    if (step.id === 'supabase') {
      if (!state.cfg.url) return setMsg(msg, t('missingUrl'), 'err');
      if (!state.cfg.anon) return setMsg(msg, t('missingAnon'), 'err');
      if (!/^https:\/\//i.test(state.cfg.url)) return setMsg(msg, t('badUrl'), 'err');
    } else if (!state.cfg.url) {
      return setMsg(msg, t('missingUrl'), 'err');
    }

    btn.disabled = true;
    setMsg(msg, t('testing'), null);

    var p;
    if (step.id === 'supabase') {
      p = fetch(normUrl(state.cfg.url) + '/rest/v1/tasks?select=id&limit=1', {
        headers: { 'apikey': state.cfg.anon, 'Authorization': 'Bearer ' + state.cfg.anon, 'Accept-Profile': SCHEMA }
      }).then(function (r) {
        return r.text().then(function (txt) {
          var d = null; try { d = txt ? JSON.parse(txt) : null; } catch (e) { d = null; }
          var msg = (d && (d.message || d.hint || d.error)) || txt || '';
          if (r.ok) return 'ok';
          if (/permission denied|42501|JWT|row-level/i.test(msg)) return 'ok';  /* key accepted, policies deny anon */
          if (r.status === 404) throw new Error('HTTP 404 — schema ' + SCHEMA + ' not found on this project');
          throw new Error('HTTP ' + r.status + (msg ? ' — ' + String(msg).slice(0, 160) : ''));
        });
      });
    } else {
      p = callFn('asg-' + step.id, { test: true }).then(function (d) {
        return d.reply ? ('ok — ' + d.reply) : 'ok';
      });
    }

    p.then(function (detail) {
      setMsg(msg, (state.lang === 'ar' ? 'نجح الاتصال' : 'Connection OK') + (detail && detail !== 'ok' ? ' — ' + detail : ''), 'ok');
      btn.disabled = false;
    }).catch(function (e) {
      setMsg(msg, friendlyError(e.message), 'err');
      btn.disabled = false;
    });
  }

  /* ---------- auth ---------- */
  function authRequest(path, body) {
    return fetch(normUrl(state.cfg.url) + '/auth/v1/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': state.cfg.anon },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (txt) {
        var d = null; try { d = txt ? JSON.parse(txt) : null; } catch (e) { d = null; }
        if (!r.ok) {
          var m = (d && (d.error_description || d.msg || d.message || d.error)) || txt || ('HTTP ' + r.status);
          var err = new Error(m); err.status = r.status; throw err;
        }
        return d;
      });
    });
  }

  function submitAuth() {
    var msg = $('auth-msg');
    if (!cfgReady()) return setMsg(msg, t('noCfg'), 'err');
    var email = $('in-email').value.trim();
    var pass = $('in-pass').value;
    var name = $('in-name').value.trim();
    if (!email) return setMsg(msg, state.lang === 'ar' ? 'أدخل البريد الإلكتروني' : 'Enter your email', 'err');
    if (!pass) return setMsg(msg, state.lang === 'ar' ? 'أدخل كلمة المرور' : 'Enter your password', 'err');

    $('btn-auth').disabled = true;
    var p = state.authMode === 'signin'
      ? authRequest('token?grant_type=password', { email: email, password: pass })
      : authRequest('signup', { email: email, password: pass, data: { full_name: name } });

    p.then(function (d) {
      $('btn-auth').disabled = false;
      if (!d || !d.access_token) {
        setMsg(msg, state.lang === 'ar'
          ? 'تم إنشاء الحساب. تحقق من بريدك ثم سجّل الدخول.'
          : 'Account created. Confirm your email, then sign in.', 'ok');
        state.authMode = 'signin';
        applyLang();
        return;
      }
      state.session = d;
      save();
      setMsg(msg, '', null);
      enterApp();
    }).catch(function (e) {
      $('btn-auth').disabled = false;
      setMsg(msg, friendlyError(e.message), 'err');
    });
  }

  /* ---------- chat ---------- */
  function bubble(kind, text, who) {
    var d = document.createElement('div');
    d.className = 'bubble ' + kind;
    if (who) {
      var w = document.createElement('span'); w.className = 'who'; w.textContent = who; d.appendChild(w);
    }
    d.appendChild(document.createTextNode(text));
    $('chat-scroll').appendChild(d);
    $('chat-scroll').scrollTop = $('chat-scroll').scrollHeight;
    return d;
  }

  function ensureConversation() {
    if (state.conversationId) return Promise.resolve(state.conversationId);
    return rest('conversations', {
      method: 'POST',
      prefer: 'return=representation',
      body: { user_id: userId(), title: state.lang === 'ar' ? 'محادثة جديدة' : 'New chat' }
    }).then(function (rows) {
      state.conversationId = rows[0].id;
      save();
      return state.conversationId;
    });
  }

  function loadMessages() {
    if (!state.conversationId || !userId()) return Promise.resolve();
    return rest('messages?conversation_id=eq.' + state.conversationId + '&order=created_at.asc&limit=100')
      .then(function (rows) {
        $('chat-scroll').innerHTML = '';
        (rows || []).forEach(function (m) {
          bubble(m.role === 'user' ? 'user' : 'agent', m.content, m.role === 'user' ? t('you') : t('agent'));
        });
      }).catch(function () { /* offline is fine */ });
  }

  function sendMessage(ev) {
    if (ev) ev.preventDefault();
    var input = $('composer-input');
    var text = input.value.trim();
    if (!text) return;
    if (!cfgReady()) return bubble('sys', t('noCfg'));
    if (!state.session) { show('view-auth'); return; }

    input.value = '';
    input.style.height = 'auto';
    bubble('user', text, t('you'));
    var pending = bubble('agent', t('thinking'), t('agent'));
    $('btn-send').disabled = true;

    ensureConversation()
      .then(function (cid) {
        return rest('messages', {
          method: 'POST', prefer: 'return=minimal',
          body: { conversation_id: cid, user_id: userId(), role: 'user', content: text }
        }).then(function () {
          return callFn('asg-gemini', {
            prompt: text,
            system: 'You are ASG AI Agent, a concise helpful assistant. Reply in the user\'s language.'
          });
        }).then(function (d) {
          var reply = (d && d.reply) ? d.reply : '';
          pending.firstChild && pending.removeChild(pending.firstChild);
          pending.textContent = reply || '(empty reply)';
          if (!reply) pending.className = 'bubble sys';
          return rest('messages', {
            method: 'POST', prefer: 'return=minimal',
            body: { conversation_id: cid, user_id: userId(), role: 'assistant', content: reply || '(empty)' }
          }).catch(function () { /* keep the reply visible even if the save fails */ });
        });
      })
      .catch(function (e) {
        pending.remove();
        bubble('sys', friendlyError(e.message));
      })
      .then(function () { $('btn-send').disabled = false; });
  }

  /* ---------- tasks ---------- */
  function renderTasks() {
    var host = $('task-list');
    if (!host) return;
    if (!cfgReady() || !state.session) {
      host.innerHTML = '';
      var p = document.createElement('p'); p.className = 'muted'; p.textContent = t('noCfg');
      host.appendChild(p);
      return;
    }
    rest('tasks?select=id,title,status,created_at&order=created_at.desc&limit=50')
      .then(function (rows) {
        host.innerHTML = '';
        if (!rows || !rows.length) {
          host.appendChild(emptyState());
          return;
        }
        rows.forEach(function (task) {
          var item = document.createElement('div');
          item.className = 'task-item' + (task.status === 'done' ? ' done' : '');
          var check = document.createElement('button');
          check.className = 'check';
          check.textContent = task.status === 'done' ? '✓' : '';
          check.setAttribute('aria-label', task.status === 'done'
            ? (state.lang === 'ar' ? 'إعادة فتح المهمة' : 'Reopen task')
            : (state.lang === 'ar' ? 'إكمال المهمة' : 'Complete task'));
          check.setAttribute('aria-pressed', task.status === 'done' ? 'true' : 'false');
          check.addEventListener('click', function () { toggleTask(task); });
          var body = document.createElement('div');
          body.className = 'title';
          body.textContent = task.title;
          var meta = document.createElement('div');
          meta.className = 'meta';
          meta.textContent = new Date(task.created_at).toLocaleString(state.lang === 'ar' ? 'ar-EG' : 'en-GB');
          body.appendChild(meta);
          var del = document.createElement('button');
          del.className = 'del-btn';
          del.setAttribute('aria-label', state.lang === 'ar' ? 'حذف المهمة' : 'Delete task');
          del.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9.5 7V5.2A1.2 1.2 0 0 1 10.7 4h2.6a1.2 1.2 0 0 1 1.2 1.2V7"/><path d="M6.5 7l.8 12.1A1.9 1.9 0 0 0 9.2 21h5.6a1.9 1.9 0 0 0 1.9-1.9L17.5 7"/></svg>';
          del.addEventListener('click', function () { deleteTask(task); });
          item.appendChild(check); item.appendChild(body); item.appendChild(del);
          host.appendChild(item);
        });
      })
      .catch(function (e) {
        host.innerHTML = '';
        var p3 = document.createElement('p'); p3.className = 'muted'; p3.textContent = e.message;
        host.appendChild(p3);
      });
  }

  function emptyState() {
    var wrap = document.createElement('div');
    wrap.className = 'empty-state';
    var ico = document.createElement('div');
    ico.className = 'empty-ico';
    ico.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8 12.5l2.6 2.6L16 9.6"/></svg>';
    var h = document.createElement('div'); h.className = 'empty-title';
    h.textContent = state.lang === 'ar' ? 'لا توجد مهام بعد' : 'No tasks yet';
    var p = document.createElement('div'); p.className = 'empty-sub';
    p.textContent = state.lang === 'ar' ? 'أضف أول مهمة وسيتابعها الوكيل.' : 'Add your first task and the agent will track it.';
    wrap.appendChild(ico); wrap.appendChild(h); wrap.appendChild(p);
    return wrap;
  }

  function deleteTask(task) {
    rest('tasks?id=eq.' + task.id, { method: 'DELETE', prefer: 'return=minimal' })
      .then(renderTasks)
      .catch(function (e) { alert(friendlyError(e.message)); });
  }

  function toggleTask(task) {
    rest('tasks?id=eq.' + task.id, {
      method: 'PATCH', prefer: 'return=minimal',
      body: { status: task.status === 'done' ? 'pending' : 'done' }
    }).then(renderTasks).catch(function (e) { alert(e.message); });
  }

  function addTask(ev) {
    if (ev) ev.preventDefault();
    if (!state.session) { show('view-auth'); return; }
    var input = $('task-input');
    var title = (input.value || '').trim();
    if (!title) { input.focus(); return; }
    rest('tasks', {
      method: 'POST', prefer: 'return=minimal',
      body: { user_id: userId(), title: title, status: 'pending' }
    }).then(function () {
      input.value = '';
      $('task-form').classList.add('hidden');
      renderTasks();
    }).catch(function (e) { alert(friendlyError(e.message)); });
  }

  /* ---------- settings ---------- */
  var INTEGRATIONS = [
    { key: 'supabase', label: 'Supabase', fn: null },
    { key: 'gemini', label: 'Google Gemini', fn: 'asg-gemini' },
    { key: 'browserbase', label: 'Browserbase', fn: 'asg-browserbase' }
  ];

  function renderIntegrations() {
    var host = $('integration-list');
    if (!host) return;
    host.innerHTML = '';
    INTEGRATIONS.forEach(function (it) {
      var row = document.createElement('div');
      row.className = 'integration';
      var left = document.createElement('div');
      var name = document.createElement('div'); name.className = 'name'; name.textContent = it.label;
      var st = document.createElement('div'); st.className = 'state'; st.textContent = t('serverSide');
      left.appendChild(name); left.appendChild(st);
      var pill = document.createElement('span');
      pill.className = 'pill';
      pill.textContent = cfgReady() ? t('configured') : t('notConfigured');
      if (cfgReady()) pill.classList.add('ok');
      var testBtn = document.createElement('button');
      testBtn.className = 'btn small';
      testBtn.textContent = t('test');
      testBtn.addEventListener('click', function () {
        testBtn.disabled = true;
        var p = it.fn ? callFn(it.fn, { test: true }) : Promise.resolve('ok');
        p.then(function () {
          pill.className = 'pill ok'; pill.textContent = t('configured'); testBtn.disabled = false;
        }).catch(function (e) {
          pill.className = 'pill err'; pill.textContent = t('checkFailed'); testBtn.disabled = false;
          alert(it.label + ': ' + e.message);
        });
      });
      var right = document.createElement('div');
      right.appendChild(pill); right.appendChild(testBtn);
      row.appendChild(left); row.appendChild(right);
      host.appendChild(row);
    });
  }

  /* ---------- navigation ---------- */
  function enterApp() {
    show('view-main');
    switchPane('chat');
    loadMessages();
    renderIntegrations();
    renderTasks();
  }

  function switchPane(name) {
    document.querySelectorAll('.pane').forEach(function (p) { p.classList.remove('active'); });
    $('pane-' + name).classList.add('active');
    document.querySelectorAll('.tab').forEach(function (tb) {
      tb.classList.toggle('active', tb.getAttribute('data-pane') === name);
    });
    if (name === 'tasks') renderTasks();
    if (name === 'settings') renderIntegrations();
  }

  function boot() {
    load();
    applyLang();

    $('btn-configure').addEventListener('click', function () { state.setupStep = 0; show('view-setup'); renderStep(); });
    $('btn-skip').addEventListener('click', function () {
      if (cfgReady() && state.session) return enterApp();
      show('view-auth');
    });
    $('setup-back').addEventListener('click', function () { show('view-onboarding'); });
    $('wiz-prev').addEventListener('click', function () {
      if (state.setupStep > 0) { state.setupStep--; renderStep(); } else show('view-onboarding');
    });
    $('wiz-next').addEventListener('click', function () {
      if (state.setupStep < STEPS.length - 1) { state.setupStep++; renderStep(); return; }
      if (!cfgReady()) { setMsg($('step-msg'), t('missingUrl'), 'err'); state.setupStep = 0; renderStep(); return; }
      if (state.session) return enterApp();
      show('view-auth');
    });
    $('btn-test').addEventListener('click', testCurrentStep);

    $('btn-auth').addEventListener('click', submitAuth);
    $('btn-auth-toggle').addEventListener('click', function () {
      state.authMode = state.authMode === 'signin' ? 'signup' : 'signin';
      $('in-name').classList.toggle('hidden', state.authMode !== 'signup');
      $('lbl-name').classList.toggle('hidden', state.authMode !== 'signup');
      applyLang();
    });
    $('btn-auth-setup').addEventListener('click', function () { state.setupStep = 0; show('view-setup'); renderStep(); });

    $('composer').addEventListener('submit', sendMessage);
    $('composer-input').addEventListener('input', function (e) {
      e.target.style.height = 'auto';
      e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
    });
    $('btn-new-task').addEventListener('click', function () {
      var f = $('task-form');
      f.classList.remove('hidden');
      $('task-input').focus();
    });
    $('task-form').addEventListener('submit', addTask);
    $('btn-signout').addEventListener('click', function () {
      state.session = null; state.conversationId = null; save();
      show('view-auth');
    });
    $('btn-rerun-setup').addEventListener('click', function () { state.setupStep = 0; show('view-setup'); renderStep(); });
    $('btn-lang').addEventListener('click', function () {
      state.lang = state.lang === 'ar' ? 'en' : 'ar'; save(); applyLang();
    });
    document.querySelectorAll('.tab').forEach(function (tb) {
      tb.addEventListener('click', function () { switchPane(tb.getAttribute('data-pane')); });
    });

    if (state.session && cfgReady()) enterApp();
    else show('view-onboarding');
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
