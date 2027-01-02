import { Redis } from '@upstash/redis';
import { dbCounted } from './api-stats.js';

// Checks whether https://<icao>.awos.live exists (only some US airports have one).
// Missing airports have no DNS/host, so the fetch fails; existing ones return the
// "AWOS Live" web app. Results are cached in Redis and at the Vercel CDN.
const kv = dbCounted(new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
}));

const US_ICAO = /^(K[A-Z0-9]{3}|P[A-Z]{3})$/;
const TTL_YES = 7 * 86400, TTL_NO = 3 * 86400, TTL_UNKNOWN = 600;   // errors / odd statuses: unknown, retried after at most 10 min

async function probe(icao) {
    const url = `https://${icao.toLowerCase()}.awos.live/`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
        const res = await fetch(url, { redirect: 'manual', signal: ctrl.signal });
        if (res.status === 404) return false;                       // definitive: no such page
        if (res.status !== 200) return null;                        // 3xx/4xx/5xx/429: unknown, retry later (not "no AWOS" for 3 days)
        const body = (await res.text()).slice(0, 4000);
        return /AWOS Live/i.test(body);
    } catch (e) {
        const code = (e && e.cause && e.cause.code) || (e && e.code);
        if (code === 'ENOTFOUND') return false;      // no DNS record: no AWOS Live page
        return null;                                 // timeout / reset / other failure: unknown, retry later
    } finally {
        clearTimeout(timer);
    }
}

export default async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const icao = String(req.query.icao || '').trim().toUpperCase();
    if (!US_ICAO.test(icao)) return res.status(400).json({ error: 'US ICAO required (e.g. KMHR)' });

    const cacheKey = `efb:awoslive:${icao}`;
    let available = null, unknownCached = false;
    try {
        const hit = await kv.get(cacheKey);
        if (hit === 1 || hit === '1') available = true;
        else if (hit === 0 || hit === '0') available = false;
        else if (hit === 'u') { unknownCached = true; }
    } catch (e) { console.error('[AWOS Live] Redis read failed:', e.message); }

    if (available === null && !unknownCached) {
        available = await probe(icao);
        try {
            if (available === true)  await kv.set(cacheKey, 1, { ex: TTL_YES });
            if (available === false) await kv.set(cacheKey, 0, { ex: TTL_NO });
            if (available === null)  await kv.set(cacheKey, 'u', { ex: TTL_UNKNOWN });
        } catch (e) { console.error('[AWOS Live] Redis write failed:', e.message); }
    }

    res.setHeader('Cache-Control', available === null
        ? `public, max-age=60, s-maxage=${TTL_UNKNOWN}`
        : `public, max-age=3600, s-maxage=${available ? TTL_YES : TTL_NO}`);
    return res.status(200).json({
        icao,
        available: available === true,
        unknown: available === null,
        url: available ? `https://${icao.toLowerCase()}.awos.live/home` : null,
    });
}
