'use strict';
/* The whole app is kept on the phone. Change VERSION with every release. */
const VERSION='looseleaf-6';
const FILES=['./','app.css','format.js','sync.js','app.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png',
  ...['newsreader-latin-wght-normal','newsreader-latin-ext-wght-normal','figtree-latin-wght-normal','figtree-latin-ext-wght-normal','figtree-latin-wght-italic','figtree-latin-ext-wght-italic'].map(f=>`fonts/${f}.woff2`)];
addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('looseleaf-')&&n!==VERSION).map(n=>caches.delete(n)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  e.respondWith(caches.open(VERSION).then(c=>c.match(r.mode==='navigate'?'./':r,{ignoreSearch:true})).then(hit=>hit||fetch(r)))});
