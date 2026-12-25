// Keeps the app shell available offline. Never stores anything from /api: that is patient data.
const CACHE = 'medassist-v5';
const SHELL = ['/', '/css/app.css', '/manifest.json', '/media/avatar.jpg', '/media/photo.jpg', '/media/icon-192.png',
    ...['main', 'api', 'dom', 'i18n', 'login', 'patient', 'chat', 'face', 'doctor', 'call'].map((n) => `/js/${n}.js`)];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
    e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
    const url = new URL(e.request.url);
    if (e.request.method !== 'GET' || url.origin !== location.origin || !SHELL.includes(url.pathname)) return;
    e.respondWith(fetch(e.request).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copy)); }
        return res;
    }).catch(() => caches.match(url.pathname)));
});
