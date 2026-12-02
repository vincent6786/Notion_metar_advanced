import { Redis } from '@upstash/redis';
import { identify, clientIp, admit, admitUpstream, countAttempt, recordOutcome, rejectLimit, sharedWeather, WEATHER_TTL, trafficError } from '../lib/weather-traffic.mjs';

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

if (API_KEYS.length === 0) {
    throw new Error('No AVWX API keys configured. Set at least AVWX_KEY_1 in environment variables.');
}

const DAILY_LIMIT         = parseInt(process.env.AVWX_DAILY_LIMIT     || '4000', 10);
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
    const [usages, cooldowns] = await Promise.all([
        Promise.all(API_KEYS.map((_, i) => getKeyUsage(i))),
        Promise.all(API_KEYS.map((_, i) => kv.get(`avwx:cooldown:key${i+1}`)))
    ]);

    // Try up to N keys starting from the round-robin position
    const startRaw = await kv.get(rrKey);
    const start    = startRaw ? parseInt(startRaw, 10) % API_KEYS.length : 0;

    for (let offset = 0; offset < API_KEYS.length; offset++) {
        const i = (start + offset) % API_KEYS.length;
        if (usages[i] < DAILY_LIMIT && !(Number(cooldowns[i]) > Date.now())) {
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
                // Quota/temporary throttle is not a successful call. Keep actual recorded usage separate.
                const raw = response.headers.get('Retry-After');
                const now = Date.now();
                const parsed = raw && /^\d+$/.test(raw) ? now + Number(raw)*1000 : raw ? Date.parse(raw) : NaN;
                const until = Math.max(now+1000, Number.isFinite(parsed) ? parsed : (Math.floor(now/86400000)+1)*86400000);
                await kv.set(`avwx:cooldown:key${keyIndex+1}`,until,{ex:Math.ceil((until-now)/1000)});
            }
            await logApiEvent('error', keyIndex, station, elapsed, `HTTP ${status}`);
            throw trafficError(status,'AVWX_HTTP','AVWX HTTP '+status);
        }

        if (elapsed > 4000) {
            await logApiEvent('slow', keyIndex, station, elapsed, null);
        }

        const data = await response.json();
        if (data == null || data.error) throw trafficError(502,'AVWX_BAD_RESPONSE','AVWX returned no usable data');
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

async function fetchWithRotation(url, station) {
    let keyIndex = await selectBestKey();
    if (keyIndex === -1) {
        await logApiEvent('exhausted', null, station, null, 'all keys at daily limit');
        throw trafficError(503,'AVWX_QUOTA','AVWX keys temporarily unavailable or at configured quota');
    }
    try {
        const data  = await fetchWithKey(keyIndex, url, station);
        await incrementKeyUsage(keyIndex);
        const usage = await getKeyUsage(keyIndex);
        return { ...data, _meta: { key_used: keyIndex+1, key_usage: usage, key_limit: DAILY_LIMIT, key_remaining: DAILY_LIMIT - usage } };
    } catch (err) {
        if ([400,404,422].includes(err.status)) throw err;
        console.log(`[AVWX] Key #${keyIndex + 1} failed, trying fallback...`);
        for (let i = 0; i < API_KEYS.length; i++) {
            if (i === keyIndex) continue;
            const usage = await getKeyUsage(i);
            if (usage >= DAILY_LIMIT || Number(await kv.get(`avwx:cooldown:key${i+1}`)) > Date.now()) continue;
            try {
                await logApiEvent('rotation', keyIndex, station, null, `fell back to key #${i + 1}`);
                const data     = await fetchWithKey(i, url, station);
                await incrementKeyUsage(i);
                const newUsage = await getKeyUsage(i);
                return { ...data, _meta: { key_used: i+1, key_usage: newUsage, key_limit: DAILY_LIMIT, key_remaining: DAILY_LIMIT - newUsage } };
            } catch (e) {
                if ([400,404,422].includes(e.status)) throw e;
                console.error(`[AVWX] Key #${i + 1} also failed`);
                continue;
            }
        }
        await logApiEvent('exhausted', null, station, null, 'all keys tried and failed');
        throw trafficError(503,'AVWX_UNAVAILABLE','AVWX keys temporarily unavailable or failed');
    }
}

// ── Main Handler ──────────────────────────────────────────────────────────
export default async function handler(req, res) {
    setCors(res);
    res.setHeader('Cache-Control','no-store');
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') return res.status(405).json({error:'Method not allowed'});
    const type=req.query.type;
    let station=typeof req.query.station==='string' ? req.query.station.trim() : '';
    if (!['station','metar','taf','notam','near','search'].includes(type) || !station || station.length>100) return res.status(400).json({error:'Invalid type or station'});
    if (type==='near') {
        const coords=station.split(',').map(Number);
        if (coords.length!==2 || coords.some(v=>!Number.isFinite(v)) || Math.abs(coords[0])>90 || Math.abs(coords[1])>180) return res.status(400).json({error:'Invalid coordinates'});
    } else if (type!=='search') {
        station=station.toUpperCase();
        if (!/^[A-Z0-9]{3,4}$/.test(station)) return res.status(400).json({error:'Invalid station'});
    }
    const done=async(outcome)=>recordOutcome(kv,'weather',outcome);
    let outcome='failed';
    try {
        const code=await identify(kv,req);
        if (process.env.ACCESS_GATE_ENABLED==='true' && !code) {
            outcome='unauthorized';
            return res.status(403).json({error:'Invalid or missing access code'});
        }
        await countAttempt(kv,code);
        const ip=clientIp(req);
        const admission=await admit(kv,code,ip);
        if (!admission.allowed) {
            outcome='limited_'+admission.by;
            return rejectLimit(res,admission);
        }
        const encoded=encodeURIComponent(station);
        const endpoint=type==='search' ? 'https://avwx.rest/api/search/station?text='+encoded :
            type==='near' ? 'https://avwx.rest/api/station/near/'+station :
            'https://avwx.rest/api/'+type+'/'+encoded;
        const result=await sharedWeather(kv,type,station,WEATHER_TTL[type],async()=>{
            const upstreamAdmission=await admitUpstream(kv,code,ip);
            if (!upstreamAdmission.allowed) throw Object.assign(trafficError(429,'WEATHER_RATE_LIMIT','Upstream admission limited'),{rl:upstreamAdmission});
            return fetchWithRotation(endpoint,station);
        });
        outcome=result.hit?'cache_hit':'upstream_success';
        res.setHeader('X-Weather-Cache',result.hit?'HIT':'MISS');
        return res.status(200).json(result.data);
    } catch (error) {
        if (error.rl) {
            outcome='limited_'+error.rl.by;
            return rejectLimit(res,error.rl);
        }
        outcome=error.code==='WEATHER_BUSY'?'busy':'failed';
        const status=[400,404,422].includes(error.status)?error.status:503;
        console.error('[Weather API]',error.code||'SERVICE_UNAVAILABLE',error.message);
        return res.status(status).json({error:error.code==='WEATHER_BUSY'?error.message:status===404?'Station or report unavailable':'Weather service unavailable',code:error.code||'SERVICE_UNAVAILABLE'});
    } finally {
        await done(outcome);
    }
}
