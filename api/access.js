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

// ── Reports (users → admin) ─────────────────────────────────────────────
const REPORT_TTL = 180 * 86400;             // kept 180 days
const REPORT_DAILY_LIMIT = 10;              // per access code per UTC day
const REPORT_CATS = ['data', 'broken', 'idea'];
const REPORT_STATUSES = ['new', 'seen', 'fixed', 'wontfix'];

// Plain text only: drop control characters (keep newlines in the message), trim, cap length.
function cleanText(v, max, keepNewlines) {
    const re = keepNewlines ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g;
    return String(v == null ? '' : v).replace(re, ' ').trim().slice(0, max);
}

// "iPhone · iOS 18.2" etc. from the User-Agent (same idea as api/weather.js deviceOf; kept local to avoid cross-file imports)
function reportDevice(ua) {
    ua = String(ua || '');
    const ios = ua.match(/OS (\d+)[_.](\d+)/);
    if (/iPhone/.test(ua)) return 'iPhone' + (ios ? ` · iOS ${ios[1]}.${ios[2]}` : '');
    if (/iPad/.test(ua)) return 'iPad' + (ios ? ` · iPadOS ${ios[1]}.${ios[2]}` : '');
    const and = ua.match(/Android (\d+)/);
    if (and) return `Android ${and[1]}`;
    if (/Macintosh/.test(ua)) return 'Mac or iPad (desktop mode)';
    if (/Windows/.test(ua)) return 'Windows';
    return ua ? 'Other' : '';
}

// Context the app attaches (user sees it before sending). Everything is capped and plain text.
function cleanReportContext(ctx, req) {
    ctx = ctx && typeof ctx === 'object' ? ctx : {};
    const out = {};
    const icao = String(ctx.icao || '').toUpperCase();
    if (/^[A-Z0-9]{3,4}$/.test(icao)) out.icao = icao;
    const raw = ctx.raw && typeof ctx.raw === 'object' ? ctx.raw : {};
    const r = {};
    for (const k of ['metar', 'taf', 'mos']) { const t = cleanText(raw[k], 2000, true); if (t) r[k] = t; }
    if (Object.keys(r).length) out.raw = r;
    out.screen = cleanText(ctx.screen, 40);
    out.ver = cleanText(req.headers['x-app-version'] || ctx.ver, 20);
    const mode = req.headers['x-app-mode'] || ctx.mode;
    out.mode = mode === 'app' ? 'app' : (mode === 'browser' ? 'browser' : '');
    out.dev = reportDevice(req.headers['user-agent']);
    out.errors = (Array.isArray(ctx.errors) ? ctx.errors : []).slice(-5).map(e => cleanText(e, 200)).filter(Boolean);
    return out;
}

