import { Redis } from '@upstash/redis';

const kv = new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
});

// API Keys from environment
const API_KEYS = [
    process.env.AVWX_KEY_1,
    process.env.AVWX_KEY_2,
    process.env.AVWX_KEY_3,
    process.env.AVWX_KEY_4,
    process.env.AVWX_KEY_5,
    process.env.AVWX_KEY_6,
    process.env.AVWX_KEY_7,
    process.env.AVWX_KEY_8,
    process.env.AVWX_KEY_9,
].filter(Boolean);

// NOTE: missing keys are handled inside the handler (503) rather than throwing
// at module load, which would surface as an opaque cold-start 500.

const DAILY_LIMIT         = parseInt(process.env.AVWX_DAILY_LIMIT     || '4000', 10);
// Rate-limit knobs. ACCESS_HOURLY_LIMIT is the per-user budget (keyed by
// access code) and is the limit that matters for normal users. IP_HOURLY_LIMIT
// is a backstop for unauthenticated traffic so a flood from one IP can't
// drown the backend even if the access gate is bypassed. Both are hourly.
const ACCESS_HOURLY_LIMIT = parseInt(process.env.ACCESS_HOURLY_LIMIT  || '1000', 10);
const IP_HOURLY_LIMIT     = parseInt(process.env.IP_HOURLY_LIMIT      || '600',  10);

const ALLOWED_TYPES = ['station', 'metar', 'taf', 'notam', 'near', 'search'];

// Shared response cache (seconds). Access checks and rate limits still run on
// every request; a hit only skips the AVWX call, saving quota across users.
const WX_CACHE_TTL = { metar: 120, taf: 300, notam: 300, station: 604800, near: 86400, search: 86400 };

function setCors(res) {
    const allowed = process.env.ALLOWED_ORIGIN;
    res.setHeader('Access-Control-Allow-Origin', allowed || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-access-code');
    if (allowed) res.setHeader('Vary', 'Origin');
}

function getTodayKey() {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
}

function getHourKey() {
    const d = new Date();
    return `${getTodayKey()}:${String(d.getUTCHours()).padStart(2,'0')}`;
}

// ── Access Code Validation ────────────────────────────────────────────────
function normaliseCode(code) {
    return (code || '').toString().toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 20);
}

// Returns the user object, or null when the code is missing/unknown/inactive.
// Does not count anything. Fails open on Redis errors.
async function validateAccessCode(code) {
    if (!code) return null;
    const key = normaliseCode(code);
    if (key.length < 4) return null;
    try {
        const user = await kv.get(`efb:users:${key}`);
        if (!(user && typeof user === 'object' && user.active)) return null;
        return user;
    } catch(e) {
        console.error('[Access] Redis lookup failed:', e.message);
        return { active: true, _failOpen: true }; // Fail open on Redis errors — don't block real users
    }
}

// Per-user daily counters (fire and forget). field: calls | cached | avwx | blocked
// Awaited before responding: Vercel may freeze the function once the response
// is sent, so fire-and-forget increments could be lost (under-counting).
async function countUsage(code, ...fields) {
    const key = normaliseCode(code);
    if (key.length < 4) return;
    const date = getTodayKey();
    try {
        await Promise.all(fields.flatMap(f => {
            const k = `efb:users:${key}:${f}:${date}`;
            return [kv.incr(k), kv.expire(k, 172800)];
        }));
    } catch (e) { console.error('[Usage] count failed:', e.message); }
}

