// API handler tests: call each api/*.js handler with a mock req/res and an
// in-memory Upstash stand-in. No real network or Redis is touched.
// Run: npm test   (Node 22+)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startFakeRedis } from './fake-redis.mjs';

let redis;
let n = 0;

before(async () => {
    redis = await startFakeRedis();
    process.env.KV_REST_API_URL = redis.url;
    process.env.KV_REST_API_TOKEN = 'test-token';
});
after(() => redis.close());

// Fresh module instance each time, so env read at import time is re-read.
const load = name => import(`../api/${name}.js?t=${++n}`).then(m => m.default);

function mockRes() {
    const r = { code: 200, headers: {}, body: undefined };
    return {
        r,
        status(c) { r.code = c; return this; },
        json(b) { r.body = b; return this; },
        send(b) { r.body = b; return this; },
        end() { return this; },
        setHeader(k, v) { r.headers[k.toLowerCase()] = v; },
        getHeader(k) { return r.headers[k.toLowerCase()]; },
    };
}
async function call(name, req = {}) {
    const handler = await load(name);
    const res = mockRes();
    await handler({ method: 'GET', headers: {}, query: {}, socket: {}, ...req }, res);
    return res.r;
}
const ip = n => ({ 'x-vercel-forwarded-for': `203.0.113.${n}` });

// ── weather ───────────────────────────────────────────────────────────────
test('weather: no AVWX key → 503, no cold-start crash', async () => {
    for (let i = 1; i <= 9; i++) delete process.env[`AVWX_KEY_${i}`];
    const r = await call('weather', { query: { station: 'KSFO', type: 'metar' } });
    assert.equal(r.code, 503);
});

test('weather: rejects bad station / type / coordinates before any upstream call', async () => {
    process.env.AVWX_KEY_1 = 'dummy';
    const origFetch = globalThis.fetch;
    let upstream = 0;
    globalThis.fetch = async () => { upstream++; throw new Error('no network in tests'); };
    try {
        for (const query of [
            { station: '../x', type: 'metar' },
            { station: 'KSFO', type: 'evil' },
            { station: '1,2;3', type: 'near' },
            { station: 'a\nb', type: 'search' },
        ]) {
            const r = await call('weather', { query });
            assert.equal(r.code, 400, JSON.stringify(query));
        }
        assert.equal(upstream, 0);
    } finally {
        globalThis.fetch = origFetch;
        delete process.env.AVWX_KEY_1;
    }
});

