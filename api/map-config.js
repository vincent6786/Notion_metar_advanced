import { Redis } from '@upstash/redis';
import { dbCounted } from './api-stats.js';

// Serves the map tile URL. The CARTO key lives only in the Vercel env var
// CARTO_TILE_KEY (the repo is public, so it must never be hardcoded).
// When ACCESS_GATE_ENABLED === 'true', only valid access codes receive it.
const kv = dbCounted(new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
}));

async function hasValidAccess(code) {
    if (!code) return false;
    const key = String(code).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
    if (key.length < 4) return false;
    try {
        const user = await kv.get(`efb:users:${key}`);
        return !!(user && user.active);
    } catch (e) {
        console.error('[MapConfig] Redis lookup failed:', e.message);
        return true; // same fail-open policy as /api/weather
    }
}

// Wrong access codes sent to a data endpoint are counted per IP per hour (own counter, separate from the
// launch-time validate budget so one revoked phone cannot use that up for a whole shared network); true = over the limit.
async function accessMissOverLimit(req) {
    if (!req.headers['x-access-code']) return false;   // no code sent = not a guess
    try {
        const fwd = req.headers['x-forwarded-for'];
        const ip = fwd ? fwd.split(',')[0].trim() : (req.socket?.remoteAddress || 'unknown');
        const key = `efb:accessmiss:${ip}:${new Date().toISOString().slice(0, 13).replace('T', ':')}`;
        const n = await kv.incr(key);
        if (n === 1) await kv.expire(key, 7200);
        return n > parseInt(process.env.ACCESS_MISS_HOURLY_LIMIT || '60', 10);
    } catch (e) { return false; }   // fail open, like validate
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

    if (process.env.ACCESS_GATE_ENABLED === 'true' && !(await hasValidAccess(req.headers['x-access-code']))) {
        if (await accessMissOverLimit(req)) return res.status(429).json({ error: 'Too many attempts', access: 'invalid' });   // count the wrong code; 'access' tells the app the code is wrong (not the usage quota)
        return res.status(403).json({ error: 'Invalid or missing access code' });
    }

    if (req.query && req.query.type === 'webcams') return webcams(req, res);

    const key = process.env.CARTO_TILE_KEY;
    const carto = key && /^[A-Za-z0-9_-]{8,100}$/.test(key) ? key : null;
    const esri = esriTiles(process.env.ESRI_API_KEY);
    const esriStatus = esri ? 'ok' : (cleanKey(process.env.ESRI_API_KEY) ? 'malformed' : 'missing');   // 5.63.4: says why, never the key
    if (!carto && !esri) {
        return res.status(503).json({ error: 'Map tiles not configured', esriStatus });
    }
    const out = { provider: carto ? 'carto' : 'esri', esri, esriStatus };
    if (carto) out.tileUrl = `https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=${carto}`;
    return res.status(200).json(out);
}

