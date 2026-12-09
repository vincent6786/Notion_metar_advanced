import { Redis } from '@upstash/redis';

// Past METAR observations (last ~7 h) for the 24H trend chart. aviationweather.gov
// sends no CORS header, so the browser can't call it directly. Costs no AVWX call
// and does not count against the hourly limit. Cached in Redis for 10 minutes.
const kv = new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
});

const TTL = 600;
const WIND7_TTL = 6 * 3600;   // ?span=7d: 7 days of winds only, for the most-used runway (5.32.0)

async function hasValidAccess(code) {
    if (!code) return false;
    const key = String(code).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
    if (key.length < 4) return false;
    try {
        const user = await kv.get(`efb:users:${key}`);
        return !!(user && user.active);
    } catch (e) {
        console.error('[ObsHistory] Redis lookup failed:', e.message);
        return true; // same fail-open policy as /api/weather
    }
}

const num = v => (typeof v === 'number' && isFinite(v)) ? v : null;

function visToSM(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const m = /^\s*(\d+(?:\.\d+)?)/.exec(String(v == null ? '' : v));
    return m ? parseFloat(m[1]) : null;
}

function mapObs(o) {
    const ms = typeof o.obsTime === 'number' ? o.obsTime * 1000 : Date.parse(o.reportTime);
    if (!isFinite(ms)) return null;
    let ceilFt = null;
    for (const c of Array.isArray(o.clouds) ? o.clouds : []) {
        if (['BKN', 'OVC', 'VV'].includes(c && c.cover) && typeof c.base === 'number') {
            if (ceilFt === null || c.base < ceilFt) ceilFt = c.base;
        }
    }
    return {
        t: new Date(ms).toISOString(),
        cat: o.fltCat || null,
        temp: num(o.temp),
        dewp: num(o.dewp),
        wdir: o.wdir === 'VRB' ? 'VRB' : num(o.wdir),
        wspd: num(o.wspd),
        wgst: num(o.wgst),
        visSM: visToSM(o.visib),
        ceilFt,
        altim: num(o.altim),
    };
}

async function fetchUpstream(icao, hours = 7) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), hours > 7 ? 12000 : 8000);
    try {
        const r = await fetch(`https://aviationweather.gov/api/data/metar?ids=${icao}&format=json&hours=${hours}`, { signal: ctrl.signal });
        if (!r.ok) throw new Error(`upstream ${r.status}`);
        const text = await r.text();
        const arr = text.trim() ? JSON.parse(text) : [];
        if (!Array.isArray(arr)) throw new Error('bad upstream payload');
        return arr.map(mapObs).filter(Boolean).sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : 0);
    } finally {
        clearTimeout(timer);
    }
}

export default async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const icao = String(req.query.icao || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(icao)) return res.status(400).json({ error: 'ICAO required (e.g. RCTP)' });

    if (process.env.ACCESS_GATE_ENABLED === 'true' && !(await hasValidAccess(req.headers['x-access-code']))) {
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(403).json({ error: 'Invalid or missing access code' });
    }

    // 7 days of winds as [epoch ms, dir ('VRB' | degrees true | null), speed kt] — about 360 rows, cached 6 h.
    if (req.query.span === '7d') {
        const key7 = `efb:wind7d:${icao}`;
        let winds = null;
        try { const hit = await kv.get(key7); if (Array.isArray(hit)) winds = hit; } catch (e) { console.error('[ObsHistory] Redis read failed:', e.message); }
        if (winds === null) {
            try {
                winds = (await fetchUpstream(icao, 168)).map(o => [Date.parse(o.t), o.wdir, o.wspd]);
            } catch (e) {
                console.error('[ObsHistory] upstream 7d failed:', e.message);
                res.setHeader('Cache-Control', 'no-store');
                return res.status(502).json({ error: 'Observation source unavailable' });
            }
            try { await kv.set(key7, winds, { ex: WIND7_TTL }); } catch (e) { console.error('[ObsHistory] Redis write failed:', e.message); }
        }
        res.setHeader('Cache-Control', process.env.ACCESS_GATE_ENABLED === 'true' ? 'private, max-age=3600' : 'public, s-maxage=3600');
        return res.status(200).json({ icao, span: '7d', winds });
    }

    const cacheKey = `efb:obs:${icao}`;
    let obs = null;
    try {
        const hit = await kv.get(cacheKey);
        if (Array.isArray(hit)) obs = hit;
        else if (typeof hit === 'string') { const p = JSON.parse(hit); if (Array.isArray(p)) obs = p; }
    } catch (e) { console.error('[ObsHistory] Redis read failed:', e.message); }

    if (obs === null) {
        try {
            obs = await fetchUpstream(icao);
        } catch (e) {
            console.error('[ObsHistory] upstream failed:', e.message);
            res.setHeader('Cache-Control', 'no-store');
            return res.status(502).json({ error: 'Observation source unavailable' });
        }
        try { await kv.set(cacheKey, obs, { ex: TTL }); }
        catch (e) { console.error('[ObsHistory] Redis write failed:', e.message); }
    }

    // Gated deployments must not share this response across users at the CDN.
    res.setHeader('Cache-Control', process.env.ACCESS_GATE_ENABLED === 'true' ? 'private, max-age=300' : 'public, s-maxage=300');
    return res.status(200).json({ icao, obs });
}