// ── Hourly Rate Limiting ──────────────────────────────────────────────────
// Per access code (the real budget for a user; limit = user.hourly_limit or the
// default). A validated user is not subject to the per-IP backstop, so people
// sharing a network don't block each other. Requests without a valid user
// still get the IP backstop.
async function checkRateLimit(accessCode, ip, user) {
    const hourKey = getHourKey();
    try {
        const code = normaliseCode(accessCode);
        const validUser = !!(user && user.active && !user._failOpen);
        const hl = user && Number(user.hourly_limit);
        const userLimit = (Number.isInteger(hl) && hl > 0) ? hl : ACCESS_HOURLY_LIMIT;
        if (code.length >= 4) {
            const userKey = `efb:ratelimit:user:${code}:${hourKey}`;
            const userCount = await kv.incr(userKey);
            if (userCount === 1) await kv.expire(userKey, 7200); // 2h TTL
            if (userCount > userLimit) {
                return { allowed: false, by: 'user', count: userCount, limit: userLimit };
            }
        }
        if (validUser) return { allowed: true, by: 'user', limit: userLimit };
        const ipKey = `efb:ratelimit:ip:${ip}:${hourKey}`;
        const ipCount = await kv.incr(ipKey);
        if (ipCount === 1) await kv.expire(ipKey, 7200);
        if (ipCount > IP_HOURLY_LIMIT) {
            return { allowed: false, by: 'ip', count: ipCount, limit: IP_HOURLY_LIMIT };
        }
        return { allowed: true };
    } catch(e) {
        console.error('[RateLimit] Redis error:', e.message);
        return { allowed: true }; // Fail open on Redis errors
    }
}

function getClientIp(req) {
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) return forwarded.split(',')[0].trim();
    return req.socket?.remoteAddress || 'unknown';
}

// ── Admin Anomaly Event Logger ────────────────────────────────────────────
async function logApiEvent(type, keyIndex, station, ms, detail) {
    try {
        const event = JSON.stringify({
            ts:      Date.now(),
            type,                                              // timeout|error|slow|rotation|exhausted
            key:     keyIndex != null ? `#${keyIndex + 1}` : null,
            station: station || null,
            ms:      ms != null ? Math.round(ms) : null,
            detail:  detail || null
        });
        await kv.lpush('efb:api_events', event);
        await kv.ltrim('efb:api_events', 0, 199);             // keep last 200
        await kv.expire('efb:api_events', 172800);            // 48 h TTL
    } catch (e) { console.warn('[logApiEvent] Redis write failed:', e.message); }
}

// ── AVWX Key Management ───────────────────────────────────────────────────
async function getKeyUsage(keyIndex) {
    const today = getTodayKey();
    const count = await kv.get(`avwx:usage:${today}:key${keyIndex + 1}`);
    return count ? parseInt(count, 10) : 0;
}

async function incrementKeyUsage(keyIndex) {
    const today = getTodayKey();
    const keyUsageKey = `avwx:usage:${today}:key${keyIndex + 1}`;
    const totalKey    = `avwx:total:${today}`;
    await kv.incr(keyUsageKey);
    await kv.incr(totalKey);
    await kv.expire(keyUsageKey, 172800);
    await kv.expire(totalKey,    172800);
}

async function selectBestKey() {
    const today = getTodayKey();
    // Round-robin index stored in Redis so all instances stay in sync
    const rrKey  = `avwx:rr:${today}`;
    const usages = await Promise.all(API_KEYS.map((_, i) => getKeyUsage(i)));

    // Try up to N keys starting from the round-robin position
    const startRaw = await kv.get(rrKey);
    const start    = startRaw ? parseInt(startRaw, 10) % API_KEYS.length : 0;

    for (let offset = 0; offset < API_KEYS.length; offset++) {
        const i = (start + offset) % API_KEYS.length;
        if (usages[i] < DAILY_LIMIT) {
            // Advance the pointer for the next caller
            await kv.set(rrKey, (i + 1) % API_KEYS.length, { ex: 172800 });
            return i;
        }
    }
    return -1; // all keys exhausted
}

