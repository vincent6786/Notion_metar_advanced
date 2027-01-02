import { Redis } from '@upstash/redis';
import { dbCounted } from './api-stats.js';
import { gunzipSync } from 'node:zlib';

const kv = dbCounted(new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
}));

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

const ALLOWED_TYPES = ['station', 'metar', 'taf', 'notam', 'near', 'search', 'metar_batch', 'hazards', 'metar_area', 'taf_history', 'pireps', 'tfrs', 'dash'];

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

// Per-user daily counters (fire and forget). field: calls | cached | avwx | awc | blocked
// Awaited before responding: Vercel may freeze the function once the response
// is sent, so fire-and-forget increments could be lost (under-counting).
// Kept 91 days: the admin console shows each user's last 30 / 90 days.
const HISTORY_TTL = 91 * 86400;
async function countUsage(code, ...fields) {
    const key = normaliseCode(code);
    if (key.length < 4) return;
    const date = getTodayKey();
    try {
        // One pipeline of INCRs; the TTL is set only when a counter is new (or every 100th
        // count, which repairs a key whose EXPIRE was lost). Was INCR+EXPIRE per field.
        const keys = fields.map(f => `efb:users:${key}:${f}:${date}`);
        const p = kv.pipeline();
        keys.forEach(k => p.incr(k));
        await expireNew(await p.exec(), keys, HISTORY_TTL);
    } catch (e) { console.error('[Usage] count failed:', e.message); }
}
// The same counters for one request that stands for several calls: { calls: 3, awc: 3 }
async function countUsageBy(code, amounts) {
    const key = normaliseCode(code), fields = Object.keys(amounts).filter(f => amounts[f] > 0);
    if (key.length < 4 || !fields.length) return;
    const date = getTodayKey();
    try {
        const keys = fields.map(f => `efb:users:${key}:${f}:${date}`), p = kv.pipeline();
        fields.forEach((f, i) => p.incrby(keys[i], amounts[f]));
        const r = (await p.exec()) || [];
        await expireNew(r.map((v, i) => Number(v) === amounts[fields[i]] ? 1 : v), keys, HISTORY_TTL);
    } catch (e) { console.error('[Usage] count failed:', e.message); }
}
// After a pipeline of INCR/HINCRBY: set the TTL on the keys whose count just started
// (value 1), plus every 100th count as a repair. Usually costs nothing.
async function expireNew(results, keys, ttl) {
    const due = [...new Set(keys.filter((k, i) => { const n = Number(results && results[i]); return n === 1 || n % 100 === 0; }))];
    if (!due.length) return;
    const p = kv.pipeline();
    due.forEach(k => p.expire(k, ttl));
    await p.exec();
}

// ── Activity for the admin console (one pipeline = one Redis round trip per request) ──
//   efb:users:<C>:seen            {at, ver, dev, mode}   last request: app version, device, home-screen app or browser
//   efb:users:<C>:hrs:<day>       hash HH → requests     time of day (UTC)
//   efb:users:<C>:live:<day>      hash HH → live calls   hours that used the hourly limit (peak vs limit)
//   efb:users:<C>:icao:<YYYY-MM>  hash ICAO → requests   airports looked up
function deviceOf(ua) {
    ua = String(ua || '');
    const v = (re) => { const m = ua.match(re); return m ? m.slice(1).filter(Boolean).join('.') : ''; };
    if (/iPad/.test(ua)) return 'iPad' + (v(/OS (\d+)_(\d+)/) ? ' · iPadOS ' + v(/OS (\d+)_(\d+)/) : '');
    if (/iPhone|iPod/.test(ua)) return 'iPhone' + (v(/OS (\d+)_(\d+)/) ? ' · iOS ' + v(/OS (\d+)_(\d+)/) : '');
    if (/Android/.test(ua)) return 'Android' + (v(/Android (\d+)/) ? ' ' + v(/Android (\d+)/) : '');
    if (/Macintosh/.test(ua)) return 'Mac or iPad (desktop mode)';
    if (/Windows/.test(ua)) return 'Windows';
    if (/Linux/.test(ua)) return 'Linux';
    return ua ? 'Other' : 'Unknown';
}
async function trackActivity(req, code, stations) {
    const key = normaliseCode(code);
    if (key.length < 4) return;
    try {
        const d = new Date(), day = getTodayKey(), hh = String(d.getUTCHours()).padStart(2, '0'), month = day.slice(0, 7);
        const h = req.headers || {};
        const ver = String(h['x-app-version'] || '').replace(/[^0-9A-Za-z.\-]/g, '').slice(0, 16) || null;
        const mode = h['x-app-mode'] === 'app' ? 'app' : h['x-app-mode'] === 'browser' ? 'browser' : null;
        const p = kv.pipeline();
        p.set(`efb:users:${key}:seen`, { at: d.toISOString(), ver, dev: deviceOf(h['user-agent']), mode }, { ex: HISTORY_TTL });
        const hrsKey = `efb:users:${key}:hrs:${day}`, icaoKey = `efb:users:${key}:icao:${month}`;
        p.hincrby(hrsKey, hh, 1);
        const icaos = [...new Set((stations || []).map(x => String(x).toUpperCase()).filter(x => /^[A-Z0-9]{4}$/.test(x)))].slice(0, 40);
        icaos.forEach(i => p.hincrby(icaoKey, i, 1));
        // TTLs only when a field is new (see expireNew), not on every request
        const r = (await p.exec()) || [];
        await expireNew(r.slice(1, 2), [hrsKey], HISTORY_TTL);
        if (icaos.length) await expireNew(r.slice(2), icaos.map(() => icaoKey), 100 * 86400);
    } catch (e) { console.error('[Usage] activity failed:', e.message); }
}

