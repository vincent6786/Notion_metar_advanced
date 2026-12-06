import { Redis } from '@upstash/redis';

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
const kv = new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
});

const TTL = 600;            // LAMP has a new run every hour: 10 min keeps the shown run at most ~10 min behind IEM
const NONE_TTL = 6 * 3600;  // "no MOS for this airport" rarely changes
const IEM = 'https://mesonet.agron.iastate.edu/api/1/mos.json';
// Last good result per airport, kept longer than the cache: served (marked stale) only while IEM is down.
// The app shows how old the run is and hides hours already past. 12 h of a LAMP run still covers ~26 h ahead.
const STALE_TTL = 12 * 3600;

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
    return {
        icao,
        lamp: lamp.length ? { run: run(lav.value), rows: lamp } : null,
        nbm: nbm.length ? { run: run(nbs.value), rows: nbm } : null,
        source: 'NWS model guidance via Iowa Environmental Mesonet (Iowa State University)',
        fetched: new Date().toISOString(),
    };
}

export default async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const icao = String(req.query.icao || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(icao)) return res.status(400).json({ error: 'ICAO required (e.g. KSFO)' });

    if (process.env.ACCESS_GATE_ENABLED === 'true' && !(await hasValidAccess(req.headers['x-access-code']))) {
        res.setHeader('Cache-Control', 'private, no-store');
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
        try {
            out = await buildMos(icao);
        } catch (e) {
            console.error('[MOS] upstream failed:', e.message);
            res.setHeader('Cache-Control', 'no-store');
            let last = null;
            try { const h = await kv.get(lastKey); last = typeof h === 'string' ? JSON.parse(h) : h; }
            catch (e2) { console.error('[MOS] Redis read (last) failed:', e2.message); }
            if (last && (last.lamp || last.nbm)) return res.status(200).json({ ...last, stale: true });
            return res.status(502).json({ error: 'MOS source unavailable' });
        }
        try {
            await kv.set(cacheKey, out || { none: true }, { ex: out ? TTL : NONE_TTL });
            if (out) await kv.set(lastKey, out, { ex: STALE_TTL });
        }
        catch (e) { console.error('[MOS] Redis write failed:', e.message); }
    }

    res.setHeader('Cache-Control', cc);
    if (!out || out.none) return res.status(404).json({ error: 'No MOS guidance for this airport (US airports only)', icao });
    return res.status(200).json(out);
}
