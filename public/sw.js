// ================================================================
// METAR GO — Service Worker
// Offline-first for static assets, network-first for API calls
// ================================================================

const CACHE_VERSION = 'metar-go-v5.7.2-preview';
const STATIC_CACHE  = `${CACHE_VERSION}-static`;
const API_CACHE     = `${CACHE_VERSION}-api`;

// Static assets to pre-cache on install
const STATIC_ASSETS = [
    '/',
    '/index.html',
    '/styles.css',
    '/init.js',
    '/core.js',
    '/app.js',
    '/airport-db.js',
    '/airportfrequencies.js',
    '/metar-db.js',
    '/tools-extension.js',
    '/gc-tools-extension.patch.js',
    '/manifest.json',
    '/METAR_TAF Abbreviations.pdf',
    // Leaflet from CDN
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
    // App icon from GitHub (also used as launch screen image)
    'https://raw.githubusercontent.com/vincent6786/Notion_metar_advanced/main/app-icon.png',
    'https://raw.githubusercontent.com/vincent6786/Notion_metar_advanced/main/plane.PNG',
];

// API requests are never stored by the service worker. The application owns
// weather freshness and offline fallback; authentication and advisories stay network-only.

// ── Install: pre-cache all static assets ──────────────────────
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(STATIC_CACHE).then(cache => {
            // Cache each asset individually so one failure doesn't break all
            return Promise.allSettled(
                STATIC_ASSETS.map(url =>
                    cache.add(url).catch(err =>
                        console.warn('[SW] Failed to cache:', url, err)
                    )
                )
            );
        })
        // NOTE: no skipWaiting() here on purpose. If a new version deploys while
        // the app is open, we must NOT auto-activate and wipe the running page's
        // caches out from under it (that caused "stuck after a while"). The new
        // worker waits until the user taps the "Update available" banner, which
        // posts SKIP_WAITING (handled below).
    );
});

// ── Activate: remove old caches ───────────────────────────────
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(
                keys
                    .filter(k => k.startsWith('metar-go-') && k !== STATIC_CACHE && k !== API_CACHE)
                    .map(k => caches.delete(k))
            )
        ).then(() => self.clients.claim())
    );
});

// ── Message: let the page trigger an immediate activation ─────
// The app shows a "tap to refresh" banner when a new worker is ready; tapping
// posts SKIP_WAITING so a waiting worker takes over right away, then the page
// reloads on controllerchange.
self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

// ── Fetch: route requests ─────────────────────────────────────
self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);

    // Skip non-GET requests and chrome-extension / devtools
    if (request.method !== 'GET') return;
    if (!url.protocol.startsWith('http')) return;

    // Do not intercept API calls, external weather, embedded pages or audio.
    if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
    if (request.mode !== 'navigate' && !STATIC_ASSETS.includes(url.pathname)) return;
    event.respondWith(cacheFirstStatic(request));
});

// ── Strategy: Cache-first for static assets ───────────────────
async function cacheFirstStatic(request) {
    const cached = await caches.match(request);
    if (cached) return cached;

    try {
        // Timed fetch so a slow/hung network never freezes a navigation (reload)
        // or a missed asset — falls through to the cached index.html below.
        const response = await fetchWithTimeout(request, 12000);
        if (response.ok) {
            const cache = await caches.open(STATIC_CACHE);
            cache.put(request, response.clone());
        }
        return response;
    } catch (err) {
        // For navigation requests, return the cached index.html
        if (request.mode === 'navigate') {
            const fallback = await caches.match('/index.html');
            if (fallback) return fallback;
        }
        return new Response('Offline', { status: 503 });
    }
}

// ── Helper: fetch with timeout ────────────────────────────────
function fetchWithTimeout(request, ms) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), ms);
        fetch(request).then(
            res  => { clearTimeout(timer); resolve(res); },
            err  => { clearTimeout(timer); reject(err); }
        );
    });
}
