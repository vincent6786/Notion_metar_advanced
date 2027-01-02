import { Redis } from '@upstash/redis';
import { dbCounted } from './api-stats.js';

const kv = dbCounted(new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
}));

// How long cloud settings persist without activity (1 year rolling TTL)
const SETTINGS_TTL    = 365 * 24 * 60 * 60;
// PIN brute-force guard: max attempts per IP per hour
// Applies to requests for a PIN with NO data yet (that is what PIN guessing looks like,
// and creating a new backup).
const PIN_HOURLY_LIMIT = parseInt(process.env.PIN_HOURLY_LIMIT || '30', 10);
// Requests for a PIN that already has data (normal multi-device sync traffic).
const PIN_SYNC_HOURLY_LIMIT = parseInt(process.env.PIN_SYNC_HOURLY_LIMIT || '600', 10);

function isValidPin(pin) {
    return typeof pin === 'string' && /^\d{4,6}$/.test(pin);
}

const MAX_KEY_LEN = 64;
const MAX_VALUE_BYTES = 100000;
const MAX_BATCH_KEYS = 50;
const MAX_BATCH_BYTES = 300000;

function isValidKey(key) {
    return typeof key === 'string' && key.length > 0 && key.length <= MAX_KEY_LEN
        && /^[A-Za-z0-9_.-]+$/.test(key);
}

function setCors(res) {
    const allowed = process.env.ALLOWED_ORIGIN;
    res.setHeader('Access-Control-Allow-Origin', allowed || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-access-code');
    if (allowed) res.setHeader('Vary', 'Origin');
}

function getClientIp(req) {
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) return forwarded.split(',')[0].trim();
    return req.socket?.remoteAddress || 'unknown';
}

