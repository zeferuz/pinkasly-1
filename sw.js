/* שומר את המעטפת ואת הספריות החיצוניות לעבודה ללא רשת (רק באירוח https).
   קוד המערכת עצמו נשמר ע"י ה-Loader ב-IndexedDB, ו-version.json לעולם לא נשמר כאן. */
const CACHE = 'pinkasly-shell-v1';
const CDN = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const SHELL = ['./', 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css',
    'https://fonts.googleapis.com/css2?family=Rubik:wght@300;400;500;700&display=swap'];
self.addEventListener('install', e => e.waitUntil(
    caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(u => c.add(u)))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
async function networkFirst(req) {
    const c = await caches.open(CACHE);
    try { const r = await fetch(req); if (r.ok) c.put('./', r.clone()); return r; }
    catch (err) { return (await c.match('./')) || Response.error(); }
}
async function cacheFirst(req) {
    const c = await caches.open(CACHE), hit = await c.match(req);
    if (hit) return hit;
    const r = await fetch(req);
    if (r.ok || r.type === 'opaque') c.put(req, r.clone());
    return r;
}
self.addEventListener('fetch', e => {
    const u = new URL(e.request.url);
    if (e.request.method !== 'GET') return;
    const shell = new URL('./', self.registration.scope).pathname;
    if (e.request.mode === 'navigate' && u.origin === location.origin && (u.pathname === shell || u.pathname === shell + 'index.html')) e.respondWith(networkFirst(e.request));
    else if (CDN.includes(u.hostname)) e.respondWith(cacheFirst(e.request));
});
