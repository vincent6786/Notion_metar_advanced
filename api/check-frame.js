// Probes a URL to determine whether it can be embedded in an iframe.
// Checks X-Frame-Options and Content-Security-Policy: frame-ancestors headers.
import dns from 'node:dns';
import { isIP } from 'node:net';

const APP_ORIGIN = 'https://metar-advanced.vercel.app';

function setCors(res) {
    const allowed = process.env.ALLOWED_ORIGIN;
    res.setHeader('Access-Control-Allow-Origin', allowed || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (allowed) res.setHeader('Vary', 'Origin');
}

// IPv6 text -> 8 16-bit groups (null when unparsable). Handles "::" and a trailing dotted IPv4.
function ipv6Groups(ip) {
    let h = ip.toLowerCase().split('%')[0];
    const v4 = h.match(/^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (v4) {
        const o = v4.slice(2).map(Number);
        if (o.some(n => n > 255)) return null;
        h = v4[1] + ((o[0] << 8) | o[1]).toString(16) + ':' + ((o[2] << 8) | o[3]).toString(16);
    }
    const halves = h.split('::');
    if (halves.length > 2) return null;
    const head = halves[0] ? halves[0].split(':') : [];
    const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
    let groups;
    if (halves.length === 2) {
        const fill = 8 - head.length - tail.length;
        if (fill < 1) return null;
        groups = [...head, ...Array(fill).fill('0'), ...tail];
    } else groups = head;
    if (groups.length !== 8 || !groups.every(g => /^[0-9a-f]{1,4}$/.test(g))) return null;
    return groups.map(g => parseInt(g, 16));
}

function isPrivateIPv4(a, b, c) {
    if (a === 0 || a === 10 || a === 127) return true;               // 0/8, 10/8, loopback
    if (a === 169 && b === 254) return true;                         // link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && c === 0) return true;               // 192.0.0.0/24
    if (a === 100 && b >= 64 && b <= 127) return true;               // CGNAT 100.64/10
    if (a === 198 && (b === 18 || b === 19)) return true;           // benchmark 198.18/15
    if (a >= 224) return true;                                       // multicast / reserved / broadcast
    return false;
}

// True when an IP string (v4 or v6, no brackets) is private/loopback/link-local/etc.
function isPrivateIp(ip) {
    const s = String(ip || '').toLowerCase();
    if (!s) return true;
    if (!s.includes(':')) {
        const m = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
        if (!m) return true;                                         // not a plain IPv4: refuse
        return isPrivateIPv4(+m[1], +m[2], +m[3]);
    }
    const g = ipv6Groups(s);
    if (!g) return true;
    if (g.slice(0, 7).every(x => x === 0) && g[7] <= 1) return true; // :: and ::1
    if (g.slice(0, 5).every(x => x === 0) && g[5] === 0xffff) return isPrivateIPv4(g[6] >> 8, g[6] & 255, g[7] >> 8); // IPv4-mapped
    if (g.slice(0, 6).every(x => x === 0)) return true;              // IPv4-compatible ::a.b.c.d
    if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every(x => x === 0)) return true; // 64:ff9b::/96 NAT64
    if ((g[0] & 0xfe00) === 0xfc00) return true;                     // fc00::/7
    if ((g[0] & 0xffc0) === 0xfe80) return true;                     // fe80::/10
    if ((g[0] & 0xff00) === 0xff00) return true;                     // multicast
    return false;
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

    if (h.includes(':')) return isPrivateIp(h);                      // IPv6 literal

    // Purely numeric / hex integer hostnames (belt and braces)
    if (/^(0x[0-9a-f]+|\d+)$/.test(h)) return true;

    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return isPrivateIp(h); // IPv4 dotted quad
    return false;
}

// DNS lookup, replaceable in tests via mock.method(dns.promises, 'lookup').
// Resolves the name and rejects when ANY returned address is non-public.
async function resolvesToPublicOnly(hostname) {
    let h = hostname.toLowerCase();
    if (h.startsWith('[') && h.endsWith(']')) return !isPrivateHost(h);
    if (isIP(h)) return !isPrivateHost(h);
    const addrs = await dns.promises.lookup(h, { all: true });
    if (!Array.isArray(addrs) || addrs.length === 0) throw new Error('no address');
    return addrs.every(a => !isPrivateIp(a.address));
}

const portOk = u => u.port === '' || u.port === '80' || u.port === '443';

// A frame-ancestors source list allows us when it has '*' or one of our origins.
function ancestorsAllow(list, origins) {
    return list.trim().split(/\s+/).some(t => t === '*' || origins.includes(t.toLowerCase().replace(/\/$/, '')));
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

    if (isPrivateHost(parsed.hostname) || !portOk(parsed)) {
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
            // Every address the name resolves to must be public (checked again at each hop)
            if (!(await resolvesToPublicOnly(current.hostname))) {
                clearTimeout(tid);
                if (hop === 0) return res.status(400).json({ error: 'Private URLs not allowed' });
                return res.json({ embeddable: false, reason: 'redirect-blocked' });
            }
            const probe = method => fetch(current.href, {
                method,
                headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EFB-FrameCheck/1.0)' },
                redirect: 'manual',
                signal: controller.signal,
            });
            response = await probe('HEAD');
            if (response.status === 405 || response.status === 501) {   // server refuses HEAD: retry once with GET, body unread
                response = await probe('GET');
                try { await response.body?.cancel(); } catch (e) { /* ignore */ }
            }
            if (response.status < 300 || response.status >= 400) break;
            const loc = response.headers.get('Location');
            if (!loc || hop >= 3) { clearTimeout(tid); return res.json({ embeddable: true, redirect: true }); }
            let next;
            try { next = new URL(loc, current); } catch (e) { clearTimeout(tid); return res.json({ embeddable: true, redirect: true }); }
            if (!['http:', 'https:'].includes(next.protocol) || isPrivateHost(next.hostname) || !portOk(next)) {
                clearTimeout(tid);
                return res.json({ embeddable: false, reason: 'redirect-blocked' });
            }
            current = next;
        }
        clearTimeout(tid);
        const finalUrl = current.href;

        const xfo = response.headers.get('X-Frame-Options');
        const csp = response.headers.get('Content-Security-Policy');

        // X-Frame-Options: DENY or SAMEORIGIN (possibly a comma-separated list) block cross-origin embedding
        if (xfo) {
            const vals = xfo.split(',').map(v => v.toUpperCase().trim());
            if (vals.includes('DENY') || vals.includes('SAMEORIGIN')) {
                return res.json({ embeddable: false, reason: 'x-frame-options', finalUrl });
            }
        }

        // CSP frame-ancestors: embeddable only when it lists '*' or this app's origin
        // (or the origin this request came to). Several policies must all allow it.
        if (csp) {
            const host = String((req.headers && req.headers.host) || '').toLowerCase();
            const origins = [APP_ORIGIN, host ? `https://${host}` : null].filter(Boolean);
            for (const m of csp.matchAll(/frame-ancestors\s+([^;,]+)/gi)) {
                if (!ancestorsAllow(m[1], origins)) {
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
