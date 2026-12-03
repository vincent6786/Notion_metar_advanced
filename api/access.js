import { Redis } from '@upstash/redis';
import crypto from 'crypto';

const kv = new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
});

const ADMIN_PASSWORD = process.env.API_ADMIN_PASSWORD;

function checkAdmin(password) {
    if (!ADMIN_PASSWORD || typeof password !== 'string') return false;
    const a = crypto.createHash('sha256').update(password).digest();
    const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
    return crypto.timingSafeEqual(a, b);
}

function getAdminIp(req) {
    const vf = req.headers['x-vercel-forwarded-for'];
    if (vf) return String(vf).split(',')[0].trim();
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) return String(forwarded).split(',')[0].trim();
    return req.socket?.remoteAddress || 'unknown';
}

const ADMIN_FAIL_LIMIT = 10;

// Returns true if this IP is currently locked out (read-only check)
async function isAdminLockedOut(ip) {
    try {
        const count = await kv.get(`efb:ratelimit:admin:${ip}`);
        return (parseInt(count, 10) || 0) >= ADMIN_FAIL_LIMIT;
    } catch (e) {
        console.error('[Admin] Rate limit check failed:', e.message);
        return false; // don't lock the admin out on Redis errors
    }
}

async function recordAdminFailure(ip) {
    const key = `efb:ratelimit:admin:${ip}`;
    try {
        const count = await kv.incr(key);
        if (count === 1) await kv.expire(key, 3600);
    } catch (e) {
        console.error('[Admin] Rate limit increment failed:', e.message);
    }
}

function setCors(res) {
    const allowed = process.env.ALLOWED_ORIGIN;
    res.setHeader('Access-Control-Allow-Origin', allowed || '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-access-code');
    if (allowed) res.setHeader('Vary', 'Origin');
}

function getTodayKey() {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
}

const ACCESS_HOURLY_LIMIT = parseInt(process.env.ACCESS_HOURLY_LIMIT || '1000', 10);
const VALIDATE_HOURLY_LIMIT = parseInt(process.env.VALIDATE_HOURLY_LIMIT || '60', 10);

function sanitizeCode(raw) {
    return (raw || '').toString().toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 20);
}

function getClientIp(req) {
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) return forwarded.split(',')[0].trim();
    return req.socket?.remoteAddress || 'unknown';
}

