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
const ip = n => ({ 'x-vercel-forwarded-for': `203.0.113.${n}`, 'x-forwarded-for': `203.0.113.${n}` });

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

test('settings: batch POST stores every key and stamps _lastUpdated once; old single form still works', async () => {
    const h = ip(61);
    let r = await call('settings', { method: 'POST', headers: h, body: { pin: '5555', items: { efb_temp_unit: 'f', efb_favorites: ['KSFO', 'RCTP'], efb_cities_v47: { a: 1 } } } });
    assert.equal(r.code, 200);
    assert.equal(r.body.count, 3);
    const stamp = r.body.lastUpdated;
    r = await call('settings', { headers: h, query: { pin: '5555' } });
    assert.equal(r.body.found, true);
    assert.equal(r.body.settings.efb_temp_unit, 'f');
    assert.deepEqual(r.body.settings.efb_favorites, ['KSFO', 'RCTP']);
    assert.equal(r.body.lastUpdated, stamp);
    assert.equal(Object.keys(r.body.settings).length, 3);
    // single-key form unchanged
    r = await call('settings', { method: 'POST', headers: h, body: { pin: '5555', key: 'efb_theme', value: 'dark' } });
    assert.equal(r.code, 200);
    r = await call('settings', { headers: h, query: { pin: '5555', key: 'efb_theme' } });
    assert.equal(r.body.value, 'dark');
});

test('settings: batch POST rejects reserved keys, too many keys, oversize values and total size', async () => {
    const h = ip(62);
    const post = items => call('settings', { method: 'POST', headers: h, body: { pin: '5556', items } });
    assert.equal((await post({ ok: 1, _registry: 'x' })).code, 400);
    assert.equal((await post({ '_lastUpdated': 'x' })).code, 400);
    assert.equal((await post({ 'bad key!': 1 })).code, 400);
    assert.equal((await post({})).code, 400);
    assert.equal((await post([1, 2])).code, 400);
    const many = {}; for (let i = 0; i < 51; i++) many['k' + i] = i;
    assert.equal((await post(many)).code, 400);
    assert.equal((await post({ big: 'x'.repeat(100001) })).code, 413);
    const total = { a: 'x'.repeat(90000), b: 'x'.repeat(90000), c: 'x'.repeat(90000), d: 'x'.repeat(90000) };
    assert.equal((await post(total)).code, 413);
    // nothing was written by any rejected batch
    const r = await call('settings', { headers: h, query: { pin: '5556' } });
    assert.equal(r.body.found, false);
});

