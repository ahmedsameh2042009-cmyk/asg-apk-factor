// سافانوت: إشعارات الموبايل. الإشعار بيوصل من غير محتوى، والسويسر وركر بيجيب آخر نتيجة من السيرفر.
const API = 'https://gsfopnsiyqiwthfvpbli.supabase.co/functions/v1/company';
function db(){ return new Promise((res)=>{ const r=indexedDB.open('savanot',1); r.onupgradeneeded=()=>{ r.result.createObjectStore('kv'); }; r.onsuccess=()=>res(r.result); r.onerror=()=>res(null); }); }
function getDev(){ return db().then(d=> new Promise((res)=>{ if(!d) return res(''); const t=d.transaction('kv','readonly').objectStore('kv').get('device'); t.onsuccess=()=>res(t.result||''); t.onerror=()=>res(''); })); }
self.addEventListener('install', (e)=> self.skipWaiting());
self.addEventListener('activate', (e)=> e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e)=>{
  e.waitUntil((async()=>{
    let text='في حاجة جديدة في سافانوت', chat=0;
    try{
      const dev = await getDev();
      if(dev){ const r = await fetch(API+'/api/agent/last?d='+encodeURIComponent(dev)); const j = await r.json(); if(j && j.text) text=j.text; if(j && j.chat_id) chat=j.chat_id; }
    }catch(_){}
    await self.registration.showNotification('سافانوت', { body: text, dir: 'rtl', lang: 'ar', tag: 'savanot', data: { chat } });
  })());
});
self.addEventListener('notificationclick', (e)=>{
  e.notification.close();
  const chat = (e.notification.data && e.notification.data.chat) || 0;
  const url = 'app.html?t=' + Date.now() + (chat ? ('&c=' + chat) : '');
  e.waitUntil((async()=>{
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for(const c of all){ if(c.url.indexOf('app.html')>=0){ try{ await c.focus(); c.postMessage({ openChat: chat }); return; }catch(_){} } }
    await self.clients.openWindow(url);
  })());
});
