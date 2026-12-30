// 電波がなくても使えるようにする。中身を変えたら APP の番号を上げる
const APP = 'app-9', FONT = 'font-1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'store.js', 'paper.js', 'tel.js', 'slips.js', 'ledger.js', 'vendor/pdf-lib.min.js', 'vendor/fontkit.umd.min.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-180.png'];
const FONTS = ['fonts/BIZUDPGothic-Regular.ttf', 'fonts/BIZUDPGothic-Bold.ttf'];
self.addEventListener('install', e => e.waitUntil((async () => {
  await (await caches.open(APP)).addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
  const f = await caches.open(FONT); for (const u of FONTS) if (!await f.match(u)) await f.add(u);
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== APP && k !== FONT) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