async function fetchWithKey(keyIndex, url, station) {
    const key = API_KEYS[keyIndex];
    if (!key) throw new Error(`[AVWX] Invalid API key index: ${keyIndex}`);
    console.log(`[AVWX] Using Key #${keyIndex + 1} for ${url}`);

    const controller = new AbortController();
    const tId = setTimeout(() => controller.abort(), 9000);
    const t0  = Date.now();

    try {
        const response = await fetch(url, {
            headers: { 'Authorization': `Bearer ${key}` },
            signal:  controller.signal
        });
        clearTimeout(tId);
        const elapsed = Date.now() - t0;

        if (!response.ok) {
            const status = response.status;
            console.error(`[AVWX] Key #${keyIndex + 1} failed with status ${status}`);
            if (status === 429) {
                const today = getTodayKey();
                await kv.set(`avwx:usage:${today}:key${keyIndex + 1}`, DAILY_LIMIT, { ex: 172800 });
            }
            await logApiEvent('error', keyIndex, station, elapsed, `HTTP ${status}`);
            const httpErr = new Error(`HTTP ${status}`);
            httpErr.status = status;
            throw httpErr;
        }

        if (elapsed > 4000) {
            await logApiEvent('slow', keyIndex, station, elapsed, null);
        }

        return response.json();
    } catch (err) {
        clearTimeout(tId);
        if (err.name === 'AbortError') {
            await logApiEvent('timeout', keyIndex, station, 9000, 'request aborted after 9s');
            throw new Error('AVWX request timed out');
        }
        throw err;
    }
}

// Upstream 4xx (other than auth/quota problems) is about the request itself,
// so trying another key would give the same answer.
function isClientError(err) {
    const s = err && err.status;
    return typeof s === 'number' && s >= 400 && s < 500 && ![401, 402, 403, 429].includes(s);
}

async function fetchWithRotation(url, station) {
    let keyIndex = await selectBestKey();
    if (keyIndex === -1) {
        await logApiEvent('exhausted', null, station, null, 'all keys at daily limit');
        const exErr = new Error("All API keys exhausted for today");
        exErr.exhausted = true;
        throw exErr;
    }
    try {
        const data  = await fetchWithKey(keyIndex, url, station);
        await incrementKeyUsage(keyIndex);
        const usage = await getKeyUsage(keyIndex);
        return { ...data, _meta: { key_used: keyIndex+1, key_usage: usage, key_limit: DAILY_LIMIT, key_remaining: DAILY_LIMIT - usage } };
    } catch (err) {
        if (isClientError(err)) throw err;
        console.log(`[AVWX] Key #${keyIndex + 1} failed, trying fallback...`);
        for (let i = 0; i < API_KEYS.length; i++) {
            if (i === keyIndex) continue;
            const usage = await getKeyUsage(i);
            if (usage >= DAILY_LIMIT) continue;
            try {
                await logApiEvent('rotation', keyIndex, station, null, `fell back to key #${i + 1}`);
                const data     = await fetchWithKey(i, url, station);
                await incrementKeyUsage(i);
                const newUsage = await getKeyUsage(i);
                return { ...data, _meta: { key_used: i+1, key_usage: newUsage, key_limit: DAILY_LIMIT, key_remaining: DAILY_LIMIT - newUsage } };
            } catch (e) {
                if (isClientError(e)) throw e;
                console.error(`[AVWX] Key #${i + 1} also failed`);
                continue;
            }
        }
        await logApiEvent('exhausted', null, station, null, 'all keys tried and failed');
        const failErr = new Error("All API keys exhausted or failed");
        failErr.exhausted = true;
        throw failErr;
    }
}

