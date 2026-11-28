const CACHE_NAME = 'kanzuliman-pwa-v15';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './favicon.png',
  './css/app.css?v=15',
  './js/features.js?v=15',
  './js/app.js?v=15',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/ic_mecca.webp',
  './icons/ic_medina.webp',
  './icons/ic_grid_about.webp',
  './icons/ic_grid_khatme_quran.webp',
  './icons/ic_grid_mushaf.webp',
  './icons/ic_grid_roots.webp',
  './icons/ic_grid_sajdah.webp',
  './icons/ic_grid_tajweed.webp',
  './fonts/kona.ttf',
  './fonts/kona_bold.ttf',
  './fonts/kohinoor.otf',
  './fonts/kohinoor_bold.otf',
  './fonts/pdms_saleem_quran.ttf',
  './fonts/alqalam_quran_majeed.ttf',
  './fonts/noto_nastaliq_urdu.ttf',
  './fonts/urdu.ttf',
  './fonts/georgia.ttf',
  './data/suras.json',
  './data/paras.json',
  './data/sajdahs.json',
  './data/manzils.json',
  './data/roots.json',
  './data/online_tafsirs.json',
  './data/about.json',
  './data/mushaf_pages.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keyList) => Promise.all(
        keyList.map((key) => (key !== CACHE_NAME ? caches.delete(key) : Promise.resolve()))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Skip cross-origin requests (audio CDN, GitHub release downloads, etc.)
  if (url.origin !== self.location.origin) {
    return;
  }

  const path = url.pathname;
  const isAppShell =
    event.request.mode === 'navigate' ||
    path.endsWith('/') ||
    path.endsWith('/index.html') ||
    path.endsWith('/manifest.json') ||
    path.endsWith('.js') ||
    path.endsWith('.css');

  if (isAppShell) {
    // Network-First for code & HTML shell so updates on quran.abswer.com take effect immediately
    event.respondWith(
      fetch(event.request)
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return networkRes;
        })
        .catch(() => caches.match(event.request).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  if (path.includes('/data/')) {
    // Stale-While-Revalidate for JSON payloads so updated data loads cleanly
    event.respondWith(
      caches.match(event.request).then((cachedRes) => {
        const networkFetch = fetch(event.request).then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return networkRes;
        });
        return cachedRes || networkFetch;
      })
    );
    return;
  }

  // Cache-First for static fonts & icons
  event.respondWith(
    caches.match(event.request).then((cachedRes) => {
      if (cachedRes) return cachedRes;
      return fetch(event.request).then((networkRes) => {
        if (networkRes && networkRes.status === 200) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return networkRes;
      });
    })
  );
});
