// Офлайн. При каждом изменении файлов приложения увеличь VERSION, иначе телефон не увидит обновление.
const VERSION = 8;
const CACHE = `diary-${VERSION}`;
const FONTS = 'diary-fonts';
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Montserrat:wght@300..700&display=swap';
const FILES = ['./', 'manifest.webmanifest', 'css/style.css', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/backup.js', 'js/dates.js', 'js/db.js', 'js/fun.js', 'js/model.js', 'js/parser.js', 'js/pets.js', 'js/stats.js', 'js/ui.js',
  'img/pets/crested.webp', 'img/pets/cat.webp', 'img/pets/lamb.webp', 'img/pets/maltipoo.webp', 'img/pets/bull.webp', 'img/pets/bear.webp',
  'js/screens/calendar.js', 'js/screens/finish.js', 'js/screens/program.js', 'js/screens/progress.js', 'js/screens/today.js', 'js/screens/workout.js'];

async function cacheFonts() {
  const c = await caches.open(FONTS);
  if (await c.match(FONT_CSS)) return;
  const res = await fetch(FONT_CSS);
  if (!res.ok) return;
  const urls = [...(await res.clone().text()).matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]);
  await c.addAll([...new Set(urls)]);
  await c.put(FONT_CSS, res);
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
  e.waitUntil(cacheFonts().catch(() => {})); // без шрифта приложение всё равно работает
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('diary-') && k !== CACHE && k !== FONTS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });

async function font(req) {
  const c = await caches.open(FONTS);
  const hit = await c.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) c.put(req.url, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) { e.respondWith(font(e.request)); return; }
  if (url.origin !== location.origin) return;
  const isApp = e.request.mode === 'navigate' && url.href.split(/[?#]/)[0].replace(/index\.html$/, '') === self.registration.scope;
  e.respondWith(caches.open(CACHE).then((c) => c.match(isApp ? './' : e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});