// ── Main Handler ──────────────────────────────────────────────────────────
export default async function handler(req, res) {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();

    if (API_KEYS.length === 0) {
        console.error('[AVWX] No API keys configured (set AVWX_KEY_1)');
        return res.status(503).json({ error: 'Weather service not configured' });
    }

    const { station: rawStation, type } = req.query;
    if (!rawStation) return res.status(400).json({ error: 'Station is required' });
    if (typeof rawStation !== 'string' || typeof type !== 'string' || !ALLOWED_TYPES.includes(type)) {
        return res.status(400).json({ error: 'Invalid type parameter' });
    }
    // Validate per type; the value is interpolated into the upstream URL.
    let station = rawStation.trim();
    if (type === 'near') {
        // "lat,lon"
        if (!/^-?\d{1,3}(\.\d{1,10})?,-?\d{1,3}(\.\d{1,10})?$/.test(station)) {
            return res.status(400).json({ error: 'Invalid station' });
        }
    } else if (type === 'search') {
        // Free-text city/airport/IATA search
        // Value is encodeURIComponent'd before use; only reject control chars and length abuse
        if (!/^[^\u0000-\u001f\u007f]{2,60}$/u.test(station)) {
            return res.status(400).json({ error: 'Invalid station' });
        }
    } else {
        station = station.toUpperCase();
        if (!/^[A-Z0-9]{3,4}$/.test(station)) {
            return res.status(400).json({ error: 'Invalid station' });
        }
    }

    // ── 1. Access Code Check ──────────────────────────────────────────────
    // Skip validation only if ACCESS_GATE_ENABLED is not explicitly 'true'
    const accessCode = req.headers['x-access-code'];
    let user = null;
    // Code under which usage is counted: a validated code (gate on), or any
    // well-formed header code when the gate is off.
    let usageCode = null;
    if (process.env.ACCESS_GATE_ENABLED === 'true') {
        user = await validateAccessCode(accessCode);
        if (!user) {
            console.warn(`[Access] Rejected request — code: ${accessCode ? String(accessCode).slice(0, 2) + '***' : 'none'}, station: ${station}`);
            return res.status(403).json({ error: 'Invalid or missing access code' });
        }
        usageCode = normaliseCode(accessCode);
    } else if (normaliseCode(accessCode).length >= 4) {
        usageCode = normaliseCode(accessCode);
    }

    // ── 2a. Shared cache: a hit costs no AVWX call, so it is served before the
    //        hourly limit and does not use up anyone's budget. ────────────────
    {
        const cacheKey = `efb:wxcache:${type}:${type === 'search' ? station.toLowerCase() : station}`;
        try {
            const hit = await kv.get(cacheKey);
            if (hit && typeof hit === 'object') {
                await countUsage(usageCode, 'calls', 'cached');
                res.setHeader('Cache-Control', 'no-store');
                res.setHeader('X-Wx-Cache', 'HIT');
                return res.status(200).json(hit);
            }
        } catch (e) { console.error('[WxCache] read failed:', e.message); }
    }

    // ── 2. Hourly Rate Limit (per access code, with per-IP backstop) ──────
    const clientIp = getClientIp(req);
    const rl       = await checkRateLimit(accessCode, clientIp, user);
    if (!rl.allowed) {
        await countUsage(usageCode, 'blocked');
        console.warn(`[RateLimit] Blocked by ${rl.by}: count ${rl.count} > limit ${rl.limit}`);
        return res.status(429).json({
            error: `Rate limit exceeded (${rl.by}). Try again in an hour.`,
            limit: rl.limit,
            by:    rl.by,
        });
    }

    // ── 3. Fetch weather data ─────────────────────────────────────────────
    try {
        let endpoint = '';
        if      (type === 'station') endpoint = `https://avwx.rest/api/station/${station}`;
        else if (type === 'metar')   endpoint = `https://avwx.rest/api/metar/${station}`;
        else if (type === 'taf')     endpoint = `https://avwx.rest/api/taf/${station}`;
        else if (type === 'notam')   endpoint = `https://avwx.rest/api/notam/${station}`;
        else if (type === 'near')    endpoint = `https://avwx.rest/api/station/near/${encodeURIComponent(station)}`;
        else if (type === 'search')  endpoint = `https://avwx.rest/api/search/station?text=${encodeURIComponent(station)}`;
        else return res.status(400).json({ error: 'Invalid type parameter' });

        const cacheKey = `efb:wxcache:${type}:${type === 'search' ? station.toLowerCase() : station}`;
        const data = await fetchWithRotation(endpoint, station);
        await countUsage(usageCode, 'calls', 'avwx');
        if (data && typeof data === 'object') {
            try { await kv.set(cacheKey, data, { ex: WX_CACHE_TTL[type] || 120 }); }
            catch (e) { console.error('[WxCache] write failed:', e.message); }
        }
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Wx-Cache', 'MISS');
        return res.status(200).json(data);
    } catch (error) {
        console.error('[AVWX] Error:', error);
        if (isClientError(error)) {
            if (error.status === 404) return res.status(404).json({ error: 'Station not found' });
            return res.status(error.status).json({ error: 'Weather request rejected' });
        }
        if (error.exhausted) {
            res.setHeader('Retry-After', '600');
            return res.status(503).json({ error: 'Weather service temporarily unavailable' });
        }
        return res.status(500).json({ error: 'Failed to fetch weather data' });
    }
}
