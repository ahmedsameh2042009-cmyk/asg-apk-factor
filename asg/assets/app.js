/* ══════════════════════════════════════════════════════════
   ASG — motion engine. Vanilla JS, transform/opacity only.
   ══════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  const doc = document;
  const body = doc.body;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const params = new URLSearchParams(location.search);
  const STATIC = params.has('static') || reduce;
  const isTouch = matchMedia('(hover:none),(pointer:coarse)').matches;

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

  /* ───────── split headings into words ───────── */
  const splitTargets = doc.querySelectorAll('[data-split]');
  splitTargets.forEach((el) => {
    const parts = el.innerHTML.split(/(<br\s*\/?>)/i);
    let out = '';
    let i = 0;
    parts.forEach((chunk) => {
      if (/^<br/i.test(chunk)) { out += chunk; return; }
      out += chunk.split(/(\s+)/).map((w) => {
        if (!w.trim()) return w;
        i += 1;
        return `<span class="w"><span style="transition-delay:${Math.min(i * 55, 520)}ms">${w}</span></span>`;
      }).join('');
    });
    el.innerHTML = out;
    el.classList.add('reveal');
  });

  if (params.has('nofx')) {
    doc.querySelectorAll('.grain,.vignette,.cursor').forEach(e => e.style.display = 'none');
  }
  /* ───────── reveal on scroll ───────── */
  const revealEls = [...doc.querySelectorAll('.reveal')];
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
  revealEls.forEach((el) => io.observe(el));
  function revealAll() {
    revealEls.forEach((el) => el.classList.add('is-in'));
  }

  /* ───────── intro ───────── */
  const intro = doc.getElementById('intro');
  const nav = doc.getElementById('nav');
  const boot = () => {
    body.classList.remove('is-booting');
    body.classList.add('is-ready');
    if (nav) nav.classList.add('is-on');
    revealAll();
  };
  const skipIntro = () => {
    if (!intro) return boot();
    intro.classList.add('is-out');
    setTimeout(() => { intro.style.display = 'none'; }, 900);
    boot();
  };
  if (intro) {
    const seen = (() => { try { return sessionStorage.getItem('asg-intro') === '1'; } catch (e) { return false; } })();
    if (STATIC || seen) {
      intro.style.display = 'none';
      boot();
    } else {
      const t = setTimeout(() => { skipIntro(); try { sessionStorage.setItem('asg-intro', '1'); } catch (e) {} }, 2500);
      intro.querySelector('[data-skip]')?.addEventListener('click', () => { clearTimeout(t); skipIntro(); });
    }
  } else {
    boot();
  }

  /* ───────── scroll progress bar ───────── */
  const bar = doc.querySelector('.scrollbar i');

  /* ───────── nav ───────── */
  const burger = doc.querySelector('.nav__burger');
  burger?.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  doc.querySelectorAll('.nav__links a').forEach((a) => {
    a.addEventListener('click', () => { nav.classList.remove('is-open'); burger?.setAttribute('aria-expanded', 'false'); });
  });
  const navLinks = [...doc.querySelectorAll('.nav__links a[href^="#"]')];

  /* ───────── smooth anchor scroll ───────── */
  doc.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (ev) => {
      const id = a.getAttribute('href').slice(1);
      const target = id && doc.getElementById(id);
      if (!target) return;
      ev.preventDefault();
      if (a.hasAttribute('data-flash')) flash();
      const y = target.getBoundingClientRect().top + window.scrollY - 8;
      window.scrollTo({ top: y, behavior: STATIC ? 'auto' : 'smooth' });
    });
  });
  function flash() {
    if (STATIC) return;
    const d = doc.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:190;pointer-events:none;background:radial-gradient(closest-side,rgba(255,46,18,.55),rgba(255,46,18,0));opacity:0;transition:opacity .18s ease';
    body.appendChild(d);
    requestAnimationFrame(() => { d.style.opacity = '1'; });
    setTimeout(() => { d.style.opacity = '0'; }, 170);
    setTimeout(() => d.remove(), 700);
  }

  /* ───────── deck panels ───────── */
  const panels = [...doc.querySelectorAll('.panel')];
  const showcase = [...doc.querySelectorAll('.shot')];
  let offsets = [];

  function measure() {
    offsets = panels.map((p) => {
      const r = p.getBoundingClientRect();
      return { top: r.top + window.scrollY, h: p.offsetHeight };
    });
  }
  measure();
  addEventListener('resize', measure, { passive: true });
  addEventListener('load', measure);

  /* ───────── cursor ───────── */
  const cur = doc.querySelector('.cursor');
  let mx = innerWidth / 2, my = innerHeight / 2, cx = mx, cy = my;
  if (cur && !isTouch) {
    addEventListener('pointermove', (e) => {
      mx = e.clientX; my = e.clientY;
      cur.classList.add('is-on');
    }, { passive: true });
    doc.addEventListener('pointerover', (e) => {
      const hot = e.target.closest('a,button,.profile,.work,.ep,.tile,.season,.app,.shot__open');
      cur.classList.toggle('is-big', !!hot);
    });
    doc.addEventListener('mouseleave', () => cur.classList.remove('is-on'));
  }

  /* ───────── portrait parallax ───────── */
  const stage = doc.querySelector('.stage');
  const layerGlow = doc.querySelector('.stage__glow');
  const layerFrame = doc.querySelector('.stage__frame');
  const layerImg = doc.querySelector('.stage__img');
  const badgeA = doc.querySelector('.stage__badge--a');
  const badgeB = doc.querySelector('.stage__badge--b');
  const badgeC = doc.querySelector('.stage__badge--c');
  let px = 0, py = 0, tx = 0, ty = 0;

  if (stage && !isTouch && !reduce) {
    addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect();
      const cx0 = r.left + r.width / 2, cy0 = r.top + r.height / 2;
      tx = clamp((e.clientX - cx0) / (innerWidth * 0.55), -1, 1);
      ty = clamp((e.clientY - cy0) / (innerHeight * 0.6), -1, 1);
    }, { passive: true });
  }

  /* ───────── rails ───────── */
  doc.querySelectorAll('[data-rail]').forEach((rail) => {
    const wrap = rail.parentElement;
    const prog = wrap.querySelector('[data-rail-progress] i');
    const prev = wrap.querySelector('[data-rail-prev]');
    const next = wrap.querySelector('[data-rail-next]');
    const update = () => {
      if (!prog) return;
      const max = rail.scrollWidth - rail.clientWidth;
      const p = max > 4 ? rail.scrollLeft / max : 1;
      prog.style.width = `${Math.max(14, p * 100)}%`;
    };
    rail.addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update, { passive: true });
    update();

    const step = () => Math.min(rail.clientWidth * 0.8, 420);
    prev?.addEventListener('click', () => rail.scrollBy({ left: step(), behavior: 'smooth' }));
    next?.addEventListener('click', () => rail.scrollBy({ left: -step(), behavior: 'smooth' }));

    // drag to scroll (pointer)
    let down = false, startX = 0, startL = 0, moved = false;
    rail.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      down = true; moved = false; startX = e.clientX; startL = rail.scrollLeft;
      rail.classList.add('is-drag');
    });
    rail.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 6) moved = true;
      rail.scrollLeft = startL - dx;
    });
    const end = () => { down = false; rail.classList.remove('is-drag'); };
    rail.addEventListener('pointerup', end);
    rail.addEventListener('pointercancel', end);
    rail.addEventListener('pointerleave', end);
    rail.addEventListener('click', (e) => { if (moved) { e.preventDefault(); moved = false; } }, true);
  });

  /* ───────── capabilities ───────── */
  const CAPS = {
    sites: {
      note: 'موقع كامل: صفحة أولى، صفحات داخلية، ولينك شغّال على النت.',
      tiles: ['موقع تعريفي', 'متجر', 'لوحة تحكم', 'صفحة هبوط', 'نشر على لينك', 'تصميم متجاوب']
    },
    apps: {
      note: 'تطبيق أندرويد بيفتح الخدمة بحجم شاشة الموبايل، ويتثبّت من ملف واحد.',
      tiles: ['تطبيق أندرويد', 'واجهة عربية', 'WebView', 'شاشة بداية', 'أيقونة', 'تثبيت مباشر']
    },
    flow: {
      note: 'خطوات مترابطة تشتغل لوحدها: تشغّل، تنتظر، ترد، وتنبّهك.',
      tiles: ['خطوات', 'بوت تلجرام', 'ربط API', 'جدولة', 'شروط', 'تنبيهات']
    },
    ai: {
      note: 'مساعدين ومحتوى على موديلات مجانية، والتكلفة صفر على العميل.',
      tiles: ['مساعد محادثة', 'توليد محتوى', 'صور', 'تلخيص', 'ترجمة', 'ردود تلقائية']
    },
    brand: {
      note: 'لوجو وألوان وحركة، عشان الشكل يبقى متسق من أول صفحة لآخرها.',
      tiles: ['لوجو', 'ألوان', 'خطوط', 'موشن', 'أيقونات', 'هوية كاملة']
    }
  };
  const tilesWrap = doc.querySelector('[data-tiles]');
  const capNote = doc.querySelector('[data-cap-note]');
  const renderTiles = (key, animate = true) => {
    const data = CAPS[key];
    if (!tilesWrap || !data) return;
    tilesWrap.innerHTML = data.tiles.map((t, i) =>
      `<div class="tile${animate && !STATIC ? ' is-in' : ''}" style="animation-delay:${i * 55}ms" data-tilt><i>${String(i + 1).padStart(2, '0')}</i><span>${t}</span></div>`
    ).join('');
    if (capNote) capNote.textContent = data.note;
    bindTilt();
  };
  doc.querySelectorAll('[data-cap]').forEach((btn) => {
    btn.addEventListener('click', () => {
      doc.querySelectorAll('[data-cap]').forEach((b) => { b.classList.remove('is-active'); b.setAttribute('aria-selected', 'false'); });
      btn.classList.add('is-active');
      btn.setAttribute('aria-selected', 'true');
      renderTiles(btn.dataset.cap);
    });
  });
  if (tilesWrap) renderTiles('sites', false);

  /* ───────── tile / card tilt ───────── */
  function bindTilt() {
    if (isTouch || reduce) return;
    doc.querySelectorAll('[data-tilt]').forEach((el) => {
      if (el.__tilt) return;
      el.__tilt = true;
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = `perspective(700px) rotateY(${x * 12}deg) rotateX(${-y * 12}deg) translateZ(6px)`;
      });
      el.addEventListener('pointerleave', () => { el.style.transform = ''; });
    });
  }
  bindTilt();

  /* ───────── seasons ───────── */
  const SEASONS = [
    { no: '01', title: 'البداية', text: 'فكرة شركة، وأول سطر كود. كل حاجة بدأت من إن حد عايز يبني حاجة بنفسه.', meta: 'نوفمبر 2026' },
    { no: '02', title: 'أول منتج', text: 'أول بوت اشتغل بجد، وأول موقع طلع على لينك حقيقي بدل ما يفضل فكرة.', meta: 'نوفمبر 2026' },
    { no: '03', title: 'المنصات', text: 'منشئ مواقع، مجتمع مفتوح، ومكتب افتراضي — منتجات بتشتغل مش صفحات تعريفية.', meta: 'ديسمبر 2026' },
    { no: '04', title: 'الأتمتة', text: 'ASG Flow: تربط خطواتك مرة واحدة، وتسيبها تشتغل لوحدها بعد كده.', meta: 'ديسمبر 2026' },
    { no: '05', title: 'اللي جاي', text: 'منتجات أكبر، تطبيقات على المتجر، وشغل بيوصل لأكتر من حد.', meta: 'قريب' }
  ];
  const sBox = doc.querySelector('[data-season-box]');
  const sNo = doc.querySelector('[data-season-no]');
  const sTitle = doc.querySelector('[data-season-title]');
  const sText = doc.querySelector('[data-season-text]');
  const sMeta = doc.querySelector('[data-season-meta]');
  doc.querySelectorAll('[data-season]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const d = SEASONS[+btn.dataset.season];
      if (!d) return;
      doc.querySelectorAll('[data-season]').forEach((b) => { b.classList.remove('is-active'); b.setAttribute('aria-selected', 'false'); });
      btn.classList.add('is-active');
      btn.setAttribute('aria-selected', 'true');
      sNo.textContent = d.no; sTitle.textContent = d.title; sText.textContent = d.text; sMeta.textContent = d.meta;
      sBox.classList.remove('is-swap');
      void sBox.offsetWidth;
      sBox.classList.add('is-swap');
    });
  });

  /* ───────── main loop ───────── */
  let last = performance.now();
  let t0 = last;
  function frame(now) {
    const dt = Math.min(48, now - last);
    last = now;
    const y = window.scrollY;
    const vh = innerHeight;

    // progress bar
    if (bar) {
      const max = doc.documentElement.scrollHeight - vh;
      bar.style.width = `${max > 0 ? clamp(y / max) * 100 : 0}%`;
    }

    // nav state
    if (nav) nav.classList.toggle('is-solid', y > 60);

    // deck: each panel sinks and fades as it leaves, the next one rises over it
    panels.forEach((p, i) => {
      const inner = p.querySelector('.panel__inner');
      if (!inner || !offsets[i]) return;
      const o = offsets[i];
      const pOut = clamp((y - (o.top + o.h - vh)) / vh);
      if (pOut <= 0.001) { inner.style.transform = ''; inner.style.opacity = ''; return; }
      inner.style.transform = `translate3d(0,${(-pOut * 34).toFixed(2)}px,0) scale(${(1 - pOut * 0.08).toFixed(4)})`;
      inner.style.opacity = String(clamp(1 - pOut * 1.15, 0, 1));
    });

    // active nav link
    if (navLinks.length) {
      let best = null, bestD = Infinity;
      panels.forEach((p) => {
        if (!p.id) return;
        const r = p.getBoundingClientRect();
        const d = Math.abs(r.top);
        if (r.bottom > vh * 0.35 && d < bestD) { bestD = d; best = p.id; }
      });
      if (best) navLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === `#${best}`));
    }

    // cursor
    if (cur) {
      cx = lerp(cx, mx, 0.18); cy = lerp(cy, my, 0.18);
      cur.style.transform = `translate3d(${cx}px,${cy}px,0)`;
    }

    // portrait parallax + idle drift
    if (stage && layerFrame) {
      px = lerp(px, tx, 0.07); py = lerp(py, ty, 0.07);
      const t = (now - t0) / 1000;
      const ix = Math.sin(t * 0.6) * 2.2;
      const iy = Math.cos(t * 0.45) * 2.6;
      layerFrame.style.transform = `translate3d(${(px * 16 + ix).toFixed(2)}px,${(py * 12 + iy).toFixed(2)}px,0) rotateY(${(px * 4).toFixed(2)}deg) rotateX(${(-py * 3).toFixed(2)}deg)`;
      if (layerGlow) layerGlow.style.transform = `translate3d(${(px * 26).toFixed(2)}px,${(py * 18).toFixed(2)}px,0)`;
      if (badgeA) badgeA.style.transform = `translate3d(${(px * 40).toFixed(2)}px,${(py * 28).toFixed(2)}px,0)`;
      if (badgeB) badgeB.style.transform = `translate3d(${(px * -34).toFixed(2)}px,${(py * -22).toFixed(2)}px,0)`;
      if (badgeC) badgeC.style.transform = `translate3d(${(px * -22).toFixed(2)}px,${(py * 30).toFixed(2)}px,0)`;
    }

    // showcase device frames
    showcase.forEach((s) => {
      const f = s.querySelector('.frame');
      if (!f) return;
      const r = s.getBoundingClientRect();
      const p = clamp((vh - r.top) / (vh + r.height), 0, 1); // 0..1 through viewport
      const k = (p - 0.5) * 2; // -1..1
      f.style.transform = `rotateY(${(-8 + k * 7).toFixed(2)}deg) rotateX(${(4 - k * 5).toFixed(2)}deg) scale(${(0.93 + (1 - Math.abs(k)) * 0.07).toFixed(3)}) translate3d(0,${(k * 14).toFixed(1)}px,0)`;
    });

    requestAnimationFrame(frame);
  }
  if (!STATIC) requestAnimationFrame(frame);

  /* ───────── screenshot helper (?y=1200) ───────── */
  if (params.has('probe')) {
    setTimeout(() => {
      const vw = innerWidth;
      const bad = [];
      doc.querySelectorAll('body *').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > vw + 2 || r.right > vw + 2) {
          bad.push(`${el.tagName}.${(el.className||'').toString().slice(0,26)}:w${Math.round(r.width)}:r${Math.round(r.right)}`);
        }
      });
      document.title = `VW:${vw} SW:${doc.documentElement.scrollWidth} BODY:${body.scrollWidth} | ${bad.slice(0, 14).join(' ~ ')}`;
    }, 500);
  }
  if (params.has('y')) {
    const target = +params.get('y');
    setTimeout(() => { window.scrollTo(0, target); measure(); }, 120);
  }
})();
