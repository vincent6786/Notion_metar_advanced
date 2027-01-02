// API handler tests: call each api/*.js handler with a mock req/res and an
// in-memory Upstash stand-in. No real network or Redis is touched.
// Run: npm test   (Node 22+)
import { test, before, after, mock } from 'node:test';
import dns from 'node:dns';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { startFakeRedis } from './fake-redis.mjs';

let redis;
let n = 0;

before(async () => {
    redis = await startFakeRedis();
    process.env.KV_REST_API_URL = redis.url;
    process.env.KV_REST_API_TOKEN = 'test-token';
    process.env.DB_COUNT_EVERY = '0';     // the handlers count their database commands by chance: off here, except in the tests about it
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
test('weather: Redis errors in AVWX key bookkeeping do not fail the request or burn other keys', async () => {
    process.env.AVWX_KEY_1 = 'k1'; process.env.AVWX_KEY_2 = 'k2';
    const origFetch = globalThis.fetch;
    const auth = [];
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) {
            if (/avwx:(usage|rr|total)/.test(String(opts && opts.body))) return new Response(JSON.stringify({ error: 'ERR redis down' }), { status: 500 });
            return origFetch(url, opts);
        }
        auth.push(opts.headers.Authorization);
        return new Response(JSON.stringify({ raw: 'RJAA 021230Z 33010KT 9999 FEW030 08/M02 Q1022', flight_rules: 'VFR' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try {
        const r = await call('weather', { query: { station: 'RJAA', type: 'metar' }, headers: ip(61) });
        assert.equal(r.code, 200);
        assert.equal(r.body.flight_rules, 'VFR');
        assert.equal(auth.length, 1, 'one AVWX call: a bookkeeping error is not a key failure');
    } finally { globalThis.fetch = origFetch; delete process.env.AVWX_KEY_1; delete process.env.AVWX_KEY_2; }
});

test('weather: a revoked AVWX key (401) is benched for the day; the next key answers', async () => {
    process.env.AVWX_KEY_1 = 'k1'; process.env.AVWX_KEY_2 = 'k2';
    for (const k of [...redis.store.keys()]) if (k.startsWith('avwx:')) redis.store.delete(k);
    const origFetch = globalThis.fetch, chance = Math.random; Math.random = () => 0;   // every server starts with a key of its own: here with the first
    const auth = [];
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        auth.push(opts.headers.Authorization);
        if (opts.headers.Authorization === 'Bearer k1') return new Response('{"error":"bad token"}', { status: 401 });
        return new Response(JSON.stringify({ raw: 'VHHH 021230Z 09010KT 9999 FEW020 22/15 Q1020', flight_rules: 'VFR' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try {
        let r = await call('weather', { query: { station: 'VHHH', type: 'metar' }, headers: ip(62) });
        assert.equal(r.code, 200);
        assert.deepEqual(auth, ['Bearer k1', 'Bearer k2']);
        const bench = [...redis.store.keys()].find(k => /^avwx:usage:.*:key1$/.test(k));
        assert.ok(bench && Number(redis.store.get(bench).v) >= 4000, 'key 1 marked used up');
        auth.length = 0;
        r = await call('weather', { query: { station: 'WSSS', type: 'metar' }, headers: ip(62) });
        assert.equal(r.code, 200);
        assert.deepEqual(auth, ['Bearer k2'], 'benched key is skipped');
        // one server: the keys take turns
        for (const k of [...redis.store.keys()]) if (k.startsWith('avwx:')) redis.store.delete(k);
        process.env.AVWX_KEY_1 = 'k3'; const h = await load('weather'); auth.length = 0;
        for (const station of ['WSAA', 'WSAB', 'WSAC', 'WSAD']) { const res = mockRes(); await h({ method: 'GET', headers: ip(62), query: { station, type: 'metar' }, socket: {} }, res); assert.equal(res.r.code, 200); }
        assert.deepEqual(auth, ['Bearer k3', 'Bearer k2', 'Bearer k3', 'Bearer k2']);
    } finally {
        Math.random = chance; globalThis.fetch = origFetch; delete process.env.AVWX_KEY_1; delete process.env.AVWX_KEY_2;
        for (const k of [...redis.store.keys()]) if (k.startsWith('avwx:')) redis.store.delete(k);   // later tests start with fresh keys
    }
});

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

// ── named admins (5.32.0 / 5.33.0): owner manages them; each has a password hash and permissions ──
test('admins: owner creates named admins; they log in by name + password and only reach their permissions; log; disable / reset / delete', async () => {
    process.env.API_ADMIN_PASSWORD = 'owner-pw';
    let n = 120;
    const acc = body => call('access', { method: 'POST', headers: ip(n++ % 250), body });
    const owner = body => acc({ ...body, password: 'owner-pw' });
    try {
        // owner, as before (no name)
        let r = await owner({ action: 'whoami' });
        assert.equal(r.code, 200);
        assert.equal(r.body.role, 'owner');
        assert.ok(r.body.all_perms.includes('runways'));
        // create: validation
        for (const bad of [{ name: 'x', new_password: 'a-long-password' }, { name: 'Amy', new_password: 'short' }, { name: 'Amy', new_password: 'a-long-password', perms: ['root'] },
                           { name: 'owner', new_password: 'a-long-password' }, { name: '<b>', new_password: 'a-long-password' }, { name: 'Amy' }]) {
            r = await owner({ action: 'admin_create', ...bad });
            assert.equal(r.code, 400, JSON.stringify(bad));
        }
        r = await owner({ action: 'admin_create', name: 'Amy Lin', new_password: 'amy-password-123', perms: ['reports', 'runways', 'runways'] });
        assert.equal(r.code, 200);
        assert.deepEqual(r.body.admin.perms, ['reports', 'runways']);
        assert.ok(!('hash' in r.body.admin) && !('salt' in r.body.admin), 'no hash in answers');
        assert.equal((await owner({ action: 'admin_create', name: 'amy lin', new_password: 'another-password' })).code, 409, 'names are case-insensitive');
        const stored = redis.store.get('efb:admins');
        assert.ok(stored && !JSON.stringify(stored).includes('amy-password-123'), 'password itself never stored');
        // Amy: login, permissions
        const amy = (body, pw = 'amy-password-123', name = 'amy lin') => acc({ ...body, password: pw, admin_name: name });
        r = await amy({ action: 'whoami' });
        assert.equal(r.code, 200);
        assert.deepEqual([r.body.role, r.body.name, r.body.perms], ['admin', 'Amy Lin', ['reports', 'runways']]);
        assert.equal((await amy({ action: 'whoami' }, 'wrong-password')).code, 401);
        assert.equal((await amy({ action: 'whoami' }, 'amy-password-123', 'Nobody')).code, 401, 'unknown name');
        assert.equal((await amy({ action: 'whoami' }, 'owner-pw', 'Amy Lin')).code, 401, 'owner password does not work with a name');
        assert.equal((await amy({ action: 'report_list' })).code, 200);
        assert.equal((await amy({ action: 'set_pref_runways', pref_runways: { RCTP: { rwy: '05R' } } })).code, 200);
        for (const a of ['list', 'create', 'set_config', 'set_hidden_aircraft', 'set_maintenance', 'aircraft_add', 'admin_list', 'admin_create', 'admin_update', 'admin_delete', 'some_future_action']) {
            assert.equal((await amy({ action: a, name: 'Amy Lin' })).code, 403, a);
        }
        assert.equal((await call('api-stats', { method: 'POST', headers: ip(n++), body: { password: 'amy-password-123', admin_name: 'Amy Lin' } })).code, 403, 'no stats permission');
        // owner widens permissions → takes effect on the next request
        assert.equal((await owner({ action: 'admin_update', name: 'Amy Lin', perms: ['stats', 'codes'] })).code, 200);
        assert.equal((await amy({ action: 'list' })).code, 200);
        assert.equal((await amy({ action: 'report_list' })).code, 403);
        assert.equal((await call('api-stats', { method: 'POST', headers: ip(n++), body: { password: 'amy-password-123', admin_name: 'Amy Lin' } })).code, 200);
        // log and last login (owner only)
        r = await owner({ action: 'admin_list' });
        assert.equal(r.code, 200);
        assert.equal(r.body.admins.length, 1);
        assert.ok(r.body.admins[0].last_login > 0);
        assert.ok(!JSON.stringify(r.body).includes('amy-password-123') && !JSON.stringify(r.body).includes('"hash"'));
        assert.ok(r.body.log.some(e => e.who === 'Amy Lin' && e.action === 'set_pref_runways'));
        assert.ok(r.body.log.some(e => e.who === 'owner' && e.action === 'admin_create' && e.target === 'Amy Lin'));
        // disable, reset password, delete
        await owner({ action: 'admin_update', name: 'Amy Lin', disabled: true });
        assert.equal((await amy({ action: 'whoami' })).code, 401, 'disabled');
        await owner({ action: 'admin_update', name: 'Amy Lin', disabled: false, new_password: 'new-amy-password' });
        assert.equal((await amy({ action: 'whoami' })).code, 401, 'old password stops working');
        assert.equal((await amy({ action: 'whoami' }, 'new-amy-password')).code, 200);
        assert.equal((await owner({ action: 'admin_delete', name: 'Nobody' })).code, 404);
        assert.equal((await owner({ action: 'admin_delete', name: 'AMY LIN' })).code, 200);
        assert.equal((await amy({ action: 'whoami' }, 'new-amy-password')).code, 401, 'deleted');
        // owner still fine with the env password unset? fails closed for the owner, named admins unaffected by it
        await owner({ action: 'admin_create', name: 'Bo', new_password: 'bo-password-12', perms: ['reports'] });
        delete process.env.API_ADMIN_PASSWORD;
        assert.equal((await acc({ action: 'whoami', password: 'owner-pw' })).code, 401);
        assert.equal((await acc({ action: 'whoami', password: 'bo-password-12', admin_name: 'Bo' })).code, 200);
        process.env.API_ADMIN_PASSWORD = 'owner-pw';
        await owner({ action: 'admin_delete', name: 'Bo' });
        await owner({ action: 'set_pref_runways', pref_runways: {} });
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});

test('admins: failed named logins count toward the per-IP lockout', async () => {
    process.env.API_ADMIN_PASSWORD = 'owner-pw';
    try {
        for (let i = 0; i < 10; i++) {
            const r = await call('access', { method: 'POST', headers: ip(249), body: { action: 'whoami', password: 'guess-' + i, admin_name: 'Someone' } });
            assert.equal(r.code, 401);
        }
        const r = await call('access', { method: 'POST', headers: ip(249), body: { action: 'whoami', password: 'owner-pw' } });
        assert.equal(r.code, 429, 'locked out after 10 failures');
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});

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

test('settings: backup is linked to the access code, so a new phone restores without the Backup Code', async () => {
    const put = (code, v) => redis.store.set(`efb:users:${code}`, { v: JSON.stringify({ name: code, active: true, ...v }), exp: 0 });
    put('LINK-01'); put('LINK-OFF', { active: false });
    const h = (code, n = 71) => ({ ...ip(n), ...(code ? { 'x-access-code': code } : {}) });
    // no link yet
    let r = await call('settings', { headers: h('LINK-01'), query: { linked: '1' } });
    assert.equal(r.code, 200); assert.deepEqual(r.body, { found: false, pin: null });
    // a save from a phone with the access code links its backup (PIN with a leading zero stays a string)
    r = await call('settings', { method: 'POST', headers: h('link-01'), body: { pin: '04821', items: { efb_temp_unit: 'f' } } });
    assert.equal(r.code, 200);
    r = await call('settings', { headers: h('LINK-01', 72), query: { linked: '1' } });
    assert.deepEqual(r.body, { found: true, pin: '04821' }, 'new phone: access code finds the Backup Code');
    assert.ok(redis.store.get('efb:backuplink:LINK-01').exp > 0, 'link expires with the backup (rolling TTL)');
    // no / wrong / revoked access code: no lookup
    assert.equal((await call('settings', { headers: h(null, 73), query: { linked: '1' } })).code, 403);
    assert.equal((await call('settings', { headers: h('NOPE-99', 73), query: { linked: '1' } })).code, 403);
    assert.equal((await call('settings', { headers: h('LINK-OFF', 73), query: { linked: '1' } })).code, 403);
    // saves without an access code still work and don't link
    r = await call('settings', { method: 'POST', headers: h(null, 74), body: { pin: '777777', items: { efb_theme: 'dark' } } });
    assert.equal(r.code, 200); assert.equal(redis.store.has('efb:backuplink:'), false);
    // link-only call (app opened): needs a backup with data and a valid access code
    put('LINK-02');
    assert.equal((await call('settings', { method: 'POST', headers: h('LINK-02', 75), body: { pin: '1357', link: true } })).code, 404, 'empty PIN is not linked');
    assert.equal((await call('settings', { method: 'POST', headers: h(null, 75), body: { pin: '777777', link: true } })).code, 403);
    r = await call('settings', { method: 'POST', headers: h('LINK-02', 75), body: { pin: '777777', link: true } });
    assert.deepEqual(r.body, { success: true, linked: true });
    r = await call('settings', { headers: h('LINK-02', 76), query: { linked: '1' } });
    assert.deepEqual(r.body, { found: true, pin: '777777' });
    // the backup itself is untouched by linking
    r = await call('settings', { headers: h(null, 76), query: { pin: '777777' } });
    assert.deepEqual(r.body.settings, { efb_theme: 'dark' });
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

        assert.equal(r.body.esri, null, 'no Esri key: no Esri tiles'); assert.equal(r.body.esriStatus, 'missing');

        process.env.ACCESS_GATE_ENABLED = 'true';
        r = await call('map-config');
        assert.equal(r.code, 403);
    } finally { delete process.env.CARTO_TILE_KEY; delete process.env.ACCESS_GATE_ENABLED; }
});

test('map-config Esri (5.63.3/5.63.4): key from ESRI_API_KEY only, keyed World Imagery + Static Basemap Tiles dark-gray URLs, status without the key, works without CARTO, bad key ignored, gated', async () => {
    delete process.env.CARTO_TILE_KEY;
    process.env.ESRI_API_KEY = 'AAPTxy8BH1VEsoeb_test-Key.123456';
    try {
        let r = await call('map-config');
        assert.equal(r.code, 200, 'Esri key alone is enough');
        assert.equal(r.body.provider, 'esri'); assert.equal(r.body.tileUrl, undefined); assert.equal(r.body.esriStatus, 'ok');
        const B = 'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/';
        assert.equal(r.body.esri.imagery, 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=AAPTxy8BH1VEsoeb_test-Key.123456', '5.63.4: keyed World Imagery (the static tiles service has no satellite style)');
        assert.equal(r.body.esri.dark, B + 'dark-gray/static/tile/{z}/{y}/{x}?token=AAPTxy8BH1VEsoeb_test-Key.123456');
        process.env.CARTO_TILE_KEY = 'testkey_12345';
        r = await call('map-config');
        assert.equal(r.body.provider, 'carto'); assert.match(r.body.tileUrl, /cartocdn/); assert.match(r.body.esri.imagery, /token=/);
        process.env.ESRI_API_KEY = '  "AAPTxy8BH1VEsoeb_test-Key.123456"\n';
        r = await call('map-config');
        assert.match(r.body.esri.imagery, /token=AAPTxy8BH1VEsoeb_test-Key\.123456$/, 'spaces, line break and quotes around the key are dropped');
        process.env.ESRI_API_KEY = 'bad key"><script>';
        r = await call('map-config');
        assert.equal(r.body.esri, null, 'malformed key ignored'); assert.equal(r.body.esriStatus, 'malformed');
        assert.doesNotMatch(JSON.stringify(r.body), /script|bad key/, 'the key itself is never echoed');
        delete process.env.CARTO_TILE_KEY;
        r = await call('map-config');
        assert.equal(r.code, 503, 'malformed Esri key and no CARTO key');
        process.env.ESRI_API_KEY = 'AAPTxy8BH1VEsoeb_test-Key.123456';
        process.env.ACCESS_GATE_ENABLED = 'true';
        assert.equal((await call('map-config')).code, 403, 'behind the access gate like the CARTO key');
    } finally { delete process.env.ESRI_API_KEY; delete process.env.CARTO_TILE_KEY; delete process.env.ACCESS_GATE_ENABLED; }
});

test('map-config webcams: 503 without key, 400 without position, trimmed Windy list (key in header, rounded nearby, https only), cached under 10 min, key refusal is 503', async () => {
    delete process.env.WINDY_WEBCAMS_KEY;
    redis.store.set('efb:config:features', { v: JSON.stringify({ webcams: 'all' }), exp: 0 });
    let r = await call('map-config', { query: { type: 'webcams', lat: '25.08', lon: '121.23', r: '40' } });
    assert.equal(r.code, 503, 'switched on but no key');
    redis.store.delete('efb:config:features');
    process.env.WINDY_WEBCAMS_KEY = 'windy_test_key_1';
    // 5.54.3 admin switch: off (unset) → 403 without asking Windy; testers → only ticked users; all → everyone
    r = await call('map-config', { query: { type: 'webcams', lat: '25.08', lon: '121.23', r: '40' } });
    assert.equal(r.code, 403); assert.equal(r.body.feature, 'off');
    redis.store.set('efb:config:features', { v: JSON.stringify({ webcams: 'testers' }), exp: 0 });
    addUser('CAM-T1', { features: ['webcams'] }); addUser('CAM-N1', {});
    assert.equal((await call('map-config', { headers: { 'x-access-code': 'cam-n1' }, query: { type: 'webcams', lat: '25.08', lon: '121.23' } })).code, 403, 'not a tester');
    assert.equal((await call('map-config', { query: { type: 'webcams', lat: '25.08', lon: '121.23' } })).code, 403, 'no code');
    const origFetch = globalThis.fetch;
    const seen = [];
    let status = 200;
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);   // the fake Redis
        seen.push({ url: String(url), key: opts && opts.headers && opts.headers['x-windy-api-key'] });
        return new Response(JSON.stringify({ total: 3, webcams: [
            { webcamId: 1234, title: 'Taoyuan Airport', status: 'active', lastUpdatedOn: '2026-12-13T01:00:00.000Z', location: { city: 'Taoyuan', country: 'Taiwan', latitude: 25.07, longitude: 121.23 },
              images: { current: { icon: 'https://imgproxy.windy.com/i.jpg', thumbnail: 'https://imgproxy.windy.com/t.jpg', preview: 'https://imgproxy.windy.com/p.jpg' } }, urls: { detail: 'https://www.windy.com/webcams/1234' } },
            { webcamId: 99, title: 'No position', images: { current: { preview: 'https://x/p.jpg' } }, location: {} },
            { webcamId: 7, title: 'Plain http', location: { latitude: 25, longitude: 121 }, images: { current: { preview: 'http://insecure/p.jpg' } } },
        ] }), { status, headers: { 'content-type': 'application/json' } });
    };
    try {
        r = await call('map-config', { headers: { 'x-access-code': 'cam-t1' }, query: { type: 'webcams', lat: '-33.9', lon: '151.2' } });
        assert.equal(r.code, 200, 'a tester gets webcams'); assert.equal(seen.length, 1); seen.length = 0;
        redis.store.set('efb:config:features', { v: JSON.stringify({ webcams: 'all' }), exp: 0 });
        r = await call('map-config', { query: { type: 'webcams' } });
        assert.equal(r.code, 400);
        r = await call('map-config', { query: { type: 'webcams', lat: '25.08', lon: '121.23', r: '40' } });
        assert.equal(r.code, 200);
        assert.equal(seen.length, 1);
        assert.equal(seen[0].key, 'windy_test_key_1', 'key sent in the header');
        assert.ok(!seen[0].url.includes('windy_test_key_1'), 'key never in the URL');
        assert.match(seen[0].url, /^https:\/\/api\.windy\.com\/webcams\/api\/v3\/webcams\?nearby=25,121.25,50&limit=50&include=images,location,urls$/);
        assert.equal(r.body.cams.length, 1, 'cams without a position or an https image are dropped');
        assert.deepEqual(r.body.cams[0], { id: '1234', title: 'Taoyuan Airport', place: 'Taoyuan, Taiwan', lat: 25.07, lon: 121.23, img: 'https://imgproxy.windy.com/p.jpg',
            thumb: 'https://imgproxy.windy.com/t.jpg', updated: '2026-12-13T01:00:00.000Z', link: 'https://www.windy.com/webcams/1234' });
        assert.match(r.body.credit, /windy\.com/);
        // nearby views share the cache
        r = await call('map-config', { query: { type: 'webcams', lat: '25.1', lon: '121.2', r: '30' } });
        assert.equal(r.code, 200); assert.equal(seen.length, 1, 'served from cache');
        const c = redis.store.get('efb:cams:25:121.25:50');
        assert.ok(c && c.exp - Date.now() <= 480000 && c.exp - Date.now() > 400000, 'cached about 8 minutes (image links expire after 10)');
        // a refused key is reported as not configured, not cached
        status = 401;
        r = await call('map-config', { query: { type: 'webcams', lat: '40', lon: '-74', r: '100' } });
        assert.equal(r.code, 503);
        // behind the access gate without a code
        process.env.ACCESS_GATE_ENABLED = 'true';
        r = await call('map-config', { query: { type: 'webcams', lat: '25', lon: '121' } });
        assert.equal(r.code, 403);
    } finally { globalThis.fetch = origFetch; delete process.env.WINDY_WEBCAMS_KEY; delete process.env.ACCESS_GATE_ENABLED; redis.store.delete('efb:config:features'); }
});

test('map-config webcams (5.55.0): AviationWX source — own switch, no key, bulk list trimmed and cached 5 min, nearby airports only, merged with Windy', async () => {
    delete process.env.WINDY_WEBCAMS_KEY;
    const origFetch = globalThis.fetch;
    const seen = [];
    const cam = (i, h, ts) => ({ index: i, name: 'Cam ' + i, image_url: `https://api.aviationwx.org/v1/airports/x/webcams/${i}/image`, captured_at_iso: ts, approximate_heading: h, operator: 'aviationwx',
        images: [{ variant: 'original', height: null, format: 'jpg', url: `https://api.aviationwx.org/v1/airports/x/webcams/${i}/image` },
                 { variant: '360', height: 360, format: 'webp', url: `https://api.aviationwx.org/v1/airports/x/webcams/${i}/image?fmt=webp&size=360` },
                 { variant: '360', height: 360, format: 'jpg', url: `https://api.aviationwx.org/v1/airports/x/webcams/${i}/image?size=360` }] });
    const bulk = { success: true, meta: { attribution: 'Weather data from AviationWX.org' }, airports: [
        { id: 'kspb', name: 'Scappoose Industrial Airpark', icao: 'KSPB', faa: 'SPB', lat: 45.7704, lon: -122.8618, region_name: 'Oregon', country: 'US', url: 'https://kspb.aviationwx.org/',
          webcams: [cam(0, 90, '2026-12-13T05:50:00+00:00'), cam(1, 270, '2026-12-13T05:52:00+00:00')] },
        { id: '4s9', name: 'Mulino', icao: null, faa: '4S9', lat: 45.2163, lon: -122.5900, region_name: 'Oregon', country: 'US', url: 'https://evil.example/', webcams: [cam(0, 315, '2026-12-13T05:40:00+00:00')] },
        { id: '02id', name: 'Morgan Ranch', faa: '02ID', lat: 44.55, lon: -115.31, webcams: [cam(0, 0, '2026-12-13T05:00:00+00:00')] },
        { id: 'mnt', name: 'In maintenance', lat: 45.7, lon: -122.8, maintenance: true, webcams: [cam(0, 0, null)] },
        { id: 'bad', name: 'Bad image host', lat: 45.7, lon: -122.8, webcams: [{ index: 0, image_url: 'http://insecure/x.jpg' }] },
    ] };
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        seen.push(String(url));
        return new Response(JSON.stringify(bulk), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const q = { type: 'webcams', lat: '45.5', lon: '-122.7', r: '80' };
    try {
        assert.equal((await call('map-config', { query: q })).code, 403, 'both switches off');
        redis.store.set('efb:config:features', { v: JSON.stringify({ aviationwx: 'all' }), exp: 0 });
        let r = await call('map-config', { query: q });
        assert.equal(r.code, 200, 'no key needed');
        assert.deepEqual(seen, ['https://api.aviationwx.org/v1/weathercam/bulk']);
        assert.deepEqual(r.body.sources, { windy: 'off', aviationwx: 'ok' });
        assert.deepEqual(r.body.cams.map(c => c.id).sort(), ['awx:4s9', 'awx:kspb'], 'only airports within 80 km; maintenance and bad images dropped');
        const k = r.body.cams.find(c => c.id === 'awx:kspb');
        assert.equal(k.src, 'awx'); assert.equal(k.title, 'Scappoose Industrial Airpark (KSPB)'); assert.equal(k.place, 'Oregon, US');
        assert.equal(k.link, 'https://kspb.aviationwx.org/'); assert.equal(k.updated, '2026-12-13T05:52:00+00:00', 'newest camera');
        assert.equal(k.views.length, 2); assert.equal(k.views[1].heading, 270);
        assert.equal(k.views[0].img, 'https://api.aviationwx.org/v1/airports/x/webcams/0/image?size=360', '360 px jpg');
        assert.equal(r.body.cams.find(c => c.id === 'awx:4s9').link, 'https://aviationwx.org/', 'links outside aviationwx.org are not passed on');
        assert.match(r.body.credit, /Weather data from AviationWX\.org/);
        const c = redis.store.get('efb:cams:awx');
        assert.ok(c && c.exp - Date.now() <= 300000 && c.exp - Date.now() > 250000, 'bulk list cached 5 min');
        r = await call('map-config', { query: { type: 'webcams', lat: '44.6', lon: '-115.3', r: '30' } });
        assert.deepEqual(r.body.cams.map(c => c.id), ['awx:02id']); assert.equal(seen.length, 1, 'served from the shared cache');
        // both switched on, Windy without a key: still 200 with the AviationWX cameras, and the Windy reason
        redis.store.set('efb:config:features', { v: JSON.stringify({ aviationwx: 'all', webcams: 'all' }), exp: 0 });
        r = await call('map-config', { query: q });
        assert.equal(r.code, 200); assert.deepEqual(r.body.sources, { windy: 'no_key', aviationwx: 'ok' }); assert.equal(r.body.cams.length, 2);
        // AviationWX down and Windy without a key → the Windy reason, as before
        redis.store.delete('efb:cams:awx');
        globalThis.fetch = async (url, opts) => String(url).startsWith(redis.url) ? origFetch(url, opts) : new Response('{}', { status: 500 });
        r = await call('map-config', { query: q });
        assert.equal(r.code, 503); assert.deepEqual(r.body.sources, { windy: 'no_key', aviationwx: 'error' });
        // testers: only users ticked for aviationwx
        redis.store.set('efb:config:features', { v: JSON.stringify({ aviationwx: 'testers' }), exp: 0 });
        addUser('AWX-T1', { features: ['aviationwx'] }); addUser('AWX-W1', { features: ['webcams'] });
        assert.equal((await call('map-config', { headers: { 'x-access-code': 'awx-w1' }, query: q })).code, 403, 'a Windy tester is not an AviationWX tester');
        assert.notEqual((await call('map-config', { headers: { 'x-access-code': 'awx-t1' }, query: q })).code, 403);
    } finally { globalThis.fetch = origFetch; redis.store.delete('efb:config:features'); redis.store.delete('efb:cams:awx'); }
});

test('admin: features in testing (5.54.3): off / testers / everyone, tester tick per user, get_config answers per code', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const admin = (body, pw = 'pw') => call('access', { method: 'POST', headers: ip(94), body: { ...body, password: pw } });
    const cfg = code => call('access', { method: 'POST', headers: ip(95), body: { action: 'get_config', code } });
    try {
        addUser('FEA-T1', {}); addUser('FEA-N1', {});
        let r = await cfg('FEA-T1');
        assert.deepEqual(r.body.features, { webcams: false, aviationwx: false, startfilms: false, fastload: false, spellbound: false }, 'nothing for a user who is not a tester'); assert.deepEqual(r.body.feature_modes, { webcams: 'off', aviationwx: 'off', startfilms: 'testers', fastload: 'testers', spellbound: 'testers' }, 'off unless set; startup films start on Testers (5.66.0)');
        assert.equal((await admin({ action: 'set_features', features: { webcams: 'all' } }, 'wrong')).code, 401, 'needs the admin password');
        assert.equal((await admin({ action: 'set_features', features: { webcams: 'maybe' } })).code, 400);
        assert.equal((await admin({ action: 'set_features', features: { radar: 'all' } })).code, 400, 'unknown feature');
        assert.equal((await admin({ action: 'set_features', features: ['webcams'] })).code, 400);
        assert.equal((await admin({ action: 'update', code: 'FEA-T1', features: ['nope'] })).code, 400);
        assert.equal((await admin({ action: 'update', code: 'FEA-T1', features: ['webcams', 'webcams'] })).code, 200);
        assert.deepEqual((await admin({ action: 'user_detail', code: 'FEA-T1' })).body.features, ['webcams']);
        assert.equal((await cfg('FEA-T1')).body.features.webcams, false, 'a tester still sees nothing while it is off');
        r = await admin({ action: 'set_features', features: { webcams: 'testers' } });
        assert.equal(r.code, 200); assert.deepEqual(r.body.feature_modes, { webcams: 'testers', aviationwx: 'off', startfilms: 'testers', fastload: 'testers', spellbound: 'testers' }, 'other features keep their mode');
        assert.equal((await cfg('FEA-T1')).body.features.webcams, true, 'tester');
        assert.equal((await cfg('FEA-N1')).body.features.webcams, false, 'not a tester');
        assert.equal((await cfg()).body.features.webcams, false, 'no code');
        assert.equal((await cfg()).body.feature_modes.webcams, 'testers');
        await admin({ action: 'set_features', features: { webcams: 'all' } });
        assert.equal((await cfg('FEA-N1')).body.features.webcams, true, 'everyone');
        assert.equal((await cfg()).body.features.webcams, true);
        await admin({ action: 'update', code: 'FEA-T1', features: [] });
        assert.deepEqual((await admin({ action: 'user_detail', code: 'FEA-T1' })).body.features, []);
    } finally { delete process.env.API_ADMIN_PASSWORD; redis.store.delete('efb:config:features'); }
});

test('admin: startup films (5.66.0) are for testers without a first switch, and can be turned off or on for everyone', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const admin = body => call('access', { method: 'POST', headers: ip(96), body: { ...body, password: 'pw' } });
    const films = async code => (await call('access', { method: 'POST', headers: ip(97), body: { action: 'get_config', code } })).body.features.startfilms;
    const all = async () => [await films('FLM-T1'), await films('FLM-N1'), await films()];
    try {
        addUser('FLM-T1', {}); addUser('FLM-N1', {});
        assert.deepEqual(await all(), [false, false, false], 'nobody has a tick yet');
        assert.equal((await admin({ action: 'update', code: 'FLM-T1', features: ['startfilms'] })).code, 200);
        assert.deepEqual(await all(), [true, false, false], 'the tick alone is enough');
        await admin({ action: 'set_features', features: { webcams: 'all' } });
        assert.deepEqual(await all(), [true, false, false], 'switching another feature leaves films on Testers');
        await admin({ action: 'set_features', features: { startfilms: 'off' } });
        assert.deepEqual(await all(), [false, false, false], 'Off is kept');
        await admin({ action: 'set_features', features: { startfilms: 'all' } });
        assert.deepEqual(await all(), [true, true, true]);
    } finally { delete process.env.API_ADMIN_PASSWORD; redis.store.delete('efb:config:features'); }
});

test('admin: the release window of the startup films (5.69.0) goes to users who have the films, and switching it on starts a new round', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    let n = 0; const admin = (body, pw = 'pw') => call('access', { method: 'POST', headers: ip(700 + n++), body: { ...body, password: pw } });
    const gets = async code => (await call('access', { method: 'POST', headers: ip(720), body: { action: 'get_config', code } })).body.film_window, set = async b => (await admin({ action: 'set_film_window', ...b })).body.film_window;
    try {
        addUser('FLW-T1', { features: ['startfilms'] }); addUser('FLW-N1', {});
        assert.deepEqual((await admin({ action: 'film_window' })).body.film_window, { on: false, id: '', title: '', text: '' });
        assert.deepEqual([(await admin({ action: 'set_film_window', on: true }, 'wrong')).code, (await admin({ action: 'film_window' }, 'wrong')).code, (await admin({ action: 'set_film_window', on: 'yes' })).code], [401, 401, 400]);
        assert.equal(redis.store.has('efb:config:features'), false, 'refused requests store nothing');
        assert.deepEqual([await gets('FLW-T1'), await gets('FLW-N1'), await gets()], [null, null, null], 'off unless switched on');
        const text = await set({ on: false, title: '  Hello\n there ' + 'x'.repeat(60), text: ' One\nTwo ' }); assert.deepEqual([text.on, text.id, text.title.length, text.text], [false, '', 40, 'One\nTwo'], 'the text can be written before the window is switched on');
        const a = await set({ on: true, title: 'Hello', text: 'One\nTwo' }); assert.match(a.id, /^f[a-z0-9]{6,}$/);
        assert.deepEqual([await gets('FLW-T1'), await gets('FLW-N1'), await gets()], [{ id: a.id, title: 'Hello', text: 'One\nTwo' }, null, null], 'films on Testers: a test round');
        assert.equal((await set({ on: true, title: 'Hello 2', text: '' })).id, a.id, 'a new text is not a new round');
        const modes = (await admin({ action: 'set_features', features: { startfilms: 'all' } })).body; assert.deepEqual(modes.feature_modes, { webcams: 'off', aviationwx: 'off', startfilms: 'all', fastload: 'testers', spellbound: 'testers' });
        assert.deepEqual([await gets('FLW-T1'), await gets('FLW-N1')], [{ id: a.id, title: 'Hello 2', text: '' }, { id: a.id, title: 'Hello 2', text: '' }], 'Everyone releases it, and changing a switch keeps the window');
        await set({ on: false, title: 'Hello 2', text: '' }); assert.equal(await gets('FLW-N1'), null);
        assert.equal((await call('access', { method: 'POST', headers: ip(721), body: { action: 'get_config' } })).body.features.startfilms, true, 'saving the window keeps the switches');
        await new Promise(r => setTimeout(r, 5)); const b = await set({ on: true, title: 'Hello 2', text: '' }); assert.notEqual(b.id, a.id, 'switched on again: a new round');
        // an admin without "Tools & aircraft visibility" may neither read nor change it
        assert.equal((await admin({ action: 'admin_create', name: 'Film Rep', new_password: 'film-rep-pw-123', perms: ['reports'] })).code, 200);
        for (const action of ['film_window', 'set_film_window']) assert.equal((await call('access', { method: 'POST', headers: ip(722), body: { action, on: false, admin_name: 'Film Rep', password: 'film-rep-pw-123' } })).code, 403, action);
    } finally { await admin({ action: 'admin_delete', name: 'Film Rep' }); delete process.env.API_ADMIN_PASSWORD; redis.store.delete('efb:config:features'); }
});

test('admin: the update pop-up (5.70.0) is off until it is switched on, and the switches kept in the same record do not lose each other', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    let n = 0; const admin = (body, pw = 'pw') => call('access', { method: 'POST', headers: ip(730 + n++), body: { ...body, password: pw } });
    const app = async () => (await call('access', { method: 'POST', headers: ip(760), body: { action: 'get_config' } })).body.news, state = async () => (await admin({ action: 'control_state' })).body.news;
    try {
        assert.deepEqual([await app(), await state()], [null, null], 'never set: users are told nothing');
        const bad = []; for (const [body, pw] of [[{ from: '5.70.0' }, 'wrong'], [{}], [{ from: '' }], [{ from: true }], [{ from: '5.70' }], [{ from: '5.70.0<b>' }], [{ from: ['5.70.0'] }]]) bad.push((await admin({ action: 'set_news', ...body }, pw || 'pw')).code);
        assert.deepEqual(bad, [401, 400, 400, 400, 400, 400, 400]); assert.equal(redis.store.has('efb:config:features'), false, 'refused requests store nothing');
        assert.deepEqual((await admin({ action: 'set_news', from: '5.71.0' })).body, { success: true, news: { from: '5.71.0' } }); assert.deepEqual([await app(), await state()], [{ from: '5.71.0' }, { from: '5.71.0' }]);
        assert.equal((await call('access', { method: 'POST', headers: ip(761), body: { action: 'get_config' } })).body.feature_modes.startfilms, 'testers', 'the features keep their defaults');
        // three settings in one record: each one is saved without touching the others
        await admin({ action: 'set_features', features: { webcams: 'all' } }); await admin({ action: 'set_film_window', on: true, title: 'Films', text: '' });
        assert.deepEqual(await app(), { from: '5.71.0' }, 'kept by the feature switches and by the release window');
        await admin({ action: 'set_news', from: null });
        const cfg = (await call('access', { method: 'POST', headers: ip(762), body: { action: 'get_config' } })).body; assert.deepEqual([cfg.news, cfg.feature_modes.webcams, await state()], [null, 'all', null]);
        assert.equal((await admin({ action: 'film_window' })).body.film_window.title, 'Films', 'and the other way round');
        // a damaged value counts as off
        redis.store.set('efb:config:features', { ...redis.store.get('efb:config:features'), news: { from: 'soon' } }); assert.equal(await app(), null);
        // only for admins with "Announcements & maintenance"; the owner finds the change in the log
        assert.equal((await admin({ action: 'admin_create', name: 'News Rep', new_password: 'news-rep-pw-123', perms: ['visibility'] })).code, 200);
        assert.equal((await call('access', { method: 'POST', headers: ip(763), body: { action: 'set_news', from: null, admin_name: 'News Rep', password: 'news-rep-pw-123' } })).code, 403);
        assert.ok((await admin({ action: 'admin_list' })).body.log.some(e => e.action === 'set_news' && e.who === 'owner'));
    } finally { await admin({ action: 'admin_delete', name: 'News Rep' }); delete process.env.API_ADMIN_PASSWORD; redis.store.delete('efb:config:features'); }
});

// ── weather: dashboard map layers from AWC (5.25.0) ───────────────────────
test('weather: map layers — hazards and station tiles from AWC, cached and shared, tiles validated', async () => {
    process.env.AVWX_KEY_1 = 'test-key';
    const origFetch = globalThis.fetch;
    const calls = [];
    const now = Date.now(), iso = ms => new Date(ms).toISOString();
    const sq = (x, y) => [[[x, y], [x + 1.234567, y], [x + 1, y + 1], [x, y]]];
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);   // fake Redis
        const u = String(url); calls.push(u);
        assert.ok(u.startsWith('https://aviationweather.gov/api/data/'), u);
        assert.match(opts.headers['User-Agent'], /METAR-GO/);
        if (u.includes('/sigmet?')) return Response.json({ type: 'FeatureCollection', features: [
            { type: 'Feature', geometry: { type: 'Polygon', coordinates: sq(120, 20) }, properties: { hazard: 'TS', sigmetType: 'OBS', firName: 'RCAA TAIPEI', icaoId: 'RCTP', seriesId: 'A1', validTimeFrom: iso(now - 3600e3), validTimeTo: iso(now + 3600e3), top: 45000, rawSigmet: 'RCAA SIGMET A1 VALID …' } },
            { type: 'Feature', geometry: { type: 'Polygon', coordinates: sq(0, 0) }, properties: { hazard: 'TURB', validTimeFrom: iso(now - 7200e3), validTimeTo: iso(now - 60e3) } },   // expired
            { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 1] }, properties: { hazard: 'VA', validTimeTo: iso(now + 3600e3) } },                                       // not an area
        ] });
        if (u.includes('/gairmet?')) return Response.json({ type: 'FeatureCollection', features: [
            { type: 'Feature', geometry: { type: 'Polygon', coordinates: sq(-100, 40) }, properties: { product: 'SIERRA', hazard: 'IFR', validTime: iso(now), dueTo: 'CIG BLW 010', issueTime: iso(now - 3600e3), forecast: 3, tag: '2E' } },
            { type: 'Feature', geometry: { type: 'Polygon', coordinates: sq(-100, 40) }, properties: { product: 'ZULU', hazard: 'FZLVL', validTime: iso(now) } },
        ] });
        if (u.includes('/metar?bbox=36,-124,40,-120')) return Response.json([
            { icaoId: 'KSFO', lat: 37.619, lon: -122.375, fltCat: 'VFR', obsTime: 100, rawOb: 'KSFO 080556Z 29008KT 10SM CLR', name: 'San Francisco Intl, CA, US' },
            { icaoId: 'KSFO', lat: 37.619, lon: -122.375, fltCat: 'MVFR', obsTime: 50, rawOb: 'older' },
            { icaoId: 'KOAK', lat: 37.721, lon: -122.221, fltCat: 'IFR', obsTime: 90, rawOb: 'KOAK …' },
        ]);
        if (u.includes('/metar?bbox=')) return new Response(null, { status: 204 });
        throw new Error('unexpected ' + u);
    };
    try {
        let r = await call('weather', { query: { station: 'ALL', type: 'hazards' }, headers: { ...ip(70), 'x-access-code': 'MAPS-01' } });
        assert.equal(r.code, 200);
        assert.deepEqual(r.body.items.map(i => `${i.k}:${i.h}`), ['sigmet:TS', 'gairmet:IFR'], 'expired, non-area and freezing-level items dropped');
        assert.deepEqual(r.body.items[0].g.coordinates[0][1], [121.23, 20], 'coordinates rounded');
        assert.equal(r.body.items[0].fir, 'RCAA TAIPEI');
        assert.equal(r.body.items[0].icao, 'RCTP');
        assert.deepEqual([r.body.items[1].iss, r.body.items[1].fc, r.body.items[1].tag], [iso(now - 3600e3), 3, '2E'], 'G-AIRMET issue time, forecast hour, tag');
        const n1 = calls.length;
        r = await call('weather', { query: { station: 'ALL', type: 'hazards' }, headers: { ...ip(71), 'x-access-code': 'MAPS-02' } });
        assert.equal(r.body.items.length, 2);
        assert.equal(calls.length, n1, 'second user gets the shared cache');

        r = await call('weather', { query: { station: '36_-124,40_-124', type: 'metar_area' }, headers: { ...ip(72), 'x-access-code': 'MAPS-01' } });
        assert.equal(r.code, 200);
        assert.deepEqual(r.body.tiles['36_-124'].map(x => [x[0], x[3], x[5]]), [['KSFO', 'VFR', 'KSFO 080556Z 29008KT 10SM CLR'], ['KOAK', 'IFR', 'KOAK …']], 'newest report per station');
        assert.deepEqual(r.body.tiles['40_-124'], [], 'empty tile (204)');
        assert.deepEqual(r.body.pending, []);
        const n2 = calls.length;
        r = await call('weather', { query: { station: '36_-124', type: 'metar_area' }, headers: { ...ip(73), 'x-access-code': 'MAPS-02' } });
        assert.equal(r.body.tiles['36_-124'].length, 2);
        assert.equal(calls.length, n2, 'tile served from the shared cache');

        for (const bad of ['37_-124', '36_-123', '92_0', '0_180', 'x', Array.from({ length: 17 }, (_, i) => `0_${i * 4}`).join(',')]) {
            r = await call('weather', { query: { station: bad, type: 'metar_area' }, headers: ip(74) });
            assert.equal(r.code, 400, bad);
        }
    } finally { globalThis.fetch = origFetch; delete process.env.AVWX_KEY_1; }
});

