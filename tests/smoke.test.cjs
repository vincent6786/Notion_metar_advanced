// Browser smoke test: serve public/ locally, load the app in Chromium with the
// API faked, and fail on any JavaScript error or missing same-origin file.
// Run: npm run test:smoke   (needs Playwright + Chromium)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const playwright = require('playwright');
// SMOKE_BROWSER=webkit runs the same checks in WebKit (Safari's engine) with an
// iPad viewport; default is Chromium.
const ENGINE = process.env.SMOKE_BROWSER || 'chromium';
const DEVICE = ENGINE === 'webkit' ? playwright.devices['iPad (gen 7)'] : {};

const ROOT = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json',
                '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf', '.svg': 'image/svg+xml' };

function serve() {
    const server = http.createServer((req, res) => {
        let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        if (p === '/') p = '/index.html';
        const file = path.join(ROOT, p);
        if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
            res.statusCode = 404; return res.end('not found');
        }
        res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
        fs.createReadStream(file).pipe(res);
    });
    return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

test('app loads with no JavaScript errors and core functions work', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const page = await ctx.newPage();
        const errors = [];
        const missing = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('response', r => { if (r.url().startsWith(base) && r.status() === 404) missing.push(r.url()); });

        // Fake every API endpoint; the app must cope with errors gracefully.
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/awos-live') return route.fulfill({ json: { available: false, unknown: false } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });

        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForTimeout(3000);

        const r = await page.evaluate(() => ({
            fns: ['escHtml', 'formatRawMetar', 'formatRawTaf', 'getCeilingFt', 'getMagVar', 'getAirportCoords',
                  'updateAwosLiveButton', 'getMapTileConfig', 'openInAppBrowser', 'loadData']
                 .filter(f => { try { return typeof (0, eval)(f) !== 'function'; } catch (e) { return true; } }),
            metar: formatRawMetar('KSFO 021256Z 28015G25KT 1/2SM +TSRA OVC003 <img src=x onerror=alert(1)>'),
            jsUrl: typeof _safeHttpUrl === 'function' ? _safeHttpUrl('javascript:alert(1)') : 'missing',
            ceil: getCeilingFt([{ type: 'FEW', altitude: 20 }, { type: 'BKN', altitude: 45 }]),
            magUnknown: (stationData = {}, getMagVar()),
            version: window.APP_VERSION,
        }));

        // Go / No-Go timeline: synthetic TAF in AVWX shape
        const g = await page.evaluate(() => {
            const T = h => ({ dt: `2030-01-01T${String(h).padStart(2, '0')}:00:00Z` });
            const per = (type, s, e, o) => Object.assign({ type, start_time: T(s), end_time: T(e) }, o);
            const clear = { wind_direction: { value: 360 }, wind_speed: { value: 5 }, wind_gust: null, visibility: { value: 10 }, clouds: [{ type: 'FEW', altitude: 40 }] };
            const taf = [
                per('FROM', 0, 4, clear),
                per('FROM', 4, 8, { wind_direction: { value: 360 }, wind_speed: { value: 5 }, visibility: { value: 10 }, clouds: [{ type: 'BKN', altitude: 8 }] }),
                per('FROM', 8, 12, clear),
                per('TEMPO', 9, 11, { visibility: { value: 2 }, clouds: [] }),
                per('FROM', 12, 16, Object.assign({}, clear, { clouds: [{ type: 'BKN', altitude: 25 }] })),
                per('TEMPO', 13, 15, { visibility: { value: 6 }, clouds: [] })
            ];
            const mins = { name: 'SOLO', minCeil: 2000, minVis: 3, maxSteady: 12, maxPeak: 18, maxGust: 8, maxXW: 8 };
            const from = new Date('2030-01-01T00:00:00Z');
            const tl = buildGoNoGoTimeline(taf, mins, { from, hours: 18, visUnits: 'sm' });
            const at = h => tl[h];
            const cond = { ceilFt: 800, visSM: 2, steady: 15, gust: 30, dirTrue: 'VRB' };
            const ev = evaluateAgainstMins(cond, mins, '09');
            return {
                n: tl.length, clear: at(1).status, nogo: at(5).status, nogoReason: at(5).reasons.join('|'),
                marg: at(9).status, margTemp: at(9).temp.join('|'), margReasons: at(9).reasons.length,
                inherit: at(13).status, inheritTemp: at(13).temp.join('|'), inheritReasons: at(13).reasons.join('|'),
                after: at(17).status, empty: buildGoNoGoTimeline(null, mins, {}).length,
                evViol: ev.violations,
                evXwVrb: ev.xw,
                evVrbCons: evaluateAgainstMins({ steady: 10, gust: 0, dirTrue: 'VRB' }, mins, '09', { vrbConservative: true }).xw
            };
        });
        assert.equal(g.clear, 'GO');
        assert.equal(g.nogo, 'NOGO');
        assert.match(g.nogoReason, /Ceiling 800ft < 2000ft/);
        assert.equal(g.marg, 'MARGINAL');
        assert.match(g.margTemp, /^TEMPO: Visibility 2SM < 3SM$/);
        assert.equal(g.margReasons, 0);
        assert.equal(g.inherit, 'GO', 'TEMPO omitting clouds inherits base ceiling (2500ft) without a false violation');
        assert.equal(g.after, 'NODATA');

        // Sharper inheritance case: wind-only TEMPO must not invent vis/ceiling
        // problems; BECMG persists after its window; PROB groups are temporary.
        const g2 = await page.evaluate(() => {
            const T = h => ({ dt: `2030-01-01T${String(h).padStart(2, '0')}:00:00Z` });
            const per = (type, s, e, o) => Object.assign({ type, start_time: T(s), end_time: T(e) }, o);
            const mins = { name: 'SOLO', minCeil: 2000, minVis: 5, maxSteady: 15, maxPeak: 15, maxGust: 5, maxXW: 10 };
            const taf = [
                per('FROM', 0, 6, { wind_direction: { value: 90 }, wind_speed: { value: 5 }, visibility: { value: 10 }, clouds: [{ type: 'SCT', altitude: 30 }] }),
                per('TEMPO', 1, 3, { wind_direction: { value: 90 }, wind_speed: { value: 12 }, wind_gust: { value: 25 } }),
                per('BECMG', 3, 4, { clouds: [{ type: 'OVC', altitude: 12 }] }),
                per('PROB30', 4, 5, { visibility: { value: 1 } }),
            ];
            return buildGoNoGoTimeline(taf, mins, { from: new Date('2030-01-01T00:00:00Z'), hours: 7, visUnits: 'sm' })
                .map(s => ({ st: s.status, r: s.reasons.join('|'), t: s.temp.join('|') }));
        });
        assert.equal(g2[1].st, 'MARGINAL');
        assert.doesNotMatch(g2[1].t, /Visibility|Ceiling/, 'wind-only TEMPO inherits vis/ceiling');
        assert.equal(g2[5].st, 'NOGO', 'BECMG ceiling persists after its window');
        assert.match(g2[4].t, /^PROB30: Visibility 1SM < 5SM$/);
        assert.equal(g2[6].st, 'NODATA');
        assert.equal(g.empty, 0);
        assert.deepEqual(g.evViol, ['Ceiling 800ft < 2000ft', 'Visibility 2SM < 3SM', 'Steady wind 15kt > 12kt',
                                    'Peak wind 30kt > 18kt', 'Gust factor 15kt > 8kt']);
        assert.equal(g.evXwVrb, 0, 'VRB crosswind skipped for current conditions');
        assert.equal(g.evVrbCons, 10, 'VRB crosswind = peak when conservative');

        // Go / No-Go NOW row: violating METAR tokens are wrapped in red spans
        const hl = await page.evaluate(() => {
            activeMinsProfile = { name: 'SOLO', minCeil: 2000, minVis: 3, maxSteady: 12, maxPeak: 18, maxGust: 8, maxXW: 8 };
            lastMetarObj = {
                raw: 'KSFO 021256Z 27015G28KT 2SM BKN008 15/12 A2992 <img src=x>',
                clouds: [{ type: 'BKN', altitude: 8 }],
                visibility: { value: 2 }, units: { visibility: 'sm' }
            };
            currentWind = { dir: 270, spd: 15, gust: 28 };
            const cur = currentMetarCond();
            const ev = evaluateAgainstMins(cur.cond, activeMinsProfile, cur.rwyIdent);
            const html = buildHighlightedMetarHtml(lastMetarObj.raw, ev.violations, cur);
            const box = document.createElement('div'); box.innerHTML = html;
            return { html, red: [...box.querySelectorAll('span.gng-bad')].map(e => e.textContent), imgs: box.querySelectorAll('img').length };
        });
        assert.deepEqual(hl.red.sort(), ['27015G28KT', '2SM', 'BKN008'].sort());
        assert.ok(!hl.red.includes('A2992'), 'within-limit token must stay plain');
        assert.equal(hl.imgs, 0, 'injected markup must be escaped');
        assert.ok(hl.html.includes('&lt;img'), 'raw text escaped before wrapping');

        // Meteogram axis: Open-Meteo local times must be labelled in Zulu
        const zl = await page.evaluate(() => {
            const keep = stationOffsetSec;
            stationOffsetSec = 8 * 3600;  const tpe = [_meteoZLabel('2026-12-03T00:00', 0), _meteoZLabel('2026-12-03T09:00', 9)];
            stationOffsetSec = -8 * 3600; const kmhr = _meteoZLabel('2026-12-03T17:00', 0);
            stationOffsetSec = 5.5 * 3600; const ind = _meteoZLabel('2026-12-03T06:00', 0);
            stationOffsetSec = keep;
            return { tpe, kmhr, ind, panes: [...document.querySelectorAll('.weather-pill-row .pill-btn')].map(b => b.textContent.trim()) };
        });
        assert.deepEqual(zl.tpe, ['16z', '01z']);
        assert.equal(zl.kmhr, '01z');
        assert.equal(zl.ind, '00:30z');
        assert.deepEqual(zl.panes, ['METAR', 'TAF', '24H TREND']);

        // Departing now: a NO-GO METAR must outrank a GO forecast in the summary
        const soon = await page.evaluate(() => {
            const h = 3600000, t0 = Math.floor(Date.now() / h) * h;
            const T = ms => ({ dt: new Date(ms).toISOString() });
            tafDataCache = [{ type: 'FROM', start_time: T(t0 - h), end_time: T(t0 + 12 * h),
                wind_direction: { value: 270 }, wind_speed: { value: 5 }, visibility: { value: 10 },
                clouds: [{ type: 'FEW', altitude: 40 }] }];
            tafUnitsCache = { visibility: 'sm' };
            const d = new Date(); gngDepTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
            renderGoNoGo();
            return document.getElementById('gngCard')?.innerText || '';
        });
        assert.match(soon, /NO-GO ⛔ now \(METAR\)/, 'METAR NO-GO must drive the summary when departing now');

        assert.deepEqual(errors, [], 'page errors');
        assert.deepEqual(missing, [], 'missing same-origin files');
        assert.deepEqual(r.fns, [], 'missing functions');
        assert.ok(!r.metar.includes('<img'), 'raw METAR must be HTML-escaped');
        assert.equal(r.jsUrl, null, 'javascript: URLs must be rejected');
        assert.equal(r.ceil, 4500);
        assert.equal(r.magUnknown.known, false);
        assert.match(String(r.version), /^\d+\.\d+\.\d+$/);
    } finally {
        await browser.close();
        server.close();
    }
});

