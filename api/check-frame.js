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

        // Follow redirects manually (max 3 hops) so every hop is re-checked against
        // the private-host blocklist — automatic following would bypass it (SSRF).
        // The final page's headers decide embeddability (e.g. beta.twatc.net →
        // twatc.net, which sends X-Frame-Options).
        let current = parsed;
        let response;
        for (let hop = 0; ; hop++) {
            response = await fetch(current.href, {
                method: 'HEAD',
                headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EFB-FrameCheck/1.0)' },
                redirect: 'manual',
                signal: controller.signal,
            });
            if (response.status < 300 || response.status >= 400) break;
            const loc = response.headers.get('Location');
            if (!loc || hop >= 3) { clearTimeout(tid); return res.json({ embeddable: true, redirect: true }); }
            let next;
            try { next = new URL(loc, current); } catch (e) { clearTimeout(tid); return res.json({ embeddable: true, redirect: true }); }
            if (!['http:', 'https:'].includes(next.protocol) || isPrivateHost(next.hostname)) {
                clearTimeout(tid);
                return res.json({ embeddable: false, reason: 'redirect-blocked' });
            }
            current = next;
        }
        clearTimeout(tid);
        const finalUrl = current.href;

        const xfo = response.headers.get('X-Frame-Options');
        const csp = response.headers.get('Content-Security-Policy');

        // X-Frame-Options: DENY or SAMEORIGIN both block cross-origin embedding
        if (xfo) {
            const v = xfo.toUpperCase().trim();
            if (v === 'DENY' || v === 'SAMEORIGIN') {
                return res.json({ embeddable: false, reason: 'x-frame-options', finalUrl });
            }
        }

        // CSP frame-ancestors 'none' or a list that excludes wildcards
        if (csp) {
            const match = csp.match(/frame-ancestors\s+([^;]+)/i);
            if (match) {
                const val = match[1].trim();
                if (val === "'none'" || (!val.includes('*') && !val.includes('http'))) {
                    return res.json({ embeddable: false, reason: 'csp-frame-ancestors', finalUrl });
                }
            }
        }

        return res.json({ embeddable: true, finalUrl });

    } catch (e) {
        // Network error / timeout — optimistically allow; the iframe will show its own error
        return res.json({ embeddable: true });
    }
}
