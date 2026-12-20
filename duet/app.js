// ASG Duet front-end
const API = "https://gsfopnsiyqiwthfvpbli.supabase.co/functions/v1/asg-duet";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const nativeBridge = (typeof window !== "undefined" && window.ASG && typeof window.ASG.schedule === "function") ? window.ASG : null;

const state = {
  token: localStorage.getItem("asg_token") || "",
  user: JSON.parse(localStorage.getItem("asg_user") || "null"),
  conversationId: null,
  conversations: [],
  reminders: [],
  pending: null, // {email, purpose}
  streaming: false,
  timer: null,
};

function saveAuth(token, user) {
  state.token = token; state.user = user;
  if (token) { localStorage.setItem("asg_token", token); localStorage.setItem("asg_user", JSON.stringify(user)); }
  else { localStorage.removeItem("asg_token"); localStorage.removeItem("asg_user"); }
}
async function api(path, opts = {}) {
  const r = await fetch(API + path, {
    ...opts,
    headers: {
      "content-type": "application/json",
      ...(state.token ? { authorization: "Bearer " + state.token } : {}),
      ...(opts.headers || {}),
    },
  });
  let j = null;
  try { j = await r.json(); } catch { j = {}; }
  if (!r.ok) throw Object.assign(new Error(j.message || j.error || "خطأ"), { payload: j, status: r.status });
  return j;
}
function toast(msg, ms = 2600) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), ms);
}

/* ---------------- auth UI ---------------- */
const sheet = $("#authSheet");
const panes = { login: $("#paneLogin"), signup: $("#paneSignup"), otp: $("#paneOtp") };
let currentPane = "login";

function sizeSheet() {
  const p = panes[currentPane];
  if (!p) return;
  sheet.style.height = (p.scrollHeight + 34 + 26) + "px";
}
function showPane(name, dir = 1) {
  if (name === currentPane) return;
  const from = panes[currentPane], to = panes[name];
  from.classList.remove("active");
  from.classList.toggle("right", dir < 0);
  to.classList.remove("right");
  to.classList.add("active");
  currentPane = name;
  requestAnimationFrame(sizeSheet);
  setTimeout(sizeSheet, 60);
}
window.addEventListener("resize", sizeSheet);
setTimeout(sizeSheet, 80);

$$("[data-go]").forEach((b) => b.addEventListener("click", () => {
  const go = b.dataset.go;
  showPane(go, go === "signup" ? 1 : -1);
  $("#heroLine").textContent = go === "signup" ? "خطوة واحدة وتكون جوه" : "مساعدك الشخصي";
}));

$$(".eye").forEach((b) => b.addEventListener("click", () => {
  const inp = b.previousElementSibling;
  inp.type = inp.type === "password" ? "text" : "password";
  b.style.opacity = inp.type === "text" ? "1" : ".55";
}));

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector(".primary"), err = $("#loginErr");
  err.textContent = ""; btn.classList.add("loading"); btn.disabled = true;
  try {
    const j = await api("/auth/login", { method: "POST", body: JSON.stringify({ email: f.email.value.trim(), password: f.password.value }) });
    saveAuth(j.token, j.user); enterHome();
  } catch (ex) {
    if (ex.payload?.error === "unverified") {
      state.pending = { email: f.email.value.trim(), purpose: "signup" };
      $("#otpSub").textContent = "الإيميل لسه متأكدش — ابعت كود جديد";
      showPane("otp", 1);
    } else err.textContent = ex.message || "مش قادر أدخل";
  } finally { btn.classList.remove("loading"); btn.disabled = false; }
});

