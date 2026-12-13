// Minimal in-memory stand-in for the Upstash Redis REST API, for tests only.
// Supports the commands the api/ handlers use, on both "/" (single command)
// and "/pipeline" / "/multi-exec" (array of commands).
import http from 'node:http';

export function startFakeRedis() {
    const store = new Map();          // key -> { v, exp }
    const now = () => Date.now();
    const live = k => {
        const e = store.get(k);
        if (!e) return undefined;
        if (e.exp && e.exp <= now()) { store.delete(k); return undefined; }
        return e;
    };
    const toNum = v => Number(v ?? 0);

    function run([cmd, ...args]) {
        const c = String(cmd).toLowerCase();
        const k = args[0];
        switch (c) {
            case 'get':    return live(k)?.v ?? null;
            case 'set': {
                const opts = args.slice(2).map(String);
                let exp = 0;
                const ex = opts.findIndex(o => o.toLowerCase() === 'ex');
                if (ex >= 0) exp = now() + Number(opts[ex + 1]) * 1000;
                if (opts.some(o => o.toLowerCase() === 'nx') && live(k)) return null;   // SET … NX: only when the key is new
                store.set(k, { v: args[1], exp });
                return 'OK';
            }
            case 'del':    { let n = 0; for (const key of args) if (store.delete(key)) n++; return n; }
            case 'incr':   { const e = live(k); const v = toNum(e?.v) + 1; store.set(k, { v: String(v), exp: e?.exp || 0 }); return v; }
            case 'incrby': { const e = live(k); const v = toNum(e?.v) + Number(args[1]); store.set(k, { v: String(v), exp: e?.exp || 0 }); return v; }
            case 'expire': { const e = live(k); if (!e) return 0; e.exp = now() + Number(args[1]) * 1000; return 1; }
            case 'ttl':    { const e = live(k); if (!e) return -2; return e.exp ? Math.ceil((e.exp - now()) / 1000) : -1; }
            case 'exists': return args.filter(key => live(key)).length;
            case 'sadd':   { const e = live(k) || { v: [], exp: 0 }; let n = 0; for (const m of args.slice(1)) if (!e.v.includes(m)) { e.v.push(m); n++; } store.set(k, e); return n; }
            case 'srem':   { const e = live(k); if (!e) return 0; const before = e.v.length; e.v = e.v.filter(m => !args.slice(1).includes(m)); return before - e.v.length; }
            case 'smembers': return live(k)?.v ?? [];
            case 'mget':   return args.map(key => live(key)?.v ?? null);
            case 'keys':   return [...store.keys()].filter(key => live(key));
            case 'lpush':  { const e = live(k) || { v: [], exp: 0 }; e.v.unshift(...args.slice(1)); store.set(k, e); return e.v.length; }
            case 'ltrim':  { const e = live(k); if (e) e.v = e.v.slice(Number(args[1]), Number(args[2]) + 1); return 'OK'; }
            case 'llen':   { const e = live(k); return e ? e.v.length : 0; }
            case 'lrange': { const e = live(k); if (!e) return []; const end = Number(args[2]); return e.v.slice(Number(args[1]), end < 0 ? undefined : end + 1); }
            case 'hincrby': { const e = live(k) || { v: {}, exp: 0 }; if (typeof e.v !== 'object' || Array.isArray(e.v)) e.v = {}; e.v[args[1]] = String(toNum(e.v[args[1]]) + Number(args[2])); store.set(k, e); return Number(e.v[args[1]]); }
            case 'hgetall': { const e = live(k); if (!e || typeof e.v !== 'object' || Array.isArray(e.v)) return []; return Object.entries(e.v).flat(); }
            case 'ping':   return 'PONG';
            default:       throw new Error(`fake-redis: unsupported command ${cmd}`);
        }
    }

    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', d => { body += d; });
        req.on('end', () => {
            let payload;
            try { payload = JSON.parse(body || '[]'); } catch { payload = []; }
            const one = cmd => { try { return { result: run(cmd) }; } catch (e) { return { error: e.message }; } };
            const isBatch = /\/(pipeline|multi-exec)/.test(req.url);
            const out = isBatch ? payload.map(one) : one(payload);
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(out));
        });
    });

    return new Promise(resolve => {
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ url: `http://127.0.0.1:${port}`, store, close: () => server.close() });
        });
    });
}