// ── weather: PIREPs and TFRs (5.65.0) ─────────────────────────────────────
const resetAwcBudget = () => { for (const k of [...redis.store.keys()]) if (k.startsWith('efb:awc:rl:')) redis.store.delete(k); };

test('weather: map layers — PIREPs from the gzipped AWC file, AIREPs and bad rows dropped, cached and shared', async () => {
    process.env.AVWX_KEY_1 = 'test-key';
    resetAwcBudget();
    const origFetch = globalThis.fetch;
    const calls = [];
    const header = 'receipt_time,observation_time,mid_point_assumed,no_time_stamp,flt_lvl_range,above_ground_level_indicated,no_flt_lvl,bad_location,aircraft_ref,latitude,longitude,altitude_ft_msl,'
        + 'sky_cover,cloud_base_ft_msl,cloud_top_ft_msl,sky_cover,cloud_base_ft_msl,cloud_top_ft_msl,turbulence_type,turbulence_intensity,turbulence_base_ft_msl,turbulence_top_ft_msl,turbulence_freq,'
        + 'turbulence_type,turbulence_intensity,turbulence_base_ft_msl,turbulence_top_ft_msl,turbulence_freq,icing_type,icing_intensity,icing_base_ft_msl,icing_top_ft_msl,icing_type,icing_intensity,icing_base_ft_msl,icing_top_ft_msl,'
        + 'visibility_statute_mi,wx_string,temp_c,wind_dir_degrees,wind_speed_kt,vert_gust_kt,report_type,raw_text';
    const row = o => { const r = new Array(44).fill(''); for (const [i, v] of Object.entries(o)) r[i] = /[",]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v; return r.join(','); };
    const at = '2026-12-22T20:00:00.000Z';
    const base = (o) => row({ 0: at, 1: at, 8: 'C172', 9: '38.55392', 10: '-121.29751', 11: '6000', 42: 'PIREP', 43: 'SAC UA /OV SAC', ...o });
    const csv = [header,
        base({ 12: 'BKN', 13: '4000', 14: '6000', 18: 'CHOP', 19: 'LGT-MOD', 20: '5000', 21: '8000', 22: 'OCNL', 28: 'RIME', 29: 'LGT', 36: '3', 37: '-RA', 38: '-4', 39: '240', 40: '35', 43: 'SAC UA /OV SAC, "over" the field/TB LGT-MOD' }),
        base({ 8: 'UAL1', 42: 'AIREP' }),
        base({ 7: 'TRUE', 8: 'BAD' }),
        base({ 9: '', 10: '', 8: 'NOPOS' }),
        base({ 1: '2026-12-22T19:00:00.000Z', 2: 'TRUE', 8: 'B738', 11: '0', 19: 'SEV', 42: 'Urgent PIREP', 43: 'SAC UUA /OV SAC/FLUNKN/TB SEV' }),
    ].join('\n') + '\n';
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        calls.push(String(url));
        assert.equal(String(url), 'https://aviationweather.gov/data/cache/aircraftreports.cache.csv.gz');
        assert.match(opts.headers['User-Agent'], /METAR-GO/);
        return new Response(gzipSync(csv), { status: 200, headers: { 'Content-Type': 'application/gzip' } });
    };
    try {
        let r = await call('weather', { query: { station: 'ALL', type: 'pireps' }, headers: { ...ip(75), 'x-access-code': 'MAPS-01' } });
        assert.equal(r.code, 200);
        assert.equal(r.body.items.length, 2, 'AIREP, bad location and missing position dropped');
        const [a, u] = r.body.items;
        assert.deepEqual([a.ac, a.la, a.lo, a.alt, a.u], ['C172', 38.5539, -121.2975, 6000, undefined]);
        assert.equal(a.raw, 'SAC UA /OV SAC, "over" the field/TB LGT-MOD', 'quoted field with a comma');
        assert.deepEqual(a.tb, [{ ty: 'CHOP', i: 'LGT-MOD', b: 5000, tp: 8000, f: 'OCNL' }]);
        assert.deepEqual(a.ic, [{ ty: 'RIME', i: 'LGT' }]);
        assert.deepEqual(a.sky, [{ c: 'BKN', b: 4000, tp: 6000 }]);
        assert.deepEqual([a.vis, a.wx, a.tc, a.wd, a.ws], [3, '-RA', -4, 240, 35]);
        assert.deepEqual([u.u, u.mpa, u.alt], [true, true, null], 'urgent kept; unknown flight level is not 0 ft');
        r = await call('weather', { query: { station: 'ALL', type: 'pireps' }, headers: { ...ip(76), 'x-access-code': 'MAPS-02' } });
        assert.equal(r.body.items.length, 2);
        assert.equal(calls.length, 1, 'second user gets the shared cache');

        redis.store.delete('efb:awc:pireps');
        globalThis.fetch = async (url, opts) => String(url).startsWith(redis.url) ? origFetch(url, opts) : new Response('nope', { status: 500 });
        r = await call('weather', { query: { station: 'ALL', type: 'pireps' }, headers: ip(77) });
        assert.equal(r.code, 502);
    } finally { globalThis.fetch = origFetch; delete process.env.AVWX_KEY_1; redis.store.delete('efb:awc:pireps'); }
});

test('weather: map layers — TFRs from the FAA list and XML, a failed detail kept without a shape (partial), cached', async () => {
    process.env.AVWX_KEY_1 = 'test-key';
    const origFetch = globalThis.fetch;
    const calls = [];
    const xml = `\uFEFF<XNOTAM-Update><Group><Add><Not><dateEffective>2026-11-01T10:00:00</dateEffective><dateExpire>2027-03-14T09:59:00</dateExpire><codeTimeZone>PST</codeTimeZone>
        <AffLocGroup><txtNameCity>Beale &amp; AFB</txtNameCity><txtNameUSState>CALIFORNIA</txtNameUSState></AffLocGroup><codeFacility>ZOA</codeFacility><TfrNot><TFRAreaGroup>
        <aseTFRArea><txtName>Area A</txtName><codeDistVerUpper>ALT</codeDistVerUpper><valDistVerUpper>180</valDistVerUpper><uomDistVerUpper>FL</uomDistVerUpper>
        <codeDistVerLower>ALT</codeDistVerLower><valDistVerLower>4100</valDistVerLower><uomDistVerLower>FT</uomDistVerLower><isScheduledTfrArea>FALSE</isScheduledTfrArea></aseTFRArea>
        <abdMergedArea><Avx><geoLat>39.30098401N</geoLat><geoLong>121.4375W</geoLong></Avx><Avx><geoLat>39.0N</geoLat><geoLong>121.2W</geoLong></Avx><Avx><geoLat>38.9N</geoLat><geoLong>121.6W</geoLong></Avx></abdMergedArea>
        </TFRAreaGroup><TFRAreaGroup>
        <aseTFRArea><txtName>Area B</txtName><codeDistVerUpper>HEI</codeDistVerUpper><valDistVerUpper>3000</valDistVerUpper><uomDistVerUpper>FT</uomDistVerUpper>
        <codeDistVerLower>HEI</codeDistVerLower><valDistVerLower>0</valDistVerLower><uomDistVerLower>FT</uomDistVerLower><isScheduledTfrArea>TRUE</isScheduledTfrArea></aseTFRArea>
        <aseShapes><Abd><Avx><codeType>CIR</codeType><geoLat>38.5N</geoLat><geoLong>121.5W</geoLong><valRadiusArc>3.0</valRadiusArc><uomRadiusArc>NM</uomRadiusArc></Avx></Abd></aseShapes>
        </TFRAreaGroup></TfrNot></Not></Add></Group></XNOTAM-Update>`;
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        const u = String(url); calls.push(u);
        assert.match(opts.headers['User-Agent'], /METAR-GO/);
        if (u === 'https://tfr.faa.gov/tfrapi/exportTfrList') return Response.json([
            { notam_id: '6/2547', type: 'SECURITY', facility: 'ZOA', state: 'CA', description: 'Beale AFB, CA, Local' },
            { notam_id: '6/4918', type: 'HAZARDS', facility: 'ZMP', state: 'MN', description: 'KEEWATIN, MN, Wednesday' },
            { notam_id: '6/1/../../x', type: 'VIP', state: 'XX', description: 'bad id' },
        ]);
        if (u === 'https://tfr.faa.gov/download/detail_6_2547.xml') return new Response(xml);
        if (u === 'https://tfr.faa.gov/download/detail_6_4918.xml') return new Response('gone', { status: 404 });
        throw new Error('unexpected ' + u);
    };
    try {
        let r = await call('weather', { query: { station: 'ALL', type: 'tfrs' }, headers: { ...ip(78), 'x-access-code': 'MAPS-01' } });
        assert.equal(r.code, 200);
        assert.equal(calls.length, 3, 'list and two details; the invalid id is ignored');
        assert.equal(r.body.partial, 1);
        assert.deepEqual(r.body.items.map(i => [i.id, i.areas.length]), [['6/2547', 2], ['6/4918', 0]]);
        const b = r.body.items[0];
        assert.deepEqual(b.areas[0].poly[0], [39.301, -121.4375], '39.30098401N, 121.4375W');
        assert.deepEqual([b.areas[1].c, b.areas[1].r_nm, b.areas[1].sched], [[38.5, -121.5], 3, true]);
        assert.deepEqual([b.lo, b.hi], [{ v: 0, u: 'FT', ref: 'HEI' }, { v: 180, u: 'FL', ref: 'ALT' }]);
        assert.deepEqual([b.from, b.to, b.tz, b.city, b.sched], [Date.UTC(2026, 10, 1, 10), Date.UTC(2027, 2, 14, 9, 59), 'PST', 'Beale & AFB', true]);
        assert.equal(r.body.items[1].name, 'KEEWATIN');
        assert.ok(redis.store.get('efb:faa:tfrs').exp - Date.now() <= 61e3, 'partial list kept 1 minute');
        assert.ok(redis.store.get('efb:faa:tfr:6_2547').exp - Date.now() > 3600e3, 'detail kept 6 hours');

        r = await call('weather', { query: { station: 'ALL', type: 'tfrs' }, headers: { ...ip(79), 'x-access-code': 'MAPS-02' } });
        assert.equal(r.body.items.length, 2);
        assert.equal(calls.length, 3, 'second user gets the shared cache');
        // Next refresh: only the missing detail is asked for again
        redis.store.delete('efb:faa:tfrs'); redis.store.delete('efb:faa:tfrs:lock');
        r = await call('weather', { query: { station: 'ALL', type: 'tfrs' }, headers: ip(80) });
        assert.deepEqual(calls.slice(3), ['https://tfr.faa.gov/tfrapi/exportTfrList', 'https://tfr.faa.gov/download/detail_6_4918.xml']);
    } finally {
        globalThis.fetch = origFetch; delete process.env.AVWX_KEY_1;
        for (const k of [...redis.store.keys()]) if (k.startsWith('efb:faa:')) redis.store.delete(k);
    }
});