// ── Hourly Rate Limiting ──────────────────────────────────────────────────
// Per access code (the real budget for a user; limit = user.hourly_limit or the
// default). A validated user is not subject to the per-IP backstop, so people
// sharing a network don't block each other. Requests without a valid user
// still get the IP backstop.
async function checkRateLimit(accessCode, ip, user, n = 1) {   // n: live calls this request stands for (type=dash)
    const hourKey = getHourKey();
    try {
        const code = normaliseCode(accessCode);
        const validUser = !!(user && user.active && !user._failOpen);
        const hl = user && Number(user.hourly_limit);
        const userLimit = (Number.isInteger(hl) && hl > 0) ? hl : ACCESS_HOURLY_LIMIT;
        if (code.length >= 4) {
            const userKey = `efb:ratelimit:user:${code}:${hourKey}`;
            const userCount = n > 1 ? await kv.incrby(userKey, n) : await kv.incr(userKey);
            if (userCount === n) await kv.expire(userKey, 7200); // 2h TTL
            // Same count kept 91 days per hour of the day: the admin console compares each day's busiest hour with the limit
            const liveKey = `efb:users:${code}:live:${hourKey.slice(0, 10)}`;
            const live = await kv.hincrby(liveKey, hourKey.slice(11, 13), n);
            await expireNew([live === n ? 1 : live], [liveKey], HISTORY_TTL);
            if (userCount > userLimit) {
                return { allowed: false, by: 'user', count: userCount, limit: userLimit };
            }
        }
        if (validUser) return { allowed: true, by: 'user', limit: userLimit };
        const ipKey = `efb:ratelimit:ip:${ip}:${hourKey}`;
        const ipCount = n > 1 ? await kv.incrby(ipKey, n) : await kv.incr(ipKey);
        if (ipCount === n) await kv.expire(ipKey, 7200);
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
let _evUsedUp = {};   // "no key left" is noted once a minute by each server, not for every airport somebody asks for
async function logApiEvent(type, keyIndex, station, ms, detail) {
    if (type === 'exhausted') { if (Date.now() - _evUsedUp[detail] < 60000) return; _evUsedUp[detail] = Date.now(); }
    try {
        const event = JSON.stringify({
            ts:      Date.now(),
            type,                                              // timeout|error|slow|rotation|exhausted
            key:     keyIndex != null ? `#${keyIndex + 1}` : null,
            station: station || null,
            ms:      ms != null ? Math.round(ms) : null,
            detail:  detail || null
        });
        const len = await kv.lpush('efb:api_events', event);
        if (len > 220) await kv.ltrim('efb:api_events', 0, 199);   // keep the last 200; cut now and then, not every time
        await kv.expire('efb:api_events', 172800);            // 48 h TTL
    } catch (e) { console.warn('[logApiEvent] Redis write failed:', e.message); }
}

// ── AVWX Key Management ───────────────────────────────────────────────────
// Key bookkeeping lives in Redis. A Redis error must not fail a weather request
// (or make a good AVWX answer look like a key failure): it degrades to "usage unknown = 0".
async function getKeyUsage(keyIndex) {
    try {
        const today = getTodayKey();
        const count = await kv.get(`avwx:usage:${today}:key${keyIndex + 1}`);
        return count ? parseInt(count, 10) : 0;
    } catch (e) { console.warn('[AVWX] usage read failed:', e.message); return 0; }
}

async function incrementKeyUsage(keyIndex) {
    try {
        const today = getTodayKey();
        const keyUsageKey = `avwx:usage:${today}:key${keyIndex + 1}`;
        const used = Number(await kv.incr(keyUsageKey)) || 0;
        await expireNew([used], [keyUsageKey], 172800);
        return used;   // the key's usage after this call
    } catch (e) { console.warn('[AVWX] usage write failed:', e.message); }
}
// Bench a key for the rest of the day (quota hit, or revoked/invalid key).
async function benchKey(keyIndex) {
    try { await kv.set(`avwx:usage:${getTodayKey()}:key${keyIndex + 1}`, DAILY_LIMIT, { ex: 172800 }); }
    catch (e) { console.warn('[AVWX] bench write failed:', e.message); }
}

let _nextKey = Math.floor(Math.random() * 9);   // the keys take turns; each server starts somewhere, so they wear down evenly
async function selectBestKey() {
    const today = getTodayKey(), start = _nextKey % API_KEYS.length;
    _nextKey = start + 1;
    // One MGET for every key's usage (was one GET each)
    let usages = [];
    try { usages = await kv.mget(...API_KEYS.map((_, i) => `avwx:usage:${today}:key${i + 1}`)); }
    catch (e) { console.warn('[AVWX] usage read failed:', e.message); }
    for (let offset = 0; offset < API_KEYS.length; offset++) {
        const i = (start + offset) % API_KEYS.length;
        if ((parseInt(usages && usages[i], 10) || 0) < DAILY_LIMIT) { _nextKey = i + 1; return i; }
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
        const elapsed = Date.now() - t0;

        // An airport without a TAF (or a station that sends nothing at the moment): AVWX has answered, so no other key is tried and nothing goes into the event log
        if (response.status === 204 || (/\/api\/taf\//.test(url) && (response.status === 400 || response.status === 404))) {
            clearTimeout(tId);
            await incrementKeyUsage(keyIndex);   // it was a call like any other
            const none = new Error('No report for this airport');
            none.status = 404;
            throw none;
        }
        if (!response.ok) {
            clearTimeout(tId);
            const status = response.status;
            console.error(`[AVWX] Key #${keyIndex + 1} failed with status ${status}`);
            if (status === 429 || status === 401 || status === 403) await benchKey(keyIndex);   // quota hit or revoked key: skip it today
            await logApiEvent('error', keyIndex, station, elapsed, `HTTP ${status}`);
            const httpErr = new Error(`HTTP ${status}`);
            httpErr.status = status;
            throw httpErr;
        }

        // Read the body inside the timeout: a stalled body used to hang until the function timeout.
        let data;
        try { data = await response.json(); }
        catch (e) { if (e.name === 'AbortError') throw e; const bad = new Error('AVWX returned invalid JSON'); bad.status = 502; throw bad; }
        finally { clearTimeout(tId); }
        if (elapsed > 4000) {
            await logApiEvent('slow', keyIndex, station, elapsed, null);
        }
        return data;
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

const ROTATION_DEADLINE_MS = 8000;   // overall budget across all key attempts of one request
const ROTATION_MAX_TRIES   = 3;

async function fetchWithRotation(url, station) {
    const startedAt = Date.now();
    let tries = 1;
    let keyIndex = await selectBestKey();
    if (keyIndex === -1) {
        await logApiEvent('exhausted', null, station, null, 'all keys at daily limit');
        const exErr = new Error("All API keys exhausted for today");
        exErr.exhausted = true;
        throw exErr;
    }
    try {
        const data  = await fetchWithKey(keyIndex, url, station);
        const usage = (await incrementKeyUsage(keyIndex)) || await getKeyUsage(keyIndex);
        return data;
    } catch (err) {
        if (isClientError(err)) throw err;
        console.log(`[AVWX] Key #${keyIndex + 1} failed, trying fallback...`);
        for (let i = 0; i < API_KEYS.length; i++) {
            if (i === keyIndex) continue;
            if (tries >= ROTATION_MAX_TRIES || Date.now() - startedAt >= ROTATION_DEADLINE_MS) break;
            const usage = await getKeyUsage(i);
            if (usage >= DAILY_LIMIT) continue;
            tries++;
            try {
                await logApiEvent('rotation', keyIndex, station, null, `fell back to key #${i + 1}`);
                const data     = await fetchWithKey(i, url, station);
                const newUsage = (await incrementKeyUsage(i)) || await getKeyUsage(i);
                return data;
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


// ── AWC (aviationweather.gov) data source ─────────────────────────────────
// Users whose access-code record has data_source: 'awc' get METAR / TAF /
// station data from AWC (free, keyless), converted below to the same JSON
// shape AVWX returns so the frontend works unchanged. Any AWC failure or empty
// result falls back to the AVWX path.
const AWC_BASE = 'https://aviationweather.gov/api/data';
const AWC_UA = 'METAR-GO/5.7.23 (+https://metar-advanced.vercel.app)';
const AWC_TIMEOUT_MS = 8000;
// AWC allows 100 requests/min before blocking; stay well under it across all users.
const AWC_MINUTE_LIMIT = parseInt(process.env.AWC_MINUTE_LIMIT || '80', 10);
// What is nice to have (trend chart: obs-history.js, magnetic variation) has a small share of its own, so it never takes the place of a METAR.
const AWC_SIDE_LIMIT = 15;
const AWC_CACHE_TTL = { metar: 120, taf: 300, station: 604800 };
const AWC_TYPES = ['metar', 'taf', 'station'];
const AWC_BATCH_MAX = 40;
const AWC_PATH = { metar: 'metar', taf: 'taf', station: 'airport' };

const _num = v => {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))) return Number(v);
    return null;
};
const _pad = (n, w) => String(Math.abs(Math.round(n))).padStart(w, '0');
const _iso = sec => (typeof sec === 'number' && isFinite(sec)) ? new Date(sec * 1000).toISOString() : null;
const _ddhhmm = iso => {
    const d = iso ? new Date(iso) : null;
    return d && !isNaN(d) ? `${_pad(d.getUTCDate(), 2)}${_pad(d.getUTCHours(), 2)}${_pad(d.getUTCMinutes(), 2)}Z` : null;
};
const _ddhh = iso => {
    const d = iso ? new Date(iso) : null;
    return d && !isNaN(d) ? `${_pad(d.getUTCDate(), 2)}${_pad(d.getUTCHours(), 2)}` : null;
};
const _tempRepr = t => (t < 0 ? 'M' : '') + _pad(t, 2);

const AWC_UNITS = { altimeter: 'hPa', altitude: 'ft', temperature: 'C', visibility: 'sm', wind_speed: 'kt' };
const _CLOUD_COVER = { FEW: 'FEW', SCT: 'SCT', BKN: 'BKN', OVC: 'OVC', OVX: 'VV', VV: 'VV' };

// AWC cloud list -> AVWX clouds ([{type, altitude (hundreds of ft), repr}]). CLR/SKC/NSC drop out.
function _awcClouds(list, vertVis) {
    const out = [];
    for (const c of Array.isArray(list) ? list : []) {
        const type = _CLOUD_COVER[String(c && c.cover || '').toUpperCase()];
        const base = _num(c && c.base);
        if (!type || base == null) continue;
        const alt = Math.round(base / 100);
        const layer = { type, altitude: alt, modifier: c.type || null, repr: `${type}${_pad(alt, 3)}${c.type || ''}` };
        out.push(layer);
    }
    const vv = _num(vertVis);
    if (vv != null && !out.some(l => l.type === 'VV')) out.push({ type: 'VV', altitude: vv, modifier: null, repr: `VV${_pad(vv, 3)}` });
    return out;
}

function _awcWx(str) {
    return String(str || '').split(/\s+/).filter(Boolean).map(w => ({ repr: w, value: w }));
}

function _ceilingFt(clouds) {
    const l = (clouds || []).filter(c => ['BKN', 'OVC', 'VV'].includes(c.type) && c.altitude != null).map(c => c.altitude * 100);
    return l.length ? Math.min(...l) : null;
}

// FAA categories. visSM / ceilFt may be null (= not limiting).
export function awcFlightRules(visSM, ceilFt) {
    const v = visSM == null ? 99 : visSM, c = ceilFt == null ? 99999 : ceilFt;
    if (v < 1 || c < 500) return 'LIFR';
    if (v < 3 || c < 1000) return 'IFR';
    if (v <= 5 || c <= 3000) return 'MVFR';
    return 'VFR';
}

// visib: number (SM) or "10+"/"6+" (more than N SM).
function _awcVis(v) {
    if (typeof v === 'string' && /\+$/.test(v.trim())) {
        const n = _num(v.trim().slice(0, -1));
        if (n == null) return null;
        return n <= 6 ? 10 : n;   // "6+" = 9999 / P6SM: above every threshold, display as P6SM
    }
    return _num(v);
}

function _awcWind(wdir, wspd, wgst) {
    let dir = null;
    if (typeof wdir === 'string' && wdir.toUpperCase() === 'VRB') dir = { value: null, repr: 'VRB' };
    else { const d = _num(wdir); if (d != null) dir = { value: d, repr: _pad(d, 3) }; }
    const s = _num(wspd), g = _num(wgst);
    return {
        wind_direction: dir,
        wind_speed: s != null ? { value: s, repr: _pad(s, 2) } : null,
        wind_gust: g != null ? { value: g, repr: _pad(g, 2) } : null,
    };
}

export function awcMetarToAvwx(o) {
    if (!o || typeof o !== 'object') return null;
    const raw = String(o.rawOb || '').replace(/^\s*METAR\s+/, '').trim();
    const dt = _iso(_num(o.obsTime)) || (o.reportTime ? new Date(o.reportTime).toISOString() : null);
    const clouds = _awcClouds(o.clouds, o.vertVis);
    let vis = _awcVis(o.visib), visUnit = 'sm';
    // Match AVWX: take visibility and altimeter units from the report itself, so a
    // metric METAR (e.g. RCTP '7000') stays in metres and a US one keeps inHg.
    const rv = _rawVisAltim(raw);
    if (rv.visM != null) { vis = rv.visM; visUnit = 'm'; }
    const w = _awcWind(o.wdir, o.wspd, o.wgst);
    const vr = /\s(\d{3})V(\d{3})(\s|$)/.exec(raw);
    const t = _num(o.temp), d = _num(o.dewp), q = _num(o.altim);
    const fltCat = String(o.fltCat || '').toUpperCase();
    const rmk = raw.indexOf(' RMK ');
    return {
        station: o.icaoId || null,
        raw,
        sanitized: raw,
        time: { repr: _ddhhmm(dt), dt },
        remarks: rmk >= 0 ? raw.slice(rmk + 5) : '',
        ...w,
        wind_variable_direction: vr ? [{ value: +vr[1], repr: vr[1] }, { value: +vr[2], repr: vr[2] }] : [],
        visibility: vis != null ? { value: vis, repr: String(vis), spoken: String(vis) } : null,
        altimeter: rv.altInHg != null ? { value: rv.altInHg, repr: rv.altRepr }
                 : rv.altHpa != null ? { value: rv.altHpa, repr: rv.altRepr }
                 : q != null ? { value: Math.round(q), repr: `Q${Math.round(q)}` } : null,
        temperature: t != null ? { value: t, repr: _tempRepr(t) } : null,
        dewpoint: d != null ? { value: d, repr: _tempRepr(d) } : null,
        clouds,
        wx_codes: _awcWx(o.wxString),
        flight_rules: ['VFR', 'MVFR', 'IFR', 'LIFR'].includes(fltCat) ? fltCat
            : awcFlightRules(visUnit === 'm' ? vis / 1609.34 : vis, _ceilingFt(clouds)),
        units: { ...AWC_UNITS, visibility: visUnit, altimeter: rv.altInHg != null ? 'inHg' : 'hPa' },
    };
}

// Visibility (metres) and altimeter group straight from the raw METAR body.
// Returns {visM, altInHg, altHpa, altRepr}; nulls when the group isn't there.
function _rawVisAltim(raw) {
    const body = String(raw || '').split(' RMK ')[0];
    const toks = body.split(/\s+/);
    const out = { visM: null, altInHg: null, altHpa: null, altRepr: null };
    const wi = toks.findIndex(t => /^(\d{3}|VRB)\d{2,3}(G\d{2,3})?(KT|MPS|KMH)$/.test(t));
    for (let i = wi >= 0 ? wi + 1 : 0; i < toks.length; i++) {
        const t = toks[i];
        if (/^\d{3}V\d{3}$/.test(t)) continue;                // variable wind direction
        if (t === 'CAVOK') { out.visM = 9999; break; }
        const m = /^(\d{4})(NDV)?$/.exec(t);
        if (m) { out.visM = parseInt(m[1], 10); }
        break;                                               // visibility is the group right after wind
    }
    const a = /\bA(\d{4})\b/.exec(body), qq = /\bQ(\d{3,4})\b/.exec(body);
    if (a) { out.altInHg = parseInt(a[1], 10) / 100; out.altRepr = 'A' + a[1]; }
    else if (qq) { out.altHpa = parseInt(qq[1], 10); out.altRepr = 'Q' + qq[1]; }
    return out;
}

export function awcTafToAvwx(o) {
    if (!o || typeof o !== 'object') return null;
    const raw = String(o.rawTAF || '').replace(/^\s*TAF\s+(?=(AMD|COR)\s|[A-Z0-9]{4}\s)/, '').trim();
    const fcsts = Array.isArray(o.fcsts) ? o.fcsts : [];
    const issue = o.issueTime ? new Date(o.issueTime).toISOString() : null;
    const validTo = _num(o.validTimeTo);
    // Initial period: AWC ends it at the end of the TAF; AVWX-style = until the next FM/BECMG.
    const nextBase = i => {
        let best = null;
        for (let j = i + 1; j < fcsts.length; j++) {
            const ch = fcsts[j].fcstChange;
            const tf = _num(fcsts[j].timeFrom);
            if ((ch === 'FM' || ch === 'BECMG') && tf != null && tf > _num(fcsts[i].timeFrom) && (best == null || tf < best)) best = tf;
        }
        return best;
    };
    // Each group's own words, as AVWX gives them (5.71.0): the text cut where a group begins, when that gives as many groups as AWC lists.
    // They tell INTER from TEMPO (AWC calls both TEMPO) and CAVOK / NSC / NSW from an element that is simply left out.
    const cut = raw.split(/\sRMK\s/)[0].replace(/\b(PROB\d\d)\s+(TEMPO|INTER)\b/g, '$1_$2').split(/\s+(?=FM\d{6}\b|BECMG\b|TEMPO\b|INTER\b|PROB\d\d)/);
    const own = i => cut.length === fcsts.length ? cut[i].replace('_', ' ') : '';
    const bases = [];   // initial, FM and BECMG groups in the order of the text: what holds from when
    const forecast = fcsts.map((f, i) => {
        const ch = f.fcstChange == null ? null : String(f.fcstChange).toUpperCase();
        const type = (ch == null || ch === 'FM') ? 'FROM' : /^(PROB\d\d )?INTER\b/.test(own(i)) ? 'INTER' : ch;
        const isTemp = type === 'TEMPO' || type === 'PROB' || type === 'INTER';
        let to = _num(f.timeTo);
        if (ch == null) { const nb = nextBase(i); if (nb != null) to = nb; }
        const startIso = _iso(_num(f.timeFrom)), endIso = _iso(to);
        // Vertical visibility comes in feet in a forecast (VV002 → 200) but in hundreds of feet in a METAR (VV002 → 2); seen in 11 real TAFs and
        // 6 real METARs. Read as hundreds it made a ceiling of 20,000 ft out of 200 ft (fixed in 5.71.0).
        const vv = _num(f.vertVis), clouds = _awcClouds(f.clouds, vv != null && vv >= 100 ? vv / 100 : vv);
        const vis = _awcVis(f.visib);
        const w = _awcWind(f.wdir, f.wspd, f.wgst);
        const p = _num(f.probability);
        // Missing elements inherit from the base (FROM/BECMG) state that holds when the group begins, as in a TAF. Australian forecasts name
        // every FM / BECMG first and the TEMPO / INTER groups after them. "No clouds" (CAVOK, NSC, SKC ...) is said, not missing: it ends a ceiling.
        const base = (isTemp && bases.filter(b => b.from <= _num(f.timeFrom)).pop()) || bases[bases.length - 1] || { vis: null, ceil: null };
        const noCloud = (Array.isArray(f.clouds) ? f.clouds : []).some(c => /^(CAVOK|NSC|SKC|CLR|NCD)$/i.test(String(c && c.cover || '')));
        const st = {
            vis: vis != null ? vis : base.vis,
            ceil: (clouds.length || noCloud || type === 'FROM') ? _ceilingFt(clouds) : base.ceil,
        };
        if (!isTemp) bases.push({ from: _num(f.timeFrom), ...st });
        return {
            raw: own(i),
            type,
            start_time: { repr: _ddhh(startIso), dt: startIso },
            end_time: { repr: _ddhh(endIso), dt: endIso },
            probability: p != null ? { value: p, repr: `PROB${_pad(p, 2)}` } : null,
            ...w,
            visibility: vis != null ? { value: vis, repr: String(vis), spoken: String(vis) } : null,
            clouds,
            wx_codes: _awcWx(f.wxString),
            flight_rules: awcFlightRules(st.vis, st.ceil),
        };
    });
    const from = _iso(_num(o.validTimeFrom)), toIso = _iso(validTo);
    return {
        station: o.icaoId || null,
        raw,
        sanitized: raw,
        time: { repr: _ddhhmm(issue), dt: issue },
        start_time: { repr: _ddhh(from), dt: from },
        end_time: { repr: _ddhh(toIso), dt: toIso },
        remarks: o.remarks || '',
        forecast,
        units: { ...AWC_UNITS },
    };
}

const _SURFACE = { A: 'asphalt', H: 'hard', C: 'concrete', T: 'turf', G: 'gravel', D: 'dirt', S: 'sand', W: 'water', U: 'unknown' };
const _RWY_ID = /^(\d{1,2}[LRCW]?)\/(\d{1,2}[LRCW]?)$/i;

// '13E' -> 13, '4W' -> -4, '--' / missing -> null (east positive, as the app expects)
function _magdec(m) {
    const x = /^\s*(\d+(?:\.\d+)?)\s*([EW])\s*$/i.exec(String(m == null ? '' : m));
    if (!x) return null;
    return (x[2].toUpperCase() === 'W' ? -1 : 1) * Number(x[1]);
}

export function awcAirportToAvwx(o) {
    if (!o || typeof o !== 'object') return null;
    const name = String(o.name || '').trim();
    const city = name.split('/')[0].trim().toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
    const elev = _num(o.elev);
    const runways = [];
    for (const r of Array.isArray(o.runways) ? o.runways : []) {
        const m = _RWY_ID.exec(String(r && r.id || '').trim());
        if (!m) continue;   // helipads, water lanes etc. have no numbered ends
        const dim = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i.exec(String(r.dimension || ''));
        const al = _num(r.alignment);
        const b1 = al == null ? null : ((al % 360) + 360) % 360;
        const b2 = b1 == null ? null : (b1 + 180) % 360;
        runways.push({
            ident1: m[1].toUpperCase(), ident2: m[2].toUpperCase(),
            length_ft: dim ? Number(dim[1]) : null, width_ft: dim ? Number(dim[2]) : null,
            surface: _SURFACE[String(r.surface || '').toUpperCase()] || r.surface || null,
            bearing1: b1, bearing2: b2, true_heading1: b1, true_heading2: b2,
        });
    }
    return {
        icao: o.icaoId || null,
        iata: o.iataId || null,
        name,
        city: city || null,
        country: o.country || null,
        state: o.state || null,
        latitude: _num(o.lat),
        longitude: _num(o.lon),
        elevation_m: elev,
        elevation_ft: elev == null ? null : Math.round(elev * 3.28084),
        magnetic_variation: _magdec(o.magdec),
        runways,
    };
}

const AWC_CONVERT = { metar: awcMetarToAvwx, taf: awcTafToAvwx, station: awcAirportToAvwx };

// Global (all users) per-minute budget for AWC calls; false -> use AVWX instead.
let _awcAlone = { min: '', main: 0, side: 0 };   // without the database each server counts its own calls
export async function awcBudgetOk(calls = 1, side = false) {
    if (Date.now() < _awcRefusedUntil) return false;
    const d = new Date(), limit = side ? AWC_SIDE_LIMIT : AWC_MINUTE_LIMIT;
    const min = `${getTodayKey()}:${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}`;
    const key = `efb:awc:rl:${min}${side ? ':side' : ''}`;
    try {
        const n = calls > 1 ? await kv.incrby(key, calls) : await kv.incr(key);
        if (n === calls) await kv.expire(key, 180);
        return n <= limit;
    } catch (e) {
        if (_awcAlone.min !== min) _awcAlone = { min, main: 0, side: 0 };
        return (_awcAlone[side ? 'side' : 'main'] += calls) <= limit;
    }
}
// The AWC refuses (429 = too many requests, 403 = blocked): it is left alone for five minutes. It does not answer or has a fault: for a minute it is not
// asked for reports, because AVWX has those too; map layers and past reports have no other source and may still ask. Kept in this server's memory: it costs no
// database command, and every server finds out for itself with one call.
let _awcRefusedUntil = 0, _awcSilentUntil = 0;
export function awcPause(why) { if (why === 'refused') _awcRefusedUntil = Date.now() + 300000; else _awcSilentUntil = Date.now() + 60000; }
const awcReportsOk = async (calls, side) => Date.now() >= _awcSilentUntil && awcBudgetOk(calls, side);

// Fetch from AWC. Returns the JSON array ([] for 204 / empty); throws on any error.
async function awcFetch(type, ids, ms = AWC_TIMEOUT_MS) {
    const url = `${AWC_BASE}/${AWC_PATH[type]}?ids=${ids.join(',')}&format=json`;
    const ctrl = new AbortController();
    const tId = setTimeout(() => ctrl.abort(), ms);
    try {
        const r = await fetch(url, { headers: { 'User-Agent': AWC_UA, 'Accept': 'application/json' }, signal: ctrl.signal });
        if (r.status === 204) return [];
        if (r.status === 429 || r.status === 403) awcPause('refused');
        if (!r.ok) throw new Error(`AWC HTTP ${r.status}`);
        const text = await r.text();
        if (!text || !text.trim()) return [];
        const data = JSON.parse(text);
        return Array.isArray(data) ? data : [];
    } catch (err) {
        if (!/^AWC HTTP 4/.test(err.message)) awcPause('silent');   // no answer, or a fault of its own
        throw err.name === 'AbortError' ? new Error('AWC request timed out') : err;
    } finally { clearTimeout(tId); }
}

// ── Dashboard map layers (5.25.0) ─────────────────────────────────────────
//   type=hazards     SIGMETs (worldwide, /sigmet) + G-AIRMETs (US, /gairmet; freezing-level lines left out),
//                    simplified, expired ones dropped. One shared cache entry for everyone.
//   type=metar_area  station=LAT_LON,… (south-west corners of 4°×4° tiles): every METAR station in each tile as
//                    [icao, lat, lon, flight category, obsTime, raw METAR, name]. Shared per tile.
// Both: 5-minute cache; each upstream call uses the global AWC per-minute budget; no hourly user limit (no AVWX cost).
const AREA_MAX_TILES = 16;
const MAP_CACHE_TTL = 300;
// ── TAF track record (5.26.0) ─────────────────────────────────────────────
//   type=taf_history station=ICAO: the TAFs in force over the last 7 days and the METARs over the same time,
//   so the app can score forecast vs observed. AWC has no "TAFs issued between" query, so the server asks
//   "latest TAF issued at or before G" (time=issue&date=G) on a 3-hour grid G and de-duplicates by issue
//   time. An amendment that was replaced within 3 hours can be missed. Each grid answer never changes once
//   G is over an hour old, so it is cached for 9 days and shared by everyone; at most TT_MAX_FETCH new
//   grid points are fetched per request (newest first) and the app asks again while `complete` is false.
const TT_STEP_MS = 3 * 3600e3;
const TT_POINTS = 59;              // 59 × 3 h = 7 days + 6 h (a TAF in force 7 days ago was issued up to ~6 h before)
const TT_MAX_FETCH = 12;
const TT_GRID_TTL = 9 * 86400;
const TT_RECENT_TTL = 600;
const TT_METAR_TTL = 1200;
function _ttVal(o) { return o && o.value != null ? { value: o.value } : null; }
function _ttTaf(o) {
    const t = awcTafToAvwx(o);
    if (!t || !t.time.dt || !Array.isArray(t.forecast)) return null;
    return {
        issue: t.time.dt, from: t.start_time.dt, to: t.end_time.dt, raw: t.raw,
        forecast: t.forecast.map(p => ({
            type: p.type, start_time: { dt: p.start_time.dt }, end_time: { dt: p.end_time.dt },
            probability: _ttVal(p.probability), wind_direction: _ttVal(p.wind_direction),
            wind_speed: _ttVal(p.wind_speed), wind_gust: _ttVal(p.wind_gust), visibility: _ttVal(p.visibility),
            clouds: (p.clouds || []).map(c => ({ type: c.type, altitude: c.altitude })),
        })),
    };
}
// METAR list -> [obsTime ms, ceiling ft|null, visibility SM|null, wind dir|null, speed kt|null, gust kt|null, raw]
function _ttMetars(arr) {
    return (Array.isArray(arr) ? arr : []).map(o => {
        const t = _num(o.obsTime);
        if (t == null) return null;
        const w = _awcWind(o.wdir, o.wspd, o.wgst);
        return [t * 1000, _ceilingFt(_awcClouds(o.clouds, o.vertVis)), _awcVis(o.visib),
            w.wind_direction ? w.wind_direction.value : null, w.wind_speed ? w.wind_speed.value : null,
            w.wind_gust ? w.wind_gust.value : null, String(o.rawOb || '')];
    }).filter(Boolean).sort((a, b) => a[0] - b[0]);
}
async function handleTafHistory(res, icao, usageCode) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Wx-Source', 'awc');
    const now = Date.now();
    const g0 = Math.floor(now / TT_STEP_MS) * TT_STEP_MS;
    // Grid newest first; 'now' catches a TAF issued since the last grid time.
    const grid = [now, ...Array.from({ length: TT_POINTS }, (_, k) => g0 - k * TT_STEP_MS)];
    const gkey = (g, i) => i === 0 ? `efb:awc:tafh:${icao}:now` : `efb:awc:tafh:${icao}:${g}`;
    const mkey = `efb:awc:tafh:${icao}:metar`;
    const keys = [mkey, ...grid.map(gkey)];
    let cached = [];
    try { cached = (await kv.mget(...keys)) || []; } catch (e) { cached = []; }
    let metars = Array.isArray(cached[0]) ? cached[0] : null;
    const vals = grid.map((g, i) => cached[i + 1] != null ? cached[i + 1] : undefined);
    let live = 0, busy = false;
    const jobs = [];
    if (!metars) {
        if (await awcBudgetOk()) jobs.push((async () => {
            try {
                metars = _ttMetars(await awcGet(`metar?ids=${icao}&hours=168&format=json`)); live++;
                try { await kv.set(mkey, metars, { ex: TT_METAR_TTL }); } catch (e) { /* cache optional */ }
            } catch (e) { console.warn('[AWC tafh metar]', icao, e.message); }
        })());
        else busy = true;
    }
    let fetches = 0;
    for (let i = 0; i < grid.length; i++) {
        if (vals[i] !== undefined) continue;
        if (fetches >= TT_MAX_FETCH) break;
        if (!(await awcBudgetOk())) { busy = true; break; }
        fetches++;
        jobs.push((async () => {
            const date = new Date(grid[i]).toISOString().replace(/\.\d{3}Z$/, 'Z');
            try {
                const arr = await awcGet(`taf?ids=${icao}&format=json&time=issue&date=${date}`);
                const list = (Array.isArray(arr) ? arr : []).map(_ttTaf).filter(t => t && Date.parse(t.issue) <= grid[i] + 60e3)
                    .sort((a, b) => Date.parse(b.issue) - Date.parse(a.issue));
                vals[i] = list[0] || 'none'; live++;
                const ttl = i === 0 || now - grid[i] < 3600e3 ? TT_RECENT_TTL : TT_GRID_TTL;
                try { await kv.set(gkey(grid[i], i), vals[i], { ex: ttl }); } catch (e) { /* cache optional */ }
            } catch (e) { console.warn('[AWC tafh]', icao, date, e.message); }
        })());
    }
    await Promise.all(jobs);
    const seen = new Map();
    for (const v of vals) if (v && typeof v === 'object' && v.issue && !seen.has(v.issue)) seen.set(v.issue, v);
    const missing = vals.filter(v => v === undefined).length + (metars ? 0 : 1);
    await countUsage(usageCode, 'calls', live ? 'awc' : 'cached');
    return res.status(200).json({
        icao, at: now, units: { ...AWC_UNITS },
        from: grid[grid.length - 1] + 6 * 3600e3,
        metars: metars || [],
        tafs: [...seen.values()].sort((a, b) => Date.parse(a.issue) - Date.parse(b.issue)),
        complete: missing === 0, missing, retry: busy ? 60 : 2,
    });
}
async function awcGet(path) {
    const ctrl = new AbortController();
    const tId = setTimeout(() => ctrl.abort(), AWC_TIMEOUT_MS);
    try {
        const r = await fetch(`${AWC_BASE}/${path}`, { headers: { 'User-Agent': AWC_UA, 'Accept': 'application/json' }, signal: ctrl.signal });
        if (r.status === 429 || r.status === 403) awcPause('refused');
        if (r.status === 204) return null;
        if (!r.ok) throw new Error(`AWC HTTP ${r.status}`);
        const text = await r.text();
        return text && text.trim() ? JSON.parse(text) : null;
    } catch (err) {
        throw err && err.name === 'AbortError' ? new Error('AWC request timed out') : err;
    } finally { clearTimeout(tId); }
}
const _r2 = c => Array.isArray(c) ? c.map(_r2) : Math.round(c * 100) / 100;
function _mapGeom(g) { return g && (g.type === 'Polygon' || g.type === 'MultiPolygon') ? { type: g.type, coordinates: _r2(g.coordinates) } : null; }
function simplifyHazards(sig, gai, now) {
    const out = [];
    for (const f of (sig && sig.features) || []) {
        const p = f.properties || {}, g = _mapGeom(f.geometry);
        if (!g || Date.parse(p.validTimeTo) < now) continue;
        out.push({ k: 'sigmet', h: p.hazard || '', q: p.qualifier || '', obs: p.sigmetType || '', fir: p.firName || p.firId || p.icaoId || '', icao: p.icaoId || '',
            id: p.seriesId || '', from: p.validTimeFrom || null, to: p.validTimeTo || null, top: p.top ?? null, base: p.base ?? null,
            dir: p.dir || '', spd: p.spd || '', chng: p.chng || '', raw: String(p.rawSigmet || '').slice(0, 1500), g });
    }
    for (const f of (gai && gai.features) || []) {
        const p = f.properties || {}, g = _mapGeom(f.geometry);
        if (!g || /FZLVL/.test(p.hazard || '')) continue;
        out.push({ k: 'gairmet', p: p.product || '', h: p.hazard || '', sev: p.severity || '', top: p.top ?? null, base: p.base ?? null,
            fzl: p.fzlbase != null ? [p.fzlbase, p.fzltop] : null, valid: p.validTime || null, due: p.dueTo || '',
            iss: p.issueTime || null, fc: p.forecast ?? null, tag: p.tag || '', g });
    }
    return out;
}
function simplifyArea(arr) {
    const best = new Map();
    for (const x of Array.isArray(arr) ? arr : []) {
        const id = String(x && x.icaoId || '').toUpperCase(), la = Number(x && x.lat), lo = Number(x && x.lon);
        if (!/^[A-Z0-9]{3,4}$/.test(id) || !isFinite(la) || !isFinite(lo)) continue;
        const prev = best.get(id);
        if (!prev || (Number(x.obsTime) || 0) > prev[4]) best.set(id, [id, Math.round(la * 1e3) / 1e3, Math.round(lo * 1e3) / 1e3, x.fltCat || '', Number(x.obsTime) || 0, String(x.rawOb || '').slice(0, 300), String(x.name || '').slice(0, 60)]);
    }
    return [...best.values()];
}
async function handleAwcMap(res, type, station, usageCode) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Wx-Source', 'awc');
    if (type === 'hazards') {
        const key = 'efb:awc:hazards';
        let hit = null;
        try { hit = await kv.get(key); } catch (e) { /* cache optional */ }
        if (hit && typeof hit === 'object' && Array.isArray(hit.items)) { await countUsage(usageCode, 'calls', 'cached'); return res.status(200).json(hit); }
        if (!(await awcBudgetOk()) || !(await awcBudgetOk())) return res.status(503).json({ error: 'Busy, try again in a minute', retry: 60 });
        try {
            const [sig, gai] = await Promise.all([awcGet('sigmet?format=geojson'), awcGet('gairmet?format=geojson').catch(() => null)]);
            const data = { at: Date.now(), items: simplifyHazards(sig, gai, Date.now()) };
            try { await kv.set(key, data, { ex: MAP_CACHE_TTL }); } catch (e) { /* cache optional */ }
            await countUsage(usageCode, 'calls', 'awc');
            return res.status(200).json(data);
        } catch (e) {
            console.error('[AWC hazards]', e.message);
            return res.status(502).json({ error: 'Hazards unavailable' });
        }
    }
    // metar_area
    const tiles = station.split(',');
    const keys = tiles.map(t => `efb:awc:area:${t}`);
    let cached = [];
    try { cached = (await kv.mget(...keys)) || []; } catch (e) { cached = []; }
    const out = {}, pending = [], miss = [];
    let live = 0;
    for (let i = 0; i < tiles.length; i++) {
        if (Array.isArray(cached[i])) out[tiles[i]] = cached[i];
        else if (await awcBudgetOk()) miss.push(i);
        else pending.push(tiles[i]);
    }
    // Missing tiles in parallel (one AWC call each, already counted against the budget above)
    await Promise.all(miss.map(async i => {
        const [la, lo] = tiles[i].split('_').map(Number);
        try {
            const list = simplifyArea(await awcGet(`metar?bbox=${la},${lo},${la + 4},${lo + 4}&format=json`));
            out[tiles[i]] = list; live++;
            try { await kv.set(keys[i], list, { ex: MAP_CACHE_TTL }); } catch (e) { /* cache optional */ }
        } catch (e) { console.warn('[AWC area]', tiles[i], e.message); pending.push(tiles[i]); }
    }));
    await countUsage(usageCode, 'calls', live ? 'awc' : 'cached');
    return res.status(200).json({ at: Date.now(), tiles: out, pending });
}

// ── PIREPs (5.65.0) ───────────────────────────────────────────────────────
//   type=pireps: AWC's bulk file of all current aircraft reports (gzipped CSV, updated each minute), so one
//   download serves every user and every map view. AIREPs (airliner cruise reports, mostly oceanic) are left
//   out. 5-minute shared cache; counts against the global AWC per-minute budget.
const PIREP_URL = 'https://aviationweather.gov/data/cache/aircraftreports.cache.csv.gz';
const PIREP_MAX_BYTES = 95000;     // cached answer stays under 100 KB: the oldest routine reports go first

// CSV rows with quoted fields ("" = a quote; commas and new lines allowed inside quotes).
function _csvRows(text) {
    const rows = [];
    let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
            if (c !== '"') f += c;
            else if (text[i + 1] === '"') { f += '"'; i++; }
            else q = false;
        } else if (c === '"') q = true;
        else if (c === ',') { row.push(f); f = ''; }
        else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
        else if (c !== '\r') f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    return rows;
}
// Drop null / '' members; undefined when nothing is left.
function _compact(o) {
    const out = Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ''));
    return Object.keys(out).length ? out : undefined;
}
// The file repeats column names (two sky, two turbulence, two icing groups), so columns are read by index:
// 1 time, 2 mid point assumed, 6 no level, 7 bad location, 8 aircraft, 9 lat, 10 lon, 11 altitude ft MSL,
// 12+15 sky (cover, base, top), 18+23 turbulence (type, intensity, base, top, frequency),
// 28+32 icing (type, intensity, base, top), 36 visibility, 37 weather, 38 temp, 39-40 wind, 42 type, 43 raw.
export function parsePireps(text) {
    const rows = _csvRows(text);
    const h = rows.findIndex(r => r[0] === 'receipt_time');
    if (h < 0 || rows[h][42] !== 'report_type' || rows[h][43] !== 'raw_text') throw new Error('unexpected PIREP file format');
    const items = [];
    for (const r of rows.slice(h + 1)) {
        if (r[42] !== 'PIREP' && r[42] !== 'Urgent PIREP') continue;
        const t = Date.parse(r[1]), la = _num(r[9]), lo = _num(r[10]);
        if (r[7] === 'TRUE' || !isFinite(t) || la == null || lo == null || Math.abs(la) > 90 || Math.abs(lo) > 180) continue;
        const raw = String(r[43] || '').slice(0, 300);
        let alt = r[6] === 'TRUE' ? null : _num(r[11]);
        if (alt === 0 && !/\/FL\s*0+\b/.test(raw)) alt = null;   // FL unknown / during climb or descent comes as 0
        const groups = (starts, make) => { const l = starts.map(make).filter(Boolean); return l.length ? l : null; };
        const item = _compact({
            t, la: Math.round(la * 1e4) / 1e4, lo: Math.round(lo * 1e4) / 1e4,
            ac: String(r[8] || '').slice(0, 10), u: r[42] === 'Urgent PIREP' || null,
            tb: groups([18, 23], i => (r[i] || r[i + 1]) ? _compact({ ty: r[i], i: r[i + 1], b: _num(r[i + 2]), tp: _num(r[i + 3]), f: r[i + 4] }) : null),
            ic: groups([28, 32], i => (r[i] || r[i + 1]) ? _compact({ ty: r[i], i: r[i + 1], b: _num(r[i + 2]), tp: _num(r[i + 3]) }) : null),
            sky: groups([12, 15], i => r[i] ? _compact({ c: r[i], b: _num(r[i + 1]), tp: _num(r[i + 2]) }) : null),
            vis: _num(r[36]), wx: r[37], tc: _num(r[38]), wd: _num(r[39]), ws: _num(r[40]),
            mpa: r[2] === 'TRUE' || null, raw,
        });
        item.alt = alt;
        items.push(item);
    }
    items.sort((a, b) => b.t - a.t);
    // Over the size limit: keep every urgent report, then the newest routine ones
    let size = 0;
    const keep = new Set();
    for (const x of [...items.filter(x => x.u), ...items.filter(x => !x.u)]) {
        size += JSON.stringify(x).length + 1;
        if (size > PIREP_MAX_BYTES) break;
        keep.add(x);
    }
    return items.filter(x => keep.has(x));
}
async function handlePireps(res, usageCode) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Wx-Source', 'awc');
    const key = 'efb:awc:pireps';
    let hit = null;
    try { hit = await kv.get(key); } catch (e) { /* cache optional */ }
    if (hit && typeof hit === 'object' && Array.isArray(hit.items)) { await countUsage(usageCode, 'calls', 'cached'); return res.status(200).json(hit); }
    if (!(await awcBudgetOk())) return res.status(503).json({ error: 'Busy, try again in a minute', retry: 60 });
    const ctrl = new AbortController();
    const tId = setTimeout(() => ctrl.abort(), AWC_TIMEOUT_MS);
    try {
        const r = await fetch(PIREP_URL, { headers: { 'User-Agent': AWC_UA }, signal: ctrl.signal });
        if (!r.ok) throw new Error(`AWC HTTP ${r.status}`);
        let body = Buffer.from(await r.arrayBuffer());
        if (body[0] === 0x1f && body[1] === 0x8b) body = gunzipSync(body, { maxOutputLength: 8e6 });   // a gzip file, not Content-Encoding
        const data = { at: Date.now(), items: parsePireps(body.toString('utf8')) };
        try { await kv.set(key, data, { ex: MAP_CACHE_TTL }); } catch (e) { /* cache optional */ }
        await countUsage(usageCode, 'calls', 'awc');
        return res.status(200).json(data);
    } catch (e) {
        console.error('[AWC pireps]', e.message);
        return res.status(502).json({ error: 'PIREPs unavailable' });
    } finally { clearTimeout(tId); }
}

