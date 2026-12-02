// ================================================================
// METAR GO — Service Worker
// Offline-first for static assets, network-first for API calls
// ================================================================

const CACHE_VERSION = 'metar-go-v5.7.18';
const STATIC_CACHE  = `${CACHE_VERSION}-static`;
const API_CACHE     = `${CACHE_VERSION}-api`;
// Map tiles: fixed name so they survive version bumps (CARTO quota protection)
const TILE_CACHE    = 'metar-go-tiles-v1';
const TILE_HOSTS    = ['basemaps.cartocdn.com', 'server.arcgisonline.com'];
const TILE_MAX      = 3000;
const TILE_TRIM     = 300;

// Static assets to pre-cache on install
const STATIC_ASSETS = [
    '/',
    '/index.html',
    '/styles.css',
    '/init.js',
    '/releases.js',
    '/core.js',
    '/app.js',
    '/airport-db.js',
    '/airportfrequencies.js',
    '/metar-db.js',
    '/tools-extension.js',
    '/manifest.json',
    '/airspace-chart.jpg',
    '/METAR_TAF%20Abbreviations.pdf',
    // Leaflet from CDN
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
    // Self-hosted icons + launch screen image
    '/plane.png',
    '/icon-192.png',
    '/icon-512.png',
    '/apple-touch-icon.png',
    '/diamond.png',
];

// API routes cached network-first (stale fallback). Every OTHER /api/ path is
// network-only (never read from / written to any cache).
const API_ROUTES = [
    '/api/weather',
];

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
                    .filter(k => k !== STATIC_CACHE && k !== API_CACHE && k !== TILE_CACHE)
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

    // ── Map tiles: cache-first in their own long-lived cache ──
    if (TILE_HOSTS.includes(url.hostname)) {
        event.respondWith(cacheFirstTile(request));
        return;
    }

    // ── API calls ──
    if (url.pathname.startsWith('/api/')) {
        if (API_ROUTES.some(r => url.pathname.startsWith(r))) {
            event.respondWith(networkFirstApi(request));
        } else {
            event.respondWith(networkOnlyApi(request));
        }
        return;
    }

    // ── Static assets: cache-first ──
    event.respondWith(cacheFirstStatic(request));
});

// ── Strategy: Cache-first for map tiles (saves CARTO quota) ──
async function cacheFirstTile(request) {
    const cache = await caches.open(TILE_CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
    const res = await fetch(request);
    if (res && (res.ok || res.type === 'opaque')) {
        try {
            await cache.put(request, res.clone());
            const keys = await cache.keys();
            if (keys.length > TILE_MAX) {
                await Promise.all(keys.slice(0, TILE_TRIM).map(k => cache.delete(k)));
            }
        } catch (e) { /* quota / put failure is non-fatal */ }
    }
    return res;
}

// ── Strategy: Network-only (ATIS, access, admin, etc. — never stale) ──
async function networkOnlyApi(request) {
    try {
        return await fetch(request);
    } catch (err) {
        return new Response(JSON.stringify({ error: 'offline' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}

// ── Strategy: Network-first for API ───────────────────────────
async function networkFirstApi(request) {
    const cache = await caches.open(API_CACHE);
    try {
        const response = await fetchWithTimeout(request.clone(), 18000);
        if (response.ok) {
            // Store a timestamped copy for offline use
            const toCache = response.clone();
            const body    = await toCache.json().catch(() => null);
            if (body) {
                const stamped = new Response(
                    JSON.stringify({ ...body, _cached_at: Date.now(), _offline: false }),
                    { headers: { 'Content-Type': 'application/json' } }
                );
                cache.put(request.url, stamped);
            }
        }
        return response;
    } catch (err) {
        // Network failed — serve stale cache with offline flag
        const cached = await cache.match(request.url);
        if (cached) {
            const body    = await cached.json().catch(() => ({}));
            const stale   = { ...body, _offline: true, _stale: true };
            return new Response(JSON.stringify(stale), {
                status: 200,
                headers: {
                    'Content-Type': 'application/json',
                    'X-SW-Offline': 'true',
                }
            });
        }
        // No cached data at all
        return new Response(
            JSON.stringify({ error: 'offline', _offline: true }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
    }
}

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