test('weather: taf_history — 3-hour grid of past TAFs, capped per request, de-duplicated, cached and shared', async () => {
    process.env.AVWX_KEY_1 = 'test-key';
    const origFetch = globalThis.fetch;
    const calls = [];
    const H6 = 6 * 3600e3;
    const tafIssued = ms => Math.floor((ms - 3600e3) / H6) * H6 + 3600e3;   // issued at 01, 07, 13, 19Z
    // The global AWC per-minute budget (80) is shared with the other tests: start and end with it unused.
    const resetBudget = () => { for (const k of [...redis.store.keys()]) if (k.startsWith('efb:awc:rl:')) redis.store.delete(k); };
    resetBudget();
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);   // fake Redis
        const u = String(url); calls.push(u);
        assert.ok(u.startsWith('https://aviationweather.gov/api/data/'), u);
        if (u.includes('/metar?ids=TTRK&hours=168')) return Response.json([
            { obsTime: 2000, wdir: 'VRB', wspd: 3, visib: '6+', clouds: [{ cover: 'FEW', base: 2000 }], rawOb: 'TTRK 2' },
            { obsTime: 1000, wdir: 240, wspd: 12, wgst: 22, visib: 2.5, clouds: [{ cover: 'SCT', base: 400 }, { cover: 'BKN', base: 800 }], rawOb: 'TTRK 1' },
        ]);
        if (u.includes('/metar?ids=NOTF')) return new Response(null, { status: 204 });
        if (u.includes('/taf?ids=NOTF')) return new Response(null, { status: 204 });
        const m = /\/taf\?ids=TTRK&format=json&time=issue&date=([^&]+)$/.exec(u);
        if (m) {
            const iss = tafIssued(Date.parse(m[1]));
            return Response.json([{ icaoId: 'TTRK', issueTime: new Date(iss).toISOString(), validTimeFrom: iss / 1000 + 3600 * 5, validTimeTo: iss / 1000 + 3600 * 29,
                rawTAF: `TAF TTRK ${iss}`, fcsts: [{ timeFrom: iss / 1000 + 3600 * 5, timeTo: iss / 1000 + 3600 * 29, wdir: 240, wspd: 10, visib: '6+', clouds: [{ cover: 'BKN', base: 3000 }] }] }]);
        }
        throw new Error('unexpected ' + u);
    };
    try {
        let r = await call('weather', { query: { station: 'ttrk', type: 'taf_history' }, headers: { ...ip(80), 'x-access-code': 'TRK-01' } });
        assert.equal(r.code, 200);
        assert.equal(r.body.icao, 'TTRK');
        assert.equal(r.body.complete, false, '60 grid points cannot all be fetched in one request');
        assert.equal(calls.filter(c => c.includes('/taf?')).length, 12, 'at most 12 TAF lookups per request');
        assert.deepEqual(r.body.metars, [[1000e3, 800, 2.5, 240, 12, 22, 'TTRK 1'], [2000e3, null, 10, null, 3, null, 'TTRK 2']], 'METARs trimmed, oldest first');
        assert.deepEqual(r.body.tafs[0].forecast[0].clouds, [{ type: 'BKN', altitude: 30 }]);
        assert.equal(r.body.units.visibility, 'sm');
        let n = 1;
        while (!r.body.complete && n < 10) { r = await call('weather', { query: { station: 'TTRK', type: 'taf_history' }, headers: { ...ip(80), 'x-access-code': 'TRK-01' } }); n++; }
        assert.ok(r.body.complete, 'complete after a few requests');
        assert.equal(n, 5);
        assert.equal(calls.filter(c => c.includes('/metar?')).length, 1, 'METAR history fetched once');
        const issues = r.body.tafs.map(t => t.issue);
        assert.equal(new Set(issues).size, issues.length, 'one entry per TAF');
        assert.deepEqual([...issues].sort(), issues, 'oldest first');
        assert.ok(issues.length >= 29 && issues.length <= 31, `${issues.length} TAFs over 7 days at 4 a day`);
        const before = calls.length;
        r = await call('weather', { query: { station: 'TTRK', type: 'taf_history' }, headers: { ...ip(81), 'x-access-code': 'TRK-02' } });
        assert.ok(r.body.complete);
        assert.equal(calls.length, before, 'another user gets the shared cache');

        // Airport without TAFs: every grid point stored as "none"
        resetBudget();
        r = await call('weather', { query: { station: 'NOTF', type: 'taf_history' }, headers: ip(82) });
        for (let i = 0; i < 6 && !r.body.complete; i++) r = await call('weather', { query: { station: 'NOTF', type: 'taf_history' }, headers: ip(82) });
        assert.ok(r.body.complete);
        assert.deepEqual(r.body.tafs, []);
        assert.deepEqual(r.body.metars, []);

        for (const bad of ['RCT', 'RCTPX', '../x', 'RC,TP']) {
            r = await call('weather', { query: { station: bad, type: 'taf_history' }, headers: ip(83) });
            assert.equal(r.code, 400, bad);
        }
    } finally { globalThis.fetch = origFetch; delete process.env.AVWX_KEY_1; resetBudget(); }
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
        throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }) });   // no such host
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

test('awos-live: only 404 / ENOTFOUND are "no AWOS"; other failures are unknown and cached at most 10 minutes', async () => {
    const origFetch = globalThis.fetch;
    let probes = 0, mode = 'reset';
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        probes++;
        if (mode === '403') return new Response('no', { status: 403 });
        if (mode === '404') return new Response('no', { status: 404 });
        throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }) });
    };
    try {
        let r = await call('awos-live', { query: { icao: 'KUNK' } });
        assert.equal(r.body.unknown, true); assert.equal(r.body.available, false);
        assert.match(r.headers['cache-control'], /s-maxage=600$/);
        const c = redis.store.get('efb:awoslive:KUNK');
        assert.ok(c && c.exp - Date.now() <= 600e3, 'unknown cached <= 10 min');
        const before = probes;
        await call('awos-live', { query: { icao: 'KUNK' } });
        assert.equal(probes, before, 'unknown answer served from cache');
        mode = '403';
        r = await call('awos-live', { query: { icao: 'KUN2' } });
        assert.equal(r.body.unknown, true);
        mode = '404';
        r = await call('awos-live', { query: { icao: 'KUN3' } });
        assert.equal(r.body.unknown, false); assert.equal(r.body.available, false);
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

test('obs-history ?span=7d: 7 days of winds only, cached 6 h, for the likely runway (5.32.0)', async () => {
    const origFetch = globalThis.fetch;
    let upstream = 0;
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        upstream++;
        assert.match(String(url), /^https:\/\/aviationweather\.gov\/api\/data\/metar\?ids=WNDA&format=json&hours=168$/);
        return new Response(JSON.stringify(obsUpstream.concat([{ icaoId: 'WNDA', obsTime: 1799990000, wdir: 'VRB', wspd: 2 }])), { status: 200 });
    };
    try {
        let r = await call('obs-history', { query: { icao: 'wnda', span: '7d' } });
        assert.equal(r.code, 200);
        assert.equal(r.body.span, '7d');
        assert.deepEqual(r.body.winds, [[1799990000000, 'VRB', 2], [1800000000000, 180, 8], [1800003600000, 170, 3]]);
        assert.equal(r.headers['cache-control'], 'public, s-maxage=3600');
        assert.ok(redis.store.has('efb:wind7d:WNDA'));
        r = await call('obs-history', { query: { icao: 'WNDA', span: '7d' } });
        assert.equal(r.body.winds.length, 3);
        assert.equal(upstream, 1, 'second lookup from cache');
        assert.ok(!redis.store.has('efb:obs:WNDA'), 'the 7 h cache is separate');
    } finally { globalThis.fetch = origFetch; }
});

