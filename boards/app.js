/* ASG Boards - single page kanban app */
(function () {
  'use strict';

  var KEY = 'asg-kanban-v1';
  var LANG_KEY = 'asg-kanban-lang';

  var I18N = {
    ar: {
      boards: 'البوردات', newBoard: 'بورد جديد', newList: 'قائمة جديدة', addCard: 'إضافة كارت',
      addList: 'إضافة قائمة', cards: 'كارت', card: 'كارت', search: 'بحث', export: 'تصدير',
      import: 'استيراد', desc: 'الوصف', labels: 'الملصقات', due: 'تاريخ الاستحقاق',
      checklist: 'قائمة المهام', labelName: 'اسم الملصق', add: 'إضافة', del: 'حذف', dup: 'نسخ',
      checkNew: 'مهمة جديدة', boardName: 'اسم البورد', listName: 'اسم القائمة', cardTitle: 'عنوان الكارت',
      moved: 'تم النقل', deleted: 'تم الحذف', undo: 'تراجع', noBoards: 'مفيش بوردات لسه',
      noBoardsSub: 'ابدأ ببورد جديد ونظّم شغلك', noLists: 'مفيش قوائم في البورد ده',
      noListsSub: 'ضيف قائمة عشان تبدأ', noCards: 'مفيش كروت', emptySearch: 'مفيش نتائج',
      confirmDelBoard: 'تحذف البورد ده؟', confirmDelList: 'تحذف القائمة دي؟', confirmDelCard: 'تحذف الكارت ده؟',
      created: 'تم الإنشاء', saved: 'تم الحفظ', cardNew: 'كارت جديد', imported: 'تم الاستيراد', badFile: 'الملف مش صالح'
    },
    en: {
      boards: 'Boards', newBoard: 'New board', newList: 'New list', addCard: 'Add a card',
      addList: 'Add a list', cards: 'cards', card: 'card', search: 'Search', export: 'Export',
      import: 'Import', desc: 'Description', labels: 'Labels', due: 'Due date',
      checklist: 'Checklist', labelName: 'Label name', add: 'Add', del: 'Delete', dup: 'Duplicate',
      checkNew: 'New item', boardName: 'Board name', listName: 'List name', cardTitle: 'Card title',
      moved: 'Moved', deleted: 'Deleted', undo: 'Undo', noBoards: 'No boards yet',
      noBoardsSub: 'Create a board to get organised', noLists: 'This board has no lists',
      noListsSub: 'Add a list to start', noCards: 'No cards', emptySearch: 'No results',
      confirmDelBoard: 'Delete this board?', confirmDelList: 'Delete this list?', confirmDelCard: 'Delete this card?',
      created: 'Created', saved: 'Saved', cardNew: 'New card', imported: 'Imported', badFile: 'Invalid file'
    }
  };

  var lang = localStorage.getItem(LANG_KEY) || 'ar';
  function t(k) { return (I18N[lang] && I18N[lang][k]) || k; }

  var COLORS = ['#0079bf', '#519839', '#b04632', '#89609e', '#cd5a91', '#4bbf6b', '#00aecc', '#838c91'];

  var state = load();

  function uid() { return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && Array.isArray(s.boards)) return s;
      }
    } catch (e) {}
    return seed();
  }

  function seed() {
    var b1 = {
      id: 'b-seed', title: lang === 'ar' ? 'مشاريع ASG' : 'ASG projects', color: COLORS[0],
      lists: [
        { id: uid(), title: lang === 'ar' ? 'للعمل' : 'To do', cards: [
          { id: uid(), title: lang === 'ar' ? 'موقع العيادة' : 'Clinic website', desc: '', labels: [{ name: lang === 'ar' ? 'موقع' : 'Site', color: '#4bbf6b' }], due: '', checklist: [] },
          { id: uid(), title: lang === 'ar' ? 'بوت الواتس' : 'WhatsApp bot', desc: '', labels: [{ name: lang === 'ar' ? 'بوت' : 'Bot', color: '#89609e' }], due: '', checklist: [] }
        ]},
        { id: uid(), title: lang === 'ar' ? 'شغال' : 'Doing', cards: [
          { id: uid(), title: lang === 'ar' ? 'نسخة تريلو' : 'Trello clone', desc: '', labels: [{ name: lang === 'ar' ? 'تجربة' : 'Test', color: '#cd5a91' }], due: '', checklist: [] }
        ]},
        { id: uid(), title: lang === 'ar' ? 'خلص' : 'Done', cards: [] }
      ]
    };
    return { boards: [b1] };
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------- undo ---------- */
  var undoSnap = null;
  function snap() { undoSnap = JSON.stringify(state); }
  function undo() {
    if (!undoSnap) return;
    state = JSON.parse(undoSnap);
    undoSnap = null;
    save(); render(); toast(t('saved'), false);
  }

  var toastTimer = null;
  function toast(msg, withUndo) {
    var box = $('#toast');
    $('#toastText').textContent = msg;
    $('#toastUndo').style.display = withUndo ? '' : 'none';
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.hidden = true; }, 4000);
  }

  /* ---------- routing ---------- */
  var currentBoardId = null;
  var filterText = '';

  function hashBoard() {
    var m = location.hash.match(/^#b\/(.+)$/);
    return m ? m[1] : null;
  }

  function render() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    $('#btnLang').textContent = lang === 'ar' ? 'EN' : 'ع';
    $('#globalSearch').placeholder = t('search');
    $('#btnExport').textContent = t('export');
    $('#btnImport').textContent = t('import');
    var view = $('#view');
    view.innerHTML = '';
    if (currentBoardId && findBoard(currentBoardId)) view.appendChild(renderBoard(findBoard(currentBoardId)));
    else view.appendChild(renderHome());
  }

  function findBoard(id) { return state.boards.filter(function (b) { return b.id === id; })[0]; }
  function findList(board, id) { return board.lists.filter(function (l) { return l.id === id; })[0]; }
  function findCard(board, id) {
    for (var i = 0; i < board.lists.length; i++) {
      var c = board.lists[i].cards.filter(function (x) { return x.id === id; })[0];
      if (c) return { card: c, list: board.lists[i] };
    }
    return null;
  }

  /* ---------- home ---------- */
  function renderHome() {
    var wrap = el('div');
    var grid = el('div', 'boards');
    var q = filterText.toLowerCase();
    state.boards.forEach(function (b) {
      if (q && b.title.toLowerCase().indexOf(q) === -1) return;
      var tile = el('div', 'board-tile');
      tile.style.background = b.color;
      var count = b.lists.reduce(function (n, l) { return n + l.cards.length; }, 0);
      tile.appendChild(el('div', 't', b.title));
      tile.appendChild(el('div', 'c', count + ' ' + t('cards')));
      var x = el('button', 'x', '\u00d7');
      x.onclick = function (e) {
        e.stopPropagation();
        snap();
        state.boards = state.boards.filter(function (o) { return o.id !== b.id; });
        save(); render(); toast(t('deleted'), true);
      };
      tile.appendChild(x);
      tile.onclick = function () { currentBoardId = b.id; location.hash = '#b/' + b.id; render(); };
      grid.appendChild(tile);
    });
    var nb = el('button', 'new-board', '+ ' + t('newBoard'));
    nb.onclick = function () {
      snap();
      var b = { id: uid(), title: t('newBoard'), color: COLORS[state.boards.length % COLORS.length], lists: [] };
      state.boards.push(b); save(); currentBoardId = b.id; location.hash = '#b/' + b.id; render();
      var inp = document.querySelector('.board-title');
      if (inp) { inp.focus(); inp.select(); }
    };
    grid.appendChild(nb);
    if (!state.boards.length) {
      var empty = el('div', 'empty');
      empty.appendChild(el('h2', null, t('noBoards')));
      empty.appendChild(el('p', null, t('noBoardsSub')));
      wrap.appendChild(empty);
    }
    wrap.appendChild(grid);
    return wrap;
  }

  /* ---------- board ---------- */
  function renderBoard(board) {
    var wrap = el('div');
    var head = el('div', 'board-head');
    var back = el('button', 'ghost', '\u2039 ' + t('boards'));
    back.onclick = function () { currentBoardId = null; location.hash = ''; render(); };
    var bt = el('input', 'board-title');
    bt.value = board.title;
    bt.onchange = function () { snap(); board.title = bt.value.trim() || board.title; save(); };
    head.appendChild(bt);
    head.appendChild(back);
    wrap.appendChild(head);
    var row = el('div', 'board-wrap');
    row.dataset.board = board.id;

    board.lists.forEach(function (list) {
      row.appendChild(renderList(board, list));
    });

    var addList = el('div', 'add-list');
    var btn = el('button', 'ghost', '+ ' + t('addList'));
    btn.style.width = '100%';
    btn.onclick = function () {
      snap();
      var list = { id: uid(), title: t('newList'), cards: [] };
      board.lists.push(list);
      save(); render();
      var inp = document.querySelector('[data-list="' + list.id + '"] .list-title');
      if (inp) { inp.focus(); inp.select(); }
    };
    addList.appendChild(btn);
    row.appendChild(addList);
    wrap.appendChild(row);
    return wrap;
  }

  function renderList(board, list) {
    var box = el('div', 'list');
    box.dataset.list = list.id;
    var head = el('div', 'list-head');

    var title = el('input', 'list-title');
    title.value = list.title;
    title.onchange = function () { snap(); list.title = title.value; save(); };
    head.appendChild(title);

    head.appendChild(el('span', 'list-count', String(list.cards.length)));

    var del = el('button', 'icon', '\u00d7');
    del.title = t('del');
    del.onclick = function () {
      snap();
      board.lists = board.lists.filter(function (l) { return l.id !== list.id; });
      save(); render(); toast(t('deleted'), true);
    };
    head.appendChild(del);
    box.appendChild(head);

    var cards = el('div', 'cards');
    cards.dataset.list = list.id;

    var q = filterText.toLowerCase();
    list.cards.forEach(function (card) {
      if (q && card.title.toLowerCase().indexOf(q) === -1) return;
      cards.appendChild(renderCard(board, list, card));
    });
    if (!list.cards.length) {
      var e = el('div', 'empty');
      e.style.padding = '10px';
      e.style.fontSize = '13px';
      e.textContent = t('noCards');
      cards.appendChild(e);
    }
    box.appendChild(cards);

    var add = el('button', 'add-card', '+ ' + t('addCard'));
    add.onclick = function () {
      snap();
      var card = { id: uid(), title: t('cardNew'), desc: '', labels: [], due: '', checklist: [] };
      list.cards.push(card);
      save(); render();
      openPanel(board, list, card);
      focusPanelTitle();
    };
    box.appendChild(add);
    return box;
  }

  function renderCard(board, list, card) {
    var c = el('div', 'card');
    c.dataset.card = card.id;
    c.appendChild(el('div', 'ct', card.title));

    var meta = el('div', 'meta');
    (card.labels || []).forEach(function (l) {
      var chip = el('span', 'chip');
      chip.style.background = l.color;
      chip.title = l.name;
      meta.appendChild(chip);
    });
    if (card.due) {
      var d = el('span', 'due', card.due.slice(5));
      if (new Date(card.due) < new Date(new Date().toDateString())) d.className = 'due over';
      meta.appendChild(d);
    }
    var cl = card.checklist || [];
    if (cl.length) {
      var done = cl.filter(function (x) { return x.done; }).length;
      meta.appendChild(el('span', 'check-mini', done + '/' + cl.length));
    }
    if (meta.children.length) c.appendChild(meta);

    c.addEventListener('pointerdown', function (ev) { startDrag(ev, board, list, card, c); });
    c.addEventListener('click', function () { if (!dragMoved) openPanel(board, list, card); });
    return c;
  }

  /* ---------- drag & drop (pointer events) ---------- */
  var drag = null;
  var dragMoved = false;

  function startDrag(ev, board, list, card, node) {
    if (ev.button != null && ev.button !== 0) return;
    if (filterText) return;
    dragMoved = false;
    drag = { board: board, list: list, card: card, node: node, startX: ev.clientX, startY: ev.clientY, active: false, ghost: null, ph: null, offsetX: 0, offsetY: 0 };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  }

  function onMove(ev) {
    if (!drag) return;
    if (!drag.active) {
      if (Math.abs(ev.clientX - drag.startX) < 5 && Math.abs(ev.clientY - drag.startY) < 5) return;
      beginDrag(ev);
    }
    dragMoved = true;
    ev.preventDefault();
    drag.ghost.style.left = (ev.clientX - drag.offsetX) + 'px';
    drag.ghost.style.top = (ev.clientY - drag.offsetY) + 'px';
    var target = document.elementFromPoint(ev.clientX, ev.clientY);
    var cardsBox = target && target.closest ? target.closest('.cards') : null;
    if (!cardsBox) return;
    var kids = Array.prototype.filter.call(cardsBox.children, function (n) { return n.classList.contains('card') && n !== drag.node; });
    var after = null;
    for (var i = 0; i < kids.length; i++) {
      var r = kids[i].getBoundingClientRect();
      if (ev.clientY < r.top + r.height / 2) { after = kids[i]; break; }
    }
    if (after) cardsBox.insertBefore(drag.ph, after);
    else cardsBox.appendChild(drag.ph);
  }

  function beginDrag(ev) {
    var r = drag.node.getBoundingClientRect();
    drag.offsetX = drag.startX - r.left;
    drag.offsetY = drag.startY - r.top;
    var g = drag.node.cloneNode(true);
    g.classList.add('dragging');
    g.style.width = r.width + 'px';
    g.style.left = (ev.clientX - drag.offsetX) + 'px';
    g.style.top = (ev.clientY - drag.offsetY) + 'px';
    document.body.appendChild(g);
    drag.ghost = g;
    var ph = el('div', 'placeholder');
    ph.style.height = r.height + 'px';
    drag.ph = ph;
    drag.node.style.display = 'none';
    drag.active = true;
  }

  function onUp() {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onUp);
    if (!drag) return;
    if (!drag.active) { drag = null; return; }

    var ph = drag.ph;
    var cardsBox = ph.parentNode;
    var targetListId = cardsBox ? cardsBox.dataset.list : null;
    var targetList = targetListId ? findList(drag.board, targetListId) : null;

    if (targetList) {
      var index = 0;
      var sibs = Array.prototype.filter.call(cardsBox.children, function (n) { return n.classList.contains('card'); });
      for (var i = 0; i < sibs.length; i++) {
        if (sibs[i] === ph) break;
        index++;
      }
      var fromList = drag.list;
      var fromIdx = fromList.cards.indexOf(drag.card);
      snap();
      fromList.cards.splice(fromIdx, 1);
      if (targetList === fromList && fromIdx < index) index--;
      targetList.cards.splice(Math.max(0, index), 0, drag.card);
      save();
      toast(t('moved'), true);
    }

    if (drag.ghost && drag.ghost.parentNode) drag.ghost.parentNode.removeChild(drag.ghost);
    if (ph && ph.parentNode) ph.parentNode.removeChild(ph);
    drag = null;
    render();
    setTimeout(function () { dragMoved = false; }, 0);
  }

  /* ---------- card panel ---------- */
  var openCard = null;
  var openCtx = null;

  function openPanel(board, list, card) {
    openCard = card; openCtx = { board: board, list: list };
    $('#panel').hidden = false;
    $('#panelTitle').textContent = card.title;
    $('#panelDesc').value = card.desc || '';
    $('#panelDue').value = card.due || '';
    renderLabels(); renderChecklist();
    $('#labelName').value = '';
  }

  function closePanel() { $('#panel').hidden = true; openCard = null; openCtx = null; }

  function focusPanelTitle() {
    var pt = $('#panelTitle');
    pt.focus();
    var r = document.createRange();
    r.selectNodeContents(pt);
    var sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(r);
  }

  function renderLabels() {
    var box = $('#panelLabels');
    box.innerHTML = '';
    (openCard.labels || []).forEach(function (l, i) {
      var lb = el('span', 'lb', l.name);
      lb.style.background = l.color;
      var rm = el('span', 'rm', '\u00d7');
      rm.onclick = function () {
        snap();
        openCard.labels.splice(i, 1);
        save(); renderLabels(); render();
      };
      lb.appendChild(rm);
      box.appendChild(lb);
    });
  }

  function renderChecklist() {
    var box = $('#checklist');
    box.innerHTML = '';
    var cl = openCard.checklist || [];
    if (cl.length) {
      var done = cl.filter(function (x) { return x.done; }).length;
      var pct = Math.round((done / cl.length) * 100);
      var pr = el('div', 'progress');
      var bar = el('i'); bar.style.width = pct + '%';
      pr.appendChild(bar);
      box.appendChild(pr);
    }
    cl.forEach(function (item, i) {
      var row = el('div', 'check-item');
      var cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = !!item.done;
      cb.onchange = function () { snap(); item.done = cb.checked; save(); renderChecklist(); render(); };
      var sp = el('span', item.done ? 'done' : '', item.text);
      var rm = el('button', 'icon', '\u00d7');
      rm.onclick = function () { snap(); cl.splice(i, 1); save(); renderChecklist(); render(); };
      row.appendChild(cb); row.appendChild(sp); row.appendChild(rm);
      box.appendChild(row);
    });
  }

  /* ---------- wire up ---------- */
  document.addEventListener('DOMContentLoaded', init);
  init();

  function init() {
    var hb = hashBoard();
    if (hb) currentBoardId = hb;
    render();

    $('#brandHome').onclick = function () { currentBoardId = null; location.hash = ''; filterText = ''; $('#globalSearch').value = ''; render(); };
    $('#btnLang').onclick = function () {
      lang = lang === 'ar' ? 'en' : 'ar';
      localStorage.setItem(LANG_KEY, lang);
      render();
      if (openCard) renderLabels(), renderChecklist();
    };
    $('#globalSearch').addEventListener('input', function (e) {
      filterText = e.target.value.trim();
      render();
    });
    $('#btnExport').onclick = function () {
      var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'asg-boards.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    };
    $('#btnImport').onclick = function () { $('#fileImport').click(); };
    $('#fileImport').onchange = function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var data = JSON.parse(r.result);
          if (!data || !Array.isArray(data.boards)) throw new Error('bad');
          snap(); state = data; save(); currentBoardId = null; render(); toast(t('imported'), true);
        } catch (err) { toast(t('badFile'), false); }
      };
      r.readAsText(f);
      e.target.value = '';
    };

    $('#panelClose').onclick = closePanel;
    $('#panel').addEventListener('click', function (e) { if (e.target.id === 'panel') closePanel(); });

    $('#panelTitle').addEventListener('blur', function () {
      if (!openCard) return;
      snap(); openCard.title = $('#panelTitle').textContent.trim() || openCard.title; save(); render();
    });
    $('#panelDesc').addEventListener('change', function () {
      if (!openCard) return; snap(); openCard.desc = $('#panelDesc').value; save();
    });
    $('#panelDue').addEventListener('change', function () {
      if (!openCard) return; snap(); openCard.due = $('#panelDue').value; save(); render();
    });
    $('#labelAddBtn').onclick = function () {
      if (!openCard) return;
      var name = $('#labelName').value.trim();
      if (!name) return;
      snap();
      openCard.labels = openCard.labels || [];
      openCard.labels.push({ name: name, color: $('#labelColor').value });
      save(); $('#labelName').value = ''; renderLabels(); render();
    };
    $('#checkAddBtn').onclick = function () {
      if (!openCard) return;
      var txt = $('#checkText').value.trim();
      if (!txt) return;
      snap();
      openCard.checklist = openCard.checklist || [];
      openCard.checklist.push({ text: txt, done: false });
      save(); $('#checkText').value = ''; renderChecklist(); render();
    };
    $('#panelDuplicate').onclick = function () {
      if (!openCard || !openCtx) return;
      snap();
      var copy = JSON.parse(JSON.stringify(openCard));
      copy.id = uid(); copy.title = copy.title + ' (2)';
      var idx = openCtx.list.cards.indexOf(openCard);
      openCtx.list.cards.splice(idx + 1, 0, copy);
      save(); render(); toast(t('created'), true); closePanel();
    };
    $('#panelDelete').onclick = function () {
      if (!openCard || !openCtx) return;
      snap();
      var idx = openCtx.list.cards.indexOf(openCard);
      openCtx.list.cards.splice(idx, 1);
      save(); render(); toast(t('deleted'), true); closePanel();
    };
    $('#toastUndo').onclick = function () { undo(); $('#toast').hidden = true; };

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closePanel(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;
      if (e.key.toLowerCase() === 'n' && currentBoardId) {
        var b = findBoard(currentBoardId);
        if (!b || !b.lists.length) return;
        e.preventDefault();
        snap();
        var card = { id: uid(), title: t('cardNew'), desc: '', labels: [], due: '', checklist: [] };
        b.lists[0].cards.push(card);
        save(); render();
        openPanel(b, b.lists[0], card);
        focusPanelTitle();
      }
    });
  }
})();
