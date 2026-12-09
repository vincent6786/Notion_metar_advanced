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

// ── Official warnings (5.37.0): ?icao=XXXX&warnings=1 ────────────────────────────
// Hong Kong Observatory (no key), Taiwan CWA (CWA_API_KEY), Korea KMA API Hub (KMA_API_KEY).
// Keys stay on the server; results cached 5 min per airport in Redis. Lives here (not a new
// file) because the project is at its serverless-function count.
const WARN_TTL = 300;
// Airport → county for CWA W-C0033-001 (airports in public/airport-db.js; unknown ones are left out).
const TW_COUNTY = {
    RCTP: '桃園市', RCSS: '臺北市', RCKH: '高雄市', RCAY: '高雄市', RCMQ: '臺中市', RCNN: '臺南市', RCKU: '嘉義縣',
    RCYU: '花蓮縣', RCFN: '臺東縣', RCGI: '臺東縣', RCLY: '臺東縣', RCQC: '澎湖縣', RCWA: '澎湖縣', RCCM: '澎湖縣',
    RCBS: '金門縣', RCFG: '連江縣', RCMT: '連江縣', RCPO: '新竹市', RCDC: '屏東縣',
};
const TW_PHEN = { '濃霧': 'Dense fog', '大雨': 'Heavy rain', '豪雨': 'Extremely heavy rain', '大豪雨': 'Torrential rain', '超大豪雨': 'Extremely torrential rain',
    '陸上強風': 'Strong wind (land)', '海上陸上颱風': 'Typhoon (sea and land)', '海上颱風': 'Typhoon (sea)', '低溫': 'Low temperature', '高溫': 'High temperature' };