test('admin: preferred runways (5.32.0): admin only, validated, returned to everyone by get_config', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const admin = (body, pw = 'pw') => call('access', { method: 'POST', headers: ip(93), body: { ...body, password: pw } });
    const cfg = () => call('access', { method: 'POST', headers: ip(94), body: { action: 'get_config' } });
    try {
        assert.deepEqual((await cfg()).body.pref_runways, {}, 'none by default');
        assert.equal((await admin({ action: 'set_pref_runways', pref_runways: { RCTP: { rwy: '05R' } } }, 'wrong')).code, 401);
        for (const bad of [null, [], 'RCTP', { rctp: { rwy: '05' } }, { RCTP: { rwy: '37' } }, { RCTP: { rwy: '5' } }, { RCTP: { rwy: '05X' } }, { RCTP: {} }, { 'RC TP': { rwy: '05' } }]) {
            assert.equal((await admin({ action: 'set_pref_runways', pref_runways: bad })).code, 400, JSON.stringify(bad));
        }
        let r = await admin({ action: 'set_pref_runways', pref_runways: { RCTP: { rwy: '05r', note: '  AIP AD 2.20\n<b>' + 'x'.repeat(100) }, KSFO: { rwy: '28L', note: '' } } });
        assert.equal(r.code, 200);
        assert.deepEqual(r.body.pref_runways.KSFO, { rwy: '28L' });
        assert.equal(r.body.pref_runways.RCTP.rwy, '05R');
        assert.equal(r.body.pref_runways.RCTP.note.length, 80);
        assert.ok(!/\n/.test(r.body.pref_runways.RCTP.note));
        assert.deepEqual(Object.keys((await cfg()).body.pref_runways).sort(), ['KSFO', 'RCTP']);
        await admin({ action: 'set_pref_runways', pref_runways: {} });
        assert.deepEqual((await cfg()).body.pref_runways, {});
    } finally { delete process.env.API_ADMIN_PASSWORD; }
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

// ── atis ──────────────────────────────────────────────────────────────────
test('atis: failures return 502 / 404 with no-store and no upstream details; success has no _diag', async () => {
    const origFetch = globalThis.fetch;
    let mode = 'ok';
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        if (mode === 'ok') return Response.json([{ airport: 'KATL', type: 'combined', code: 'A', datis: 'ATL ATIS INFO A 1853Z. WIND 270 AT 8.' }]);
        if (mode === '404') return new Response('{"error":"no atis"}', { status: 404 });
        throw new Error('secret-internal-host.example ECONNRESET');
    };
    try {
        let r = await call('atis', { query: { station: 'KATL' }, headers: ip(90) });
        assert.equal(r.code, 200); assert.ok(r.body.single || r.body.arrival, 'shaped D-ATIS'); assert.ok(!('_diag' in r.body));
        mode = '404';
        r = await call('atis', { query: { station: 'KXYZ' }, headers: ip(90) });
        assert.equal(r.code, 404); assert.equal(r.body.error, 'D-ATIS unavailable'); assert.equal(r.headers['cache-control'], 'no-store');
        mode = 'throw';
        r = await call('atis', { query: { station: 'KXYZ' }, headers: ip(90) });
        assert.equal(r.code, 502); assert.equal(r.headers['cache-control'], 'no-store');
        assert.ok(!JSON.stringify(r.body).includes('secret-internal-host') && !('_diag' in r.body), 'no upstream details');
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
        'https://dnsprivate.example/': { status: 200, h: {} },
        'https://hop.example/':     { status: 302, h: { location: 'https://dnsprivate.example/' } },
        'https://xfo.example/':     { status: 200, h: { 'x-frame-options': 'ALLOW-FROM x, deny' } },
        'https://cspself.example/': { status: 200, h: { 'content-security-policy': "frame-ancestors 'self' https://other.example" } },
        'https://cspapp.example/':  { status: 200, h: { 'content-security-policy': "default-src 'none'; frame-ancestors https://metar-advanced.vercel.app" } },
        'https://cspstar.example/': { status: 200, h: { 'content-security-policy': 'frame-ancestors *' } },
        'https://nohead.example/':  { status: 200, h: {}, noHead: true },
    };
    const origFetch = globalThis.fetch;
    const methods = [];
    globalThis.fetch = async (u, o) => {
        const r = routes[u];
        if (!r) throw new Error('unexpected ' + u);
        methods.push(`${o.method} ${u}`);
        if (r.noHead && o.method === 'HEAD') return new Response(null, { status: 405 });
        return new Response(null, { status: r.status, headers: r.h });
    };
    const lk = mock.method(dns.promises, 'lookup', async host => {
        if (host === 'dnsprivate.example') return [{ address: '93.184.216.34', family: 4 }, { address: '::ffff:10.0.0.1', family: 6 }];
        return [{ address: '93.184.216.34', family: 4 }];
    });
    try {
        const ask = async url => (await call('check-frame', { query: { url } })).body;
        assert.deepEqual(await ask('https://beta.twatc.net/'), { embeddable: false, reason: 'x-frame-options', finalUrl: 'https://twatc.net/' });
        assert.equal((await ask('https://ok.example/')).embeddable, true);
        assert.equal((await ask('https://evil.example/')).reason, 'redirect-blocked');
        assert.equal((await ask('https://loop.example/')).redirect, true);
        const priv = await call('check-frame', { query: { url: 'http://169.254.169.254/' } });
        assert.equal(priv.code, 400);
        // DNS: any private address blocks, at the first hop and at redirects
        assert.equal((await call('check-frame', { query: { url: 'https://dnsprivate.example/' } })).code, 400);
        assert.equal((await ask('https://hop.example/')).reason, 'redirect-blocked');
        // IP literals: IPv4-mapped / NAT64 / benchmark / CGNAT / ULA / link-local / 192.0.0.0/24
        for (const h of ['[::ffff:127.0.0.1]', '[::ffff:7f00:1]', '[64:ff9b::7f00:1]', '198.18.0.1', '100.64.0.1', '[fd00::1]', '[fe80::1]', '[::1]', '0.1.2.3', '192.0.0.8'])
            assert.equal((await call('check-frame', { query: { url: `http://${h}/` } })).code, 400, h);
        // ports: only 80/443
        assert.equal((await call('check-frame', { query: { url: 'https://ok.example:8443/' } })).code, 400);
        assert.equal((await call('check-frame', { query: { url: 'https://ok.example:443/' } })).body.embeddable, true);
        // headers
        assert.equal((await ask('https://xfo.example/')).reason, 'x-frame-options', 'comma-separated X-Frame-Options');
        assert.equal((await ask('https://cspself.example/')).reason, 'csp-frame-ancestors', "'self' + other origin is not us");
        assert.equal((await ask('https://cspapp.example/')).embeddable, true, 'app origin listed');
        assert.equal((await ask('https://cspstar.example/')).embeddable, true);
        // HEAD refused (405) -> one GET retry
        assert.equal((await ask('https://nohead.example/')).embeddable, true);
        assert.deepEqual(methods.filter(m => m.endsWith('nohead.example/')), ['HEAD https://nohead.example/', 'GET https://nohead.example/']);
    } finally { globalThis.fetch = origFetch; lk.mock.restore(); }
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

test('weather Redis budget: a cache hit costs ≤ 7 commands (was 11); counters still get their TTLs; AVWX key usage counted', async () => {
    await withWx(async () => {
        addUser('USRZ-01');
        const inner = globalThis.fetch;
        let cmds = 0;
        globalThis.fetch = async (url, opts) => {
            if (String(url).startsWith(redis.url)) { try { const b = JSON.parse(opts.body); cmds += Array.isArray(b[0]) ? b.length : 1; if (process.env.DBG_CMDS) console.log('CMD', JSON.stringify(b).slice(0, 160)); } catch (e) { cmds++; } }
            return inner(url, opts);
        };
        try {
            const keyUse0 = val(`avwx:usage:${today()}:key1`);
            await wx('USRZ-01', 'KZZZ');          // miss
            await settle();
            const d = today(), now = Date.now();
            for (const k of [`efb:users:USRZ-01:calls:${d}`, `efb:users:USRZ-01:avwx:${d}`, `efb:users:USRZ-01:hrs:${d}`, `efb:users:USRZ-01:icao:${d.slice(0, 7)}`, `efb:users:USRZ-01:live:${d}`, `avwx:usage:${d}:key1`])
                assert.ok(redis.store.get(k)?.exp > now, 'TTL on ' + k);
            assert.equal(val(`avwx:usage:${d}:key1`), keyUse0 + 1, 'AVWX key usage +1 per live call');
            await wx('USRZ-01', 'KZZZ');             // first hit of the day also sets the 'cached' counter's TTL
            await settle();
            cmds = 0;
            const r = await wx('USRZ-01', 'KZZZ');   // steady hit: validate 1 + activity 3 (seen, hour, airport; no TTLs) + cache read 1 + usage 2 = 7 (was 11)
            await settle();
            assert.equal(r.headers['x-wx-cache'], 'HIT');
            assert.ok(cmds <= 7, `cache hit used ${cmds} Redis commands`);
            assert.equal(val(`efb:users:USRZ-01:calls:${d}`), 3);
            cmds = 0;
            const u = await call('my-usage', { headers: { 'x-access-code': 'USRZ-01' } });
            assert.equal(cmds, 1, 'my-usage is one MGET');
            assert.equal(u.body.daily.used, 3);
            assert.equal(u.body.daily.cached, 2);
            assert.equal(u.body.hourly.used, 1);
        } finally { globalThis.fetch = inner; }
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

test('weather limits: hazards / metar_area / taf_history are rate limited like other weather requests', async () => {
    await withWx(async () => {
        addUser('USRH-01', { hourly_limit: 3 });
        const q = (station, type) => call('weather', { query: { station, type }, headers: { 'x-access-code': 'USRH-01', 'x-forwarded-for': '198.51.100.61' } });
        assert.notEqual((await q('ALL', 'hazards')).code, 429);
        assert.notEqual((await q('36_-124', 'metar_area')).code, 429);
        assert.notEqual((await q('KHAZ', 'taf_history')).code, 429);
        for (const [st, ty] of [['ALL', 'hazards'], ['36_-124', 'metar_area'], ['KHAZ', 'taf_history']]) {
            const r = await q(st, ty);
            assert.equal(r.code, 429, ty);
            assert.equal(r.body.by, 'user');
        }
    });
});

test('weather: near accepts up to 15 decimals, AVWX key fallback is capped at 3 attempts, _meta not sent to clients', async () => {
    await withWx(async () => {
        for (let i = 2; i <= 6; i++) process.env[`AVWX_KEY_${i}`] = 'dummy' + i;
        const inner = globalThis.fetch;
        let avwx = 0;
        globalThis.fetch = async (url, opts) => {
            if (String(url).startsWith('https://avwx.rest/')) { avwx++; return new Response('boom', { status: 500 }); }
            return inner(url, opts);
        };
        try {
            addUser('USRK-01');
            const r = await call('weather', { query: { station: '25.123456789012345,121.123456789012345', type: 'near' }, headers: { 'x-access-code': 'USRK-01', 'x-forwarded-for': '198.51.100.62' } });
            assert.equal(r.code, 503);
            assert.ok(r.headers['retry-after']);
            assert.ok(avwx <= 3, `${avwx} upstream attempts`);
            const bad = await call('weather', { query: { station: '25.1234567890123456,121.1', type: 'near' }, headers: { 'x-access-code': 'USRK-01' } });
            assert.equal(bad.code, 400);
        } finally {
            globalThis.fetch = inner;
            for (let i = 2; i <= 6; i++) delete process.env[`AVWX_KEY_${i}`];
        }
        addUser('USRK-02');
        const ok = await wx('USRK-02', 'KMET', '198.51.100.63');
        assert.equal(ok.code, 200);
        assert.equal(ok.body._meta, undefined);
    });
});

test('api-stats: counts only AVWX_KEY_1..9 and never divides by zero', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    for (let i = 1; i <= 9; i++) delete process.env[`AVWX_KEY_${i}`];
    process.env.AVWX_KEY_1 = 'a'; process.env.AVWX_KEY_12 = 'b';
    try {
        let r = await call('api-stats', { method: 'POST', headers: ip(95), body: { password: 'pw' } });
        assert.equal(r.code, 200);
        assert.equal(r.body.keys.length, 1, 'AVWX_KEY_12 ignored');
        delete process.env.AVWX_KEY_1;
        r = await call('api-stats', { method: 'POST', headers: ip(95), body: { password: 'pw' } });
        assert.equal(r.code, 200);
        assert.equal(r.body.aggregate.percentage, 0, 'no keys: 0, not NaN');
    } finally { delete process.env.AVWX_KEY_1; delete process.env.AVWX_KEY_12; delete process.env.API_ADMIN_PASSWORD; }
});

test('access: update rejects an empty name', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const origFetch = globalThis.fetch;
    try {
        addUser('USRN-01');
        const adm = (body, n) => call('access', { method: 'POST', headers: ip(n), body: { password: 'pw', ...body } });
        assert.equal((await adm({ action: 'update', code: 'USRN-01', name: '   ' }, 40)).code, 400);
        assert.equal((await adm({ action: 'update', code: 'USRN-01', name: '' }, 40)).code, 400);
        assert.equal((await adm({ action: 'update', code: 'USRN-01', name: 'New Name' }, 40)).code, 200);
    } finally { globalThis.fetch = origFetch; delete process.env.API_ADMIN_PASSWORD; }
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

// ── AWC data source ───────────────────────────────────────────────────────
import fs from 'node:fs';
const fx = n => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const FX = { metar: fx('awc-metar'), taf: fx('awc-taf'), airport: fx('awc-airport') };
const byId = (arr, id) => arr.find(x => x.icaoId === id);
const loadConv = () => import(`../api/weather.js?t=conv${++n}`);

test('awc converters: METAR → AVWX shape', async () => {
    const { awcMetarToAvwx: conv } = await loadConv();
    const k = conv(byId(FX.metar, 'KMHR'));
    assert.equal(k.station, 'KMHR');
    assert.ok(k.raw.startsWith('KMHR 022255Z'), 'METAR prefix stripped');
    assert.equal(k.wind_direction.value, 130);
    assert.equal(k.wind_speed.value, 8);
    assert.equal(k.wind_gust, null);
    assert.equal(k.visibility.value, 10);
    assert.equal(k.units.visibility, 'sm');
    assert.equal(k.altimeter.value, 29.78, 'US altimeter kept in inHg from the A2978 group');
    assert.equal(k.altimeter.repr, 'A2978');
    assert.equal(k.units.altimeter, 'inHg');
    assert.equal(k.flight_rules, 'VFR');
    assert.deepEqual(k.clouds, []);
    assert.equal(k.temperature.value, 15.9);
    assert.equal(k.dewpoint.value, 8.7);
    assert.equal(k.time.dt, '2026-12-02T22:55:00.000Z');
    assert.equal(k.remarks, 'AO2 T01590087 $');

    const t = conv(byId(FX.metar, 'RCTP'));
    assert.equal(t.flight_rules, 'MVFR');
    assert.deepEqual(t.clouds.map(c => [c.type, c.altitude]), [['FEW', 15], ['BKN', 150]]);
    assert.equal(t.visibility.value, 7000, 'metric visibility kept in metres (raw 7000), past the 130V200 group');
    assert.equal(t.units.visibility, 'm');
    assert.equal(t.altimeter.value, 1022);
    assert.equal(t.units.altimeter, 'hPa');
    assert.deepEqual(t.wind_variable_direction.map(x => x.value), [130, 200]);

    const e = conv(byId(FX.metar, 'EDDM'));
    assert.equal(e.flight_rules, 'LIFR');
    assert.deepEqual(e.clouds.map(c => [c.type, c.altitude]), [['VV', 3]], 'OVX / vertical visibility → VV003');
    assert.equal(e.visibility.value, 750, 'EDDM 0750 → 750 m');
    assert.equal(e.units.visibility, 'm');
    assert.deepEqual(e.wx_codes.map(w => w.repr), ['FZFG']);
    assert.equal(e.temperature.value, -2);

    const s = conv(byId(FX.metar, 'RCSS'));
    assert.deepEqual(s.wind_direction, { value: null, repr: 'VRB' });
    assert.equal(s.wind_speed.value, 2);
    assert.equal(s.visibility.value, 9999);   // "6+" with 9999 in the raw report
    assert.equal(s.units.visibility, 'm');
});

test('awc converters: TAF → AVWX shape', async () => {
    const { awcTafToAvwx: conv } = await loadConv();
    const t = conv(byId(FX.taf, 'EDDM'));
    assert.ok(t.raw.startsWith('EDDM 021700Z'));
    assert.equal(t.time.dt, '2026-12-02T17:00:00.000Z');
    assert.equal(t.forecast[0].type, 'FROM');
    assert.equal(t.forecast[0].start_time.dt, '2026-12-02T18:00:00.000Z');
    assert.ok(t.forecast.some(f => f.type === 'TEMPO'));
    assert.ok(t.forecast.some(f => f.type === 'BECMG'));
    for (const f of t.forecast) {
        assert.match(f.start_time.dt, /^\d{4}-\d\d-\d\dT.*Z$/);
        assert.match(f.end_time.dt, /^\d{4}-\d\d-\d\dT.*Z$/);
        assert.ok(['VFR', 'MVFR', 'IFR', 'LIFR'].includes(f.flight_rules), 'flight_rules per period');
    }
    assert.equal(t.forecast[0].flight_rules, 'LIFR');                 // 1.86 SM but OVC002 → LIFR by ceiling
    const temp = t.forecast.find(f => f.type === 'TEMPO');
    assert.equal(temp.flight_rules, 'LIFR');
    assert.equal(t.forecast[0].clouds[0].type, 'OVC');
    assert.equal(t.forecast[0].clouds[0].altitude, 2);
    assert.equal(t.units.visibility, 'sm');

    // FM → FROM
    const synth = conv({ icaoId: 'XXXX', rawTAF: 'TAF XXXX', issueTime: '2026-12-02T00:00:00.000Z', validTimeFrom: 1796169600, validTimeTo: 1796256000, fcsts: [
        { fcstChange: null, timeFrom: 1796169600, timeTo: 1796256000, wdir: 'VRB', wspd: 3, visib: '6+', clouds: [] },
        { fcstChange: 'FM', timeFrom: 1796190000, timeTo: 1796256000, wdir: 270, wspd: 10, wgst: 20, visib: 2, clouds: [{ cover: 'BKN', base: 800 }] },
        { fcstChange: 'PROB', probability: 30, timeFrom: 1796200000, timeTo: 1796210000, visib: 0.5, clouds: [] },
    ] });
    assert.deepEqual(synth.forecast.map(f => f.type), ['FROM', 'FROM', 'PROB']);
    assert.deepEqual(synth.forecast[0].wind_direction, { value: null, repr: 'VRB' });
    assert.equal(synth.forecast[0].visibility.value, 10);
    assert.equal(synth.forecast[0].end_time.dt, '2026-12-02T05:40:00.000Z', 'initial period ends where the FM starts');
    assert.equal(synth.forecast[1].wind_gust.value, 20);
    assert.equal(synth.forecast[1].flight_rules, 'IFR');
    assert.equal(synth.forecast[2].probability.value, 30);
    assert.equal(synth.forecast[2].flight_rules, 'LIFR');

    // vertical visibility: AWC gives feet in a TAF (real group of KMYL, 262327Z: "TEMPO 2707/2709 1/2SM FZFG VV002"), hundreds of feet in a METAR
    const low = (vertVis, visib) => conv({ icaoId: 'KMYL', rawTAF: 'TAF KMYL', validTimeFrom: 1798329600, validTimeTo: 1798416000, fcsts: [{ fcstChange: null, timeFrom: 1798329600, timeTo: 1798416000, wdir: 'VRB', wspd: 3, visib, vertVis, wxString: 'FZFG', clouds: [{ cover: 'OVX', base: null, type: null }] }] }).forecast[0];
    assert.deepEqual(low(200, 0.5).clouds.map(c => [c.type, c.altitude, c.repr]), [['VV', 2, 'VV002']], '200 ft, not 20,000 ft');
    assert.equal(low(400, 4).flight_rules, 'LIFR', 'the category sees the low ceiling'); assert.equal(low(1000, 6).clouds[0].altitude, 10); assert.equal(low(0, 0).clouds[0].altitude, 0);

    // Real forecast of Melbourne (262332Z): CAVOK ends the 1,000 ft ceiling before it, INTER is not TEMPO, and the TEMPO groups stand after a BECMG that begins later than they do
    const H = 3600, t0 = 1798329600, g = (fcstChange, a, b, o) => ({ fcstChange, timeFrom: t0 + a * H, timeTo: t0 + b * H, ...o }), c = (cover, base = null) => ({ cover, base, type: null });
    const melbourne = (more = '', extra = []) => conv({ icaoId: 'YMML', rawTAF: 'TAF AMD YMML 262332Z 2700/2806 33005KT 9999 FEW025 FM270200 19012KT 9999 -SHRA BKN040 FM271100 20008KT 9999 NSW SCT008 FM271400 20005KT 9999 BKN010 BECMG 2719/2720 03008KT CAVOK INTER 2703/2706 6000 SHRA FEW045TCU TEMPO 2711/2714 9999 BKN010 TEMPO 2714/2720 9999 BKN008' + more,
        validTimeFrom: t0, validTimeTo: t0 + 30 * H, fcsts: [g(null, 0, 2, { wdir: 330, wspd: 5, visib: '6+', clouds: [c('FEW', 2500)] }), g('FM', 2, 11, { wdir: 190, wspd: 12, visib: '6+', wxString: '-SHRA', clouds: [c('BKN', 4000)] }), g('FM', 11, 14, { wdir: 200, wspd: 8, visib: '6+', wxString: 'NSW', clouds: [c('SCT', 800)] }),
            g('FM', 14, 19, { wdir: 200, wspd: 5, visib: '6+', clouds: [c('BKN', 1000)] }), g('BECMG', 19, 30, { wdir: 30, wspd: 8, visib: '6+', wxString: 'NSW', clouds: [c('NSC')] }), g('TEMPO', 3, 6, { visib: 3.73, wxString: 'SHRA', clouds: [c('FEW', 4500)] }), g('TEMPO', 11, 14, { visib: '6+', clouds: [c('BKN', 1000)] }), g('TEMPO', 14, 20, { visib: '6+', clouds: [c('BKN', 800)] }), ...extra] });
    const m = melbourne();
    assert.deepEqual(m.forecast.map(f => [f.type, f.flight_rules]), [['FROM', 'VFR'], ['FROM', 'VFR'], ['FROM', 'VFR'], ['FROM', 'MVFR'], ['BECMG', 'VFR'], ['INTER', 'MVFR'], ['TEMPO', 'MVFR'], ['TEMPO', 'IFR']]);
    assert.equal(m.forecast[4].raw, 'BECMG 2719/2720 03008KT CAVOK'); assert.equal(m.forecast[7].raw, 'TEMPO 2714/2720 9999 BKN008');
    const mist = melbourne(' PROB30 TEMPO 2715/2717 6000 BR', [g('TEMPO', 15, 17, { probability: 30, visib: 3.73, wxString: 'BR', clouds: [] })]).forecast[8];
    assert.equal(mist.raw, 'PROB30 TEMPO 2715/2717 6000 BR'); assert.equal(mist.flight_rules, 'MVFR');
    const thick = conv({ icaoId: 'XXXX', rawTAF: 'TAF XXXX 270000Z 2700/2724 20005KT 9999 BKN004 BECMG 2719/2720 CAVOK TEMPO 2715/2717 6000 BR', validTimeFrom: t0, validTimeTo: t0 + 24 * H, fcsts: [g(null, 0, 19, { wdir: 200, wspd: 5, visib: '6+', clouds: [c('BKN', 400)] }), g('BECMG', 19, 24, { visib: '6+', clouds: [c('NSC')] }), g('TEMPO', 15, 17, { visib: 3.73, wxString: 'BR', clouds: [] })] });
    assert.deepEqual(thick.forecast.map(f => f.flight_rules), ['LIFR', 'VFR', 'LIFR'], 'a TEMPO without clouds keeps the ceiling of its own hours, not that of a later BECMG');
    assert.equal(melbourne(' TEMPO 2721/2723 3000 RA').forecast[4].raw, '', 'another number of groups than the text has: no words rather than wrong ones');
});

test('awc converters: airport → AVWX station shape', async () => {
    const { awcAirportToAvwx: conv } = await loadConv();
    const tp = conv(byId(FX.airport, 'RCTP')), mh = conv(byId(FX.airport, 'KMHR')), ss = conv(byId(FX.airport, 'RCSS'));
    assert.equal(tp.magnetic_variation, -4);
    assert.equal(mh.magnetic_variation, 13);
    assert.equal(ss.magnetic_variation, null);
    assert.equal(mh.icao, 'KMHR'); assert.equal(mh.iata, 'MHR'); assert.equal(mh.country, 'US');
    assert.equal(mh.latitude, 38.5553); assert.equal(mh.longitude, -121.2972);
    assert.equal(mh.elevation_ft, 98);
    const r = mh.runways.find(x => x.ident1 === '04L');
    assert.equal(r.ident2, '22R');
    assert.equal(r.bearing1, 54); assert.equal(r.bearing2, 234);
    assert.equal(r.true_heading1, 54); assert.equal(r.true_heading2, 234);
    assert.equal(r.length_ft, 6081); assert.equal(r.width_ft, 150);
    assert.equal(mh.runways.length, 2, 'helipads dropped');
    assert.equal(ss.runways[0].bearing2, 276);
});

// ── AWC handler ───────────────────────────────────────────────────────────
async function withAwc(fn, { awc, avwx, noDb } = {}) {
    process.env.AVWX_KEY_1 = 'dummy';
    process.env.ACCESS_GATE_ENABLED = 'true';
    const origFetch = globalThis.fetch;
    const calls = { awc: [], avwx: 0 };
    globalThis.fetch = async (url, opts) => {
        const u = String(url);
        if (u.startsWith(redis.url)) return noDb ? new Response(JSON.stringify({ error: 'ERR max requests limit exceeded. Limit: 500000, Usage: 500000.' }), { status: 400 }) : origFetch(url, opts);
        if (u.startsWith('https://aviationweather.gov/api/data/')) {
            calls.awc.push({ url: u, ua: opts?.headers?.['User-Agent'] });
            const own = awc && awc(u); if (own) return own;   // awc() may leave a call to the answer below
            const m = /data\/(metar|taf|airport)\?ids=([A-Z0-9,]+)&format=json/.exec(u);
            const ids = m[2].split(',');
            const arr = FX[m[1]].filter(x => ids.includes(x.icaoId));
            return arr.length ? new Response(JSON.stringify(arr), { status: 200 }) : new Response(null, { status: 204 });
        }
        if (u.startsWith('https://avwx.rest/')) {
            calls.avwx++;
            return avwx ? avwx(u) : new Response(JSON.stringify({ raw: 'AVWX-RAW', flight_rules: 'IFR' }), { status: 200 });
        }
        throw new Error('unexpected fetch ' + u);
    };
    try { await fn(calls); }
    finally {
        globalThis.fetch = origFetch;
        delete process.env.AVWX_KEY_1; delete process.env.ACCESS_GATE_ENABLED;
    }
}
const wxq = (code, query, ipAddr = '198.51.100.9') =>
    call('weather', { query, headers: { 'x-access-code': code, 'x-forwarded-for': ipAddr } });

test('weather awc: awc user gets AWC data (converted, cached, counted); default user stays on AVWX', async () => {
    await withAwc(async calls => {
        addUser('AWCA-01', { data_source: 'awc' });
        addUser('AWCB-01');
        let r = await wxq('AWCA-01', { station: 'KMHR', type: 'metar' });
        assert.equal(r.code, 200);
        assert.equal(r.headers['x-wx-source'], 'awc');
        assert.equal(r.headers['x-wx-cache'], 'MISS');
        assert.equal(r.body.wind_direction.value, 130);
        assert.equal(calls.awc.length, 1);
        assert.match(calls.awc[0].ua, /^METAR-GO\/\d+\.\d+\.\d+ \(\+https:\/\/metar-advanced\.vercel\.app\)$/);
        assert.equal(calls.avwx, 0);
        await settle();
        const d = today();
        assert.equal(val(`efb:users:AWCA-01:calls:${d}`), 1);
        assert.equal(val(`efb:users:AWCA-01:awc:${d}`), 1);
        assert.equal(val(`efb:users:AWCA-01:avwx:${d}`), 0);
        const ttl = redis.store.get('efb:awc:metar:KMHR');
        assert.ok(ttl && ttl.exp - Date.now() <= 120000);

        // second call: shared cache, no AWC fetch, no hourly unit
        const hourKey = rlKeys('efb:ratelimit:user:AWCA-01:')[0];
        const before = val(hourKey);
        r = await wxq('AWCA-01', { station: 'KMHR', type: 'metar' });
        assert.equal(r.headers['x-wx-cache'], 'HIT');
        assert.equal(r.headers['x-wx-source'], 'awc');
        assert.equal(calls.awc.length, 1);
        assert.equal(val(hourKey), before);
        await settle();
        assert.equal(val(`efb:users:AWCA-01:cached:${d}`), 1);

        // taf + station
        r = await wxq('AWCA-01', { station: 'RCTP', type: 'taf' });
        assert.equal(r.headers['x-wx-source'], 'awc');
        assert.ok(Array.isArray(r.body.forecast) && r.body.forecast.length > 0);
        r = await wxq('AWCA-01', { station: 'RCTP', type: 'station' });
        assert.equal(r.body.magnetic_variation, -4);
        const sttl = redis.store.get('efb:awc:station:RCTP');
        assert.ok(sttl.exp - Date.now() > 6 * 86400000);

        // default user: AVWX only
        r = await wxq('AWCB-01', { station: 'KMHR', type: 'metar' });
        assert.equal(r.headers['x-wx-source'], 'avwx');
        assert.equal(r.body.raw, 'AVWX-RAW');
        assert.equal(calls.avwx, 1);
        assert.equal(calls.awc.length, 3);
    });
});

test('weather awc: 204, error, timeout-style failure and unknown station fall back to AVWX', async () => {
    const failures = [
        () => new Response(null, { status: 204 }),
        () => new Response('boom', { status: 500 }),
        () => { throw new Error('network down'); },
        () => new Response('[]', { status: 200 }),
    ];
    for (const [i, awc] of failures.entries()) {
        await withAwc(async calls => {
            addUser('AWCC-01', { data_source: 'awc' });
            // Distinct station per case: a repeated one would be served from the
            // previous case's shared cache (no AVWX call) — that made this test flaky.
            const st = 'KFB' + (i + 1);
            const r = await wxq('AWCC-01', { station: st, type: 'metar' }, '198.51.100.20');
            assert.equal(r.code, 200);
            assert.equal(r.headers['x-wx-source'], 'avwx');
            assert.equal(r.body.raw, 'AVWX-RAW');
            assert.equal(calls.awc.length, 1);
            assert.equal(calls.avwx, 1);
        }, { awc });
    }
    // the hourly unit is charged once even when AWC fails first
    await withAwc(async () => {
        addUser('AWCD-01', { data_source: 'awc' });
        const r = await wxq('AWCD-01', { station: 'KQQ1', type: 'metar' }, '198.51.100.21');
        assert.equal(r.headers['x-wx-source'], 'avwx');
        const k = rlKeys('efb:ratelimit:user:AWCD-01:');
        assert.equal(k.length, 1);
        assert.equal(val(k[0]), 1);
    }, { awc: () => new Response(null, { status: 204 }) });
});

test('weather awc: metar_batch — one AWC request, cached afterwards, 400 for non-awc users', async () => {
    await withAwc(async calls => {
        addUser('AWCE-01', { data_source: 'awc' });
        addUser('AWCF-01');
        let r = await wxq('AWCE-01', { station: 'KMHR,RCTP,EDDM,rcss', type: 'metar_batch' });
        assert.equal(r.code, 200);
        assert.deepEqual(Object.keys(r.body).sort(), ['EDDM', 'KMHR', 'RCSS', 'RCTP']);
        assert.equal(r.body.KMHR.flight_rules, 'VFR');
        assert.equal(r.body.RCTP.wind_direction.value, 150);
        assert.equal(calls.awc.length, 1);
        assert.match(calls.awc[0].url, /metar\?ids=(KMHR,)?RCTP,EDDM,RCSS&format=json/);   // KMHR may already be cached by an earlier test
        await settle();
        const d = today();
        assert.equal(val(`efb:users:AWCE-01:calls:${d}`), 1);
        assert.equal(val(`efb:users:AWCE-01:awc:${d}`), 1);
        const k = rlKeys('efb:ratelimit:user:AWCE-01:');
        assert.equal(val(k[0]), 1, 'one hourly-limit unit for the whole batch');

        r = await wxq('AWCE-01', { station: 'KMHR,RCTP,EDDM,RCSS', type: 'metar_batch' });
        assert.equal(r.code, 200);
        assert.equal(r.body.EDDM.station, 'EDDM');
        assert.equal(calls.awc.length, 1, 'second batch served from cache');
        assert.equal(val(k[0]), 1);

        // unknown station → null, others filled
        r = await wxq('AWCE-01', { station: 'KMHR,ZZZZ', type: 'metar_batch' });
        assert.equal(r.body.KMHR.station, 'KMHR');
        assert.equal(r.body.ZZZZ, null);
        assert.equal(calls.awc.length, 2);

        // validation + non-awc user
        assert.equal((await wxq('AWCE-01', { station: 'KMHR,BAD', type: 'metar_batch' })).code, 400);
        const many = Array.from({ length: 41 }, (_, i) => 'K' + String(i).padStart(3, '0')).join(',');
        assert.equal((await wxq('AWCE-01', { station: many, type: 'metar_batch' })).code, 400);
        r = await wxq('AWCF-01', { station: 'KMHR,RCTP', type: 'metar_batch' });
        assert.equal(r.code, 400);
        assert.equal(calls.awc.length, 2);
    });
});

test('weather awc: metar_batch AWC failure → 502 (client falls back to per-airport)', async () => {
    await withAwc(async () => {
        addUser('AWCG-01', { data_source: 'awc' });
        const r = await wxq('AWCG-01', { station: 'KAAA,KBBB', type: 'metar_batch' }, '198.51.100.30');
        assert.equal(r.code, 502);
    }, { awc: () => new Response('x', { status: 503 }) });
});

test('weather: the database refuses every command (its monthly limit is used up): reports still come, from AWC; AVWX steps in only when AWC fails; one server alone keeps to the AWC limit', async () => {
    const ask = (type, station, more) => wxq('FULL-01', { type, station, ...more }, '198.51.100.50');
    await withAwc(async calls => {
        const m = await ask('metar', 'RCTP'), t = await ask('taf', 'RCTP'), s = await ask('station', 'RCTP'), b = await ask('metar_batch', 'RCTP,EDDM'), d = await ask('dash', 'RCTP,EDDM', { taf: 'RCTP', info: 'RCTP' });
        assert.deepEqual([m, t, s, b, d].map(r => r.code), [200, 200, 200, 200, 200]);
        assert.equal(m.body.wind_direction.value, 150); assert.ok(t.body.forecast.length > 0); assert.equal(s.body.magnetic_variation, -4); assert.equal(b.body.EDDM.station, 'EDDM');
        assert.deepEqual([Object.keys(d.body.metar).sort(), Object.keys(d.body.taf), Object.keys(d.body.station)], [['EDDM', 'RCTP'], ['RCTP'], ['RCTP']]);
        assert.equal(calls.avwx, 0, 'no key is needed'); assert.equal(calls.awc.length, 7);
    }, { noDb: true });
    await withAwc(async calls => { const r = await ask('metar', 'RCTP'); assert.equal(r.code, 200); assert.equal(r.body.raw, 'AVWX-RAW'); assert.equal(calls.avwx, 1); }, { noDb: true, awc: () => new Response('x', { status: 503 }) });
    process.env.AWC_MINUTE_LIMIT = '3';
    try {
        await withAwc(async calls => {
            let minute; const now = () => Math.floor(Date.now() / 6e4);
            do {
                minute = now(); calls.awc.length = 0; calls.avwx = 0; const h = await load('weather');
                for (let i = 0; i < 5; i++) { const res = mockRes(); await h({ method: 'GET', headers: { 'x-access-code': 'FULL-01' }, query: { type: 'metar', station: 'RCTP' }, socket: {} }, res); assert.equal(res.r.code, 200); }
            } while (now() !== minute);
            assert.deepEqual([calls.awc.length, calls.avwx], [3, 2], 'the fourth and fifth go to AVWX');
        }, { noDb: true });
    } finally { delete process.env.AWC_MINUTE_LIMIT; }
});

test('weather dash: AWC user gets METARs, forecasts and station data of every airport with one AWC call per kind', async () => {
    await withAwc(async calls => {
        for (const k of [...redis.store.keys()]) if (/^efb:(awc|wxcache|notaf):/.test(k)) redis.store.delete(k);
        addUser('DASH-01', { data_source: 'awc' });
        let r = await wxq('DASH-01', { station: 'RCTP,EDDM,rcss,ZZZZ', taf: 'RCTP,ZZZZ', info: 'RCTP', type: 'dash' }, '198.51.100.40');
        assert.equal(r.code, 200); assert.equal(r.headers['x-wx-source'], 'awc'); assert.equal(r.headers['cache-control'], 'no-store');
        assert.deepEqual(Object.keys(r.body.metar).sort(), ['EDDM', 'RCSS', 'RCTP'], 'an airport AWC does not know is left out: the app asks for it alone');
        assert.equal(r.body.metar.RCTP.wind_direction.value, 150); assert.ok(r.body.taf.RCTP.forecast.length > 0); assert.equal(r.body.station.RCTP.magnetic_variation, -4);
        assert.deepEqual(r.body.noTaf, ['ZZZZ']);
        assert.deepEqual(calls.awc.map(c => /data\/(\w+)\?/.exec(c.url)[1]).sort(), ['airport', 'metar', 'taf'], 'one call per kind'); assert.equal(calls.avwx, 1, 'AVWX is asked once whether it has a TAF for ZZZZ');
        const d = today(), k = rlKeys('efb:ratelimit:user:DASH-01:');
        assert.equal(val(k[0]), 1, 'one unit of the hourly limit'); assert.ok(redis.store.get(k[0]).exp, 'and it runs out');
        assert.equal(val(`efb:users:DASH-01:calls:${d}`), 4); assert.equal(val(`efb:users:DASH-01:awc:${d}`), 3); assert.equal(val(`efb:users:DASH-01:avwx:${d}`), 1);
        for (const f of ['calls', 'awc', 'avwx']) assert.ok(redis.store.get(`efb:users:DASH-01:${f}:${d}`).exp > Date.now() + 90 * 864e5, f + ' is kept 91 days, not for ever');
        assert.ok(redis.store.get('efb:notaf:ZZZZ').exp - Date.now() <= 7200e3, 'asked again after two hours');
        // the same single answers as before: the shared copies are the ones type=metar and type=taf use
        r = await wxq('DASH-01', { station: 'RCTP', type: 'taf' }, '198.51.100.40'); assert.equal(r.headers['x-wx-cache'], 'HIT');
        // again: nothing goes out, nothing counts against the limit
        r = await wxq('DASH-01', { station: 'RCTP,EDDM', taf: 'RCTP,ZZZZ', info: 'RCTP', type: 'dash' }, '198.51.100.40');
        assert.equal(r.headers['x-wx-cache'], 'HIT'); assert.equal(r.body.metar.EDDM.station, 'EDDM'); assert.deepEqual(r.body.noTaf, ['ZZZZ']);
        assert.equal(calls.awc.length, 3); assert.equal(calls.avwx, 1); assert.equal(val(k[0]), 1); assert.equal(val(`efb:users:DASH-01:cached:${d}`), 2);
    }, { avwx: u => u.includes('/taf/') ? new Response(null, { status: 204 }) : new Response('{"error":"x"}', { status: 400 }) });
});

test('weather dash: AVWX user: one AVWX call per airport and kind, at most six at a time, each counts; a slow TAF does not hold the METARs back', async () => {
    let now = 0, most = 0;
    await withAwc(async calls => {
        for (const k of [...redis.store.keys()]) if (/^efb:(awc|wxcache|notaf):/.test(k)) redis.store.delete(k);
        addUser('DASH-02');
        const ten = Array.from({ length: 10 }, (_, i) => 'KDA' + i), t0 = Date.now();
        const r = await wxq('DASH-02', { station: ten.join(','), taf: 'KDA0,KDA1', type: 'dash' }, '198.51.100.41');
        assert.equal(r.code, 200); assert.equal(r.headers['x-wx-source'], 'avwx'); assert.equal(Object.keys(r.body.metar).length, 10);
        assert.equal(r.body.metar.KDA3.raw, 'M KDA3'); assert.deepEqual(r.body.taf.KDA0, { raw: 'T KDA0' }); assert.equal(r.body.taf.KDA1, undefined, 'KDA1 takes four seconds: left out'); assert.deepEqual(r.body.noTaf, []);
        assert.ok(Date.now() - t0 < 2600, 'answered without waiting for it: ' + (Date.now() - t0)); assert.ok(most <= 6, 'at the same time: ' + most);
        assert.equal(calls.avwx, 12); assert.equal(val(rlKeys('efb:ratelimit:user:DASH-02:')[0]), 12, 'every AVWX call counts, as when they were asked one by one');
        assert.equal(val(`efb:users:DASH-02:avwx:${today()}`), 12); assert.equal(val(`efb:users:DASH-02:calls:${today()}`), 12);
    }, { avwx: async u => {
        now++; most = Math.max(most, now); const id = u.slice(-4), taf = u.includes('/taf/');
        await new Promise(ok => setTimeout(ok, taf && id === 'KDA1' ? 4000 : 60)); now--;
        return new Response(JSON.stringify({ raw: (taf ? 'T ' : 'M ') + id }), { status: 200 });
    } });
});

test('weather dash: bad lists 400, wrong code 403, limit 429, both sources down: an empty answer, so the app asks airport by airport', async () => {
    await withAwc(async calls => {
        addUser('DASH-03', { data_source: 'awc', hourly_limit: 1 }); addUser('DASH-04', { hourly_limit: 3 });
        const many = Array.from({ length: 41 }, (_, i) => 'K' + String(i).padStart(3, '0')).join(',');
        for (const q of [{ station: 'KMHR,BAD' }, { station: many }, { station: ',' }, { station: 'KMHR', taf: '../x' }, { station: 'KMHR', info: many }, { station: 'KMHR', taf: ['KMHR', 'KSFO'] }])
            assert.equal((await wxq('DASH-03', { ...q, type: 'dash' }, '198.51.100.42')).code, 400, JSON.stringify(q).slice(0, 60));
        assert.equal((await wxq('NOPE-77', { station: 'KMHR', type: 'dash' }, '198.51.100.43')).code, 403);
        assert.equal(calls.awc.length + calls.avwx, 0);
        let r = await wxq('DASH-03', { station: 'KDB1,KDB2', taf: 'KDB1', type: 'dash' }, '198.51.100.42');
        assert.equal(r.code, 200); assert.deepEqual(r.body, { metar: {}, taf: {}, station: {}, noTaf: [] }, 'nobody answered: nothing is said about TAFs either');
        assert.equal((await wxq('DASH-03', { station: 'KDB1', type: 'dash' }, '198.51.100.42')).code, 429);
        r = await wxq('DASH-04', { station: 'KDB1,KDB2,KDB3,KDB4', type: 'dash' }, '198.51.100.42'); assert.equal(r.code, 429, 'four calls do not fit into a limit of three'); assert.equal(calls.avwx, 3, 'two METARs and a TAF after the AWC had failed');
    }, { awc: () => new Response('x', { status: 503 }), avwx: () => new Response('x', { status: 503 }) });
});

/* ── Many people at once (2 January 2027) ── */
const clearWx = () => { for (const k of [...redis.store.keys()]) if (/^(efb:(awc|wxcache|notaf|api_events|obs|wind7d)|avwx:)/.test(k)) redis.store.delete(k); };
const oneServer = async code => { const h = await load('weather'); return async query => { const res = mockRes(); await h({ method: 'GET', headers: { 'x-access-code': code }, query, socket: {} }, res); return res.r; }; };   // call() starts a new server each time
const events = () => (redis.store.get('efb:api_events')?.v || []).map(e => JSON.parse(e));
const avwxOk = u => new Response(JSON.stringify(u.includes('/station/') ? { icao: u.slice(-4), name: 'AVWX ' + u.slice(-4) } : { raw: 'AVWX ' + u.slice(-4) }), { status: 200 });

test('AWC refuses (429) or blocks (403): it is left alone for five minutes, AVWX brings bundles and single reports; then it is tried again', async () => {
    for (const status of [429, 403]) {
        const real = Date.now;
        await withAwc(async calls => {
            clearWx(); addUser('REST-01', { data_source: 'awc' }); const ask = await oneServer('REST-01');
            try {
                let r = await ask({ type: 'dash', station: 'KRA1,KRA2', taf: 'KRA1', info: 'KRA1' });
                assert.equal(r.code, 200); assert.deepEqual([Object.keys(r.body.metar).sort(), Object.keys(r.body.taf), Object.keys(r.body.station)], [['KRA1', 'KRA2'], ['KRA1'], ['KRA1']], 'the bundle is complete all the same');
                assert.equal(calls.awc.length, 3); assert.equal(calls.avwx, 4);
                r = await ask({ type: 'metar', station: 'KRA3' }); assert.equal(r.headers['x-wx-source'], 'avwx');
                r = await ask({ type: 'metar_area', station: '40_-120' }); assert.deepEqual(r.body.pending, ['40_-120'], 'the map asks later as well'); assert.equal((await ask({ type: 'pireps', station: 'ALL' })).code, 503);
                r = await ask({ type: 'dash', station: 'KRA4' }); assert.equal(r.body.metar.KRA4.raw, 'AVWX KRA4'); assert.equal(r.headers['x-wx-source'], 'avwx');
                assert.equal(calls.awc.length, 3, 'not asked again');
                Date.now = () => real() + 301e3; await ask({ type: 'metar', station: 'KRA5' }); assert.equal(calls.awc.length, 4, 'after five minutes it is');
            } finally { Date.now = real; }
        }, { awc: () => new Response('x', { status }), avwx: avwxOk });
    }
});

test('a source does not answer: after 4.5 seconds the other one brings the bundle (the app waits 6), and the next minute nobody waits for the AWC', { timeout: 20000 }, async () => {
    const silent = ms => new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('x'), { name: 'AbortError' })), ms));
    await withAwc(async calls => {
        clearWx(); addUser('REST-02', { data_source: 'awc' }); addUser('REST-05'); const ask = await oneServer('REST-02'), ask2 = await oneServer('REST-05'), t0 = Date.now(), times = [];
        const [r, s] = await Promise.all([ask({ type: 'dash', station: 'KRB1,KRB2', taf: 'KRB1' }), ask2({ type: 'dash', station: 'RCTP,EDDM', taf: 'RCTP', info: 'RCTP' })].map(async p => { const x = await p; times.push(Date.now() - t0); return x; }));
        assert.ok(times.every(t => t > 4300 && t < 5800), 'took ' + times);
        assert.deepEqual([r.body.metar.KRB1.raw, r.body.metar.KRB2.raw, r.body.taf.KRB1.raw], ['AVWX KRB1', 'AVWX KRB2', 'AVWX KRB1'], 'the AWC is silent');
        assert.deepEqual([Object.keys(s.body.metar).sort(), Object.keys(s.body.taf), Object.keys(s.body.station), s.headers['x-wx-source']], [['EDDM', 'RCTP'], ['RCTP'], ['RCTP'], 'awc'], 'AVWX is silent');
        const t1 = Date.now(), n = calls.awc.length, next = await ask({ type: 'dash', station: 'KRB3' }); assert.equal(next.body.metar.KRB3.raw, 'AVWX KRB3'); assert.ok(Date.now() - t1 < 1000); assert.equal(calls.awc.length, n);
        const m = await ask({ type: 'metar_area', station: '36_-124' }); assert.equal(m.code, 200, 'the map has no other source: it may still ask'); assert.equal(calls.awc.length, n + 1);
        await new Promise(ok => setTimeout(ok, 700));   // the silent AVWX calls end
    }, { awc: u => /KRB/.test(u) ? silent(4500) : /bbox/.test(u) ? new Response('[]', { status: 200 }) : null, avwx: u => /RCTP|EDDM/.test(u) ? silent(4900) : avwxOk(u) });
    clearWx();
});

test('the minute limit of the AWC is used up: a bundle comes from AVWX in one piece; only when that has no key left either it is refused', async () => {
    process.env.AWC_MINUTE_LIMIT = '0';
    try {
        await withAwc(async calls => {
            clearWx(); addUser('REST-03', { data_source: 'awc' }); redis.store.set('efb:awc:metar:RCSS', { v: JSON.stringify({ raw: 'FROM THE AWC' }), exp: Date.now() + 1e6 });
            let r = await wxq('REST-03', { type: 'dash', station: 'RCSS,RCTP,EDDM' }); assert.equal(r.code, 200); assert.equal(r.headers['x-wx-source'], 'avwx'); assert.equal(Object.keys(r.body.metar).length, 3); assert.equal(calls.awc.length, 0);
            assert.equal(r.body.metar.RCSS.raw, 'FROM THE AWC', 'what was there already is kept'); assert.equal(calls.avwx, 2, 'and not asked again');
            clearWx(); addUser('REST-04'); redis.store.set(`avwx:usage:${today()}:key1`, { v: '4000', exp: Date.now() + 1e6 });
            r = await wxq('REST-04', { type: 'dash', station: 'RCTP,EDDM' }); assert.equal(r.code, 503, 'both are used up'); r = await wxq('REST-04', { type: 'metar', station: 'RCTP' }); assert.equal(r.code, 503);
        }, { avwx: avwxOk });
    } finally { delete process.env.AWC_MINUTE_LIMIT; clearWx(); }
});

test('AVWX has no key left for today (or is down): the AWC steps in for AVWX users, in one bundle; the event log says so once, not for every airport', async () => {
    await withAwc(async calls => {
        clearWx(); addUser('LEFT-01'); redis.store.set(`avwx:usage:${today()}:key1`, { v: '4000', exp: Date.now() + 1e6 }); const ask = await oneServer('LEFT-01');
        let r = await ask({ type: 'dash', station: 'RCTP,EDDM', taf: 'RCTP', info: 'RCTP' });
        assert.equal(r.code, 200); assert.equal(r.headers['x-wx-source'], 'awc'); assert.deepEqual(Object.keys(r.body.metar).sort(), ['EDDM', 'RCTP']); assert.ok(r.body.taf.RCTP && r.body.station.RCTP); assert.equal(calls.awc.filter(c => /metar\?/.test(c.url)).length, 1);
        r = await ask({ type: 'metar', station: 'RCSS' }); assert.equal(r.code, 200); assert.equal(r.headers['x-wx-source'], 'awc'); assert.equal(calls.avwx, 0);
        r = await ask({ type: 'metar', station: 'ZZZZ' }); assert.equal(r.code, 503, 'an airport the AWC does not know');
        assert.deepEqual(events().map(e => [e.type, e.detail]), [['exhausted', 'all keys at daily limit']]);
    });
    await withAwc(async calls => {
        clearWx(); addUser('LEFT-02'); const r = await wxq('LEFT-02', { type: 'metar', station: 'RCTP' }); assert.equal(r.code, 200); assert.equal(r.headers['x-wx-source'], 'awc'); assert.equal(calls.avwx, 1); assert.equal(calls.awc.length, 1);
        assert.equal(val(rlKeys('efb:ratelimit:user:LEFT-02:')[0]), 1, 'one request, counted once');
    }, { avwx: () => new Response('x', { status: 500 }) });
    clearWx();
});

test('an airport without a TAF: one AVWX call, no other key, nothing in the event log; AVWX is asked again after 30 minutes for its own users, after two hours for AWC users', async () => {
    let refuse = false;
    for (const answer of [() => new Response(null, { status: 204 }), () => new Response('{"error":"x"}', { status: 400 }), () => new Response('{"error":"x"}', { status: 404 })]) await withAwc(async calls => {
        clearWx(); process.env.AVWX_KEY_2 = 'dummy2'; addUser('NTAF-01'); addUser('NTAF-02', { data_source: 'awc' });
        try {
            let r = await wxq('NTAF-01', { type: 'taf', station: 'KNTA' }); assert.equal(r.code, 404); assert.equal(calls.avwx, 1);
            r = await wxq('NTAF-01', { type: 'taf', station: 'KNTA' }); assert.equal(r.code, 404); r = await wxq('NTAF-02', { type: 'taf', station: 'KNTA' }); assert.equal(r.code, 404);
            assert.equal(calls.avwx, 1, 'remembered for everybody'); assert.equal(calls.awc.length, 1, 'an AWC user still asks the AWC first: a new TAF is there at once'); assert.deepEqual(events(), []);
            assert.ok(redis.store.get('efb:notaf:KNTA').exp - Date.now() <= 7200e3);
            const real = Date.now, later = async (min, code, q) => { Date.now = () => real() + min * 6e4; try { const r = await wxq(code, q); return [r.code, calls.avwx]; } finally { Date.now = real; } }, one = { type: 'taf', station: 'KNTA' }, board = { type: 'dash', station: 'KNTM', taf: 'KNTA' };
            redis.store.set('efb:wxcache:metar:KNTM', { v: '{"raw":"M"}', exp: real() + 1e8 }); redis.store.set('efb:awc:metar:KNTM', { v: '{"raw":"M"}', exp: real() + 1e8 });
            assert.deepEqual([await later(25, 'NTAF-01', one), await later(25, 'NTAF-01', board), await later(110, 'NTAF-02', one), await later(110, 'NTAF-02', board)], [[404, 1], [200, 1], [404, 1], [200, 1]]);
            assert.deepEqual([await later(31, 'NTAF-01', board), await later(50, 'NTAF-01', one), await later(62, 'NTAF-01', one)], [[200, 2], [404, 2], [404, 3]], 'a new TAF is never later than that'); assert.equal([1, 2].reduce((a, k) => a + val(`avwx:usage:${today()}:key${k}`), 0), 3, 'they were calls like any other');
            // the AWC refuses: what AVWX said 40 minutes ago is not enough then, for AWC users either. First a server that finds out with this request, then one that leaves the AWC alone already
            refuse = true; const rest = await oneServer('NTAF-02'), two = { type: 'dash', station: 'KNTM', taf: 'KNTA,KNTB' }; await rest({ type: 'metar', station: 'KNTX' });
            const said = async (min, ask, q) => { redis.store.delete('efb:notaf:KNTB'); redis.store.set('efb:notaf:KNTA', { v: String(real() - min * 6e4), exp: real() + 1e8 }); const n = calls.avwx, r = await ask(q); return [r.code, calls.avwx - n]; };
            for (const ask of [q => wxq('NTAF-02', q), rest]) assert.deepEqual([await said(20, ask, one), await said(40, ask, one), await said(20, ask, two), await said(40, ask, two)], [[404, 0], [404, 1], [200, 1], [200, 2]], 'KNTB is new each time'); refuse = false;
            const asked = calls.awc.length; assert.deepEqual([await said(40, rest, one), await said(40, rest, two), calls.awc.length], [[404, 1], [200, 2], asked], 'and it stays like that until the rest is over');
            const back = q => wxq('NTAF-02', q); assert.deepEqual([await said(40, back, one), await said(40, back, two)], [[404, 0], [200, 1]], 'the AWC answers again');
        } finally { delete process.env.AVWX_KEY_2; }
    }, { avwx: answer, awc: () => refuse ? new Response('{}', { status: 429 }) : null });
    clearWx();
});

test('weather dash: an airport without a TAF is asked about once in two hours, however often its METAR is renewed', async () => {
    await withAwc(async calls => {
        clearWx(); addUser('NTAF-03', { data_source: 'awc' }); const ask = () => wxq('NTAF-03', { type: 'dash', station: 'RCTP,EDDM,RCSS', taf: 'RCTP,RCSS', info: 'RCSS' });
        let r = await ask(); assert.deepEqual([Object.keys(r.body.taf), r.body.noTaf, calls.avwx], [['RCTP'], ['RCSS'], 1]);
        for (let i = 0; i < 3; i++) {   // ten minutes later: METARs and TAFs have left the shared cache
            for (const k of [...redis.store.keys()]) if (/^efb:awc:(metar|taf|station):/.test(k)) redis.store.delete(k);
            r = await ask(); assert.deepEqual([Object.keys(r.body.metar).sort(), Object.keys(r.body.taf), r.body.noTaf, calls.avwx], [['EDDM', 'RCSS', 'RCTP'], ['RCTP'], ['RCSS'], 1], 'round ' + i);
        }
    }, { awc: u => /taf\?ids/.test(u) ? new Response(JSON.stringify(FX.taf.filter(x => x.icaoId === 'RCTP')), { status: 200 }) : null, avwx: () => new Response('{"error":"x"}', { status: 400 }) });
    clearWx();
});

test('trend chart and magnetic variation have a small share of their own: with METARs the AWC never gets its 100 calls a minute', async () => {
    await withAwc(async calls => {
        clearWx(); addUser('SIDE-01', { data_source: 'awc' }); addUser('SIDE-02'); const headers = { 'x-access-code': 'SIDE-01' }, codes = []; let minute; const now = () => Math.floor(Date.now() / 6e4);
        do { minute = now(); clearWx(); calls.awc.length = 0; codes.length = 0; for (let i = 0; i < 18; i++) codes.push((await call('obs-history', { query: { icao: 'KS' + String(i).padStart(2, '0') }, headers })).code); } while (now() !== minute);
        assert.deepEqual([codes.filter(c => c === 200).length, codes.filter(c => c === 502).length, calls.awc.length], [15, 3, 15]);
        assert.equal((await wxq('SIDE-01', { type: 'metar', station: 'RCTP' })).headers['x-wx-source'], 'awc', 'a METAR still goes through');
        // twenty new airports of an AVWX user: one AWC call for all of them
        clearWx(); calls.awc.length = 0; const twenty = Array.from({ length: 20 }, (_, i) => 'KT' + String(i).padStart(2, '0')).concat('RCTP'), r = await wxq('SIDE-02', { type: 'dash', station: 'RCTP', info: twenty.join() });
        assert.equal(Object.keys(r.body.station).length, 21); assert.equal(r.body.station.RCTP.magnetic_variation, -4); assert.equal(r.body.station.KT07.magnetic_variation, null); assert.equal(calls.awc.length, 1);
        // stored while the AWC could not be asked: completed by the next bundle
        redis.store.delete('efb:awc:magdec:RCSS'); redis.store.set('efb:wxcache:station:RCSS', { v: JSON.stringify({ icao: 'RCSS', name: 'BARE' }), exp: Date.now() + 1e6 }); const b = await wxq('SIDE-02', { type: 'dash', station: 'RCTP', info: 'RCSS' }); assert.deepEqual([b.body.station.RCSS.name, b.body.station.RCSS.magnetic_variation], ['BARE', null]);
    }, { avwx: avwxOk });
    // the AWC has a fault of its own: one call per kind, then AVWX; it is not asked for the magnetic variation of every airport on top of that
    await withAwc(async calls => {
        clearWx(); addUser('SIDE-03', { data_source: 'awc' }); const ask = await oneServer('SIDE-01'), q = { type: 'dash', station: 'KSE1,KSE2', taf: 'KSE1', info: 'KSE1,KSE2,KSE3' }; let r = await ask(q);
        assert.equal(Object.keys(r.body.station).length, 3); assert.equal(calls.awc.length, 3); assert.equal('magnetic_variation' in r.body.station.KSE1, false, 'left out, so the app asks for it later'); assert.equal(calls.avwx, 6);
        r = await ask({ ...q, station: 'KSE1,KSE2,KSE4' }); assert.equal(calls.awc.length, 3, 'for a minute it is not asked'); assert.equal(Object.keys(r.body.metar).length, 3); assert.equal(calls.avwx, 7, 'only the new airport');
        // somebody else on another server: the AWC is asked once more, AVWX only for what nobody has had yet
        r = await wxq('SIDE-03', { ...q, station: 'KSE1,KSE2,KSE5' }); assert.equal(calls.awc.length, 6); assert.deepEqual([Object.keys(r.body.metar).sort(), Object.keys(r.body.taf), Object.keys(r.body.station).length], [['KSE1', 'KSE2', 'KSE5'], ['KSE1'], 3]); assert.equal(calls.avwx, 8);
    }, { awc: () => new Response('x', { status: 500 }), avwx: avwxOk });
    clearWx();
});

test('event log: two database commands for a line, never more than about 200 lines', async () => {
    await withAwc(async () => {
        clearWx(); addUser('EVNT-01', { data_source: 'awc' }); const inner = globalThis.fetch; let n = 0; globalThis.fetch = async (u, o) => { if (String(u).startsWith(redis.url) && /api_events/.test(o.body)) n++; return inner(u, o); };
        try { await wxq('EVNT-01', { type: 'metar', station: 'RCTP' }); } finally { globalThis.fetch = inner; }
        assert.equal(events().length, 1); assert.equal(n, 2); assert.ok(redis.store.get('efb:api_events').exp - Date.now() <= 1728e5, 'gone after 48 hours');
        const line = redis.store.get('efb:api_events').v[0]; redis.store.get('efb:api_events').v = Array(221).fill(line); await wxq('EVNT-01', { type: 'metar', station: 'RCSS' }); assert.equal(events().length, 200);
    }, { awc: () => new Response('x', { status: 500 }) });
    clearWx();
});

test('access: data_source validated on create/update, listed; my-usage reports it', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    try {
        const adm = (body, k) => call('access', { method: 'POST', headers: ip(k), body: { password: 'pw', ...body } });
        let r = await adm({ action: 'create', code: 'DSRC-01', name: 'DS', data_source: 'xyz' }, 30);
        assert.equal(r.code, 400);
        r = await adm({ action: 'create', code: 'DSRC-01', name: 'DS' }, 31);
        assert.equal(r.code, 200);
        assert.equal(JSON.parse(redis.store.get('efb:users:DSRC-01').v).data_source, 'avwx');
        r = await adm({ action: 'update', code: 'DSRC-01', data_source: 'xyz' }, 32);
        assert.equal(r.code, 400);
        r = await adm({ action: 'update', code: 'DSRC-01', data_source: 'awc' }, 33);
        assert.equal(r.code, 200);
        r = await adm({ action: 'update', code: 'DSRC-01', name: 'Renamed' }, 34);   // absent → unchanged
        assert.equal(JSON.parse(redis.store.get('efb:users:DSRC-01').v).data_source, 'awc');
        redis.store.set(`efb:users:DSRC-01:awc:${today()}`, { v: '7', exp: 0 });
        r = await adm({ action: 'list' }, 35);
        const u = r.body.users.find(x => x.code === 'DSRC-01');
        assert.equal(u.data_source, 'awc');
        assert.equal(u.awc_today, 7);
        r = await call('my-usage', { headers: { 'x-access-code': 'DSRC-01' } });
        assert.equal(r.body.data_source, 'awc');
        assert.equal(r.body.daily.awc, 7);
        r = await call('my-usage', { headers: { 'x-access-code': 'USRE-01' } });
        assert.equal(r.body.data_source, 'avwx');
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});

test('weather station (AVWX): magnetic variation added from AWC, cached; null when AWC has none; cached AVWX copies get it too', async () => {
    await withAwc(async calls => {
        addUser('AVWX-MV', {});
        // fresh AVWX station: no variation in AVWX → filled from AWC (KMHR 13E)
        let r = await wxq('AVWX-MV', { station: 'KMHR', type: 'station' });
        assert.equal(r.code, 200);
        assert.equal(r.body.magnetic_variation, 13);
        assert.equal(r.body.name, 'AVWX STATION', 'AVWX data kept');
        const awcAfterFirst = calls.awc.length;
        assert.equal(awcAfterFirst, 1);
        // second request: shared cache hit, variation still there, no new AWC call
        r = await wxq('AVWX-MV', { station: 'KMHR', type: 'station' });
        assert.equal(r.headers['x-wx-cache'], 'HIT');
        assert.equal(r.body.magnetic_variation, 13);
        assert.equal(calls.awc.length, awcAfterFirst);
        // AWC record without a value ('--') → explicit null (checked), cached as 'none'
        r = await wxq('AVWX-MV', { station: 'RCSS', type: 'station' });
        assert.equal(r.body.magnetic_variation, null);
        assert.ok('magnetic_variation' in r.body);
        assert.match(String(redis.store.get('efb:awc:magdec:RCSS')?.v), /^"?none"?$/);
        // a station copy cached before this change (no field) gets it on the way out: RCTP 4W → −4
        redis.store.set('efb:wxcache:station:RCTP', { v: JSON.stringify({ icao: 'RCTP', name: 'OLD COPY' }), exp: Date.now() + 3600000 });
        r = await wxq('AVWX-MV', { station: 'RCTP', type: 'station' });
        assert.equal(r.headers['x-wx-cache'], 'HIT');
        assert.equal(r.body.name, 'OLD COPY');
        assert.equal(r.body.magnetic_variation, -4);
    }, { avwx: () => new Response(JSON.stringify({ icao: 'X', name: 'AVWX STATION', latitude: 1, longitude: 2 }), { status: 200 }) });
});

test('weather station (AVWX): AWC down → station still served, variation left unset (retried later)', async () => {
    await withAwc(async () => {
        addUser('AVWX-MV2', {});
        const r = await wxq('AVWX-MV2', { station: 'KSQL', type: 'station' });
        assert.equal(r.code, 200);
        assert.equal(r.body.name, 'AVWX STATION');
        assert.ok(!('magnetic_variation' in r.body));
        assert.equal(redis.store.get('efb:awc:magdec:KSQL'), undefined, 'nothing cached on failure');
    }, { awc: () => new Response('down', { status: 503 }), avwx: () => new Response(JSON.stringify({ icao: 'X', name: 'AVWX STATION' }), { status: 200 }) });
});

// ── mos ───────────────────────────────────────────────────────────────────
const lavRow = (h, o) => Object.assign({ model: 'LAV', runtime_utc: '2030-01-01T00:00:00.000', ftime_utc: `2030-01-01T${String(h).padStart(2, '0')}:00:00.000`,
    cig: 8, vis: 7, ccg: 8, cvs: 7, wdr: 130, wsp: 11, gst: null, p01: 5, ppo: 8.0, lp1: 0.0, cp1: 1.0, obv: 'N ', tmp: 49, dpt: 45, cld: 'OV' }, o);
const nbsRow = (h, o) => Object.assign({ model: 'NBS', runtime_utc: '2029-12-31T18:00:00.000', ftime_utc: `2030-01-02T${String(h).padStart(2, '0')}:00:00.000`,
    cig: -88, vis: 100, wdr: 90, wsp: 3, gst: 5, p06: 6.0, t03: 0, tmp: 47, dpt: 46, sky: 38, lcb: 60 }, o);
const mosFetch = (handlers, origFetch, seen) => async (url, opts) => {
    if (String(url).startsWith(redis.url)) return origFetch(url, opts);
    const u = new URL(String(url));
    if (u.origin + u.pathname === 'https://tgftp.nws.noaa.gov/data/raw/fo/fous11.kwno.lav.usa.txt') {
        if (seen) seen.push('TXT');
        return handlers.TXT ? handlers.TXT() : new Response('down', { status: 503 });
    }
    assert.equal(u.origin + u.pathname, 'https://mesonet.agron.iastate.edu/api/1/mos.json');
    const m = u.searchParams.get('model');
    if (seen) seen.push(`${u.searchParams.get('station')}:${m}`);
    return handlers[m]();
};

// Real KBOS block from NOAA's LAMP bulletin (FOUS11 KWNO, 6 Dec 2026 2030 UTC; public domain), with its \x1e prefix and the next station's header.
const LAMP_FIXTURE = "OBV   N  N  N  N  N  N  N  N  N  N  N BR BR BR BR BR BR BR BR BR BR BR BR  N  N  \n                                                                                 \n\u001eKBOS   GFS LAMP GUIDANCE  12/06/2026  2030 UTC                                  \nUTC  21 22 23 00 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20 21  \nTMP  42 41 41 41 41 41 42 43 44 45 46 48 49 51 52 54 55 57 60 62 63 64 61 57 53  \nDPT  33 34 35 35 36 38 39 41 42 44 46 48 49 51 52 54 55 57 56 56 54 53 47 40 37  \nWDR  11 11 12 13 14 14 13 13 13 12 13 13 14 14 15 15 16 20 20 23 23 24 28 28 28  \nWSP  08 08 08 09 09 10 12 12 13 14 16 17 16 18 21 23 19 17 17 16 15 15 19 21 20  \nWGS  NG NG NG NG NG NG NG NG NG NG 24 24 25 26 29 30 26 25 25 24 24 23 28 30 30  \nPPO   0  0  0  0  0  0  1 12 27 37 58 77 94100100100100 87 74 66 57 41 31 23 17  \nPCO   N  N  N  N  N  N  N  N  N  N  Y  Y  Y  Y  Y  Y  Y  Y  Y  Y  Y  Y  N  N  N  \nP01   0  0  0  0  0  1  3 12 19 58 80 85 86 87 98 90 74 53 44 24 19 25  7  3  1  \nPC1   N  N  N  N  N  N  N  N  N  Y  Y  Y  Y  Y  Y  Y  Y  Y  Y  N  N  N  N  N  N  \nP06                             82                98                92           \nLP1   0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  \nLC1   N  N  N  N  N  N  N  N  N  N  N  N  N  N  N  N  N  N  N  N  N  N  N  N  N  \nCP1   0  0  0  0  0  0  1  1  2 15 11 14 16  9 24 22 20 18 12  9 10 14 14  7  3  \nCC1   N  N  N  N  N  N  N  N  N  L  N  L  L  N  M  M  M  L  L  N  N  L  L  N  N  \nPOZ   0  1  1  1  1  1  1  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  0  \nPOS  14 14 16 18 15 13 11  7  3  0  0  0  0  0  0  0  0  0  0  0  0  0  1  2  4  \nTYP   R  R  R  R  R  R  R  R  R  R  R  R  R  R  R  R  R  R  R  R  R  R  R  R  R  \nCLD  OV OV OV OV OV OV OV OV OV OV OV OV OV OV OV OV OV OV OV OV OV OV OV BK BK  \nCIG   5  5  5  5  5  4  4  4  4  4  3  3  3  3  3  2  2  2  2  2  2  4  6  6  8  \nCCG   5  5  5  4  4  4  4  4  4  3  4  3  3  3  3  3  3  3  2  2  3  5  6  7  8  \nVIS   7  7  7  7  7  7  7  7  7  5  5  4  4  4  4  3  3  3  3  4  5  6  7  7  7  \nCVS   7  7  7  7  7  7  7  7  7  5  5  5  5  5  4  4  3  3  4  4  5  5  7  7  7  \nOBV   N  N  N  N  N  N  N  N  N BR BR BR BR BR BR FG FG BR BR BR BR  N  N  N  N  \n                                                                                 \n\u001eKBTP   GFS LAMP GUIDANCE  12/06/2026  2030 UTC                                  ";

test('mos: rejects bad ICAO', async () => {
    for (const icao of ['', 'KS', 'KSFOX', '../x', 'K-FO']) {
        const r = await call('mos', { query: { icao } });
        assert.equal(r.code, 400, icao);
    }
});

test('mos: maps LAMP codes and NBM units to flight categories, then serves from cache', async () => {
    const origFetch = globalThis.fetch;
    const seen = [];
    globalThis.fetch = mosFetch({
        LAV: () => new Response(JSON.stringify({ data: [
            lavRow(1),                                        // VFR
            lavRow(2, { cig: 5 }),                            // 2000–3000 ft → MVFR
            lavRow(3, { vis: 4, ccg: 2, cvs: 7 }),            // 2–<3 SM → IFR; if precip 200–400 ft → LIFR
            lavRow(4, { cig: 2, vis: 4, obv: 'BR', lp1: 30 }),// 200–400 ft → LIFR
            lavRow(5, { cig: 99, vis: 7, wdr: 990, wsp: 99, gst: 999 }), // ceiling missing, vis VFR → unknown; IEM's missing-wind codes
            lavRow(6, { cig: 3, vis: 999 }),                  // 500–900 ft, vis missing → IFR
        ] }), { status: 200 }),
        NBS: () => new Response(JSON.stringify({ data: [
            nbsRow(3), nbsRow(6, { cig: 25, vis: 60 }), nbsRow(9, { cig: 8, vis: 100 }), nbsRow(12, { cig: 3, vis: 100 }), nbsRow(15, { cig: -88, vis: 25 }),
        ] }), { status: 200 }),
    }, origFetch, seen);
    try {
        let r = await call('mos', { query: { icao: 'kmos' } });
        assert.equal(r.code, 200);
        assert.equal(r.headers['cache-control'], 'public, s-maxage=300');
        assert.deepEqual(seen.sort(), ['KMOS:LAV', 'KMOS:NBS']);
        const L = r.body.lamp.rows;
        assert.equal(r.body.lamp.run, '2030-01-01T00:00:00.000Z');
        assert.deepEqual(L.map(x => x.cat), ['VFR', 'MVFR', 'IFR', 'LIFR', null, 'IFR']);
        assert.equal(L[0].t, '2030-01-01T01:00:00.000Z');
        assert.equal(L[2].ccat, 'LIFR');
        assert.equal(L[3].obv, 'BR'); assert.equal(L[0].obv, null);
        assert.equal(L[3].lightning, 30); assert.equal(L[0].wdir, 130); assert.equal(L[0].wspd, 11); assert.equal(L[0].ppo, 8);
        assert.equal(L[4].cig, null, '99 = missing');
        assert.deepEqual([L[4].wdir, L[4].wspd, L[4].gust], [null, null, null], 'WDR 990 / WSP 99 / GST 999 = missing wind, not 99 kt');
        const N = r.body.nbm.rows;
        assert.deepEqual(N.map(x => x.cat), ['VFR', 'MVFR', 'IFR', 'LIFR', 'IFR']);
        assert.equal(N[0].cigFt, -1, '-88 = unlimited');
        assert.equal(N[0].visSM, 10, '100 = more than 10 mi');
        assert.equal(N[1].cigFt, 2500); assert.equal(N[1].visSM, 6);
        assert.match(r.body.source, /Iowa Environmental Mesonet/);
        const before = seen.length;
        r = await call('mos', { query: { icao: 'KMOS' } });
        assert.equal(r.code, 200);
        assert.equal(seen.length, before, 'second lookup should come from cache');
        assert.ok(redis.store.has('efb:mos2:KMOS'), 'cached under efb:mos2:{ICAO}');
        assert.equal(L[0].tmpF, 49); assert.equal(L[0].dptF, 45); assert.equal(L[0].sky, 'OV');
        assert.equal(N[0].skyPct, 38); assert.equal(N[0].baseFt, 6000); assert.equal(N[0].tmpF, 47);
    } finally { globalThis.fetch = origFetch; }
});

test('mos: 404 for an airport with no MOS (cached), 502 when the source is down', async () => {
    const origFetch = globalThis.fetch;
    const seen = [];
    globalThis.fetch = mosFetch({ LAV: () => new Response('{}', { status: 404 }), NBS: () => new Response('{}', { status: 404 }) }, origFetch, seen);
    try {
        let r = await call('mos', { query: { icao: 'RCTP' } });
        assert.equal(r.code, 404);
        const n = seen.length;
        r = await call('mos', { query: { icao: 'RCTP' } });
        assert.equal(r.code, 404);
        assert.equal(seen.length, n, '"no MOS" answer is cached too');
        globalThis.fetch = mosFetch({ LAV: () => new Response('down', { status: 503 }), NBS: () => new Response('down', { status: 503 }) }, origFetch);
        r = await call('mos', { query: { icao: 'KDWN' } });
        assert.equal(r.code, 502);
        assert.equal(redis.store.get('efb:mos2:KDWN'), undefined, 'nothing cached on failure');
        assert.ok(redis.store.has('efb:mos2:iemdown'), 'IEM marked down for a few minutes');
        redis.store.delete('efb:mos2:iemdown');
        globalThis.fetch = mosFetch({ LAV: () => new Response('down', { status: 503 }), NBS: () => new Response(JSON.stringify({ data: [nbsRow(3)] }), { status: 200 }) }, origFetch);
        r = await call('mos', { query: { icao: 'KHLF' } });
        assert.equal(r.code, 200, 'one model is enough');
        assert.equal(r.body.lamp, null);
        assert.equal(r.body.nbm.rows.length, 1);
        assert.equal(r.body.stale, undefined, 'fresh result is not marked stale');
        // Source goes down after the 10-minute cache expires: serve the last good result, marked stale, not cached
        assert.equal(redis.store.has('efb:mos2:last:KHLF'), false, 'partial result (one model rejected) is not kept as last good');
        const partialTtl = redis.store.get('efb:mos2:KHLF');
        assert.ok(partialTtl.exp - Date.now() <= 60e3, 'partial result cached for 60 s only');
        // a complete result then sets the 12 h last-good key
        redis.store.delete('efb:mos2:KHLF');
        globalThis.fetch = mosFetch({ LAV: () => new Response(JSON.stringify({ data: [lavRow(1)] }), { status: 200 }), NBS: () => new Response(JSON.stringify({ data: [nbsRow(3)] }), { status: 200 }) }, origFetch);
        r = await call('mos', { query: { icao: 'KHLF' } });
        assert.equal(r.code, 200);
        const lastTtl = redis.store.get('efb:mos2:last:KHLF');
        assert.ok(lastTtl.exp - Date.now() > 11 * 3600e3 && lastTtl.exp - Date.now() <= 12 * 3600e3, 'kept for 12 hours');
        redis.store.delete('efb:mos2:KHLF');
        globalThis.fetch = mosFetch({ LAV: () => new Response('down', { status: 503 }), NBS: () => new Response('down', { status: 503 }) }, origFetch);   // NOAA backup also down (default)
        r = await call('mos', { query: { icao: 'KHLF' } });
        assert.equal(r.code, 200, 'last good result while the source is down');
        assert.equal(r.body.stale, true);
        assert.equal(r.body.nbm.rows.length, 1);
        assert.equal(redis.store.has('efb:mos2:KHLF'), false, 'stale answer is not cached as fresh');
        assert.equal(r.headers['cache-control'], 'no-store', 'browsers re-ask, so recovery shows up at once');
    } finally { globalThis.fetch = origFetch; }
});

test('mos: LAMP bulletin parser reads fixed 3-char columns (run-together numbers, NG gusts, WDR tens, day rollover)', async () => {
    const { parseLampBulletin } = await import('../api/mos.js');
    const rows = parseLampBulletin(LAMP_FIXTURE, 'KBOS');
    assert.equal(rows.length, 25);
    assert.equal(rows[0].runtime_utc, '2026-12-06T20:30:00.000Z');
    assert.equal(rows[0].ftime_utc, '2026-12-06T21:00:00.000Z', 'first column = first hour after the run');
    assert.equal(rows[3].ftime_utc, '2026-12-07T00:00:00.000Z', '00Z rolls to the next day');
    assert.equal(rows[24].ftime_utc, '2026-12-07T21:00:00.000Z');
    assert.equal(rows[0].wdr, 110, 'WDR 11 = 110°');
    assert.equal(rows[0].gst, null, 'NG = no gust'); assert.equal(rows[10].gst, '24');
    assert.deepEqual(rows.slice(11, 16).map(r => r.ppo), ['77', '94', '100', '100', '100'], '"94100100" split by column, not by spaces');
    assert.deepEqual([rows[15].cig, rows[15].vis, rows[15].obv], ['2', '3', 'FG']);
    assert.equal(parseLampBulletin(LAMP_FIXTURE, 'RCTP'), null, 'station not in the bulletin');
    assert.equal(parseLampBulletin('', 'KBOS'), null);
});

test('mos: IEM down → NOAA LAMP bulletin backup (LAMP only, marked backup); IEM skipped for 5 min; then last saved run', async () => {
    const origFetch = globalThis.fetch;
    const seen = [];
    redis.store.delete('efb:mos2:iemdown');
    globalThis.fetch = mosFetch({ LAV: () => new Response('down', { status: 503 }), NBS: () => new Response('down', { status: 503 }),
        TXT: () => new Response(LAMP_FIXTURE, { status: 200 }) }, origFetch, seen);
    try {
        let r = await call('mos', { query: { icao: 'KBOS' } });
        assert.equal(r.code, 200);
        assert.equal(r.body.backup, true);
        assert.equal(r.body.stale, undefined);
        assert.equal(r.body.nbm, null, 'no NBM in the backup');
        assert.equal(r.body.lamp.run, '2026-12-06T20:30:00.000Z');
        assert.equal(r.body.lamp.rows.length, 25);
        const h = r.body.lamp.rows.find(x => x.t === '2026-12-07T12:00:00.000Z');   // CIG 2 VIS 3 OBV FG
        assert.deepEqual([h.cat, h.obv, h.wdir, h.wspd, h.gust], ['LIFR', 'FG', 150, 23, 30]);
        assert.deepEqual(seen.filter(x => x !== 'TXT').sort(), ['KBOS:LAV', 'KBOS:NBS']);
        assert.ok(redis.store.has('efb:mos2:iemdown'));
        const ttl = redis.store.get('efb:mos2:KBOS');
        assert.ok(ttl.exp - Date.now() <= 300000, 'backup cached 5 min at most');
        assert.equal(redis.store.has('efb:mos2:last:KBOS'), false, 'backup does not replace the saved IEM copy');
        // Another airport while IEM is marked down: IEM not asked again
        seen.length = 0;
        r = await call('mos', { query: { icao: 'KBOS' } });   // cached
        assert.equal(seen.length, 0, 'served from cache');
        redis.store.delete('efb:mos2:KBOS');
        r = await call('mos', { query: { icao: 'KBOS' } });
        assert.equal(r.code, 200);
        assert.equal(seen.some(x => x.endsWith(':LAV') || x.endsWith(':NBS')), false, 'IEM skipped while marked down');
    } finally { globalThis.fetch = origFetch; redis.store.delete('efb:mos2:iemdown'); redis.store.delete('efb:mos2:KBOS'); }
});

// ── admin console: activity tracking, user detail, announcement, maintenance, per-user tools ──
test('admin: each weather request records last seen (version, device, app mode), time of day, airports and live hours; user_detail returns 30 days', async () => {
    addUser('TRACK-01');
    { const reg = redis.store.get('efb:users:_registry') || { v: [], exp: 0 }; if (!reg.v.includes('TRACK-01')) reg.v.push('TRACK-01'); redis.store.set('efb:users:_registry', reg); }   // listed in the console
    await withWx(async () => {
        const hdr = n => ({ ...ip(n), 'x-access-code': 'TRACK-01', 'x-app-version': '5.12.0', 'x-app-mode': 'app',
            'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' });
        let r = await call('weather', { headers: hdr(81), query: { type: 'metar', station: 'KTRK' } });
        assert.equal(r.code, 200);
        r = await call('weather', { headers: hdr(81), query: { type: 'taf', station: 'KTRK' } });
        r = await call('weather', { headers: hdr(81), query: { type: 'metar', station: 'KTRK' } });   // cache hit: counted as a request, not live
        r = await call('weather', { headers: hdr(81), query: { type: 'metar', station: 'KTRB' } });
        await settle();
        const seen = JSON.parse(redis.store.get('efb:users:TRACK-01:seen').v);
        assert.equal(seen.ver, '5.12.0'); assert.equal(seen.mode, 'app'); assert.equal(seen.dev, 'iPhone · iOS 18.2');
        assert.ok(redis.store.get('efb:users:TRACK-01:seen').exp > Date.now() + 80 * 86400000, 'kept ~91 days');
        const day = today(), hh = String(new Date().getUTCHours()).padStart(2, '0');
        assert.equal(Number(redis.store.get(`efb:users:TRACK-01:hrs:${day}`).v[hh]), 4, 'every request counts for time of day');
        assert.equal(Number(redis.store.get(`efb:users:TRACK-01:live:${day}`).v[hh]), 3, 'live (limit-using) calls per hour');
        const ap = redis.store.get(`efb:users:TRACK-01:icao:${day.slice(0, 7)}`).v;
        assert.deepEqual({ KTRK: Number(ap.KTRK), KTRB: Number(ap.KTRB) }, { KTRK: 3, KTRB: 1 });
        assert.ok(redis.store.get(`efb:users:TRACK-01:calls:${day}`).exp > Date.now() + 80 * 86400000, 'daily counters kept ~91 days');

        process.env.API_ADMIN_PASSWORD = 'pw';
        try {
            r = await call('access', { method: 'POST', headers: ip(82), body: { action: 'user_detail', code: 'track-01', password: 'pw' } });
            assert.equal(r.code, 200);
            assert.equal(r.body.days.length, 30); assert.equal(r.body.days[29].d, day);
            assert.equal(r.body.days[29].calls, 4); assert.equal(r.body.days[29].cached, 1); assert.equal(r.body.days[29].avwx, 3);
            assert.equal(r.body.days[29].peak, 3); assert.equal(r.body.days[29].peakHour, Number(hh));
            assert.equal(r.body.hours[Number(hh)], 4); assert.equal(r.body.hours.length, 24);
            assert.deepEqual(r.body.airports.slice(0, 2), [{ icao: 'KTRK', count: 3 }, { icao: 'KTRB', count: 1 }]);
            assert.equal(r.body.seen.dev, 'iPhone · iOS 18.2'); assert.equal(r.body.default_hourly_limit, 1000);
            r = await call('access', { method: 'POST', headers: ip(82), body: { action: 'user_detail', code: 'TRACK-01', days: 90, password: 'pw' } });
            assert.equal(r.body.days.length, 90);
            r = await call('access', { method: 'POST', headers: ip(82), body: { action: 'list', password: 'pw' } });
            assert.equal(r.body.users.find(u => u.code === 'TRACK-01').seen.ver, '5.12.0', 'list shows last seen');
            assert.equal((await call('access', { method: 'POST', headers: ip(82), body: { action: 'user_detail', code: 'NOPE-00', password: 'pw' } })).code, 404);
            assert.equal((await call('access', { method: 'POST', headers: ip(83), body: { action: 'user_detail', code: 'TRACK-01', password: 'x' } })).code, 401);
        } finally { delete process.env.API_ADMIN_PASSWORD; }
    });
});

test('wishing pond (5.56.0): admin starts a round, each user gets it once in get_config, answers or skips once, admin reads answers, closing hides it', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const admin = (body, n = 87) => call('access', { method: 'POST', headers: ip(n), body: { ...body, password: 'pw' } });
    const cfg = (code) => call('access', { method: 'POST', headers: ip(88), body: { action: 'get_config', ...(code ? { code } : {}) } });
    const answer = (code, body) => call('access', { method: 'POST', headers: { ...ip(89), 'x-app-version': '5.56.0' }, body: { action: 'wish_answer', code, ...body } });
    try {
        addUser('WISH-01', { name: 'Ann' }); addUser('WISH-02', { name: 'Bo' }); addUser('WISH-03', { name: 'Cy' }); addUser('WISH-04', { name: 'Di', active: false });
        assert.equal((await cfg('WISH-01')).body.wish, null, 'no round yet');
        assert.equal((await answer('WISH-01', { id: 'x', wish: 'hi' })).code, 410, 'nothing to answer');
        assert.equal((await call('access', { method: 'POST', headers: ip(90), body: { action: 'wish_start', password: 'bad' } })).code, 401);
        let r = await admin({ action: 'wish_start', note: 'Planning next month — what would help?', days: 7 });
        assert.equal(r.code, 200);
        const id = r.body.wish.id;
        assert.ok(id && r.body.wish.open);
        r = await cfg('wish-01');
        assert.deepEqual(r.body.wish, { id, note: 'Planning next month — what would help?' });
        assert.equal((await cfg()).body.wish, null, 'only for a signed-in user');
        assert.equal((await cfg('WISH-04')).body.wish, null, 'not for a revoked code');
        // answer: needs some content unless skipping; once only
        assert.equal((await answer('WISH-01', { id, wish: '   ' })).code, 400);
        assert.equal((await answer('WISH-04', { id, wish: 'x' })).code, 403);
        assert.equal((await answer('WISH-01', { id: 'old', wish: 'x' })).code, 410, 'wrong round');
        r = await answer('WISH-01', { id, mood: 5, wish: 'Winds aloft on the map\nplease', bug: 'Dark mode too dark' });
        assert.equal(r.code, 200);
        assert.equal((await cfg('WISH-01')).body.wish, null, 'answered: not shown again (any device)');
        assert.equal((await answer('WISH-01', { id, wish: 'again' })).code, 409, 'once only');
        assert.equal((await answer('WISH-02', { id, wish: 'Anonymous idea', mood: 9, anon: true })).code, 200);
        assert.equal((await answer('WISH-03', { id, skip: true })).code, 200);
        assert.equal((await cfg('WISH-03')).body.wish, null, 'skipped: not shown again');
        assert.equal((await answer('WISH-03', { id, wish: 'changed my mind' })).code, 409);
        // admin reads
        r = await admin({ action: 'wish_state' });
        assert.equal(r.code, 200); assert.equal(r.body.live, true); assert.equal(r.body.skips, 1); assert.equal(r.body.answers.length, 2);
        const [anon, ann] = r.body.answers;   // newest first
        assert.equal(ann.name, 'Ann'); assert.equal(ann.code, 'WISH-01'); assert.equal(ann.mood, 5); assert.equal(ann.wish, 'Winds aloft on the map\nplease'); assert.equal(ann.bug, 'Dark mode too dark'); assert.equal(ann.ver, '5.56.0');
        assert.equal(anon.anon, true); assert.equal(anon.name, undefined); assert.equal(anon.code, undefined); assert.equal(anon.mood, null, 'bad mood dropped');
        assert.ok(redis.store.get(`efb:wish:${id}:u:WISH-01`).exp > Date.now() + 100 * 86400000, 'answered flag kept ~180 days');
        // close: hidden from users, answers still readable
        r = await admin({ action: 'wish_stop' });
        assert.equal(r.body.live, false); assert.equal(r.body.answers.length, 2);
        assert.equal((await cfg('WISH-02')).body.wish, null);
        addUser('WISH-05');
        assert.equal((await cfg('WISH-05')).body.wish, null, 'closed: not shown to anyone');
        assert.equal((await answer('WISH-05', { id, wish: 'late' })).code, 410);
        // a new round reaches everyone again, including people who answered the last one
        r = await admin({ action: 'wish_start' });
        assert.notEqual(r.body.wish.id, id);
        assert.match((await cfg('WISH-01')).body.wish.note, /better/, 'default note');
        // expired rounds are not shown
        redis.store.set('efb:config:wish', { v: JSON.stringify({ id: 'wx', note: 'n', open: true, expires: new Date(Date.now() - 1000).toISOString() }), exp: 0 });
        assert.equal((await cfg('WISH-05')).body.wish, null, 'expired');
        // a log line per start/stop
        const log = (redis.store.get('efb:admin:log')?.v || []).map(x => JSON.parse(x).action);
        assert.ok(log.includes('wish_start') && log.includes('wish_stop'));
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});

test('wishing pond for chosen people: only listed codes get it and may answer; admin sees who answered, skipped or is waiting', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const admin = (body, n = 91) => call('access', { method: 'POST', headers: ip(n), body: { ...body, password: 'pw' } });
    const cfg = (code) => call('access', { method: 'POST', headers: ip(92), body: { action: 'get_config', code } });
    const answer = (code, body) => call('access', { method: 'POST', headers: ip(93), body: { action: 'wish_answer', code, ...body } });
    try {
        addUser('PICK-01', { name: 'Ann' }); addUser('PICK-02', { name: 'Bo' }); addUser('PICK-03', { name: 'Cy' }); addUser('PICK-04', { name: 'Di' });
        assert.equal((await admin({ action: 'wish_start', to: [] })).code, 400, 'empty pick');
        assert.equal((await admin({ action: 'wish_start', to: 'PICK-01' })).code, 400, 'not a list');
        let r = await admin({ action: 'wish_start', to: ['PICK-01', 'NOPE-99'] });
        assert.equal(r.code, 400); assert.match(r.body.error, /NOPE-99/);
        r = await admin({ action: 'wish_start', to: ['pick-01', 'PICK-02', 'PICK-03', 'PICK-01'] });
        assert.equal(r.code, 200);
        const id = r.body.wish.id;
        assert.deepEqual(r.body.wish.to, ['PICK-01', 'PICK-02', 'PICK-03']);
        assert.equal((await cfg('PICK-01')).body.wish.id, id);
        assert.equal((await cfg('PICK-04')).body.wish, null, 'not picked: not shown');
        assert.equal((await answer('PICK-04', { id, wish: 'me too' })).code, 403, 'not picked: cannot answer');
        assert.equal((await answer('PICK-01', { id, wish: 'Yes', anon: true })).code, 200);
        assert.equal((await answer('PICK-02', { id, skip: true })).code, 200);
        r = await admin({ action: 'wish_state' });
        assert.deepEqual(r.body.people, [{ code: 'PICK-01', name: 'Ann', status: 'sent' }, { code: 'PICK-02', name: 'Bo', status: 'skip' }, { code: 'PICK-03', name: 'Cy', status: 'waiting' }]);
        assert.equal(r.body.answers[0].name, undefined, 'anonymous answer still has no name');
        // everyone round again: no people list
        r = await admin({ action: 'wish_start' });
        assert.equal(r.body.wish.to, undefined);
        assert.ok((await cfg('PICK-04')).body.wish);
        assert.equal((await admin({ action: 'wish_state' })).body.people, null);
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});

test('wishing pond replies (5.57.0): admin replies to a named wish → idea report in the user\'s My reports with badge; editing keeps one report; anonymous cannot be replied to', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const admin = (body, n = 94) => call('access', { method: 'POST', headers: ip(n), body: { ...body, password: 'pw' } });
    const user = (code, body) => call('access', { method: 'POST', headers: ip(95), body: { code, ...body } });
    try {
        addUser('REPLY-01', { name: 'Ann' }); addUser('REPLY-02', { name: 'Bo' });
        assert.equal((await admin({ action: 'wish_start' })).code, 200);
        const id = (await admin({ action: 'wish_state' })).body.wish.id;
        await user('REPLY-01', { action: 'wish_answer', id, mood: 4, wish: 'Winds aloft', bug: 'Slow map' });
        await user('REPLY-02', { action: 'wish_answer', id, wish: 'Secret idea', anon: true });
        let st = (await admin({ action: 'wish_state' })).body;
        const ann = st.answers.find(a => a.name === 'Ann'), anon = st.answers.find(a => a.anon);
        assert.match(ann.key, /^[a-f0-9]{16}$/); assert.equal(ann.reply, null); assert.equal(anon.key, null);
        assert.equal((await admin({ action: 'wish_reply', key: ann.key, status: 'bogus' })).code, 400);
        assert.equal((await admin({ action: 'wish_reply', key: 'ffffffffffffffff', status: 'seen' })).code, 404);
        let r = await admin({ action: 'wish_reply', key: ann.key, status: 'planned', reply: 'On the list for January!' });
        assert.equal(r.code, 200); assert.equal(r.body.reply.status, 'planned');
        // the user sees it as an idea report with a reply badge
        assert.equal((await user('REPLY-01', { action: 'get_config' })).body.report_replies, 1);
        let mine = (await user('REPLY-01', { action: 'report_mine' })).body.reports;
        assert.equal(mine.length, 1);
        assert.equal(mine[0].cat, 'idea'); assert.equal(mine[0].status, 'planned'); assert.equal(mine[0].reply, 'On the list for January!'); assert.equal(mine[0].unread, true);
        assert.match(mine[0].msg, /Winds aloft/); assert.match(mine[0].msg, /Bugs me: Slow map/);
        assert.equal((await user('REPLY-02', { action: 'report_mine' })).body.reports.length, 0, 'nobody else gets it');
        // the admin's reports list has it too, with the new status counted
        const list = (await admin({ action: 'report_list' })).body;
        assert.equal(list.reports.find(x => x.id === r.body.report_id).ctx.screen, 'Wishing pond'); assert.ok(list.counts.planned >= 1);
        // change: same report, badge not counted twice while unread
        r = await admin({ action: 'wish_reply', key: ann.key, status: 'fixed', reply: 'Done in 5.57!' });
        mine = (await user('REPLY-01', { action: 'report_mine' })).body.reports;
        assert.equal(mine.length, 1); assert.equal(mine[0].status, 'fixed'); assert.equal(mine[0].reply, 'Done in 5.57!');
        assert.equal((await user('REPLY-01', { action: 'get_config' })).body.report_replies, 1, 'still one unread');
        // after reading, a new reply counts again
        await user('REPLY-01', { action: 'report_read' });
        await admin({ action: 'wish_reply', key: ann.key, status: 'fixed', reply: 'Try it now' });
        assert.equal((await user('REPLY-01', { action: 'get_config' })).body.report_replies, 1);
        // the console shows the reply on the answer
        st = (await admin({ action: 'wish_state' })).body;
        assert.deepEqual({ s: st.answers.find(a => a.name === 'Ann').reply.status, t: st.answers.find(a => a.name === 'Ann').reply.text }, { s: 'fixed', t: 'Try it now' });
        // status only (no message) on a second named wish: a report without a reply, no badge
        addUser('REPLY-03', { name: 'Cy' });
        await user('REPLY-03', { action: 'wish_answer', id, mood: 2 });
        const cy = (await admin({ action: 'wish_state' })).body.answers.find(a => a.name === 'Cy');
        assert.equal((await admin({ action: 'wish_reply', key: cy.key, status: 'seen' })).code, 200);
        const cyr = (await user('REPLY-03', { action: 'report_mine' })).body.reports[0];
        assert.equal(cyr.status, 'seen'); assert.equal(cyr.reply, null); assert.match(cyr.msg, /face only/);
        assert.equal((await user('REPLY-03', { action: 'get_config' })).body.report_replies, 0);
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});

test('wishes inbox (5.57.0): only the owner picks up to 5 codes; those codes read the round in the app (read only) and see a count in get_config; others get 403', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const admin = (body, n = 96) => call('access', { method: 'POST', headers: ip(n), body: { ...body, password: 'pw' } });
    const user = (code, body) => call('access', { method: 'POST', headers: ip(97), body: { code, ...body } });
    try {
        redis.store.delete('efb:config:wish');   // earlier tests leave a round open (fake Redis only)
        addUser('INBOX-01', { name: 'Owner' }); addUser('INBOX-02', { name: 'Bo' }); addUser('INBOX-03', { name: 'Off', active: false });
        assert.equal((await user('INBOX-01', { action: 'wish_inbox' })).code, 403, 'not allowed yet');
        assert.equal((await user('INBOX-01', { action: 'get_config' })).body.wish_inbox, null);
        // only the owner may set it: a named admin with every permission is refused
        assert.equal((await admin({ action: 'admin_create', name: 'Kim Inbox', new_password: 'inbox-admin-pw-123', perms: ['codes', 'presets', 'stats', 'visibility', 'aircraft', 'runways', 'control', 'reports'] })).code, 200);
        let r = await call('access', { method: 'POST', headers: ip(98), body: { action: 'set_wish_inbox', codes: ['INBOX-02'], admin_name: 'Kim Inbox', password: 'inbox-admin-pw-123' } });
        assert.equal(r.code, 403, 'named admin cannot grant inbox access: ' + JSON.stringify(r.body));
        assert.equal((await admin({ action: 'set_wish_inbox', codes: 'INBOX-01' })).code, 400);
        assert.equal((await admin({ action: 'set_wish_inbox', codes: ['NOPE-77'] })).code, 400);
        assert.equal((await admin({ action: 'set_wish_inbox', codes: ['A-0001', 'A-0002', 'A-0003', 'A-0004', 'A-0005', 'A-0006'] })).code, 400, 'max 5');
        r = await admin({ action: 'set_wish_inbox', codes: ['inbox-01'] });
        assert.equal(r.code, 200); assert.deepEqual(r.body.inbox, ['INBOX-01']);
        // no round yet
        assert.deepEqual((await user('INBOX-01', { action: 'get_config' })).body.wish_inbox, { round: null, count: 0, live: false });
        assert.equal((await user('INBOX-01', { action: 'wish_inbox' })).body.wish, null);
        // a round with answers
        const id = (await admin({ action: 'wish_start' })).body.wish.id;
        await user('INBOX-02', { action: 'wish_answer', id, wish: 'Dark map', mood: 3 });
        await user('INBOX-01', { action: 'wish_answer', id, skip: true });
        assert.deepEqual((await user('INBOX-01', { action: 'get_config' })).body.wish_inbox, { round: id, count: 1, live: true });
        r = await user('inbox-01', { action: 'wish_inbox' });
        assert.equal(r.code, 200); assert.equal(r.body.answers.length, 1); assert.equal(r.body.answers[0].wish, 'Dark map'); assert.equal(r.body.skips, 1);
        assert.equal((await user('INBOX-02', { action: 'wish_inbox' })).code, 403, 'other users cannot read');
        assert.equal((await user('INBOX-02', { action: 'get_config' })).body.wish_inbox, null);
        // the inbox is read only: no admin action works with an access code
        assert.equal((await user('INBOX-01', { action: 'wish_reply', key: r.body.answers[0].key, status: 'seen' })).code, 401);
        assert.equal((await user('INBOX-01', { action: 'wish_state' })).code, 401);
        // the console lists the inbox codes; removing works; a revoked code loses access
        assert.deepEqual((await admin({ action: 'wish_state' })).body.inbox, ['INBOX-01']);
        await admin({ action: 'set_wish_inbox', codes: ['INBOX-01', 'INBOX-03'] });
        assert.equal((await user('INBOX-03', { action: 'wish_inbox' })).code, 403, 'inactive code');
        await admin({ action: 'set_wish_inbox', codes: [] });
        assert.equal((await user('INBOX-01', { action: 'wish_inbox' })).code, 403, 'removed');
    } finally { await call('access', { method: 'POST', headers: ip(96), body: { action: 'admin_delete', name: 'Kim Inbox', password: 'pw' } }); delete process.env.API_ADMIN_PASSWORD; }
});

test('admin: announcement shown through get_config until cleared or expired; maintenance switch drives /api/status; per-user hidden tools', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const admin = (body, n = 84) => call('access', { method: 'POST', headers: ip(n), body: { ...body, password: 'pw' } });
    const cfg = (code) => call('access', { method: 'POST', headers: ip(85), body: { action: 'get_config', ...(code ? { code } : {}) } });
    try {
        addUser('TOOLS-01');
        let r = await admin({ action: 'set_announcement', text: 'New: compare sources', level: 'info', days: 3 });
        assert.equal(r.code, 200);
        r = await cfg();
        assert.equal(r.body.announcement.text, 'New: compare sources'); assert.equal(r.body.announcement.level, 'info'); assert.ok(r.body.announcement.id);
        assert.equal((await admin({ action: 'set_announcement', text: '   ' })).code, 400);
        r = await admin({ action: 'control_state' });
        assert.equal(r.body.announcement.text, 'New: compare sources'); assert.equal(r.body.maintenance.on, false);
        await admin({ action: 'clear_announcement' });
        assert.equal((await cfg()).body.announcement, null, 'cleared');
        // expired announcements are not shown
        redis.store.set('efb:config:announcement', { v: JSON.stringify({ id: 'x', text: 'old', expires: new Date(Date.now() - 1000).toISOString() }), exp: 0 });
        assert.equal((await cfg()).body.announcement, null, 'expired');

        // maintenance switch
        r = await call('status', { headers: ip(86) });
        assert.equal(r.body.maintenance, false);
        await admin({ action: 'set_maintenance', on: true, message: 'Back at 18Z' });
        r = await call('status', { headers: ip(86) });
        assert.equal(r.body.maintenance, true); assert.equal(r.body.message, 'Back at 18Z');
        await admin({ action: 'set_maintenance', on: false });
        assert.equal((await call('status', { headers: ip(86) })).body.maintenance, false);

        // per-user tools: added to the global hidden list for that user only
        await admin({ action: 'set_config', hidden_tools: ['fuel'] });
        r = await admin({ action: 'update', code: 'TOOLS-01', hidden_tools: ['e6b', 'notam'] });
        assert.equal(r.code, 200);
        assert.deepEqual((await cfg('tools-01')).body.hidden_tools.sort(), ['e6b', 'fuel', 'notam']);
        assert.deepEqual((await cfg()).body.hidden_tools, ['fuel'], 'others: global list only');
        assert.equal((await admin({ action: 'update', code: 'TOOLS-01', hidden_tools: ['bad id!'] })).code, 400);
        r = await admin({ action: 'user_detail', code: 'TOOLS-01' });
        assert.deepEqual(r.body.hidden_tools, ['e6b', 'notam']);
        await admin({ action: 'set_config', hidden_tools: [] });
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});

test('admin: hidden aircraft (5.29.0): admin only, validated ids, returned to everyone by get_config, empty list shows all', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const admin = (body, pw = 'pw') => call('access', { method: 'POST', headers: ip(87), body: { ...body, password: pw } });
    const cfg = () => call('access', { method: 'POST', headers: ip(88), body: { action: 'get_config' } });
    try {
        assert.deepEqual((await cfg()).body.hidden_aircraft, [], 'nothing hidden by default');
        assert.equal((await admin({ action: 'set_hidden_aircraft', hidden_aircraft: ['eva-a321'] }, 'wrong')).code, 401, 'needs the admin password');
        assert.deepEqual((await cfg()).body.hidden_aircraft, []);
        assert.equal((await admin({ action: 'set_hidden_aircraft', hidden_aircraft: 'eva-a321' })).code, 400, 'must be an array');
        assert.equal((await admin({ action: 'set_hidden_aircraft', hidden_aircraft: ['<b>x</b>'] })).code, 400, 'ids only');
        assert.equal((await admin({ action: 'set_hidden_aircraft', hidden_aircraft: Array.from({ length: 501 }, (_, i) => 'a' + i) })).code, 400, 'max 500');
        let r = await admin({ action: 'set_hidden_aircraft', hidden_aircraft: ['eva-a321', 'cal-a350', 'eva-a321'] });
        assert.equal(r.code, 200);
        assert.deepEqual(r.body.hidden_aircraft, ['eva-a321', 'cal-a350'], 'duplicates dropped');
        assert.deepEqual((await cfg()).body.hidden_aircraft, ['eva-a321', 'cal-a350']);
        assert.deepEqual((await cfg()).body.hidden_tools, [], 'tool visibility untouched');
        await admin({ action: 'set_hidden_aircraft', hidden_aircraft: [] });
        assert.deepEqual((await cfg()).body.hidden_aircraft, []);
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});

test('admin: hidden themes (5.42.0): admin only, validated ids, default never hidden, per-user merge in get_config', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const admin = (body, pw = 'pw') => call('access', { method: 'POST', headers: ip(92), body: { ...body, password: pw } });
    const cfg = code => call('access', { method: 'POST', headers: ip(93), body: { action: 'get_config', code } });
    try {
        addUser('THM-01', { name: 'Theme' });
        assert.deepEqual((await cfg()).body.hidden_themes, [], 'nothing hidden by default');
        assert.equal((await admin({ action: 'set_hidden_themes', hidden_themes: ['christmas'] }, 'wrong')).code, 401, 'needs the admin password');
        assert.equal((await admin({ action: 'set_hidden_themes', hidden_themes: 'christmas' })).code, 400, 'must be an array');
        const bad = await admin({ action: 'set_hidden_themes', hidden_themes: ['Bad Id!'] });
        assert.equal(bad.code, 400);
        assert.equal(bad.body.error, 'hidden_themes must be a list of theme ids');
        let r = await admin({ action: 'set_hidden_themes', hidden_themes: ['christmas', 'default', 'christmas'] });
        assert.equal(r.code, 200);
        assert.deepEqual(r.body.hidden_themes, ['christmas'], 'default dropped, duplicates dropped');
        assert.deepEqual((await cfg()).body.hidden_themes, ['christmas']);
        assert.equal((await admin({ action: 'update', code: 'THM-01', hidden_themes: ['phosphor', 'default'] })).code, 200);
        assert.equal((await admin({ action: 'update', code: 'THM-01', hidden_themes: ['Bad Id!'] })).code, 400);
        assert.deepEqual((await cfg('THM-01')).body.hidden_themes.sort(), ['christmas', 'phosphor']);
        assert.deepEqual((await cfg()).body.hidden_themes, ['christmas'], 'per-user list only with the code');
        assert.deepEqual((await admin({ action: 'user_detail', code: 'THM-01' })).body.hidden_themes, ['phosphor']);
        // 🎛 Settings panel (5.42.1): preset_get says which themes this user can't get, so the console won't offer them.
        assert.deepEqual((await admin({ action: 'preset_get', code: 'THM-01' })).body.hidden_themes.sort(), ['christmas', 'phosphor']);
        await admin({ action: 'set_hidden_themes', hidden_themes: [] });
        assert.deepEqual((await admin({ action: 'preset_get', code: 'THM-01' })).body.hidden_themes, ['phosphor']);
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});

// ── reports: user sends → admin lists, replies → user sees reply + badge ──
test('reports: submit (validated, plain text, rate-limited), admin list/update, user sees reply and unread badge', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const user = (body, code = 'REP-01', headers = {}) => call('access', { method: 'POST', headers: { ...ip(90), ...headers }, body: { ...body, code } });
    const admin = body => call('access', { method: 'POST', headers: ip(91), body: { ...body, password: 'pw' } });
    try {
        addUser('REP-01', { name: 'Ann' });
        addUser('REP-02', { name: 'Bob' });
        addUser('REP-OFF', { active: false });
        const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15';
        let r = await user({ action: 'report_submit', cat: 'data', msg: 'TAF shows BKN008\nbut tower says clear <b>x</b>\u0007',
            ctx: { icao: 'ksfo', raw: { metar: 'KSFO 061856Z 28012KT', taf: 'TAF KSFO ...', junk: 'no' }, screen: 'dashboard', errors: ['TypeError: x', 'e2'], ver: 'fake' } },
            'rep-01', { 'user-agent': ua, 'x-app-version': '5.13.0', 'x-app-mode': 'app' });
        assert.equal(r.code, 200); assert.ok(r.body.id);
        const id = r.body.id;
        // validation
        assert.equal((await user({ action: 'report_submit', cat: 'nope', msg: 'x' })).code, 400);
        assert.equal((await user({ action: 'report_submit', cat: 'idea', msg: '   ' })).code, 400);
        assert.equal((await user({ action: 'report_submit', cat: 'idea', msg: 'x' }, 'REP-OFF')).code, 403, 'revoked code');
        assert.equal((await user({ action: 'report_submit', cat: 'idea', msg: 'x' }, 'NOPE-99')).code, 403, 'unknown code');
        assert.equal((await user({ action: 'report_mine' }, '')).code, 400);
        // the admin password is not needed (or accepted as a substitute) for user actions, and user codes can't reach admin actions
        assert.equal((await user({ action: 'report_list' })).code, 401);

        // admin sees the stored report, cleaned
        r = await admin({ action: 'report_list' });
        assert.equal(r.code, 200);
        const rep = r.body.reports.find(x => x.id === id);
        assert.equal(rep.code, 'REP-01'); assert.equal(rep.name, 'Ann'); assert.equal(rep.cat, 'data'); assert.equal(rep.status, 'new');
        assert.equal(rep.msg, 'TAF shows BKN008\nbut tower says clear <b>x</b>', 'newline kept, control char dropped, stored as text');
        assert.deepEqual(rep.ctx.raw, { metar: 'KSFO 061856Z 28012KT', taf: 'TAF KSFO ...' }, 'only metar/taf/mos kept');
        assert.equal(rep.ctx.icao, 'KSFO'); assert.equal(rep.ctx.screen, 'dashboard');
        assert.equal(rep.ctx.ver, '5.13.0', 'header wins over body'); assert.equal(rep.ctx.mode, 'app'); assert.equal(rep.ctx.dev, 'iPhone · iOS 18.2');
        assert.deepEqual(rep.ctx.errors, ['TypeError: x', 'e2']);
        assert.equal(r.body.counts.new >= 1, true);

        // user's own list: no context, no other users' reports
        await user({ action: 'report_submit', cat: 'idea', msg: 'Bob idea' }, 'REP-02');
        r = await user({ action: 'report_mine' });
        assert.equal(r.body.reports.length, 1);
        assert.deepEqual(Object.keys(r.body.reports[0]).sort(), ['at', 'cat', 'icao', 'id', 'msg', 'replied_at', 'reply', 'status', 'unread']);
        assert.equal(r.body.reports[0].unread, false);
        assert.equal((await user({ action: 'get_config' })).body.report_replies, 0);

        // admin replies → status seen, unread badge 1 (editing the reply doesn't double count)
        r = await admin({ action: 'report_update', id, reply: 'Thanks, looking into it' });
        assert.equal(r.code, 200); assert.equal(r.body.report.status, 'seen');
        await admin({ action: 'report_update', id, reply: 'Thanks, fixed in 5.13.1', status: 'fixed' });
        assert.equal((await user({ action: 'get_config' })).body.report_replies, 1);
        assert.equal((await user({ action: 'get_config' }, 'REP-02')).body.report_replies, 0, 'other user unaffected');
        r = await user({ action: 'report_mine' });
        assert.deepEqual([r.body.reports[0].status, r.body.reports[0].reply, r.body.reports[0].unread], ['fixed', 'Thanks, fixed in 5.13.1', true]);
        // user opens My reports → read
        r = await user({ action: 'report_read' });
        assert.equal(r.body.marked, 1);
        assert.equal((await user({ action: 'get_config' })).body.report_replies, 0);
        assert.equal((await user({ action: 'report_mine' })).body.reports[0].unread, false);
        // admin input checks
        assert.equal((await admin({ action: 'report_update', id, status: 'bogus' })).code, 400);
        assert.equal((await admin({ action: 'report_update', id: 'missing1' })).code, 404);

        // daily limit: 10 per code per day
        for (let i = 0; i < 9; i++) assert.equal((await user({ action: 'report_submit', cat: 'idea', msg: 'm' + i })).code, 200);
        assert.equal((await user({ action: 'report_submit', cat: 'idea', msg: 'one too many' })).code, 429);
        // stored with a TTL (180 days)
        const e = redis.store.get(`efb:reports:${id}`);
        assert.ok(e.exp > Date.now() + 179 * 86400e3 && e.exp < Date.now() + 181 * 86400e3);
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});

test('access presets: admin sets a user\'s app settings (whitelisted), get_config delivers them to that user only, clear removes them', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    try {
        const adm = (body, k) => call('access', { method: 'POST', headers: ip(k), body: { password: 'pw', ...body } });
        addUser('PRST-01'); addUser('PRST-02');
        const userBefore = redis.store.get('efb:users:PRST-01').v;
        let r = await adm({ action: 'preset_get', code: 'PRST-01' }, 60);
        assert.equal(r.code, 200); assert.equal(r.body.preset, null);
        r = await adm({ action: 'preset_set', code: 'NOPE-99', settings: { efb_runway: 'busy' } }, 61);
        assert.equal(r.code, 404);
        r = await adm({ action: 'preset_set', code: 'PRST-01', settings: { efb_runway: 'loud', evil: 'x' } }, 62);
        assert.equal(r.code, 400, 'nothing valid → 400');
        r = await adm({ action: 'preset_set', code: 'PRST-01', settings: {
            efb_theme: 'newyear', efb_runway: 'busy', efb_runway_tower: 'on', efb_wx_fx: 'maybe', efb_launch_mode: 'favs',
            efb_ac_favs: ['eva-777-lolly', 'BAD ID', '<script>', 'eva-777-lolly', 'cal-a350-pikachu'], efb_launch_aircraft: '../x', __proto__x: 1, efb_access_code: 'HACK', efb_time_zone: 'airport', efb_warn_popup: 'off' } }, 63);
        assert.equal(r.code, 200);
        assert.deepEqual(r.body.preset.settings, { efb_theme: 'newyear', efb_launch_mode: 'favs', efb_ac_favs: ['eva-777-lolly', 'cal-a350-pikachu'], efb_runway: 'busy', efb_runway_tower: 'on', efb_time_zone: 'airport', efb_warn_popup: 'off' });
        assert.ok(r.body.preset.v > 0);
        const bad = await adm({ action: 'preset_set', code: 'PRST-01', settings: { efb_time_zone: 'mars' } }, 630);
        assert.ok(bad.code !== 200 || !('efb_time_zone' in (bad.body.preset?.settings || {})), 'unknown time zone value rejected');
        assert.equal(redis.store.get('efb:users:PRST-01').v, userBefore, 'the user record itself is not touched');
        // startup film (5.67.0): the four fields, wrong values left out; preset_get says whether this user gets films
        r = await adm({ action: 'preset_set', code: 'PRST-02', settings: { efb_start_film: 'orbit', efb_start_film_first: 'short', efb_start_film_later: 'never', efb_start_film_wx: 'off' } }, 631);
        assert.deepEqual(r.body.preset.settings, { efb_start_film: 'orbit', efb_start_film_first: 'short', efb_start_film_wx: 'off' });
        for (const id of ['badge', 'light', 'final', 'fan', 'classic']) assert.equal((await adm({ action: 'preset_set', code: 'PRST-02', settings: { efb_start_film: id } }, 632)).body.preset.settings.efb_start_film, id);
        assert.equal((await adm({ action: 'preset_set', code: 'PRST-02', settings: { efb_start_film: '<b>' } }, 633)).code, 400);
        assert.equal((await adm({ action: 'preset_get', code: 'PRST-02' }, 634)).body.features.startfilms, false, 'on testers, and not ticked');
        addUser('PRST-02', { features: ['startfilms'] });
        assert.equal((await adm({ action: 'preset_get', code: 'PRST-02' }, 635)).body.features.startfilms, true, 'ticked as a tester');
        await adm({ action: 'preset_clear', code: 'PRST-02' }, 636);
        r = await adm({ action: 'preset_get', code: 'PRST-01' }, 64);
        assert.equal(r.body.preset.settings.efb_runway, 'busy');
        // delivered with get_config to that user only (no admin password needed)
        r = await call('access', { method: 'POST', headers: ip(65), body: { action: 'get_config', code: 'PRST-01' } });
        assert.equal(r.body.preset.settings.efb_theme, 'newyear');
        r = await call('access', { method: 'POST', headers: ip(66), body: { action: 'get_config', code: 'PRST-02' } });
        assert.equal(r.body.preset, null);
        r = await call('access', { method: 'POST', headers: ip(67), body: { action: 'get_config' } });
        assert.equal(r.body.preset, null);
        // admin password required
        r = await call('access', { method: 'POST', headers: ip(68), body: { action: 'preset_set', code: 'PRST-01', settings: { efb_runway: 'off' } } });
        assert.equal(r.code, 401);
        r = await adm({ action: 'preset_clear', code: 'PRST-01' }, 69);
        assert.equal(r.code, 200);
        r = await call('access', { method: 'POST', headers: ip(70), body: { action: 'get_config', code: 'PRST-01' } });
        assert.equal(r.body.preset, null);
    } finally { delete process.env.API_ADMIN_PASSWORD; }
});