// ── TFRs (5.65.0) ─────────────────────────────────────────────────────────
//   type=tfrs: US temporary flight restrictions from the FAA TFR site (the endpoints its own web app uses):
//   the list, then one XNOTAM XML per TFR for times, altitudes and shape. The assembled answer is shared for
//   10 minutes, each parsed detail for 6 hours. A refresh only fetches details not cached yet, at most
//   TFR_CONCURRENCY at a time, and starts none after TFR_BUDGET_MS: what is missing is reported as `partial`
//   and the answer is then kept 1 minute only, so the next call fills in. NOTAM times are UTC.
const TFR_BASE = 'https://tfr.faa.gov';
const TFR_LIST_TTL = 600;
const TFR_PARTIAL_TTL = 60;
const TFR_DETAIL_TTL = 6 * 3600;
const TFR_TIMEOUT_MS = 6000;
const TFR_BUDGET_MS = 7000;
const TFR_CONCURRENCY = 6;
const TFR_LOCK_TTL = 15;           // one refresh at a time (many users opening the map at once)
const TFR_ID = /^\d\/\d{3,5}$/;

const _xmlText = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
const _xml = (s, tag) => { const m = new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(s); return m ? _xmlText(m[1]) : ''; };
const _xmlBlocks = (s, tag) => [...s.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => m[1]);
const _utc = s => { const t = Date.parse(s ? s + 'Z' : ''); return isFinite(t) ? t : null; };
// "39.30098401N" / "121.4375W" -> signed degrees, 4 decimals
function _tfrDeg(s) {
    const m = /^(\d+(?:\.\d+)?)([NSEW])$/.exec(s);
    return m ? Math.round(Number(m[1]) * ('SW'.includes(m[2]) ? -1e4 : 1e4)) / 1e4 : null;
}
function _tfrPoint(avx) {
    const lat = _tfrDeg(_xml(avx, 'geoLat')), lon = _tfrDeg(_xml(avx, 'geoLong'));
    return lat != null && lon != null ? [lat, lon] : null;
}
// Level: v number, u 'FT' | 'FL', ref 'ALT' (MSL) | 'HEI' (AGL)
function _tfrLevel(a, which) {
    const v = _num(_xml(a, `valDistVer${which}`));
    return v == null ? null : { v, u: _xml(a, `uomDistVer${which}`), ref: _xml(a, `codeDistVer${which}`) };
}
const _levelFt = l => l.u === 'FL' ? l.v * 100 : l.v;
const _pick = (list, fn) => list.filter(Boolean).reduce((a, b) => (!a || fn(b, a)) ? b : a, null);
function _tfrShapes(group) {
    const out = [];
    for (const block of _xmlBlocks(group, 'abdMergedArea')) {
        const poly = _xmlBlocks(block, 'Avx').map(_tfrPoint).filter((p, i, a) => p && !(i && a[i - 1] && p[0] === a[i - 1][0] && p[1] === a[i - 1][1]));
        if (poly.length >= 3) out.push({ poly });
    }
    if (out.length) return out;
    for (const avx of _xmlBlocks(group, 'Avx')) {   // no merged outline: a plain circle
        const c = _tfrPoint(avx), r = _num(_xml(avx, 'valRadiusArc'));
        const nm = { NM: 1, KM: 1 / 1.852, M: 1 / 1852, FT: 1 / 6076.12 }[_xml(avx, 'uomRadiusArc')];
        if (_xml(avx, 'codeType') === 'CIR' && c && r > 0 && nm) out.push({ c, r_nm: Math.round(r * nm * 100) / 100 });
    }
    return out;
}
export function parseTfrDetail(xml) {
    if (!/<Not>/.test(xml)) throw new Error('not a TFR document');
    const head = xml.split('<TfrNot>')[0];
    const areas = [], levels = [];
    let sched = false;
    for (const g of _xmlBlocks(xml, 'TFRAreaGroup')) {
        const a = _xmlBlocks(g, 'aseTFRArea')[0] || '';
        const times = tag => [...a.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'g'))].map(m => _utc(m[1])).filter(t => t != null);
        const from = times('dateEffective'), to = times('dateExpire');
        const s = _xml(a, 'isScheduledTfrArea') === 'TRUE' || _xml(a, 'isTimeSeparate') === 'TRUE';
        const info = { name: _xml(a, 'txtName'), lo: _tfrLevel(a, 'Lower'), hi: _tfrLevel(a, 'Upper'),
            from: from.length ? Math.min(...from) : null, to: to.length ? Math.max(...to) : null, sched: s };
        sched = sched || s;
        levels.push(info);
        for (const shape of _tfrShapes(g)) areas.push({ ...shape, ...info });
    }
    return {
        city: _xml(head, 'txtNameCity'), state: _xml(head, 'txtNameUSState'), fac: _xml(head, 'codeFacility'),
        from: _utc(_xml(head, 'dateEffective')), to: _utc(_xml(head, 'dateExpire')), tz: _xml(head, 'codeTimeZone'),
        lo: _pick(levels.map(x => x.lo), (a, b) => _levelFt(a) < _levelFt(b)),
        hi: _pick(levels.map(x => x.hi), (a, b) => _levelFt(a) > _levelFt(b)),
        sched, areas,
    };
}
async function _tfrFetch(path, timeoutMs) {
    const ctrl = new AbortController();
    const tId = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const r = await fetch(`${TFR_BASE}/${path}`, { headers: { 'User-Agent': AWC_UA }, signal: ctrl.signal });
        if (!r.ok) throw new Error(`FAA HTTP ${r.status}`);
        return await r.text();
    } catch (err) {
        throw err && err.name === 'AbortError' ? new Error('FAA request timed out') : err;
    } finally { clearTimeout(tId); }
}
async function handleTfrs(res, usageCode) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Wx-Source', 'faa');
    const key = 'efb:faa:tfrs';
    let hit = null;
    try { hit = await kv.get(key); } catch (e) { /* cache optional */ }
    if (hit && typeof hit === 'object' && Array.isArray(hit.items)) { await countUsage(usageCode, 'calls', 'cached'); return res.status(200).json(hit); }
    try {
        if (!(await kv.set(`${key}:lock`, 1, { nx: true, ex: TFR_LOCK_TTL }))) return res.status(503).json({ error: 'Busy, try again in a minute', retry: 60 });
    } catch (e) { /* lock optional */ }
    try {
        const start = Date.now();
        const list = JSON.parse(await _tfrFetch('tfrapi/exportTfrList', TFR_TIMEOUT_MS));
        if (!Array.isArray(list)) throw new Error('unexpected TFR list');
        const seen = new Set();
        const rows = list.filter(x => x && TFR_ID.test(x.notam_id) && !seen.has(x.notam_id) && seen.add(x.notam_id));
        const ids = rows.map(x => x.notam_id.replace('/', '_'));
        let details = [];
        try { if (ids.length) details = (await kv.mget(...ids.map(id => `efb:faa:tfr:${id}`))) || []; } catch (e) { details = []; }
        const queue = ids.map((id, i) => i).filter(i => !details[i]);
        const worker = async () => {
            while (queue.length && Date.now() - start < TFR_BUDGET_MS) {
                const i = queue.shift();
                try {
                    const left = TFR_BUDGET_MS + 1500 - (Date.now() - start);   // the last ones may not overrun far
                    details[i] = parseTfrDetail(await _tfrFetch(`download/detail_${ids[i]}.xml`, Math.min(TFR_TIMEOUT_MS, left)));
                    try { await kv.set(`efb:faa:tfr:${ids[i]}`, details[i], { ex: TFR_DETAIL_TTL }); } catch (e) { /* cache optional */ }
                } catch (e) { console.warn('[FAA tfr]', ids[i], e.message); }
            }
        };
        await Promise.all(Array.from({ length: TFR_CONCURRENCY }, worker));
        let partial = 0;
        const items = rows.map((x, i) => {
            const d = details[i] && typeof details[i] === 'object' ? details[i] : null;
            if (!d) partial++;
            const desc = String(x.description || '').slice(0, 200);
            return {
                id: x.notam_id, type: String(x.type || ''), name: (d && d.city) || desc.split(',')[0], city: (d && d.city) || '',
                state: String(x.state || ''), fac: String(x.facility || ''), from: d ? d.from : null, to: d ? d.to : null, tz: d ? d.tz : '',
                lo: d ? d.lo : null, hi: d ? d.hi : null, sched: !!(d && d.sched), areas: d ? d.areas : [], desc,
            };
        });
        const data = { at: Date.now(), items, ...(partial ? { partial } : {}) };
        try { await kv.set(key, data, { ex: partial ? TFR_PARTIAL_TTL : TFR_LIST_TTL }); } catch (e) { /* cache optional */ }
        await countUsage(usageCode, 'calls', 'awc');   // counted as a free (non-AVWX) live call, like the AWC layers
        return res.status(200).json(data);
    } catch (e) {
        console.error('[FAA tfrs]', e.message);
        return res.status(502).json({ error: 'TFRs unavailable' });
    }
}

