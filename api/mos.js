import { Redis } from '@upstash/redis';
import { dbCounted } from './api-stats.js';

// MOS (Model Output Statistics) guidance for US airports, for the Weather tab.
// Source: NWS model guidance served as JSON by the Iowa Environmental Mesonet
// (IEM, Iowa State University): https://mesonet.agron.iastate.edu/api/1/mos.json
//   LAV = GFS LAMP: new run every hour, hourly steps. Flight-category inputs
//         (CIG, VIS, CCG, CVS) go out 38 h; precip/lightning probabilities 25 h.
//   NBS = National Blend of Models short-range text: 3-hourly-ish steps, ~3 days.
// Code tables (LAMP card v2.7.0, vlab.noaa.gov/web/mdl/lamp-card-2.7.0):
//   CIG 1 <200 ft · 2 200–400 · 3 500–900 · 4 1000–1900 · 5 2000–3000 · 6 3100–6500 · 7 6600–12000 · 8 >12000/unlimited
//   VIS 1 <½ mi · 2 ½–<1 · 3 1–<2 · 4 2–<3 · 5 3–5 · 6 6 · 7 >6
//   CCG/CVS = the same, conditional on precipitation occurring. 99/999 = missing.
// NBM text card v5.0: CIG in 100s of feet (-88 = unlimited); VIS in tenths of a mile (100 = >10 mi).
// IEM returns 404 when it has no data for a station (non-US airports). IEM asks
// that its API not be hit by heavy traffic, so every result is cached in Redis.
const kv = dbCounted(new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
}));

const TTL = 600;            // LAMP has a new run every hour: 10 min keeps the shown run at most ~10 min behind IEM
const NONE_TTL = 6 * 3600;  // "no MOS for this airport" rarely changes
const IEM = 'https://mesonet.agron.iastate.edu/api/1/mos.json';
// Last good result per airport, kept longer than the cache: served (marked stale) only while IEM is down.
// The app shows how old the run is and hides hours already past. 12 h of a LAMP run still covers ~26 h ahead.
const STALE_TTL = 12 * 3600;
// Backup when IEM is down: NOAA's own hourly GFS LAMP bulletin for every station (FOUS11 KWNO / LAVUSA), one
// plain-text file of ~4.6 MB (~0.5 MB gzipped), next 25 hours. No NBM here, so the "next days" part stays empty.
const LAMP_TXT = 'https://tgftp.nws.noaa.gov/data/raw/fo/fous11.kwno.lav.usa.txt';
const DOWN_KEY = 'efb:mos2:iemdown';   // set for 5 min after IEM fails: go straight to the backup meanwhile
const DOWN_TTL = 300;
const BACKUP_TTL = 300;

async function hasValidAccess(code) {
    if (!code) return false;
    const key = String(code).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
    if (key.length < 4) return false;
    try {
        const user = await kv.get(`efb:users:${key}`);
        return !!(user && user.active);
    } catch (e) {
        console.error('[MOS] Redis lookup failed:', e.message);
        return true; // same fail-open policy as /api/weather
    }
}

const num = v => (typeof v === 'number' && isFinite(v)) ? v : (typeof v === 'string' && v.trim() !== '' && isFinite(+v) ? +v : null);
const code = (v, max) => { const n = num(v); return (n != null && n >= 1 && n <= max) ? n : null; };   // 99/999 → null

// Flight category from LAMP/MAV ceiling and visibility categories (worse of the two).
export function lampCat(cig, vis) {
    if (cig == null && vis == null) return null;
    if ((cig != null && cig <= 2) || (vis != null && vis <= 2)) return 'LIFR';
    if (cig === 3 || vis === 3 || vis === 4) return 'IFR';
    if (cig === 4 || cig === 5 || vis === 5) return 'MVFR';
    if (cig == null || vis == null) return null;   // one element missing and the other is VFR: unknown
    return 'VFR';
}
// Flight category from NBM ceiling (100s ft, -88 unlimited) and visibility (tenths of a mile).
export function nbmCat(cigH, visT) {
    const c = cigH === -88 ? Infinity : cigH;
    if (c == null && visT == null) return null;
    if ((c != null && c < 5) || (visT != null && visT < 10)) return 'LIFR';
    if ((c != null && c < 10) || (visT != null && visT < 30)) return 'IFR';
    if ((c != null && c <= 30) || (visT != null && visT <= 50)) return 'MVFR';
    if (c == null || visT == null) return null;
    return 'VFR';
}