// ── aircraft files on GitHub (admin → Aircraft → Add / Delete, 5.30.0) — against an in-memory fake GitHub ──
function fakeGitHub(files) {
    const st = { head: 'c0', files: new Map(Object.entries(files).map(([p, t]) => [p, Buffer.from(t).toString('base64')])), blobs: new Map(), trees: new Map(),
                 commits: [], n: 0, raceOnce: false, calls: [], auth: [], expires: null, reject: false };
    const json = (code, o) => new Response(JSON.stringify(o), { status: code, headers: { 'Content-Type': 'application/json' } });
    st.fetch = async (url, opts = {}) => {
        const u = new URL(String(url));
        const m = u.pathname.match(/^\/repos\/vincent6786\/Notion_metar_advanced(\/.*)?$/);
        if (u.hostname !== 'api.github.com' || !m) return json(404, { message: 'Not Found' });
        st.auth.push(opts.headers && opts.headers.Authorization);
        const p = m[1] || '', method = opts.method || 'GET', body = opts.body ? JSON.parse(opts.body) : null;
        st.calls.push(`${method} ${p}`);
        if (st.reject) return json(401, { message: 'Bad credentials' });
        if (method === 'GET' && p === '') {
            return new Response(JSON.stringify({ full_name: 'vincent6786/Notion_metar_advanced' }), { status: 200, headers: {
                'Content-Type': 'application/json', ...(st.expires ? { 'GitHub-Authentication-Token-Expiration': st.expires } : {}) } });
        }
        if (method === 'GET' && p === '/git/ref/heads/main') return json(200, { object: { sha: st.head } });
        if (method === 'GET' && p.startsWith('/git/commits/')) return json(200, { tree: { sha: 't-' + p.split('/').pop() } });
        if (method === 'GET' && p.startsWith('/contents/')) {
            const path = decodeURIComponent(p.slice('/contents/'.length));
            return st.files.has(path) ? json(200, { content: st.files.get(path) }) : json(404, { message: 'Not Found' });
        }
        if (method === 'POST' && p === '/git/blobs') { const sha = 'b' + (++st.n); st.blobs.set(sha, body.content); return json(201, { sha }); }
        if (method === 'POST' && p === '/git/trees') { const sha = 't' + (++st.n); st.trees.set(sha, body); return json(201, { sha }); }
        if (method === 'POST' && p === '/git/commits') { const sha = 'c' + (++st.n); st.commits.push({ sha, ...body }); return json(201, { sha }); }
        if (method === 'PATCH' && p === '/git/refs/heads/main') {
            if (st.raceOnce) { st.raceOnce = false; st.head = 'c-other'; return json(422, { message: 'Update is not a fast forward' }); }
            const c = st.commits.find(x => x.sha === body.sha);
            if (!c || c.parents[0] !== st.head || body.force) return json(422, { message: 'Update is not a fast forward' });
            for (const e of st.trees.get(c.tree).tree) {
                if (e.sha === null) st.files.delete(e.path);
                else if (e.content != null) st.files.set(e.path, Buffer.from(e.content).toString('base64'));
                else st.files.set(e.path, st.blobs.get(e.sha));
            }
            st.head = c.sha;
            return json(200, { object: { sha: c.sha } });
        }
        return json(404, { message: 'Not Found' });
    };
    st.text = path => Buffer.from(st.files.get(path), 'base64').toString('utf8');
    return st;
}

