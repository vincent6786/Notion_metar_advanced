// ── D-ATIS proxy (datis.clowd.io) ─────────────────────────────────────────
// As of v5.1.7 we no longer scrape atis.guru server-side — Cloudflare keeps
// 403-ing Vercel's egress IPs regardless of UA / Sec-Fetch headers. atis.guru
// is now loaded by the client browser in an iframe, which uses the user's
// residential IP and just works.
//
// What's left here: a thin proxy to datis.clowd.io — a documented community
// FAA D-ATIS mirror. JSON-only, permissive CORS, no UA gating. US airports
// only. We proxy through the backend (rather than have the client hit it
// directly) so we keep the existing access-code gate and per-user / per-IP
// hourly rate limit consistent across all weather data routes.

import { Redis } from '@upstash/redis';
import { identify, clientIp, admit, admitUpstream, countAttempt, recordOutcome, rejectLimit, sharedWeather, trafficError } from '../lib/weather-traffic.mjs';

const kv = new Redis({
    url:   process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
});

function setCors(res) {
    const allowed = process.env.ALLOWED_ORIGIN;
    res.setHeader('Access-Control-Allow-Origin', allowed || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-access-code');
    if (allowed) res.setHeader('Vary', 'Origin');
}

function extractLetter(text) {
    if (!text) return null;
    const m = text.match(/INFORMATION\s+([A-Z])\b/i) || text.match(/ATIS\s+([A-Z])\b/);
    return m ? m[1].toUpperCase() : null;
}

// Wrap datis.clowd.io into the same { arrival, departure, single, raw }
// shape the frontend already knows how to render.
function shapeClowdResponse(station, items) {
    let arrival = null, departure = null, single = null;
    for (const it of items) {
        if (!it || !it.datis) continue;
        const block = {
            letter: (it.code || extractLetter(it.datis) || null),
            issued: null,
            text:   it.datis.trim(),
        };
        const type = (it.type || '').toLowerCase();
        if      (type === 'arr' && !arrival)    arrival   = block;
        else if (type === 'dep' && !departure)  departure = block;
        else if (!single)                       single    = block;
    }
    if (!arrival && !departure && !single) return null;
    const flat = [];
    if (arrival)   flat.push(`ARRIVAL ATIS ${arrival.letter || ''}\n${arrival.text}`.trim());
    if (departure) flat.push(`DEPARTURE ATIS ${departure.letter || ''}\n${departure.text}`.trim());
    if (single)    flat.push(single.text);
    return {
        station,
        letter:   arrival?.letter || single?.letter || departure?.letter || null,
        issued:   null,
        arrival, departure, single,
        raw:      flat.join('\n\n'),
        source:   'datis.clowd.io',
        fetched:  Date.now(),
    };
}

export default async function handler(req,res) {
    setCors(res);
    res.setHeader('Cache-Control','no-store');
    if(req.method==='OPTIONS') return res.status(200).end();
    if(req.method!=='GET') return res.status(405).json({error:'Method not allowed'});
    const station=typeof req.query.station==='string'?req.query.station.trim().toUpperCase():'';
    if(!/^[A-Z0-9]{3,4}$/.test(station)) return res.status(400).json({error:'Invalid station'});
    let outcome='failed';
    try {
        const code=await identify(kv,req);
        if(process.env.ACCESS_GATE_ENABLED==='true'&&!code) {
            outcome='unauthorized';
            return res.status(403).json({error:'Invalid or missing access code'});
        }
        await countAttempt(kv,code);
        const ip=clientIp(req);
        const admission=await admit(kv,code,ip);
        if(!admission.allowed) {
            outcome='limited_'+admission.by;
            return rejectLimit(res,admission);
        }
        const result=await sharedWeather(kv,'atis',station,30,async()=>{
            const upstreamAdmission=await admitUpstream(kv,code,ip);
            if(!upstreamAdmission.allowed) throw Object.assign(trafficError(429,'WEATHER_RATE_LIMIT','Upstream admission limited'),{rl:upstreamAdmission});
            const diag={tried:[]};
            const infoResult=await tryAtisInfo(station,diag);
            if(infoResult) return {...infoResult,_diag:diag};
            const clowdResult=await tryClowdIo(station,diag);
            if(clowdResult) return {...clowdResult,_diag:diag};
            return {error:'D-ATIS unavailable',station,detail:diag.tried.map(t=>t.source+': '+(t.detail||'no data')).join(' · '),status:diag.tried.find(t=>typeof t.status==='number')?.status||null,source:null,fetched:Date.now(),_diag:diag};
        });
        outcome=result.data.error?'failed':result.hit?'cache_hit':'upstream_success';
        res.setHeader('X-Weather-Cache',result.hit?'HIT':'MISS');
        return res.status(200).json(result.data);
    } catch(error) {
        if(error.rl){outcome='limited_'+error.rl.by;return rejectLimit(res,error.rl);}
        outcome=error.code==='WEATHER_BUSY'?'busy':'failed';
        console.error('[ATIS API]',error.code||'SERVICE_UNAVAILABLE',error.message);
        return res.status(503).json({error:'D-ATIS temporarily unavailable',code:error.code||'SERVICE_UNAVAILABLE'});
    } finally {
        await recordOutcome(kv,'atis',outcome);
    }
}

// ── Source: atis.info ────────────────────────────────────────────────────
// Successor to datis.clowd.io for FAA D-ATIS aggregation. Same project,
// new home. Tried first.
//
// Expected response shape (inherited from the clowd.io implementation):
//   GET /api/<ICAO>
//   → 200 [{ airport, type: "arr"|"dep"|"combined", code, datis }, ...]
//   → 404 / {error:"..."} for unknown ICAO
// If atis.info uses a different shape, the parser falls through and we try
// clowd.io. The Vercel logs will show the body snippet so we can adapt.
async function tryAtisInfo(station, diag) {
    const url = `https://atis.info/api/${station}`;
    const t0 = Date.now();
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 7000);
    try {
        const r = await fetch(url, {
            headers: {
                'Accept':     'application/json',
                'User-Agent': 'Mozilla/5.0 METAR-GO-EFB',
            },
            signal: ctrl.signal,
        });
        clearTimeout(tid);
        const ms = Date.now() - t0;
        if (!r.ok) {
            diag.tried.push({ source: 'atis.info', status: r.status, detail: `HTTP ${r.status}`, ms });
            return null;
        }
        const text = await r.text();
        let data;
        try { data = JSON.parse(text); } catch(e) {
            console.warn(`[ATIS] ${station} atis.info non-JSON response. First 240:`, text.slice(0, 240).replace(/\s+/g, ' '));
            diag.tried.push({ source: 'atis.info', status: 200, detail: 'non-JSON response', ms });
            return null;
        }
        if (!data || (!Array.isArray(data) && data.error)) {
            diag.tried.push({ source: 'atis.info', status: 200, detail: (data && data.error) || 'no data', ms });
            return null;
        }
        const items  = Array.isArray(data) ? data : [data];
        const shaped = shapeClowdResponse(station, items);   // identical shape to clowd.io
        if (!shaped) {
            console.warn(`[ATIS] ${station} atis.info items but no usable datis:`, JSON.stringify(items).slice(0, 240));
            diag.tried.push({ source: 'atis.info', status: 200, detail: 'no usable datis text', ms });
            return null;
        }
        // Tag the source so the frontend label updates correctly.
        shaped.source = 'atis.info';
        diag.tried.push({ source: 'atis.info', status: 200, detail: 'ok', ms });
        return shaped;
    } catch(err) {
        clearTimeout(tid);
        const detail = err.name === 'AbortError' ? 'timeout' : (err.message || 'fetch error');
        console.warn(`[ATIS] ${station} atis.info failed:`, detail);
        diag.tried.push({ source: 'atis.info', detail, ms: Date.now() - t0 });
        return null;
    }
}