test('weather: second request within the cache window skips AVWX', async () => {
    process.env.AVWX_KEY_1 = 'dummy';
    const origFetch = globalThis.fetch;
    let avwx = 0;
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);   // fake Redis
        avwx++;
        return new Response(JSON.stringify({ raw: 'RCTP 021230Z 05012KT 9999 FEW020 25/20 Q1015', flight_rules: 'VFR' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try {
        const q = { query: { station: 'RCTP', type: 'metar' }, headers: { 'x-forwarded-for': '203.0.113.40' } };
        let r = await call('weather', q);
        assert.equal(r.code, 200);
        assert.equal(r.headers['x-wx-cache'], 'MISS');
        r = await call('weather', q);
        assert.equal(r.code, 200);
        assert.equal(r.headers['x-wx-cache'], 'HIT');
        assert.equal(r.body.flight_rules, 'VFR');
        assert.equal(avwx, 1, 'AVWX should be called once');
        const hourKeys = [...redis.store.keys()].filter(k => k.startsWith('efb:ratelimit:ip:203.0.113.40'));
        assert.equal(hourKeys.length, 1);
        assert.equal(Number(redis.store.get(hourKeys[0]).v), 1, 'cache hit must not count against the hourly limit');
        const ttl = redis.store.get('efb:wxcache:metar:RCTP');
        assert.ok(ttl && ttl.exp - Date.now() <= 120000, 'METAR cached for at most 2 minutes');
    } finally {
        globalThis.fetch = origFetch;
        delete process.env.AVWX_KEY_1;
    }
});

// ── status (maintenance) ──────────────────────────────────────────────────
test('status: never returns the passcode; POST verifies it and sets bypass cookie', async () => {
    Object.assign(process.env, { MAINTENANCE_MODE: 'true', ADMIN_PASSCODE: 's3cret', MAINTENANCE_BYPASS_KEY: 'bk' });
    try {
        let r = await call('status');
        assert.equal(r.body.maintenance, true);
        assert.ok(!('adminCode' in r.body));

        r = await call('status', { headers: { cookie: 'efb_bypass=bk' } });
        assert.equal(r.body.maintenance, false);

        r = await call('status', { method: 'POST', headers: ip(1), body: { code: 's3cret' } });
        assert.equal(r.code, 200);
        assert.match(r.headers['set-cookie'], /efb_bypass=bk;.*HttpOnly/);

        r = await call('status', { method: 'POST', headers: ip(2), body: { code: 'wrong' } });
        assert.equal(r.code, 401);
    } finally {
        delete process.env.MAINTENANCE_MODE; delete process.env.ADMIN_PASSCODE; delete process.env.MAINTENANCE_BYPASS_KEY;
    }
});

test('status: locks out an IP after 10 wrong passcodes', async () => {
    process.env.ADMIN_PASSCODE = 's3cret';
    try {
        for (let i = 0; i < 10; i++) {
            const r = await call('status', { method: 'POST', headers: ip(3), body: { code: 'nope' } });
            assert.equal(r.code, 401);
        }
        const r = await call('status', { method: 'POST', headers: ip(3), body: { code: 's3cret' } });
        assert.equal(r.code, 429);
    } finally { delete process.env.ADMIN_PASSCODE; }
});

// ── admin endpoints ───────────────────────────────────────────────────────
for (const name of ['access', 'api-stats']) {
    test(`${name}: fails closed when API_ADMIN_PASSWORD is unset`, async () => {
        delete process.env.API_ADMIN_PASSWORD;
        const r = await call(name, { method: 'POST', headers: ip(10), body: { action: 'list' } });
        assert.equal(r.code, 401);
    });
    test(`${name}: wrong password → 401, right password passes the gate`, async () => {
        process.env.API_ADMIN_PASSWORD = 'correct horse';
        try {
            let r = await call(name, { method: 'POST', headers: ip(11), body: { action: 'list', password: 'nope' } });
            assert.equal(r.code, 401);
            r = await call(name, { method: 'POST', headers: ip(12), body: { action: 'list', password: 'correct horse' } });
            assert.notEqual(r.code, 401);
            assert.notEqual(r.code, 429);
        } finally { delete process.env.API_ADMIN_PASSWORD; }
    });
}

// ── settings ──────────────────────────────────────────────────────────────
test('settings: internal keys blocked, _lastUpdated readable, oversized values rejected', async () => {
    let r = await call('settings', { query: { pin: '1234', key: '_registry' } });
    assert.equal(r.code, 400);

    r = await call('settings', { query: { pin: '1234', key: '_lastUpdated' } });
    assert.equal(r.code, 200);

    r = await call('settings', { method: 'POST', body: { pin: '1234', key: 'theme', value: 'x'.repeat(100001) } });
    assert.equal(r.code, 413);

    r = await call('settings', { method: 'POST', body: { pin: '1234', key: 'theme', value: 'dark' } });
    assert.equal(r.code, 200);
    r = await call('settings', { query: { pin: '1234', key: 'theme' } });
    assert.equal(r.body.value, 'dark');
});

// ── map-config ────────────────────────────────────────────────────────────
test('map-config: 503 without key, URL with key, 403 behind the access gate', async () => {
    delete process.env.CARTO_TILE_KEY;
    let r = await call('map-config');
    assert.equal(r.code, 503);

    process.env.CARTO_TILE_KEY = 'testkey_12345';
    try {
        r = await call('map-config');
        assert.equal(r.code, 200);
        assert.match(r.body.tileUrl, /^https:\/\/basemaps\.cartocdn\.com\/.+key=testkey_12345$/);

        process.env.ACCESS_GATE_ENABLED = 'true';
        r = await call('map-config');
        assert.equal(r.code, 403);
    } finally { delete process.env.CARTO_TILE_KEY; delete process.env.ACCESS_GATE_ENABLED; }
});

// ── awos-live ─────────────────────────────────────────────────────────────
test('awos-live: only US ICAO codes accepted', async () => {
    for (const icao of ['RCTP', '../x', 'KS', '']) {
        const r = await call('awos-live', { query: { icao } });
        assert.equal(r.code, 400, icao);
    }
});

test('awos-live: reports availability from the probe and caches it', async () => {
    const origFetch = globalThis.fetch;
    let probes = 0;
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);   // fake Redis
        probes++;
        if (String(url).startsWith('https://kmhr.awos.live/')) return new Response('<title>Airport Weather Advisor® AWOS Live™</title>', { status: 200 });
        throw new TypeError('fetch failed');                                   // no such host
    };
    try {
        let r = await call('awos-live', { query: { icao: 'KMHR' } });
        assert.equal(r.body.available, true);
        assert.equal(r.body.url, 'https://kmhr.awos.live/home');
        r = await call('awos-live', { query: { icao: 'KZZZ' } });
        assert.equal(r.body.available, false);
        const before = probes;
        r = await call('awos-live', { query: { icao: 'KMHR' } });
        assert.equal(r.body.available, true);
        assert.equal(probes, before, 'second KMHR lookup should come from cache');
    } finally { globalThis.fetch = origFetch; }
});

// ── check-frame ───────────────────────────────────────────────────────────
test('check-frame: follows redirects safely and judges the final page', async () => {
    const routes = {
        'https://beta.twatc.net/':  { status: 302, h: { location: 'https://twatc.net/' } },
        'https://twatc.net/':       { status: 200, h: { 'x-frame-options': 'SAMEORIGIN' } },
        'https://ok.example/':      { status: 200, h: {} },
        'https://evil.example/':    { status: 302, h: { location: 'http://169.254.169.254/latest' } },
        'https://loop.example/':    { status: 302, h: { location: 'https://loop.example/' } },
    };
    const origFetch = globalThis.fetch;
    globalThis.fetch = async u => {
        const r = routes[u];
        if (!r) throw new Error('unexpected ' + u);
        return new Response(null, { status: r.status, headers: r.h });
    };
    try {
        const ask = async url => (await call('check-frame', { query: { url } })).body;
        assert.deepEqual(await ask('https://beta.twatc.net/'), { embeddable: false, reason: 'x-frame-options', finalUrl: 'https://twatc.net/' });
        assert.equal((await ask('https://ok.example/')).embeddable, true);
        assert.equal((await ask('https://evil.example/')).reason, 'redirect-blocked');
        assert.equal((await ask('https://loop.example/')).redirect, true);
        const priv = await call('check-frame', { query: { url: 'http://169.254.169.254/' } });
        assert.equal(priv.code, 400);
    } finally { globalThis.fetch = origFetch; }
});