test('admin aircraft on GitHub: add / delete as one commit on main, admin only, validated, token never echoed', async () => {
    process.env.API_ADMIN_PASSWORD = 'pw';
    const admin = (body, pw = 'pw') => call('access', { method: 'POST', headers: ip(92), body: { ...body, password: pw } });
    const LIST = "window.LAUNCH_AIRCRAFT = [\n    { id: 'eva-787', airline: 'EVA Air', type: '787-9', src: '/aircraft/eva-air/launch/eva-b787-9.webp', thumb: '/aircraft/eva-air/thumb/eva-b787-9.webp' },\n    { id: 'cal-a350', airline: 'China Airlines', type: 'A350-900', src: '/aircraft/china-airlines/launch/cal-a350.webp', thumb: '/aircraft/china-airlines/thumb/cal-a350.webp' },\n];\n\nwindow.LAUNCH_DEFAULTS = { mode: 'rotate', shuffleAirline: 'EVA Air' };\n";
    const gh = fakeGitHub({ 'public/aircraft/list.js': LIST, 'public/aircraft/china-airlines/cal-a350.png': 'x',
        'public/aircraft/china-airlines/launch/cal-a350.webp': 'x', 'public/aircraft/china-airlines/thumb/cal-a350.webp': 'x' });
    const png = Buffer.alloc(40); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(0x0d0a1a0a, 4); png.writeUInt32BE(1024, 16); png.writeUInt32BE(340, 20);
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8X'), Buffer.alloc(20)]);
    const add = { action: 'aircraft_add', id: 'dlh-a350', airline: 'Lufthansa', type: 'A350-900', livery: 'Fanhansa', special: false, folder: 'lufthansa', file: 'lufthansa-a350-900',
                  png: png.toString('base64'), launch: webp.toString('base64'), thumb: webp.toString('base64') };
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => String(url).startsWith(redis.url) ? origFetch(url, opts) : gh.fetch(url, opts);
    let r0;
    try {
        // not set up yet
        delete process.env.AIRCRAFT_GITHUB_TOKEN;
        const NOT_SET = { configured: false, branch: null, token_ok: null, token_error: null, token_expires: null, token_expires_manual: null };
        assert.deepEqual((await admin({ action: 'aircraft_status' })).body, NOT_SET);
        assert.equal((await admin(add)).code, 503);
        process.env.AIRCRAFT_GITHUB_TOKEN = 'ghp_test_token_value';
        assert.deepEqual((await admin({ action: 'aircraft_status' })).body, { ...NOT_SET, configured: true, branch: 'main', token_ok: true });
        // token expiry reminder (5.31.0): date from GitHub's header, typed-in fallback, rejected token
        gh.expires = '2027-03-09 12:00:00 UTC';
        assert.equal((await admin({ action: 'aircraft_status' })).body.token_expires, '2027-03-09T12:00:00.000Z');
        gh.expires = '2027-03-09 04:00:00 -0800';
        assert.equal((await admin({ action: 'aircraft_status' })).body.token_expires, '2027-03-09T12:00:00.000Z');
        gh.expires = 'garbage';
        assert.equal((await admin({ action: 'aircraft_status' })).body.token_expires, null);
        gh.expires = null;
        assert.equal((await admin({ action: 'set_token_expiry', date: '2027-03-09' }, 'wrong')).code, 401);
        for (const bad of ['2027-3-9', 'tomorrow', 20270309, '2027-02-30x']) assert.equal((await admin({ action: 'set_token_expiry', date: bad })).code, 400, String(bad));
        assert.equal((await admin({ action: 'set_token_expiry', date: '2027-03-09' })).code, 200);
        assert.equal((await admin({ action: 'aircraft_status' })).body.token_expires_manual, '2027-03-09');
        assert.equal((await admin({ action: 'set_token_expiry', date: '' })).code, 200);
        assert.equal((await admin({ action: 'aircraft_status' })).body.token_expires_manual, null);
        gh.reject = true;
        r0 = (await admin({ action: 'aircraft_status' })).body;
        assert.equal(r0.token_ok, false);
        assert.match(r0.token_error, /expired or was revoked/);
        assert.ok(!JSON.stringify(r0).includes('ghp_test_token_value'), 'token never echoed');
        gh.reject = false;
        gh.calls.length = 0;
        assert.equal((await admin(add, 'wrong')).code, 401, 'admin password needed');
        assert.equal(gh.calls.length, 0, 'nothing sent to GitHub without the password');
        // validation before any GitHub call
        for (const [k, v] of [['id', 'Bad Id'], ['airline', "Women's Air"], ['folder', '../../api'], ['file', 'a/b'], ['type', ''], ['png', 'not base64!'], ['launch', png.toString('base64')]]) {
            assert.equal((await admin({ ...add, [k]: v })).code, 400, `${k}=${v}`);
        }
        const small = Buffer.from(png); small.writeUInt32BE(320, 16);
        assert.equal((await admin({ ...add, png: small.toString('base64') })).code, 400, 'too narrow');
        assert.equal(gh.calls.length, 0);
        // add (with one race on the branch update → read again and retry once)
        gh.raceOnce = true;
        let r = await admin({ ...add, hidden: true });
        assert.equal(r.code, 200, JSON.stringify(r.body));
        assert.equal(r.body.branch, 'main');
        assert.ok(!JSON.stringify(r.body).includes('ghp_'), 'token never in a response');
        assert.ok(gh.auth.every(a => a === 'Bearer ghp_test_token_value'));
        const list = gh.text('public/aircraft/list.js');
        assert.match(list, /\{ id: 'dlh-a350', airline: 'Lufthansa', type: 'A350-900', livery: 'Fanhansa', src: '\/aircraft\/lufthansa\/launch\/lufthansa-a350-900\.webp', thumb: '\/aircraft\/lufthansa\/thumb\/lufthansa-a350-900\.webp' \},\n\];\n\nwindow\.LAUNCH_DEFAULTS/);
        const w = {}; new Function('window', list)(w);
        assert.deepEqual(w.LAUNCH_AIRCRAFT.map(a => a.id), ['eva-787', 'cal-a350', 'dlh-a350'], 'list.js still valid JavaScript');
        for (const f of ['lufthansa/lufthansa-a350-900.png', 'lufthansa/launch/lufthansa-a350-900.webp', 'lufthansa/thumb/lufthansa-a350-900.webp']) assert.ok(gh.files.has('public/aircraft/' + f), f);
        const last = gh.commits[gh.commits.length - 1];
        assert.equal(last.message, 'Aircraft: add Lufthansa A350-900 Fanhansa (dlh-a350) from the admin console');
        assert.ok(gh.trees.get(last.tree).tree.every(e => e.path.startsWith('public/aircraft/')), 'only public/aircraft/ written');
        assert.deepEqual((await call('access', { method: 'POST', headers: ip(93), body: { action: 'get_config' } })).body.hidden_aircraft, ['dlh-a350'], 'started hidden');
        // duplicates
        assert.equal((await admin(add)).code, 409, 'same id');
        assert.equal((await admin({ ...add, id: 'dlh-a350-2' })).code, 409, 'same file name');
        // delete: list line + its 3 files, and its hidden flag
        r = await admin({ action: 'aircraft_delete', id: 'cal-a350' });
        assert.equal(r.code, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body.deleted.sort(), ['public/aircraft/china-airlines/cal-a350.png', 'public/aircraft/china-airlines/launch/cal-a350.webp', 'public/aircraft/china-airlines/thumb/cal-a350.webp']);
        assert.ok(!gh.text('public/aircraft/list.js').includes('cal-a350'));
        r = await admin({ action: 'aircraft_delete', id: 'dlh-a350' });
        assert.equal(r.code, 200);
        assert.deepEqual((await call('access', { method: 'POST', headers: ip(93), body: { action: 'get_config' } })).body.hidden_aircraft, [], 'hidden flag removed with it');
        assert.equal((await admin({ action: 'aircraft_delete', id: 'eva-787' })).code, 400, 'the last aircraft stays');
        assert.equal((await admin({ action: 'aircraft_delete', id: 'nope' })).code, 404);
        const w2 = {}; new Function('window', gh.text('public/aircraft/list.js'))(w2);
        assert.deepEqual(w2.LAUNCH_AIRCRAFT.map(a => a.id), ['eva-787']);
        // GitHub refuses the token
        process.env.AIRCRAFT_GITHUB_TOKEN = 'bad';
        gh.fetch = async () => new Response('{"message":"Bad credentials"}', { status: 401 });
        r = await admin({ ...add, id: 'x-1', file: 'x-1' });
        assert.equal(r.code, 502);
        assert.match(r.body.error, /refused the token/);
    } finally {
        globalThis.fetch = origFetch;
        delete process.env.API_ADMIN_PASSWORD; delete process.env.AIRCRAFT_GITHUB_TOKEN;
        await call('access', { method: 'POST', headers: ip(92), body: { action: 'set_hidden_aircraft', hidden_aircraft: [], password: 'pw' } }).catch(() => {});
    }
});

