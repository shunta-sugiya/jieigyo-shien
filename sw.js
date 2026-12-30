// 電波がなくても使えるようにする。中身を変えたら、VERSION を app.js の VERSION と一緒に上げる
const VERSION = 13, APP = 'app-' + VERSION, FONT = 'font-1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'store.js', 'paper.js', 'tel.js', 'vcf.js', 'slips.js', 'ledger.js', 'prices.js', 'pricebook.js', 'holiday.js', 'backup.js', 'stamp.js', 'stampset.js', 'vendor/pdf-lib.min.js', 'vendor/fontkit.umd.min.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-180.png'];
const FONTS = ['fonts/BIZUDPGothic-Regular.ttf', 'fonts/BIZUDPGothic-Bold.ttf'];
self.addEventListener('install', e => e.waitUntil((async () => {
  // 1つでも取れなければ取り込まない。?v= は、配信元に残った古い写しを受け取らないため
  const got = await Promise.all(SHELL.map(async u => { const r = await fetch(`${u}?v=${VERSION}`, { cache: 'reload' }); if (!r.ok) throw new Error(u); return [u, r]; }));
  if (!(await got.find(([u]) => u === 'app.js')[1].clone().text()).includes(`const VERSION = ${VERSION},`)) throw new Error('版が違う');
  const c = await caches.open(APP); for (const [u, r] of got) await c.put(u, r);
  const f = await caches.open(FONT); for (const u of FONTS) if (!await f.match(u)) await f.add(u);
  // 切り替えは「更新する」を押したとき。そのボタンがない版7以前からは、すぐ切り替える
  if ((await caches.keys()).some(k => /^app-[1-7]$/.test(k))) await self.skipWaiting();
})()));
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== APP && k !== FONT) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(APP).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || caches.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
