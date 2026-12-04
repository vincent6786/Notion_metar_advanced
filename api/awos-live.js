import { Redis } from '@upstash/redis';

// Checks whether https://<icao>.awos.live exists (only some US airports have one).
// Missing airports have no DNS/host, so the fetch fails; existing ones return the
// "AWOS Live" web app. Results are cached in Redis and at the Vercel CDN.
const kv = new Redis({
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
});

const US_ICAO = /^(K[A-Z0-9]{3}|P[A-Z]{3})$/;
const TTL_YES = 7 * 86400, TTL_NO = 3 * 86400, TTL_UNKNOWN = 3600;

async function probe(icao) {
    const url = `https://${icao.toLowerCase()}.awos.live/`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
        const res = await fetch(url, { redirect: 'manual', signal: ctrl.signal });
        if (res.status >= 500 || res.status === 429) return null;   // server trouble: unknown, retry later (not "no AWOS" for 3 days)
        if (res.status !== 200) return false;
        const body = (await res.text()).slice(0, 4000);
        return /AWOS Live/i.test(body);
    } catch (e) {
        if (e.name === 'AbortError') return null;   // slow host: unknown, retry later
        return false;                                // DNS/connect failure: no AWOS Live page
    } finally {
        clearTimeout(timer);
    }
}

export default async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const icao = String(req.query.icao || '').trim().toUpperCase();
    if (!US_ICAO.test(icao)) return res.status(400).json({ error: 'US ICAO required (e.g. KMHR)' });

    const cacheKey = `efb:awoslive:${icao}`;
    let available = null;
    try {
        const hit = await kv.get(cacheKey);
        if (hit === 1 || hit === '1') available = true;
        else if (hit === 0 || hit === '0') available = false;
    } catch (e) { console.error('[AWOS Live] Redis read failed:', e.message); }

    if (available === null) {
        available = await probe(icao);
        try {
            if (available === true)  await kv.set(cacheKey, 1, { ex: TTL_YES });
            if (available === false) await kv.set(cacheKey, 0, { ex: TTL_NO });
        } catch (e) { console.error('[AWOS Live] Redis write failed:', e.message); }
    }

    res.setHeader('Cache-Control', available === null
        ? 'no-store'
        : `public, max-age=3600, s-maxage=${available ? TTL_YES : TTL_NO}`);
    return res.status(200).json({
        icao,
        available: available === true,
        unknown: available === null,
        url: available ? `https://${icao.toLowerCase()}.awos.live/home` : null,
    });
}