// The station's record; for METAR/TAF lists the newest one (obsTime / issueTime), whatever order AWC returns.
function _awcPick(arr, icao) {
    const t = x => Number(x.obsTime) || Date.parse(x.issueTime || x.reportTime || '') / 1000 || 0;
    let best = null;
    for (const x of arr) if (x && String(x.icaoId || '').toUpperCase() === icao && (!best || t(x) > t(best))) best = x;
    return best;
}


// AVWX station data has no magnetic variation. It comes from AWC's airport records (keyless; the value is cached 7 days per
// airport, 'none' when AWC has none), with one call for all the airports of a request: { ICAO: degrees, east + | null }.
// An airport that is missing in the answer could not be asked now.
async function magVars(icaos) {
    const out = {}, key = i => `efb:awc:magdec:${i}`;
    if (!icaos.length) return out;
    let hits = [];
    try { hits = (await kv.mget(...icaos.map(key))) || []; } catch (e) { /* cache optional */ }
    const ask = icaos.filter((i, k) => { if (hits[k] == null) return true; const v = Number(hits[k]); out[i] = isFinite(v) ? v : null; return false; });
    if (!ask.length || !(await awcReportsOk(1, true))) return out;
    try {
        const arr = await awcFetch('station', ask, DASH_AWC_MS);
        await Promise.all(ask.map(async i => {
            const rec = _awcPick(arr, i); out[i] = rec ? _magdec(rec.magdec) : null;
            try { await kv.set(key(i), out[i] == null ? 'none' : out[i], { ex: 604800 }); } catch (e) { /* cache optional */ }
        }));
    } catch (e) { console.warn('[MagVar]', e.message); }   // AWC unreachable: a later request asks again
    return out;
}
// Sets magnetic_variation to a number (east +) or null, so clients can tell it was checked. known: what magVars() has already found
async function addMagVar(data, station, known) {
    if (!data || typeof data !== 'object' || data.error || data.magnetic_variation != null || !/^[A-Z0-9]{4}$/.test(station)) return data;
    const mv = (known || await magVars([station]))[station];
    return mv === undefined ? data : { ...data, magnetic_variation: mv };
}