const iso = s => { const t = Date.parse(String(s || '').replace(' ', 'T') + (/Z$|[+-]\d\d:?\d\d$/.test(String(s)) ? '' : 'Z')); return isFinite(t) ? new Date(t).toISOString() : null; };
const wdir = v => { const n = num(v); return (n != null && n >= 0 && n <= 360) ? n : null; };
const kt = v => { const n = num(v); return (n != null && n >= 0 && n < 99) ? n : null; };   // 99 / 999 = missing (IEM LAMP rows with WDR 990, WSP 99, GST 999)
const degF = v => { const n = num(v); return (n != null && n > -100 && n < 150) ? n : null; };   // LAMP/NBM TMP, DPT in °F
const pct = v => { const n = num(v); return (n != null && n >= 0 && n <= 100) ? n : null; };

function mapLamp(r) {
    const t = iso(r.ftime_utc || r.ftime);
    if (!t) return null;
    const cig = code(r.cig, 8), vis = code(r.vis, 7), ccig = code(r.ccg, 8), cvis = code(r.cvs, 7);
    return {
        t, cig, vis, cat: lampCat(cig, vis),
        ccig, cvis, ccat: lampCat(ccig, cvis),
        wdir: wdir(r.wdr), wspd: kt(r.wsp), gust: kt(r.gst),
        pop1: pct(r.p01),          // measurable precip in the hour ending at t
        ppo: pct(r.ppo),           // precip (any) occurring at t
        lightning: pct(r.lp1),     // ≥1 lightning flash in the hour ending at t
        convection: pct(r.cp1),
        obv: (typeof r.obv === 'string' && r.obv.trim() && r.obv.trim() !== 'N') ? r.obv.trim() : null,
        tmpF: degF(r.tmp), dptF: degF(r.dpt),
        sky: (typeof r.cld === 'string' && /^(CL|FW|SC|BK|OV)$/.test(r.cld.trim())) ? r.cld.trim() : null,   // LAMP total sky cover
    };
}
function mapNbm(r) {
    const t = iso(r.ftime_utc || r.ftime);
    if (!t) return null;
    const c = num(r.cig), v = num(r.vis);
    const cigH = (c === -88 || (c != null && c >= 0 && c < 999)) ? c : null;
    const visT = (v != null && v >= 0 && v <= 100) ? v : null;
    return {
        t,
        cigFt: cigH == null ? null : (cigH === -88 ? -1 : cigH * 100),   // -1 = unlimited
        visSM: visT == null ? null : visT / 10,                         // 10 = more than 10 mi
        cat: nbmCat(cigH, visT),
        wdir: wdir(r.wdr), wspd: kt(r.wsp), gust: kt(r.gst),
        pop6: pct(r.p06), tstm3: pct(r.t03),
        tmpF: degF(r.tmp), dptF: degF(r.dpt),
        skyPct: pct(r.sky),                                                   // NBM sky cover, %
        baseFt: (() => { const b = num(r.lcb); return b === -88 ? -1 : (b != null && b >= 0 && b < 999 ? b * 100 : null); })(),   // lowest cloud base
    };
}

async function fetchModel(icao, model) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
        const r = await fetch(`${IEM}?station=${icao}&model=${model}`, {
            signal: ctrl.signal,
            headers: { 'User-Agent': 'METAR-GO/1.0 (aviation weather app)', Accept: 'application/json' },
        });
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`upstream ${model} ${r.status}`);
        const j = await r.json();
        const rows = Array.isArray(j && j.data) ? j.data : [];
        return rows.length ? rows : null;
    } finally {
        clearTimeout(timer);
    }
}