// ── Source: datis.clowd.io ───────────────────────────────────────────────
// Fallback for when atis.info is down or returns nothing. Same JSON shape.
async function tryClowdIo(station, diag) {
    const url = `https://datis.clowd.io/api/${station}`;
    const t0 = Date.now();
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 7000);
    try {
        const r = await fetch(url, {
            headers: {
                'Accept':     'application/json',
                'User-Agent': 'Mozilla/5.0 METAR-GO-EFB',
            },
            signal: ctrl.signal,
        });
        clearTimeout(tid);
        const ms = Date.now() - t0;
        if (!r.ok) {
            diag.tried.push({ source: 'datis.clowd.io', status: r.status, detail: `HTTP ${r.status}`, ms });
            return null;
        }
        const data = await r.json().catch(() => null);
        if (!data || (!Array.isArray(data) && data.error)) {
            diag.tried.push({ source: 'datis.clowd.io', status: 200, detail: (data && data.error) || 'no data', ms });
            return null;
        }
        const items  = Array.isArray(data) ? data : [data];
        const shaped = shapeClowdResponse(station, items);
        if (!shaped) {
            diag.tried.push({ source: 'datis.clowd.io', status: 200, detail: 'no usable datis text', ms });
            return null;
        }
        diag.tried.push({ source: 'datis.clowd.io', status: 200, detail: 'ok', ms });
        return shaped;
    } catch(err) {
        clearTimeout(tid);
        const detail = err.name === 'AbortError' ? 'timeout' : (err.message || 'fetch error');
        console.warn(`[ATIS] ${station} clowd.io failed:`, detail);
        diag.tried.push({ source: 'datis.clowd.io', detail, ms: Date.now() - t0 });
        return null;
    }
}