$("#signupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector(".primary"), err = $("#signupErr");
  err.textContent = "";
  if (f.password.value !== f.confirm.value) { err.textContent = "الباسوردين مش زي بعض"; return; }
  btn.classList.add("loading"); btn.disabled = true;
  try {
    const j = await api("/auth/signup", { method: "POST", body: JSON.stringify({ name: f.name.value.trim(), email: f.email.value.trim(), password: f.password.value }) });
    state.pending = { email: j.to || f.email.value.trim(), purpose: "signup" };
    $("#otpSub").textContent = "بعتنا ٦ أرقام على " + state.pending.email;
    showPane("otp", 1); focusOtp(0);
    toast("وصلك كود على الإيميل");
  } catch (ex) {
    if (ex.payload?.error === "mail_failed") err.textContent = "مش قادر أبعت الكود على الإيميل دلوقتي. مش هكدب عليك — الإرسال نفسه فيه مشكلة.";
    else if (ex.payload?.error === "exists") { err.textContent = ex.message; showPane("login", -1); }
    else err.textContent = ex.message || "حصلت مشكلة";
  } finally { btn.classList.remove("loading"); btn.disabled = false; }
});

/* OTP */
const otpBoxes = $$("#otpBoxes input");
function otpValue() { return otpBoxes.map((b) => b.value).join(""); }
function focusOtp(i) { if (otpBoxes[i]) otpBoxes[i].focus(); }
otpBoxes.forEach((b, i) => {
  b.addEventListener("input", () => {
    b.value = b.value.replace(/\D/g, "").slice(-1);
    $("#otpBoxes").classList.remove("error");
    if (b.value && i < 5) focusOtp(i + 1);
    if (otpValue().length === 6) $("#otpVerify").click();
  });
  b.addEventListener("keydown", (e) => {
    if (e.key === "Backspace" && !b.value && i > 0) focusOtp(i - 1);
  });
  b.addEventListener("paste", (e) => {
    const t = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 6);
    if (t.length) { e.preventDefault(); t.split("").forEach((c, k) => { if (otpBoxes[k]) otpBoxes[k].value = c; }); if (t.length === 6) $("#otpVerify").click(); }
  });
});
function setOtpState(kind, msg) {
  const s = $("#otpState"); s.className = "otp-state" + (kind ? " " + kind : ""); s.textContent = msg || "";
  $("#otpBoxes").classList.toggle("error", kind === "bad");
  $("#otpBoxes").classList.toggle("ok", kind === "good");
}
function ensureResetField() {
  if ($("#resetPw")) return;
  const wrap = document.createElement("label");
  wrap.className = "field";
  wrap.style.marginTop = "6px";
  wrap.innerHTML = '<span class="field-label">الباسورد الجديد</span><span class="pw-wrap"><input id="resetPw" type="password" dir="ltr" placeholder="٦ حروف على الأقل" minlength="6" /><button type="button" class="eye" aria-label="اظهر">👁</button></span>';
  $("#paneOtp").insertBefore(wrap, $("#otpState"));
  wrap.querySelector(".eye").addEventListener("click", (e) => {
    const i = wrap.querySelector("input");
    i.type = i.type === "password" ? "text" : "password";
  });
}
$("#otpVerify").addEventListener("click", async () => {
  const code = otpValue();
  if (code.length !== 6) { setOtpState("bad", "اكتب الـ٦ أرقام كلهم"); return; }
  const isReset = state.pending?.purpose === "reset";
  const newPw = isReset ? ($("#resetPw")?.value || "") : "";
  if (isReset && newPw.length < 6) { setOtpState("bad", "اكتب باسورد جديد ٦ حروف على الأقل"); return; }
  const btn = $("#otpVerify"); btn.classList.add("loading"); btn.disabled = true;
  setOtpState("", "بنتأكد من الكود…");
  try {
    const j = isReset
      ? await api("/auth/reset/verify", { method: "POST", body: JSON.stringify({ email: state.pending.email, code, password: newPw }) })
      : await api("/auth/verify", { method: "POST", body: JSON.stringify({ email: state.pending.email, code }) });
    setOtpState("good", "تم التأكيد ✓");
    saveAuth(j.token, j.user);
    setTimeout(enterHome, 650);
  } catch (ex) {
    setOtpState("bad", ex.message || "الكود مش مظبوط");
    otpBoxes.forEach((b) => (b.value = ""));
    focusOtp(0);
  } finally { btn.classList.remove("loading"); btn.disabled = false; }
});
$("#otpResend").addEventListener("click", async () => {
  try {
    await api("/auth/resend", { method: "POST", body: JSON.stringify({ email: state.pending.email }) });
    setOtpState("", "بعتنا كود جديد");
  } catch (ex) { setOtpState("bad", ex.message || "مش قادر أبعت"); }
});
$("#otpBack").addEventListener("click", () => { showPane("login", -1); setOtpState("", ""); });
$("#forgotBtn").addEventListener("click", async () => {
  const email = $("#loginForm").email.value.trim();
  if (!email) { $("#loginErr").textContent = "اكتب إيميلك الأول"; return; }
  try {
    await api("/auth/reset", { method: "POST", body: JSON.stringify({ email }) });
    state.pending = { email, purpose: "reset" };
    $("#otpSub").textContent = "بعتنا كود لاستعادة الباسورد";
    ensureResetField();
    showPane("otp", 1); focusOtp(0);
  } catch (ex) { $("#loginErr").textContent = ex.message || "مش قادر أبعت"; }
});

