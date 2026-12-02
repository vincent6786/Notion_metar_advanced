// Probes a URL to determine whether it can be embedded in an iframe.
// Checks X-Frame-Options and Content-Security-Policy: frame-ancestors headers.

function setCors(res) {
    const allowed = process.env.ALLOWED_ORIGIN;
    res.setHeader('Access-Control-Allow-Origin', allowed || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (allowed) res.setHeader('Vary', 'Origin');
}

// Reject private/loopback/link-local addresses to prevent SSRF.
// Takes a parsed URL's hostname (WHATWG URL already normalises decimal/hex/octal
// IPv4 forms like 2130706433 or 0x7f000001 to dotted quads).
function isPrivateHost(hostname) {
    let h = String(hostname || '').toLowerCase();
    if (!h) return true;
    if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
    if (h.endsWith('.')) h = h.slice(0, -1);

    if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) return true;

    // IPv6 literals
    if (h.includes(':')) {
        if (h === '::' || h === '::1') return true;
        if (h.startsWith('::ffff:')) return true;                 // IPv4-mapped
        if (/^f[cd][0-9a-f]{0,2}:/.test(h)) return true;          // fc00::/7
        if (/^fe[89ab][0-9a-f]?:/.test(h)) return true;           // fe80::/10
        return false;
    }

    // Purely numeric / hex integer hostnames (belt and braces)
    if (/^(0x[0-9a-f]+|\d+)$/.test(h)) return true;

    // IPv4 dotted quad
    const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (m) {
        const [a, b] = [Number(m[1]), Number(m[2])];
        if (a === 0 || a === 10 || a === 127) return true;
        if (a === 169 && b === 254) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && b === 168) return true;
        if (a === 100 && b >= 64 && b <= 127) return true;
    }
    return false;
}

export default async function handler(req, res) {
    setCors(res);
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

    const { url } = req.query;
    if (!url) return res.status(400).json({ error: 'url required' });

    let parsed;
    try {
        parsed = new URL(url);
    } catch (e) {
        return res.status(400).json({ error: 'Invalid URL' });
    }

    if (!['http:', 'https:'].includes(parsed.protocol)) {
        return res.json({ embeddable: false, reason: 'Unsupported protocol' });
    }

    if (isPrivateHost(parsed.hostname)) {
        return res.status(400).json({ error: 'Private URLs not allowed' });
    }

    try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 6000);

        const response = await fetch(url, {
            method: 'HEAD',
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EFB-FrameCheck/1.0)' },
            redirect: 'manual',
            signal: controller.signal,
        });
        clearTimeout(tid);

        // Redirects are not followed (SSRF); we cannot determine embeddability,
        // so answer optimistically like the error path.
        if (response.status >= 300 && response.status < 400) {
            return res.json({ embeddable: true, redirect: true });
        }

        const xfo = response.headers.get('X-Frame-Options');
        const csp = response.headers.get('Content-Security-Policy');

        // X-Frame-Options: DENY or SAMEORIGIN both block cross-origin embedding
        if (xfo) {
            const v = xfo.toUpperCase().trim();
            if (v === 'DENY' || v === 'SAMEORIGIN') {
                return res.json({ embeddable: false, reason: 'x-frame-options' });
            }
        }

        // CSP frame-ancestors 'none' or a list that excludes wildcards
        if (csp) {
            const match = csp.match(/frame-ancestors\s+([^;]+)/i);
            if (match) {
                const val = match[1].trim();
                if (val === "'none'" || (!val.includes('*') && !val.includes('http'))) {
                    return res.json({ embeddable: false, reason: 'csp-frame-ancestors' });
                }
            }
        }

        return res.json({ embeddable: true });

    } catch (e) {
        // Network error / timeout — optimistically allow; the iframe will show its own error
        return res.json({ embeddable: true });
    }
}