test('no background polling: periodic timers make zero weather calls', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const page = await ctx.newPage();
        let weatherCalls = 0;
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (u.pathname === '/api/weather') { weatherCalls++; return route.fulfill({ status: 503, json: { error: 'test' } }); }
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test' } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await page.addInitScript(() => {
            // Record every repeating timer of >= 30 s so the test can fire them.
            const realSetInterval = window.setInterval;
            window.__periodic = [];
            window.setInterval = function (fn, ms, ...a) {
                if (typeof fn === 'function' && ms >= 30000) window.__periodic.push({ fn, ms });
                return realSetInterval.call(this, fn, ms, ...a);
            };
            // Storage.get falls back to localStorage (JSON) when IndexedDB has no value
            localStorage.setItem('efb_multi_airports', JSON.stringify(['RCTP', 'RCSS', 'KMHR']));
            localStorage.setItem('efb_default_station', JSON.stringify('RCTP'));
            localStorage.setItem('efb_multi_dashboard_enabled', JSON.stringify(true));
            localStorage.setItem('efb_storage_mode', 'local');
            localStorage.setItem('efb_access_code', 'TEST-01');
        });
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForTimeout(6000);
        const afterOpen = weatherCalls;
        assert.ok(afterOpen > 0, 'app should fetch weather on open (test setup check)');
        // Fire every periodic timer once, as if the app sat open for hours.
        const fired = await page.evaluate(async () => {
            for (const t of window.__periodic) { try { await t.fn(); } catch (e) {} }
            return window.__periodic.map(t => t.ms);
        });
        await page.waitForTimeout(3000);
        assert.equal(weatherCalls - afterOpen, 0,
            `periodic timers (${fired.join(', ')} ms) made ${weatherCalls - afterOpen} weather calls`);
    } finally {
        await browser.close();
        server.close();
    }
});