/* ---------------- home ---------------- */
function enterHome() {
  $("#auth").classList.add("hidden");
  $("#home").classList.remove("hidden");
  const name = (state.user?.name || "").split(" ")[0] || "صاحبي";
  $("#welcomeHi").textContent = "أهلاً يا " + name;
  $("#meName").textContent = state.user?.email || "";
  loadConversations(); loadReminders(); loadMemory();
}
$("#logoutBtn").addEventListener("click", () => {
  saveAuth("", null);
  state.conversationId = null;
  closeSheets();
  $("#home").classList.add("hidden");
  $("#auth").classList.remove("hidden");
  showPane("login", -1);
  sizeSheet();
});

/* composer */
const input = $("#input");
function autoGrow() { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 132) + "px"; }
input.addEventListener("input", autoGrow);
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && window.innerWidth > 620) { e.preventDefault(); send(); }
});
$("#sendBtn").addEventListener("click", send);
$("#attachBtn").addEventListener("click", () => toast("الصور والملفات هتيجي في التحديث اللي بعده"));

/* markdown-lite */
function esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function md(src) {
  let s = esc(src || "");
  s = s.replace(/```([\s\S]*?)```/g, (_, c) => `<pre>${c.trim()}</pre>`);
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/^\s*#{1,4}\s*(.+)$/gm, '<span class="h">$1</span>');
  s = s.replace(/(^|\s)(https?:\/\/[^\s<]+)/g, (_, p, u) => `${p}<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  s = s.replace(/^\s*[-•]\s+(.+)$/gm, "• $1");
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]*asg-duet[^)]*)\)/g, "");
  s = s.replace(/https?:\/\/\S*asg-duet\/\S+/g, "");
  s = s.replace(/\n/g, "<br>");
  return s;
}
function addMsg(role, html, cls = "") {
  const wrap = document.createElement("div");
  wrap.className = "msg " + role;
  const b = document.createElement("div");
  b.className = "bubble " + cls;
  b.innerHTML = html;
  wrap.appendChild(b);
  $("#messages").appendChild(wrap);
  scrollDown();
  return b;
}
function scrollDown() { const c = $("#chatScroll"); c.scrollTop = c.scrollHeight; }

async function loadHistory(id) {
  state.conversationId = id;
  $("#messages").innerHTML = "";
  $("#home").classList.add("chatting");
  const j = await api("/messages?conversation_id=" + id);
  for (const m of j.messages) {
    if (m.role === "user") addMsg("user", esc(m.content || ""));
    else {
      let html = md(m.content || "");
      if (m.meta?.images?.length) html += m.meta.images.map((u) => `<img class="gen" src="${u}" alt="">`).join("");
      if (m.meta?.sources?.length) html += sourcesHtml(m.meta.sources);
      addMsg("bot", html);
    }
  }
  scrollDown();
}
function sourcesHtml(list) {
  return `<div class="srcs">` + list.map((s) => `<a class="src" href="${s.url}" target="_blank" rel="noopener"><span class="t">${esc(s.title || "")}</span><span class="u">${esc(s.url || "")}</span></a>`).join("") + `</div>`;
}

async function send() {
  const text = input.value.trim();
  if (!text || state.streaming) return;
  input.value = ""; autoGrow();
  if (!$("#home").classList.contains("chatting")) {
    // composer drops to the bottom: FLIP
    const c = $("#composer"), before = c.getBoundingClientRect();
    $("#home").classList.add("chatting");
    const after = c.getBoundingClientRect();
    const dy = before.top - after.top;
    if (Math.abs(dy) > 4) {
      c.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(.22,1,.36,1)" });
    }
  }
  addMsg("user", esc(text));
  state.streaming = true;
  $("#sendBtn").disabled = true;
  const bubble = addMsg("bot", '<span class="caret"></span>');
  let acc = "", images = [], sources = [];
  const statusEl = document.createElement("div");
  statusEl.className = "status-line";
  statusEl.innerHTML = '<span class="dots"><i></i><i></i><i></i></span><span>بيفكر…</span>';
  bubble.parentElement.before(statusEl);
  try {
    const r = await fetch(API + "/chat", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + state.token },
      body: JSON.stringify({ text, conversation_id: state.conversationId }),
    });
    if (!r.ok || !r.body) throw new Error("الرد مش راضي يجي");
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() || "";
      for (const line of lines) {
        const s = line.trim();
        if (!s.startsWith("data:")) continue;
        let j; try { j = JSON.parse(s.slice(5).trim()); } catch { continue; }
        if (j.status) statusEl.querySelector("span:last-child").textContent = j.status;
        if (j.delta) { acc += j.delta; bubble.innerHTML = md(acc) + '<span class="caret"></span>'; scrollDown(); }
        if (j.images) images = j.images;
        if (j.sources) sources = j.sources;
        if (j.reminder) { loadReminders(); toast("اتسجل المنبه ✓"); }
        if (j.error && !acc) { bubble.innerHTML = md("حصلت مشكلة: " + j.error); }
        if (j.done) {
          state.conversationId = j.conversation_id;
          let html = md(acc);
          if (images.length) html += images.map((u) => `<img class="gen" src="${u}" alt="">`).join("");
          if (sources.length) html += sourcesHtml(sources);
          bubble.innerHTML = html;
          scrollDown();
          loadConversations();
        }
      }
    }
  } catch (e) {
    bubble.innerHTML = md("معلش، حصلت مشكلة: " + (e.message || e));
  } finally {
    statusEl.remove();
    if (!acc) bubble.innerHTML = md("مردش عليّا. جرّب تاني.");
    state.streaming = false; $("#sendBtn").disabled = false;
  }
}

/* ---------------- sheets ---------------- */
const overlay = $("#overlay");
function openSheet(id) { overlay.classList.remove("hidden"); $(id).classList.remove("hidden"); }
function closeSheets() { overlay.classList.add("hidden"); $("#convsSheet").classList.add("hidden"); $("#settingsSheet").classList.add("hidden"); }
overlay.addEventListener("click", closeSheets);

$("#convsBtn").addEventListener("click", () => { loadConversations(); openSheet("#convsSheet"); });
$("#settingsBtn").addEventListener("click", () => { loadMemory(); loadReminders(); openSheet("#settingsSheet"); });
$("#newChatBtn").addEventListener("click", () => {
  state.conversationId = null;
  $("#messages").innerHTML = "";
  $("#home").classList.remove("chatting");
  closeSheets(); input.focus();
});

async function loadConversations() {
  try {
    const j = await api("/conversations");
    state.conversations = j.conversations || [];
    $("#convsList").innerHTML = state.conversations.length
      ? state.conversations.map((c) => `
        <div class="item ${c.id === state.conversationId ? "active" : ""}" data-id="${c.id}">
          <div style="min-width:0"><div class="it">${esc(c.title || "محادثة")}</div>
          <div class="is">${new Date(c.updated_at).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div></div>
          <button data-del="${c.id}" aria-label="حذف">✕</button>
        </div>`).join("")
      : `<div class="item"><div class="it" style="color:#8E88A3">مفيش محادثات لسه</div></div>`;
    $$("#convsList .item").forEach((el) => {
      el.addEventListener("click", async (e) => {
        if (e.target.dataset.del) {
          await api("/conversations?id=" + e.target.dataset.del, { method: "DELETE" });
          if (state.conversationId === e.target.dataset.del) { state.conversationId = null; $("#messages").innerHTML = ""; $("#home").classList.remove("chatting"); }
          loadConversations(); return;
        }
        closeSheets(); loadHistory(el.dataset.id);
      });
    });
  } catch (_) {}
}

async function loadMemory() {
  try {
    const j = await api("/memory");
    const list = j.memory || [];
    $("#memList").innerHTML = list.length
      ? list.slice(0, 40).map((m) => `<div class="item"><div class="it" style="white-space:normal;font-weight:500">${esc(m.fact)}</div><button data-mem="${m.id}">✕</button></div>`).join("")
      : `<div class="item"><div class="it" style="color:#8E88A3;font-weight:500">لسه بتعرفني — كل ما نتكلم هفتكر حاجات عنك</div></div>`;
    $$("#memList [data-mem]").forEach((b) => b.addEventListener("click", async () => {
      await api("/memory?id=" + b.dataset.mem, { method: "DELETE" }); loadMemory();
    }));
  } catch (_) {}
}

/* reminders + notifications */
async function loadReminders() {
  try {
    const j = await api("/reminders");
    state.reminders = j.reminders || [];
    const n = state.reminders.length;
    $("#remCount").textContent = n ? `${n} منبه جاي` : "مفيش منبهات";
    scheduleReminders();
    pushRemindersToNative();
  } catch (_) {}
}
function pushRemindersToNative() {
  if (!nativeBridge) return;
  try {
    nativeBridge.clearAll();
    for (const r of state.reminders) {
      nativeBridge.schedule(JSON.stringify({ id: r.id, text: r.text, time_ms: new Date(r.due_at).getTime() }));
    }
  } catch (e) {}
}
function scheduleReminders() {
  if (state.timer) state.timer.forEach(clearTimeout);
  state.timer = [];
  for (const r of state.reminders) {
    const ms = new Date(r.due_at).getTime() - Date.now();
    if (ms > 0 && ms < 1000 * 60 * 60 * 24) {
      state.timer.push(setTimeout(() => notify(r.text), ms));
    }
  }
}
async function notify(text) {
  if ("Notification" in window && Notification.permission === "granted") {
    const reg = await navigator.serviceWorker?.ready.catch(() => null);
    if (reg) reg.showNotification("ASG", { body: text, icon: "icon-192.png", badge: "icon-192.png", dir: "rtl", lang: "ar" });
    else new Notification("ASG", { body: text });
  } else toast("⏰ " + text, 6000);
}
$("#notifBtn").addEventListener("click", async () => {
  if (nativeBridge) { try { nativeBridge.requestNotifications(); } catch (e) {} }
  if (!("Notification" in window)) { toast("المتصفح ده مش بيدعم الإشعارات"); return; }
  const p = await Notification.requestPermission();
  $("#notifBtn").textContent = p === "granted" ? "مفعّلة ✓" : "مقفولة";
  $("#notifBtn").classList.toggle("on", p === "granted");
});
$("#remBtn").addEventListener("click", async () => {
  const txt = prompt("فكرني بإيه؟");
  if (!txt) return;
  const when = prompt("الوقت؟ مثال: 2026-12-21 07:30");
  if (!when) return;
  const d = new Date(when.replace(" ", "T"));
  if (isNaN(d.getTime())) { toast("الوقت مش مفهوم"); return; }
  await api("/reminders", { method: "POST", body: JSON.stringify({ text: txt, due_at: d.toISOString() }) });
  loadReminders(); toast("اتسجل ✓");
});

/* ---------------- init ---------------- */
async function boot() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (nativeBridge) { try { nativeBridge.requestNotifications(); } catch (e) {} }
  if (state.token) {
    try { const j = await api("/me"); state.user = j.user; saveAuth(state.token, j.user); enterHome(); return; }
    catch { saveAuth("", null); }
  }
  $("#auth").classList.remove("hidden");
  sizeSheet();
}
boot();