function getHourKey() {
    const d = new Date();
    const date = `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
    return `${date}:${String(d.getUTCHours()).padStart(2,'0')}`;
}

// A PIN "has data" when its registry (or _lastUpdated, for pre-registry backups) exists.
async function pinHasData(pin) {
    if (!isValidPin(pin)) return false;
    return (await kv.exists(registryKey(pin), `efb:${pin}:_lastUpdated`)) > 0;
}

async function checkPinRateLimit(ip, pin) {
    try {
        const known = await pinHasData(pin);
        const key = `${known ? 'efb:pinsync' : 'efb:pinlimit'}:${ip}:${getHourKey()}`;
        const count = await kv.incr(key);
        if (count === 1) await kv.expire(key, 3600); // 1h TTL — matches the hourly bucket window
        return count <= (known ? PIN_SYNC_HOURLY_LIMIT : PIN_HOURLY_LIMIT);
    } catch(e) {
        return true; // fail open on Redis errors
    }
}

// Backup link: access code → Backup Code (PIN), so a new phone can restore with the access code alone
// (people forget the Backup Code when they reinstall or change phone). Written whenever a phone with a
// valid access code saves to, or opens, its backup; read with GET ?linked=1 and the x-access-code header.
// Only adds efb:backuplink:<CODE> keys: never changes or deletes a backup or a user record.
const linkKey = (code) => `efb:backuplink:${code}`;
const sanitizeCode = (raw) => (raw || '').toString().toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 20);   // same rule as api/access.js
async function activeAccessCode(req) {
    const code = sanitizeCode(req.headers && req.headers['x-access-code']);
    if (code.length < 4) return null;
    const user = await kv.get(`efb:users:${code}`);
    return user && user.active ? code : null;
}
async function linkBackup(req, pin) {   // best effort: a failed link never fails a save
    try { const code = await activeAccessCode(req); if (code) await kv.set(linkKey(code), { pin }, { ex: SETTINGS_TTL }); } catch (e) {}
}

// Registry helpers — track which keys a PIN has so we never need kv.keys()
const registryKey = (pin) => `efb:${pin}:_registry`;

// Known cloud-backed keys — used to recover old backups that pre-date registry tracking
const KNOWN_KEYS = [
    'efb_default_station',
    'efb_favorites',
    'efb_mins_active_profile',
    'efb_mins_custom',
    'efb_night_mode',
    'efb_theme',
    'efb_multi_dashboard_enabled',
];

async function registryAdd(pin, key) {
    await kv.sadd(registryKey(pin), key);
    await kv.expire(registryKey(pin), SETTINGS_TTL);
}

async function registryRemove(pin, key) {
    await kv.srem(registryKey(pin), key);
}

async function registryList(pin) {
    return (await kv.smembers(registryKey(pin))) || [];
}

export default async function handler(req, res) {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();

    // Rate limit all PIN-touching requests
    const ip = getClientIp(req);
    const reqPin = req.method === 'POST' ? req.body?.pin : req.query?.pin;
    const allowed = await checkPinRateLimit(ip, reqPin);
    if (!allowed) return res.status(429).json({ error: 'Too many requests. Try again later.' });

    try {
        switch (req.method) {

            case 'GET': {
                const { pin, key } = req.query;

                // Backup linked to this access code (new phone, Backup Code forgotten)
                if (req.query.linked) {
                    const code = await activeAccessCode(req);
                    if (!code) return res.status(403).json({ error: 'Valid access code required' });
                    const link = await kv.get(linkKey(code));
                    const lp = link && typeof link === 'object' ? String(link.pin ?? '') : '';
                    const found = isValidPin(lp) && await pinHasData(lp);
                    return res.json({ found, pin: found ? lp : null });
                }

                if (!isValidPin(pin)) return res.status(400).json({ error: 'Invalid PIN' });

                // Single-key fetch (used by updateLastSyncTime, cloudLoad)
                if (key) {
                    // _lastUpdated is read by the client sync check (public/core.js); other _ keys are internal
                    if (!isValidKey(key) || (key.startsWith('_') && key !== '_lastUpdated')) return res.status(400).json({ error: 'Invalid key' });
                    const value = await kv.get(`efb:${pin}:${key}`);
                    return res.json({ value: value ?? null });
                }

                // Full restore — use registry instead of kv.keys()
                const keys = await registryList(pin);
                const userKeys = keys.filter(k => !k.startsWith('_'));

                // Registry may be empty for older backups (created before registry tracking).
                // Attempt to recover by scanning known keys and rebuilding the registry.
                if (userKeys.length === 0) {
                    const lastUpdated = await kv.get(`efb:${pin}:_lastUpdated`);
                    if (!lastUpdated) return res.json({ found: false, settings: {} });

                    // Probe all known keys and rebuild registry on-the-fly
                    const recovered = {};
                    const rebuiltKeys = [];
                    for (const k of KNOWN_KEYS) {
                        const val = await kv.get(`efb:${pin}:${k}`);
                        if (val !== null) {
                            recovered[k] = val;
                            rebuiltKeys.push(k);
                        }
                    }
                    // Write recovered keys back into registry so future restores are fast
                    if (rebuiltKeys.length > 0) {
                        await kv.sadd(registryKey(pin), ...rebuiltKeys);
                        await kv.expire(registryKey(pin), SETTINGS_TTL);
                    }
                    const hadData = Object.keys(recovered).length > 0;
                    return res.json({ found: true, settings: recovered, migrated: !hadData });
                }

                const [lastUpdated, ...values] = await Promise.all([
                    kv.get(`efb:${pin}:_lastUpdated`),
                    ...userKeys.map(k => kv.get(`efb:${pin}:${k}`)),
                ]);
                const settings = {};
                userKeys.forEach((k, i) => { settings[k] = values[i]; });
                return res.json({ found: true, settings, lastUpdated: lastUpdated ?? null });
            }

            case 'POST': {
                const { pin, key, value, items, link } = req.body || {};
                if (!isValidPin(pin))                        return res.status(400).json({ error: 'Invalid PIN' });

                // Link only: { pin, link: true } — sent when the app opens (once a day) and after a restore
                if (link === true && items === undefined && key == null) {
                    if (!(await pinHasData(pin)))            return res.status(404).json({ error: 'No backup for this code' });
                    const code = await activeAccessCode(req);
                    if (!code)                               return res.status(403).json({ error: 'Valid access code required' });
                    await kv.set(linkKey(code), { pin }, { ex: SETTINGS_TTL });
                    return res.json({ success: true, linked: true });
                }

                // Batch form: { pin, items: { key: value, ... } } — one request per sync flush
                if (items !== undefined) {
                    if (items === null || typeof items !== 'object' || Array.isArray(items)) return res.status(400).json({ error: 'Invalid items' });
                    const entries = Object.entries(items);
                    if (entries.length === 0)                return res.status(400).json({ error: 'No items' });
                    if (entries.length > MAX_BATCH_KEYS)     return res.status(400).json({ error: 'Too many items' });
                    let total = 0;
                    for (const [k, v] of entries) {
                        if (!isValidKey(k))                  return res.status(400).json({ error: 'Invalid key' });
                        if (k.startsWith('_'))               return res.status(400).json({ error: 'Reserved key' });
                        if (v == null)                       return res.status(400).json({ error: 'Missing value' });
                        const size = JSON.stringify(v).length;
                        if (size > MAX_VALUE_BYTES)          return res.status(413).json({ error: 'Value too large' });
                        total += size;
                    }
                    if (total > MAX_BATCH_BYTES)             return res.status(413).json({ error: 'Batch too large' });

                    const stamp = new Date().toISOString();
                    await Promise.all(entries.map(([k, v]) => kv.set(`efb:${pin}:${k}`, v, { ex: SETTINGS_TTL })));
                    await kv.set(`efb:${pin}:_lastUpdated`, stamp, { ex: SETTINGS_TTL });
                    await kv.sadd(registryKey(pin), ...entries.map(([k]) => k));
                    await kv.expire(registryKey(pin), SETTINGS_TTL);
                    await linkBackup(req, pin);
                    return res.json({ success: true, count: entries.length, lastUpdated: stamp });
                }

                if (key == null || value == null) return res.status(400).json({ error: 'Missing key or value' });
                if (!isValidKey(key))                        return res.status(400).json({ error: 'Invalid key' });
                if (key.startsWith('_'))                     return res.status(400).json({ error: 'Reserved key' });
                if (JSON.stringify(value).length > MAX_VALUE_BYTES) return res.status(413).json({ error: 'Value too large' });

                // Store value + rolling TTL + update registry
                await kv.set(`efb:${pin}:${key}`, value, { ex: SETTINGS_TTL });
                const stamp = new Date().toISOString();
                await kv.set(`efb:${pin}:_lastUpdated`, stamp, { ex: SETTINGS_TTL });
                await registryAdd(pin, key);
                await linkBackup(req, pin);
                return res.json({ success: true, lastUpdated: stamp });
            }

            case 'DELETE': {
                const { pin, key } = req.query;
                if (!isValidPin(pin)) return res.status(400).json({ error: 'Invalid PIN' });

                if (key) {
                    if (!isValidKey(key) || key.startsWith('_')) return res.status(400).json({ error: 'Invalid key' });
                    await kv.del(`efb:${pin}:${key}`);
                    await registryRemove(pin, key);
                    return res.json({ success: true });
                }

                // Full profile delete — use registry to find all keys
                const keys = await registryList(pin);
                const allRedisKeys = [
                    ...keys.map(k => `efb:${pin}:${k}`),
                    `efb:${pin}:_lastUpdated`,
                    registryKey(pin),
                ];
                if (allRedisKeys.length > 0) await Promise.all(allRedisKeys.map(k => kv.del(k)));
                return res.json({ success: true });
            }

            default:
                return res.status(405).json({ error: 'Method not allowed' });
        }
    } catch (err) {
        console.error('Settings API Error:', err);
        return res.status(500).json({ error: 'Server error' });
    }
}
