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

// ── Admins (5.32.0) ──────────────────────────────────────────────────────────────────────────────
// The owner logs in with API_ADMIN_PASSWORD and no name, as before. The owner can add named admins, each with
// their own password (scrypt hash + random salt in Redis efb:admins; the password itself is never stored) and
// a set of permissions. The same authAdmin code is in api/api-stats.js (no shared module, as in 5.7.x).
const ADMIN_PERMS = ['codes', 'presets', 'stats', 'visibility', 'aircraft', 'runways', 'control', 'reports'];
const ADMIN_NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,29}$/u;
const ADMIN_MAX = 50;
const adminKey = name => String(name).trim().toLowerCase();

function scryptHex(password, salt) {
    return new Promise((ok, no) => crypto.scrypt(password, salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => e ? no(e) : ok(k.toString('hex'))));
}

async function loadAdmins() {
    const a = await kv.get('efb:admins');           // Redis errors propagate: named admins can't log in (fail closed)
    return a && typeof a === 'object' && !Array.isArray(a) ? a : {};
}

// → { role: 'owner', name: null, perms } | { role: 'admin', name, key, perms } | null
async function authAdmin(body) {
    const name = typeof body?.admin_name === 'string' ? body.admin_name.trim() : '';
    const password = body?.password;
    if (!name) return checkAdmin(password) ? { role: 'owner', name: null, key: null, perms: ADMIN_PERMS.slice() } : null;
    if (typeof password !== 'string' || !password || password.length > 200 || name.length > 30) return null;
    let a = null;
    try { a = (await loadAdmins())[adminKey(name)] || null; } catch (e) { console.error('[Admin] admins read failed:', e.message); return null; }
    // Hash even for an unknown name, so the answer takes as long either way.
    const got = Buffer.from(await scryptHex(password, a?.salt || 'no-such-admin'), 'hex');
    if (!a || a.disabled || typeof a.hash !== 'string' || !/^[0-9a-f]{64}$/.test(a.hash)) return null;
    if (!crypto.timingSafeEqual(got, Buffer.from(a.hash, 'hex'))) return null;
    return { role: 'admin', name: a.name, key: adminKey(name), perms: (Array.isArray(a.perms) ? a.perms : []).filter(p => ADMIN_PERMS.includes(p)) };
}

// Which permission each admin action needs (null = any signed-in admin). Actions not listed are owner only.
const ACTION_PERM = {
    whoami: null, aircraft_status: null,
    list: 'codes', create: 'codes', update: 'codes', revoke: 'codes', restore: 'codes', delete: 'codes', user_detail: 'codes',
    preset_get: 'presets', preset_set: 'presets', preset_clear: 'presets',
    set_config: 'visibility', set_hidden_aircraft: 'visibility', set_hidden_themes: 'visibility', set_features: 'visibility',
    film_window: 'visibility', set_film_window: 'visibility',
    aircraft_add: 'aircraft', aircraft_delete: 'aircraft', set_token_expiry: 'aircraft',
    set_pref_runways: 'runways',
    control_state: 'control', set_news: 'control', set_announcement: 'control', clear_announcement: 'control', set_maintenance: 'control',
    wish_start: 'control', wish_stop: 'control', wish_state: 'control', wish_reply: 'control',
    report_list: 'reports', report_update: 'reports',
};
function adminMay(who, action) {
    if (who.role === 'owner') return true;
    if (!Object.prototype.hasOwnProperty.call(ACTION_PERM, action)) return false;
    return ACTION_PERM[action] === null || who.perms.includes(ACTION_PERM[action]);
}

// Activity log (owner sees it in 🔑 Admins): who asked for which change, newest first, last 300. No passwords.
const ADMIN_LOGGED = new Set(['create', 'update', 'revoke', 'restore', 'delete', 'preset_set', 'preset_clear', 'set_config', 'set_hidden_aircraft', 'set_hidden_themes', 'set_features', 'set_film_window', 'set_news',
    'aircraft_add', 'aircraft_delete', 'set_token_expiry', 'set_announcement', 'clear_announcement', 'set_maintenance', 'wish_start', 'wish_stop', 'wish_reply', 'set_wish_inbox', 'report_update', 'set_pref_runways',
    'admin_create', 'admin_update', 'admin_delete']);
async function adminLog(who, action, body) {
    const target = body?.code ?? body?.id ?? body?.name ?? null;
    try {
        await kv.lpush('efb:admin:log', JSON.stringify({ t: Date.now(), who: who.name || 'owner', action, target: target == null ? null : String(target).slice(0, 60) }));
        await kv.ltrim('efb:admin:log', 0, 299);
    } catch (e) { console.error('[Admin] log write failed:', e.message); }
}