function getHourKey() {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}:${String(d.getUTCHours()).padStart(2,'0')}`;
}

// undefined → field absent; null → remove; number → set; false → invalid
function parseHourlyLimit(v) {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 10 || n > 100000) return false;
    return n;
}

// undefined → field absent (keep / default); 'avwx' | 'awc' → set; anything else → false (invalid)
function parseDataSource(v) {
    if (v === undefined) return undefined;
    return (v === 'avwx' || v === 'awc') ? v : false;
}

async function checkValidateRateLimit(ip) {
    const key = `efb:validatelimit:${ip}:${getHourKey()}`;
    try {
        const count = await kv.incr(key);
        if (count === 1) await kv.expire(key, 7200);
        return count <= VALIDATE_HOURLY_LIMIT;
    } catch(e) {
        return true; // fail open
    }
}

export default async function handler(req, res) {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const { action, code, name, password, hourly_limit, data_source } = req.body || {};

    // ── VALIDATE — called on every app launch & before API calls ─────────
    if (action === 'validate') {
        if (!code) return res.status(400).json({ valid: false, error: 'Code required' });
        const ip = getClientIp(req);
        const rateLimitOk = await checkValidateRateLimit(ip);
        if (!rateLimitOk) return res.status(429).json({ valid: false, error: 'Too many attempts' });
        const key = sanitizeCode(code);
        if (key.length < 4) return res.status(400).json({ valid: false, error: 'Invalid code format' });

        const user = await kv.get(`efb:users:${key}`);
        if (!user || !user.active) {
            return res.status(403).json({ valid: false });
        }

        return res.json({ valid: true, name: user.name });
    }

    // ── GET_CONFIG — fetch global app config (no auth needed) ────────────
    if (action === 'get_config') {
        const hidden = await kv.get('efb:config:hidden_tools');
        return res.json({ hidden_tools: hidden || [] });
    }

    // ── Everything below requires admin password ──────────────────────────
    const adminIp = getAdminIp(req);
    if (await isAdminLockedOut(adminIp)) {
        return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
    }
    if (!checkAdmin(password)) {
        await recordAdminFailure(adminIp);
        return res.status(401).json({ error: 'Unauthorized' });
    }

    // ── SET_CONFIG — update tool visibility (admin only) ──────────────────
    if (action === 'set_config') {
        const { hidden_tools } = req.body;
        if (!Array.isArray(hidden_tools)) return res.status(400).json({ error: 'hidden_tools must be an array' });
        await kv.set('efb:config:hidden_tools', hidden_tools);
        return res.json({ success: true });
    }

    // ── CREATE — generate a new access code ───────────────────────────────
    if (action === 'create') {
        if (!code || !name) return res.status(400).json({ error: 'Code and name required' });
        const key = sanitizeCode(code);
        if (key.length < 4) return res.status(400).json({ error: 'Code must be at least 4 characters' });

        const hl = parseHourlyLimit(hourly_limit);
        if (hl === false) return res.status(400).json({ error: 'hourly_limit must be an integer between 10 and 100000' });

        const ds = parseDataSource(data_source);
        if (ds === false) return res.status(400).json({ error: "data_source must be 'avwx' or 'awc'" });

        const existing = await kv.get(`efb:users:${key}`);
        if (existing) return res.status(409).json({ error: 'Code already exists' });

        const userData = {
            name: (name || '').toString().slice(0, 40),
            created: new Date().toISOString(),
            active: true
        };
        if (hl) userData.hourly_limit = hl;
        userData.data_source = ds || 'avwx';
        await kv.set(`efb:users:${key}`, userData);
        await kv.sadd('efb:users:_registry', key);
        return res.json({ success: true, code: key });
    }

    // ── LIST — get all users with today's call counts ─────────────────────
    if (action === 'list') {
        try {
            const codes = await kv.smembers('efb:users:_registry');
            if (!codes || codes.length === 0) return res.json({ users: [], default_hourly_limit: ACCESS_HOURLY_LIMIT });

            const today = getTodayKey();
            const hourKey = getHourKey();
            // Use allSettled so one corrupt record doesn't break the whole list
            const settled = await Promise.allSettled(codes.map(async (c) => {
                const user = await kv.get(`efb:users:${c}`);
                const [calls, cached, avwx, awc, blocked, hourUsed] = await Promise.all([
                    kv.get(`efb:users:${c}:calls:${today}`),
                    kv.get(`efb:users:${c}:cached:${today}`),
                    kv.get(`efb:users:${c}:avwx:${today}`),
                    kv.get(`efb:users:${c}:awc:${today}`),
                    kv.get(`efb:users:${c}:blocked:${today}`),
                    kv.get(`efb:ratelimit:user:${c}:${hourKey}`),
                ]);
                const userObj = (user && typeof user === 'object') ? user : {};
                const callsNum = parseInt(calls ?? 0, 10) || 0;
                // Spread userObj first so stored fields can't overwrite the
                // registry code (which must remain a string for sort).
                const num = v => parseInt(v ?? 0, 10) || 0;
                const hl = Number(userObj.hourly_limit);
                return {
                    ...userObj,
                    calls_today: callsNum,
                    cached_today: num(cached),
                    avwx_today: num(avwx),
                    awc_today: num(awc),
                    data_source: userObj.data_source === 'awc' ? 'awc' : 'avwx',
                    blocked_today: num(blocked),
                    used_this_hour: num(hourUsed),
                    hourly_limit: (Number.isInteger(hl) && hl > 0) ? hl : null,
                    code: String(c),
                };
            }));
            const users = settled
                .filter(r => r.status === 'fulfilled' && r.value && r.value.name)
                .map(r => r.value)
                .sort((a,b) => a.code.localeCompare(b.code));
            return res.json({ users, default_hourly_limit: ACCESS_HOURLY_LIMIT });
        } catch (error) {
            console.error('[Access] List error:', error);
            return res.status(500).json({ error: `Failed to list users: ${error.message}` });
        }
    }

    // ── UPDATE — edit a user's name ───────────────────────────────────────
    if (action === 'update') {
        if (!code) return res.status(400).json({ error: 'Code required' });
        const key = sanitizeCode(code);
        const user = await kv.get(`efb:users:${key}`);
        if (!user) return res.status(404).json({ error: 'User not found' });
        const hl = parseHourlyLimit(hourly_limit);
        if (hl === false) return res.status(400).json({ error: 'hourly_limit must be an integer between 10 and 100000' });
        const ds = parseDataSource(data_source);
        if (ds === false) return res.status(400).json({ error: "data_source must be 'avwx' or 'awc'" });
        const updates = {};
        if (ds !== undefined) updates.data_source = ds;
        if (name !== undefined) updates.name = (name || '').toString().slice(0, 40);
        const merged = { ...user, ...updates };
        if (hl === null) delete merged.hourly_limit;
        else if (hl !== undefined) merged.hourly_limit = hl;
        await kv.set(`efb:users:${key}`, merged);
        return res.json({ success: true });
    }

    // ── REVOKE — disable a user's access ─────────────────────────────────
    if (action === 'revoke') {
        if (!code) return res.status(400).json({ error: 'Code required' });
        const key = sanitizeCode(code);
        const user = await kv.get(`efb:users:${key}`);
        if (!user) return res.status(404).json({ error: 'User not found' });
        await kv.set(`efb:users:${key}`, { ...user, active: false });
        return res.json({ success: true });
    }

    // ── RESTORE — re-enable a revoked user ────────────────────────────────
    if (action === 'restore') {
        if (!code) return res.status(400).json({ error: 'Code required' });
        const key = sanitizeCode(code);
        const user = await kv.get(`efb:users:${key}`);
        if (!user) return res.status(404).json({ error: 'User not found' });
        await kv.set(`efb:users:${key}`, { ...user, active: true });
        return res.json({ success: true });
    }

    // ── DELETE — permanently remove a user ───────────────────────────────
    if (action === 'delete') {
        if (!code) return res.status(400).json({ error: 'Code required' });
        const key = sanitizeCode(code);
        await kv.del(`efb:users:${key}`);
        await kv.srem('efb:users:_registry', key);
        // Also clean up usage keys (best effort)
        const today = getTodayKey();
        for (const f of ['calls', 'cached', 'avwx', 'awc', 'blocked']) kv.del(`efb:users:${key}:${f}:${today}`).catch(e => console.error('[Access] Cleanup failed:', e.message));
        return res.json({ success: true });
    }

    return res.status(400).json({ error: 'Invalid action' });
}