// ── official warnings (obs-history ?warnings=1) ─────────────────────────────
test('official warnings: unsupported country (incl. Korea), no key, HKO (no key, cached), CWA county + texts, NWS by point, key rejected', async () => {
    const origFetch = globalThis.fetch;
    const seen = [];
    let mode = 'ok';
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith(redis.url)) return origFetch(url, opts);
        const u = String(url); seen.push(u);
        if (mode === 'reject') return new Response('{}', { status: 401 });
        if (u.includes('dataType=warnsum')) return new Response(JSON.stringify({
            WTS: { name: 'Thunderstorm Warning', code: 'WTS', actionCode: 'EXTEND', issueTime: '2026-12-09T04:00:00+08:00', expireTime: '2026-12-09T16:15:00+08:00' },
            WTCSGNL: { name: 'Tropical Cyclone Warning Signal', code: 'TC8NE', type: 'TC8NE', actionCode: 'ISSUE', issueTime: '2026-12-09T05:00:00+08:00' },
            WFIRE: { name: 'Fire Danger Warning', code: 'WFIRER', actionCode: 'CANCEL' } }), { status: 200 });
        if (u.includes('dataType=warningInfo')) return new Response(JSON.stringify({ details: [{ warningStatementCode: 'WTS', contents: ['Thunderstorm <b>Warning</b> issued.', 'Seek shelter.', 'Line 3', 'Line 4 dropped'] }] }), { status: 200 });
        if (u.startsWith('https://api.weather.gov/')) {
            assert.equal(opts.headers['User-Agent'], 'METAR-GO (metar-advanced.vercel.app)');
            return new Response(JSON.stringify({ features: [
                { properties: { event: 'Wind Advisory', status: 'Actual', messageType: 'Alert', severity: 'Moderate', onset: '2026-12-09T10:00:00-07:00', ends: '2099-12-09T18:00:00-07:00', headline: 'Wind Advisory until 6 PM', description: 'West winds 25 to 35 mph.' } },
                { properties: { event: 'High Wind Warning', status: 'Actual', messageType: 'Update', severity: 'Severe', effective: '2026-12-09T09:00:00-07:00', expires: '2099-12-10T06:00:00-07:00', description: 'Gusts to 75 mph.' } },
                { properties: { event: 'Test Message', status: 'Test' } },
                { properties: { event: 'Old Advisory', status: 'Actual', ends: '2020-01-01T00:00:00Z' } }] }), { status: 200 });
        }
        if (u.includes('W-C0033-002')) {
            if (mode === 'notext') return new Response('{}', { status: 500 });
            return new Response(JSON.stringify({ success: 'true', records: { record: [
                { datasetInfo: { datasetDescription: '大雨特報' }, contents: { content: { contentLanguage: 'zh-TW', contentText: '  鋒面影響，桃園市有局部大雨發生的機率。 ' } },
                  hazardConditions: { hazards: { hazard: [{ info: { phenomena: '大雨', affectedAreas: { location: [{ locationName: '台北市' }, { locationName: '桃園市' }] } } }] } } },
                { contents: { content: [{ contentLanguage: 'zh-TW', contentText: '南部大雨，不含桃園。' }] },
                  hazardConditions: { hazards: { hazard: { info: { phenomena: '大雨', affectedAreas: { location: { locationName: '高雄市' } } } } } } }] } }), { status: 200 });
        }
        if (u.startsWith('https://opendata.cwa.gov.tw/')) return new Response(JSON.stringify({ success: 'true', records: { location: [{ locationName: '桃園市',
            hazardConditions: { hazards: [{ info: { language: 'zh-TW', phenomena: '大雨', significance: '特報' }, validTime: { startTime: '2026-12-09 08:00:00', endTime: '2026-12-09 20:00:00' } },
                                          { info: { phenomena: '神秘', significance: '警報' }, validTime: {} }] } }] } }), { status: 200 });
        return new Response('not found', { status: 404 });
    };
    const q = icao => call('obs-history', { query: { icao, warnings: '1' } });
    try {
        delete process.env.CWA_API_KEY;
        let r = await q('EGLL');
        assert.equal(r.code, 200); assert.equal(r.body.supported, false); assert.equal(seen.length, 0);
        r = await q('RKSI');
        assert.equal(r.body.supported, false, 'Korea not offered');
        r = await q('RCTP');
        assert.deepEqual([r.body.source, r.body.configured], ['CWA', false]); assert.equal(seen.length, 0, 'no key: no upstream call');

        r = await q('VHHH');
        assert.equal(r.code, 200); assert.equal(r.body.source, 'HKO');
        assert.deepEqual(r.body.warnings.map(w => w.title), ['Thunderstorm Warning', 'Tropical Cyclone Warning Signal (TC8NE)'], 'cancelled warning dropped');
        assert.equal(r.body.warnings[0].issued, '2026-12-08T20:00:00.000Z');
        assert.equal(r.body.warnings[0].text, 'Thunderstorm <b>Warning</b> issued. Seek shelter. Line 3', 'first 3 lines, raw text (client escapes)');
        const n = seen.length;
        r = await q('VHHH');
        assert.equal(seen.length, n, 'second call from the 5-minute cache');

        process.env.CWA_API_KEY = 'CWA-TEST';
        r = await q('RCTP');
        const cwaUrl = seen.find(u => u.startsWith('https://opendata.cwa.gov.tw/'));
        assert.match(cwaUrl, /W-C0033-001\?Authorization=CWA-TEST&format=JSON&locationName=%E6%A1%83%E5%9C%92%E5%B8%82$/);
        assert.equal(r.body.area, '桃園市');
        assert.deepEqual([r.body.warnings[0].issued, r.body.warnings[0].expires], ['2026-12-09T00:00:00.000Z', '2026-12-09T12:00:00.000Z'], 'zoneless CWA times are Taiwan time');
        assert.deepEqual(r.body.warnings.map(w => [w.title, w.local]), [['Heavy rain advisory', '大雨特報'], ['神秘 warning', '神秘警報']]);
        assert.equal(r.body.warnings[0].text, '鋒面影響，桃園市有局部大雨發生的機率。', 'text for this county (台/臺 alike), trimmed');
        assert.equal(r.body.warnings[1].text, '', 'no text for an unmatched warning');
        assert.ok(!('ph' in r.body.warnings[0]), 'internal field removed');
        assert.equal(seen.filter(u => u.includes('W-C0033-002')).length, 1);
        r = await q('RCKH');
        assert.equal(r.body.warnings[0].text, '南部大雨，不含桃園。', 'the Kaohsiung text, from the shared cache');
        assert.equal(seen.filter(u => u.includes('W-C0033-002')).length, 1, 'texts fetched once for all airports');
        mode = 'notext'; await redis.store.delete('efb:cwa:texts');
        r = await q('RCNN');
        assert.equal(r.code, 200, 'text failure keeps the warning list'); assert.equal(r.body.warnings[0].text, '');
        mode = 'ok';
        r = await q('RCLG');
        assert.equal(r.body.note, 'Airport not mapped to a county');

        r = await q('KDEN');
        assert.equal(r.code, 400, 'US airports need lat/lon');
        r = await call('obs-history', { query: { icao: 'KDEN', warnings: '1', lat: '39.8617', lon: '-104.6731' } });
        assert.equal(r.code, 200); assert.equal(r.body.source, 'NWS');
        assert.match(seen.find(u => u.startsWith('https://api.weather.gov/')), /alerts\/active\?status=actual&point=39\.862,-104\.673$/);
        assert.deepEqual(r.body.warnings.map(w => [w.title, w.local]), [['High Wind Warning', 'Severe'], ['Wind Advisory', '']], 'severe first; test and ended dropped');
        assert.equal(r.body.warnings[1].text, 'Wind Advisory until 6 PM — West winds 25 to 35 mph.');
        assert.equal(r.body.warnings[1].issued, '2026-12-09T17:00:00.000Z');
        assert.ok(redis.store.has('efb:offwarn:KDEN:39.9,-104.7'), 'NWS cache key includes the rounded position');
        const nws = seen.filter(u => u.startsWith('https://api.weather.gov/')).length;
        await call('obs-history', { query: { icao: 'KDEN', warnings: '1', lat: '39.9', lon: '-104.7' } });
        assert.equal(seen.filter(u => u.startsWith('https://api.weather.gov/')).length, nws, 'same rounded position served from cache');
        await call('obs-history', { query: { icao: 'KDEN', warnings: '1', lat: '41.5', lon: '-104.7' } });
        assert.equal(seen.filter(u => u.startsWith('https://api.weather.gov/')).length, nws + 1, 'other position is a separate cache entry');
        r = await call('obs-history', { query: { icao: 'PANC', warnings: '1', lat: '91', lon: '0' } });
        assert.equal(r.code, 400, 'bad latitude');
        mode = 'reject';
        await redis.store.delete('efb:offwarn:RCSS');
        r = await q('RCSS');
        assert.equal(r.code, 502); assert.match(r.body.error, /Key rejected/);
        assert.ok(!JSON.stringify(r.body).includes('CWA-TEST'), 'key never echoed');
    } finally {
        globalThis.fetch = origFetch; delete process.env.CWA_API_KEY;
    }
});