// Serve one METAR / TAF / station from AWC. Returns {done:true} once a response
// was sent; {done:false, rl} to let the AVWX path continue (rl = the rate-limit
// result if it was already counted, so it is not charged twice).
async function serveAwc(res, type, station, usageCode, accessCode, clientIp, user, counted = false) {   // counted: this request is already in the hourly limit
    const cacheKey = `efb:awc:${type}:${station}`;
    try {
        const hit = await kv.get(cacheKey);
        if (hit && typeof hit === 'object') {
            await countUsage(usageCode, 'calls', 'cached');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Wx-Cache', 'HIT');
            res.setHeader('X-Wx-Source', 'awc');
            res.status(200).json(hit);
            return { done: true };
        }
    } catch (e) { console.error('[AwcCache] read failed:', e.message); }

    const rl = counted ? { allowed: true } : await checkRateLimit(accessCode, clientIp, user);
    if (!rl.allowed) {
        await countUsage(usageCode, 'blocked');
        console.warn(`[RateLimit] Blocked by ${rl.by}: count ${rl.count} > limit ${rl.limit}`);
        res.status(429).json({ error: `Rate limit exceeded (${rl.by}). Try again in an hour.`, limit: rl.limit, by: rl.by });
        return { done: true };
    }
    if (!(await awcReportsOk())) { console.warn('[AWC] per-minute budget used or left alone, using AVWX'); return { done: false, rl }; }

    const t0 = Date.now();
    try {
        const arr = await awcFetch(type, [station]);
        const rec = _awcPick(arr, station);
        const data = rec ? AWC_CONVERT[type](rec) : null;
        if (!data) { console.warn(`[AWC] No ${type} for ${station}, falling back to AVWX`); return { done: false, rl, none: true }; }
        await countUsage(usageCode, 'calls', 'awc');
        try { await kv.set(cacheKey, data, { ex: AWC_CACHE_TTL[type] }); }
        catch (e) { console.error('[AwcCache] write failed:', e.message); }
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Wx-Cache', 'MISS');
        res.setHeader('X-Wx-Source', 'awc');
        res.status(200).json(data);
        return { done: true };
    } catch (e) {
        console.error(`[AWC] ${type} ${station} failed, falling back to AVWX:`, e.message);
        await logApiEvent('error', null, station, Date.now() - t0, `AWC ${type}: ${e.message}`);
        return { done: false, rl };
    }
}

