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

    const key = process.env.CARTO_TILE_KEY;
    if (!key || !/^[A-Za-z0-9_-]{8,100}$/.test(key)) {
        return res.status(503).json({ error: 'Map tiles not configured' });
    }
    return res.status(200).json({
        provider: 'carto',
        tileUrl: `https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=${key}`,
    });
}
