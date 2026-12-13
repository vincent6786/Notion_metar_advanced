import { Redis } from '@upstash/redis';

// Serves the map tile URL. The CARTO key lives only in the Vercel env var
// CARTO_TILE_KEY (the repo is public, so it must never be hardcoded).
// When ACCESS_GATE_ENABLED === 'true', only valid access codes receive it.
const kv = new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
});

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
    if (!key || !/^[A-Za-z0-9_-]{8,100}$/.test(key)) {
        return res.status(503).json({ error: 'Map tiles not configured' });
    }
    return res.status(200).json({
        provider: 'carto',
        tileUrl: `https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=${key}`,
    });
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
// Admin switch (5.54.3): efb:config:features.webcams = 'off' (default) | 'testers' (users with 'webcams' in features) | 'all'
async function webcamsAllowed(code) {
    try {
        const f = await kv.get('efb:config:features');
        const mode = f && typeof f === 'object' ? f.webcams : null;
        if (mode === 'all') return true;
        if (mode !== 'testers') return false;
        const key = String(code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
        if (key.length < 4) return false;
        const u = await kv.get(`efb:users:${key}`);
        return !!(u && u.active && Array.isArray(u.features) && u.features.includes('webcams'));
    } catch (e) { console.error('[Webcams] feature check failed:', e.message); return false; }   // fail closed: it only costs a hobby layer
}
async function webcams(req, res) {
    if (!(await webcamsAllowed(req.headers['x-access-code']))) return res.status(403).json({ error: 'Webcams are not switched on for you', feature: 'off' });
    const key = process.env.WINDY_WEBCAMS_KEY;
    if (!key || !/^[A-Za-z0-9_-]{8,200}$/.test(key)) return res.status(503).json({ error: 'Webcams not configured' });
    const lat = fin(req.query.lat), lon = fin(req.query.lon), r = fin(req.query.r);
    if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return res.status(400).json({ error: 'lat and lon required' });
    // Round so nearby map views share one cached answer: 0.25° (about 25 km) and 25 km steps, radius 10–250 km (Windy's limit)
    const rl = Math.round(lat * 4) / 4, ro = Math.round(lon * 4) / 4;
    const rr = Math.min(250, Math.max(10, Math.ceil((r == null ? 50 : r) / 25) * 25));
    const cacheKey = `efb:cams:${rl}:${ro}:${rr}`;
    try {
        const hit = await kv.get(cacheKey);
        const v = typeof hit === 'string' ? JSON.parse(hit) : hit;
        if (v && Array.isArray(v.cams)) return res.status(200).json(v);
    } catch (e) { console.error('[Webcams] Redis read failed:', e.message); }
    let out;
    try {
        const url = `${WINDY_URL}?nearby=${rl},${ro},${rr}&limit=${CAMS_MAX}&include=images,location,urls`;
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
        let up;
        try { up = await fetch(url, { headers: { 'x-windy-api-key': key, accept: 'application/json' }, signal: ctl.signal }); }
        finally { clearTimeout(t); }
        if (up.status === 401 || up.status === 403) { console.error('[Webcams] key refused', up.status); return res.status(503).json({ error: 'Webcams key refused' }); }
        if (up.status === 429) return res.status(429).json({ error: 'Webcams busy, try again shortly' });
        if (!up.ok) throw new Error('HTTP ' + up.status);
        out = { cams: trimCams(await up.json()), at: new Date().toISOString(), credit: 'Webcams provided by windy.com', creditUrl: 'https://www.windy.com/webcams' };
    } catch (e) {
        console.error('[Webcams] upstream failed:', e.message);
        return res.status(502).json({ error: 'Webcams unavailable' });
    }
    try { await kv.set(cacheKey, out, { ex: CAMS_TTL }); } catch (e) { console.error('[Webcams] Redis write failed:', e.message); }
    return res.status(200).json(out);
}