test('gated data endpoints: wrong-code misses are counted per IP on their own counter (not the validate budget); over the limit → 429', async () => {
    process.env.AVWX_KEY_1 = 'dummy'; process.env.ACCESS_GATE_ENABLED = 'true'; process.env.ACCESS_MISS_HOURLY_LIMIT = '3';
    try {
        const h = { 'x-access-code': 'GUESS-01', ...ip(91) };
        const codes = [];
        for (let i = 0; i < 5; i++) codes.push((await call('weather', { query: { station: 'KSFO', type: 'metar' }, headers: h })).code);
        assert.deepEqual(codes, [403, 403, 403, 429, 429]);
        assert.equal((await call('weather', { query: { station: 'KSFO', type: 'metar' }, headers: h })).body.access, 'invalid', 'the 429 says the code is wrong, so the app shows the access screen');
        const keys = rlKeys('efb:accessmiss:203.0.113.91:');
        assert.equal(keys.length, 1);
        assert.ok(redis.store.get(keys[0]).exp > Date.now(), 'miss counter has a TTL');
        assert.deepEqual(rlKeys('efb:validatelimit:203.0.113.91:'), [], 'the launch-time validate budget is untouched');
        assert.equal((await call('weather', { query: { station: 'KSFO', type: 'metar' }, headers: { 'x-access-code': 'GUESS-01', ...ip(92) } })).code, 403, 'another IP is not affected');
    } finally { delete process.env.AVWX_KEY_1; delete process.env.ACCESS_GATE_ENABLED; delete process.env.ACCESS_MISS_HOURLY_LIMIT; }
});

test('api-stats: the event log shows what weather.js stored (it was always empty: the Redis client had parsed the entries already)', async () => {
    process.env.API_ADMIN_PASSWORD = 'owner-pass-for-events'; process.env.AVWX_KEY_1 = 'dummy';
    redis.store.delete('efb:api_events');
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (u, o) => String(u?.url || u).startsWith(redis.url) ? origFetch(u, o) : new Response('{"error":"down"}', { status: 500 });
    try {
        await call('weather', { query: { station: 'KMHR', type: 'metar' }, headers: ip(201) });
        const stored = redis.store.get('efb:api_events')?.v.length || 0;
        assert.ok(stored > 0, 'weather.js notes the failed calls');
        const r = await call('api-stats', { method: 'POST', headers: ip(202), body: { password: 'owner-pass-for-events', action: 'events' } });
        assert.equal(r.code, 200); assert.equal(r.body.events.length, stored);
        assert.ok(r.body.events.every(e => e.type && e.ts > 0 && e.station === 'KMHR'), JSON.stringify(r.body.events[0]));
    } finally {
        globalThis.fetch = origFetch; redis.store.delete('efb:api_events'); delete process.env.API_ADMIN_PASSWORD; delete process.env.AVWX_KEY_1;
    }
});

// ── Database commands of the month (admin → Database) ─────────────────────
const dbKey = () => `efb:db:${new Date().toISOString().slice(0, 7)}`, dbDay = () => new Date().toISOString().slice(8, 10);
// Runs fn and returns how many commands reached the database meanwhile, the counting itself left out
async function dbCommands(fn) {
    const inner = globalThis.fetch; let n = 0;
    globalThis.fetch = async (u, o) => { if (String(u).startsWith(redis.url)) { const b = JSON.parse(o.body); if (!String(b[1]).startsWith('efb:db:')) n += Array.isArray(b[0]) ? b.length : 1; } return inner(u, o); };
    try { await fn(); } finally { globalThis.fetch = inner; }
    return n;
}
test('database count: every command is counted (a pipeline for each one in it), by chance on average right, off with 0', async () => {
    const validate = i => call('access', { method: 'POST', headers: ip(210 + i % 40), body: { action: 'validate', code: 'DBCT-01' } });
    const counted = () => Number(redis.store.get(dbKey())?.v[dbDay()] || 0);
    redis.store.delete(dbKey());
    try {
        process.env.DB_COUNT_EVERY = '1';                                   // every command for itself: exact, each note adds itself (+ 1)
        const inner = globalThis.fetch; let notes = 0;
        globalThis.fetch = async (u, o) => { if (/"hincrby","efb:db:/.test(o?.body || '')) notes++; return inner(u, o); };
        let n; try { n = await dbCommands(() => call('access', { method: 'POST', headers: ip(203), body: { action: 'get_config' } })); } finally { globalThis.fetch = inner; }
        assert.ok(n >= 6 && notes > 0); assert.equal(counted(), n + notes);
        assert.ok(redis.store.get(dbKey()).exp > Date.now() + 90 * 86400e3, 'kept about 100 days');
        redis.store.delete(dbKey()); process.env.DB_COUNT_EVERY = '10';
        n = await dbCommands(async () => { for (let i = 0; i < 1500; i++) await validate(i); });
        assert.ok(Math.abs(counted() / (n * 1.1) - 1) < 0.25, `${counted()} counted, ${n} sent`);   // five standard deviations
        redis.store.delete(dbKey()); process.env.DB_COUNT_EVERY = '0'; await validate(1); assert.equal(counted(), 0);
    } finally { process.env.DB_COUNT_EVERY = '0'; redis.store.delete(dbKey()); }
});
test('api-stats database: used, pace, the day the limit is reached; the limit itself; only with the permission', async () => {
    process.env.API_ADMIN_PASSWORD = 'owner-pass-for-db';
    const at = iso => mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) });
    const ask = (body = {}) => call('api-stats', { method: 'POST', headers: ip(204), body: { password: 'owner-pass-for-db', action: 'database', ...body } });
    const days = (m, o) => redis.store.set('efb:db:' + m, { v: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])), exp: 0 });
    try {
        at('2030-04-11T12:00:00Z');
        assert.deepEqual((await ask()).body.database, { month: '2030-04', limit: 500000, total: 0, percentage: 0, since: null, per_day: null, forecast: null, full_on: null }, 'nothing counted yet');
        days('2030-04', Object.fromEntries(Array.from({ length: 11 }, (_, i) => [String(i + 1).padStart(2, '0'), i === 10 ? 10000 : 20000])));
        // 210,000 after 10.5 days at 20,000 a day: 290,000 left last 14.5 days, until the end of the 25th; 600,000 at the end of the month
        assert.deepEqual((await ask()).body.database, { month: '2030-04', limit: 500000, total: 210000, percentage: 42, since: 1, per_day: 20000, forecast: 600000, full_on: '2030-04-26' });
        days('2030-04', { '09': 300, '10': 4000, '11': 1000 });
        const part = (await ask()).body.database; assert.deepEqual([part.since, part.per_day, part.full_on], [9, 4000, null], 'the day the counting began is not a complete day'); assert.equal(part.forecast, 5300 + 4000 * 19.5);
        days('2030-04', { '11': 1000 }); assert.equal((await ask()).body.database.forecast, null, 'no forecast before the first complete day');
        assert.equal((await ask({ password: 'wrong' })).code, 401);
        mock.timers.reset(); at('2030-12-27T03:00:00Z');
        const inner = globalThis.fetch;
        globalThis.fetch = async (u, o) => String(u).startsWith(redis.url) ? new Response('{"error":"ERR max requests limit exceeded. Limit: 500000, Usage: 500000."}', { status: 400 }) : inner(u, o);
        try { const r = await ask(); assert.equal(r.code, 200); assert.deepEqual(r.body.database, { month: '2030-12', limit: 500000, full: true, back: '2031-01-01' }); } finally { globalThis.fetch = inner; }
    } finally { mock.timers.reset(); delete process.env.API_ADMIN_PASSWORD; ['2030-04'].forEach(m => redis.store.delete('efb:db:' + m)); }
});
test('admin list and statistics: a few commands however many people there are (were seven for each); a damaged record does not break the list', async () => {
    process.env.API_ADMIN_PASSWORD = 'owner-pass-for-list';
    const d = new Date().toISOString().slice(0, 10), before = redis.store.get('efb:users:_registry'), codes = Array.from({ length: 30 }, (_, i) => `LIST-${i + 10}`);
    const put = (k, v) => redis.store.set(k, { v, exp: 0 }), ask = (name, body) => call(name, { method: 'POST', headers: ip(205), body: { password: 'owner-pass-for-list', ...body } });
    try {
        put('efb:users:_registry', [...codes]); codes.forEach((c, i) => { put(`efb:users:${c}`, JSON.stringify({ name: 'P' + i, active: true })); put(`efb:users:${c}:calls:${d}`, String(i)); put(`efb:users:${c}:avwx:${d}`, '2'); });
        put('efb:users:LIST-12', '{broken'); put('efb:users:LIST-11:seen', JSON.stringify({ at: d, ver: '5.72.0' }));
        let r, n = await dbCommands(async () => { r = await ask('access', { action: 'list' }); });
        assert.equal(r.code, 200); assert.equal(r.body.users.length, 29); assert.ok(n <= 4, `${n} commands`);
        const u = r.body.users.find(x => x.code === 'LIST-11'); assert.deepEqual([u.name, u.calls_today, u.avwx_today, u.blocked_today, u.seen.ver, u.hourly_limit], ['P1', 1, 2, 0, '5.72.0', null]); assert.equal(r.body.users[0].seen, null);
        n = await dbCommands(async () => { r = await ask('api-stats', {}); }); assert.equal(r.code, 200); assert.equal(r.body.users_avwx_today, 60); assert.ok(n <= 4, `${n} commands`);
    } finally { delete process.env.API_ADMIN_PASSWORD; before ? redis.store.set('efb:users:_registry', before) : redis.store.delete('efb:users:_registry'); [...redis.store.keys()].filter(k => k.includes('LIST-')).forEach(k => redis.store.delete(k)); }
});
