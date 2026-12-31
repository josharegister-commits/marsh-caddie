// Keeps the whole course on the phone so it works with no signal. Raise V with every update.
const V='mc-5',CORE=['./','index.html','app.css','app.js','holes.js','geo.js','games.js','coach.js','view.html','three.min.js','manifest.webmanifest','icon-180.png','icon-192.png'];
const IMG=[];for(let i=1;i<=18;i++)IMG.push(`img/g${i}.jpg`,`img/d${i}.png`,`img/p${i}.jpg`);
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(CORE.map(u=>new Request(u,{cache:'reload'})).concat(IMG))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==V).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)))});