// Parse one station out of the LAMP bulletin into rows shaped like IEM's mos.json (so mapLamp can read them).
// Block: "<ICAO>   GFS LAMP GUIDANCE  12/06/2026  2030 UTC", then rows of a 4-char label + 25 columns of 3 chars.
// Columns can touch ("94100100" = 94, 100, 100), so slice every 3 chars; never split on spaces.
// Missing: blank, 99/999, NG (no gust). WDR is in tens of degrees (×10 to match IEM). Some rows are absent.
export function parseLampBulletin(text, icao) {
    const lines = String(text || '').split(/\r?\n/);
    const clean = l => l.replace(/^[\x00-\x1f]+/, '');
    const at = lines.findIndex(l => { const c = clean(l); return c.startsWith(icao + ' ') && c.includes('GFS LAMP GUIDANCE'); });
    if (at < 0) return null;
    const m = clean(lines[at]).match(/(\d\d)\/(\d\d)\/(\d{4})\s+(\d\d)(\d\d)\s+UTC/);
    if (!m) return null;
    const runMs = Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5]);
    const rows = {};
    for (let j = at + 1; j < lines.length; j++) {
        const l = clean(lines[j]).replace(/\s+$/, '');
        if (!l.trim() || l.includes('GFS LAMP GUIDANCE')) break;
        const cells = [];
        for (let k = 4; k < 4 + 25 * 3; k += 3) cells.push(l.slice(k, k + 3).trim());
        rows[l.slice(0, 4).trim()] = cells;
    }
    const hours = (rows.UTC || []).map(h => /^\d{1,2}$/.test(h) ? +h : null);
    if (!hours.length || hours[0] == null) return null;
    const H = 3600000, dayMs = Date.UTC(+m[3], +m[1] - 1, +m[2]);
    let t = dayMs + hours[0] * H;
    while (t <= runMs) t += 24 * H;                 // first column is the first hour after the run
    const runIso = new Date(runMs).toISOString();
    const out = [];
    for (let k = 0; k < hours.length; k++) {
        if (hours[k] == null) break;
        if (k > 0) t += (((hours[k] - hours[k - 1]) + 24) % 24 || 24) * H;
        const g = name => (rows[name] ? rows[name][k] : '') || '';
        const wdr = num(g('WDR'));
        out.push({
            model: 'LAV', runtime_utc: runIso, ftime_utc: new Date(t).toISOString(),
            tmp: g('TMP'), dpt: g('DPT'), wdr: wdr == null ? null : wdr * 10, wsp: g('WSP'), gst: g('WGS') === 'NG' ? null : g('WGS'),
            p01: g('P01'), ppo: g('PPO'), lp1: g('LP1'), cp1: g('CP1'), obv: g('OBV'), cld: g('CLD'),
            cig: g('CIG'), ccg: g('CCG'), vis: g('VIS'), cvs: g('CVS'),
        });
    }
    return out.length ? out : null;
}

let _lampMemo = null;   // { text, at } — a warm function instance reuses the bulletin for 5 min
async function fetchLampBulletin() {
    if (_lampMemo && Date.now() - _lampMemo.at < 5 * 60000) return _lampMemo.text;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
        const r = await fetch(LAMP_TXT, { signal: ctrl.signal, headers: { 'User-Agent': 'METAR-GO/1.0 (aviation weather app)', 'Accept-Encoding': 'gzip' } });
        if (!r.ok) throw new Error(`lamp bulletin ${r.status}`);
        const text = await r.text();
        _lampMemo = { text, at: Date.now() };
        return text;
    } finally { clearTimeout(timer); }
}

export async function buildMosBackup(icao) {
    const raw = parseLampBulletin(await fetchLampBulletin(), icao);
    const rows = raw ? raw.map(mapLamp).filter(Boolean) : [];
    if (!rows.length) return null;
    return {
        icao,
        lamp: { run: raw[0].runtime_utc, rows },
        nbm: null,
        backup: true,
        source: 'NWS GFS LAMP bulletin direct from NOAA (backup while IEM is down)',
        fetched: new Date().toISOString(),
    };
}

const PARTIAL_TTL = 60;                 // one model rejected, the other fine: retry soon, never keep as "last good"
const _partial = new WeakSet();         // results built from only one of the two models