// ── Esri basemaps (5.63.3): Esri's terms do not allow its basemaps (World Imagery etc.) to be used from non-Esri
// software without an ArcGIS subscription, so Esri layers use an ArcGIS Location Platform API key. 5.63.4: satellite =
// the keyed World Imagery map tile service (ibasemaps-api.arcgis.com, 256 px; the URL Esri's own JS SDK 4.31 uses for
// key-based imagery) because the Static Basemap Tiles service has no satellite style (only imagery labels); the dark
// map stays on the Static Basemap Tiles service (arcgis/dark-gray, 512 px) (free allowance: 2 million tiles a month, then charged; see the Maintenance report).
// The key lives only in the Vercel env var ESRI_API_KEY (public-app key: Basemaps privilege, referrer-restricted to the
// site, expires after at most a year). It is not secret from users (it is in every tile URL), only kept out of the repo.
// Returns { imagery, dark } tile URL templates, or null without a usable key.
const ESRI_STATIC = 'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/';
const ESRI_IMAGERY = 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
// 5.63.4: tolerate a key pasted with spaces, line breaks or quotes around it
function cleanKey(k) { return String(k || '').trim().replace(/^(['"])(.*)\1$/s, '$2').trim(); }
export function esriTiles(raw) {
    const k = cleanKey(raw);
    if (!/^[\x21-\x7e]{20,1200}$/.test(k) || /["'<>\\]/.test(k)) return null;   // printable, no spaces/quotes/brackets
    const t = '/static/tile/{z}/{y}/{x}?token=' + encodeURIComponent(k);
    const tok = '?token=' + encodeURIComponent(k);
    return { imagery: ESRI_IMAGERY + tok, dark: ESRI_STATIC + 'dark-gray' + t };
}

// ── Webcams on the dashboard map (5.54.0): Windy Webcams API v3, free tier (hobby use) ──
// GET /api/map-config?type=webcams&lat=..&lon=..&r=<km>. The key lives only in the Vercel env var WINDY_WEBCAMS_KEY.
// Free-tier image links carry a token that expires after about 10 minutes, so results are cached for 8 minutes only.
// Windy's terms ask for a visible "Webcams provided by windy.com" credit, which the app shows with the layer.
// Response fields are read defensively (the shape below is from Windy's v3 docs; unverified against a live key here).
const WINDY_URL = 'https://api.windy.com/webcams/api/v3/webcams';
const CAMS_TTL = 480;
const CAMS_MAX = 50;
const fin = v => { const n = typeof v === 'string' ? parseFloat(v) : v; return typeof n === 'number' && isFinite(n) ? n : null; };
const httpsUrl = u => (typeof u === 'string' && /^https:\/\//.test(u)) ? u : null;
export function trimCams(d) {
    const list = Array.isArray(d && d.webcams) ? d.webcams : Array.isArray(d && d.result && d.result.webcams) ? d.result.webcams : [];
    const out = [];
    for (const w of list) {
        if (!w || typeof w !== 'object') continue;
        const loc = w.location || {}, cur = (w.images && (w.images.current || w.images.daylight)) || {};
        const lat = fin(loc.latitude), lon = fin(loc.longitude);
        const img = httpsUrl(cur.preview) || httpsUrl(cur.thumbnail) || httpsUrl(cur.icon);
        const id = w.webcamId != null ? w.webcamId : w.id;
        if (lat == null || lon == null || !img || id == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
        if (w.status && w.status !== 'active') continue;
        out.push({
            id: String(id).slice(0, 40),
            title: String(w.title || '').slice(0, 120),
            place: [loc.city, loc.country].filter(Boolean).join(', ').slice(0, 120),
            lat, lon, img,
            thumb: httpsUrl(cur.thumbnail) || img,
            updated: w.lastUpdatedOn || w.lastUpdate || null,
            link: httpsUrl(w.urls && w.urls.detail) || `https://www.windy.com/webcams/${encodeURIComponent(String(id))}`,
        });
        if (out.length >= CAMS_MAX) break;
    }
    return out;
}
// Admin switches (5.54.3, 5.55.0): efb:config:features.<id> = 'off' (default) | 'testers' (users with <id> in features) | 'all'.
// 'webcams' = Windy, 'aviationwx' = AviationWX.org airport webcams. Returns { webcams: bool, aviationwx: bool }.
async function camSourcesAllowed(code) {
    const out = { webcams: false, aviationwx: false };
    try {
        const f = await kv.get('efb:config:features');
        const modes = f && typeof f === 'object' ? f : {};
        let user;
        for (const id of Object.keys(out)) {
            if (modes[id] === 'all') { out[id] = true; continue; }
            if (modes[id] !== 'testers') continue;
            if (user === undefined) {
                const key = String(code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
                user = key.length >= 4 ? await kv.get(`efb:users:${key}`) : null;
            }
            out[id] = !!(user && user.active && Array.isArray(user.features) && user.features.includes(id));
        }
    } catch (e) { console.error('[Webcams] feature check failed:', e.message); }   // fail closed: it only costs a hobby layer
    return out;
}

// Windy part: { status: 'ok', cams, credit } | { status: 'no_key' | 'refused' | 'busy' | 'error' }
async function windyCams(lat, lon, r) {
    const key = process.env.WINDY_WEBCAMS_KEY;
    if (!key || !/^[A-Za-z0-9_-]{8,200}$/.test(key)) return { status: 'no_key' };
    // Round so nearby map views share one cached answer: 0.25° (about 25 km) and 25 km steps, radius 10–250 km (Windy's limit)
    const rl = Math.round(lat * 4) / 4, ro = Math.round(lon * 4) / 4;
    const rr = Math.min(250, Math.max(10, Math.ceil((r == null ? 50 : r) / 25) * 25));
    const cacheKey = `efb:cams:${rl}:${ro}:${rr}`;
    try {
        const hit = await kv.get(cacheKey);
        const v = typeof hit === 'string' ? JSON.parse(hit) : hit;
        if (v && Array.isArray(v.cams)) return { status: 'ok', ...v };
    } catch (e) { console.error('[Webcams] Redis read failed:', e.message); }
    let out;
    try {
        const url = `${WINDY_URL}?nearby=${rl},${ro},${rr}&limit=${CAMS_MAX}&include=images,location,urls`;
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
        let up;
        try { up = await fetch(url, { headers: { 'x-windy-api-key': key, accept: 'application/json' }, signal: ctl.signal }); }
        finally { clearTimeout(t); }
        if (up.status === 401 || up.status === 403) { console.error('[Webcams] key refused', up.status); return { status: 'refused' }; }
        if (up.status === 429) return { status: 'busy' };
        if (!up.ok) throw new Error('HTTP ' + up.status);
        out = { cams: trimCams(await up.json()), at: new Date().toISOString(), credit: 'Webcams provided by windy.com', creditUrl: 'https://www.windy.com/webcams' };
    } catch (e) {
        console.error('[Webcams] upstream failed:', e.message);
        return { status: 'error' };
    }
    try { await kv.set(cacheKey, out, { ex: CAMS_TTL }); } catch (e) { console.error('[Webcams] Redis write failed:', e.message); }
    return { status: 'ok', ...out };
}

// ── AviationWX.org airport webcams (5.55.0): free public API, no key (anonymous: 50 requests/min per IP).
// One bulk call lists every airport and camera; it is trimmed and cached 5 min in Redis for all users, then filtered
// by distance. Pictures load straight from api.aviationwx.org (360 px, about 11 KB). Their terms require the
// attribution "Weather data from AviationWX.org". One map pin per airport, with every camera direction inside.
const AWX_BULK = 'https://api.aviationwx.org/v1/weathercam/bulk';
const AWX_TTL = 300;
const awxUrl = u => (typeof u === 'string' && /^https:\/\/([a-z0-9-]+\.)*aviationwx\.org\//.test(u)) ? u : null;
const awxImg = (cam, h) => {
    const v = Array.isArray(cam.images) ? cam.images.find(i => i && i.height === h && i.format === 'jpg') : null;
    return awxUrl(v && v.url) || awxUrl(cam.image_url);
};
export function trimAwx(d) {
    const list = Array.isArray(d && d.airports) ? d.airports : [];
    const out = [];
    for (const a of list) {
        if (!a || typeof a !== 'object' || a.maintenance) continue;
        const lat = fin(a.lat), lon = fin(a.lon);
        if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
        const views = (Array.isArray(a.webcams) ? a.webcams : []).map(c => ({
            name: String(c.name || '').slice(0, 80),
            heading: fin(c.approximate_heading),
            img: awxImg(c, 360), big: awxImg(c, 720),
            updated: typeof c.captured_at_iso === 'string' ? c.captured_at_iso : null,
        })).filter(v => v.img).slice(0, 8);
        if (!views.length) continue;
        const ident = String(a.icao || a.faa || a.id || '').toUpperCase().slice(0, 10);
        const newest = views.map(v => v.updated).filter(Boolean).sort().pop() || null;
        out.push({
            id: 'awx:' + String(a.id || ident).slice(0, 30), src: 'awx',
            title: (String(a.name || ident).slice(0, 100) + (ident ? ' (' + ident + ')' : '')),
            place: [a.region_name, a.country].filter(Boolean).join(', ').slice(0, 80),
            lat, lon, img: views[0].img, thumb: views[0].img, updated: newest,
            link: awxUrl(a.url) || 'https://aviationwx.org/', views,
        });
    }
    return out;
}
async function awxCams(lat, lon, r) {
    let all = null;
    try {
        const hit = await kv.get('efb:cams:awx');
        const v = typeof hit === 'string' ? JSON.parse(hit) : hit;
        if (v && Array.isArray(v.cams)) all = v.cams;
    } catch (e) { console.error('[Webcams] Redis read failed (AviationWX):', e.message); }
    if (!all) {
        try {
            const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
            let up;
            try { up = await fetch(AWX_BULK, { headers: { accept: 'application/json' }, signal: ctl.signal }); }
            finally { clearTimeout(t); }
            if (up.status === 429) return { status: 'busy' };
            if (!up.ok) throw new Error('HTTP ' + up.status);
            all = trimAwx(await up.json());
        } catch (e) { console.error('[Webcams] AviationWX failed:', e.message); return { status: 'error' }; }
        try { await kv.set('efb:cams:awx', { cams: all, at: new Date().toISOString() }, { ex: AWX_TTL }); } catch (e) { console.error('[Webcams] Redis write failed (AviationWX):', e.message); }
    }
    const rad = Math.PI / 180, R = 6371;
    const km = c => { const dLa = (c.lat - lat) * rad, dLo = (c.lon - lon) * rad;
        const h = Math.sin(dLa / 2) ** 2 + Math.cos(lat * rad) * Math.cos(c.lat * rad) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.min(1, Math.sqrt(h))); };
    const rr = Math.min(250, Math.max(10, r == null ? 50 : r));
    return { status: 'ok', cams: all.filter(c => km(c) <= rr).slice(0, CAMS_MAX), credit: 'Weather data from AviationWX.org', creditUrl: 'https://aviationwx.org/' };
}

async function webcams(req, res) {
    const allow = await camSourcesAllowed(req.headers['x-access-code']);
    if (!allow.webcams && !allow.aviationwx) return res.status(403).json({ error: 'Webcams are not switched on for you', feature: 'off' });
    const lat = fin(req.query.lat), lon = fin(req.query.lon), r = fin(req.query.r);
    if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return res.status(400).json({ error: 'lat and lon required' });
    const [w, a] = await Promise.all([allow.webcams ? windyCams(lat, lon, r) : null, allow.aviationwx ? awxCams(lat, lon, r) : null]);
    const sources = { windy: w ? w.status : 'off', aviationwx: a ? a.status : 'off' };
    if (!(w && w.status === 'ok') && !(a && a.status === 'ok')) {   // nothing to show: the reason, as before 5.55.0
        const st = (w || a).status;
        if (st === 'no_key') return res.status(503).json({ error: 'Webcams not configured', sources });
        if (st === 'refused') return res.status(503).json({ error: 'Webcams key refused', sources });
        if (st === 'busy') return res.status(429).json({ error: 'Webcams busy, try again shortly', sources });
        return res.status(502).json({ error: 'Webcams unavailable', sources });
    }
    const ok = [w, a].filter(x => x && x.status === 'ok');
    return res.status(200).json({
        cams: [].concat(...ok.map(x => x.cams)), at: new Date().toISOString(), sources,
        credit: ok.map(x => x.credit).join(' · '), credits: ok.map(x => ({ text: x.credit, url: x.creditUrl })),
    });
}
