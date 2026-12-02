// Same-origin proxy: AWC does not support browser CORS.
export default async function handler(req,res) {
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
