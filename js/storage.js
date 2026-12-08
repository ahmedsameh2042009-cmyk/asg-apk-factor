const API = "https://gsfopnsiyqiwthfvpbli.supabase.co/functions/v1/agents/svc";

async function call(path, body, auth) {
  const h = { "content-type": "application/json" };
  if (auth) h.authorization = "Bearer " + auth;
  const r = await fetch(API + path, { method: body ? "POST" : "GET", headers: h, body: body ? JSON.stringify(body) : undefined });
  return await r.json();
}

async function handleAuth() {
  const email = document.getElementById('email').value;
  const password = document.getElementById('pass').value;
  try {
    const j = await call("/login", { email, password });
    if (j.token) {
      localStorage.setItem("asg_svc_token", j.token);
      window.location.href = "dashboard.html";
    } else {
      const s = await call("/signup", { email, password });
      localStorage.setItem("asg_svc_token", s.token);
      window.location.href = "dashboard.html";
    }
  } catch(e) { alert("خطأ في الاتصال"); }
}

async function savePlan() {
  const subject = document.getElementById('subject').value;
  const hours = document.getElementById('hours').value;
  const token = localStorage.getItem("asg_svc_token");
  const j = await call("/plan", { subject, exam_date: new Date().toISOString(), hours }, token);
  if (j.plan) {
    document.getElementById('result').classList.remove('hide');
    document.getElementById('planText').innerText = j.plan;
    document.getElementById('savedBadge').innerText = "رقم " + j.id;
  }
}