test('dashboard refetches a TAF whose cache entry is older than 30 minutes', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const page = await ctx.newPage();
        const counts = { taf: 0 };
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/awos-live') return route.fulfill({ json: { available: false, unknown: false } });
            if (u.pathname === '/api/weather') {
                const t = u.searchParams.get('type');
                if (t === 'taf') { counts.taf++; return route.fulfill({ json: { raw: 'TAF KJFK 021100Z 0212/0318 27010KT P6SM SKC', forecast: [] } }); }
                if (t === 'metar') return route.fulfill({ json: { raw: 'KJFK 021256Z 27010KT 10SM SKC 15/05 A3000', station: 'KJFK' } });
                return route.fulfill({ json: { name: 'Kennedy', icao: 'KJFK' } });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await page.addInitScript(() => { localStorage.setItem('efb_access_code', 'TEST-01'); });
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForTimeout(2500);
        const run = async ageMin => {
            await page.evaluate(age => {
                localStorage.setItem('cache_/api/weather?type=taf&station=KJFK',
                    JSON.stringify({ ts: Date.now() - age * 60000, data: { raw: 'OLD TAF', forecast: [] } }));
                localStorage.removeItem('cache_/api/weather?type=metar&station=KJFK');
            }, ageMin);
            const before = counts.taf;
            await page.evaluate(() => fetchMultiAirportData('KJFK'));
            return counts.taf - before;
        };
        assert.equal(await run(31), 1, 'TAF older than 30 min must be refetched');
        assert.equal(await run(5), 0, 'fresh TAF is served from cache without a request');
    } finally {
        await browser.close();
        server.close();
    }
});