test('settings: strict limit protects PINs with no data; PINs with data get the sync limit', async () => {
    process.env.PIN_HOURLY_LIMIT = '2';
    try {
        // brand-new PIN: guessing / creating a backup is blocked on the 3rd request from one IP
        const g = ip(63);
        const codes = [];
        for (let i = 0; i < 3; i++) codes.push((await call('settings', { headers: g, query: { pin: '7001' } })).code);
        assert.deepEqual(codes, [200, 200, 429]);

        // existing PIN: not blocked by the strict limit
        const e = ip(64);
        let r = await call('settings', { method: 'POST', headers: e, body: { pin: '7002', items: { efb_temp_unit: 'c' } } });
        assert.equal(r.code, 200);   // 1st strict hit (creates the backup)
        for (let i = 0; i < 6; i++) {
            r = await call('settings', { headers: e, query: { pin: '7002' } });
            assert.equal(r.code, 200, 'request ' + i);
        }
        // ...but the sync limit still applies
        process.env.PIN_SYNC_HOURLY_LIMIT = '3';
        r = await call('settings', { headers: e, query: { pin: '7002' } });   // new module instance, fresh read of env; counter already 7 → blocked
        assert.equal(r.code, 429);
    } finally { delete process.env.PIN_HOURLY_LIMIT; delete process.env.PIN_SYNC_HOURLY_LIMIT; }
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

// ── obs-history ───────────────────────────────────────────────────────────
const obsUpstream = [
    { icaoId: 'RCTP', obsTime: 1800003600, temp: 19, dewp: 18, wdir: 170, wspd: 3, visib: '6+', altim: 1021, fltCat: 'MVFR',
      clouds: [{ cover: 'FEW', base: 1500 }, { cover: 'BKN', base: 2500 }, { cover: 'OVC', base: 4000 }] },
    { icaoId: 'RCTP', obsTime: 1800000000, temp: 20, dewp: 18, wdir: 180, wspd: 8, wgst: 15, visib: 2.5, altim: 1020, fltCat: 'IFR', clouds: [{ cover: 'CLR' }] },
];

test('obs-history: rejects bad ICAO', async () => {
    for (const icao of ['', 'RC', 'RCTPX', '../x', 'RC-P']) {
        const r = await call('obs-history', { query: { icao } });
        assert.equal(r.code, 400, icao);
    }
});

test('obs-history: maps, sorts oldest first, and serves the second call from cache', async () => {
    const origFetch = globalThis.fetch;
    let upstream = 0;
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        upstream++;
        assert.match(String(url), /^https:\/\/aviationweather\.gov\/api\/data\/metar\?ids=OBSA&format=json&hours=7/);
        return new Response(JSON.stringify(obsUpstream), { status: 200 });
    };
    try {
        let r = await call('obs-history', { query: { icao: 'obsa' } });
        assert.equal(r.code, 200);
        assert.equal(r.headers['cache-control'], 'public, s-maxage=300');
        const o = r.body.obs;
        assert.equal(o.length, 2);
        assert.equal(o[0].t, new Date(1800000000 * 1000).toISOString());
        assert.equal(o[0].visSM, 2.5);
        assert.equal(o[0].ceilFt, null);
        assert.equal(o[0].wgst, 15);
        assert.equal(o[1].visSM, 6);
        assert.equal(o[1].ceilFt, 2500);
        assert.equal(o[1].cat, 'MVFR');
        assert.equal(o[1].altim, 1021);
        const before = upstream;
        r = await call('obs-history', { query: { icao: 'OBSA' } });
        assert.equal(r.code, 200);
        assert.equal(r.body.obs.length, 2);
        assert.equal(upstream, before, 'second lookup should come from cache');
        assert.ok(redis.store.has('efb:obs:OBSA'), 'cached under efb:obs:{ICAO}');
    } finally { globalThis.fetch = origFetch; }
});

test('obs-history: 502 when upstream fails', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        return new Response('nope', { status: 503 });
    };
    try {
        const r = await call('obs-history', { query: { icao: 'OBSB' } });
        assert.equal(r.code, 502);
        assert.ok(r.body.error);
    } finally { globalThis.fetch = origFetch; }
});

