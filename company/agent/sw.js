// Savanot service worker: بيمكّن التثبيت على الشاشة الرئيسية من غير ما يخزّن نسخة قديمة من الصفحة.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',(e)=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{ /* الشبكة دايمًا: مفيش كاش للصفحة */ });
