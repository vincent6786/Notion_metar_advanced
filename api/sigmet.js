// AWC advisory proxy. Client bbox is west,south,east,north.
// SIGMET and G-AIRMET are distinct products; Alaska AIRMETs are separate.
// https://aviationweather.gov/data/api/
export function normalizeAdvisory(item, product) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Malformed AWC advisory');
    const hazard = item.hazard ?? item.phenomenon ?? item.hazType ?? '';
    const raw = item.rawSigmet ?? item.rawAirSigmet ?? item.rawMessage ?? item.rawAirmet ?? item.rawText ?? '';
    if (!hazard && !raw) throw new Error('Unrecognized AWC advisory schema');
    const asTime = value => typeof value === 'number' ? new Date(value < 1e12 ? value * 1000 : value).toISOString() : value;
    return {
        ...item,
        airSigmetType: product === 'sigmet' ? 'SIGMET' : 'AIRMET',
        product: product === 'gairmet' ? 'G-AIRMET' : product.toUpperCase(),
        hazard: String(hazard),
        validTimeFrom: asTime(item.validTimeFrom ?? item.validTime ?? item.valid_time_from ?? item.validtime),
        validTimeTo: asTime(item.validTimeTo ?? item.valid_time_to),
        altitudeLow1: item.altitudeLow1 ?? item.altitudeLow ?? item.base,
        altitudeHi1: item.altitudeHi1 ?? item.altitudeHi ?? item.top,
        rawAirSigmet: String(raw || [item.dueTo, item.severity, item.forecast].filter(Boolean).join(' · '))
    };
}
export function awcBbox(value) {
    const parts = String(value ?? '').split(',');
    if (parts.length !== 4 || parts.some(p => !p.trim() || !Number.isFinite(Number(p)))) throw new Error('Invalid bbox');
    const [w,s,e,n] = parts.map(Number);
    if (w < -180 || e > 180 || s < -90 || n > 90 || w >= e || s >= n) throw new Error('Invalid bbox');
    // AWC uses minLat,minLon,maxLat,maxLon.
    return [s,w,n,e].map(v => v.toFixed(2)).join(',');
}
export async function fetchProduct(product, bbox, fetcher = fetch) {
    const query = new URLSearchParams({format:'json', bbox});
    const response = await fetcher('https://aviationweather.gov/api/data/' + product + '?' + query, {
        headers: {'User-Agent':'METAR-GO/5.7.2-preview','Accept':'application/json'},
        signal: AbortSignal.timeout(8000)
    });
    if (response.status === 204) return [];
    if (!response.ok) throw new Error('AWC ' + product + ' HTTP ' + response.status);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error('Invalid AWC ' + product + ' response');
    if (data.length >= 400) throw new Error('AWC result limit reached; completeness unknown');
    return data.map(item => normalizeAdvisory(item, product));
}
// Same-origin proxy: AWC does not support browser CORS.
async function airportHandler(req,res) {
    res.setHeader('Cache-Control','no-store');
    if (req.method !== 'GET') return res.status(405).json({error:'Method not allowed'});
    const ids = String(req.query.ids ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(ids)) return res.status(400).json({error:'Invalid airport'});
    try {
        const response = await fetch('https://aviationweather.gov/api/data/airport?' + new URLSearchParams({ids,format:'json'}), {
            headers:{'User-Agent':'METAR-GO/5.7.2-preview','Accept':'application/json'},
            signal:AbortSignal.timeout(8000)
        });
        if (response.status === 204) return res.status(200).json([]);
        if (!response.ok) throw new Error('AWC HTTP ' + response.status);
        const items = await response.json();
        if (!Array.isArray(items)) throw new Error('Invalid AWC airport response');
        res.setHeader('Cache-Control','s-maxage=3600, must-revalidate');
        return res.status(200).json(items);
    } catch(e) { return res.status(502).json({error:'AWC airport data unavailable'}); }
}

export default async function handler(req, res) {
    const allowed = process.env.ALLOWED_ORIGIN;
    res.setHeader('Access-Control-Allow-Origin', allowed || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-access-code');
    if (allowed) res.setHeader('Vary', 'Origin');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') return res.status(405).json({error:'Method not allowed'});
    if (req.query.ids !== undefined) return airportHandler(req,res);
    let bbox;
    try { bbox = awcBbox(req.query.bbox); }
    catch(e) { return res.status(400).json({error:e.message}); }
    try {
        const [sigmets, gairmets, airmets] = await Promise.all([
            fetchProduct('sigmet', bbox), fetchProduct('gairmet', bbox), fetchProduct('airmet', bbox)
        ]);
        res.setHeader('Cache-Control','s-maxage=60, must-revalidate');
        return res.status(200).json([...sigmets,...gairmets,...airmets]);
    } catch(e) {
        console.error('[AWC advisory]', e.message);
        return res.status(502).json({error:'Advisory data unavailable or incomplete', details:e.message});
    }
}