// What the user sees in "My reports" (no context, no other users' data)
function publicReport(r) {
    return { id: r.id, at: r.at, cat: r.cat, icao: (r.ctx && r.ctx.icao) || null, msg: r.msg, status: r.status,
             reply: r.reply || null, replied_at: r.replied_at || null, unread: !!(r.reply && !r.user_read) };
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

// ── Per-user settings preset (set by the admin, applied once by the app on next launch) ──
// Stored in its own key efb:users:<C>:preset = {v, at, settings}; the user object is not touched.
const ID_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
const PRESET_RULES = {
    efb_theme: ['default', 'cockpit', 'sectional', 'ifr', 'phosphor', 'contrast', 'christmas'],
    efb_launch_mode: ['one', 'rotate', 'favs', 'all'],
    efb_launch_aircraft: 'id',
    efb_launch_picks: 'ids',
    efb_ac_favs: 'ids',
    efb_ac_group: ['airline', 'type', 'maker'],
    efb_runway: ['off', 'calm', 'busy', 'refresh'],
    efb_runway_ops: ['both', 'land', 'takeoff'],
    efb_runway_mode: ['all', 'favs', 'picks'],
    efb_runway_picks: 'ids',
    efb_runway_tower: ['on', 'off'],
    efb_wx_fx: ['on', 'off'],
    efb_dash_group_mode: ['none', 'country', 'continent', 'custom'],
    efb_dash_card_style: ['raw', 'detailed'],
};
function cleanPreset(input) {
    const out = {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
    for (const [k, rule] of Object.entries(PRESET_RULES)) {
        if (!(k in input)) continue;
        const v = input[k];
        if (Array.isArray(rule)) { if (rule.includes(v)) out[k] = v; }
        else if (rule === 'id') { if (typeof v === 'string' && ID_RE.test(v)) out[k] = v; }
        else if (rule === 'ids') { if (Array.isArray(v)) out[k] = [...new Set(v.filter(x => typeof x === 'string' && ID_RE.test(x)))].slice(0, 300); }
    }
    return out;
}

export default async function handler(req, res) {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const { action, code, name, password, hourly_limit, data_source } = req.body || {};
    const body = req.body || {};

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
    // Optional `code`: that user's own hidden tools are added to the global list. Also returns the
    // admin's announcement while it is live (the app shows it once per id).
    if (action === 'get_config') {
        const [hidden, ann, hiddenAc] = await Promise.all([kv.get('efb:config:hidden_tools'), kv.get('efb:config:announcement'), kv.get('efb:config:hidden_aircraft')]);
        let tools = Array.isArray(hidden) ? hidden : [];
        let replies = 0, preset = null;
        const c = sanitizeCode(code);
        if (c.length >= 4) {
            try {
                const [u, unread, pr] = await kv.mget(`efb:users:${c}`, `efb:reports:unread:${c}`, `efb:users:${c}:preset`);
                if (u && u.active) {
                    if (Array.isArray(u.hidden_tools)) tools = [...new Set([...tools, ...u.hidden_tools])];
                    replies = parseInt(unread, 10) || 0;
                    if (pr && typeof pr === 'object' && pr.v && pr.settings) preset = { v: pr.v, settings: cleanPreset(pr.settings) };
                }
            } catch (e) {}
        }
        const live = ann && typeof ann === 'object' && ann.text && (!ann.expires || Date.parse(ann.expires) > Date.now());
        const hidden_aircraft = Array.isArray(hiddenAc) ? hiddenAc.filter(id => typeof id === 'string') : [];   // admin → Aircraft tab (5.29.0)
        return res.json({ hidden_tools: tools, hidden_aircraft, announcement: live ? { id: ann.id, text: ann.text, level: ann.level } : null, report_replies: replies, preset });
    }

    // ── REPORTS (user side) — needs an active access code, no admin password ──
    if (action === 'report_submit' || action === 'report_mine' || action === 'report_read') {
        const c = sanitizeCode(code);
        if (c.length < 4) return res.status(400).json({ error: 'Code required' });
        const user = await kv.get(`efb:users:${c}`);
        if (!user || !user.active) return res.status(403).json({ error: 'Invalid code' });

        if (action === 'report_submit') {
            const cat = REPORT_CATS.includes(body.cat) ? body.cat : null;
            const msg = cleanText(body.msg, 1000, true);
            if (!cat) return res.status(400).json({ error: 'Pick a category' });
            if (!msg) return res.status(400).json({ error: 'Write what happened' });
            const rl = `efb:reports:rl:${c}:${getTodayKey()}`;
            const n = await kv.incr(rl);
            if (n === 1) await kv.expire(rl, 2 * 86400);
            if (n > REPORT_DAILY_LIMIT) return res.status(429).json({ error: 'Daily report limit reached. Try again tomorrow.' });
            const id = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
            const report = { id, code: c, name: user.name || '', at: new Date().toISOString(), cat, msg,
                             ctx: cleanReportContext(body.ctx, req), status: 'new', reply: null, replied_at: null, user_read: true };
            const p = kv.pipeline();
            p.set(`efb:reports:${id}`, report, { ex: REPORT_TTL });
            p.lpush('efb:reports:index', id);
            p.ltrim('efb:reports:index', 0, 999);
            p.lpush(`efb:reports:user:${c}`, id);
            p.ltrim(`efb:reports:user:${c}`, 0, 49);
            p.expire(`efb:reports:user:${c}`, REPORT_TTL);
            await p.exec();
            return res.json({ success: true, id });
        }

        const ids = await kv.lrange(`efb:reports:user:${c}`, 0, 49);
        const list = ids && ids.length ? (await kv.mget(...ids.map(i => `efb:reports:${i}`))).filter(r => r && r.code === c) : [];

        if (action === 'report_mine') {
            return res.json({ reports: list.map(publicReport) });
        }

        // report_read: the user opened "My reports" — mark replies read, clear the badge
        const p = kv.pipeline();
        let changed = 0;
        for (const r of list) {
            if (r.reply && !r.user_read) { r.user_read = true; p.set(`efb:reports:${r.id}`, r, { ex: REPORT_TTL }); changed++; }
        }
        p.del(`efb:reports:unread:${c}`);
        await p.exec();
        return res.json({ success: true, marked: changed });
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

    // ── SET_HIDDEN_AIRCRAFT — aircraft hidden from every user's startup picker, shuffles and runway scene (5.29.0) ──
    // Ids from public/aircraft/list.js; the list replaces the previous one (an empty list shows every aircraft).
    if (action === 'set_hidden_aircraft') {
        const list = body.hidden_aircraft;
        if (!Array.isArray(list) || list.length > 500) return res.status(400).json({ error: 'hidden_aircraft must be an array (max 500)' });
        if (!list.every(id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(id))) return res.status(400).json({ error: 'Invalid aircraft id' });
        const ids = [...new Set(list)];
        await kv.set('efb:config:hidden_aircraft', ids);
        return res.json({ success: true, hidden_aircraft: ids });
    }

    // ── ANNOUNCEMENT — a message every user sees once in the app ─────────
    if (action === 'set_announcement') {
        const text = String(body.text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300);
        if (!text) return res.status(400).json({ error: 'Text required' });
        const level = body.level === 'warn' ? 'warn' : 'info';
        const d = Number(body.days);
        const days = Number.isFinite(d) && d > 0 ? Math.min(30, Math.round(d)) : 7;
        const ann = { id: Date.now().toString(36), text, level, created: new Date().toISOString(), expires: new Date(Date.now() + days * 86400000).toISOString() };
        await kv.set('efb:config:announcement', ann, { ex: days * 86400 });
        return res.json({ success: true, announcement: ann });
    }
    if (action === 'clear_announcement') {
        await kv.set('efb:config:announcement', { cleared: new Date().toISOString() }, { ex: 86400 });
        return res.json({ success: true });
    }

    // ── MAINTENANCE — switch maintenance mode on/off (api/status.js reads it; MAINTENANCE_MODE env still works) ──
    if (action === 'set_maintenance') {
        const on = body.on === true;
        const message = String(body.message || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
        await kv.set('efb:config:maintenance', { on, message, at: new Date().toISOString() });
        return res.json({ success: true, maintenance: { on, message } });
    }

    // ── CONTROL_STATE — announcement + maintenance as the console shows them ──
    if (action === 'control_state') {
        const [ann, mnt, hidden] = await Promise.all([kv.get('efb:config:announcement'), kv.get('efb:config:maintenance'), kv.get('efb:config:hidden_tools')]);
        const liveAnn = ann && typeof ann === 'object' && ann.text && (!ann.expires || Date.parse(ann.expires) > Date.now()) ? ann : null;
        return res.json({ announcement: liveAnn, maintenance: { on: !!(mnt && mnt.on), message: (mnt && mnt.message) || '', env: process.env.MAINTENANCE_MODE === 'true' },
                          hidden_tools: Array.isArray(hidden) ? hidden : [] });
    }

    // ── REPORTS (admin side) ──────────────────────────────────────────────
    if (action === 'report_list') {
        const ids = await kv.lrange('efb:reports:index', 0, 499);
        const list = ids && ids.length ? (await kv.mget(...ids.map(i => `efb:reports:${i}`))).filter(Boolean) : [];
        const counts = { all: list.length, new: 0, seen: 0, fixed: 0, wontfix: 0 };
        for (const r of list) if (counts[r.status] !== undefined) counts[r.status]++;
        return res.json({ reports: list, counts });
    }
    if (action === 'report_update') {
        const id = String(body.id || '').replace(/[^a-z0-9]/g, '').slice(0, 30);
        const r = id ? await kv.get(`efb:reports:${id}`) : null;
        if (!r) return res.status(404).json({ error: 'Report not found' });
        if (body.status !== undefined) {
            if (!REPORT_STATUSES.includes(body.status)) return res.status(400).json({ error: 'Invalid status' });
            r.status = body.status;
        }
        let newReply = false;
        if (body.reply !== undefined) {
            const reply = cleanText(body.reply, 500, true);
            if (reply !== (r.reply || '')) {
                r.reply = reply || null;
                r.replied_at = reply ? new Date().toISOString() : null;
                newReply = !!reply && r.user_read !== false;   // count each report once until the user reads it
                r.user_read = !reply;
            }
            if (reply && r.status === 'new') r.status = 'seen';
        }
        const p = kv.pipeline();
        p.set(`efb:reports:${id}`, r, { ex: REPORT_TTL });
        if (newReply) { p.incr(`efb:reports:unread:${r.code}`); p.expire(`efb:reports:unread:${r.code}`, REPORT_TTL); }
        await p.exec();
        return res.json({ success: true, report: r });
    }

    // ── USER_DETAIL — one user's last 30 / 90 days (charts in the console) ──
    if (action === 'user_detail') {
        const key = sanitizeCode(code);
        const user = await kv.get(`efb:users:${key}`);
        if (!user) return res.status(404).json({ error: 'User not found' });
        const n = Number(body.days) === 90 ? 90 : 30;
        const days = Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 86400000).toISOString().slice(0, 10));
        const fields = ['calls', 'cached', 'avwx', 'awc', 'blocked'];
        const months = [...new Set(days.map(d => d.slice(0, 7)))];
        const p = kv.pipeline();
        p.mget(...days.flatMap(d => fields.map(f => `efb:users:${key}:${f}:${d}`)));
        days.forEach(d => p.hgetall(`efb:users:${key}:hrs:${d}`));
        days.forEach(d => p.hgetall(`efb:users:${key}:live:${d}`));
        months.forEach(m => p.hgetall(`efb:users:${key}:icao:${m}`));
        p.get(`efb:users:${key}:seen`);
        const out = await p.exec();
        const flat = out[0] || [], num = v => parseInt(v ?? 0, 10) || 0;
        const hrs = out.slice(1, 1 + n), live = out.slice(1 + n, 1 + 2 * n), icaoM = out.slice(1 + 2 * n, 1 + 2 * n + months.length), seen = out[1 + 2 * n + months.length];
        const hours = Array(24).fill(0), liveHours = Array(24).fill(0);
        const series = days.map((d, i) => {
            const row = { d }; fields.forEach((f, j) => { row[f] = num(flat[i * fields.length + j]); });
            const h = hrs[i] || {}, l = live[i] || {};
            Object.keys(h).forEach(k => { const x = Number(k); if (x >= 0 && x < 24) hours[x] += num(h[k]); });
            let peak = 0, peakHour = null;
            Object.keys(l).forEach(k => { const x = Number(k), v = num(l[k]); if (x >= 0 && x < 24) { liveHours[x] += v; if (v > peak) { peak = v; peakHour = x; } } });
            row.peak = peak; row.peakHour = peakHour;
            return row;
        });
        const ap = {};
        icaoM.forEach(m => Object.keys(m || {}).forEach(k => { ap[k] = (ap[k] || 0) + num(m[k]); }));
        const airports = Object.entries(ap).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([icao, count]) => ({ icao, count }));
        const hl = Number(user.hourly_limit);
        return res.json({ code: key, name: user.name, active: !!user.active, data_source: user.data_source === 'awc' ? 'awc' : 'avwx',
            hourly_limit: Number.isInteger(hl) && hl > 0 ? hl : null, default_hourly_limit: ACCESS_HOURLY_LIMIT,
            hidden_tools: Array.isArray(user.hidden_tools) ? user.hidden_tools : [],
            days: series, hours, live_hours: liveHours, airports, airports_since: months[0], seen: seen && typeof seen === 'object' ? seen : null });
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
            let seenAll = [];
            try { seenAll = await kv.mget(...codes.map(c => `efb:users:${c}:seen`)); } catch (e) {}
            const seenOf = {}; codes.forEach((c, i) => { const v = seenAll && seenAll[i]; if (v && typeof v === 'object') seenOf[c] = v; });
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
                    seen: seenOf[c] || null,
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
        if (body.hidden_tools !== undefined) {
            const t = body.hidden_tools;
            if (!Array.isArray(t) || t.length > 40 || !t.every(x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x))) return res.status(400).json({ error: 'hidden_tools must be a list of tool ids' });
            updates.hidden_tools = [...new Set(t)];
        }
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
    // ── PRESETS — the admin sets a user's app settings; the app applies them once ──
    if (action === 'preset_get' || action === 'preset_set' || action === 'preset_clear') {
        const key = sanitizeCode(code);
        if (key.length < 4) return res.status(400).json({ error: 'Code required' });
        const user = await kv.get(`efb:users:${key}`);
        if (!user) return res.status(404).json({ error: 'User not found' });
        const pkey = `efb:users:${key}:preset`;
        if (action === 'preset_get') {
            const pr = await kv.get(pkey);
            return res.json({ preset: pr && typeof pr === 'object' ? pr : null });
        }
        if (action === 'preset_clear') { await kv.del(pkey); return res.json({ success: true }); }
        const settings = cleanPreset(body.settings);
        if (!Object.keys(settings).length) return res.status(400).json({ error: 'No valid settings' });
        const preset = { v: Date.now(), at: new Date().toISOString(), settings };
        await kv.set(pkey, preset);
        return res.json({ success: true, preset });
    }

    if (action === 'delete') {
        if (!code) return res.status(400).json({ error: 'Code required' });
        const key = sanitizeCode(code);
        await kv.del(`efb:users:${key}`);
        await kv.srem('efb:users:_registry', key);
        kv.del(`efb:users:${key}:preset`).catch(() => {});
        // Also clean up usage keys (best effort)
        const today = getTodayKey();
        for (const f of ['calls', 'cached', 'avwx', 'awc', 'blocked']) kv.del(`efb:users:${key}:${f}:${today}`).catch(e => console.error('[Access] Cleanup failed:', e.message));
        return res.json({ success: true });
    }

    return res.status(400).json({ error: 'Invalid action' });
}