export async function buildMos(icao) {
    const [lav, nbs] = await Promise.allSettled([fetchModel(icao, 'LAV'), fetchModel(icao, 'NBS')]);
    if (lav.status === 'rejected' && nbs.status === 'rejected') throw lav.reason;
    const lamp = lav.status === 'fulfilled' && lav.value ? lav.value.map(mapLamp).filter(Boolean).sort((a, b) => a.t < b.t ? -1 : 1) : [];
    const nbm = nbs.status === 'fulfilled' && nbs.value ? nbs.value.map(mapNbm).filter(Boolean).sort((a, b) => a.t < b.t ? -1 : 1) : [];
    if (!lamp.length && !nbm.length) {
        // A failed model plus an empty one is an outage, not "no MOS here".
        if (lav.status === 'rejected' || nbs.status === 'rejected') throw (lav.reason || nbs.reason);
        return null;
    }
    const run = rows => { const r0 = rows && rows[0]; return r0 ? iso(r0.runtime_utc || r0.runtime) : null; };
    const result = {
        icao,
        lamp: lamp.length ? { run: run(lav.value), rows: lamp } : null,
        nbm: nbm.length ? { run: run(nbs.value), rows: nbm } : null,
        source: 'NWS model guidance via Iowa Environmental Mesonet (Iowa State University)',
        fetched: new Date().toISOString(),
    };
    if (lav.status === 'rejected' || nbs.status === 'rejected') _partial.add(result);
    return result;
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
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const icao = String(req.query.icao || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(icao)) return res.status(400).json({ error: 'ICAO required (e.g. KSFO)' });

    if (process.env.ACCESS_GATE_ENABLED === 'true' && !(await hasValidAccess(req.headers['x-access-code']))) {
        res.setHeader('Cache-Control', 'private, no-store');
        if (await accessMissOverLimit(req)) return res.status(429).json({ error: 'Too many attempts', access: 'invalid' });   // count the wrong code; 'access' tells the app the code is wrong (not the usage quota)
        return res.status(403).json({ error: 'Invalid or missing access code' });
    }
    const cc = process.env.ACCESS_GATE_ENABLED === 'true' ? 'private, max-age=300' : 'public, s-maxage=300';

    const cacheKey = `efb:mos2:${icao}`;   // v2: + temperature, dewpoint, sky cover
    const lastKey = `efb:mos2:last:${icao}`;   // last good result, for IEM outages
    let out;
    try {
        const hit = await kv.get(cacheKey);
        out = typeof hit === 'string' ? JSON.parse(hit) : hit;
    } catch (e) { console.error('[MOS] Redis read failed:', e.message); }

    if (out == null) {
        // IEM first (skipped for 5 min after it fails), then NOAA's LAMP bulletin, then the last saved result.
        let iemDown = false;
        try { iemDown = !!(await kv.get(DOWN_KEY)); } catch (e) { /* treat as up */ }
        let failed = iemDown;
        if (!iemDown) {
            try { out = await buildMos(icao); }
            catch (e) {
                console.error('[MOS] upstream failed:', e.message);
                failed = true;
                try { await kv.set(DOWN_KEY, 1, { ex: DOWN_TTL }); } catch (e2) { /* ignore */ }
            }
        }
        if (failed) {
            let b = null;
            try { b = await buildMosBackup(icao); } catch (e) { console.error('[MOS] backup failed:', e.message); }
            if (b) {
                try { await kv.set(cacheKey, b, { ex: BACKUP_TTL }); } catch (e) { console.error('[MOS] Redis write failed:', e.message); }
                res.setHeader('Cache-Control', cc);
                return res.status(200).json(b);
            }
            res.setHeader('Cache-Control', 'no-store');
            let last = null;
            try { const h = await kv.get(lastKey); last = typeof h === 'string' ? JSON.parse(h) : h; }
            catch (e2) { console.error('[MOS] Redis read (last) failed:', e2.message); }
            if (last && (last.lamp || last.nbm)) return res.status(200).json({ ...last, stale: true });
            return res.status(502).json({ error: 'MOS source unavailable' });
        }
        try {
            const partial = !!out && _partial.has(out);
            await kv.set(cacheKey, out || { none: true }, { ex: out ? (partial ? PARTIAL_TTL : TTL) : NONE_TTL });
            if (out && !partial) await kv.set(lastKey, out, { ex: STALE_TTL });
        }
        catch (e) { console.error('[MOS] Redis write failed:', e.message); }
    }

    res.setHeader('Cache-Control', cc);
    if (!out || out.none) return res.status(404).json({ error: 'No MOS guidance for this airport (US airports only)', icao });
    return res.status(200).json(out);
}