test('obs-history: 403 without a valid access code when the gate is on', async () => {
    process.env.ACCESS_GATE_ENABLED = 'true';
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        return new Response(JSON.stringify(obsUpstream), { status: 200 });
    };
    try {
        let r = await call('obs-history', { query: { icao: 'OBSC' } });
        assert.equal(r.code, 403);
        addUser('OBSTEST1');
        r = await call('obs-history', { query: { icao: 'OBSC' }, headers: { 'x-access-code': 'OBSTEST1' } });
        assert.equal(r.code, 200);
    } finally { globalThis.fetch = origFetch; delete process.env.ACCESS_GATE_ENABLED; }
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

// ── per-user usage counters & hourly limits ───────────────────────────────
const today = () => new Date().toISOString().slice(0, 10);
const val = k => Number(redis.store.get(k)?.v ?? 0);
const settle = () => new Promise(r => setTimeout(r, 80));
const addUser = (code, extra = {}) =>
    redis.store.set(`efb:users:${code}`, { v: JSON.stringify({ name: code, active: true, ...extra }), exp: 0 });
const rlKeys = (prefix) => [...redis.store.keys()].filter(k => k.startsWith(prefix));

async function withWx(fn) {
    process.env.AVWX_KEY_1 = 'dummy';
    process.env.ACCESS_GATE_ENABLED = 'true';
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        return new Response(JSON.stringify({ raw: 'X', flight_rules: 'VFR' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try { await fn(); }
    finally {
        globalThis.fetch = origFetch;
        delete process.env.AVWX_KEY_1; delete process.env.ACCESS_GATE_ENABLED;
        delete process.env.ACCESS_HOURLY_LIMIT; delete process.env.IP_HOURLY_LIMIT;
    }
}
const wx = (code, station, ipAddr = '198.51.100.1') =>
    call('weather', { query: { station, type: 'metar' }, headers: { 'x-access-code': code, 'x-forwarded-for': ipAddr } });

test('weather usage: miss counts calls+avwx, cache hit counts calls+cached only and no rate-limit', async () => {
    await withWx(async () => {
        addUser('USRA-01');
        let r = await wx('USRA-01', 'KAAA');
        assert.equal(r.headers['x-wx-cache'], 'MISS');
        await settle();
        const d = today();
        assert.equal(val(`efb:users:USRA-01:calls:${d}`), 1);
        assert.equal(val(`efb:users:USRA-01:avwx:${d}`), 1);
        assert.equal(val(`efb:users:USRA-01:cached:${d}`), 0);
        const hourKey = rlKeys('efb:ratelimit:user:USRA-01:')[0];
        assert.equal(val(hourKey), 1);

        r = await wx('USRA-01', 'KAAA');
        assert.equal(r.headers['x-wx-cache'], 'HIT');
        await settle();
        assert.equal(val(`efb:users:USRA-01:calls:${d}`), 2);
        assert.equal(val(`efb:users:USRA-01:cached:${d}`), 1);
        assert.equal(val(`efb:users:USRA-01:avwx:${d}`), 1);
        assert.equal(val(hourKey), 1, 'cache hit must not touch the hourly counter');
    });
});

test('weather limits: over the limit → 429, blocked counted, calls not; per-user hourly_limit', async () => {
    await withWx(async () => {
        process.env.ACCESS_HOURLY_LIMIT = '1000';
        addUser('USRB-01', { hourly_limit: 3 });
        addUser('USRC-01');
        for (let i = 0; i < 3; i++) assert.equal((await wx('USRB-01', `KB0${i}`)).code, 200);
        const r = await wx('USRB-01', 'KB09');
        assert.equal(r.code, 429);
        assert.equal(r.body.limit, 3);
        assert.equal(r.body.by, 'user');
        await settle();
        const d = today();
        assert.equal(val(`efb:users:USRB-01:blocked:${d}`), 1);
        assert.equal(val(`efb:users:USRB-01:calls:${d}`), 3);
        // user without hourly_limit uses the default and is not blocked
        for (let i = 0; i < 5; i++) assert.equal((await wx('USRC-01', `KC0${i}`)).code, 200);
        assert.equal(val(`efb:users:USRC-01:blocked:${d}`), 0);
    });
});

test('weather limits: a valid user is not blocked by the IP backstop', async () => {
    await withWx(async () => {
        process.env.IP_HOURLY_LIMIT = '2';
        addUser('USRD-01');
        for (let i = 0; i < 3; i++) assert.equal((await wx('USRD-01', `KD0${i}`, '198.51.100.77')).code, 200);
        assert.equal(rlKeys('efb:ratelimit:ip:198.51.100.77').length, 0);
    });
});

test('access: hourly_limit validated on update, listed with usage fields', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    try {
        addUser('USRE-01');
        await kv_sadd('USRE-01');
        const adm = (body, n) => call('access', { method: 'POST', headers: ip(n), body: { password: 'pw', ...body } });
        let r = await adm({ action: 'update', code: 'USRE-01', hourly_limit: 5 }, 20);
        assert.equal(r.code, 400);
        r = await adm({ action: 'update', code: 'USRE-01', hourly_limit: 500 }, 21);
        assert.equal(r.code, 200);
        r = await adm({ action: 'list' }, 22);
        const u = r.body.users.find(x => x.code === 'USRE-01');
        assert.equal(u.hourly_limit, 500);
        for (const f of ['cached_today', 'avwx_today', 'blocked_today', 'used_this_hour', 'calls_today']) assert.equal(u[f], 0, f);
        assert.ok(r.body.default_hourly_limit > 0);
        r = await adm({ action: 'update', code: 'USRE-01', hourly_limit: '' }, 23);
        r = await adm({ action: 'list' }, 24);
        assert.equal(r.body.users.find(x => x.code === 'USRE-01').hourly_limit, null);
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});
function kv_sadd(code) {
    const e = redis.store.get('efb:users:_registry') || { v: [], exp: 0 };
    if (!e.v.includes(code)) e.v.push(code);
    redis.store.set('efb:users:_registry', e);
}