function adminPublic(a, seen) {
    return { name: a.name, perms: a.perms || [], disabled: !!a.disabled, created: a.created || null, created_by: a.created_by || null, last_login: seen || null };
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

// Features in testing (5.54.3): admin → Visibility sets each to 'off' (nobody), 'testers' (only users ticked as testers
// in their page) or 'all'. Stored in efb:config:features { id: mode }; testers in the user record's features: [id]. Unset = off (see FEATURE_UNSET).
const FEATURE_IDS = ['webcams', 'aviationwx', 'startfilms', 'fastload', 'spellbound'];   // 5.55.0: aviationwx = AviationWX.org airport webcams; 5.66.0: startfilms = startup films; 5.71.0: fastload = faster loading, spellbound = the Spellbound theme
const FEATURE_UNSET = { startfilms: 'testers', fastload: 'testers', spellbound: 'testers' };   // a feature the admin has never set is off, unless listed here
const FEATURE_MODES = ['off', 'testers', 'all'];
function featureModes(raw) {
    const out = {};
    FEATURE_IDS.forEach(id => { out[id] = raw && typeof raw === 'object' && FEATURE_MODES.includes(raw[id]) ? raw[id] : (FEATURE_UNSET[id] || 'off'); });
    return out;
}
function featuresFor(modes, user) {
    const mine = user && user.active && Array.isArray(user.features) ? user.features : [];
    const out = {};
    FEATURE_IDS.forEach(id => { out[id] = modes[id] === 'all' || (modes[id] === 'testers' && mine.includes(id)); });
    return out;
}

// Release window of the startup films (5.69.0): { on, id, title, text }. While it is on, get_config sends id, title and text to the users who
// have the films, and the app asks each of them once to pick one. Switching it on gives it a new id: a new round, everybody is asked once more.
// Kept as film_window in efb:config:features, so an app start needs no extra read.
function filmWindow(raw) {
    const w = raw && typeof raw === 'object' && raw.film_window && typeof raw.film_window === 'object' ? raw.film_window : {};
    return { on: w.on === true, id: typeof w.id === 'string' ? w.id : '', title: typeof w.title === 'string' ? w.title : '', text: typeof w.text === 'string' ? w.text : '' };
}

// Update pop-up (5.70.0): does the app tell users about a new version (What's New window, "Update available" bar)? { from: '5.71.0' } = yes, about this
// version and every later one. null = no, which is also the answer while the admin has never set it. Kept as news in efb:config:features too.
const VERSION_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
function newsConfig(raw) {
    const n = raw && typeof raw === 'object' ? raw.news : null;
    return n && typeof n === 'object' && VERSION_RE.test(n.from) ? { from: n.from } : null;
}
// What efb:config:features holds besides the modes: whoever saves one part keeps the others
const featureExtras = raw => Object.fromEntries(['film_window', 'news'].filter(k => raw && typeof raw === 'object' && raw[k]).map(k => [k, raw[k]]));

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
const REPORT_STATUSES = ['new', 'seen', 'planned', 'fixed', 'wontfix'];   // planned: 5.57.0 (wish replies)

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

// ── Wishing pond (5.56.0): a question round the admin starts; every user sees it once and can answer or skip ──
// efb:config:wish = {id, note, open, at, expires, by, to?: [CODES] (chosen people only; absent = everyone)}; per user efb:wish:<id>:u:<CODE> = 'sent' | 'skip' (set once);
// answers in the list efb:wish:<id>:answers (newest first), skips counted in efb:wish:<id>:skips. Kept 180 days.
const WISH_TTL = 180 * 86400;
const WISH_NOTE_DEFAULT = 'What would make METAR GO better for you? Ideas, wishes, anything that bugs you.';
function wishLive(w) {
    return !!(w && typeof w === 'object' && w.id && w.open && (!w.expires || Date.parse(w.expires) > Date.now()));
}
function wishFor(w, code) {   // a round for chosen people only (w.to) or for everyone
    return !Array.isArray(w.to) || !w.to.length || w.to.includes(code);
}
// An answer has no id of its own (5.56.x stored none): it is found by who sent it and when. Anonymous answers cannot be replied to.
function wishAnswerKey(a) {
    return a && a.code && a.at ? crypto.createHash('sha1').update(a.code + '|' + a.at).digest('hex').slice(0, 16) : null;
}
// Wishes inbox (5.57.3): up to 5 access codes the OWNER picks (efb:config:wish_inbox) may read the current round in the app.
const WISH_INBOX_MAX = 5;
function wishInboxList(v) { return Array.isArray(v) ? v.filter(c => typeof c === 'string').slice(0, WISH_INBOX_MAX) : []; }
function wishParse(list) {
    return (Array.isArray(list) ? list : []).map(r => { try { return typeof r === 'string' ? JSON.parse(r) : r; } catch (e) { return null; } }).filter(r => r && typeof r === 'object');
}

// The current round as the console (and the wishes inbox) shows it: answers with reply state, skips, chosen people.
async function wishStateOf(w) {
    if (!w || typeof w !== 'object' || !w.id) return { wish: null, live: false, answers: [], skips: 0, people: null };
    const [raw, skips] = await Promise.all([kv.lrange(`efb:wish:${w.id}:answers`, 0, 999).catch(() => []), kv.get(`efb:wish:${w.id}:skips`)]);
    // chosen people: who answered, skipped or has not seen it yet (an anonymous answer still shows as 'sent', not what was sent)
    let people = null;
    if (Array.isArray(w.to) && w.to.length) {
        const st = await kv.mget(...w.to.map(c => `efb:wish:${w.id}:u:${c}`));
        people = w.to.map((c, i) => ({ code: c, name: (w.to_names && w.to_names[c]) || '', status: st[i] === 'sent' || st[i] === 'skip' ? st[i] : 'waiting' }));
    }
    const answers = wishParse(raw);
    const keys = answers.map(wishAnswerKey);
    const withKey = keys.filter(Boolean);
    const replies = withKey.length ? await kv.mget(...withKey.map(k => `efb:wish:${w.id}:r:${k}`)) : [];
    const byKey = Object.fromEntries(withKey.map((k, i) => [k, replies[i]]));
    answers.forEach((a, i) => { a.key = keys[i]; const r = keys[i] && byKey[keys[i]]; a.reply = r && typeof r === 'object' ? { status: r.status, text: r.reply || '', at: r.at } : null; });
    return { wish: w, live: wishLive(w), answers, skips: parseInt(skips, 10) || 0, people };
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
const ID_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;   // same max length as AC_SLUG (aircraft ids)
const PRESET_RULES = {
    efb_theme: ['default', 'cockpit', 'sectional', 'ifr', 'phosphor', 'contrast', 'aurora', 'sunset', 'graphite', 'christmas', 'newyear'],
    efb_launch_mode: ['one', 'rotate', 'favs', 'all'],
    efb_launch_aircraft: 'id',
    efb_launch_picks: 'ids',
    efb_ac_favs: 'ids',
    efb_ac_group: ['airline', 'type', 'maker'],
    efb_runway: ['off', 'calm', 'busy', 'rush', 'refresh'],
    efb_runway_ops: ['both', 'land', 'takeoff'],
    efb_runway_mode: ['all', 'favs', 'picks'],
    efb_runway_picks: 'ids',
    efb_runway_tower: ['on', 'off'],
    efb_wx_fx: ['on', 'off'],
    efb_dash_group_mode: ['none', 'country', 'continent', 'custom'],
    efb_dash_card_style: ['raw', 'detailed'],
    efb_time_zone: ['utc', 'airport', 'device'],
    efb_warn_popup: ['on', 'off'],
    // Startup film (5.67.0): ids as in FILMS in public/startfilm.js; classic = today's splash
    efb_start_film: ['badge', 'light', 'final', 'fan', 'orbit', 'classic'],
    efb_start_film_first: ['full', 'short', 'off'],
    efb_start_film_later: ['full', 'short', 'off'],
    efb_start_film_wx: ['on', 'off'],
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

// ── Aircraft files on GitHub (admin → Aircraft → Add / Delete, 5.30.0) ─────────────────────────────
// One commit per change on AIRCRAFT_GITHUB_BRANCH (default main) of AIRCRAFT_GITHUB_REPO, with a fine-grained
// token in AIRCRAFT_GITHUB_TOKEN (Contents: read and write, this repository only). Vercel deploys the commit.
// Only public/aircraft/ is ever written. The browser makes the WebP images; the server checks them.
const GH_API = 'https://api.github.com';
const AC_ROOT = 'public/aircraft';
const AC_LIST = `${AC_ROOT}/list.js`;
const AC_TEXT = /^[\p{L}\p{N} .,&()\/+-]{1,60}$/u;          // no quotes / backslashes: values go into list.js
const AC_SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;
const AC_PNG_MAX = 2.5 * 1024 * 1024, AC_LAUNCH_MAX = 150 * 1024, AC_THUMB_MAX = 60 * 1024;

function ghConf() {
    const token = process.env.AIRCRAFT_GITHUB_TOKEN;
    if (!token) return null;
    return { token, repo: process.env.AIRCRAFT_GITHUB_REPO || 'vincent6786/Notion_metar_advanced', branch: process.env.AIRCRAFT_GITHUB_BRANCH || 'main' };
}

async function gh(conf, method, path, body) {
    const r = await fetch(`${GH_API}/repos/${conf.repo}${path}`, {
        method,
        headers: { Authorization: `Bearer ${conf.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
                   'User-Agent': 'metar-go-admin', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    return { status: r.status, ok: r.ok, data, expires: r.headers.get('github-authentication-token-expiration') };
}

// GitHub sends the token's expiry on each call, e.g. "2027-03-09 12:00:00 UTC" (or with a -0800 offset). ISO string or null.
function parseGhExpiry(s) {
    if (!s) return null;
    const t = String(s).trim().replace(/ UTC$/, 'Z').replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T').replace(/ ?([+-]\d{2})(\d{2})$/, '$1:$2');
    const d = new Date(t);
    return isNaN(d) ? null : d.toISOString();
}

class GhError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// Current list.js text + the commit it came from.
async function ghReadList(conf) {
    const ref = await gh(conf, 'GET', `/git/ref/heads/${conf.branch}`);
    if (ref.status === 401 || ref.status === 403) throw new GhError(502, 'GitHub refused the token (check AIRCRAFT_GITHUB_TOKEN: Contents read and write on this repository)');
    if (!ref.ok || !ref.data?.object?.sha) throw new GhError(502, `GitHub branch ${conf.branch} not found`);
    const head = ref.data.object.sha;
    const c = await gh(conf, 'GET', `/git/commits/${head}`);
    if (!c.ok || !c.data?.tree?.sha) throw new GhError(502, 'GitHub commit not readable');
    const f = await gh(conf, 'GET', `/contents/${AC_LIST}?ref=${head}`);
    if (!f.ok || typeof f.data?.content !== 'string') throw new GhError(502, 'list.js not readable on GitHub');
    return { head, tree: c.data.tree.sha, text: Buffer.from(f.data.content, 'base64').toString('utf8') };
}

async function ghExists(conf, path, ref) {
    const r = await gh(conf, 'GET', `/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`);
    return r.ok;
}

// files: [{path, b64}] new/replaced, deletes: [path], list: new list.js text. One commit, fast-forward only.
async function ghCommit(conf, base, files, deletes, listText, message) {
    const tree = [];
    for (const f of files) {
        const b = await gh(conf, 'POST', '/git/blobs', { content: f.b64, encoding: 'base64' });
        if (!b.ok || !b.data?.sha) throw new GhError(502, 'GitHub upload failed');
        tree.push({ path: f.path, mode: '100644', type: 'blob', sha: b.data.sha });
    }
    deletes.forEach(p => tree.push({ path: p, mode: '100644', type: 'blob', sha: null }));
    tree.push({ path: AC_LIST, mode: '100644', type: 'blob', content: listText });
    const t = await gh(conf, 'POST', '/git/trees', { base_tree: base.tree, tree });
    if (!t.ok || !t.data?.sha) throw new GhError(502, 'GitHub tree failed');
    const c = await gh(conf, 'POST', '/git/commits', { message, tree: t.data.sha, parents: [base.head] });
    if (!c.ok || !c.data?.sha) throw new GhError(502, 'GitHub commit failed');
    const u = await gh(conf, 'PATCH', `/git/refs/heads/${conf.branch}`, { sha: c.data.sha, force: false });
    if (u.status === 422) throw new GhError(409, 'Someone changed GitHub at the same moment. Try again.');
    if (!u.ok) throw new GhError(502, 'GitHub branch update failed');
    return c.data.sha;
}

function acB64(v, max, kind) {
    if (typeof v !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(v)) throw new GhError(400, `${kind}: not a file`);
    const buf = Buffer.from(v, 'base64');
    if (!buf.length || buf.length > max) throw new GhError(400, `${kind}: too large (max ${Math.round(max / 1024)} KB)`);
    return buf;
}
const isPng = b => b.length > 24 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a;
const isWebp = b => b.length > 16 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
const jsStr = s => `'${s}'`;   // values are checked against AC_TEXT / AC_SLUG first: no quote can occur

// Admin: add an aircraft. body: {id, airline, type, livery?, special?, family?, maker?, folder, file, png, launch, thumb, hidden?}
async function aircraftAdd(conf, body) {
    const id = String(body.id || ''), folder = String(body.folder || ''), file = String(body.file || '');
    if (!AC_SLUG.test(id)) throw new GhError(400, 'id: lowercase letters, digits and dashes');
    if (!AC_SLUG.test(folder)) throw new GhError(400, 'folder: lowercase letters, digits and dashes');
    if (!AC_SLUG.test(file)) throw new GhError(400, 'file name: lowercase letters, digits and dashes');
    const txt = {};
    for (const k of ['airline', 'type', 'livery', 'family', 'maker']) {
        const v = String(body[k] == null ? '' : body[k]).trim();
        if (!v) { if (k === 'airline' || k === 'type') throw new GhError(400, `${k} required`); continue; }
        if (!AC_TEXT.test(v)) throw new GhError(400, `${k}: letters, digits, spaces and . , & ( ) / + - only (max 60)`);
        txt[k] = v;
    }
    const png = acB64(body.png, AC_PNG_MAX, 'PNG'), launch = acB64(body.launch, AC_LAUNCH_MAX, 'Launch image'), thumb = acB64(body.thumb, AC_THUMB_MAX, 'Thumbnail');
    if (!isPng(png)) throw new GhError(400, 'PNG: not a PNG file');
    if (png.readUInt32BE(16) < 640) throw new GhError(400, 'PNG: at least 640 px wide (1024 px or more recommended)');
    if (!isWebp(launch) || !isWebp(thumb)) throw new GhError(400, 'Launch and thumbnail must be WebP');
    for (let attempt = 0; ; attempt++) {
        const base = await ghReadList(conf);
        if (new RegExp(`\\bid:\\s*'${id}'`).test(base.text)) throw new GhError(409, `id ${id} already exists`);
        const dir = `${AC_ROOT}/${folder}`;
        const paths = { png: `${dir}/${file}.png`, launch: `${dir}/launch/${file}.webp`, thumb: `${dir}/thumb/${file}.webp` };
        if (await ghExists(conf, paths.png, base.head) || await ghExists(conf, paths.launch, base.head)) throw new GhError(409, `${folder}/${file} already exists: choose another file name`);
        const parts = [`id: ${jsStr(id)}`];
        if (body.special === true) parts.push('special: true');
        parts.push(`airline: ${jsStr(txt.airline)}`, `type: ${jsStr(txt.type)}`);
        if (txt.maker) parts.push(`maker: ${jsStr(txt.maker)}`);
        if (txt.family) parts.push(`family: ${jsStr(txt.family)}`);
        if (txt.livery) parts.push(`livery: ${jsStr(txt.livery)}`);
        parts.push(`src: ${jsStr(`/aircraft/${folder}/launch/${file}.webp`)}`, `thumb: ${jsStr(`/aircraft/${folder}/thumb/${file}.webp`)}`);
        const line = `    { ${parts.join(', ')} },`;
        const end = base.text.indexOf('\n];', base.text.indexOf('LAUNCH_AIRCRAFT'));   // end of the aircraft array (LAUNCH_DEFAULTS follows)
        if (end < 0) throw new GhError(502, 'list.js format not recognised');
        let before = base.text.slice(0, end);
        if (!/,\s*$/.test(before)) before = before.replace(/\}\s*$/, '},');      // keep a comma between entries
        const listText = `${before}\n${line}${base.text.slice(end)}`;
        const label = [txt.airline, txt.type, txt.livery].filter(Boolean).join(' ');
        try {
            const sha = await ghCommit(conf, base, [{ path: paths.png, b64: body.png }, { path: paths.launch, b64: body.launch }, { path: paths.thumb, b64: body.thumb }], [], listText,
                `Aircraft: add ${label} (${id}) from the admin console`);
            return { sha, id, line: line.trim(), paths };
        } catch (e) {
            if (e.status === 409 && attempt === 0) continue;      // main moved meanwhile: read again once
            throw e;
        }
    }
}

// Admin: delete an aircraft: its list.js line and its files (original PNG, launch and thumb WebP).
async function aircraftDelete(conf, id) {
    if (!AC_SLUG.test(String(id || ''))) throw new GhError(400, 'id required');
    for (let attempt = 0; ; attempt++) {
        const base = await ghReadList(conf);
        const lines = base.text.split('\n');
        const idx = lines.findIndex(l => new RegExp(`^\\s*\\{\\s*id:\\s*'${id}'\\s*,`).test(l));
        if (idx < 0) throw new GhError(404, `id ${id} not in list.js`);
        if (lines.filter(l => /^\s*\{\s*id:\s*'/.test(l)).length <= 1) throw new GhError(400, 'The last aircraft cannot be deleted');
        const line = lines[idx];
        const files = [];
        for (const k of ['src', 'thumb']) {
            const m = line.match(new RegExp(`\\b${k}:\\s*'(/aircraft/[a-z0-9/_.-]+)'`, 'i'));
            if (m && !m[1].includes('..')) files.push(`public${m[1]}`);
        }
        const launch = files[0] && files[0].match(/^(public\/aircraft\/[^/]+(?:\/[^/]+)*?)\/launch\/([^/]+)\.webp$/);
        if (launch) files.push(`${launch[1]}/${launch[2]}.png`);     // the original next to launch/ and thumb/
        const deletes = [];
        for (const p of [...new Set(files)]) if (p.startsWith(`${AC_ROOT}/`) && await ghExists(conf, p, base.head)) deletes.push(p);
        lines.splice(idx, 1);
        try {
            const sha = await ghCommit(conf, base, [], deletes, lines.join('\n'), `Aircraft: delete ${id} from the admin console`);
            return { sha, id, deleted: deletes };
        } catch (e) {
            if (e.status === 409 && attempt === 0) continue;
            throw e;
        }
    }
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
        const [hidden, ann, hiddenAc, prefRwy, hiddenTh, feat, wishCfg, wishInbox] = await Promise.all([kv.get('efb:config:hidden_tools'), kv.get('efb:config:announcement'), kv.get('efb:config:hidden_aircraft'), kv.get('efb:config:pref_runways'), kv.get('efb:config:hidden_themes'), kv.get('efb:config:features'), kv.get('efb:config:wish'), kv.get('efb:config:wish_inbox')]);
        const wishOpen = wishLive(wishCfg);
        let wish = null;   // the wishing pond, only for a signed-in user who has not answered or skipped it yet
        let wish_inbox = null;   // codes the owner allowed to read wishes in the app: {round, count, live}
        const feature_modes = featureModes(feat);
        let features = featuresFor(feature_modes, null);
        let tools = Array.isArray(hidden) ? hidden : [];
        let themes = Array.isArray(hiddenTh) ? hiddenTh : [];
        let replies = 0, preset = null;
        const c = sanitizeCode(code);
        if (c.length >= 4) {
            try {
                const [u, unread, pr, wishDone] = await kv.mget(`efb:users:${c}`, `efb:reports:unread:${c}`, `efb:users:${c}:preset`, wishOpen ? `efb:wish:${wishCfg.id}:u:${c}` : `efb:wish:none:u:${c}`);
                if (u && u.active) {
                    if (Array.isArray(u.hidden_tools)) tools = [...new Set([...tools, ...u.hidden_tools])];
                    if (Array.isArray(u.hidden_themes)) themes = [...new Set([...themes, ...u.hidden_themes])];
                    features = featuresFor(feature_modes, u);
                    replies = parseInt(unread, 10) || 0;
                    if (pr && typeof pr === 'object' && pr.v && pr.settings) preset = { v: pr.v, settings: cleanPreset(pr.settings) };
                    if (wishOpen && !wishDone && wishFor(wishCfg, c)) wish = { id: wishCfg.id, note: wishCfg.note || WISH_NOTE_DEFAULT };
                    if (wishInboxList(wishInbox).includes(c)) {
                        const has = wishCfg && typeof wishCfg === 'object' && wishCfg.id;
                        wish_inbox = { round: has ? wishCfg.id : null, count: has ? (await kv.llen(`efb:wish:${wishCfg.id}:answers`)) || 0 : 0, live: wishOpen };
                    }
                }
            } catch (e) {}
        }
        const fw = filmWindow(feat), film_window = fw.on && features.startfilms ? { id: fw.id, title: fw.title, text: fw.text } : null;
        const live = ann && typeof ann === 'object' && ann.text && (!ann.expires || Date.parse(ann.expires) > Date.now());
        const hidden_aircraft = Array.isArray(hiddenAc) ? hiddenAc.filter(id => typeof id === 'string') : [];   // admin → Aircraft tab (5.29.0)
        const pref_runways = prefRwy && typeof prefRwy === 'object' && !Array.isArray(prefRwy) ? prefRwy : {};   // admin → Runways tab (5.32.0)
        const hidden_themes = [...new Set(themes.filter(id => typeof id === 'string' && id !== 'default'))];   // admin → Themes (5.42.0)
        return res.json({ hidden_tools: tools, hidden_themes, hidden_aircraft, pref_runways, features, feature_modes, film_window, news: newsConfig(feat), announcement: live ? { id: ann.id, text: ann.text, level: ann.level } : null, report_replies: replies, preset, wish, wish_inbox });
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

    // ── WISHING POND (user side) — answer or skip the live round, once per access code ──
    if (action === 'wish_answer') {
        const c = sanitizeCode(code);
        if (c.length < 4) return res.status(400).json({ error: 'Code required' });
        const [user, w] = await Promise.all([kv.get(`efb:users:${c}`), kv.get('efb:config:wish')]);
        if (!user || !user.active) return res.status(403).json({ error: 'Invalid code' });
        if (!wishLive(w) || String(body.id || '') !== String(w.id)) return res.status(410).json({ error: 'This wishing pond has closed' });
        if (!wishFor(w, c)) return res.status(403).json({ error: 'This wishing pond is not for you' });
        const skip = body.skip === true;
        const wishText = cleanText(body.wish, 1000, true), bug = cleanText(body.bug, 500, true);
        const mood = [1, 2, 3, 4, 5].includes(Number(body.mood)) ? Number(body.mood) : null;
        if (!skip && !wishText && !bug && !mood) return res.status(400).json({ error: 'Write a wish first, or skip' });
        const first = await kv.set(`efb:wish:${w.id}:u:${c}`, skip ? 'skip' : 'sent', { nx: true, ex: WISH_TTL });
        if (first !== 'OK') return res.status(409).json({ error: 'Already answered' });
        const p = kv.pipeline();
        if (skip) {
            p.incr(`efb:wish:${w.id}:skips`);
            p.expire(`efb:wish:${w.id}:skips`, WISH_TTL);
        } else {
            const anon = body.anon === true;
            const a = { at: new Date().toISOString(), mood, wish: wishText, bug, ...(anon ? { anon: true } : { code: c, name: user.name || '' }),
                        dev: reportDevice(req.headers['user-agent']), ver: cleanText(req.headers['x-app-version'], 20) };
            p.lpush(`efb:wish:${w.id}:answers`, JSON.stringify(a));
            p.ltrim(`efb:wish:${w.id}:answers`, 0, 999);
            p.expire(`efb:wish:${w.id}:answers`, WISH_TTL);
        }
        await p.exec();
        return res.json({ success: true });
    }

    // ── WISHES INBOX (user side) — an access code the owner allowed reads the current round, read only ──
    if (action === 'wish_inbox') {
        const c = sanitizeCode(code);
        if (c.length < 4) return res.status(400).json({ error: 'Code required' });
        const [user, list] = await Promise.all([kv.get(`efb:users:${c}`), kv.get('efb:config:wish_inbox')]);
        if (!user || !user.active || !wishInboxList(list).includes(c)) return res.status(403).json({ error: 'Not allowed' });
        return res.json(await wishStateOf(await kv.get('efb:config:wish')));
    }

    // ── Everything below requires admin password ──────────────────────────
    const adminIp = getAdminIp(req);
    if (await isAdminLockedOut(adminIp)) {
        return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
    }
    const who = await authAdmin(req.body);
    if (!who) {
        await recordAdminFailure(adminIp);
        return res.status(401).json({ error: 'Unauthorized' });
    }
    if (!adminMay(who, action)) return res.status(403).json({ error: 'Your admin account does not have permission for this' });
    if (ADMIN_LOGGED.has(action)) await adminLog(who, action, req.body);

    // ── WHOAMI — who is signed in and what they may do (the console shows only those tabs) ──
    if (action === 'whoami') {
        if (who.role === 'admin') { try { await kv.set(`efb:admins:seen:${who.key}`, Date.now()); } catch (e) { /* not critical */ } }
        return res.json({ role: who.role, name: who.name, perms: who.perms, all_perms: ADMIN_PERMS });
    }

    // ── ADMINS — owner only (adminMay): add, change, delete named admins; activity log ──
    if (action === 'admin_list') {
        const admins = await loadAdmins();
        const list = await Promise.all(Object.entries(admins).map(async ([k, a]) => adminPublic(a, await kv.get(`efb:admins:seen:${k}`).catch(() => null))));
        const raw = await kv.lrange('efb:admin:log', 0, 99).catch(() => []);
        const log = (Array.isArray(raw) ? raw : []).map(r => { try { return typeof r === 'string' ? JSON.parse(r) : r; } catch (e) { return null; } }).filter(Boolean);
        return res.json({ admins: list.sort((a, b) => a.name.localeCompare(b.name)), perms: ADMIN_PERMS, log });
    }
    if (action === 'admin_create' || action === 'admin_update' || action === 'admin_delete') {
        const b = req.body || {};
        const nm = typeof b.name === 'string' ? b.name.trim() : '';
        if (!ADMIN_NAME_RE.test(nm)) return res.status(400).json({ error: 'Name: 2–30 letters, digits, spaces, . _ -' });
        const k = adminKey(nm);
        const admins = await loadAdmins();
        const pw = b.new_password;
        if (pw != null && (typeof pw !== 'string' || pw.length < 12 || pw.length > 200)) return res.status(400).json({ error: 'Password: 12–200 characters' });
        let perms = null;
        if (b.perms != null) {
            if (!Array.isArray(b.perms) || b.perms.some(p => !ADMIN_PERMS.includes(p))) return res.status(400).json({ error: 'Unknown permission' });
            perms = [...new Set(b.perms)];
        }
        if (action === 'admin_create') {
            if (k === 'owner') return res.status(400).json({ error: '"owner" is reserved' });
            if (admins[k]) return res.status(409).json({ error: 'An admin with this name already exists' });
            if (Object.keys(admins).length >= ADMIN_MAX) return res.status(400).json({ error: `At most ${ADMIN_MAX} admins` });
            if (typeof pw !== 'string') return res.status(400).json({ error: 'Password: 12–200 characters' });
            const salt = crypto.randomBytes(16).toString('hex');
            admins[k] = { name: nm, salt, hash: await scryptHex(pw, salt), perms: perms || [], disabled: false, created: Date.now(), created_by: 'owner' };
        } else {
            if (!admins[k]) return res.status(404).json({ error: 'No admin with this name' });
            if (action === 'admin_delete') {
                delete admins[k];
                await kv.del(`efb:admins:seen:${k}`).catch(() => {});
            } else {
                if (perms) admins[k].perms = perms;
                if (typeof b.disabled === 'boolean') admins[k].disabled = b.disabled;
                if (typeof pw === 'string') { admins[k].salt = crypto.randomBytes(16).toString('hex'); admins[k].hash = await scryptHex(pw, admins[k].salt); }
            }
        }
        await kv.set('efb:admins', admins);
        return res.json({ success: true, admin: admins[k] ? adminPublic(admins[k]) : null });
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

    // ── SET_FEATURES — features in testing: { webcams: 'off' | 'testers' | 'all' } (5.54.3); ids not sent keep their mode ──
    if (action === 'set_features') {
        const f = body.features;
        if (!f || typeof f !== 'object' || Array.isArray(f) || !Object.keys(f).every(k => FEATURE_IDS.includes(k) && FEATURE_MODES.includes(f[k])))
            return res.status(400).json({ error: "features must map " + FEATURE_IDS.join(', ') + " to 'off', 'testers' or 'all'" });
        const raw = await kv.get('efb:config:features'), modes = { ...featureModes(raw), ...f };
        await kv.set('efb:config:features', { ...modes, ...featureExtras(raw) });
        return res.json({ success: true, feature_modes: modes });
    }

    // ── FILM_WINDOW / SET_FILM_WINDOW — the window in which users pick their startup film: { on, id, title, text } (5.69.0) ──
    if (action === 'film_window' || action === 'set_film_window') {
        const raw = await kv.get('efb:config:features');
        let w = filmWindow(raw);
        if (action === 'set_film_window') {
            if (typeof body.on !== 'boolean') return res.status(400).json({ error: 'on must be true or false' });
            w = { on: body.on, id: body.on && !w.on ? 'f' + Date.now().toString(36) : w.id, title: cleanText(body.title, 40), text: cleanText(body.text, 300, true) };
            await kv.set('efb:config:features', { ...featureModes(raw), ...featureExtras(raw), film_window: w });
        }
        return res.json({ success: true, film_window: w });
    }

    // ── SET_NEWS — tell users about new versions from this one on, or (from: null) not at all (5.70.0) ──
    if (action === 'set_news') {
        const from = body.from;
        if (from !== null && !(typeof from === 'string' && VERSION_RE.test(from))) return res.status(400).json({ error: "from must be a version such as '5.71.0', or null" });
        const raw = await kv.get('efb:config:features'), news = from ? { from } : null;
        await kv.set('efb:config:features', { ...featureModes(raw), ...featureExtras(raw), news });
        return res.json({ success: true, news });
    }

    // ── SET_HIDDEN_THEMES — app themes hidden from every user (5.42.0). 'default' can never be hidden. ──
    if (action === 'set_hidden_themes') {
        const list = body.hidden_themes;
        if (!Array.isArray(list) || list.length > 40 || !list.every(id => typeof id === 'string' && /^[a-z0-9_-]{1,30}$/.test(id))) return res.status(400).json({ error: 'hidden_themes must be a list of theme ids' });
        const ids = [...new Set(list)].filter(id => id !== 'default');
        await kv.set('efb:config:hidden_themes', ids);
        return res.json({ success: true, hidden_themes: ids });
    }

    // ── SET_PREF_RUNWAYS — preferred / calm-wind runway per airport from the AIP (5.32.0) ──
    // { ICAO: { rwy: '23L', note: 'AIP AD 2.20' } }; replaces the previous map. The app's "Likely runway" keeps this
    // runway while the tailwind is 5 kt or less and uses it in calm wind.
    if (action === 'set_pref_runways') {
        const map = body.pref_runways;
        if (!map || typeof map !== 'object' || Array.isArray(map)) return res.status(400).json({ error: 'pref_runways must be an object' });
        const out = {};
        const entries = Object.entries(map);
        if (entries.length > 500) return res.status(400).json({ error: 'At most 500 airports' });
        for (const [icao, v] of entries) {
            if (!/^[A-Z0-9]{4}$/.test(icao)) return res.status(400).json({ error: `Invalid ICAO: ${String(icao).slice(0, 8)}` });
            const rwy = v && typeof v.rwy === 'string' ? v.rwy.trim().toUpperCase() : '';
            if (!/^(0[1-9]|[12]\d|3[0-6])[LRC]?$/.test(rwy)) return res.status(400).json({ error: `Invalid runway for ${icao} (e.g. 05, 23L)` });
            const note = v.note == null ? '' : String(v.note).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
            out[icao] = note ? { rwy, note } : { rwy };
        }
        await kv.set('efb:config:pref_runways', out);
        return res.json({ success: true, pref_runways: out });
    }

    // ── AIRCRAFT FILES ON GITHUB (5.30.0) — add / delete commits; status = whether uploads are set up ──
    // Also checks the token itself: whether GitHub still accepts it and when it expires (5.31.0, for the renewal reminder).
    if (action === 'aircraft_status') {
        const conf = ghConf();
        let manual = null;
        try { manual = await kv.get('efb:config:aircraft_token_expires'); } catch (e) { manual = null; }
        const out = { configured: !!conf, branch: conf ? conf.branch : null, token_ok: null, token_error: null,
                      token_expires: null, token_expires_manual: typeof manual === 'string' ? manual : null };
        if (conf) {
            try {
                const r = await gh(conf, 'GET', '');
                out.token_ok = r.ok;
                if (r.status === 401) out.token_error = 'GitHub rejected the token: it has expired or was revoked';
                else if (!r.ok) out.token_error = `GitHub answered ${r.status}: check the token's repository access`;
                out.token_expires = parseGhExpiry(r.expires);
            } catch (e) {
                out.token_error = 'GitHub did not answer';
            }
        }
        return res.json(out);
    }
    // The date the admin typed in, for when GitHub doesn't report an expiry. '' or null clears it.
    if (action === 'set_token_expiry') {
        const date = req.body?.date;
        if (date === '' || date == null) { await kv.del('efb:config:aircraft_token_expires'); return res.json({ success: true, date: null }); }
        if (typeof date !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date + 'T00:00:00Z'))) {
            return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
        }
        await kv.set('efb:config:aircraft_token_expires', date);
        return res.json({ success: true, date });
    }
    if (action === 'aircraft_add' || action === 'aircraft_delete') {
        const conf = ghConf();
        if (!conf) return res.status(503).json({ error: 'Uploads are not set up: add AIRCRAFT_GITHUB_TOKEN in Vercel (see public/aircraft/README.md)' });
        try {
            if (action === 'aircraft_add') {
                const r = await aircraftAdd(conf, body);
                if (body.hidden === true) {
                    const cur = await kv.get('efb:config:hidden_aircraft');
                    await kv.set('efb:config:hidden_aircraft', [...new Set([...(Array.isArray(cur) ? cur : []), r.id])]);
                }
                return res.json({ success: true, ...r, branch: conf.branch });
            }
            const r = await aircraftDelete(conf, body.id);
            const cur = await kv.get('efb:config:hidden_aircraft');
            if (Array.isArray(cur) && cur.includes(r.id)) await kv.set('efb:config:hidden_aircraft', cur.filter(x => x !== r.id));
            return res.json({ success: true, ...r, branch: conf.branch });
        } catch (e) {
            if (e instanceof GhError) return res.status(e.status).json({ error: e.message });
            console.error('[Aircraft] GitHub error:', e && e.message);
            return res.status(502).json({ error: 'GitHub did not answer' });
        }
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

    // ── WISHING POND (admin side) — start a new round (everyone sees it once), close it, read the answers ──
    if (action === 'wish_start') {
        const note = cleanText(body.note, 200) || WISH_NOTE_DEFAULT;
        const d = Number(body.days);
        const days = Number.isFinite(d) && d > 0 ? Math.min(60, Math.round(d)) : 14;
        const w = { id: 'w' + Date.now().toString(36), note, open: true, at: new Date().toISOString(),
                    expires: new Date(Date.now() + days * 86400000).toISOString(), by: who.name || 'owner' };
        if (body.to !== undefined && body.to !== null) {   // chosen people: existing access codes only, up to 200
            if (!Array.isArray(body.to)) return res.status(400).json({ error: 'Pick people from the list' });
            const codes = [...new Set(body.to.map(sanitizeCode).filter(c => c.length >= 4))].slice(0, 200);
            if (!codes.length) return res.status(400).json({ error: 'Pick at least one person' });
            const users = await kv.mget(...codes.map(c => `efb:users:${c}`));
            const unknown = codes.filter((c, i) => !users[i]);
            if (unknown.length) return res.status(400).json({ error: 'Unknown access code: ' + unknown.slice(0, 5).join(', ') });
            w.to = codes;
            w.to_names = Object.fromEntries(codes.map((c, i) => [c, String(users[i].name || '').slice(0, 40)]));
        }
        await kv.set('efb:config:wish', w);
        return res.json({ success: true, wish: w });
    }
    // Reply to one named answer: it becomes an 'idea' report in that user's My reports (badge + toast on their next launch).
    // Replying again edits the same report. Status: seen (Noted) | planned | fixed (Done) | wontfix (Not now).
    if (action === 'wish_reply') {
        const w = await kv.get('efb:config:wish');
        if (!w || typeof w !== 'object' || !w.id) return res.status(404).json({ error: 'No wishing pond round' });
        const key = String(body.key || '').replace(/[^a-f0-9]/g, '').slice(0, 16);
        const status = ['seen', 'planned', 'fixed', 'wontfix'].includes(body.status) ? body.status : null;
        const reply = cleanText(body.reply, 500, true);
        if (!status) return res.status(400).json({ error: 'Pick a status' });
        const a = key ? wishParse(await kv.lrange(`efb:wish:${w.id}:answers`, 0, 999)).find(x => wishAnswerKey(x) === key) : null;
        if (!a) return res.status(404).json({ error: 'Wish not found (anonymous wishes cannot be replied to)' });
        const user = await kv.get(`efb:users:${a.code}`);
        if (!user) return res.status(404).json({ error: 'That access code no longer exists' });
        const rkey = `efb:wish:${w.id}:r:${key}`;
        const prev = await kv.get(rkey);
        let report = prev && prev.report ? await kv.get(`efb:reports:${prev.report}`) : null;
        const p = kv.pipeline();
        let newReply = false;
        if (report) {
            newReply = !!reply && reply !== (report.reply || '') && report.user_read !== false;
            if (reply !== (report.reply || '')) { report.reply = reply || null; report.replied_at = reply ? new Date().toISOString() : null; report.user_read = !reply; }
            report.status = status;
        } else {
            const msg = cleanText([a.wish, a.bug ? 'Bugs me: ' + a.bug : ''].filter(Boolean).join('\n\n'), 1000, true) || '(a face only, no text)';
            report = { id: Date.now().toString(36) + crypto.randomBytes(3).toString('hex'), code: a.code, name: user.name || a.name || '', at: a.at, cat: 'idea', msg,
                       ctx: { screen: 'Wishing pond', ver: a.ver || '', dev: a.dev || '' }, status, reply: reply || null, replied_at: reply ? new Date().toISOString() : null, user_read: !reply };
            newReply = !!reply;
            p.lpush('efb:reports:index', report.id);
            p.ltrim('efb:reports:index', 0, 999);
            p.lpush(`efb:reports:user:${a.code}`, report.id);
            p.ltrim(`efb:reports:user:${a.code}`, 0, 49);
            p.expire(`efb:reports:user:${a.code}`, REPORT_TTL);
        }
        p.set(`efb:reports:${report.id}`, report, { ex: REPORT_TTL });
        if (newReply) { p.incr(`efb:reports:unread:${a.code}`); p.expire(`efb:reports:unread:${a.code}`, REPORT_TTL); }
        const rec = { report: report.id, status, reply: reply || '', at: new Date().toISOString() };
        p.set(rkey, rec, { ex: WISH_TTL });
        await p.exec();
        return res.json({ success: true, reply: { status, text: rec.reply, at: rec.at }, report_id: report.id });
    }
    // Owner only (not in ACTION_PERM): which access codes may read wishes in the app.
    if (action === 'set_wish_inbox') {
        if (!Array.isArray(body.codes)) return res.status(400).json({ error: 'codes must be a list' });
        const codes = [...new Set(body.codes.map(sanitizeCode).filter(c => c.length >= 4))];
        if (codes.length > WISH_INBOX_MAX) return res.status(400).json({ error: `At most ${WISH_INBOX_MAX} codes` });
        if (codes.length) {
            const users = await kv.mget(...codes.map(c => `efb:users:${c}`));
            const unknown = codes.filter((c, i) => !users[i]);
            if (unknown.length) return res.status(400).json({ error: 'Unknown access code: ' + unknown.join(', ') });
        }
        await kv.set('efb:config:wish_inbox', codes);
        return res.json({ success: true, inbox: codes });
    }
    if (action === 'wish_stop' || action === 'wish_state') {
        let w = await kv.get('efb:config:wish');
        if (action === 'wish_stop' && w && typeof w === 'object' && w.id && w.open) {
            w = { ...w, open: false, closed: new Date().toISOString() };
            await kv.set('efb:config:wish', w);   // the round is kept so its answers can still be read
        }
        const out = await wishStateOf(w);
        out.inbox = wishInboxList(await kv.get('efb:config:wish_inbox'));
        return res.json(out);
    }

    // ── MAINTENANCE — switch maintenance mode on/off (api/status.js reads it; MAINTENANCE_MODE env still works) ──
    if (action === 'set_maintenance') {
        const on = body.on === true;
        const message = String(body.message || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
        await kv.set('efb:config:maintenance', { on, message, at: new Date().toISOString() });
        return res.json({ success: true, maintenance: { on, message } });
    }

    // ── CONTROL_STATE — announcement, maintenance and update pop-up as the console shows them ──
    if (action === 'control_state') {
        const [ann, mnt, hidden, hiddenTh, feat] = await Promise.all([kv.get('efb:config:announcement'), kv.get('efb:config:maintenance'), kv.get('efb:config:hidden_tools'), kv.get('efb:config:hidden_themes'), kv.get('efb:config:features')]);
        const liveAnn = ann && typeof ann === 'object' && ann.text && (!ann.expires || Date.parse(ann.expires) > Date.now()) ? ann : null;
        return res.json({ announcement: liveAnn, maintenance: { on: !!(mnt && mnt.on), message: (mnt && mnt.message) || '', env: process.env.MAINTENANCE_MODE === 'true' }, news: newsConfig(feat),
                          hidden_tools: Array.isArray(hidden) ? hidden : [],
                          hidden_themes: Array.isArray(hiddenTh) ? hiddenTh.filter(id => typeof id === 'string' && id !== 'default') : [] });
    }

    // ── REPORTS (admin side) ──────────────────────────────────────────────
    if (action === 'report_list') {
        const ids = await kv.lrange('efb:reports:index', 0, 499);
        const list = ids && ids.length ? (await kv.mget(...ids.map(i => `efb:reports:${i}`))).filter(Boolean) : [];
        const counts = { all: list.length, new: 0, seen: 0, planned: 0, fixed: 0, wontfix: 0 };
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
            hidden_themes: Array.isArray(user.hidden_themes) ? user.hidden_themes.filter(id => typeof id === 'string' && id !== 'default') : [],
            features: Array.isArray(user.features) ? user.features.filter(id => FEATURE_IDS.includes(id)) : [],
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
        if (name !== undefined) {
            const nm = (name || '').toString().slice(0, 40);
            if (!nm.trim()) return res.status(400).json({ error: 'Name required' });
            updates.name = nm;
        }
        if (body.hidden_tools !== undefined) {
            const t = body.hidden_tools;
            if (!Array.isArray(t) || t.length > 40 || !t.every(x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x))) return res.status(400).json({ error: 'hidden_tools must be a list of tool ids' });
            updates.hidden_tools = [...new Set(t)];
        }
        if (body.hidden_themes !== undefined) {
            const t = body.hidden_themes;
            if (!Array.isArray(t) || t.length > 40 || !t.every(x => typeof x === 'string' && /^[a-z0-9_-]{1,30}$/.test(x))) return res.status(400).json({ error: 'hidden_themes must be a list of theme ids' });
            updates.hidden_themes = [...new Set(t)].filter(id => id !== 'default');
        }
        if (body.features !== undefined) {   // features this user tests (5.54.3)
            const t = body.features;
            if (!Array.isArray(t) || !t.every(x => FEATURE_IDS.includes(x))) return res.status(400).json({ error: 'features must be a list of: ' + FEATURE_IDS.join(', ') });
            updates.features = [...new Set(t)];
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
            const [pr, gTh, cfg] = await Promise.all([kv.get(pkey), kv.get('efb:config:hidden_themes'), kv.get('efb:config:features')]);
            // Themes this user can't use (everyone's + their own), so the console doesn't offer them as the preset theme (5.42.1).
            const hidden_themes = [...new Set([...(Array.isArray(gTh) ? gTh : []), ...(Array.isArray(user.hidden_themes) ? user.hidden_themes : [])])]
                .filter(id => typeof id === 'string' && id !== 'default');
            // features = what this user gets now, so the console can say that a startup film waits until the feature is on (5.67.0)
            return res.json({ preset: pr && typeof pr === 'object' ? pr : null, hidden_themes, features: featuresFor(featureModes(cfg), user) });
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