// Dashboard: METARs for up to 40 stations in one request / one hourly-limit unit.
async function handleAwcBatch(req, res, icaos, usageCode, accessCode, clientIp, user) {
    const keys = icaos.map(c => `efb:awc:metar:${c}`);
    const out = {};
    let cached = [];
    try { cached = await kv.mget(...keys); } catch (e) { console.error('[AwcCache] mget failed:', e.message); }
    const misses = [];
    icaos.forEach((c, i) => {
        const hit = Array.isArray(cached) ? cached[i] : null;
        if (hit && typeof hit === 'object') out[c] = hit; else { out[c] = null; misses.push(c); }
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Wx-Source', 'awc');
    if (misses.length === 0) {
        await countUsage(usageCode, 'calls', 'cached');
        res.setHeader('X-Wx-Cache', 'HIT');
        return res.status(200).json(out);
    }
    const rl = await checkRateLimit(accessCode, clientIp, user);
    if (!rl.allowed) {
        await countUsage(usageCode, 'blocked');
        return res.status(429).json({ error: `Rate limit exceeded (${rl.by}). Try again in an hour.`, limit: rl.limit, by: rl.by });
    }
    if (!(await awcReportsOk())) return res.status(503).json({ error: 'Weather source busy, try again shortly' });
    const t0 = Date.now();
    try {
        const arr = await awcFetch('metar', misses);
        await Promise.all(misses.map(async c => {
            const rec = _awcPick(arr, c);
            const data = rec ? awcMetarToAvwx(rec) : null;
            if (!data) return;
            out[c] = data;
            try { await kv.set(`efb:awc:metar:${c}`, data, { ex: AWC_CACHE_TTL.metar }); }
            catch (e) { console.error('[AwcCache] write failed:', e.message); }
        }));
        await countUsage(usageCode, 'calls', 'awc');
        res.setHeader('X-Wx-Cache', misses.length === icaos.length ? 'MISS' : 'PARTIAL');
        return res.status(200).json(out);
    } catch (e) {
        console.error('[AWC] batch failed:', e.message);
        await logApiEvent('error', null, `batch(${misses.length})`, Date.now() - t0, `AWC metar_batch: ${e.message}`);
        return res.status(502).json({ error: 'Weather source unavailable' });
    }
}

// ── Dashboard in one request: type=dash (5.71.0, Features in testing "fastload") ──────────
// station=<airports whose METAR is needed>&taf=<airports>&info=<airports>  →  { metar: {ICAO: …}, taf: {…}, station: {…}, noTaf: [ICAO] }
// The answers are the ones type=metar / taf / station give, from the same shared cache. An airport that is missing in the answer was not ready
// in time or failed: the app asks for that one alone, like before. noTaf: airports that have no TAF at the moment (nothing to ask again).
//   AWC users:  one AWC call per kind, however many airports. When the AWC has had its share for this minute, refuses or does not answer, AVWX brings
//               the same bundle (January 2027; before, the bundle was refused and the app asked for every airport alone).
//   AVWX users: AVWX has no such call, so it stays one per airport, METARs first, DASH_AVWX_AT_ONCE at a time (what two cards at a time cost before).
//               When AVWX has no key left or sends nothing, the AWC brings the rest.
const DASH_AVWX_AT_ONCE = 6;
const DASH_METAR_MS = 9000;      // the longest wait for the METARs …
const DASH_LATE_MS  = 1200;      // … and once they are there, for forecasts and station data
const DASH_AWC_MS   = 4500;      // a source that has not sent anything by then is left to itself and the other one brings the bundle: the app waits 6 s for it (the AWC usually takes 0.2 to 1.5 s)
const NO_TAF_TTL    = 7200;      // "this airport has no TAF" (efb:notaf:<ICAO> = when AVWX said so) is kept for 2 hours …
const noTafKnown = (at, awcSaysSo) => awcSaysSo ? !!at : Date.now() - Number(at) < 18e5;   // … which is only enough when the AWC has just said the same. Otherwise AVWX is asked again after 30 minutes, so that a new TAF is not late
function icaoList(raw) {         // null = not a list of up to 40 ICAO codes
    if (raw != null && typeof raw !== 'string') return null;
    const list = [...new Set((raw || '').toUpperCase().split(',').map(x => x.trim()).filter(Boolean))];
    return list.length <= AWC_BATCH_MAX && list.every(c => /^[A-Z0-9]{4}$/.test(c)) ? list : null;
}
// A TAF from AVWX with one call. Most failures here are airports without a TAF, so the other keys are not tried: { data } | { none: true } | {}
async function avwxTafOnce(icao) {
    try {
        const k = await selectBestKey();
        if (k === -1) return {};
        const data = await fetchWithKey(k, `https://avwx.rest/api/taf/${icao}`, icao);
        await incrementKeyUsage(k);
        return data && data.raw && !data.error ? { data } : { none: true };
    } catch (e) { return isClientError(e) || /invalid JSON/.test(e.message) ? { none: true } : {}; }
}
async function handleDash(res, need, usageCode, accessCode, clientIp, user, got = null) {   // got: the user's own source gave up; this is the other one, and only for what is still missing
    const awc = !!(user && user.data_source === 'awc'), pre = awc ? 'efb:awc' : 'efb:wxcache', ttl = awc ? AWC_CACHE_TTL : WX_CACHE_TTL;
    const out = got ? got.out : { metar: {}, taf: {}, station: {} }, noTaf = got ? got.noTaf : new Set(), miss = { metar: [], taf: [], station: [] }, used = { awc: 0, avwx: 0 };
    let sent = false;
    const other = ds => { sent = true; return handleDash(res, { metar: miss.metar.filter(i => !out.metar[i]), taf: miss.taf.filter(i => !out.taf[i] && !noTaf.has(i)), station: miss.station.filter(i => !out.station[i]) },
        usageCode, accessCode, clientIp, { ...user, data_source: ds }, { out, noTaf }); };
    const save = async (key, v, ex) => { try { await kv.set(key, v, { ex }); } catch (e) { console.error('[WxCache] write failed:', e.message); } };

    // 1. One MGET for everything the shared cache may have
    const asked = ['metar', 'taf', 'station'].flatMap(t => need[t].map(i => [t, i]));
    let hits = [];
    try { hits = await kv.mget(...asked.map(([t, i]) => `${pre}:${t}:${i}`), ...need.taf.map(i => `efb:notaf:${i}`)); }
    catch (e) { console.error('[WxCache] mget failed:', e.message); }
    asked.forEach(([t, i], k) => { const v = hits && hits[k]; if (v && typeof v === 'object') out[t][i] = v; else miss[t].push(i); });
    const noAt = {}; need.taf.forEach((i, k) => { noAt[i] = hits && hits[asked.length + k]; if (noTafKnown(noAt[i], awc) && !out.taf[i]) noTaf.add(i); });
    const awcSilent = () => need.taf.forEach(i => { if (!noTafKnown(noAt[i], false)) noTaf.delete(i); });   // the AWC cannot be asked: a "no" from AVWX counts for 30 minutes only

    // station data that was stored while the AWC could not be asked for the magnetic variation
    const bare = Object.keys(out.station).filter(i => !('magnetic_variation' in out.station[i]));
    if (bare.length) { const mv = await magVars(bare); for (const i of bare) out.station[i] = await addMagVar(out.station[i], i, mv); }

    // 2. The rest live, inside the user's hourly limit and (AWC) the limit all users share
    const tafMiss = miss.taf.filter(i => !noTaf.has(i)), kinds = [miss.metar, tafMiss, miss.station].filter(l => l.length).length;
    const live = awc ? kinds : miss.metar.length + tafMiss.length + miss.station.length;
    if (live) {
        const rl = await checkRateLimit(accessCode, clientIp, user, awc ? 1 : live);
        if (!rl.allowed) {
            await countUsage(usageCode, 'blocked');
            return res.status(429).json({ error: `Rate limit exceeded (${rl.by}). Try again in an hour.`, limit: rl.limit, by: rl.by });
        }
        if (awc && !(await awcReportsOk(kinds))) { if (got) return res.status(503).json({ error: 'Weather source busy, try again shortly' }); awcSilent(); return other('avwx'); }
        const put = async (t, i, data, pre2 = pre, ttl2 = ttl) => { if (!data || typeof data !== 'object' || data.error) return; out[t][i] = data; await save(`${pre2}:${t}:${i}`, data, ttl2[t]); };
        const tafLast = async i => {   // no TAF at AWC (or an AVWX user): ask AVWX once, and remember a "no"
            used.avwx++; const r = await avwxTafOnce(i);
            if (r.data) { out.taf[i] = r.data; await save(`efb:wxcache:taf:${i}`, r.data, WX_CACHE_TTL.taf); }
            else if (r.none) { noTaf.add(i); await save(`efb:notaf:${i}`, Date.now(), NO_TAF_TTL); }
        };
        // AWC users: what AVWX has just sent somebody else is taken from there; returns the airports that are still missing
        const notKept = async (t, ids) => {
            if (!ids.length) return ids;
            let v = []; try { v = (await kv.mget(...ids.map(i => `efb:wxcache:${t}:${i}`))) || []; } catch (e) { /* cache optional */ }
            return ids.filter((i, k) => { if (v[k] && typeof v[k] === 'object') out[t][i] = v[k]; return !out[t][i]; });
        };
        const mags = awc ? {} : magVars(miss.station);   // {}: the AWC has just failed, so it is not asked for the magnetic variation either; a later request adds it
        let usedUp = false;
        const fromAvwx = async (t, i) => {
            if (t === 'taf') return tafLast(i);
            used.avwx++;
            try { const d = await fetchWithRotation(`https://avwx.rest/api/${t}/${i}`, i); await put(t, i, t === 'station' ? await addMagVar(d, i, await mags) : d, 'efb:wxcache', WX_CACHE_TTL); }
            catch (e) { usedUp = usedUp || !!e.exhausted; console.error(`[AVWX] dash ${t} ${i}:`, e.message); }
        };
        const soon = [], later = [], pool = (list, f) => Promise.all(Array.from({ length: DASH_AVWX_AT_ONCE }, async () => { while (list.length && !sent) await f(list.shift()); }));
        if (awc) {
            const batch = async (t, ids) => {
                const t0 = Date.now(); used.awc++;
                try {
                    const arr = await awcFetch(t, ids, DASH_AWC_MS), left = [];
                    await Promise.all(ids.map(i => { const rec = _awcPick(arr, i), data = rec ? AWC_CONVERT[t](rec) : null; if (!data) { left.push(i); return null; } if (t === 'taf') noTaf.delete(i); return put(t, i, data); }));
                    if (t === 'taf') await pool(await notKept(t, left.filter(i => !noTaf.has(i))), tafLast);
                } catch (e) {
                    console.error(`[AWC] dash ${t} failed:`, e.message); if (t === 'taf') awcSilent();
                    await Promise.all([pool(await notKept(t, ids.filter(i => !noTaf.has(i) || t !== 'taf')), i => fromAvwx(t, i)), logApiEvent('error', null, `dash(${ids.length})`, Date.now() - t0, `AWC ${t}: ${e.message}`)]);
                }
            };
            if (miss.metar.length) soon.push(batch('metar', miss.metar));
            if (tafMiss.length) later.push(batch('taf', miss.taf));   // the airports known to have none come along: it costs nothing extra
            if (miss.station.length) later.push(batch('station', miss.station));
        } else {
            const queue = [...miss.metar.map(i => ['metar', i]), ...tafMiss.map(i => ['taf', i]), ...miss.station.map(i => ['station', i])], done = {};
            const all = queue.map(([t, i]) => new Promise(ok => { done[t + i] = ok; }));
            pool(queue, async ([t, i]) => { await fromAvwx(t, i); done[t + i](); });
            soon.push(...all.slice(0, miss.metar.length)); later.push(...all.slice(miss.metar.length));
        }
        const within = (jobs, ms) => { let t; return Promise.race([Promise.all(jobs), new Promise(ok => { t = setTimeout(ok, ms); })]).finally(() => clearTimeout(t)); };
        const rest = Promise.all(later);
        await within(soon, awc ? DASH_METAR_MS : DASH_AWC_MS);
        // AVWX has no key left for today, or not one report has come: the AWC brings the rest
        if (!awc && !got && (usedUp ? miss.metar.some(i => !out.metar[i]) : miss.metar.length && !miss.metar.some(i => out.metar[i]))) return other('awc');
        if (!awc) await within(soon, DASH_METAR_MS - DASH_AWC_MS);
        await within([rest], DASH_LATE_MS);
    }
    sent = true;
    await countUsageBy(usageCode, live ? { calls: Math.max(1, used.awc + used.avwx), awc: used.awc, avwx: used.avwx } : { calls: 1, cached: 1 });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Wx-Cache', live ? 'MISS' : 'HIT');
    res.setHeader('X-Wx-Source', awc ? 'awc' : 'avwx');
    return res.status(200).json({ ...out, noTaf: [...noTaf] });
}

// ── Main Handler ──────────────────────────────────────────────────────────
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
    let station = rawStation.trim(), dashNeed = null;
    if (type === 'near') {
        // "lat,lon"
        if (!/^-?\d{1,3}(\.\d{1,15})?,-?\d{1,3}(\.\d{1,15})?$/.test(station)) {
            return res.status(400).json({ error: 'Invalid station' });
        }
    } else if (type === 'metar_batch') {
        // "A,B,C": up to 40 distinct 4-char ICAO codes
        const list = [...new Set(station.toUpperCase().split(',').map(x => x.trim()).filter(Boolean))];
        if (list.length === 0 || list.length > AWC_BATCH_MAX || !list.every(c => /^[A-Z0-9]{4}$/.test(c))) {
            return res.status(400).json({ error: 'Invalid station' });
        }
        station = list.join(',');
    } else if (type === 'dash') {
        dashNeed = { metar: icaoList(station), taf: icaoList(req.query.taf), station: icaoList(req.query.info) };
        if (!dashNeed.metar || !dashNeed.metar.length || !dashNeed.taf || !dashNeed.station) return res.status(400).json({ error: 'Invalid station' });
        station = dashNeed.metar.join(',');
    } else if (type === 'hazards' || type === 'pireps' || type === 'tfrs') {
        station = 'ALL';
    } else if (type === 'metar_area') {
        // "LAT_LON,…": south-west corners of 4°×4° tiles (multiples of 4), up to 16
        const list = [...new Set(station.split(',').map(x => x.trim()).filter(Boolean))];
        const ok = t => { const m = /^(-?\d{1,2})_(-?\d{1,3})$/.exec(t); if (!m) return false; const la = +m[1], lo = +m[2];
            return la % 4 === 0 && lo % 4 === 0 && la >= -88 && la <= 84 && lo >= -180 && lo <= 176; };
        if (list.length === 0 || list.length > AREA_MAX_TILES || !list.every(ok)) return res.status(400).json({ error: 'Invalid station' });
        station = list.join(',');
    } else if (type === 'taf_history') {
        station = station.toUpperCase();
        if (!/^[A-Z0-9]{4}$/.test(station)) return res.status(400).json({ error: 'Invalid station' });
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
            if (await accessMissOverLimit(req)) return res.status(429).json({ error: 'Too many attempts', access: 'invalid' });   // count the wrong code; 'access' tells the app the code is wrong (not the usage quota)
            return res.status(403).json({ error: 'Invalid or missing access code' });
        }
        usageCode = normaliseCode(accessCode);
    } else if (normaliseCode(accessCode).length >= 4) {
        usageCode = normaliseCode(accessCode);
    }

    const clientIp = getClientIp(req);

    // Dashboard map layers / TAF track record from AWC (free, keyless): every user, shared cache, no AVWX call.
    // Same hourly per-user / per-IP limit as other weather requests.
    if (['hazards', 'metar_area', 'taf_history', 'pireps', 'tfrs'].includes(type)) {
        const rlAwc = await checkRateLimit(accessCode, clientIp, user);
        if (!rlAwc.allowed) {
            await countUsage(usageCode, 'blocked');
            console.warn(`[RateLimit] Blocked by ${rlAwc.by}: count ${rlAwc.count} > limit ${rlAwc.limit}`);
            return res.status(429).json({
                error: `Rate limit exceeded (${rlAwc.by}). Try again in an hour.`,
                limit: rlAwc.limit,
                by:    rlAwc.by,
            });
        }
        if (type === 'taf_history') return handleTafHistory(res, station, usageCode);
        if (type === 'pireps') return handlePireps(res, usageCode);
        if (type === 'tfrs') return handleTfrs(res, usageCode);
        return handleAwcMap(res, type, station, usageCode);
    }
    // The database refuses (its monthly limit is used up) or is down: nobody's weather source is known then.
    // AWC needs no key, so it is asked first; AVWX steps in when AWC fails, as always.
    if (user && user._failOpen) user.data_source = 'awc';
    const awcUser  = !!(user && user.data_source === 'awc');
    // Activity for the admin console: airports for METAR / TAF / NOTAM / station / dashboard batch lookups
    const icaoTypes = ['metar', 'taf', 'notam', 'station', 'metar_batch', 'dash'];
    if (usageCode) await trackActivity(req, usageCode, icaoTypes.includes(type) ? station.split(',') : []);

    if (type === 'dash') return handleDash(res, dashNeed, usageCode, accessCode, clientIp, user);
    // ── AWC users: batch (dashboard) and single METAR / TAF / station ─────
    if (type === 'metar_batch') {
        if (!awcUser) return res.status(400).json({ error: 'Batch METAR requires the AWC data source' });
        return handleAwcBatch(req, res, station.split(','), usageCode, accessCode, clientIp, user);
    }
    let rateDone = null, awcNone = false;   // rate-limit result when the AWC attempt already counted this request; the AWC has answered that it has no such report
    if (awcUser && AWC_TYPES.includes(type) && station.length === 4) {
        const out = await serveAwc(res, type, station, usageCode, accessCode, clientIp, user);
        if (out.done) return;
        rateDone = out.rl || null; awcNone = !!out.none;
    }

    // ── 2a. Shared cache: a hit costs no AVWX call, so it is served before the
    //        hourly limit and does not use up anyone's budget. ────────────────
    {
        const cacheKey = `efb:wxcache:${type}:${type === 'search' ? station.toLowerCase() : station}`;
        try {
            let [hit, none] = type === 'taf' ? await kv.mget(cacheKey, `efb:notaf:${station}`) : [await kv.get(cacheKey)];
            if (noTafKnown(none, awcNone) && !(hit && typeof hit === 'object')) {   // this airport has no TAF at the moment: AVWX has said so a short while ago
                await countUsage(usageCode, 'calls', 'cached');
                res.setHeader('Cache-Control', 'no-store');
                return res.status(404).json({ error: 'No TAF for this airport' });
            }
            if (hit && typeof hit === 'object') {
                if (type === 'station') hit = await addMagVar(hit, station);
                await countUsage(usageCode, 'calls', 'cached');
                res.setHeader('Cache-Control', 'no-store');
                res.setHeader('X-Wx-Cache', 'HIT');
                res.setHeader('X-Wx-Source', 'avwx');
                return res.status(200).json(hit);
            }
        } catch (e) { console.error('[WxCache] read failed:', e.message); }
    }

    // ── 2. Hourly Rate Limit (per access code, with per-IP backstop) ──────
    const rl       = rateDone || await checkRateLimit(accessCode, clientIp, user);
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
        let data = await fetchWithRotation(endpoint, station);
        await countUsage(usageCode, 'calls', 'avwx');
        if (type === 'station') data = await addMagVar(data, station);
        if (data && typeof data === 'object') {
            try { await kv.set(cacheKey, data, { ex: WX_CACHE_TTL[type] || 120 }); }
            catch (e) { console.error('[WxCache] write failed:', e.message); }
        }
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Wx-Cache', 'MISS');
        res.setHeader('X-Wx-Source', 'avwx');
        return res.status(200).json(data);
    } catch (error) {
        console.error('[AVWX] Error:', error.message);
        if (isClientError(error)) {
            if (type === 'taf') { try { await kv.set(`efb:notaf:${station}`, Date.now(), { ex: NO_TAF_TTL }); } catch (e) { /* asked again next time */ } }
            if (error.status === 404) return res.status(404).json({ error: 'Station not found' });
            return res.status(error.status).json({ error: 'Weather request rejected' });
        }
        // AVWX has no key left for today, or does not answer: the AWC steps in
        if (!awcUser && AWC_TYPES.includes(type) && station.length === 4 && (await serveAwc(res, type, station, usageCode, accessCode, clientIp, user, true)).done) return;
        if (error.exhausted) {
            res.setHeader('Retry-After', '600');
            return res.status(503).json({ error: 'Weather service temporarily unavailable' });
        }
        return res.status(500).json({ error: 'Failed to fetch weather data' });
    }
}
