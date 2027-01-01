// ================================================================
// METAR GO — Service Worker
// Offline-first for static assets, network-first for API calls
// ================================================================

// APP_VER must equal window.APP_VERSION in index.html and the ?v= query strings there.
const APP_VER       = '5.72.0';
const CACHE_VERSION = 'metar-go-v5.72.0';
const STATIC_CACHE  = `${CACHE_VERSION}-static`;
const API_CACHE     = `${CACHE_VERSION}-api`;
// Map tiles: fixed name so they survive version bumps (CARTO quota protection)
const TILE_CACHE    = 'metar-go-tiles-v1';
// Startup films (5.66.0): startfilm.js saves its own files, only for users who have the feature. Kept across versions.
const FILM_PREFIX   = 'metar-go-film-';
// DA40 labs (0.2 to 11 MB each): saved when they are first opened, kept across versions until the labs themselves change.
// LAB_REV = the first 8 characters of a SHA-256 over all pages in public/da40/. The test "DA40 files" names the new value.
const LAB_REV       = '081d5303';
const LAB_CACHE     = 'metar-go-da40-' + LAB_REV;
// Spellbound (5.71.0, in testing): the theme's big files (public/spellbound/: pictures, lettering, hall-data.js), only on devices that use it. Kept across
// versions until the files themselves change. SPELL_REV = first 8 characters of a SHA-256 over them, the same as REV in spell.js. The test "Spellbound files" names the new value.
const SPELL_PREFIX  = 'metar-go-spell-';
const SPELL_REV     = 'f56e0fa8';
const SPELL_CACHE   = SPELL_PREFIX + SPELL_REV;
const SPELL_CODE    = ['/spellbound/look.css', '/spellbound/spell.js', '/spellbound/hall.js'];   // these change with the app, like app.js
// Versioned third-party libraries that are safe to cache (Leaflet etc.)
const STATIC_CDN_HOSTS = ['cdnjs.cloudflare.com', 'unpkg.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const TILE_HOSTS    = ['basemaps.cartocdn.com'];   // 5.63.3: Esri tiles (keyed, static-map-tiles-api.arcgis.com) are never cached here: Esri's terms allow offline use only through its own packages
const TILE_MAX      = 3000;
const TILE_TRIM     = 300;
// Offline copies of /api/weather answers: capped so the cache cannot grow forever
const API_MAX       = 300;
const API_TRIM      = 50;
// Lookups that are never kept offline (free-text search, GPS position)
const API_NO_STORE_TYPES = ['search', 'near', 'metar_batch', 'dash'];   // the last two are bundles: the app keeps the reports in them one by one, with their age

// Static assets to pre-cache on install
const V = '?v=' + APP_VER;
const STATIC_ASSETS = [
    '/',
    '/index.html',
    '/styles.css' + V,
    '/init.js' + V,
    '/releases.js' + V,
    '/core.js' + V,
    '/app.js' + V,
    '/airport-db.js' + V,
    '/airportfrequencies.js' + V,
    '/metar-db.js' + V,
    '/tools-extension.js' + V,
    '/da40/numbers.js',   // the DA40 flight and numbers pages (52 kB); the labs themselves are saved when they are first opened
    '/manifest.json',
    '/airspace-chart.jpg',
    '/METAR_TAF%20Abbreviations.pdf',
    // Leaflet from CDN
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
    // Self-hosted icons + launch screen image
    '/plane.png',
    '/aircraft/eva-air/launch/eva-b787-9.webp',   // default launch aircraft
    '/aircraft/list.js' + V,
    '/aircraft/special/thumb/eva-da40.webp',      // DA40 in Tools → US Airspace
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
        caches.open(STATIC_CACHE).then(async cache => {
            // Phones that play startup films also need this version's film script at the next launch, offline too
            const has = await caches.keys(), film = has.some(k => k.startsWith(FILM_PREFIX)) ? ['/startfilm.js' + V] : [];
            const spell = has.some(k => k.startsWith(SPELL_PREFIX)) ? SPELL_CODE.map(f => f + V) : [];   // the same for devices with the Spellbound theme
            // Cache each asset individually so one failure doesn't break all
            return Promise.allSettled(
                [...STATIC_ASSETS, ...film, ...spell].map(url =>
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
                    .filter(k => k !== STATIC_CACHE && k !== API_CACHE && k !== TILE_CACHE && k !== LAB_CACHE && k !== SPELL_CACHE && !k.startsWith(FILM_PREFIX))
                    .map(k => caches.delete(k))
            )
        ).then(() => purgeEsriTiles()).then(() => self.clients.claim())
    );
});

// 5.63.3: drop keyless Esri tiles (server.arcgisonline.com) that older versions kept in the tile cache
async function purgeEsriTiles() {
    try {
        const cache = await caches.open(TILE_CACHE);
        const reqs = await cache.keys();
        await Promise.all(reqs.filter(r => new URL(r.url).hostname === 'server.arcgisonline.com').map(r => cache.delete(r)));
    } catch (e) {}
}

// ── Message: let the page trigger an immediate activation ─────
// The app shows a "tap to refresh" banner when a new worker is ready; tapping
// posts SKIP_WAITING so a waiting worker takes over right away, then the page
// reloads on controllerchange. Pages say which version they are (page) since 5.70.0.
self.addEventListener('message', event => {
    const d = event.data || {}, port = event.ports && event.ports[0];
    if (d.type === 'SKIP_WAITING') {
        if (d.page) self.skipWaiting();
    } else if (d.type === 'GET_VERSION' && port) {
        if (d.page) port.postMessage({ version: APP_VER });
        else event.waitUntil(olderPage().then(version => port.postMessage({ version })));
    }
});
// Pages up to 5.69.2 show their blue bar whenever this worker is of another version, whatever the admin chose. So they are told the
// version they run themselves (it is in the name of their cache), and the new one comes with their next start. They would then activate
// this worker at once, which is why SKIP_WAITING above needs a page. Can go when nobody runs those versions any more.
async function olderPage() {
    const m = (await caches.keys()).map(k => /^metar-go-v([\d.]+)-static$/.exec(k)).find(m => m && m[1] !== APP_VER);
    return m ? m[1] : APP_VER;
}

// ── Fetch: route requests ─────────────────────────────────────
self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);

    // Skip non-GET requests and chrome-extension / devtools
    if (request.method !== 'GET') return;
    if (!url.protocol.startsWith('http')) return;

    // Live data from other sites (Open-Meteo, aviationweather.gov, …) is never
    // intercepted: caching it here served the same model run until the next app
    // version. Only same-origin files, map tiles and the pinned CDN libraries are handled.
    if (url.origin !== self.location.origin && !TILE_HOSTS.includes(url.hostname) && !STATIC_CDN_HOSTS.includes(url.hostname)) return;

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

    // ── DA40 3D study pages (Learn → DA40, several MB each): the saved copy, else the network.
    // Never replaced by the app shell.
    if (url.pathname.startsWith('/da40/')) {
        event.respondWith(da40Page(request, event));
        return;
    }

    // ── Startup films: the copy startfilm.js saved, else the network (never stored twice) ──
    if (url.pathname === '/startfilm.js' || url.pathname.startsWith('/startfilm/')) {
        event.respondWith(caches.match(request).then(hit => hit || fetch(request)));
        return;
    }

    // ── Spellbound: pictures, lettering and the hall from their own cache (its three code files are versioned and handled at the end) ──
    if (url.pathname.startsWith('/spellbound/') && !SPELL_CODE.includes(url.pathname)) {
        event.respondWith(spellFile(request, event));
        return;
    }

    // ── Navigations: network-first so a new deploy is never hidden by the cache ──
    if (request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
        event.respondWith(networkFirstNavigation(request));
        return;
    }

    // ── Aircraft list: network-first. Admin adds/removes aircraft without an app
    // release, so the versioned URL does not change and cache-first would hide it.
    if (url.pathname === '/aircraft/list.js') {
        event.respondWith(networkFirstStatic(request));
        return;
    }

    // ── Static assets: cache-first (versioned URLs make this safe) ──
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
            const type    = new URL(request.url).searchParams.get('type') || '';
            if (body && !API_NO_STORE_TYPES.includes(type)) {
                const stamped = new Response(
                    JSON.stringify({ ...body, _cached_at: Date.now(), _offline: false }),
                    { headers: { 'Content-Type': 'application/json' } }
                );
                try {
                    await cache.put(request.url, stamped);
                    const keys = await cache.keys();
                    if (keys.length > API_MAX) {
                        await Promise.all(keys.slice(0, API_TRIM).map(k => cache.delete(k)));
                    }
                } catch (e) { /* quota / put failure is non-fatal */ }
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

// ── Strategy: DA40 pages: the saved copy, else the network, which is then saved ──
// Browsers keep a service worker away from the locked frame the labs run in, so the app fetches a lab itself and hands it over (5.70.0).
// One lab at a time for each window: the download of a lab that was left goes on and is saved, until the window asks for a lab again.
// Then it stops, and the new one gets the whole connection. This also helps when a download hangs: go back, open the lab again.
const labStop = new Map();   // window (client id) → stops the download of its last lab
async function da40Page(request, event) {
    const path = new URL(request.url).pathname, lab = path.endsWith('.html'), cache = await caches.open(lab ? LAB_CACHE : STATIC_CACHE);
    const hit = await cache.match(path).catch(() => null);
    if (hit) return hit;
    const stop = new AbortController(), who = lab && request.mode !== 'navigate' ? event.clientId : '';   // a full screen tab loads undisturbed
    if (who) { if (labStop.has(who)) labStop.get(who).abort(); labStop.set(who, stop); }
    try {
        const res = await fetch(new Request(request.url, { cache: 'no-cache', credentials: 'same-origin', signal: stop.signal }));
        if (res.ok && res.type === 'basic') { const copy = res.clone(); event.waitUntil(cache.put(path, copy).catch(() => {})); }   // no space, or stopped halfway: nothing is saved
        return res;
    } catch (err) {
        return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;padding:48px 20px;background:#0b0f14;color:#9aa4b2;font:15px -apple-system,system-ui,sans-serif;text-align:center;">Offline. Open this DA40 page once while online and it will be saved for offline use.</body>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
}

// ── Strategy: Spellbound's big files: the saved copy, else the network, which is then saved ──
async function spellFile(request, event) {
    const path = new URL(request.url).pathname, cache = await caches.open(SPELL_CACHE), hit = await cache.match(path).catch(() => null);
    if (hit) return hit;
    const res = await fetch(request);
    if (res.ok && res.type === 'basic') { const copy = res.clone(); event.waitUntil(cache.put(path, copy).catch(() => {})); }   // no room: nothing is saved
    return res;
}

// ── Strategy: Network-first for navigations (4 s timeout, offline fallback) ──
async function networkFirstNavigation(request) {
    const cache = await caches.open(STATIC_CACHE);
    try {
        const response = await fetchWithTimeout(new Request(request.url, { cache: 'no-store', credentials: 'same-origin' }), 4000);
        // Only the app shell is stored as the offline '/index.html'; other pages
        // (admin, maintenance) are cached under their own path so they can never
        // replace the main app when offline.
        const path = new URL(request.url).pathname;
        const isShell = path === '/' || path === '/index.html';
        if (response.ok && response.type === 'basic') {
            try { await cache.put(isShell ? '/index.html' : path, response.clone()); } catch (e) { /* non-fatal */ }
        }
        return response;
    } catch (err) {
        const path = new URL(request.url).pathname;
        const isShell = path === '/' || path === '/index.html';
        return (!isShell && await cache.match(path)) || (await cache.match('/index.html')) || (await cache.match('/')) ||
               new Response('Offline', { status: 503 });
    }
}

// ── Strategy: Network-first for a static file (4 s timeout, cached fallback) ──
async function networkFirstStatic(request) {
    const cache = await caches.open(STATIC_CACHE);
    try {
        const response = await fetchWithTimeout(new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' }), 4000);
        if (response.ok) {
            try { await cache.put(request, response.clone()); } catch (e) { /* non-fatal */ }
            return response;
        }
        return (await cache.match(request)) || response;
    } catch (err) {
        return (await cache.match(request)) || new Response('Offline', { status: 503 });
    }
}

// ── Strategy: Cache-first for static assets ───────────────────
async function cacheFirstStatic(request) {
    const cached = await caches.open(STATIC_CACHE).then(c => c.match(request));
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