const TW_SIG = { '特報': 'advisory', '警報': 'warning', '注意': 'watch' };
function warnSource(icao) {
    if (icao.startsWith('VH')) return 'HKO';
    if (icao.startsWith('RC')) return 'CWA';
    if (icao.startsWith('RK')) return 'KMA';
    return null;
}
async function getJson(url, ms = 8000) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
    try {
        const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
        if (!r.ok) { const e = new Error(`upstream ${r.status}`); e.status = r.status; throw e; }
        return await r.json();
    } finally { clearTimeout(t); }
}
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const isoOrNull = v => { const t = Date.parse(v); return isFinite(t) ? new Date(t).toISOString() : null; };
/** CWA times: ISO with offset, or "yyyy-mm-dd hh:mm:ss" in Taiwan time (UTC+8) → ISO. */
function twIso(v) {
    const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/.exec(String(v || '').trim());
    return m ? isoOrNull(`${m[1]}T${m[2].length === 5 ? m[2] + ':00' : m[2]}+08:00`) : isoOrNull(v);
}
/** KMA times "yyyymmddhhmi" (KST, UTC+9) → ISO. */
function kstIso(v) {
    const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(v || '').trim());
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 9, +m[5])).toISOString() : null;
}
/** Every object in a nested JSON value that has key k (KMA wraps items in response.body.items.item). */
function findWithKey(o, k, out = [], depth = 0) {
    if (!o || typeof o !== 'object' || depth > 8) return out;
    if (Array.isArray(o)) { for (const x of o) findWithKey(x, k, out, depth + 1); return out; }
    if (k in o) out.push(o);
    for (const v of Object.values(o)) if (v && typeof v === 'object') findWithKey(v, k, out, depth + 1);
    return out;
}
async function hkoWarnings() {
    const B = 'https://data.weather.gov.hk/weatherAPI/opendata/weather.php?lang=en&dataType=';
    const [sum, info] = await Promise.all([getJson(B + 'warnsum'), getJson(B + 'warningInfo').catch(() => null)]);
    const texts = {};
    for (const d of (info && Array.isArray(info.details)) ? info.details : []) {
        if (d && d.warningStatementCode) texts[d.warningStatementCode] = (Array.isArray(d.contents) ? d.contents : []).slice(0, 3).map(x => clip(x, 400)).join(' ');
    }
    const out = [];
    for (const [code, w] of Object.entries(sum && typeof sum === 'object' ? sum : {})) {
        if (!w || typeof w !== 'object' || w.actionCode === 'CANCEL') continue;
        out.push({ title: clip(w.type ? `${w.name} (${w.type})` : w.name || code, 100), code: clip(code, 12), issued: isoOrNull(w.issueTime), expires: isoOrNull(w.expireTime), text: texts[code] || '' });
    }
    return out;
}
async function cwaWarnings(icao, key) {
    const county = TW_COUNTY[icao];
    if (!county) return { warnings: [], note: 'Airport not mapped to a county' };
    const d = await getJson(`https://opendata.cwa.gov.tw/api/v1/rest/datastore/W-C0033-001?Authorization=${encodeURIComponent(key)}&format=JSON&locationName=${encodeURIComponent(county)}`);
    const locs = (d && d.records && Array.isArray(d.records.location)) ? d.records.location : [];
    const out = [];
    for (const l of locs) {
        const hz = l && l.hazardConditions && Array.isArray(l.hazardConditions.hazards) ? l.hazardConditions.hazards : [];
        for (const h of hz) {
            const ph = clip(h && h.info && h.info.phenomena, 30), sg = clip(h && h.info && h.info.significance, 10);
            if (!ph) continue;
            out.push({ title: `${TW_PHEN[ph] || ph} ${TW_SIG[sg] || ''}`.trim(), local: `${ph}${sg}`, issued: twIso(h.validTime && h.validTime.startTime), expires: twIso(h.validTime && h.validTime.endTime), text: '' });
        }
    }
    return { warnings: out, area: county };
}
async function kmaWarnings(icao, key) {
    const d = await getJson(`https://apihub.kma.go.kr/api/typ02/openApi/AmmService/getWarning?pageNo=1&numOfRows=100&dataType=JSON&authKey=${encodeURIComponent(key)}`);
    const now = Date.now();
    return { warnings: findWithKey(d, 'icaoCode').filter(x => String(x.icaoCode).toUpperCase() === icao).map(x => ({
        title: clip(x.wrngType, 60) || 'Airport warning', issued: kstIso(x.validTm1), expires: kstIso(x.validTm2), text: clip(x.wrngMsg, 600),
    })).filter(w => !w.expires || Date.parse(w.expires) > now) };
}
async function officialWarnings(icao, res) {
    const src = warnSource(icao);
    const priv = process.env.ACCESS_GATE_ENABLED === 'true';
    if (!src) { res.setHeader('Cache-Control', priv ? 'private, max-age=3600' : 'public, s-maxage=3600'); return res.status(200).json({ icao, source: null, supported: false }); }
    const key = src === 'CWA' ? process.env.CWA_API_KEY : src === 'KMA' ? process.env.KMA_API_KEY : 'none';
    if (!key) { res.setHeader('Cache-Control', 'no-store'); return res.status(200).json({ icao, source: src, supported: true, configured: false }); }
    const ck = `efb:offwarn:${icao}`;
    try { const hit = await kv.get(ck); if (hit && typeof hit === 'object' && Array.isArray(hit.warnings)) { res.setHeader('Cache-Control', priv ? 'private, max-age=120' : 'public, s-maxage=120'); return res.status(200).json(hit); } }
    catch (e) { console.error('[OfficialWarn] Redis read failed:', e.message); }
    let body;
    try {
        const r = src === 'HKO' ? { warnings: await hkoWarnings() } : src === 'CWA' ? await cwaWarnings(icao, key) : await kmaWarnings(icao, key);
        body = { icao, source: src, supported: true, configured: true, fetched: new Date().toISOString(), ...r };
    } catch (e) {
        console.error('[OfficialWarn]', src, e.message);
        res.setHeader('Cache-Control', 'no-store');
        const auth = e.status === 401 || e.status === 403;
        return res.status(502).json({ icao, source: src, error: auth ? 'Key rejected by the weather service (check the key and, for KMA, the API application)' : 'Official source unavailable' });
    }
    try { await kv.set(ck, body, { ex: WARN_TTL }); } catch (e) { console.error('[OfficialWarn] Redis write failed:', e.message); }
    res.setHeader('Cache-Control', priv ? 'private, max-age=120' : 'public, s-maxage=120');
    return res.status(200).json(body);
}

export default async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const icao = String(req.query.icao || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(icao)) return res.status(400).json({ error: 'ICAO required (e.g. RCTP)' });

    if (process.env.ACCESS_GATE_ENABLED === 'true' && !(await hasValidAccess(req.headers['x-access-code']))) {
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(403).json({ error: 'Invalid or missing access code' });
    }

    if (req.query.warnings === '1') return officialWarnings(icao, res);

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
