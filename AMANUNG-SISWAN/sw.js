const CACHE_NAME = 'amanung-siswan-v19';
const APP_ASSETS = [
  './',
  './index.html',
  './vocabulary.html',
  './forum.html',
  './leaderboard.html',
  './profile.html',
  './js/home.js',
  './js/vocabulary.js',
  './js/forum.js',
  './js/leaderboard.js',
  './js/profile.js',
  './js/rooms.js',
  './js/script.js',
  './js/theme.js',
  './js/voice-room.js',
  './css/style.css',
  './css/theme.css',
  './css/voice-room.css',
  './manifest.json',
  './assets/image.png',
  './logout.html',
  './voice-room.html'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith('amanung-siswan-') && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    } catch (error) {
      if (request.mode === 'navigate') {
        const page = url.pathname.endsWith('/voice-room.html') || url.pathname.endsWith('/voice-room')
          ? './voice-room.html'
          : './index.html';
        const fallback = await cache.match(page);
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
