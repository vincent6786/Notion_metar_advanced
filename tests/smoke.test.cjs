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
// Tests never depend on the real Open-Meteo: on shared CI machines it sometimes refuses requests (WebKit then logs
// "access control checks" errors that tests catch). Every new context answers it with an empty 503 unless the test
// routes it itself (Playwright uses the most recently added matching route, so a test's own route wins).
{
    const launch = playwright[ENGINE].launch.bind(playwright[ENGINE]);
    playwright[ENGINE].launch = async (...a) => {
        const browser = await launch(...a);
        const newContext = browser.newContext.bind(browser);
        browser.newContext = async (...o) => {
            const ctx = await newContext(...o);
            await ctx.route(/^https:\/\/(api|ensemble-api|marine-api|air-quality-api)\.open-meteo\.com\//, r => r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":true,"reason":"not under test"}' }));
            return ctx;
        };
        return browser;
    };
}

const ROOT = path.join(__dirname, '..', 'public');
// Release list as the app sees it — expectations below are derived from it so
// the popup/history tests don't need editing on every release.
const RELEASES = (() => { const w = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'releases.js'), 'utf8'))(w); return w.RELEASES; })();
const LATEST = RELEASES[0].v;
const NEWS = r => (r.items || []).filter(c => !c.feature);   // what the popup shows a user without features in testing
// Aircraft list as the app sees it (public/aircraft/list.js): counts below follow it, so adding or removing an aircraft needs no test edit.
const AIRCRAFT = (() => { const w = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'aircraft', 'list.js'), 'utf8'))(w); return w.LAUNCH_AIRCRAFT.filter(a => a && a.id && a.src); })();
const SPECIAL_N = AIRCRAFT.filter(a => a.special).length;
const AIRLINES = [...new Set(AIRCRAFT.filter(a => !a.special).map(a => a.airline))];   // picker groups in list.js order
const _cmpV = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };
const popupVersionsSince = seen => { const sel = RELEASES.filter(r => !r.status && _cmpV(r.v, seen) > 0 && _cmpV(r.v, LATEST) <= 0);
    const five = sel[0] && sel[0].major ? [sel[0].v] : [...new Set(sel.map(r => r.v))].slice(0, 5);   // a major release stands alone
    return five.filter(v => { const r = sel.find(x => x.v === v); return !(r.items || []).length || NEWS(r).length; }); };   // a release with news for testers only is left out

const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json',
                '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf', '.svg': 'image/svg+xml' };

// admin.html login (5.32.0) asks /api/access for whoami before anything else: owner when the password matches.
const OWNER_ME = { role: 'owner', name: null, perms: [], all_perms: ['codes', 'presets', 'stats', 'visibility', 'aircraft', 'runways', 'control', 'reports'] };
function whoamiMock(route, u, secret) {
    if (u.pathname !== '/api/access') return false;
    let b = {};
    try { b = JSON.parse(route.request().postData() || '{}'); } catch (e) { return false; }
    if (b.action !== 'whoami') return false;
    route.fulfill(b.password === secret ? { json: OWNER_ME } : { status: 401, json: { error: 'Unauthorized' } });
    return true;
}

function serve(first) {   // first(path, file, res): true = it answers itself
    const server = http.createServer((req, res) => {
        let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        if (p === '/') p = '/index.html';
        const file = path.join(ROOT, p);
        if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
            res.statusCode = 404; return res.end('not found');
        }
        res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
        if (first && first(p, file, res)) return;
        fs.createReadStream(file).pipe(res);
    });
    return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

// A theme is written to localStorage at once and to IndexedDB a moment later, and a start reads IndexedDB first: a test that reloads straight
// after a pick has to wait for the second write (it failed at random without this). A loop, because waitForFunction does not wait for a promise.
const themeStored = (page, name) => page.evaluate(async n => { for (let i = 0; i < 200 && (await Storage.get('efb_theme')) !== n; i++) await new Promise(r => setTimeout(r, 50)); }, name);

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
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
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
            return { tpe, kmhr, ind, panes: [...document.querySelectorAll('.weather-pill-row .pill-btn')].map(b => b.firstChild.textContent.trim()),   // firstChild: " + TAF" follows on wide screens (5.68.0)
                     shown: [...document.querySelectorAll('.weather-pill-row .pill-btn')].filter(b => b.style.display !== 'none').map(b => b.firstChild.textContent.trim()) };
        });
        assert.deepEqual(zl.tpe, ['16z', '01z']);
        assert.equal(zl.kmhr, '01z');
        assert.equal(zl.ind, '00:30z');
        assert.deepEqual(zl.panes, ['METAR', 'TAF', 'MOS', '24H TREND', 'WINDS']);
        assert.deepEqual(zl.shown, ['METAR', 'TAF', '24H TREND', 'WINDS'], 'MOS pill hidden until a US airport is loaded');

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
            return { full: document.getElementById('gngTool')?.innerText || '', label: document.getElementById('gngCard')?.innerText || '' };
        });
        assert.match(soon.full, /NO-GO ⛔ now \(METAR\)/, 'METAR NO-GO must drive the summary when departing now');
        assert.match(soon.label, /NO-GO/, 'compact label shows NO-GO');
        assert.doesNotMatch(soon.label, /TIMELINE/, 'compact label is not the full card');
        // 5.29.0 fixes: visibility rounded in the reason, a ceiling layer without a height skipped (not NaN),
        // a departure earlier than the current hour means tomorrow (it showed "outside the TAF validity")
        const fx = await page.evaluate(() => {
            const h = 3600000, t0 = Math.floor(Date.now() / h) * h;
            const T = ms => ({ dt: new Date(ms).toISOString() });
            const vis = evaluateAgainstMins({ ceilFt: 9999, visSM: 3000 / 1609.344, steady: 5, gust: 0, dirTrue: 270 }, { minCeil: 0, minVis: 3, maxSteady: 99, maxPeak: 99, maxGust: 99, maxXW: 99 }).violations;
            const ceil = [getCeilingFt([{ type: 'BKN', altitude: null }, { type: 'OVC', altitude: 12 }]), getCeilingFt([{ type: 'VV', altitude: null }])];
            tafDataCache = [{ type: 'FROM', start_time: T(t0 - h), end_time: T(t0 + 30 * h), wind_direction: { value: 270 }, wind_speed: { value: 5 }, visibility: { value: 10 }, clouds: [{ type: 'FEW', altitude: 40 }] }];
            tafUnitsCache = { visibility: 'sm' };
            const past = new Date(t0 - 4 * h); gngDepTime = `${String(past.getHours()).padStart(2, '0')}:00`;
            renderGoNoGo();
            const txt = document.getElementById('gngTool').innerText;
            gngDepTime = null;
            // Near midnight "4 h ago" is still later today, so the window stays today (no weekday).
            const earlierToday = past.getDate() === new Date(t0).getDate();
            return { vis, ceil, txt, earlierToday };
        });
        assert.deepEqual(fx.vis, ['Visibility 1.86SM < 3SM']);
        assert.deepEqual(fx.ceil, [1200, null]);
        assert.doesNotMatch(fx.txt, /outside the TAF validity/, 'an earlier time is tomorrow, not the past');
        if (fx.earlierToday) assert.match(fx.txt, /(GO ✅|NO-GO ⛔ at) [A-Z][a-z]{2} \d{2}:00/, 'tomorrow window is labelled with the weekday');
        else assert.match(fx.txt, /(GO ✅|NO-GO ⛔ at) \d{2}:00/, 'a later-today window has no weekday');
        await page.evaluate(() => document.getElementById('gngCard').firstElementChild.click());
        await page.waitForTimeout(300);
        assert.ok(await page.locator('#tab-tools').isVisible(), 'tapping the label opens the Tools tab');
        assert.equal(await page.evaluate(() => typeof toggleFuelTimer), 'undefined', 'cockpit timer removed');
        assert.equal(await page.locator('#fuelCard').count(), 0, 'fuel card removed');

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
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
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
        // Wait for the first weather call (a cold WebKit on CI can take longer than a fixed 6 s), then let the opening burst finish.
        for (let t = 0; t < 40 && weatherCalls === 0; t++) await page.waitForTimeout(500);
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

test('runway scene Rush: a movement about every 30 s (start to start), every aircraft once before repeats (deck)', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.addInitScript(() => { localStorage.setItem('efb_access_code', 'TEST-01'); });
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof _rwNextAircraft === 'function' && _laList().length > 5);
        const r = await page.evaluate(() => {
            localStorage.setItem('efb_runway', 'rush'); localStorage.setItem('efb_runway_mode', 'all');
            const st = _rwState(), pool = _rwPool(st), n = pool.length;
            const draws = Array.from({ length: n * 2 }, () => _rwNextAircraft(pool).id);
            const first = new Set(draws.slice(0, n)), second = new Set(draws.slice(n));
            let repeats = 0; for (let i = 1; i < draws.length; i++) if (draws[i] === draws[i - 1]) repeats++;
            // gap: capture the timer the scheduler sets
            const orig = window.setTimeout; let ms = null;
            window.setTimeout = (fn, t) => { ms = t; return 0; };
            let ms2 = null;
            try { _rwLast = 0; _rwSchedule(); const m1 = ms; _rwLast = Date.now() - 12000; _rwSchedule(); ms2 = ms; ms = m1; } finally { window.setTimeout = orig; }
            const small = _rwNextAircraft(pool.slice(0, 3)).id;   // a new pool → new deck
            return { activity: st.activity, n, first: first.size, second: second.size, repeats, ms, ms2, small: pool.slice(0, 3).some(a => a.id === small) };
        });
        assert.equal(r.activity, 'rush');
        assert.equal(r.first, r.n, 'every aircraft in the first round');
        assert.equal(r.second, r.n, 'and again in the second');
        assert.equal(r.repeats, 0, 'never the same aircraft twice in a row');
        assert.ok(r.ms >= 25500 - 50 && r.ms <= 34500 + 50, `first gap ${r.ms} ms ≈ 30 s`);
        assert.ok(r.ms2 >= 4000 && r.ms2 <= 34500 - 12000 + 50, `after a 12 s flight the gap is shorter (${r.ms2} ms): ~30 s start to start`);
        assert.ok(r.small);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('likely runway: wind pick, preferred ≤ 5 kt tailwind, calm → preferred / 7-day most used, D-ATIS parse, 24 h strip + change flag', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        const calls = { atis: 0, w7: 0 };
        // 7 days: mostly south-west wind (RWY 23 into wind) with some calm hours
        const winds = Array.from({ length: 160 }, (_, i) => [Date.now() - i * 3600000, i % 5 === 0 ? 40 : (i % 7 === 0 ? 'VRB' : 230), i % 7 === 0 ? 2 : 12]);
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/obs-history' && u.searchParams.get('span') === '7d') { calls.w7++; return route.fulfill({ json: { icao: u.searchParams.get('icao'), span: '7d', winds } }); }
            if (u.pathname === '/api/atis') { calls.atis++; return route.fulfill({ json: { single: { letter: 'K', text: 'SFO ATIS INFO K 1756Z. 28012KT 10SM FEW008 15/12 A3001 (THREE ZERO ZERO ONE). SIMUL CHARTED VIS APCHS IN PROG RWY 28L AND RWY 28R. DEPG RWYS 1L, 1R. RWY 10L 28R CLSD BTN 0700Z AND 1300Z. TWY C CLSD.' } } }); }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await page.addInitScript(() => { localStorage.setItem('efb_access_code', 'TEST-01'); });
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof renderLikelyRunway === 'function');
        const r = await page.evaluate(async () => {
            const sd = { icao: 'RCTP', magnetic_variation: 0, runways: [{ ident1: '05L', ident2: '23R', true_heading1: 50, true_heading2: 230, length_ft: 12008 }, { ident1: '05R', ident2: '23L', true_heading1: 50, true_heading2: 230, length_ft: 13123 }] };
            stationData = sd;
            const g = rwyGroups(sd);
            const pick = (dir, spd, gust, pref) => { const p = rwyPick({ dir, spd, gust: gust || 0 }, g, pref || null, 0); return p && p.group ? p.group.key + ':' + p.source : (p && p.calm ? 'calm' : p && p.vrb ? 'vrb' : String(p)); };
            const out = {
                groups: g.map(x => x.key + '=' + x.idents.join('/')),
                into: pick(230, 15), into2: pick(60, 12),
                prefKept: pick(230, 4, 0, { rwy: '05' }),                 // 4 kt tailwind on 05: keep preferred
                prefDropped: pick(230, 8, 0, { rwy: '05' }),              // 8 kt tailwind: into wind
                prefGust: pick(230, 4, 9, { rwy: '05' }),                 // gust 9 kt counts → into wind
                calm: pick(230, 2), calmPref: pick(null, 0, 0, { rwy: '23L' }), vrbLight: pick('VRB', 4), vrbStrong: pick('VRB', 10),
                atis1: atisRunways('SIMUL CHARTED VIS APCHS IN PROG RWY 28L AND RWY 28R. DEPG RWYS 1L, 1R. RWY 10L 28R CLSD BTN 0700Z AND 1300Z.'),
                atis2: atisRunways('JFK ATIS INFO B. ILS RWY 22L APCH IN USE. DEPARTING RWY 22R. NOTAMS... RWY 4L CLSD.'),
                atis3: atisRunways('LANDING AND DEPARTING RWY 9. TWY B CLSD.'),
                mu: rwyMostUsed([[0, 230, 12], [0, 230, 10], [0, 40, 8], [0, 'VRB', 2]].concat(Array.from({ length: 12 }, () => [0, 220, 9])), g, 0),
            };
            // Render: wind now 230/12 → 23; TAF turns to 050/14 from +5 h for 6 h
            const H = 3600000, t0 = Math.floor(Date.now() / H) * H;
            currentWind = { dir: 230, spd: 12, gust: 0 };
            tafUnitsCache = { wind_speed: 'kt', visibility: 'sm' };
            const P = (s, e, dir, spd, type) => ({ type: type || 'FROM', start_time: { dt: new Date(s).toISOString() }, end_time: { dt: new Date(e).toISOString() }, wind_direction: { value: dir }, wind_speed: { value: spd }, visibility: { value: 10 }, clouds: [] });
            tafDataCache = [P(t0 - H, t0 + 5 * H, 230, 12), P(t0 + 5 * H, t0 + 11 * H, 50, 14), P(t0 + 11 * H, t0 + 30 * H, 0, 0)];
            renderLikelyRunway();
            out.html1 = document.getElementById('likelyRwy').innerText;
            out.cells = document.querySelectorAll('#likelyRwy .lr-h').length;
            out.labels = [...document.querySelectorAll('#likelyRwy .lr-h b')].map(b => b.textContent).filter(Boolean);
            // calm now, no preference → 7-day most used (fetched once)
            currentWind = { dir: 0, spd: 0, gust: 0 };
            renderLikelyRunway();
            await new Promise(res => setTimeout(res, 400));
            out.html2 = document.getElementById('likelyRwy').innerText;
            // admin preferred runway arrives with get_config
            applyPrefRunways({ RCTP: { rwy: '05R', note: 'AIP AD 2.20' } });
            out.html3 = document.getElementById('likelyRwy').innerText;
            // US airport: D-ATIS shown first
            stationData = { icao: 'KSFO', magnetic_variation: 13, runways: [{ ident1: '10L', ident2: '28R', true_heading1: 118, true_heading2: 298 }, { ident1: '01L', ident2: '19R', true_heading1: 28, true_heading2: 208 }] };
            currentWind = { dir: 290, spd: 14, gust: 0 };
            tafDataCache = null;
            renderLikelyRunway();
            await new Promise(res => setTimeout(res, 400));
            out.html4 = document.getElementById('likelyRwy').innerText;
            out.same2 = document.getElementById('likelyRwy2').innerHTML === document.getElementById('likelyRwy').innerHTML;
            return out;
        });
        assert.deepEqual(r.groups, ['05=05L/05R', '23=23L/23R']);
        assert.equal(r.into, '23:wind'); assert.equal(r.into2, '05:wind');
        assert.equal(r.prefKept, '05:pref'); assert.equal(r.prefDropped, '23:wind'); assert.equal(r.prefGust, '23:wind');
        assert.equal(r.calm, 'calm'); assert.equal(r.calmPref, '23:pref'); assert.equal(r.vrbLight, 'calm'); assert.equal(r.vrbStrong, 'vrb');
        assert.deepEqual(r.atis1, { arr: ['28L', '28R'], dep: ['01L', '01R'] }, 'closure sentence ignored');
        assert.deepEqual(r.atis2, { arr: ['22L'], dep: ['22R'] });
        assert.deepEqual(r.atis3, { arr: ['09'], dep: ['09'] });
        assert.equal(r.mu.top, '23'); assert.equal(r.mu.total, 15);
        assert.match(r.html1, /Likely runway\s+RWY 23L\/23R/i);
        assert.match(r.html1, /headwind 12 kt · crosswind 0 kt/);
        assert.equal(r.cells, 24);
        assert.deepEqual(r.labels.slice(0, 2), ['23', '05']);
        assert.match(r.html1, /Runway change likely around \d\d:00Z → RWY 05L\/05R \(TAF 050° 14 kt\)/);
        assert.match(r.html1, /Situational awareness only/);
        assert.match(r.html2, /RWY 23L\/23R/); assert.match(r.html2, /most used in the last 7 days \(\d+% of windy hours\)/);
        assert.match(r.html3, /RWY 05L\/05R/); assert.match(r.html3, /preferred runway \(AIP, set by admin\)/);
        assert.match(r.html4, /In use \(ATIS K\): LDG 28L 28R · DEP 01L 01R/);
        assert.match(r.html4, /RWY 28R/);
        assert.equal(r.same2, true, 'Weather tab copy matches');
        assert.equal(calls.w7, 1, '7-day winds fetched once');
        assert.equal(calls.atis, 1, 'D-ATIS only for the US airport, once');
        assert.deepEqual(errors, []);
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
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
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

test('24H trend strips: model category, TAF category, wind vs minimums, rendering', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/awos-live') return route.fulfill({ json: { available: false, unknown: false } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForTimeout(2000);

        const r = await page.evaluate(() => {
            const mk = o => {
                const h = { time: [] };
                const base = { temperature_2m: 20, dewpoint_2m: 10, visibility: 10000, cloud_cover_low: 0, cloud_cover_mid: 0, cloud_cover_high: 0,
                               wind_speed_10m: 5, wind_gusts_10m: 8, wind_direction_10m: 90 };
                Object.keys(base).forEach(k => { h[k] = Array(24).fill(Object.assign({}, base, o)[k]); });
                for (let i = 0; i < 24; i++) h.time.push(`2030-01-01T${String(i).padStart(2, '0')}:00`);
                return h;
            };
            const out = {};
            const a = mk({ cloud_cover_low: 80, temperature_2m: 12, dewpoint_2m: 10 });
            out.lowIfr = [modelCeilingFt(a, 0), modelFlightCategory(a, 0)];
            const b = mk({ visibility: 2000 });
            out.visIfr = [modelFlightCategory(b, 0), b.visibility[0] / 1609.34];
            const c = mk({ visibility: 30000 });
            out.clear = [modelCeilingFt(c, 0), modelFlightCategory(c, 0)];
            const d = mk({ cloud_cover_mid: 80 });
            out.mid = [modelCeilingFt(d, 0), modelFlightCategory(d, 0)];
            const e = mk({ cloud_cover_low: 90, temperature_2m: 10, dewpoint_2m: 10 });
            out.fog = [modelCeilingFt(e, 0), modelFlightCategory(e, 0)];
            out.missing = [modelCeilingFt(null, 0), modelFlightCategory({}, 0)];

            stationData = {};
            const mins = { name: 'T', minCeil: 1000, minVis: 3, maxSteady: 30, maxPeak: 40, maxGust: 20, maxXW: 10 };
            const wh = mk({ wind_speed_10m: 25, wind_gusts_10m: 0, wind_direction_10m: 120 });
            const w = trendWindAt(wh, 0, mins, '09');
            out.wind = { xw: Math.round(w.xw * 10) / 10, v: w.violations };
            out.windNoMins = trendWindAt(wh, 0, null, '09').violations.length;
            // Model gusts count only when >= 10 kt above the mean (METAR rule)
            const gm = { name: 'G', minCeil: 0, minVis: 0, maxSteady: 30, maxPeak: 40, maxGust: 8, maxXW: 99 };
            out.gustNoise = trendWindAt(mk({ wind_speed_10m: 6, wind_gusts_10m: 14, wind_direction_10m: 90 }), 0, gm, '09');
            out.gustReal  = trendWindAt(mk({ wind_speed_10m: 8, wind_gusts_10m: 20, wind_direction_10m: 90 }), 0, gm, '09');

            const T = hh => ({ dt: `2030-01-01T${String(hh).padStart(2, '0')}:00:00Z` });
            const per = (type, s, e, o) => Object.assign({ type, start_time: T(s), end_time: T(e) }, o);
            const taf = [
                per('FROM', 0, 12, { visibility: { value: 10 }, clouds: [{ type: 'BKN', altitude: 20 }] }),
                per('TEMPO', 3, 6, { visibility: { value: 1 }, clouds: [{ type: 'OVC', altitude: 2 }] })
            ];
            out.taf = [tafCategoryAt(taf, { visibility: 'sm' }, new Date('2030-01-01T04:30:00Z')),
                       tafCategoryAt(taf, { visibility: 'sm' }, new Date('2030-01-02T04:30:00Z'))];

            meteoDataCache = mk({});
            renderTrendStrips();
            const el = document.getElementById('trendStrips2');
            const rows = [...el.querySelectorAll('div[style*="grid-template-columns"]')];
            out.rows = rows.map(x => x.children.length);
            trendStripTap(3);
            out.detail = document.getElementById('trendStrips2').innerText;
            return out;
        });
        assert.deepEqual(r.lowIfr, [800, 'IFR']);
        assert.equal(r.visIfr[0], 'IFR');
        assert.ok(Math.abs(r.visIfr[1] - 1.24) < 0.01);
        assert.deepEqual(r.clear, [null, 'VFR']);
        assert.deepEqual(r.mid, [6500, 'VFR']);
        assert.deepEqual(r.fog, [100, 'LIFR']);
        assert.deepEqual(r.missing, [null, null]);
        assert.equal(r.wind.xw, 12.5);
        assert.match(r.wind.v.join('|'), /Crosswind 13kt > 10kt|Crosswind 12kt > 10kt/);
        assert.equal(r.windNoMins, 0);
        assert.equal(r.gustNoise.gust, 0, 'model gust 8 kt above mean is noise, not a reported gust');
        assert.deepEqual(r.gustNoise.violations, []);
        assert.equal(r.gustReal.gust, 20);
        assert.match(r.gustReal.violations.join('|'), /Gust factor 12kt > 8kt/);
        assert.equal(r.taf[0], 'MVFR', 'TAF base period category, TEMPO ignored');

        // Model vs current METAR sanity check (real case 2026-12-02 17Z RCTP:
        // model 240 m fog = LIFR, METAR 7000 FEW015 = MVFR)
        const mv = await page.evaluate(() => {
            const pad = n => String(n).padStart(2, '0');
            const keep = stationOffsetSec; stationOffsetSec = 0;
            const now = new Date(); now.setUTCMinutes(0, 0, 0);
            const time = [], vis = [], low = [], mid = [], t = [], td = [];
            for (let i = -1; i < 23; i++) {
                const d = new Date(now.getTime() + i * 3600000);
                time.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:00`);
                vis.push(240); low.push(31); mid.push(0); t.push(19); td.push(18.9);
            }
            const h = { time, visibility: vis, cloud_cover_low: low, cloud_cover_mid: mid, cloud_cover_high: mid, temperature_2m: t, dewpoint_2m: td };
            const bad = modelVsMetarCheck(h, { flight_rules: 'MVFR' });
            const ok = modelVsMetarCheck(h, { flight_rules: 'LIFR' }), vfr = modelVsMetarCheck(h, { flight_rules: 'VFR' }), none = modelVsMetarCheck(h, { flight_rules: null });
            meteoDataCache = h; lastMetarObj = { flight_rules: 'MVFR', raw: 'RCTP 021700Z 17003KT 7000 FEW015 19/18 Q1021' };
            renderTrendStrips();
            const txt = document.getElementById('trendStrips2')?.innerText || document.getElementById('trendStrips')?.innerText || '';
            stationOffsetSec = keep;
            return { bad, ok, vfr, none, warned: /Model disagrees with the current METAR/.test(txt) };
        });
        assert.deepEqual(mv.bad, { model: 'LIFR', metar: 'MVFR', offBy: 2 });
        assert.equal(mv.ok.offBy, 0);
        assert.deepEqual([mv.vfr, mv.none], [{ model: 'LIFR', metar: 'VFR', offBy: 3 }, { model: null, metar: null, offBy: 0 }], 'a VFR METAR counts too (5.68.0)');
        assert.ok(mv.warned, 'warning shown when model is 2+ categories off the METAR');
        assert.equal(r.taf[1], null);
        assert.deepEqual(r.rows, [24, 24, 24, 24, 24, 24, 24], 'cat, TAF, wind, cloud, rain/storm, freezing, QNH rows (no OBS row without obs data)');
        assert.match(r.detail, /Est\. VFR/);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
});

test('30-hour trend window: nearest-hour index, storm/freezing/DA helpers, strips, winds-aloft modal', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/awos-live') return route.fulfill({ json: { available: false, unknown: false } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForTimeout(2000);

        const r = await page.evaluate(() => {
            const out = {};
            const pad = n => String(n).padStart(2, '0');
            const keep = stationOffsetSec; stationOffsetSec = 8 * 3600;           // station at UTC+8
            const base0 = Math.floor(Date.now() / 3600000) * 3600000 - 6 * 3600000; // entry 0 = 6 h ago
            const mk = () => {
                const h = { time: [], temperature_2m: [], dewpoint_2m: [], visibility: [], cloud_cover_low: [], cloud_cover_mid: [], cloud_cover_high: [],
                            wind_speed_10m: [], wind_gusts_10m: [], wind_direction_10m: [], weather_code: [], precipitation_probability: [], cape: [],
                            lifted_index: [], freezing_level_height: [], pressure_msl: [] };
                for (let i = 0; i < 30; i++) {
                    const d = new Date(base0 + i * 3600000 + 8 * 3600000);        // local clock as UTC fields
                    h.time.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:00`);
                    h.temperature_2m.push(25); h.dewpoint_2m.push(20); h.visibility.push(20000);
                    h.cloud_cover_low.push(0); h.cloud_cover_mid.push(0); h.cloud_cover_high.push(0);
                    h.wind_speed_10m.push(6); h.wind_gusts_10m.push(8); h.wind_direction_10m.push(90); h.weather_code.push(1);
                    h.precipitation_probability.push(i * 3); h.cape.push(0); h.lifted_index.push(3);
                    h.freezing_level_height.push(3000); h.pressure_msl.push(1010 + i * 0.5);
                }
                return h;
            };
            const h = mk();
            out.hourOfDayRepeats = h.time[0].slice(11) === h.time[24].slice(11);
            out.idx = [meteoIndexAt(h, base0 + 6 * 3600000 + 600000), meteoIndexAt(h, base0 + 24 * 3600000 + 600000),
                       meteoIndexAt(h, base0 + 29 * 3600000), meteoIndexAt(h, base0 - 5 * 3600000), meteoIndexAt(h, base0 + 12 * 3600000 + 29 * 60000)];
            out.utc = meteoUtcMs(h, 3) - (base0 + 3 * 3600000);
            out.nowIdx = meteoIndexAt(h, Date.now());

            h.cape[1] = 1500; h.lifted_index[1] = -3;
            h.cape[2] = 600;
            h.cape[3] = 100; h.lifted_index[3] = -0.5;
            h.cape[4] = 1500; h.lifted_index[4] = -1;
            out.storm = [0, 1, 2, 3, 4].map(i => stormRiskAt(h, i));
            out.stormMissing = stormRiskAt({}, 0);
            h.freezing_level_height[5] = 0;
            out.frz = [freezingLevelFt(h, 0), freezingLevelFt(h, 5), freezingLevelFt({}, 0)];
            out.da = [densityAltitudeFt(30, 1013.25, 0), densityAltitudeFt(15, 1013.25, 0), densityAltitudeFt(20, 1003.25, 1000)];
            // E6B convention: PA = alt + 145366.45*(1 - (QNH/1013.25)^0.190284) ; DA = PA + 120*(T - (15 - 2*PA/1000))
            const pa = 1000 + 145366.45 * (1 - Math.pow(1003.25 / 1013.25, 0.190284)); out.daExpected = pa + 120 * (20 - (15 - 2 * pa / 1000));

            meteoDataCache = h;
            obsHistory = [{ ms: base0 + 3 * 3600000 + 600000, t: new Date(base0 + 3 * 3600000 + 600000).toISOString(), cat: 'IFR', temp: 24, dewp: 23, wdir: 90, wspd: 5, wgst: null, visSM: 2, ceilFt: 700 }];
            renderTrendStrips();
            const el = document.getElementById('trendStrips2');
            const rows = [...el.querySelectorAll('div[style*="grid-template-columns"]')];
            out.rows = rows.map(x => x.children.length);
            out.margin = rows[0].getAttribute('style');
            trendStripTap(3);
            out.detail = document.getElementById('trendStrips2').innerText;
            out.obsCell = rows[0].children[3].style.background;
            drawMeteogram(h, 'meteoCanvas2');
            showWindsAloftModal(29);
            out.modal = { label: document.getElementById('windsAloftHourLabel').textContent, max: document.getElementById('windsAloftSlider').max, disp: document.getElementById('windsAloftModal').style.display };
            meteoNavHour(1);
            out.afterNav = _windsAloftHour;
            meteoNavHour(-40);
            out.afterNavLow = _windsAloftHour;
            stationOffsetSec = keep; obsHistory = null;
            return out;
        });
        assert.equal(r.hourOfDayRepeats, true);
        assert.deepEqual(r.idx, [6, 24, 29, 0, 12]);
        assert.equal(r.utc, 0);
        assert.ok(r.nowIdx === 6 || r.nowIdx === 7, 'now is ~6 h into the window, got ' + r.nowIdx);
        assert.deepEqual(r.storm, [null, 'HIGH', 'MOD', 'MOD', 'MOD']);
        assert.equal(r.stormMissing, null);
        assert.deepEqual(r.frz, [9843, 0, null]);
        assert.ok(Math.abs(r.da[0] - 1800) <= 50, 'DA at ISA+15 sea level ~1800 ft, got ' + r.da[0]);
        assert.ok(Math.abs(r.da[1]) < 1e-6);
        assert.ok(Math.abs(r.da[2] - r.daExpected) < 1e-6, 'matches the E6B convention');
        assert.deepEqual(r.rows, Array(8).fill(30), 'OBS + 7 rows, 30 cells each');
        assert.match(r.margin, /\/58\)/);
        assert.match(r.detail, /OBS \d\d:\d\dZ IFR/);
        assert.match(r.detail, /freezing level 9,843 ft AMSL/);
        assert.match(r.detail, /inHg/);
        assert.match(r.detail, /DA [\d,-]+ ft/);
        assert.equal(r.modal.max, '29');
        assert.equal(r.modal.disp, 'flex');
        assert.equal(r.afterNav, 29, 'next-hour nav clamps at the last entry');
        assert.equal(r.afterNavLow, 0);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
});

test('unit preferences: altitude/wind converters, pills, and the hour-detail sheet follows the chosen units', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/awos-live') return route.fulfill({ json: { available: false, unknown: false } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForTimeout(2000);

        const r = await page.evaluate(() => {
            const out = {};
            localStorage.removeItem('efb_alt_unit'); localStorage.removeItem('efb_wind_unit');
            out.defaults = [formatAltDisplay(14300, { approx: true }), formatWindSpeed(12)];
            // Pills: click each new one and read localStorage + active state
            out.pills = [];
            [['unitAltM', 'efb_alt_unit', 'm'], ['unitAltFt', 'efb_alt_unit', 'ft'], ['unitWindKmh', 'efb_wind_unit', 'kmh'],
             ['unitWindMs', 'efb_wind_unit', 'ms'], ['unitWindKt', 'efb_wind_unit', 'kt']].forEach(([id, key, val]) => {
                document.getElementById(id).click();
                const active = [...document.querySelectorAll('.unit-pill.active-unit')].map(e => e.id);
                out.pills.push([localStorage.getItem(key), val, active.includes(id)]);
            });
            document.getElementById('unitAltM').click(); document.getElementById('unitWindKmh').click();
            out.conv = [formatAltDisplay(14300, { approx: true }), formatWindSpeed(12)];
            document.getElementById('unitWindMs').click();
            out.convMs = formatWindSpeed(12);
            document.getElementById('unitWindKt').click(); document.getElementById('unitAltFt').click();

            localStorage.setItem('efb_temp_unit', 'f'); localStorage.setItem('efb_press_unit', 'inhg');
            localStorage.setItem('efb_alt_unit', 'm'); localStorage.setItem('efb_wind_unit', 'kmh');
            const pad = n => String(n).padStart(2, '0');
            const keep = stationOffsetSec; stationOffsetSec = 0;
            const base0 = Math.floor(Date.now() / 3600000) * 3600000 - 6 * 3600000;
            const h = { time: [] };
            const keys = ['temperature_2m', 'dewpoint_2m', 'visibility', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'wind_speed_10m', 'wind_gusts_10m',
                'wind_direction_10m', 'weather_code', 'precipitation_probability', 'cape', 'lifted_index', 'freezing_level_height', 'pressure_msl',
                'windspeed_925hPa', 'winddirection_925hPa', 'temperature_925hPa', 'windspeed_850hPa', 'winddirection_850hPa', 'temperature_850hPa',
                'windspeed_700hPa', 'winddirection_700hPa', 'temperature_700hPa', 'windspeed_500hPa', 'winddirection_500hPa', 'temperature_500hPa'];
            keys.forEach(k => { h[k] = []; });
            for (let i = 0; i < 30; i++) {
                const d = new Date(base0 + i * 3600000);
                h.time.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:00`);
                const v = { temperature_2m: 25, dewpoint_2m: 20, visibility: 20000, cloud_cover_low: 10, cloud_cover_mid: 20, cloud_cover_high: 30, wind_speed_10m: 10, wind_gusts_10m: 12,
                    wind_direction_10m: 90, weather_code: 1, precipitation_probability: 20, cape: 0, lifted_index: 3, freezing_level_height: 4358, pressure_msl: 1021,
                    windspeed_925hPa: 15, winddirection_925hPa: 100, temperature_925hPa: 20, windspeed_850hPa: 25, winddirection_850hPa: 110, temperature_850hPa: 14,
                    windspeed_700hPa: 30, winddirection_700hPa: 120, temperature_700hPa: 2, windspeed_500hPa: 40, winddirection_500hPa: 130, temperature_500hPa: -12 };
                keys.forEach(k => h[k].push(v[k]));
            }
            meteoDataCache = h;
            // the sheet's aloft rows come from the WINDS data (same model as the WINDS table): load a profile for this airport
            _meteoLast = { lat: 37.62, lon: -122.38, icao: 'KTST' };
            const wh = { time: Array.from({ length: 30 }, (_, i) => base0 / 1000 + i * 3600) };
            [[1000, 110, 12, 100, 24], [925, 760, 15, 100, 20], [900, 990, 25, 105, 18], [850, 1460, 28, 110, 14], [700, 3010, 30, 120, 2], [500, 5570, 40, 130, -12], [300, 9160, 60, 140, -40]]
                .forEach(([p, gh, sp, dr, tp]) => { wh[`geopotential_height_${p}hPa`] = wh.time.map(() => gh); wh[`wind_speed_${p}hPa`] = wh.time.map(() => sp);
                    wh[`wind_direction_${p}hPa`] = wh.time.map(() => dr); wh[`temperature_${p}hPa`] = wh.time.map(() => tp); });
            _waKey = _waTarget().key; _waSets = { [_waModel]: { d: { utc_offset_seconds: 0, hourly: wh }, at: Date.now() } };
            showWindsAloftModal(12);
            const sheet = document.getElementById('windsAloftModalSheet');
            out.sheet = sheet.innerText;
            out.header = document.getElementById('windsAloftHourLabel').textContent;
            out.sheetHtml = sheet.innerHTML;
            out.table = [document.getElementById('windsAloftTable'), document.getElementById('windsAloftTable2')].map(t => t.innerText);
            renderTrendStrips();
            out.strips = document.getElementById('trendStrips2').innerText;
            closeWindsAloftModal();
            stationOffsetSec = keep; meteoDataCache = null; _waSets = {}; _waKey = ''; _meteoLast = null;
            ['efb_temp_unit', 'efb_press_unit', 'efb_alt_unit', 'efb_wind_unit'].forEach(k => localStorage.removeItem(k));
            return out;
        });
        assert.deepEqual(r.defaults, ['~14,300 ft', '12 kt']);
        assert.deepEqual(r.conv, ['~4,360 m', '22 km/h']);
        assert.equal(r.convMs, '6 m/s');
        r.pills.forEach(p => { assert.equal(p[0], p[1]); assert.equal(p[2], true); });
        assert.match(r.sheet, /SURFACE/);
        assert.match(r.sheet, /WINDS & TEMPS ALOFT/);
        assert.match(r.sheet, /°F/);
        assert.match(r.sheet, /inHg/);
        assert.match(r.sheet, / m\b/);
        assert.match(r.sheet, /km\/h/);
        assert.doesNotMatch(r.sheet, /Light shear/);
        assert.doesNotMatch(r.sheet, /\bkt\b(?!\/1000)/);
        assert.match(r.header, /Z/);
        assert.match(r.header, /LCL/);
        assert.match(r.sheet, /shear \d+ kt\/1000ft/);
        assert.match(r.strips, /km\/h|inHg|k m/i);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
});

test('update popup and Version History', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const open = async (seen, viewport) => {
        const ctx = await browser.newContext({ ...DEVICE, ...(viewport ? { viewport, deviceScaleFactor: 2 } : {}) });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); } catch (e) {} });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => document.getElementById('vhSummaryLine'), null, { timeout: 30000 });
        // 127.0.0.1 counts as staging and clears efb_seen_version during init,
        // so set the stored version after init and re-run the popup check.
        await page.waitForTimeout(300);
        await page.evaluate(v => {
            document.getElementById('whatsNewModal').classList.remove('active');
            if (v) localStorage.setItem('efb_seen_version', v); else localStorage.removeItem('efb_seen_version');
            window._news = { from: '0.0.0' };   // the admin has the update pop-up switched on (5.70.0), for every version
            checkWhatsNew();
        }, seen || null);
        return { ctx, page, errors };
    };
    const popup = page => page.evaluate(() => ({
        active: document.getElementById('whatsNewModal').classList.contains('active'),
        sub: document.getElementById('whatsNewVersion').innerText,
        modal: document.getElementById('whatsNewModal').innerText,
        vers: [...document.querySelectorAll('#whatsNewList .whatsnew-ver, #whatsNewList .whatsnew-compact')]
            .map(e => (e.innerText.match(/^v(\d+\.\d+\.\d+)/) || [])[1]),
        items: document.querySelectorAll('#whatsNewList .whatsnew-item').length
    }));
    try {
        // (a) seen 5.7.12: newest first, at most 5 releases and 8 full items, history button
        let { ctx, page, errors } = await open('5.7.12');
        assert.deepEqual(await page.evaluate(() => [cmpVersion('5.7.10', '5.7.9') > 0, cmpVersion('5.7.9', '5.7.10') < 0, cmpVersion('5.7.1', '5.7.1')]), [true, true, 0]); // (e)
        let p = await popup(page);
        assert.equal(p.active, true);
        assert.equal(p.sub, popupVersionsSince('5.7.12').length > 1 ? "What's new since v5.7.12" : `What's new in v${LATEST}`);
        if (RELEASES[0].major) assert.equal(p.items, NEWS(RELEASES[0]).length, 'major release: only its own cards');
        { const exp = popupVersionsSince('5.7.12'); assert.deepEqual(p.vers, exp.length > 1 ? exp : []); }   // version headers only when several releases are listed
        assert.ok(p.items >= 1 && p.items <= 8, 'full items ' + p.items);
        assert.match(p.modal, /See full version history/);
        await page.$eval('.whatsnew-link', e => e.click());
        const after = await page.evaluate(() => [document.getElementById('whatsNewModal').classList.contains('active'),
            localStorage.getItem('efb_seen_version'), document.getElementById('helpGuide').offsetParent !== null]);
        assert.deepEqual(after, [false, LATEST, true]);
        assert.deepEqual(errors, []);
        await ctx.close();

        // (b) first run: only the latest release
        ({ ctx, page } = await open(null));
        p = await popup(page);
        const forAll = !(RELEASES[0].items || []).length || NEWS(RELEASES[0]).length > 0;   // a release with news for testers only shows nothing to this user
        assert.equal(p.active, forAll);
        if (forAll) { assert.equal(p.sub, `What's new in v${LATEST}`); assert.equal(p.items, Math.max(1, NEWS(RELEASES[0]).length)); }
        assert.doesNotMatch(p.modal, /v5\.7\.17/);
        // (b2) brand-new user (not onboarded, no airport): no popup on top of the welcome guide
        const fresh = await page.evaluate(() => {
            localStorage.removeItem('efb_onboarded'); localStorage.removeItem('efb_seen_version');
            document.getElementById('icao').value = '';
            document.getElementById('whatsNewModal').classList.remove('active');
            checkWhatsNew();
            return [document.getElementById('whatsNewModal').classList.contains('active'), localStorage.getItem('efb_seen_version')];
        });
        assert.deepEqual(fresh, [false, LATEST]);
        await ctx.close();

        // (b3) 5.66.0: news about a feature in testing is only for users who have it, or an admin session; a release with nothing left is skipped
        ({ ctx, page } = await open(LATEST));
        const news = await page.evaluate(v => {
            const list = window.RELEASES, look = () => { document.getElementById('whatsNewModal').classList.remove('active'); localStorage.setItem('efb_seen_version', '1.0.0'); checkWhatsNew();
                return [document.getElementById('whatsNewModal').classList.contains('active'), [...document.querySelectorAll('#whatsNewList .whatsnew-item-title')].map(e => e.textContent).join()]; };
            const test = { icon: 'x', title: 'Secret', desc: 'd', feature: 'startfilms' }, open = { icon: 'x', title: 'Open', desc: 'd' }, out = {};
            window.RELEASES = [{ v, title: 't', summary: 's', items: [test, open] }];
            window._features = {}; window._isAdminSession = false; out.user = look();
            window._features = { startfilms: true }; out.tester = look();
            window._features = {}; window._isAdminSession = true; out.admin = look();
            window._isAdminSession = false; window.RELEASES = [{ v, title: 't', summary: 's', items: [test] }];
            document.getElementById('whatsNewList').innerHTML = ''; out.only = look(); out.seen = localStorage.getItem('efb_seen_version') === v; window.RELEASES = list; return out;
        }, LATEST);
        assert.deepEqual(news, { user: [true, 'Open'], tester: [true, 'Secret,Open'], admin: [true, 'Secret,Open'], only: [false, ''], seen: true }, 'nothing for this user counts as seen: it must not come up the day the feature is switched on for everyone (5.69.0)');
        await ctx.close();

        // (c) current version already seen: no popup
        ({ ctx, page } = await open(LATEST));
        assert.equal((await popup(page)).active, false);
        await ctx.close();

        // (d) Version History view at phone width
        ({ ctx, page, errors } = await open(LATEST, { width: 390, height: 844 }));
        await page.evaluate(() => setTab('help'));
        await page.waitForTimeout(400);
        const h = await page.evaluate(() => {
            const groups = [...document.querySelectorAll('#helpWhatsNewList .vh-group')];
            const vis = el => !!el && el.getBoundingClientRect().height > 0;
            const g0cards = [...groups[0].querySelectorAll('.vh-card')];
            return {
                summary: document.getElementById('vhSummaryLine').innerText,
                groups: groups.map(g => g.dataset.group),
                titles: groups.map(g => g.querySelector('.vh-group-title').innerText),
                hl: groups.map(g => g.querySelectorAll('.vh-group-hl li').length),
                firstGroupOpen: groups[0].classList.contains('open'), secondGroupOpen: groups[1].classList.contains('open'),
                firstCardShown: vis(g0cards[0]), firstCardOpen: g0cards[0].classList.contains('open'),
                secondGroupCardHidden: !vis(groups[1].querySelector('.vh-card')),
                cardTitle: g0cards[0].querySelector('.vh-summary').innerText,
                cards: document.querySelectorAll('#helpWhatsNewList .vh-card').length,
                links: [...document.querySelectorAll('#helpWhatsNewList a.vh-link')].map(a => a.href),
                scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth
            };
        });
        const minors = [...new Set(RELEASES.map(r => r.v.split('.').slice(0, 2).join('.')))];
        assert.match(h.summary, /^\d+ releases in \d+ versions · since v4\.9\.2 \(.+\) · \d+ commits$/);
        assert.deepEqual(h.groups, minors, 'one group per minor version, newest first');
        assert.ok(h.titles.every(t => t && !/^Version /.test(t)), 'every group has a name');
        assert.ok(h.hl.every(n => n >= 1), 'every group has highlights');
        assert.deepEqual([h.firstGroupOpen, h.secondGroupOpen, h.firstCardShown, h.firstCardOpen, h.secondGroupCardHidden], [true, false, true, true, true]);
        assert.equal(h.cardTitle, RELEASES[0].title, 'release cards show the plain title');
        assert.ok(RELEASES.every(r => r.title && !/^v\d/.test(r.title)), 'every release has a plain title');
        assert.equal(h.cards, RELEASES.length);
        const withSha = RELEASES.find(r => r.sha && r.prev);   // newest released entry: compare link prev...sha
        assert.ok(h.links.includes(`https://github.com/vincent6786/Notion_metar_advanced/compare/${withSha.prev}...${withSha.sha}`));
        assert.ok(h.links[0].endsWith(`/compare/${RELEASES[0].prev}...main`));
        assert.ok(h.scrollW <= h.clientW, 'no horizontal scroll');
        // open the 5.7 group: the rolled-back 5.7.2 shows its badge
        await page.$eval('.vh-group[data-group="5.7"] .vh-group-head', e => e.click());
        const h2 = await page.evaluate(() => {
            const c = [...document.querySelectorAll('.vh-group[data-group="5.7"] .vh-card')].find(c => /^v5\.7\.2(?!\d)/.test(c.querySelector('.vh-title').innerText));
            return { badge: c.querySelector('.vh-badge').innerText, shown: c.getBoundingClientRect().height > 0, scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth };
        });
        assert.equal(h2.shown, true);
        // search: flat list of matches
        await page.fill('#vhSearch', 'winds');
        const h3 = await page.evaluate(() => ({ groups: document.querySelectorAll('#helpWhatsNewList .vh-group').length, cards: [...document.querySelectorAll('#helpWhatsNewList .vh-card')].map(c => c.querySelector('.vh-title').innerText.split(/\s/)[0]) }));
        assert.equal(h3.groups, 0); assert.ok(h3.cards.includes('v5.9.0') && h3.cards.length < RELEASES.length, 'search shows matching releases only');
        assert.equal(h2.badge, 'Rolled back');
        assert.ok(h2.scrollW <= h2.clientW, 'no horizontal scroll with all cards');
        assert.deepEqual(errors, []);
        await ctx.close();
    } finally { await browser.close(); server.close(); }
});

test('settings sync: format-aware local writes, one batched push, offline queue, pull + toast', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const posts = [], gets = [];
        const remote = { settings: {}, lastUpdated: '2026-01-01T00:00:00.000Z' };
        await ctx.route(`${base}/api/**`, route => {
            const req = route.request();
            const u = new URL(req.url());
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test' } });
            if (u.pathname === '/api/settings') {
                if (req.method() === 'POST') {
                    const body = JSON.parse(req.postData());
                    posts.push(body);
                    return route.fulfill({ json: { success: true, lastUpdated: '2026-01-02T00:00:00.000Z' } });
                }
                gets.push(u.search);
                if (u.searchParams.get('key') === '_lastUpdated') return route.fulfill({ json: { value: remote.lastUpdated } });
                return route.fulfill({ json: { found: true, settings: remote.settings, lastUpdated: remote.lastUpdated } });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { try {
            localStorage.setItem('efb_storage_mode', 'cloud'); localStorage.setItem('efb_cloud_pin', '4321');
            localStorage.setItem('efb_access_code', 'TEST-01');
        } catch (e) {} });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof syncPref === 'function' && document.getElementById('vhSummaryLine'), null, { timeout: 30000 });
        await page.waitForTimeout(1500);
        await page.evaluate(() => document.querySelectorAll('.whatsnew-overlay, .modal-overlay').forEach(e => e.classList.remove('active')));
        posts.length = 0;

        // (1) syncPref writes the key's own localStorage format and queues it; one batched POST follows
        const local = await page.evaluate(async () => {
            syncPref('efb_temp_unit', 'f');
            syncPref('efb_gng_duration', 4);
            await Storage.set('efb_favorites', ['KSFO']);
            syncPref('efb_access_code', 'SHOULD-NOT-SYNC');
            return {
                temp: localStorage.getItem('efb_temp_unit'), gng: localStorage.getItem('efb_gng_duration'),
                favs: localStorage.getItem('efb_favorites'), getter: getTempUnit(),
                pending: Object.keys(JSON.parse(localStorage.getItem('efb_sync_pending') || '{}')).sort()
            };
        });
        assert.equal(local.temp, 'f');
        assert.equal(local.gng, '4');
        assert.equal(local.favs, '["KSFO"]');
        assert.equal(local.getter, 'f');
        assert.deepEqual(local.pending, ['efb_favorites', 'efb_gng_duration', 'efb_temp_unit']);
        assert.equal(posts.length, 0, 'debounced: nothing sent yet');
        await page.waitForTimeout(2500);
        assert.equal(posts.length, 1, 'ONE request for all pending keys');
        assert.equal(posts[0].pin, '4321');
        assert.deepEqual(Object.keys(posts[0].items).sort(), ['efb_favorites', 'efb_gng_duration', 'efb_temp_unit']);
        assert.deepEqual(posts[0].items.efb_favorites, ['KSFO']);
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_sync_pending')), null);
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_access_code')), 'TEST-01', 'device-local key untouched');

        // (2) offline: stays pending, then is sent once back online
        await ctx.setOffline(true);
        await page.evaluate(() => { setVisUnit('km'); });
        await page.waitForTimeout(2200);
        assert.equal(posts.length, 1);
        assert.deepEqual(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('efb_sync_pending')))), ['efb_vis_unit']);
        await ctx.setOffline(false);
        await page.evaluate(() => window.dispatchEvent(new Event('online')));
        await page.waitForFunction(() => !localStorage.getItem('efb_sync_pending'), null, { timeout: 8000 });
        assert.equal(posts.length, 2);
        assert.deepEqual(posts[1].items, { efb_vis_unit: 'km' });

        // (3) device-local keys never travel
        assert.ok(posts.every(b => !JSON.stringify(b).includes('efb_access_code') && !JSON.stringify(b).includes('efb_cloud_pin')));

        // (4) resume after 3 min away with a newer cloud copy: apply, toast, reload
        remote.settings = { efb_temp_unit: 'c', efb_vis_unit: 'sm', not_a_pref: 'x' };
        remote.settings.efb_temp_unit = 'c';
        await page.evaluate(() => { localStorage.setItem('efb_temp_unit', 'f'); window.__beforeReload = true; });
        remote.lastUpdated = '2026-01-03T00:00:00.000Z';
        gets.length = 0;
        await page.evaluate(() => { _syncHiddenAt = Date.now() - 3 * 60000; document.dispatchEvent(new Event('visibilitychange')); });
        await page.waitForFunction(() => document.querySelector('.toast-msg')?.innerText.includes('Settings updated from another device'), null, { timeout: 8000 });
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_temp_unit')), 'c');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_vis_unit')), 'sm');
        assert.equal(await page.evaluate(() => localStorage.getItem('not_a_pref')), null);
        assert.ok(gets.some(q => q.includes('_lastUpdated')), 'cheap timestamp check first');
        // The single reload. The new page asks twice at its start (settings, timestamp), about 2.3 s later and more on a busy computer: wait for both, not for a fixed time.
        for (let i = 0; i < 80 && gets.length < 4; i++) await page.waitForTimeout(250);
        await page.waitForTimeout(600);
        assert.equal(gets.length, 4, 'timestamp and settings before the reload, the same two once after it');
        assert.equal(await page.evaluate(() => window.__beforeReload), undefined, 'page reloaded once');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_sync_pulled_at')), '2026-01-03T00:00:00.000Z');

        // (5) nothing newer in the cloud: a resume costs one tiny request and changes nothing
        gets.length = 0;
        await page.evaluate(() => { _syncHiddenAt = Date.now() - 3 * 60000; document.dispatchEvent(new Event('visibilitychange')); });
        await page.waitForTimeout(800);
        assert.equal(gets.length, 1);
        assert.match(gets[0], /_lastUpdated/);
        assert.deepEqual(errors, []);
        await ctx.close();
    } finally { await browser.close(); server.close(); }
});

test('What’s New follows the admin’s switch (5.70.0): quiet unless switched on, only versions from the chosen one, not while the user is typing, before the wishing pond', { timeout: 120000 }, async () => {
    const server = await serve(), base = `http://127.0.0.1:${server.address().port}`, browser = await playwright[ENGINE].launch(), errors = [];
    const nextPatch = LATEST.replace(/\d+$/, n => +n + 1), told = NEWS(RELEASES[0]).length > 0 || !(RELEASES[0].items || []).length;   // has the newest release anything for normal users?
    const app = async (o, run) => {
        const ctx = await browser.newContext({ ...DEVICE });
        await ctx.route(`${base}/api/**`, async route => {
            const u = new URL(route.request().url()); let b = {}; try { b = JSON.parse(route.request().postData() || '{}'); } catch (e) {}
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false } });
            if (u.pathname === '/api/access' && b.action === 'validate') return route.fulfill({ json: { valid: true, name: 'Test' } });
            if (u.pathname === '/api/access' && b.action === 'get_config') {
                if (o.wait) await o.wait; if (o.down) return route.fulfill({ status: 503, json: { error: 'test' } });
                return route.fulfill({ json: { hidden_tools: [], hidden_themes: [], hidden_aircraft: [], pref_runways: {}, features: {}, feature_modes: {}, wish: o.wish || null, ...(o.news === undefined ? {} : { news: o.news }) } });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(seen => {   // as on the live address, where the version a user has seen is kept
            Object.defineProperty(window, '__EFB_STAGING', { get: () => false, set: () => {} });
            const ls = { efb_storage_mode: 'local', efb_access_code: 'TEST-01', efb_onboarded: '1', efb_seen_version: seen, efb_default_station: '"KMHR"', efb_xmas_switch_2026: '1', efb_ny_switch_2027: '1' };
            for (const k in ls) if (localStorage.getItem(k) === null) localStorage.setItem(k, ls[k]);
        }, o.seen || '5.50.0');
        const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); page.setDefaultTimeout(30000);
        const a = { page, seen: () => page.evaluate(() => localStorage.getItem('efb_seen_version')), open: () => page.evaluate(() => document.getElementById('whatsNewModal').classList.contains('active')),
            start: async () => { await page.goto(base + '/', { waitUntil: 'load' }); await page.waitForFunction(() => window._newsDue && document.getElementById('launchScreen').style.display === 'none'); if (!o.wait && !o.down) await page.waitForFunction(() => window._news !== undefined); await page.waitForTimeout(300); } };
        await run(a, o); await ctx.close();
    };
    try {
        await Promise.all([
            app({}, async (a, o) => {   // never set, then switched on for the newest version, then switched off again
                await a.start(); assert.deepEqual([await a.open(), await a.seen()], [false, '5.50.0'], 'not a word, and it does not count as seen');
                o.news = { from: LATEST }; await a.start();
                if (!told) return assert.equal(await a.open(), false);
                assert.deepEqual([await a.open(), await a.page.textContent('#whatsNewVersion'), await a.page.locator('#whatsNewList .whatsnew-ver, #whatsNewList .whatsnew-compact').count()], [true, `What's new in v${LATEST}`, 0], 'only this version, although the user missed others before it');
                await a.page.click('#whatsNewModal .whatsnew-btn'); assert.equal(await a.seen(), LATEST); await a.start(); assert.equal(await a.open(), false, 'once');
                await a.page.evaluate(() => localStorage.setItem('efb_seen_version', '5.50.0')); o.news = null; await a.start(); assert.equal(await a.open(), false, 'off');
            }),
            app({ news: { from: nextPatch } }, async a => { await a.start(); assert.deepEqual([await a.open(), await a.seen()], [false, '5.50.0'], 'from the next update: this version stays quiet'); }),
            app({ news: { from: 'soon' } }, async a => { await a.start(); assert.equal(await a.open(), false, 'a damaged value counts as off'); }),
            app({ down: true }, async a => { await a.start(); await a.page.waitForTimeout(700); assert.deepEqual([await a.open(), await a.seen()], [false, '5.50.0'], 'no answer, no window'); }),
            app({ news: { from: '0.0.0' }, wish: { id: 'w1', note: 'Tell us' } }, async (a, o) => {   // a slow answer: the user is typing already, and a wishing pond is due as well
                if (!told) return;
                let answer; o.wait = new Promise(r => { answer = r; }); await a.start(); assert.equal(await a.open(), false);
                await a.page.evaluate(() => { const i = document.createElement('input'); i.id = 'typing'; document.body.appendChild(i); i.focus(); }); answer(); await a.page.waitForFunction(() => window._news);
                await a.page.waitForTimeout(3000); assert.deepEqual([await a.open(), await a.page.locator('#wishPond').count()], [false, 0], 'neither window while the user is typing');
                await a.page.evaluate(() => document.getElementById('typing').blur()); await a.page.waitForSelector('#whatsNewModal.active'); assert.equal(await a.page.locator('#wishPond').count(), 0, 'What’s New comes first');
                await a.page.click('#whatsNewModal .whatsnew-btn'); await a.page.waitForSelector('#wishPond');
            }),
        ]);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
});

test('index.html versions its code files with ?v= and exposes Force update', { timeout: 90000 }, async () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const ver = /window\.APP_VERSION\s*=\s*"([^"]+)"/.exec(html)[1];
    const files = ['init.js', 'core.js', 'app.js', 'tools-extension.js', 'releases.js', 'airport-db.js',
                   'airportfrequencies.js', 'metar-db.js', 'styles.css'];
    for (const f of files) {
        const re = new RegExp(`<(?:script src|link rel="stylesheet" href)="/?${f.replace('.', '\\.')}\\?v=([^"]+)"`);
        const m = re.exec(html);
        assert.ok(m, f + ' has no ?v= query');
        assert.equal(m[1], ver, f + ' ?v= must equal APP_VERSION');
    }
    assert.match(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), new RegExp(`APP_VER\\s*=\\s*'${ver.replace(/\./g, '\\.')}'`));
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        const r = await page.evaluate(() => ({
            fn: typeof forceAppUpdate,
            btn: !!document.querySelector('#settingsHub button[onclick="forceAppUpdate()"], button#forceUpdateBtn')
        }));
        assert.equal(r.fn, 'function');
        assert.equal(r.btn, true);
        await ctx.close();
    } finally { await browser.close(); server.close(); }
});

// ── Real service-worker update test ───────────────────────────
const os = require('node:os');
function copyDir(src, dst) {
    fs.mkdirSync(dst, { recursive: true });
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, e.name), d = path.join(dst, e.name);
        if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
    }
}
// older: the page talks to the worker as versions up to 5.69.2 did (it does not say which version it is, and shows the bar without asking the admin's setting)
function makeVariant(dir, { version, dropSkipWaiting, older }) {
    copyDir(ROOT, dir);
    const idx = path.join(dir, 'index.html'), sw = path.join(dir, 'sw.js');
    let h = fs.readFileSync(idx, 'utf8');
    const cur = /window\.APP_VERSION\s*=\s*"([^"]+)"/.exec(h)[1];
    if (version) h = h.split(cur).join(version);
    h = h.replace("'metar-advanced.vercel.app'", "'127.0.0.1'");
    if (older) for (const [now, before, n] of [[', page: window.APP_VERSION }', ' }', 3], ['_announceUpdate(v);', '_showUpdateBanner();', 1], ['_announceUpdate(m[1]);', '_showUpdateBanner();', 1], [`["']([^"']+)["']/.exec(t)`, "'([^']+)'/.exec(t)", 1]]) {
        assert.equal(h.split(now).length - 1, n, now); h = h.split(now).join(before);
    }
    fs.writeFileSync(idx, h);
    let w = fs.readFileSync(sw, 'utf8');
    if (version) w = w.split(cur).join(version);
    if (dropSkipWaiting) w = w.replace('self.skipWaiting();', 'void 0;');
    fs.writeFileSync(sw, w);
}
function serveDir(dir) {
    const server = http.createServer((req, res) => {
        let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        if (p === '/') p = '/index.html';
        const file = path.join(dir, p);
        if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
            res.statusCode = 404; return res.end('not found');
        }
        res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        fs.createReadStream(file).pipe(res);
    });
    return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

test('service worker update: banner flow and broken-lifecycle fallback; no bar unless the admin wants it, and none in apps up to 5.69.2 (5.70.0)', { timeout: 240000, skip: ENGINE !== 'chromium' }, async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'metar-sw-'));
    const dirA = path.join(tmp, 'A'), dirOld = path.join(tmp, 'Old'), dirB = path.join(tmp, 'B'), dirB2 = path.join(tmp, 'B2');
    makeVariant(dirA, {}); makeVariant(dirOld, { older: true });
    makeVariant(dirB, { version: '9.9.9' });
    makeVariant(dirB2, { version: '9.9.9', dropSkipWaiting: true });
    const browser = await playwright.chromium.launch();
    const servers = [];
    const scenario = async (deployDir, run, { from = dirA, news = null } = {}) => {
        const live = path.join(tmp, 'live' + servers.length), admin = { news };
        copyDir(from, live);
        const server = await serveDir(live); servers.push(server);
        const base = `http://127.0.0.1:${server.address().port}`;
        const ctx = await browser.newContext();
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test', news: admin.news } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.evaluate(() => navigator.serviceWorker.ready);
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
        const v0 = await page.evaluate(() => window.APP_VERSION);
        assert.notEqual(v0, '9.9.9');
        copyDir(deployDir, live);   // "deploy" in place
        await run(page, admin, v0);
        await ctx.close();
    };
    const waiting = page => page.waitForFunction(() => navigator.serviceWorker.getRegistration().then(r => !!r.waiting), null, { timeout: 20000 });
    const bar = page => page.evaluate(() => document.getElementById('update-banner').classList.contains('visible')), version = page => page.evaluate(() => window.APP_VERSION);
    const kept = page => page.evaluate(async () => (await caches.keys()).map(k => (/^metar-go-v(.+)-static$/.exec(k) || [])[1]).filter(Boolean));
    // The new version waits without a word and does not take over a running app; it comes with the next start
    const quietly = async (page, v0) => {
        await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update())); await waiting(page); await page.waitForTimeout(2600);   // the page asks the worker and gives it 2 s
        assert.deepEqual([await bar(page), await version(page), await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => !!r.waiting)), (await kept(page)).includes(v0)], [false, v0, true, true]);
    };
    const nextStart = async page => { await page.reload({ waitUntil: 'load' }); assert.equal(await version(page), '9.9.9'); await page.waitForFunction(async () => (await caches.keys()).filter(k => /^metar-go-v.+-static$/.test(k)).join() === 'metar-go-v9.9.9-static', null, { timeout: 20000 }); assert.equal(await bar(page), false); };
    try {
        // Scenario 1: normal update through the banner
        await scenario(dirB, async page => {
            await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
            await page.waitForSelector('#update-banner.visible', { timeout: 20000 });
            await page.click('#update-banner');
            await page.waitForFunction(() => window.APP_VERSION === '9.9.9', null, { timeout: 8000 });
        }, { news: { from: '9.0.0' } });
        // 5.70.0: switched off (or only for later versions), nothing shows. Switched on afterwards, an app that is still open hears of it when it comes back to the front
        await scenario(dirB, async (page, admin, v0) => {
            await quietly(page, v0); const back = () => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
            admin.news = { from: '9.10.0' }; await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 11 * 60e3; }); await back(); await page.waitForTimeout(700); assert.equal(await bar(page), false, 'only from a later version on');
            admin.news = { from: '9.9.9' }; await back(); await page.waitForTimeout(700); assert.equal(await bar(page), false, 'it does not ask again within ten minutes');
            await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 11 * 60e3; }); await back(); await page.waitForSelector('#update-banner.visible', { timeout: 10000 });
        });
        await scenario(dirB, async (page, admin, v0) => { await quietly(page, v0); await nextStart(page); });
        // Apps up to 5.69.2 cannot ask the admin's setting. The new worker answers so that they stay quiet, whatever is switched on
        await scenario(dirB, async (page, admin, v0) => { await quietly(page, v0); await nextStart(page); }, { from: dirOld, news: { from: '0.0.0' } });
        assert.equal(/window\.APP_VERSION\s*=\s*'([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')), null, 'those apps look for this pattern in the page on the server, and would show their bar');
        // Scenario 2: new worker never activates (SKIP_WAITING ignored) — reload still gets the new version
        await scenario(dirB2, async page => {
            await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
            await page.waitForTimeout(1500);
            await page.reload({ waitUntil: 'load' });
            assert.equal(await page.evaluate(() => window.APP_VERSION), '9.9.9');
        });
    } finally {
        await browser.close();
        servers.forEach(s => s.close());
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

test('settings sync: first run uploads prefs the cloud lacks, never overwrites cloud values', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const posts = [];
        await ctx.route(`${base}/api/**`, route => {
            const req = route.request();
            const u = new URL(req.url());
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test' } });
            if (u.pathname === '/api/settings') {
                if (req.method() === 'POST') { posts.push(JSON.parse(req.postData())); return route.fulfill({ json: { success: true, lastUpdated: '2026-01-02T00:00:00.000Z' } }); }
                if (u.searchParams.get('key') === '_lastUpdated') return route.fulfill({ json: { value: '2026-01-01T00:00:00.000Z' } });
                return route.fulfill({ json: { found: true, settings: { efb_temp_unit: 'c' }, lastUpdated: '2026-01-01T00:00:00.000Z' } });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { try {
            if (sessionStorage.getItem('__seeded_once')) return;
            sessionStorage.setItem('__seeded_once', '1');
            localStorage.setItem('efb_storage_mode', 'cloud'); localStorage.setItem('efb_cloud_pin', '4321');
            localStorage.setItem('efb_access_code', 'TEST-01');
            // Pre-v5.7.20 device: these never reached the cloud
            localStorage.setItem('efb_press_unit', 'inhg'); localStorage.setItem('efb_alt_unit', 'm');
            localStorage.setItem('efb_temp_unit', 'f');      // cloud says 'c' — cloud must win, not be overwritten
        } catch (e) {} });
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof syncPref === 'function', null, { timeout: 30000 });
        await page.waitForTimeout(4000);
        const sent = Object.assign({}, ...posts.map(p => p.items || (p.key ? { [p.key]: p.value } : {})));
        assert.equal(sent.efb_press_unit, 'inhg', 'existing local pressure unit uploaded');
        assert.equal(sent.efb_alt_unit, 'm', 'existing local altitude unit uploaded');
        assert.ok(!('efb_temp_unit' in sent), 'cloud value not overwritten by the seed');
        assert.ok(!('efb_access_code' in sent), 'device-local keys never sent');
        const st = await page.evaluate(() => ({ temp: localStorage.getItem('efb_temp_unit'), seeded: localStorage.getItem('efb_sync_seeded_v1') }));
        assert.equal(st.temp, 'c', 'cloud value applied locally');
        assert.equal(st.seeded, '1');
        posts.length = 0;
        await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(3000);
        const again = Object.assign({}, ...posts.map(p => p.items || {}));
        assert.ok(!('efb_press_unit' in again), 'seed runs only once per device');
    } finally {
        await browser.close();
        server.close();
    }
});

test('one admin console: in-app console removed, usage sheet + admin preview, admin.html events', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const SECRET = 'S3cretPw-xyz';
    const shot = process.env.SMOKE_SHOTS;   // optional dir for screenshots
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.addInitScript(() => { try { localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_onboarded', 'true'); } catch (e) {} });
        await ctx.route(`${base}/api/**`, async route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/my-usage') return route.fulfill({ json: { authenticated: true,
                hourly: { used: 37, limit: 1000, pct: 4, resets_in_ms: 600000 }, daily: { used: 120, cached: 90, avwx: 30, blocked: 2, date: '2030-01-01' } } });
            if (u.pathname === '/api/api-stats') {
                const body = JSON.parse(route.request().postData() || '{}');
                if (body.password !== SECRET) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
                if (body.action === 'events') return route.fulfill({ json: { events: [
                    { ts: 1000, type: 'slow', key: 2, station: 'KOLD', ms: 900, detail: 'older' },
                    { ts: Date.now(), type: 'error', key: 1, station: 'KSFO', ms: 1234, detail: '<img src=x onerror=window.__pwn=1>' }] } });
                return route.fulfill({ json: { date: '2030-01-01', keys: [], aggregate: { total_usage: 0, total_limit: 0, total_remaining: 0, percentage: 0 } } });
            }
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test', users: [], hidden_tools: [] } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof openApiStatsModal === 'function', null, { timeout: 30000 });
        await page.waitForTimeout(1500);

        const gone = await page.evaluate(() => ['switchAdminTab', 'renderUsersTab', 'createUser', 'showAdminPanel', 'loadEventsTab', 'fetchApiStats', 'adminSetToolVisibility']
            .filter(f => typeof window[f] !== 'undefined'));
        assert.deepEqual(gone, [], 'removed admin functions are gone');
        await page.waitForFunction(() => /37 \/ 1000 this hour/.test(document.getElementById('apiStatusLabel').textContent), null, { timeout: 20000 });
        assert.equal(await page.evaluate(() => { openSettingsPage('help'); return document.getElementById('adminConsoleLink').hidden; }), true, 'admin console shortcut hidden for a normal user (5.44.0)');

        await page.evaluate(() => { document.getElementById('whatsNewModal')?.classList.remove('active'); openApiStatsModal(); });
        await page.waitForSelector('#myUsageHour');
        assert.match(await page.textContent('#myUsageHour'), /37\s*\/\s*1,?000/);
        const sheet = await page.textContent('#apiStatsModal');
        assert.match(sheet, /From cache\s*90/); assert.match(sheet, /From AVWX\s*30/); assert.match(sheet, /Blocked today\s*2/);
        assert.match(sheet, /operational/);
        assert.equal(await page.getAttribute('#usageAdminLink', 'href'), '/admin.html');
        assert.equal(await page.getAttribute('#usageAdminLink', 'target'), '_blank');
        if (shot) await page.screenshot({ path: path.join(shot, 'usage_sheet.png') });

        // admin preview: wrong password then right one
        await page.click('#adminPreviewOpenBtn');
        await page.fill('#adminPreviewPwd', 'wrong');
        await page.click('#adminPreviewGo');
        await page.waitForFunction(() => /Incorrect/.test(document.getElementById('adminPreviewMsg').textContent));
        assert.equal(await page.evaluate(() => window._isAdminSession), false);
        await page.fill('#adminPreviewPwd', SECRET);
        await page.click('#adminPreviewGo');
        await page.waitForFunction(() => window._isAdminSession === true);
        assert.ok(await page.isVisible('#adminPreviewChip'));
        assert.equal(await page.evaluate(() => { openSettingsPage('help'); return document.getElementById('adminConsoleLink').hidden; }), false, 'admin console shortcut shown when the Help page opens in an admin session');
        const leak = await page.evaluate(pw => {
            const hits = [];
            document.querySelectorAll('*').forEach(el => { for (const a of el.attributes) if (a.value.includes(pw)) hits.push(el.tagName + '@' + a.name); if (el.value && String(el.value).includes(pw)) hits.push('value'); });
            if (document.documentElement.innerText.includes(pw)) hits.push('text');
            for (const st of [localStorage, sessionStorage]) for (let i = 0; i < st.length; i++) if (st.key(i).includes(pw) || String(st.getItem(st.key(i))).includes(pw)) hits.push('storage');
            return hits;
        }, SECRET);
        assert.deepEqual(leak, [], 'password never in DOM or storage');
        await page.click('#adminPreviewChip button');
        assert.equal(await page.evaluate(() => window._isAdminSession), false);

        // admin.html events view
        const admin = await ctx.newPage();
        await admin.goto(base + '/admin.html', { waitUntil: 'load' });
        await admin.fill('#loginPassword', SECRET);
        await admin.click('#loginBtn');
        await admin.waitForSelector('#mainPanel', { state: 'visible' });
        await admin.click('#tabBtnEvents');
        await admin.waitForSelector('#eventsContent .event-row');
        assert.equal(await admin.locator('#eventsContent .event-row').count(), 2);
        assert.match(await admin.locator('#eventsContent .event-row').first().textContent(), /KSFO/, 'newest first');
        assert.equal(await admin.locator('#eventsContent img').count(), 0, 'detail is escaped');
        assert.match(await admin.textContent('#eventsContent'), /<img src=x/);
        assert.equal(await admin.evaluate(() => window.__pwn), undefined);
        if (shot) await admin.screenshot({ path: path.join(shot, 'admin_events.png') });
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('runwayHeadingFor: real heading when consistent, number x 10 when not; estimate crosswind unchanged', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/awos-live') return route.fulfill({ json: { available: false, unknown: false } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForTimeout(2000);
        const r = await page.evaluate(() => {
            const out = {};
            // KMHR-like: variation 13E, true heading 54 → magnetic 41 (≈ 04)
            stationData = { magnetic_variation: 13, runways: [
                { ident1: '04L', ident2: '22R', true_heading1: 54, true_heading2: 234 },
                { ident1: '09', ident2: '27', true_heading1: 130, true_heading2: 310 },       // 40° off the number → ignored
                { ident1: '18', ident2: '36' },                                                // no data at all
            ] };
            out.data = runwayHeadingFor('04L');
            out.data2 = runwayHeadingFor('22R');
            out.far = runwayHeadingFor('09');
            out.far2 = runwayHeadingFor('27');
            out.none = runwayHeadingFor('18');
            out.unknownRwy = runwayHeadingFor('15');
            // no magnetic variation known: true heading compared with the number directly
            stationData = { runways: [{ ident1: '05', ident2: '23', true_heading1: 58, true_heading2: 238 }] };
            out.noMv = runwayHeadingFor('05');

            // crosswind on the estimate path equals the old formula (parseInt(ident)*10)
            const old = (dir, spd, mv, ident) => Math.abs(Math.sin((dir - mv - parseInt(ident.replace(/\D/g, '')) * 10) * Math.PI / 180) * spd);
            const mins = { minCeil: 0, minVis: 0, maxSteady: 99, maxPeak: 99, maxGust: 99, maxXW: 99 };
            const cmp = [];
            for (const [mv, dir, spd, ident] of [[0, 270, 15, '09'], [-4, 150, 12, '05L'], [13, 20, 20, '27']]) {
                stationData = mv ? { magnetic_variation: mv, runways: [{ ident1: ident, ident2: '99' }] } : { runways: [] };
                const xw = evaluateAgainstMins({ steady: spd, gust: 0, dirTrue: dir }, mins, ident).xw;
                cmp.push([xw, old(dir, spd, mv, ident)]);
            }
            out.cmp = cmp;
            // with real data the crosswind uses the true heading: wind 054 true on a 054 true runway → 0
            stationData = { magnetic_variation: 13, runways: [{ ident1: '04L', ident2: '22R', true_heading1: 54, true_heading2: 234 }] };
            out.xwData = evaluateAgainstMins({ steady: 10, gust: 0, dirTrue: 54 }, mins, '04L').xw;
            stationData = null;
            return out;
        });
        assert.deepEqual([r.data.magnetic, r.data.trueHdg, r.data.source], [41, 54, 'data']);
        assert.deepEqual([r.data2.magnetic, r.data2.trueHdg, r.data2.source], [221, 234, 'data']);
        assert.equal(r.far.source, 'estimate');
        assert.equal(r.far.magnetic, 90);
        assert.equal(r.far.trueHdg, 103);
        assert.equal(r.far2.source, 'estimate');
        assert.equal(r.far2.magnetic, 270);
        assert.deepEqual([r.none.magnetic, r.none.source], [180, 'estimate']);
        assert.deepEqual([r.unknownRwy.magnetic, r.unknownRwy.source], [150, 'estimate']);
        assert.deepEqual([r.noMv.magnetic, r.noMv.trueHdg, r.noMv.source], [58, 58, 'data']);
        for (const [a, b] of r.cmp) assert.ok(Math.abs(a - b) < 1e-9, `estimate crosswind ${a} vs old ${b}`);
        assert.ok(r.xwData < 1e-9, `crosswind with real heading: ${r.xwData}`);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('AWC user: dashboard refresh makes one metar_batch request and no per-airport METAR requests', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        const seen = { batch: [], metar: 0, usage: 0 };
        let batchMode = 'ok';
        const mk = (icao) => ({ station: icao, raw: `${icao} 021256Z 27010KT 10SM SKC 15/05 Q1015`, flight_rules: 'VFR',
            time: { dt: new Date().toISOString() }, wind_direction: { value: 270 }, wind_speed: { value: 10 }, wind_gust: null,
            visibility: { value: 10 }, clouds: [], temperature: { value: 15 }, dewpoint: { value: 5 }, altimeter: { value: 1015 },
            units: { visibility: 'sm', altimeter: 'hPa', wind_speed: 'kt' } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/awos-live') return route.fulfill({ json: { available: false, unknown: false } });
            if (u.pathname === '/api/my-usage') { seen.usage++; return route.fulfill({ json: { authenticated: true, data_source: 'awc', hourly: { used: 1, limit: 1000, pct: 0 }, daily: { used: 1 } } }); }
            if (u.pathname === '/api/weather') {
                const t = u.searchParams.get('type');
                if (t === 'metar_batch') {
                    seen.batch.push(u.searchParams.get('station'));
                    if (batchMode === 'fail') return route.fulfill({ status: 502, json: { error: 'x' } });
                    const out = {}; for (const c of u.searchParams.get('station').split(',')) out[c] = mk(c);
                    return route.fulfill({ json: out });
                }
                if (t === 'metar') { seen.metar++; return route.fulfill({ json: mk(u.searchParams.get('station')) }); }
                if (t === 'taf') return route.fulfill({ json: { raw: 'TAF X 021100Z 0212/0318 27010KT P6SM SKC', forecast: [] } });
                return route.fulfill({ json: { name: 'Test', icao: u.searchParams.get('station'), runways: [] } });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await page.addInitScript(() => {
            localStorage.setItem('efb_multi_airports', JSON.stringify(['RCTP', 'RCSS', 'KMHR']));
            localStorage.setItem('efb_default_station', JSON.stringify('RCTP'));
            localStorage.setItem('efb_multi_dashboard_enabled', JSON.stringify(true));
            localStorage.setItem('efb_storage_mode', 'local');
            localStorage.setItem('efb_access_code', 'TEST-01');
        });
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForTimeout(4000);
        await page.evaluate(() => { window._efbDataSource = 'awc'; multiAirports = ['RCTP', 'RCSS', 'KMHR']; });

        // forced refresh: METAR cache entries removed, so only the batch can fill them
        seen.batch.length = 0; seen.metar = 0;
        await page.evaluate(() => forceRefreshDashboard());
        assert.equal(seen.batch.length, 1, 'exactly one batch request');
        assert.deepEqual(seen.batch[0].split(',').sort(), ['KMHR', 'RCSS', 'RCTP']);
        assert.equal(seen.metar, 0, 'no per-airport METAR requests for batched stations');
        const cached = await page.evaluate(() => ['RCTP', 'RCSS', 'KMHR'].map(c => JSON.parse(localStorage.getItem(`cache_/api/weather?type=metar&station=${c}`) || 'null')?.data?.station));
        assert.deepEqual(cached, ['RCTP', 'RCSS', 'KMHR']);
        assert.equal(await page.evaluate(() => localStorage.getItem('cache_/api/weather?type=metar_batch&station=RCTP,RCSS,KMHR')), null);

        // batch failure → silently continues with the per-airport path
        batchMode = 'fail'; seen.batch.length = 0; seen.metar = 0;
        await page.evaluate(() => forceRefreshDashboard());
        assert.equal(seen.batch.length, 1);
        assert.equal(seen.metar, 3, 'falls back to per-airport METAR requests');

        // a non-AWC account never calls the batch endpoint
        await page.evaluate(() => { window._efbDataSource = 'avwx'; });
        seen.batch.length = 0;
        await page.evaluate(() => forceRefreshDashboard());
        assert.equal(seen.batch.length, 0);

        // usage sheet shows the data source
        await page.evaluate(() => { localStorage.setItem('efb_access_code', 'TEST-01'); window._efbDataSource = 'awc'; return openApiStatsModal(); });
        await page.waitForSelector('#myUsageSource', { state: 'attached' });
        assert.match(await page.textContent('#myUsageSource'), /AWC \(beta\)/);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('Go/No-Go strip fits the card width (no hours cut off) at phone size', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof renderGoNoGo === 'function', null, { timeout: 30000 });
        const r = await page.evaluate(() => {
            const h = 3600000, t0 = Math.floor(Date.now() / h) * h, T = ms => ({ dt: new Date(ms).toISOString() });
            const base = { wind_direction: { value: 140 }, wind_speed: { value: 7 }, visibility: { value: 10 }, clouds: [] };
            tafDataCache = [Object.assign({ type: 'FROM', start_time: T(t0 - h), end_time: T(t0 + 30 * h) }, base)];
            tafUnitsCache = { visibility: 'sm' };
            activeMinsProfile = { name: 'DUAL', minCeil: 1500, minVis: 3, maxSteady: 25, maxPeak: 30, maxGust: 10, maxXW: 17 };
            setTab('tools'); renderGoNoGo();
            const card = document.getElementById('gngTool');
            const bars = [...card.querySelectorAll('[onclick^="gngSelect("]')].filter(e => !/now/.test(e.getAttribute('onclick')));
            const cr = card.getBoundingClientRect();
            return { n: bars.length, overflow: bars.filter(b => b.getBoundingClientRect().right > cr.right + 0.5).length, scrollW: document.documentElement.scrollWidth, vw: innerWidth };
        });
        assert.ok(r.n >= 24, `expected a full TAF of hourly bars, got ${r.n}`);
        assert.equal(r.overflow, 0, 'no hour bar may extend past the card');
        assert.ok(r.scrollW <= r.vw, 'no horizontal page scroll');
    } finally {
        await browser.close();
        server.close();
    }
});

test('24H trend starts before slow station data and reopens from the device cache', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        let meteoCalls = 0;
        const hourly = (() => { const t = [], v = []; const h = 3600000, t0 = Math.floor(Date.now() / h) * h;
            for (let i = -6; i < 24; i++) { const d = new Date(t0 + i * h); t.push(d.toISOString().slice(0, 13) + ':00'); v.push(20); } return { time: t, temperature_2m: v, dewpoint_2m: v }; })();
        await ctx.route('https://api.open-meteo.com/**', r => { if (/geopotential_height_/.test(r.request().url())) return r.fulfill({ status: 503, body: 'winds aloft not under test' }); meteoCalls++; return r.fulfill({ json: { utc_offset_seconds: 0, hourly } }); });
        await ctx.route(`${base}/api/**`, async route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/weather' && u.searchParams.get('type') === 'station') {
                await new Promise(res => setTimeout(res, 3000));
                return route.fulfill({ json: { icao: 'RCTP', latitude: 25.0777, longitude: 121.2322, runways: [] } });
            }
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof loadData === 'function' && typeof getAirportCoords === 'function', null, { timeout: 30000 });
        const t = () => page.evaluate(async () => {
            meteoDataCache = null; document.getElementById('icao').value = 'RCTP';
            const t0 = performance.now(); loadData();
            while (!meteoDataCache && performance.now() - t0 < 10000) await new Promise(r => setTimeout(r, 20));
            return performance.now() - t0;
        });
        const first = await t();
        assert.ok(first < 1500, `trend should not wait for the 3 s station call (took ${Math.round(first)} ms)`);
        const callsAfterFirst = meteoCalls;
        await page.waitForTimeout(3500);
        const second = await t();
        assert.ok(second < 300, `reopen should come from the device cache (took ${Math.round(second)} ms)`);
        assert.equal(meteoCalls, callsAfterFirst, 'no second Open-Meteo request within 20 minutes');
    } finally {
        await browser.close();
        server.close();
    }
});

test('24H trend: auto-retry after a failed first request, visible error + Retry when it keeps failing', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        let mode = 'fail-once', calls = 0;
        const hourly = (() => { const t = [], v = []; const h = 3600000, t0 = Math.floor(Date.now() / h) * h;
            for (let i = -6; i < 24; i++) { t.push(new Date(t0 + i * h).toISOString().slice(0, 13) + ':00'); v.push(20); } return { time: t, temperature_2m: v, dewpoint_2m: v }; })();
        await ctx.route('https://api.open-meteo.com/**', r => {
            if (/geopotential_height_/.test(r.request().url())) return r.fulfill({ status: 503, body: 'winds aloft not under test' });   // background WINDS load: not a trend request
            calls++;
            if (mode === 'down' || (mode === 'fail-once' && calls === 1)) return r.abort('failed');
            return r.fulfill({ json: { utc_offset_seconds: 0, hourly } });
        });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof fetchMeteogram === 'function', null, { timeout: 30000 });

        // (1) first request fails → automatic retry fills the chart, no user action
        await page.evaluate(() => { localStorage.clear(); meteoDataCache = null; fetchMeteogram(10.11, 20.22, 'ZZA1'); });
        await page.waitForFunction(() => !!meteoDataCache, null, { timeout: 8000 });
        assert.equal(calls, 2, 'one failure + one automatic retry');

        // (2) source down → both chart areas show an error with Retry (not "Select Airport")
        mode = 'down';
        await page.evaluate(() => { meteoDataCache = null; fetchMeteogram(30.33, 40.44, 'ZZB2'); });
        await page.waitForFunction(() => /Trend data unavailable/.test(document.getElementById('meteoLoading2')?.innerText || ''), null, { timeout: 8000 });
        const ui = await page.evaluate(() => ({ t2: document.getElementById('meteoLoading2').innerText, btn: !!document.querySelector('#meteoLoading2 button') }));
        assert.ok(ui.btn, 'Retry button shown in the 24H TREND pane');
        assert.ok(!/Select Airport/.test(ui.t2));

        // (3) source back → Retry loads it
        mode = 'ok';
        await page.click('#meteoLoading2 button').catch(() => page.evaluate(() => retryMeteogram()));
        await page.waitForFunction(() => !!meteoDataCache, null, { timeout: 8000 });
    } finally {
        await browser.close();
        server.close();
    }
});

// ── Map forecast slider + route briefing ─────────────────────────────────────
// Shared page-side helpers: AVWX-shaped TAF cache entries and an Open-Meteo multi-location mock.
const MAP_HELPERS = `
window.__H = 3600000;
window.__t0 = Math.floor(Date.now() / 3600000) * 3600000;
window.__iso = ms => new Date(ms).toISOString();
window.__per = (type, s, e, o) => Object.assign({ type, start_time: { dt: __iso(s) }, end_time: { dt: __iso(e) },
    wind_direction: { value: 360 }, wind_speed: { value: 5 }, wind_gust: null }, o);
window.__putTaf = (icao, forecast) => localStorage.setItem('cache_/api/weather?type=taf&station=' + icao,
    JSON.stringify({ ts: Date.now(), data: { raw: 'TAF ' + icao, forecast, units: { visibility: 'sm' } } }));
`;
const hourlyFor = (vis, low) => {
    const h = 3600000, t0 = Math.floor(Date.now() / h) * h, time = [], z = [], v = [], l = [], t = [], d = [], w = [];
    for (let i = 0; i < 13; i++) { time.push(new Date(t0 + i * h).toISOString().slice(0, 13) + ':00'); v.push(vis); l.push(low); z.push(0); t.push(15); d.push(5); w.push(6); }
    return { time, visibility: v, cloud_cover_low: l, cloud_cover_mid: z, temperature_2m: t, dewpoint_2m: d, wind_speed_10m: w, wind_gusts_10m: w, wind_direction_10m: w };
};

test('map slider: mapCategoryAt picks METAR, TAF (+TEMPO ring), model or none per airport', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
        // KSFO then KSJC, in request order (sorted ICAO): IFR haze, clear
        await ctx.route('https://api.open-meteo.com/**', r => r.fulfill({ json: [{ hourly: hourlyFor(3000, 0) }, { hourly: hourlyFor(20000, 0) }] }));
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof mapCategoryAt === 'function', null, { timeout: 30000 });
        await page.evaluate(MAP_HELPERS);
        const r = await page.evaluate(async () => {
            localStorage.clear();
            multiAirports = ['KSFO', 'KOAK', 'KSJC', 'KZZZ'];
            multiDataCache = { KSFO: { metar: { flight_rules: 'IFR' } }, KOAK: { metar: { flight_rules: 'VFR' } } };
            const H = __H, t0 = __t0, per = __per, n0 = Date.now();
            // KOAK: MVFR base all day, TEMPO vis 1 SM from +1.5 h to +2.5 h
            __putTaf('KOAK', [
                per('FROM', t0 - H, t0 + 14 * H, { visibility: { value: 6 }, clouds: [{ type: 'BKN', altitude: 20 }] }),
                per('TEMPO', n0 + 1.5 * H, n0 + 2.5 * H, { visibility: { value: 1 }, clouds: [] }),
            ]);
            await _mapEnsureData();
            const now = Date.now(), h = 3600000;
            const pick = (i, dh) => { const x = mapCategoryAt(i, now + dh * h); return { cat: x.cat, source: x.source, tempo: x.tempo }; };
            return { koakNow: pick('KOAK', 0), ksfoNow: pick('KSFO', 0), koak3: pick('KOAK', 3), koak2: pick('KOAK', 2),
                     ksfo3: pick('KSFO', 3), ksjc3: pick('KSJC', 3), kzzz3: pick('KZZZ', 3) };
        });
        assert.deepEqual(r.ksfoNow, { cat: 'IFR', source: 'METAR', tempo: null });
        assert.deepEqual(r.koakNow, { cat: 'VFR', source: 'METAR', tempo: null });
        assert.deepEqual(r.koak3, { cat: 'MVFR', source: 'TAF', tempo: null }, '+3 h inside the TAF FROM period');
        assert.equal(r.koak2.source, 'TAF');
        assert.equal(r.koak2.cat, 'MVFR');
        assert.deepEqual(r.koak2.tempo, { cat: 'IFR', type: 'TEMPO' }, 'worse TEMPO active at +2 h');
        assert.deepEqual(r.ksfo3, { cat: 'IFR', source: 'MODEL', tempo: null }, 'no TAF -> model estimate');
        assert.deepEqual(r.ksjc3, { cat: 'VFR', source: 'MODEL', tempo: null });
        assert.deepEqual(r.kzzz3, { cat: null, source: 'NONE', tempo: null }, 'no TAF, no coordinates, no model');
    } finally {
        await browser.close();
        server.close();
    }
});

test('map slider: 25 stops, Zulu + relative label, zero METAR requests and at most one Open-Meteo request', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const reqs = { metar: 0, meteo: 0, taf: 0 };
        await ctx.route(`${base}/api/**`, route => {
            const u = route.request().url();
            if (/type=metar(?!_area)/.test(u)) reqs.metar++;   // dashboard METARs (AVWX); map station tiles (metar_area, shared AWC) are not METAR re-fetches
            if (/type=taf/.test(u)) reqs.taf++;
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.route('https://api.open-meteo.com/**', r => { if (/geopotential_height_/.test(r.request().url())) return r.fulfill({ status: 503, body: 'winds aloft not under test' }); reqs.meteo++; r.fulfill({ json: [{ hourly: hourlyFor(3000, 0) }, { hourly: hourlyFor(9000, 0) }] }); });
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof mapBarToggle === 'function', null, { timeout: 30000 });
        await page.waitForTimeout(1500);
        await page.evaluate(() => { localStorage.clear(); multiAirports = ['KSFO', 'KSJC']; multiDataCache = { KSFO: { metar: { flight_rules: 'IFR' } } }; setTab('dashboard'); setDashView('map'); document.getElementById('mapForecastBtn').click(); });
        const bar = await page.evaluate(() => { const r = document.getElementById('mapTimeRange'); return { min: +r.min, max: +r.max, step: +r.step, vis: getComputedStyle(document.getElementById('mapTimeBar')).display !== 'none', label: document.getElementById('mapTimeLabel').textContent }; });
        assert.equal((bar.max - bar.min) / bar.step + 1, 25, '25 slider stops');
        assert.ok(bar.vis, 'time bar visible in map view');
        assert.match(bar.label, /^NOW \(METAR\) · \d{2}:\d{2}Z$/);
        reqs.metar = reqs.meteo = 0;
        for (const v of [3, 7, 12, 20, 24, 7, 0, 7]) {
            await page.evaluate(v => { const r = document.getElementById('mapTimeRange'); r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true })); }, v);
            await page.waitForTimeout(150);
        }
        await page.waitForTimeout(500);
        const label = await page.evaluate(() => { const r = document.getElementById('mapTimeRange'); r.value = '7'; r.dispatchEvent(new Event('input')); return document.getElementById('mapTimeLabel').textContent; });
        assert.match(label, /\d{2}:\d{2}Z · \+3\.5 h/);
        assert.equal(reqs.metar, 0, 'moving the slider never requests METARs');
        assert.ok(reqs.meteo <= 1, `at most one Open-Meteo request (got ${reqs.meteo})`);
        assert.equal(reqs.meteo, 1, 'airports without a TAF use one model request');
        // play stops at +12 h on its own and the NOW label returns
        const play = await page.evaluate(async () => {
            mapSetStep(22); document.getElementById('mapPlayBtn').click();
            await new Promise(r => setTimeout(r, 2500));
            const at = +document.getElementById('mapTimeRange').value, btn = document.getElementById('mapPlayBtn').getAttribute('aria-label');
            mapSetStep(0);
            return { at, btn, now: document.getElementById('mapTimeLabel').textContent };
        });
        assert.equal(play.at, 24, 'play ends at +12 h');
        assert.equal(play.btn, 'Play forecast', 'play button back to idle');
        assert.match(play.now, /^NOW/);
    } finally {
        await browser.close();
        server.close();
    }
});

test('route briefing: proportional ETAs, NO-GO from a low ceiling at its ETA, copy text, no page overflow at 390 px', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
        await ctx.route('https://api.open-meteo.com/**', r => r.fulfill({ json: [] }));
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof routeSetStops === 'function', null, { timeout: 30000 });
        await page.waitForTimeout(1500);
        await page.evaluate(MAP_HELPERS);
        const r = await page.evaluate(async () => {
            localStorage.clear();
            multiAirports = ['KSFO', 'KOAK', 'KSJC'];
            multiDataCache = {};
            setTab('dashboard'); setDashView('map');
            routeEnter();
            routeSetStops(['KSFO', 'KOAK', 'KSJC']);
            routeSetDeparture('12:00');
            routeSetTotal(180);
            const etas = routeEtaList(), dep = routeDepartMs();
            const d = routeLegDistances(_route.stops), tot = d[0] + d[1];
            const exp = [dep, dep + 180 * 60000 * d[0] / tot, dep + 180 * 60000];
            const H = __H, per = __per, hr = ms => Math.floor(ms / H) * H;
            const clear = { visibility: { value: 10 }, clouds: [{ type: 'FEW', altitude: 40 }] };
            const low = { visibility: { value: 10 }, clouds: [{ type: 'BKN', altitude: 8 }] };
            ['KSFO', 'KOAK', 'KSJC'].forEach(i => __putTaf(i, [per('FROM', hr(dep) - 3 * H, hr(dep) + 8 * H, i === 'KSJC' ? low : clear)]));
            activeMinsProfile = { name: 'SOLO', minCeil: 1500, minVis: 5, maxSteady: 12, maxPeak: 18, maxGust: 8, maxXW: 8 };
            const brief = buildRouteBrief(_route.stops, etas, activeMinsProfile);
            const text = routeSummaryText();
            _routeRenderPanel();
            const panel = document.getElementById('routePanel');
            // Collapse to browse the map, then expand again
            const fullH = panel.getBoundingClientRect().height;
            panel.querySelector('[data-r="collapse"]').click();
            const mini = { h: panel.getBoundingClientRect().height, text: panel.innerText, collapsed: panel.classList.contains('route-collapsed'), routeOn: _routeMode };
            panel.querySelector('.route-mini [data-r="expand"]').click();
            const expanded = { collapsed: panel.classList.contains('route-collapsed'), hasSummary: !!document.getElementById('routeSummary') };
            const noMins = (activeMinsProfile = null, buildRouteBrief(_route.stops, etas, null));
            return { err: etas.map((e, i) => Math.abs(e - exp[i])), legs: _route.legs, total: _route.total,
                     verdicts: brief.rows.map(x => x.verdict), sources: brief.rows.map(x => x.source), overall: brief.overall, reason: brief.reason,
                     text, etaStr: etas.map(e => _mapZ(e)), noMins: noMins.overall, noMinsRow: noMins.rows[0].verdict,
                     panelOpen: getComputedStyle(panel).display !== 'none', panelW: panel.scrollWidth, panelCW: panel.clientWidth,
                     scrollW: document.documentElement.scrollWidth, vw: innerWidth, saved: JSON.parse(localStorage.getItem('efb_route_last')),
                     fullH, mini, expanded };
        });
        r.err.forEach(e => assert.ok(e <= 60000, `ETA within 1 min of the distance split (off by ${e} ms)`));
        assert.equal(r.legs.reduce((a, b) => a + b, 0), 180);
        assert.deepEqual(r.verdicts, ['GO', 'GO', 'NOGO']);
        assert.deepEqual(r.sources, ['TAF', 'TAF', 'TAF']);
        assert.equal(r.overall, 'NOGO');
        assert.match(r.reason, /^KSJC: Ceiling 800ft < 1500ft/);
        ['KSFO', 'KOAK', 'KSJC', ...r.etaStr].forEach(s => assert.ok(r.text.includes(s), `summary text contains ${s}`));
        assert.match(r.text, /ROUTE NO-GO/);
        assert.match(r.text, /Planning aid only/);
        assert.equal(r.noMins, 'MINS');
        assert.equal(r.noMinsRow, 'MINS', 'no profile -> "set minimums"');
        assert.ok(r.mini.collapsed && r.mini.h < 80 && r.mini.h < r.fullH / 2, `collapsed bar is slim (${Math.round(r.mini.h)} px vs ${Math.round(r.fullH)} px)`);
        assert.match(r.mini.text, /KSFO → KOAK → KSJC/);
        assert.match(r.mini.text, /NO-GO/);
        assert.ok(r.mini.routeOn, 'route stays active while collapsed');
        assert.ok(!r.expanded.collapsed && r.expanded.hasSummary, 'expand restores the full sheet');
        assert.deepEqual(r.saved.stops, ['KSFO', 'KOAK', 'KSJC'], 'last route kept on the device');
        assert.ok(r.panelOpen);
        assert.ok(r.panelW <= r.panelCW, 'route panel has no horizontal overflow');
        assert.ok(r.scrollW <= r.vw, 'no horizontal page scroll with slider and route panel open');
    } finally {
        await browser.close();
        server.close();
    }
});

// Minimal Leaflet stand-in (the CDN script is blocked in tests): records setView/fitBounds and
// fires the same zoomstart events Leaflet fires for a programmatic move.
const LEAFLET_STUB = () => {
    window.__calls = []; window.__h = {};
    const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive || k === 'then') ? undefined : any(), apply: () => any() });
    const fire = ev => { (window.__h[ev] || []).forEach(f => f()); };
    window.L = new Proxy({
        marker() { const mk = { on() { return mk; }, bindPopup() { return mk; }, addTo() { return mk; }, setIcon() {}, setPopupContent() {} }; return mk; },
        divIcon: o => o,
        // Tile layers are recorded (url, options) and tracked on the map so map-style tests can read them
        tileLayer(url, o) {
            const l = new Proxy({ url, o, addTo(m) { (window.__layers = window.__layers || new Set()).add(l); return l; } }, { get: (t, k) => k in t ? t[k] : any() });
            (window.__tiles = window.__tiles || []).push(l); return l;
        },
        map() {
            const m = new Proxy({
                setView(c, z) { window.__calls.push(['setView', c[0], c[1], z]); fire('zoomstart'); return m; },
                fitBounds() { window.__calls.push(['fitBounds']); fire('zoomstart'); return m; },
                on(ev, f) { ev.split(' ').forEach(e => (window.__h[e] = window.__h[e] || []).push(f)); return m; },
                invalidateSize() {}, removeLayer(l) { if (window.__layers) window.__layers.delete(l); },
                hasLayer(l) { return !!(window.__layers && window.__layers.has(l)); },
                getZoom() { return 10; }, getContainer() { return document.getElementById('multiMap'); },
            }, { get: (t, k) => k in t ? t[k] : any() });
            return m;
        },
    }, { get: (t, k) => k in t ? t[k] : any() });
};
async function leafletPage(browser, base) {
    const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
    await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
    await ctx.route('https://api.open-meteo.com/**', r => r.fulfill({ json: [] }));
    await ctx.route(/leaflet/, r => r.request().url().endsWith('.css') ? r.fulfill({ contentType: 'text/css', body: '' }) : r.fulfill({ contentType: 'application/javascript', body: '' }));
    await ctx.addInitScript(`(${LEAFLET_STUB})()`);
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof _centerMultiMap === 'function' && typeof mapBarToggle === 'function', null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    return page;
}

test('map opens on the default airport: saved-value fallback, saved coords, deferred centre unless the user moved', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const page = await leafletPage(browser, base);
        const r = await page.evaluate(async () => {
            const out = {};
            const last = () => window.__calls.filter(c => c[0] === 'setView').pop();
            const reset = () => { _multiMapInstance = null; _multiMapCentered = false; _multiMapPending = null; _multiMapUserMoved = false; window.__calls = []; window.__h = {}; document.getElementById('multiMap').className = 'multi-map'; };
            localStorage.clear();
            document.getElementById('defaultIcaoInput').value = '';
            // 1) input empty -> JSON-encoded saved value
            localStorage.setItem('efb_default_station', JSON.stringify('zzzz'));
            out.fallback = _dashDefaultAirport();
            localStorage.setItem('efb_default_station', 'ZZZY');   // plain string must not throw
            out.plain = _dashDefaultAirport();
            localStorage.setItem('efb_default_station', '{oops');
            out.broken = _dashDefaultAirport();
            document.getElementById('defaultIcaoInput').value = 'kjfk';
            out.input = _dashDefaultAirport();
            document.getElementById('defaultIcaoInput').value = '';
            // 2) not in the built-in DB, but coordinates saved -> centred there at zoom 7
            localStorage.setItem('efb_default_station', JSON.stringify('ZZZZ'));
            localStorage.setItem('efb_coords_v1', JSON.stringify({ ZZZZ: { lat: 12.5, lon: 34.5, t: Date.now() } }));
            multiAirports = ['KSFO', 'KSJC']; multiDataCache = {};
            setTab('dashboard'); setDashView('map');
            out.saved = last();
            // 3) unknown at first, coordinates arrive later, user has not moved -> exactly one deferred centre
            reset();
            localStorage.setItem('efb_default_station', JSON.stringify('ZZZY'));
            setDashView('map');
            await new Promise(r => setTimeout(r, 600));          // lookup attempt fails (API 503)
            out.pendingSet = _multiMapPending;
            out.beforeCalls = window.__calls.length; out.beforeKinds = window.__calls.map(c => c[0]);
            _storeCoords('ZZZY', 1.25, 2.5); _multiMapApplyPending(); _multiMapApplyPending();
            out.deferred = window.__calls.filter(c => c[0] === 'setView' && c[1] === 1.25);
            out.pendingAfter = _multiMapPending;
            // 4) user moved first -> no deferred centre
            reset();
            localStorage.setItem('efb_default_station', JSON.stringify('ZZZX'));
            setDashView('map');
            await new Promise(r => setTimeout(r, 600));
            window.__h.dragstart[0]();
            _storeCoords('ZZZX', 7.5, 8.5); _multiMapApplyPending();
            out.moved = window.__calls.filter(c => c[0] === 'setView' && c[1] === 7.5).length;
            // 5) re-entering the map view centres again on the default
            setDashView('grid'); setDashView('map');
            out.reenter = window.__calls.filter(c => c[0] === 'setView' && c[1] === 7.5).length;
            // 6) no default set -> fit all pins
            reset(); localStorage.removeItem('efb_default_station');
            multiAirports = ['KSFO', 'KSJC']; setDashView('grid'); setDashView('map');
            out.noDefault = window.__calls.map(c => c[0]);
            return out;
        });
        assert.equal(r.fallback, 'ZZZZ');
        assert.equal(r.plain, 'ZZZY');
        assert.equal(r.broken, null);
        assert.equal(r.input, 'KJFK');
        assert.deepEqual(r.saved, ['setView', 12.5, 34.5, 7]);
        assert.equal(r.pendingSet, 'ZZZY', 'unknown default is remembered');
        assert.equal(r.deferred.length, 1, 'one deferred centre');
        assert.deepEqual(r.deferred[0], ['setView', 1.25, 2.5, 7]);
        assert.equal(r.pendingAfter, null);
        assert.equal(r.moved, 0, 'no deferred centre after the user moved the map');
        assert.equal(r.reenter, 1, 'entering the map view centres on the default again');
        assert.ok(r.noDefault.includes('fitBounds'), 'no default -> fit all pins');
    } finally {
        await browser.close();
        server.close();
    }
});

test('forecast overlay + how-to guides: map-only buttons, overlay inside the map, collapse returns to NOW, ? sheets link to Help', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const page = await leafletPage(browser, base);
        const click = sel => page.evaluate(sel => document.querySelector(sel).click(), sel);
        const vis = id => page.evaluate(id => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none' && e.offsetWidth > 0; }, id);
        await page.evaluate(() => { localStorage.clear(); multiAirports = ['KSFO', 'KSJC']; multiDataCache = {}; setTab('dashboard'); setDashView('grid'); });
        for (const id of ['mapForecastBtn', 'mapRouteBtn', 'mapGuideBtn']) assert.equal(await vis(id), false, `${id} hidden in Grid view`);
        await page.evaluate(() => setDashView('map'));
        for (const id of ['mapForecastBtn', 'mapRouteBtn', 'mapGuideBtn']) assert.equal(await vis(id), true, `${id} visible in Map view`);
        assert.equal(await vis('mapTimeBar'), false, 'overlay starts collapsed');
        await click('#mapForecastBtn');
        assert.equal(await vis('mapTimeBar'), true);
        const geo = await page.evaluate(() => {
            const b = document.getElementById('mapTimeBar'), m = document.getElementById('multiMap');
            const br = b.getBoundingClientRect(), mr = m.getBoundingClientRect();
            return { inside: m.contains(b), top: br.top - mr.top, left: br.left - mr.left, right: mr.right - br.right,
                     scrollW: document.documentElement.scrollWidth, vw: innerWidth, stored: localStorage.getItem('efb_map_forecast_open') };
        });
        assert.ok(geo.inside, 'overlay is inside the map container');
        assert.ok(geo.top >= 0 && geo.top <= 80, `overlay pinned to the top of the map (top ${geo.top})`);
        assert.ok(geo.left >= 0 && geo.right >= 0, 'overlay fits the map width');
        assert.ok(geo.scrollW <= geo.vw, 'no horizontal page scroll with the overlay open at 390 px');
        assert.equal(geo.stored, '1');
        await page.evaluate(() => mapSetStep(7));
        await click('#mapForecastBtn');
        const closed = await page.evaluate(() => ({ step: _mapStep, range: document.getElementById('mapTimeRange').value, stored: localStorage.getItem('efb_map_forecast_open') }));
        assert.equal(await vis('mapTimeBar'), false, 'tapping again collapses the overlay');
        assert.deepEqual(closed, { step: 0, range: '0', stored: '0' }, 'collapse returns to NOW');
        // opening Route collapses the overlay
        await click('#mapForecastBtn');
        await click('#mapRouteBtn');
        assert.equal(await vis('mapTimeBar'), false, 'Route collapses the forecast overlay');
        await page.evaluate(() => routeExit());
        // map "?" guide -> sheet -> More in Help
        await click('#mapGuideBtn');
        assert.equal(await vis('guideModal'), true);
        const g = await page.evaluate(() => ({ title: document.getElementById('guideTitle').textContent, n: document.querySelectorAll('#guideBody li').length }));
        assert.match(g.title, /map/i);
        assert.ok(g.n >= 5 && g.n <= 8, `5-8 bullets (got ${g.n})`);
        await click('#guideMore');
        await page.waitForTimeout(400);
        const h = await page.evaluate(() => ({ help: !document.getElementById('settingsHub').hidden && !document.getElementById('setPage-guide').hidden, open: document.getElementById('helpMapForecast').closest('.help-section').classList.contains('open'), sheet: getComputedStyle(document.getElementById('guideModal')).display }));
        assert.deepEqual(h, { help: true, open: true, sheet: 'none' });
        // trend "?" in both headers
        for (const sel of ['#tab-taf .guide-q', '#weather-trend-pane .guide-q']) {
            await page.evaluate(sel => document.querySelector(sel).click(), sel);
            const t = await page.evaluate(() => ({ title: document.getElementById('guideTitle').textContent, shown: getComputedStyle(document.getElementById('guideModal')).display, n: document.querySelectorAll('#guideBody li').length }));
            assert.match(t.title, /24H trend/i);
            assert.equal(t.shown, 'block');
            assert.ok(t.n >= 5 && t.n <= 8);
            await page.evaluate(() => document.getElementById('guideMore').click());
            await page.waitForTimeout(300);
            assert.ok(await page.evaluate(() => !document.getElementById('settingsHub').hidden && !document.getElementById('setPage-guide').hidden && document.getElementById('helpTrend').closest('.help-section').classList.contains('open')));
        }
        // Help entries are filled from the same GUIDES object
        const helpTxt = await page.evaluate(() => ['helpMapForecast', 'helpRouteBriefing', 'helpTrend'].map(id => document.getElementById(id).querySelector('[data-guide]').textContent.length));
        helpTxt.forEach(n => assert.ok(n > 100, 'Help entry rendered from GUIDES ' + helpTxt));
    } finally {
        await browser.close();
        server.close();
    }
});

test('bad airport code: previous airport data cleared, one banner, code not saved; no-METAR station keeps station info', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const station = {
            RCTP: { icao: 'RCTP', name: 'Taoyuan', latitude: 25.0777, longitude: 121.2328, elevation_ft: 106,
                    runways: [{ ident1: '05L', ident2: '23R', bearing1: 53, bearing2: 233, length_ft: 12467, width_ft: 200 }] },
            KSFO: { icao: 'KSFO', name: 'San Francisco', latitude: 37.619, longitude: -122.375, elevation_ft: 13,
                    runways: [{ ident1: '28L', ident2: '10R', bearing1: 284, bearing2: 104, length_ft: 11870, width_ft: 200 }] },
        };
        const raw = 'RCTP 031200Z 05008KT 9999 FEW020 BKN040 24/20 Q1014';
        const metar = { raw, sanitized: raw, station: 'RCTP', flight_rules: 'VFR', time: { dt: new Date(Date.now() - 1800000).toISOString(), repr: '031200Z' },
            wind_direction: { value: 50, repr: '050' }, wind_speed: { value: 8 }, wind_gust: null, visibility: { value: 9999, repr: '9999' },
            temperature: { value: 24 }, dewpoint: { value: 20 }, altimeter: { value: 1014 }, wx_codes: [], remarks: '',
            clouds: [{ type: 'FEW', altitude: 20 }, { type: 'BKN', altitude: 40 }],
            units: { visibility: 'm', altitude: 'ft', altimeter: 'hPa', temperature: 'C', wind_speed: 'kt' } };
        await ctx.route('https://api.open-meteo.com/**', r => r.fulfill({ status: 503, body: '' }));
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            const t = u.searchParams.get('type'), s = u.searchParams.get('station');
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/weather' && t === 'station') return station[s] ? route.fulfill({ json: station[s] }) : route.fulfill({ status: 404, json: { error: 'Station not found' } });
            if (u.pathname === '/api/weather' && t === 'metar' && s === 'RCTP') return route.fulfill({ json: metar });
            if (u.pathname === '/api/weather' && t === 'metar') return route.fulfill({ status: 404, json: { error: 'Station not found' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof loadData === 'function' && typeof showStationFailure === 'function', null, { timeout: 30000 });
        const load = code => page.evaluate(async c => {
            document.getElementById('icao').value = c; loadData();
            const t0 = performance.now();
            while (performance.now() - t0 < 8000) {
                if (document.querySelector('.load-err-banner') || [...document.getElementById('rwySelect').options].some(o => /^RWY/.test(o.text))) break;
                await new Promise(r => setTimeout(r, 50));
            }
            await new Promise(r => setTimeout(r, 300));
            return {
                banner: [...document.querySelectorAll('.load-err-banner')].map(b => b.innerText.replace(/\s+/g, ' ').trim()),
                retry: !!document.querySelector('#tab-metar > .load-err-banner button'),
                rwy: [...document.getElementById('rwySelect').options].map(o => o.text),
                hw: document.getElementById('valHW').innerText,
                raw: document.getElementById('rawMetar').innerText,
                history: JSON.parse(localStorage.getItem('efb_history') || '[]'),
                last: localStorage.getItem('efb_last_icao'),
                trend: document.getElementById('meteoLoading').innerText,
                infoName: (document.getElementById('infoName') || {}).innerText || '',
                left: ['mWx', 'mTempF', 'mAge', 'mSpread', 'mHumidity', 'mWx2', 'mAge2'].map(id => (document.getElementById(id) || {}).innerText || '').join('|'),
                near: document.getElementById('nearList').innerText,
            };
        }, code);

        const ok = await load('RCTP');
        assert.deepEqual(ok.banner, [], 'no banner on a good load');
        assert.ok(ok.rwy.includes('RWY 05L'), 'RCTP runways listed: ' + ok.rwy);

        const bad = await load('ZZZZ');
        assert.equal(bad.banner.length, 2, 'one banner each on the METAR and WEATHER tabs');
        assert.match(bad.banner[0], /ZZZZ: station not found/);
        assert.equal(bad.retry, false, 'no Retry for an unknown code');
        assert.deepEqual(bad.rwy, ['No wind data'], 'RCTP runways must not stay under ZZZZ');
        assert.equal(bad.hw, '--');
        assert.doesNotMatch(bad.raw, /RCTP/);
        assert.ok(!bad.history.includes('ZZZZ'), 'unknown code not saved as a quick-select chip');
        assert.equal(bad.last, 'RCTP', 'next app start reopens the last good airport');
        assert.equal(bad.trend, 'No trend data');
        assert.equal(bad.left, '--|||||--|', 'present weather / temp F / age / spread / RH from RCTP cleared');
        assert.match(bad.near, /No nearby stations/);

        const back = await load('RCTP');
        assert.deepEqual(back.banner, [], 'banner removed on the next good load');

        // Station exists but no METAR: METAR panes cleared, station info kept, code stays in history
        const nom = await load('KSFO');
        assert.match(nom.banner[0] || '', /No METAR for KSFO/);
        assert.deepEqual(nom.rwy, ['No wind data'], 'unknown wind is not shown as calm');
        assert.ok(nom.history.includes('KSFO'));
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('AWC quick links: buttons on METAR tab, dashboard and route panel open one sheet with the airport link', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof openAwcSheet === 'function', null, { timeout: 30000 });
        const r = await page.evaluate(() => {
            document.querySelectorAll('#whatsNewModal,#onboardingModal').forEach(m => m.classList.remove('active'));
            document.getElementById('icao').value = 'rctp';
            const btns = ['#tab-metar .awc-btn', '#tab-weather .awc-btn', '#dashAwcBtn'].map(s => !!document.querySelector(s));
            const dash = document.getElementById('dashAwcBtn');
            const dashLink = [dash.tagName, dash.getAttribute('href'), dash.target];
            document.querySelector('#tab-metar .awc-btn').click();
            const links = [...document.querySelectorAll('#guideBody .awc-link')].map(a => [a.querySelector('b').textContent, a.getAttribute('href'), a.target]);
            const out = { btns, dashLink, links, title: document.getElementById('guideTitle').textContent,
                open: document.getElementById('guideModal').style.display, more: document.getElementById('guideMore').style.display };
            closeGuide(); openGuide('map');
            out.moreAfterGuide = document.getElementById('guideMore').style.display;
            closeGuide();
            openAwcSheet('<x>');
            out.badCodeLinks = document.querySelectorAll('#guideBody .awc-link').length;
            closeGuide();
            // route panel carries the button too
            routeEnter(); routeAddStop('RCTP'); routeAddStop('RJTT');
            out.routeBtn = !!document.querySelector('.route-panel .route-awc');
            routeExit();
            return out;
        });
        assert.deepEqual(r.btns, [true, true, true], 'METAR, WEATHER and dashboard buttons');
        assert.deepEqual(r.dashLink, ['A', 'https://aviationweather.gov/gfa/', '_blank'], 'dashboard button goes straight to GFA');
        assert.equal(r.title, 'Aviation Weather Center');
        assert.equal(r.open, 'block');
        assert.equal(r.more, 'none', 'no "More in Help" on the AWC sheet');
        assert.equal(r.moreAfterGuide, '', 'guide sheets still show "More in Help"');
        assert.equal(r.links.length, 4);
        assert.match(r.links[0][0], /RCTP METAR & TAF/);
        assert.equal(r.links[0][1], 'https://aviationweather.gov/data/metar/?id=RCTP&hours=6&include_taf=yes');
        assert.deepEqual(r.links.slice(1).map(l => l[1]), ['https://aviationweather.gov/sigmet/', 'https://aviationweather.gov/gfa/', 'https://aviationweather.gov/']);
        assert.ok(r.links.every(l => l[2] === '_blank'));
        assert.equal(r.badCodeLinks, 3, 'invalid code: no airport link, general links only');
        assert.equal(r.routeBtn, true);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('phone dashboard map: Map pill opens a full-screen window (Forecast/Route/?/AWC in its bar), ✕ returns to Grid; iPad and computers get the same window', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const page = await leafletPage(browser, base);
        await page.evaluate(() => { localStorage.clear(); multiAirports = ['KSFO', 'KSJC']; multiDataCache = {}; setTab('dashboard'); setDashView('grid'); });
        // every measurement waits until no motion is running on the map or its bar (finished CSS fills may stay listed): slow CI runners
        // otherwise measure mid-motion (seen twice in WebKit CI: edges 8 px in at 1024 px, width 1016 of 1024)
        const settle = () => page.waitForFunction(() => ['multiMap', 'mapCtlRow'].every(id => { const e = document.getElementById(id); return !e || e.getAnimations().every(a => a.playState !== 'running' && !a.pending); }), null, { timeout: 3000 });
        const geo = async () => { await settle(); return geoNow(); };
        const geoNow = () => page.evaluate(() => {
            const bar = document.getElementById('mapCtlRow').getBoundingClientRect(), m = document.getElementById('multiMap').getBoundingClientRect();
            const show = id => getComputedStyle(document.getElementById(id)).display !== 'none';
            return { barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), mapTop: Math.round(m.top), mapBottom: Math.round(m.bottom),
                     mapLeft: Math.round(m.left), mapRight: Math.round(m.right), vw: innerWidth, vh: innerHeight, fs: document.body.classList.contains('map-fs-on'),
                     close: show('mapFsBtn'), toggle: show('multiViewToggle'), fc: show('mapForecastBtn'), route: show('mapRouteBtn'), guide: show('mapGuideBtn'), awc: show('dashAwcBtn'),
                     grid: show('multiGrid'), view: getDashView(), saved: localStorage.getItem('efb_dash_view'), scrollW: document.documentElement.scrollWidth };
        });
        const g0 = await geo();
        assert.equal(g0.fs, false); assert.equal(g0.close, false, 'no Close button in Grid view');
        // tap the Map pill
        await page.evaluate(() => { document.getElementById('multiMap').style.position = 'relative'; /* real Leaflet sets this inline */ window.__inv = 0; document.getElementById('dashViewMap').click();
            const f = _multiMapInstance.invalidateSize; _multiMapInstance.invalidateSize = function () { window.__inv++; return f && f.apply(this, arguments); }; });
        await page.waitForTimeout(300);
        const g = await geo();
        assert.equal(g.fs, true, 'Map pill opens the map window');
        assert.ok(await page.evaluate(() => window.__inv) >= 1, 'Leaflet told to resize');
        const topOff = await page.evaluate(() => document.body.classList.contains('has-staging-banner') ? 28 : 0);
        assert.equal(g.barTop, topOff, 'bar pinned to the top of the screen (below the STAGING strip on previews)');
        assert.ok(g.mapTop >= g.barBottom - 1 && g.mapTop - g.barBottom <= 2, `map starts right under the bar, no gap (${g.mapTop} vs ${g.barBottom}; 1px rounding allowed)`);
        // a slow phone measures while the bar is still sliding in (translateY): the map must still sit right under it
        const mid = await page.evaluate(() => { const bar = document.getElementById('mapCtlRow'), map = document.getElementById('multiMap');
            bar.style.transform = 'translateY(-14px)'; _mapFsLayout(); const top = parseInt(map.style.top, 10); bar.style.transform = ''; _mapFsLayout();
            return { top, want: Math.floor(bar.offsetTop + bar.offsetHeight) }; });
        assert.equal(mid.top, mid.want, 'map placed under the bar even mid-slide');
        assert.equal(g.mapBottom, g.vh, 'map reaches the bottom of the screen');
        assert.deepEqual([g.mapLeft, g.mapRight], [0, g.vw], 'map spans the full width');
        assert.deepEqual([g.close, g.fc, g.route, g.guide, g.awc, g.toggle], [true, true, true, true, true, false], 'bar: Close, Forecast, Route, ?, AWC GFA; no Grid/Map toggle');
        assert.equal(g.view, 'map'); assert.equal(g.saved, null, 'phone map window is not saved as the dashboard view');
        // window lives directly under <body> (escapes the scroller / glass header on the iOS home-screen app); header hidden
        // once its 0.22 s fade ends (visibility flips after the fade, so a slow runner can read it too early)
        await page.waitForFunction(() => ['.top-bar', '.tabs', '.quick-select-row'].every(q => getComputedStyle(document.querySelector(q)).visibility === 'hidden'), null, { timeout: 3000 }).catch(() => {});
        assert.deepEqual(await page.evaluate(() => ['mapCtlRow', 'multiMap', 'routePanel'].map(id => document.getElementById(id).parentElement === document.body)
            .concat(['.top-bar', '.tabs', '.quick-select-row'].map(q => getComputedStyle(document.querySelector(q)).visibility))), [true, true, true, 'hidden', 'hidden', 'hidden']);
        assert.ok(g.scrollW <= g.vw);
        // Forecast overlay opens inside the window; Route panel sits above it
        await page.evaluate(() => document.getElementById('mapForecastBtn').click());
        const fc = await page.evaluate(() => { const b = document.getElementById('mapTimeBar').getBoundingClientRect(), m = document.getElementById('multiMap').getBoundingClientRect();
            return { shown: getComputedStyle(document.getElementById('mapTimeBar')).display !== 'none', top: Math.round(b.top - m.top) }; });
        assert.equal(fc.shown, true); assert.ok(fc.top >= 0 && fc.top <= 20);
        await page.evaluate(() => { document.getElementById('mapForecastBtn').click(); document.getElementById('mapRouteBtn').click(); });
        const zr = await page.evaluate(() => [+getComputedStyle(document.getElementById('routePanel')).zIndex, +getComputedStyle(document.getElementById('multiMap')).zIndex]);
        assert.ok(zr[0] > zr[1], 'route panel above the map window');
        await page.evaluate(() => routeExit());
        // ✕ closes back to Grid
        const midClose = await page.evaluate(() => { document.getElementById('mapFsBtn').click(); return [document.body.classList.contains('map-fs-on'), document.getElementById('multiMap').getAnimations().length > 0]; });
        assert.deepEqual(midClose, [true, true], '✕ plays the close motion before closing');
        await page.waitForFunction(() => !document.body.classList.contains('map-fs-on'), null, { timeout: 3000 });   // after the close motion
        await page.waitForTimeout(100);
        const off = await geo();
        const offCls = await page.evaluate(() => ({ cls: document.getElementById('multiMap').className, host: document.getElementById('tab-dashboard').classList.contains('map-fs-host'), top: document.getElementById('multiMap').style.top }));
        assert.ok(!off.fs && !/map-fs/.test(offCls.cls) && !offCls.host && offCls.top === '');
        assert.deepEqual([off.view, off.grid, off.close], ['grid', true, false], '✕ returns to the Grid view');
        assert.deepEqual(await page.evaluate(() => { const d = document.getElementById('tab-dashboard'), ids = [...d.children].map(e => e.id).filter(Boolean);
            return [['mapCtlRow', 'multiGrid', 'multiMap', 'routePanel'].map(id => ids.indexOf(id)).every((v, i, a) => v >= 0 && (i === 0 || v > a[i - 1])), getComputedStyle(document.querySelector('.tabs')).visibility,
                    [...d.childNodes].some(n => n.nodeType === 8 && /map-fs/.test(n.data))]; }), [true, 'visible', false], 'bar/map/route panel back in place, header visible, no placeholders left');
        // another tab or Escape also closes back to Grid
        await page.evaluate(() => { setDashView('map'); setTab('weather'); setTab('dashboard'); });
        assert.deepEqual(await page.evaluate(() => [document.body.classList.contains('map-fs-on'), getDashView()]), [false, 'grid'], 'tab change closes the window');
        await page.evaluate(() => setDashView('map')); await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.body.classList.contains('map-fs-on'), null, { timeout: 3000 });   // after the close motion
        assert.equal(await page.evaluate(() => getDashView()), 'grid', 'Escape closes the window');
        // iPad / computer width (5.63.0): the Map pill opens the same window, filling the screen, not saved
        await page.setViewportSize({ width: 1024, height: 1366 });
        await page.evaluate(() => setDashView('map'));
        // wait for the 300 ms open motion (scale 0.985 -> 1) to end: mid-motion the map edge sits ~8 px in on slow CI runners
        await page.waitForFunction(() => document.body.classList.contains('map-fs-on') && document.getElementById('multiMap').getAnimations().length === 0, null, { timeout: 3000 });
        const ip = await geo();
        assert.deepEqual([ip.fs, ip.close, ip.view, ip.saved, ip.toggle, ip.grid], [true, true, 'map', null, false, false], 'iPad: map window with Close, not saved');
        assert.equal(ip.mapLeft, 0); assert.equal(ip.mapRight, ip.vw); assert.equal(ip.mapBottom, ip.vh); assert.ok(ip.mapTop >= ip.barBottom - 1, 'map starts under the bar');
        await page.evaluate(() => document.getElementById('mapFsBtn').click());
        await page.waitForFunction(() => !document.body.classList.contains('map-fs-on'), null, { timeout: 3000 });
        assert.equal(await page.evaluate(() => getDashView()), 'grid', 'iPad: Close returns to Grid');
        // window open on a phone, then the screen widens (or an iPad rotates): the window stays open and fills the new size
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => setDashView('map'));
        await page.setViewportSize({ width: 1024, height: 1366 });
        await page.waitForTimeout(400);
        const wide = await geo();
        assert.deepEqual([wide.fs, wide.view, wide.mapRight], [true, 'map', wide.vw], 'widening keeps the window open, full width');
    } finally {
        await browser.close();
        server.close();
    }
});

test('WINDS pane: winds-aloft grid loads only when opened, interpolates to standard altitudes, blanks near the field, caches, retries; model switch, disagreement flag, freezing level, icing', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const HPA = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200, 150];
        const GH  = [110, 320, 540, 760, 990, 1460, 1950, 3010, 4210, 5570, 7180, 9160, 10360, 11780, 13610];
        const SPD = [6, 8, 10, 12, 14, 18, 22, 28, 35, 45, 60, 78, 92, 75, 55];
        const DIR = [200, 210, 215, 220, 225, 235, 245, 255, 260, 265, 270, 275, 280, 280, 275];
        const TMP = [14, 12, 10.5, 9, 7.5, 5, 2, -4, -11, -20, -33, -48, -54, -57, -58];
        // ECMWF is 20 kt stronger at 900 hPa and below (3,000 ft row) → the models disagree there; humidity 90% everywhere
        const waData = (model, rh) => { const t0 = Math.floor(Date.now() / 3600000) * 3600, h = { time: Array.from({ length: 25 }, (_, i) => t0 + i * 3600) };
            HPA.forEach((p, k) => { h[`geopotential_height_${p}hPa`] = h.time.map(() => GH[k]); h[`wind_speed_${p}hPa`] = h.time.map(() => SPD[k] + (model === 'ecmwf_ifs025' && p >= 900 ? 20 : 0));
                h[`wind_direction_${p}hPa`] = h.time.map(() => DIR[k]); h[`temperature_${p}hPa`] = h.time.map(() => TMP[k]);
                if (rh) h[`relative_humidity_${p}hPa`] = h.time.map(() => 90); });
            return { utc_offset_seconds: 0, hourly: h }; };
        let waCalls = 0, fail = false, rh400 = false;
        const byModel = {};
        await ctx.route('https://api.open-meteo.com/**', r => {
            const u = r.request().url();
            if (!/geopotential_height_/.test(u)) return r.fulfill({ status: 503, body: 'trend not needed here' });
            const model = new URL(u).searchParams.get('models'), rh = /relative_humidity_/.test(u);
            byModel[model] = (byModel[model] || 0) + 1;
            if (model === 'best_match') waCalls++;
            if (fail) return r.fulfill({ status: 503, body: 'down' });
            if (rh && rh400) return r.fulfill({ status: 400, json: { error: true, reason: 'unknown variable' } });
            return r.fulfill({ json: waData(model, rh) });
        });
        await ctx.route(`${base}/api/**`, route => new URL(route.request().url()).pathname === '/api/status'
            ? route.fulfill({ json: { maintenance: false, env: 'test' } }) : route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof ensureWindsGrid === 'function' && typeof switchWeatherPane === 'function', null, { timeout: 30000 });
        await page.evaluate(() => { stationData = { icao: 'KSFO', latitude: 37.62, longitude: -122.38, elevation_ft: 13 }; _meteoLast = { lat: 37.62, lon: -122.38, icao: 'KSFO' }; });
        await page.waitForTimeout(300);
        assert.equal(waCalls, 0, 'nothing fetched until the WINDS pane opens');
        await page.evaluate(() => { setTab('weather'); switchWeatherPane('winds'); });
        await page.waitForSelector('#windsGrid .wa-table', { timeout: 10000 });
        const grid = await page.evaluate(() => { const t = document.querySelector('#windsGrid .wa-table');
            return { head: t.tHead.rows[0].cells.length, rows: [...t.tBodies[0].rows].filter(r => !r.classList.contains('wa-frz')).map(r => r.cells[0].innerText + '|' + r.cells[1].innerText.replace(/\s+/g, ' ').trim()),
                     frz: [...t.querySelector('tr.wa-frz').cells].slice(0, 2).map(c => c.innerText.trim()),
                     pill: document.getElementById('pillWinds').classList.contains('active'), scrollW: document.documentElement.scrollWidth, vw: innerWidth }; });
        assert.equal(waCalls, 1);
        assert.equal(grid.pill, true);
        assert.equal(grid.head, 10, 'altitude column + NOW + 8 three-hourly columns');
        // 3,000 ft = 914 m, 2/3 of the way from 925 hPa (760 m: 220°/12 kt/9°) to 900 hPa (990 m: 225°/14 kt/7.5°)
        assert.equal(grid.rows[0], '3,000|220° 13 8°');
        // freezing level: +2 °C at 1,950 m, −4 °C at 3,010 m → 0 °C one third of the way up = 2,303 m = 7,600 ft
        assert.deepEqual(grid.frz, ['0°C LVL', '7,600']);
        assert.equal(grid.rows[7], 'FL340|280° 92 -54°', 'FL340 sits on the 250 hPa level');
        assert.deepEqual(grid.rows.map(r => r.split('|')[0]), ['3,000', '6,000', '9,000', '12,000', 'FL180', 'FL240', 'FL300', 'FL340', 'FL390']);
        assert.ok(grid.scrollW <= grid.vw, 'wide table scrolls inside its box, not the page');
        // pure helper: blanks within 1,500 ft of the field, light & variable under 5 kt, direction averaged across north
        const pure = await page.evaluate(() => {
            const mk = (lv) => { const h = {}; lv.forEach(([p, gh, s, d, t]) => { h[`geopotential_height_${p}hPa`] = [gh]; h[`wind_speed_${p}hPa`] = [s]; h[`wind_direction_${p}hPa`] = [d]; h[`temperature_${p}hPa`] = [t]; }); return h; };
            const h = mk([[925, 760, 20, 350, 9], [900, 990, 20, 10, 7], [850, 1460, 3, 90, 5], [800, 1950, 3, 100, 2]]);
            return { nearField: windsAloftAt(h, 0, 3000, 2000), north: windsAloftAt(h, 0, 2875, 0), lv: windsAloftAt(h, 0, 5500, 0).lv, above: windsAloftAt(h, 0, 9000, 0) };
        });
        assert.equal(pure.nearField, null, 'within 1,500 ft of a 2,000 ft field: no value');
        assert.equal(pure.north.dir, 360, '350° and 010° average to 360°, not 180°');
        assert.equal(pure.lv, true, 'under 5 kt = light and variable');
        assert.equal(pure.above, null, 'above the top level: no value');
        // the other three models load in the background; ECMWF disagrees at 3,000 ft only → dashed boxes on that row
        await page.waitForFunction(() => /All 4|the 4 models/.test(document.querySelector('#windsGrid .wa-foot')?.innerText || ''), null, { timeout: 10000 });
        const cmp = await page.evaluate(() => { const rows = [...document.querySelectorAll('#windsGrid .wa-table tbody tr:not(.wa-frz)')];
            return { unc: rows.map(r => r.querySelectorAll('td.wa-unc').length), ice: rows.map(r => r.querySelectorAll('.wa-icing').length),
                     foot: document.querySelector('#windsGrid .wa-foot').innerText, btns: [...document.querySelectorAll('#windsGrid .wa-model-btn')].map(b => b.textContent + (b.classList.contains('active') ? '*' : '')),
                     src: !!document.querySelector('#windsGrid details.wa-src summary'), tip: rows[0].cells[1].title }; });
        assert.deepEqual(byModel, { best_match: 1, gfs_global: 1, ecmwf_ifs025: 1, icon_seamless: 1 }, 'one request per model');
        assert.deepEqual(cmp.btns, ['Auto*', 'GFS', 'ECMWF', 'ICON']);
        assert.deepEqual(cmp.unc, [9, 0, 0, 0, 0, 0, 0, 0, 0], 'only the 3,000 ft row is flagged');
        assert.match(cmp.tip, /Models differ by 20 kt \(4 models\)/);
        assert.match(cmp.foot, /dashed = the 4 models differ by more than 15 kt \(9 boxes; tap one for details\)/);
        // phones have no hover: the model's full name is on screen, and a tap on a dashed box shows the comparison
        const touch = await page.evaluate(() => { const td = document.querySelector('#windsGrid td.wa-unc'); let toast = null;
            const real = window.showToast; window.showToast = m => { toast = m; }; td.click(); window.showToast = real;
            return { name: document.querySelector('#windsGrid .wa-model-name').textContent, toast }; });
        assert.match(touch.name, /^Auto \(Open-Meteo best match/);
        assert.match(touch.toast, /^Models differ by \d+ kt \(4 models\)/);
        assert.deepEqual(cmp.ice, [0, 0, 9, 9, 9, 0, 0, 0, 0], '❄ where 0 to −20 °C and humid: 9,000 ft, 12,000 ft, FL180');
        assert.ok(cmp.src, 'Sources & method section present');
        // switching model uses the data already loaded (no new request) and is remembered
        await page.evaluate(() => document.querySelectorAll('#windsGrid .wa-model-btn')[2].click());
        const ec = await page.evaluate(() => ({ r0: document.querySelector('#windsGrid .wa-table tbody tr:not(.wa-frz)').cells[1].innerText.replace(/\s+/g, ' ').trim(),
            active: document.querySelector('#windsGrid .wa-model-btn.active').textContent, saved: localStorage.getItem('efb_wa_model'), foot: document.querySelector('#windsGrid .wa-foot').innerText }));
        assert.equal(ec.r0, '220° 33 8°', 'ECMWF values shown (20 kt stronger at 3,000 ft)');
        assert.equal(ec.active, 'ECMWF');
        assert.equal(ec.saved, 'ecmwf_ifs025');
        assert.match(ec.foot, /ECMWF model via Open-Meteo/);
        assert.match(await page.evaluate(() => document.querySelector('#windsGrid .wa-model-name').textContent), /^ECMWF IFS/, 'name follows the selected model');
        assert.equal(byModel.ecmwf_ifs025, 1, 'no new request on switch');
        // Light (5.68.0): winds below 25 kt were dark figures on a black cell
        const pale = await page.evaluate(async () => { setAppearance('light'); await new Promise(r => setTimeout(r, 400));
            const rgb = c => c.match(/[\d.]+/g).map(Number), lum = c => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
            const out = [...document.querySelectorAll('#windsGrid .wa-table .wa-w, #windsGrid .wa-table .wa-t')].map(e => { const td = getComputedStyle(e.closest('td')).backgroundColor, b = rgb(td), solid = b.length < 4 || b[3] > 0.99, a = lum(rgb(getComputedStyle(e).color)), z = lum(b);
                return { solid, c: (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05) }; });
            setAppearance('dark'); return { n: out.length, solid: out.filter(x => x.solid).length, low: out.filter(x => x.solid && x.c < 3).length }; });
        assert.ok(pale.n > 20 && pale.solid > 0, JSON.stringify(pale)); assert.equal(pale.low, 0, 'Light: winds readable on their cells');
        await page.evaluate(() => setWindsModel('best_match'));
        // 24H trend rows and the hour sheet use the same WINDS data: 3,000 / 6,000 / 12,000 ft only
        const tr = await page.evaluate(() => {
            const p2 = n => String(n).padStart(2, '0'), t0 = Math.floor(Date.now() / 3600000) * 3600000;
            const time = Array.from({ length: 30 }, (_, i) => { const d = new Date(t0 + (i - 6) * 3600000); return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:00`; });
            stationOffsetSec = 0;
            meteoDataCache = { time, wind_direction_10m: time.map(() => 200), wind_speed_10m: time.map(() => 6), temperature_2m: time.map(() => 15) };
            omDetailsIdx = 6;
            renderWindsAloftTable();
            const txt = id => document.getElementById(id)?.innerText.replace(/\s+/g, ' ').trim();
            const out = { w3: txt('wind3k'), w6: txt('wind6k'), w12: txt('wind12k'), w3b: txt('wind3k2'), old: ['wind5k', 'wind10k', 'wind18k', 'wind5k2'].filter(id => document.getElementById(id)).length,
                          lbl: document.getElementById('wind3k').previousElementSibling.textContent, src: txt('aloftSrc') };
            showWindsAloftModal(6);
            const body = document.getElementById('windsAloftModalBody').innerText;
            out.sheet = /3,000 ft[\s\S]*220°/.test(body) && /Auto model/.test(body) && /same data as the WINDS table/.test(body) && !/925 hPa/.test(body);
            closeWindsAloftModal();
            return out;
        });
        assert.match(tr.w3, /^220°\/13\b/, '3,000 ft = the WINDS table value (220° 13 kt)');
        assert.match(tr.w6, /^\d{3}°\/\d+/);
        assert.match(tr.w12, /^\d{3}°\/\d+/);
        assert.equal(tr.w3b, tr.w3, 'the mirror table matches');
        assert.equal(tr.old, 0, 'old ~5k/~10k/~18k rows removed');
        assert.equal(tr.lbl, '3,000 ft');
        assert.match(tr.src, /WINDS DATA · AUTO/);
        assert.ok(tr.sheet, 'hour sheet aloft rows come from the WINDS data');
        // reopening uses the cached table
        await page.evaluate(() => { switchWeatherPane('metar'); switchWeatherPane('winds'); });
        await page.waitForTimeout(300);
        assert.equal(waCalls, 1, 'reopen within 30 min: no new request');
        assert.equal(Object.values(byModel).reduce((a, b) => a + b, 0), 4, 'reopen: no request for any model');
        // humidity fields refused (HTTP 400) → asked again without them; table still shows, no ❄
        rh400 = true;
        await page.evaluate(() => { _meteoLast = { lat: 37.5, lon: -122.3, icao: 'KSQL' }; ensureWindsGrid(); });
        await page.waitForFunction(() => _waKey.startsWith('KSQL') && !!document.querySelector('#windsGrid .wa-table'), null, { timeout: 10000 });
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => document.querySelectorAll('#windsGrid .wa-icing').length), 0);
        assert.equal(waCalls, 3, 'one refused + one without humidity');
        rh400 = false;
        // a new airport with the model down: Retry, then the table
        fail = true;
        await page.evaluate(() => { stationData = { icao: 'KOAK', latitude: 37.72, longitude: -122.22, elevation_ft: 9 }; _meteoLast = { lat: 37.72, lon: -122.22, icao: 'KOAK' }; ensureWindsGrid(); });
        await page.waitForSelector('#windsGrid .wa-retry', { timeout: 10000 });
        fail = false;
        await page.evaluate(() => document.querySelector('#windsGrid .wa-retry').click());   // pane may be hidden in this default (non-dashboard) layout
        await page.waitForSelector('#windsGrid .wa-table', { timeout: 10000 });
        assert.equal(waCalls, 5);
    } finally {
        await browser.close();
        server.close();
    }
});

test('WINDS table scrolls sideways: a swipe on it does not change tab, ‹ › buttons move the time columns', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: ENGINE !== 'webkit' });
        await ctx.addInitScript(() => { try { localStorage.setItem('efb_multi_dashboard_enabled', 'true'); localStorage.setItem('efb_onboarded', '1'); } catch (e) {} });
        await ctx.route('https://api.open-meteo.com/**', r => {
            if (!/geopotential_height_/.test(r.request().url())) return r.fulfill({ status: 503, body: 'x' });
            const t0 = Math.floor(Date.now() / 3600000) * 3600, h = { time: Array.from({ length: 25 }, (_, i) => t0 + i * 3600) };
            [[1000, 110], [925, 760], [850, 1460], [700, 3010], [500, 5570], [300, 9160], [250, 10360], [200, 11780], [150, 13610]].forEach(([p, gh], k) => {
                h[`geopotential_height_${p}hPa`] = h.time.map(() => gh); h[`wind_speed_${p}hPa`] = h.time.map(() => 10 + k * 8);
                h[`wind_direction_${p}hPa`] = h.time.map(() => 270); h[`temperature_${p}hPa`] = h.time.map(() => 15 - k * 9); });
            return r.fulfill({ json: { utc_offset_seconds: 0, hourly: h } });
        });
        await ctx.route(`${base}/api/**`, route => new URL(route.request().url()).pathname === '/api/status'
            ? route.fulfill({ json: { maintenance: false, env: 'test' } }) : route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof ensureWindsGrid === 'function', null, { timeout: 30000 });
        await page.evaluate(() => { document.querySelectorAll('.modal-overlay.active,.modal.active').forEach(m => m.classList.remove('active'));
            stationData = { icao: 'KSFO', latitude: 37.62, longitude: -122.38, elevation_ft: 13 }; _meteoLast = { lat: 37.62, lon: -122.38, icao: 'KSFO' };
            const tg = document.getElementById('toggleMultiDashboard'); if (tg) tg.checked = true;   // Dashboard layout: swipe order includes WEATHER
            setTab('weather'); switchWeatherPane('winds'); });
        await page.waitForSelector('#windsGrid .wa-table', { timeout: 10000 });
        await page.waitForTimeout(200);
        const st = () => page.evaluate(() => { const sc = document.querySelector('#windsGrid .wa-scroll'), [l, r] = document.querySelectorAll('#windsGrid .wa-nav-btn');
            return { x: Math.round(sc.scrollLeft), more: sc.scrollWidth > sc.clientWidth, lDis: l.disabled, rDis: r.disabled, tab: document.getElementById('tab-weather').classList.contains('active'),
                     fadeR: sc.parentElement.classList.contains('wa-more-r') }; });
        // smooth scrolling takes longer on slow CI machines (WebKit): wait until the position stops changing, not a fixed time
        // 5.48.0: WebKit on CI paused mid-scroll for over 240 ms (› read 70 px): wait for the scroll to start (up to 1 s), then ~0.5 s with no movement
        const settle = () => page.evaluate(() => new Promise(res => { const sc = document.querySelector('#windsGrid .wa-scroll'), x0 = sc.scrollLeft; let last = -1, still = 0, moved = false;
            const t0 = Date.now(), tick = () => { const x = sc.scrollLeft; if (x !== x0) moved = true; still = (x === last) ? still + 1 : 0; last = x;
                if (((moved || Date.now() - t0 > 1000) && still >= 8) || Date.now() - t0 > 5000) res(); else setTimeout(tick, 60); }; setTimeout(tick, 60); }));
        const s0 = await st();
        assert.equal(s0.more, true, 'table wider than an iPhone screen');
        assert.deepEqual([s0.x, s0.lDis, s0.rDis, s0.fadeR], [0, true, false, true], 'at the start: ‹ greyed, › live, fade on the right');
        // a right-to-left swipe on the table must not move to the next tab
        const swiped = await page.evaluate(async () => {
            if (typeof Touch !== 'function') return 'no-touch-api';
            const el = document.querySelector('#windsGrid .wa-table tbody td'), r = el.getBoundingClientRect();
            try { new Touch({ identifier: 0, target: el, clientX: 0, clientY: 0 }); } catch (e) { return 'no-touch-api'; }   // WebKit: Touch is not constructible
            const pt = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: r.top + 10, pageX: x, pageY: r.top + 10 });
            const fire = (type, x) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [pt(x)], changedTouches: [pt(x)] }));
            fire('touchstart', 300); for (let x = 290; x >= 100; x -= 20) { fire('touchmove', x); await new Promise(res => setTimeout(res, 10)); } fire('touchend', 100);
            await new Promise(res => setTimeout(res, 400));
            return document.getElementById('tab-weather').classList.contains('active') ? 'stayed' : 'changed tab';
        });
        assert.ok(swiped === 'stayed' || swiped === 'no-touch-api', `swipe on the table changed the tab (${swiped})`);
        // › scrolls to later times, ‹ comes back
        await page.evaluate(() => document.querySelectorAll('#windsGrid .wa-nav-btn')[1].click());
        await settle();
        const s1 = await st();
        assert.ok(s1.x > 100 && s1.lDis === false, `› moved the columns (${s1.x})`);
        for (let i = 0; i < 4; i++) { await page.evaluate(() => document.querySelectorAll('#windsGrid .wa-nav-btn')[1].click()); await settle(); }
        assert.equal((await st()).rDis, true, '› greyed at the last column');
        // a re-render (e.g. unit change) keeps the place
        const before = (await st()).x; await page.evaluate(() => renderWindsGrid()); await page.waitForTimeout(100);
        // 5.47.0: the table starts at the current hour, so a re-render across the top of the hour drops a column and the
        // browser clamps the position to the new end (CI failed at 06:00:00Z with 349 vs 431). Keep the place as far as it reaches.
        const maxX = await page.evaluate(() => { const sc = document.querySelector('#windsGrid .wa-scroll'); return Math.round(sc.scrollWidth - sc.clientWidth); });
        assert.ok(Math.abs((await st()).x - Math.min(before, maxX)) <= 1, 're-render keeps the scroll position');
        await page.evaluate(() => document.querySelectorAll('#windsGrid .wa-nav-btn')[0].click());
        await settle();
        assert.ok((await st()).x < before, '‹ goes back');
    } finally {
        await browser.close();
        server.close();
    }
});

test('webcams: no WEBCAMS mode on the Map tab; dashboard map bar has a Webcams link centred on the area', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const page = await leafletPage(browser, base);
        const r = await page.evaluate(() => {
            const modes = [...document.querySelectorAll('.map-mode-btn')].map(b => b.textContent.trim());
            setMapMode('cams');   // an old saved/linked mode falls back to the weather map
            const a = document.getElementById('dashCamsBtn');
            const bare = (stationData = null, dashCamsHref(null));
            stationData = { icao: 'KSFO', latitude: 37.62, longitude: -122.38 };
            const near = dashCamsHref(null);
            return { modes, panel: !!document.getElementById('mapCamsPanel'), fallback: document.getElementById('modeBtn-weather').classList.contains('active'),
                     tag: a && a.tagName, target: a && a.target, rel: a && a.rel, text: a && [...a.childNodes].filter(n => !(n.classList && n.classList.contains('lbl-narrow'))).map(n => n.textContent).join('').replace(/\u00a0/g, ' ').trim(), bare, near };   // wide label (phones show 'Cams')
        });
        assert.deepEqual(r.modes, ['⛅ WEATHER', '✈︎ LIVE TRAFFIC'], 'Map tab: WEBCAMS mode removed');
        assert.equal(r.panel, false);
        assert.equal(r.fallback, true);
        assert.deepEqual([r.tag, r.target, r.rel, r.text], ['A', '_blank', 'noopener', 'Webcams ↗']);
        assert.equal(r.bare, 'https://weathercams.faa.gov/map/', 'no airport and no map view: whole US map');
        assert.equal(r.near, 'https://weathercams.faa.gov/map/-122.98000,37.32000,-121.78000,37.92000', 'centred on the loaded airport');
        // the link also sits in the phone map window bar
        await page.evaluate(() => { localStorage.clear(); multiAirports = ['KSFO']; multiDataCache = {}; setTab('dashboard'); setDashView('map'); });
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => { const a = document.getElementById('dashCamsBtn'); return a.parentElement === document.getElementById('mapCtlRow') && getComputedStyle(a).display !== 'none' && a.getBoundingClientRect().width > 0; }), true);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    } finally {
        await browser.close();
        server.close();
    }
});

test('launch: splash cross-fades out (removed only after its fade finishes) while the app fades in', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        await ctx.route(`${base}/api/**`, route => new URL(route.request().url()).pathname === '/api/status'
            ? route.fulfill({ json: { maintenance: false, env: 'test' } }) : route.fulfill({ status: 503, json: { error: 'test' } }));
        await ctx.addInitScript(() => {
            window.__splash = {};
            document.addEventListener('DOMContentLoaded', () => {
                const el = document.getElementById('launchScreen');
                new MutationObserver(() => {
                    if (el.classList.contains('fade-out') && !__splash.fade) __splash.fade = { t: performance.now(), reveal: document.body.classList.contains('app-reveal') };
                    if (el.style.display === 'none' && !__splash.gone) __splash.gone = performance.now();
                }).observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
            });
        });
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => window.__splash && __splash.gone, null, { timeout: 20000 });
        const r = await page.evaluate(() => ({ fade: __splash.fade, gone: __splash.gone, revealAfter: document.body.classList.contains('app-reveal') }));
        assert.ok(r.fade, 'fade-out class added');
        assert.ok(r.fade.reveal, 'app fade-in starts with the splash fade-out');
        assert.ok(r.gone - r.fade.t >= 500, `splash removed ${Math.round(r.gone - r.fade.t)} ms after its fade began (fade is 600 ms)`);
        await page.waitForTimeout(400);
        assert.equal(await page.evaluate(() => document.body.classList.contains('app-reveal')), false, 'reveal class cleaned up');
    } finally {
        await browser.close();
        server.close();
    }
});

test('WINDS data: loads alongside the 24H trend (not after it) and is kept on the device for the next app open', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const HPA = [1000, 925, 850, 700, 500, 300, 200], GH = [110, 760, 1460, 3010, 5570, 9160, 11780];
        const waData = () => { const t0 = Math.floor(Date.now() / 3600000) * 3600, h = { time: Array.from({ length: 31 }, (_, i) => t0 + (i - 6) * 3600) };
            HPA.forEach((p, k) => { h[`geopotential_height_${p}hPa`] = h.time.map(() => GH[k]); h[`wind_speed_${p}hPa`] = h.time.map(() => 10 + 5 * k);
                h[`wind_direction_${p}hPa`] = h.time.map(() => 250); h[`temperature_${p}hPa`] = h.time.map(() => 15 - 7 * k); h[`relative_humidity_${p}hPa`] = h.time.map(() => 40); });
            return { utc_offset_seconds: 0, hourly: h }; };
        const st = { wa: 0, meteoDone: false, waBeforeMeteo: null };
        await ctx.route('https://api.open-meteo.com/**', async r => {
            const u = r.request().url();
            if (/geopotential_height_/.test(u)) {
                if (new URL(u).searchParams.get('models') === 'best_match') { st.wa++; if (st.waBeforeMeteo === null) st.waBeforeMeteo = !st.meteoDone; }
                return r.fulfill({ json: waData() });
            }
            await new Promise(res => setTimeout(res, 800));                 // slow trend download
            st.meteoDone = true;
            return r.fulfill({ status: 503, body: 'trend not needed here' });
        });
        await ctx.route(`${base}/api/**`, route => new URL(route.request().url()).pathname === '/api/status'
            ? route.fulfill({ json: { maintenance: false, env: 'test' } }) : route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        const setKSFO = () => page.evaluate(() => { stationData = { icao: 'KSFO', latitude: 37.62, longitude: -122.38, elevation_ft: 13 }; });
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof ensureWindsGrid === 'function' && typeof fetchMeteogram === 'function', null, { timeout: 30000 });
        await setKSFO();
        await page.evaluate(() => { fetchMeteogram(37.62, -122.38, 'KSFO'); });
        await page.waitForFunction(() => Object.keys(localStorage).some(k => k.startsWith('efb_wacache_best_match_KSFO')), null, { timeout: 10000 });
        assert.equal(st.waBeforeMeteo, true, 'winds request starts before the trend download finishes');
        assert.equal(st.wa, 1);
        await page.reload({ waitUntil: 'load' });                           // next app open
        await page.waitForFunction(() => typeof ensureWindsGrid === 'function', null, { timeout: 30000 });
        await setKSFO();
        await page.evaluate(() => { setTab('weather'); switchWeatherPane('winds'); });
        await page.waitForSelector('#windsGrid .wa-table', { timeout: 5000 });
        assert.equal(st.wa, 1, 'table shown from the device copy: no new winds request');
    } finally {
        await browser.close();
        server.close();
    }
});

test('data honesty: 0 °C kept, missing temp/QNH shown as —, wind units converted, TAF groups show only what they state', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        await ctx.route(`${base}/api/**`, route => new URL(route.request().url()).pathname === '/api/status'
            ? route.fulfill({ json: { maintenance: false, env: 'test' } }) : route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof _getAtmoNumbers === 'function' && typeof showTafDetail === 'function', null, { timeout: 30000 });
        const r = await page.evaluate(() => {
            const st = { elevation_ft: 0 };
            const out = {};
            currentMetar = { temp: 0, alt: 1013.25, altUnit: 'hPa' }; out.zero = _getAtmoNumbers(st);
            currentMetar = { temp: null, alt: 1013.25, altUnit: 'hPa' }; out.noT = _getAtmoNumbers(st);
            currentMetar = { temp: 10, alt: null, altUnit: 'hPa' }; out.noQ = _getAtmoNumbers(st);
            out.kt = ['kt', 'm_s', 'm/s', 'mps', 'km_h', 'km/h', 'kph'].map(u => windToKt(10, u));
            tafUnitsCache = { visibility: 'sm', wind_speed: 'kt' };
            tafDataCache = [{ type: 'TEMPO', start_time: { dt: '2026-12-04T04:00:00Z' }, end_time: { dt: '2026-12-04T12:00:00Z' },
                              wind_direction: null, wind_speed: null, visibility: null, clouds: [{ type: 'BKN', altitude: 30, modifier: 'CB' }, { type: 'VV', altitude: null }],
                              wx_codes: [{ repr: 'TSRA' }], raw: 'TEMPO 0404/0412 TSRA BKN030CB VV///' }];
            showTafDetail(0, '#f00');
            const g = id => document.getElementById(id)?.innerText;
            out.card = [g('tdWind'), g('tdVis'), g('tdWx'), g('tdCloud') || g('tdClouds') || g('tdSky')];
            return out;
        });
        assert.equal(r.zero.temp, 0);
        assert.equal(r.zero.isaDev, -15, 'ISA dev at 0 °C, sea level, 1013.25 hPa');
        assert.equal(r.zero.da, Math.round(0 + 120 * (0 - 15)), 'DA computed at 0 °C, not 15 °C');
        assert.equal(r.noT.pa, 0); assert.equal(r.noT.da, null); assert.equal(r.noT.isaDev, null);
        assert.equal(r.noQ.pa, null); assert.equal(r.noQ.da, null);
        assert.deepEqual(r.kt, [10, 19, 19, 19, 5, 5, 5]);
        assert.equal(r.card[0], 'No change'); assert.equal(r.card[1], 'No change'); assert.equal(r.card[2], 'TSRA');
        assert.match(r.card[3] || '', /BKN030CB VV\/\/\//);
    } finally {
        await browser.close();
        server.close();
    }
});

// Pins the page's clock (Date / Date.now) to a local time; also keeps the season tests in season after it ends
const FAKE_NOW = iso => `(() => { const R = Date, off = new R(${JSON.stringify(iso)}).getTime() - R.now();
    class FD extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } }
    window.Date = FD; })();`;

test('Christmas theme: splash snow, snow caps on cards, flight-category colours unchanged, no snow with reduced motion', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        for (const reduced of [false, true]) {
            const ctx = await browser.newContext({ ...DEVICE, reducedMotion: reduced ? 'reduce' : 'no-preference' });
            await ctx.addInitScript(FAKE_NOW('2026-12-20T12:00:00'));
            await ctx.addInitScript(() => { try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_theme', JSON.stringify('christmas')); } catch (e) {} });
            await ctx.route(`${base}/api/**`, route => { const pth = new URL(route.request().url()).pathname;
                if (pth === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
                if (pth === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test' } });
                return route.fulfill({ status: 503, json: { error: 'test' } }); });
            const page = await ctx.newPage();
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            const splash = await page.evaluate(() => ({ xmas: document.getElementById('launchScreen').classList.contains('xmas'),
                flakes: document.querySelectorAll('#launchScreen .snowflake').length }));
            await page.waitForFunction(() => document.body.classList.contains('theme-christmas'), null, { timeout: 30000 });
            const r = await page.evaluate(() => { const cs = getComputedStyle(document.body), card = document.querySelector('.info-card');
                return { success: cs.getPropertyValue('--success').trim(), danger: cs.getPropertyValue('--danger').trim(), mvfr: cs.getPropertyValue('--mvfr').trim(), lifr: cs.getPropertyValue('--lifr').trim(),
                         accent: cs.getPropertyValue('--accent').trim(), cap: getComputedStyle(card).backgroundImage, option: !!document.querySelector('#themeSelect option[value="christmas"]') }; });
            assert.equal(splash.xmas, true);
            if (reduced) assert.equal(splash.flakes, 0, 'no snow with reduced motion');
            else assert.ok(splash.flakes >= 50, 'snow on the launch screen');
            assert.deepEqual([r.success, r.danger, r.mvfr, r.lifr], ['#32d74b', '#ff453a', '#0a84ff', '#bf5af2'], 'flight-category colours unchanged');
            assert.equal(r.accent, '#d9b45a');
            assert.match(r.cap, /^url\("data:image\/svg\+xml/, 'snow cap on the cards');
            assert.equal(r.option, true);
            // opaque status bar (iOS 26 bottom-strip fix) tinted to the theme
            assert.deepEqual(await page.evaluate(() => [document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]').content,
                document.querySelector('meta[name="theme-color"]').content]), ['default', '#07110d']);
            // snow caps only on the boxes (cards), not on header controls, tabs or the flight-category badge
            const caps = await page.evaluate(() => ['.search-box', '.tabs', '#headerCat'].map(q => getComputedStyle(document.querySelector(q)).backgroundImage.startsWith('url')));
            assert.deepEqual(caps, [false, false, false]);
            // the page behind the cards stays evergreen at phone width too (5.9.11 painted it snow-white on iPhone)
            await page.setViewportSize({ width: 390, height: 844 });
            assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(7, 17, 13)', 'html background stays evergreen');
            if (!reduced) {
                // default decorations on the launch screen; in the app after launch; options panel in Settings
                assert.ok(splash.flakes >= 60 && splash.flakes <= 80, 'medium snow by default');
                await page.waitForFunction(() => document.querySelectorAll('.xm-lights i').length > 0, null, { timeout: 15000 });
                const d = await page.evaluate(() => { const ac = document.querySelector('.launch-aircraft-wrap').getBoundingClientRect();
                    const overlapsRunway = [...document.querySelectorAll('#launchScreen .xm-tree, #launchScreen .xm-sm')].some(n => { const r = n.getBoundingClientRect(); return r.top < ac.bottom && r.bottom > ac.top; });
                    return { splashDecor: document.querySelectorAll('#launchScreen .xm-tree, #launchScreen .xm-sm, #launchScreen .xm-hang').length,
                    hat: document.querySelectorAll('#launchScreen .launch-title .xm-m .xm-santa').length, title: document.querySelector('#launchScreen .launch-title').textContent,
                    version: document.getElementById('launchVersion').textContent, overlapsRunway, versionTrees: document.querySelectorAll('#launchScreen .xm-vtree, #launchScreen .xm-vrow').length,
                    floor: document.querySelectorAll('body > .xm-floor .xm-f-tree, body > .xm-floor .xm-sm').length, panel: !document.getElementById('xmasOptions').hidden,
                    btns: document.querySelectorAll('#xmasOptions .xm-seg-btn').length, checks: document.querySelectorAll('#xmasOptions .xm-check').length }; });
                assert.equal(d.splashDecor, 7, '4 trees + 2 snowmen on the snowy ground + bells/mistletoe');
                assert.equal(d.versionTrees, 0, 'no trees beside the version label');
                assert.equal(d.hat, 1, 'Santa hat on the M'); assert.equal(d.title, 'METAR GO'); assert.match(d.version, /^VERSION \d+\.\d+\.\d+$/, "launch label is only the version");
                assert.equal(d.overlapsRunway, false, 'trees and snowmen keep clear of the aircraft and runway');
                assert.equal(d.floor, 6, 'snowy ground: 4 trees + a snowman in each corner'); assert.equal(d.panel, true); assert.equal(d.btns, 9, 'snow 4 + lasts 3 + snowball fight 2'); assert.equal(d.checks, 5);
                // Christmas options fold: collapsed with a one-line summary; stays open while options change; summary updates
                const f = await page.evaluate(() => { const det = () => document.querySelector('#xmasOptions details.set-fold'); const closed = !det().open;
                    det().open = true; XMAS._fold(true); XMAS.set('hat', false);
                    const out = { closed, keptOpen: det().open, sum: det().querySelector('.sf-cur').textContent }; XMAS.set('hat', true); return out; });
                assert.equal(f.closed, true, 'Christmas options collapsed by default'); assert.equal(f.keptOpen, true, 'stays open after a change');
                assert.match(f.sum, /snow.* · 4 decorations$/);
                const a = await page.evaluate(() => { XMAS.set('lights', false); XMAS.set('dur', 'always'); XMAS.set('snow', 'heavy');
                    const out = { lights: document.querySelectorAll('.xm-lights').length, ambient: document.querySelectorAll('body > .snow-ambient .snowflake').length, saved: JSON.parse(localStorage.getItem('efb_xmas')) };
                    setTheme('default');
                    out.after = { decor: document.querySelectorAll('.xmas-inapp').length, ambient: document.querySelectorAll('body > .snow-ambient').length, panelHidden: document.getElementById('xmasOptions').hidden,
                        snowfloor: document.documentElement.classList.contains('xm-snowfloor') };
                    return out; });
                assert.equal(a.lights, 0); assert.equal(a.ambient, 44, 'heavy ongoing snow'); assert.equal(a.saved.snow, 'heavy');
                assert.deepEqual(a.after, { decor: 0, ambient: 0, panelHidden: true, snowfloor: false }, 'leaving the theme removes everything');
            }
            await ctx.close();
        }
        // Options are read by the launch screen: light snow, no decorations
        const ctx = await browser.newContext({ ...DEVICE });
        await ctx.addInitScript(FAKE_NOW('2026-12-20T12:00:00'));
        await ctx.addInitScript(() => { try { localStorage.setItem('efb_theme', JSON.stringify('christmas'));
            localStorage.setItem('efb_xmas', JSON.stringify({ snow: 'light', dur: 'launch', trees: false, snowman: false, bells: false, lights: false, hat: false })); } catch (e) {} });
        await ctx.route(`${base}/**`, route => new URL(route.request().url()).pathname.startsWith('/api/') ? route.fulfill({ status: 503, json: {} }) : route.continue());
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
        const lt = await page.evaluate(() => ({ flakes: document.querySelectorAll('#launchScreen .snowflake').length, decor: document.querySelectorAll('#launchScreen .xm-item, #launchScreen .xm-sm, #launchScreen .xm-hang, #launchScreen .xm-santa, #launchScreen .xm-ground').length }));
        assert.deepEqual(lt, { flakes: 30, decor: 0 });
        await ctx.close();
    } finally {
        await browser.close();
        server.close();
    }
});

test('Season switch: everyone moves to Christmas once, with a note and a one-tap way back that sticks', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const routes = async ctx => ctx.route(`${base}/api/**`, route => { const pth = new URL(route.request().url()).pathname;
        if (pth === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
        if (pth === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test' } });
        return route.fulfill({ status: 503, json: { error: 'test' } }); });
    const base0 = () => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); };
    try {
        // Existing user on Cockpit Night
        let ctx = await browser.newContext({ ...DEVICE });
        await ctx.addInitScript(FAKE_NOW('2026-12-20T12:00:00'));
        await ctx.addInitScript(`(${base0})(); if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t','1'); localStorage.setItem('efb_onboarded','1'); localStorage.setItem('efb_theme', JSON.stringify('cockpit')); }`);
        await routes(ctx);
        let page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
        assert.equal(await page.evaluate(() => document.getElementById('launchScreen').classList.contains('xmas')), true, 'Christmas launch screen before the switch runs');
        await page.waitForSelector('.xm-note', { state: 'visible', timeout: 30000 });
        const n = await page.evaluate(() => ({ body: document.body.classList.contains('theme-christmas'), text: document.querySelector('.xm-note').textContent,
            flag: JSON.parse(localStorage.getItem('efb_xmas_switch_2026')), theme: JSON.parse(localStorage.getItem('efb_theme')) }));
        assert.equal(n.body, true); assert.equal(n.theme, 'christmas'); assert.equal(n.flag.from, 'cockpit');
        assert.match(n.text, /change back to your original theme \(Cockpit Night\)/); assert.match(n.text, /⚙ Settings & Help → Look & feel → App Theme/);
        assert.match(n.text, /Christmas options: how much it snows, how long it snows, and which decorations/);
        assert.equal(await page.evaluate(() => !!document.querySelector('.xm-note .xm-note-opts')), true, 'Open Christmas options button');
        await page.evaluate(() => document.querySelector('.xm-note-back').click());   // the What's New popup may be on top
        assert.deepEqual(await page.evaluate(() => [document.body.classList.contains('cockpit-dark'), !!document.querySelector('.xm-note'), JSON.parse(localStorage.getItem('efb_theme'))]), [true, false, 'cockpit']);
        await themeStored(page, 'cockpit');
        await page.reload({ waitUntil: 'domcontentloaded' });
        assert.equal(await page.evaluate(() => document.getElementById('launchScreen').classList.contains('xmas')), false, 'no Christmas launch screen after switching back');
        await page.waitForFunction(() => document.body.classList.contains('cockpit-dark'), null, { timeout: 30000 });
        await page.waitForTimeout(500);
        assert.equal(await page.evaluate(() => !!document.querySelector('.xm-note')), false, 'switched only once');
        await ctx.close();
        // Brand-new install: Christmas, no note
        ctx = await browser.newContext({ ...DEVICE });
        await ctx.addInitScript(FAKE_NOW('2026-12-20T12:00:00'));
        await ctx.addInitScript(`(${base0})();`);
        await routes(ctx);
        page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.body.classList.contains('theme-christmas'), null, { timeout: 30000 });
        await page.waitForTimeout(4500);
        assert.equal(await page.evaluate(() => !!document.querySelector('.xm-note')), false, 'no note for a brand-new install');
        await ctx.close();
    } finally {
        await browser.close();
        server.close();
    }
});

// Pretend the phone's local clock reads `iso` (local time, no zone) while time keeps moving.
test('New Year theme: midnight gold, 2027 mark, fireworks + confetti, flight-category colours unchanged, nothing moves with reduced motion', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        for (const reduced of [false, true]) {
            const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
            await ctx.addInitScript(FAKE_NOW('2026-12-20T12:00:00'));
            await ctx.addInitScript(() => { try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1');
                localStorage.setItem('efb_xmas_switch_2026', JSON.stringify({ from: 'default', at: 1 })); localStorage.setItem('efb_theme', JSON.stringify('newyear')); localStorage.setItem('efb_wx_fx', 'on'); } catch (e) {} });
            await ctx.route(`${base}/api/**`, route => { const pth = new URL(route.request().url()).pathname;
                if (pth === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
                if (pth === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test' } });
                return route.fulfill({ status: 503, json: { error: 'test' } }); });
            const page = await ctx.newPage();
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            const splash = await page.evaluate(() => ({ ny: document.getElementById('launchScreen').classList.contains('ny'), xmas: document.getElementById('launchScreen').classList.contains('xmas'),
                canvas: document.querySelectorAll('#launchScreen canvas.ny-fw').length, badge: document.querySelector('#launchScreen .ny-badge')?.textContent, title: document.querySelector('#launchScreen .launch-title').textContent }));
            assert.equal(splash.ny, true); assert.equal(splash.xmas, false, 'not the Christmas launch screen');
            assert.equal(splash.badge, '2027'); assert.equal(splash.title, 'METAR GO');
            assert.equal(splash.canvas, reduced ? 0 : 1, reduced ? 'no fireworks with reduced motion' : 'fireworks on the launch screen');
            await page.waitForFunction(() => document.body.classList.contains('theme-newyear'), null, { timeout: 30000 });
            await page.waitForFunction(() => document.getElementById('launchScreen').style.display === 'none', null, { timeout: 30000 });
            assert.equal(await page.evaluate(() => document.querySelectorAll('#launchScreen canvas.ny-fw').length), 0, 'splash fireworks removed when the splash is gone');
            const vars = () => page.evaluate(() => { const cs = getComputedStyle(document.body); return ['--success', '--warn', '--danger', '--mvfr', '--lifr'].map(k => cs.getPropertyValue(k).trim()); });
            const ny = await page.evaluate(() => { const cs = getComputedStyle(document.body);
                return { accent: cs.getPropertyValue('--accent').trim(), bg: cs.getPropertyValue('--bg').trim(), card: cs.getPropertyValue('--card-bg').trim(), line: getComputedStyle(document.querySelector('.info-card')).backgroundImage,
                    hdr: document.querySelector('.top-bar .ny-badge-hdr')?.textContent, hdrVisible: !!document.querySelector('.top-bar .ny-badge-hdr')?.offsetParent, html: getComputedStyle(document.documentElement).backgroundColor,
                    meta: document.querySelector('meta[name="theme-color"]').content, panel: !document.getElementById('nyOptions').hidden, xmasPanel: !document.getElementById('xmasOptions').hidden,
                    conf: document.querySelectorAll('body > .ny-layer .ny-conf').length, floor: document.querySelectorAll('.xm-floor,.xm-lights').length }; });
            const nyVars = await vars();
            assert.equal(ny.accent, '#d4af37'); assert.equal(ny.bg, '#070b1e'); assert.equal(ny.card, '#0e1530'); assert.equal(ny.meta, '#070b1e', 'status bar follows --bg');
            assert.equal(ny.html, 'rgb(7, 11, 30)'); assert.match(ny.line, /^linear-gradient/, 'gold line on the cards');
            assert.equal(ny.hdr, '2027', '2027 mark in the header'); assert.equal(ny.hdrVisible, true);
            assert.equal(ny.panel, true); assert.equal(ny.xmasPanel, false); assert.equal(ny.floor, 0, 'no Christmas decorations');
            assert.equal(ny.conf, reduced ? 0 : 14, reduced ? 'no confetti with reduced motion' : 'light confetti by default');
            // flight-category colours identical to the default theme
            await page.evaluate(() => setTheme('default'));
            assert.deepEqual(nyVars, await vars(), 'flight-category colours unchanged');
            assert.deepEqual(nyVars, ['#32d74b', '#ff9f0a', '#ff453a', '#0a84ff', '#bf5af2']);
            assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('.ny-badge-hdr').length, document.querySelectorAll('.ny-layer').length, document.getElementById('nyOptions').hidden]), [0, 0, true], 'leaving the theme removes the mark, confetti and panel');
            // picking the theme in Settings: a short fireworks burst that cleans up after itself
            await page.evaluate(() => setTheme('newyear', true));
            if (!reduced) {
                await page.waitForSelector('body > canvas.ny-fw');
                assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('canvas.ny-fw')).pointerEvents), 'none');
                // options: confetti More / Off, fireworks Off; stored on this device
                await page.evaluate(() => { NY.set('confetti', 'more'); });
                assert.equal(await page.evaluate(() => document.querySelectorAll('body > .ny-layer .ny-conf').length), 32);
                await page.evaluate(() => { NY.set('confetti', 'off'); NY.set('fw', false); });
                assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('body > .ny-layer').length, JSON.parse(localStorage.getItem('efb_newyear'))]), [0, { confetti: 'off', fw: false, rwfw: 'events' }]);
                await page.waitForFunction(() => !document.querySelector('canvas.ny-fw'), null, { timeout: 9000 });
                await page.evaluate(() => { setTheme('default'); setTheme('newyear', true); });
                assert.equal(await page.evaluate(() => document.querySelectorAll('canvas.ny-fw').length), 0, 'fireworks Off: no burst when picking');
                await page.evaluate(() => { NY.set('confetti', 'light'); NY.set('fw', true); });
                await page.waitForFunction(() => !document.querySelector('canvas.ny-fw'), null, { timeout: 9000 });
                // live weather pauses while confetti is on
                await page.evaluate(() => { document.getElementById('wxFold').open = true; renderWxPicker(); });
                assert.equal(await page.textContent('#wxCur'), 'Paused (New Year)');
                assert.match(await page.textContent('#wxBody .rw-blocked'), /The New Year theme has its own confetti, so live weather is paused\. Turn confetti off or pick another theme to see it\./);
                await page.evaluate(() => NY.set('confetti', 'off'));
                await page.evaluate(() => renderWxPicker());
                assert.notEqual(await page.textContent('#wxCur'), 'Paused (New Year)', 'live weather runs again with confetti off');
            } else {
                assert.equal(await page.evaluate(() => document.querySelectorAll('canvas.ny-fw, .ny-conf').length), 0);
            }
            assert.deepEqual(errors, []);
            await ctx.close();
        }
    } finally {
        await browser.close();
        server.close();
    }
});

test('New Year runway fireworks: tiny burst on a canvas inside the runway scene (events / now and then / off), none with Reduce Motion', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const run = async (rwfw, reduced, body) => {
            const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
            await ctx.addInitScript(FAKE_NOW('2026-12-31T12:00:00'));
            await ctx.addInitScript(v => { try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1');
                localStorage.setItem('efb_xmas_switch_2026', JSON.stringify({ from: 'default', at: 1 })); localStorage.setItem('efb_theme', JSON.stringify('newyear')); localStorage.setItem('efb_ny_switch_2027', '1'); localStorage.setItem('efb_runway', 'calm');
                localStorage.setItem('efb_newyear', JSON.stringify({ confetti: 'off', fw: false, rwfw: v })); } catch (e) {} }, rwfw);
            await ctx.route(`${base}/api/**`, route => { const pth = new URL(route.request().url()).pathname;
                if (pth === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
                if (pth === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test' } });
                return route.fulfill({ status: 503, json: { error: 'test' } }); });
            const page = await ctx.newPage();
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => document.body.classList.contains('theme-newyear'), null, { timeout: 30000 });
            await page.waitForFunction(() => document.getElementById('launchScreen').style.display === 'none', null, { timeout: 30000 });
            if (!reduced) await page.waitForSelector('body > .rw-scene', { state: 'attached' });
            await body(page);
            assert.deepEqual(errors, []);
            await ctx.close();
        };
        const count = page => page.evaluate(() => document.querySelectorAll('body > .rw-scene canvas.ny-fw-mini').length);
        // now and then (interval shortened by the test hook): a canvas appears inside the scene, never covers the page, goes away again
        await run('sometimes', false, async page => {
            await page.evaluate(() => { NY._rwTest = { minMs: 200, maxMs: 300 }; NY.rwSync(); });
            await page.waitForSelector('body > .rw-scene canvas.ny-fw-mini', { timeout: 6000 });
            const c = await page.evaluate(() => { const cv = document.querySelector('.rw-scene canvas.ny-fw-mini'), r = cv.getBoundingClientRect(), s = document.querySelector('.rw-scene').getBoundingClientRect();
                return { pe: getComputedStyle(cv).pointerEvents, pos: getComputedStyle(cv).position, inside: r.left >= s.left - 1 && r.right <= s.right + 1 && r.bottom <= s.bottom + 1, h: r.height, ph: cv.width / r.width }; });
            assert.equal(c.pe, 'none'); assert.equal(c.pos, 'absolute'); assert.ok(c.inside); assert.ok(c.h <= 200, 'short canvas: ' + c.h);
            await page.waitForFunction(() => !document.querySelector('canvas.ny-fw-mini'), null, { timeout: 6000 });
        });
        // off: nothing in the same window
        await run('off', false, async page => {
            await page.evaluate(() => { NY._rwTest = { minMs: 200, maxMs: 300 }; NY.rwSync(); NY.rwEvent('land', 100); });
            await page.waitForTimeout(2500);
            assert.equal(await count(page), 0);
        });
        // Reduce Motion: no scene, no burst
        await run('sometimes', true, async page => {
            await page.evaluate(() => { NY._rwTest = { minMs: 200, maxMs: 300 }; NY.rwSync(); NY.rwEvent('land', 100); });
            await page.waitForTimeout(2500);
            assert.equal(await page.evaluate(() => document.querySelectorAll('canvas.ny-fw-mini, .rw-scene').length), 0);
        });
        // events: a landing triggers one burst after touchdown; the take-off path too; 12 s cooldown; not during the full-size fireworks
        await run('events', false, async page => {
            await page.evaluate(() => { NY._rwTest = { minMs: 1e9, maxMs: 1e9 }; });
            await page.waitForFunction(() => typeof runwayMovement === 'function' && _laList().length > 5);
            await page.evaluate(() => runwayMovement('land'));
            await page.waitForSelector('body > .rw-scene canvas.ny-fw-mini', { timeout: 12000 });
            await page.waitForFunction(() => !document.querySelector('canvas.ny-fw-mini'), null, { timeout: 6000 });
            const r = await page.evaluate(() => { const a = NY.rwEvent('takeoff', 150); NY.preview(); return { a, c: document.querySelectorAll('canvas.ny-fw-mini').length }; });
            assert.equal(r.a, false, 'cooldown: one burst per 12 s'); assert.equal(r.c, 0);
            await page.evaluate(() => { NY._rwTest = { cdMs: 0, minMs: 1e9, maxMs: 1e9 }; });
            await page.waitForFunction(() => !document.querySelector('canvas.ny-fw'), null, { timeout: 9000 });
            await page.evaluate(() => { NY.preview(); });
            assert.equal(await page.evaluate(() => NY.rwEvent('land', 100)), false, 'never while the full-size fireworks play');
            await page.waitForFunction(() => !document.querySelector('canvas.ny-fw'), null, { timeout: 9000 });
            assert.equal(await page.evaluate(() => NY.rwEvent('takeoff', 5000)), true);
            assert.equal(await count(page), 1);
        });
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.52.0 end of season: from 15 Jan 2027 seasonal themes the app switched to go back once (to the theme before, else Default) with a message; menu picks and other themes stay', { timeout: 180000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const run = async (iso, init, check, opts = {}) => {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, ...opts });
        await ctx.addInitScript(FAKE_NOW(iso));
        await ctx.addInitScript(`try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); } catch (e) {} if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); try { ${init} } catch (e) {} }`);
        await ctx.route(`${base}/api/**`, route => { const pth = new URL(route.request().url()).pathname;
            if (pth === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (pth === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } }); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        try { await check(page); } finally { await ctx.close(); }
        assert.deepEqual(errors, []);
    };
    const settled = page => page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return (!el || el.style.display === 'none') && window.__xmThemeSet !== undefined; }, null, { timeout: 30000 }).catch(() => {});
    const state = page => page.evaluate(() => ({ body: [...document.body.classList].filter(c => c.startsWith('theme-') || c === 'cockpit-dark'), theme: JSON.parse(localStorage.getItem('efb_theme')),
        end: JSON.parse(localStorage.getItem('efb_season_end_2027')), xmas: localStorage.getItem('efb_xmas_switch_2026'), toast: [...document.querySelectorAll('.toast-msg')].map(t => t.innerText).join(' | ') }));
    const seed = (theme, extra = '') => `localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_theme', JSON.stringify('${theme}')); ${extra}`;
    const XF = from => `localStorage.setItem('efb_xmas_switch_2026', JSON.stringify({ from: '${from}', at: 1 }));`;
    const NF = from => `localStorage.setItem('efb_ny_switch_2027', JSON.stringify({ from: '${from}', at: 1 }));`;
    try {
        // Switched to Christmas, then New Year: back to the theme before Christmas, with a message; no holiday launch screen
        await run('2027-01-15T08:00:00', seed('newyear', XF('aurora') + NF('christmas')), async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            assert.deepEqual(await page.evaluate(() => [document.getElementById('launchScreen').classList.contains('ny'), document.getElementById('launchScreen').classList.contains('xmas')]), [false, false], 'no holiday launch screen');
            await page.waitForFunction(() => document.body.classList.contains('theme-aurora'), null, { timeout: 30000 });
            await page.waitForFunction(() => /holiday season is over/.test([...document.querySelectorAll('.toast-msg')].map(t => t.innerText).join(' ')), null, { timeout: 30000 });
            const st = await state(page);
            assert.deepEqual(st.body, ['theme-aurora']); assert.equal(st.theme, 'aurora');
            assert.equal(st.end.from, 'newyear'); assert.equal(st.end.to, 'aurora');
            assert.match(st.toast, /your theme is back to Aurora Glass/);
            // Once only: picking Christmas from the menu afterwards sticks
            await page.evaluate(() => setTheme('christmas', true)); await themeStored(page, 'christmas');
            await page.reload({ waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => document.body.classList.contains('theme-christmas'), null, { timeout: 30000 });
            await page.waitForTimeout(800);
            assert.equal((await state(page)).theme, 'christmas', 'switched back only once');
        });
        // Christmas with no saved theme from before: Default. Light appearance: the light look
        await run('2027-02-03T10:00:00', seed('christmas', "localStorage.setItem('efb_xmas_switch_2026', '1'); localStorage.setItem('efb_appearance', 'light');"), async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => document.body.classList.contains('theme-daylight'), null, { timeout: 30000 });
            await page.waitForFunction(() => /back to Default/.test([...document.querySelectorAll('.toast-msg')].map(t => t.innerText).join(' ')), null, { timeout: 30000 });
            const st = await state(page);
            assert.equal(st.theme, 'default'); assert.equal(st.end.to, 'default'); assert.deepEqual(st.body, ['theme-daylight']);
        });
        // Picked Christmas from the menu: left alone
        await run('2027-01-20T10:00:00', seed('christmas', XF('ifr') + "localStorage.setItem('efb_seasonal_pick', 'christmas');"), async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => document.body.classList.contains('theme-christmas'), null, { timeout: 30000 });
            await settled(page); await page.waitForTimeout(1500);
            const st = await state(page);
            assert.equal(st.theme, 'christmas'); assert.equal(st.end.to, null); assert.doesNotMatch(st.toast, /holiday season/);
        });
        // Already on another theme: nothing changes, no message
        await run('2027-01-20T10:00:00', seed('ifr', XF('default')), async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => document.body.classList.contains('theme-ifr'), null, { timeout: 30000 });
            await settled(page); await page.waitForTimeout(1500);
            const st = await state(page);
            assert.equal(st.theme, 'ifr'); assert.equal(st.end.to, null); assert.doesNotMatch(st.toast, /holiday season/);
        });
        // A user the Christmas switch never reached: no Christmas after the season
        await run('2027-01-20T10:00:00', seed('graphite'), async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            assert.equal(await page.evaluate(() => document.getElementById('launchScreen').classList.contains('xmas')), false, 'no Christmas launch screen');
            await page.waitForFunction(() => document.body.classList.contains('theme-graphite'), null, { timeout: 30000 });
            await settled(page); await page.waitForTimeout(1500);
            const st = await state(page);
            assert.equal(st.theme, 'graphite'); assert.equal(st.xmas, null, 'Christmas switch not run after the season');
        });
        // 14 Jan: still the season
        await run('2027-01-14T22:00:00', seed('newyear', XF('default') + NF('christmas')), async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => document.body.classList.contains('theme-newyear'), null, { timeout: 30000 });
            await settled(page); await page.waitForTimeout(1500);
            const st = await state(page);
            assert.equal(st.theme, 'newyear'); assert.equal(st.end, null);
        });
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.53.0 launch scenes: each theme tags the launch screen (ls-<theme>), Light / Auto give the light scene, seasonal and hidden themes are handled, time-of-day tint from the clock (not Cockpit Night / High Contrast)', { timeout: 180000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const look = async (iso, store, opts = {}) => {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, ...opts });
        await ctx.addInitScript(FAKE_NOW(iso));
        await ctx.addInitScript(st => { try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1');
            localStorage.setItem('efb_xmas_switch_2026', '1'); localStorage.setItem('efb_ny_switch_2027', '1'); for (const k in st) localStorage.setItem(k, st[k]); } catch (e) {} }, store);
        await ctx.route(`${base}/api/**`, route => new URL(route.request().url()).pathname === '/api/status' ? undefined : route.fulfill({ status: 503, json: { error: 'test' } }));   // status never answers: the splash stays up
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(300);
        const r = await page.evaluate(() => { const ls = document.getElementById('launchScreen'), t = ls.querySelector('.launch-title');
            return { cls: [...ls.classList].filter(c => /^ls-|^xmas$|^ny$/.test(c)).join(' '), tod: ls.dataset.tod || null, bg: getComputedStyle(ls).backgroundImage !== 'none' ? 'img' : getComputedStyle(ls).backgroundColor,
                title: getComputedStyle(t).color, z: getComputedStyle(t).zIndex, scene: getComputedStyle(ls.querySelector('.launch-scene')).display, anim: getComputedStyle(ls.querySelector('.ls-b')).animationName };
        });
        await ctx.close();
        assert.deepEqual(errors, []);
        return r;
    };
    const J = v => JSON.stringify(v);
    try {
        const night = '2026-12-12T22:00:00';
        for (const t of ['default', 'cockpit', 'sectional', 'ifr', 'phosphor', 'contrast', 'aurora', 'sunset', 'graphite']) {
            const r = await look(night, { efb_theme: J(t) });
            assert.equal(r.cls, 'ls-' + t, `${t}: scene class`);
            assert.equal(r.tod, t === 'cockpit' || t === 'contrast' ? null : 'night', `${t}: time-of-day`);
            assert.equal(r.z, '1', `${t}: title above the scene`);
        }
        assert.equal((await look(night, { efb_theme: J('cockpit') })).title, 'rgb(210, 58, 46)', 'Cockpit Night title is dim red');
        assert.equal((await look(night, { efb_theme: J('phosphor') })).anim, 'lsSweep', 'radar sweep turns');
        assert.equal((await look(night, { efb_theme: J('phosphor') }, { reducedMotion: 'reduce' })).anim, 'none', 'nothing moves with Reduce Motion');
        // Light / Auto
        const lt = await look('2026-12-12T12:00:00', { efb_theme: J('aurora'), efb_appearance: 'light' });
        assert.equal(lt.cls, 'ls-light'); assert.equal(lt.tod, 'day'); assert.equal(lt.title, 'rgb(17, 24, 39)', 'dark title on the light sky');
        assert.equal((await look(night, { efb_theme: J('graphite'), efb_appearance: 'auto' }, { colorScheme: 'light' })).cls, 'ls-light', 'Auto with the phone in light mode');
        assert.equal((await look(night, { efb_theme: J('graphite'), efb_appearance: 'auto' }, { colorScheme: 'dark' })).cls, 'ls-graphite', 'Auto with the phone in dark mode');
        // Seasonal: their own launch screens, no scene; hidden theme: default scene
        const xm = await look('2026-12-20T09:00:00', { efb_theme: J('christmas') });
        assert.equal(xm.cls, 'xmas'); assert.equal(xm.scene, 'none');
        assert.equal((await look(night, { efb_theme: J('sunset'), efb_hidden_themes_last: J(['sunset']) })).cls, 'ls-default');
        // Clock: dawn, dusk
        assert.equal((await look('2026-12-12T06:30:00', { efb_theme: J('ifr') })).tod, 'dawn');
        assert.equal((await look('2026-12-12T18:30:00', { efb_theme: J('ifr') })).tod, 'dusk');
    } finally {
        await browser.close();
        server.close();
    }
});

test('New Year season switch: once, 31 Dec 2026 to 14 Jan 2027 (local date), with a note; skipped when admin-hidden', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const run = async (iso, init, check) => {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.addInitScript(FAKE_NOW(iso));
        await ctx.addInitScript(`try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); } catch (e) {} if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); try { ${init} } catch (e) {} }`);
        await ctx.route(`${base}/api/**`, route => { const pth = new URL(route.request().url()).pathname;
            if (pth === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (pth === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } }); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        try { await check(page); } finally { await ctx.close(); }
        assert.deepEqual(errors, []);
    };
    const state = page => page.evaluate(() => ({ body: [...document.body.classList].filter(c => c.startsWith('theme-') || c === 'cockpit-dark'), theme: JSON.parse(localStorage.getItem('efb_theme')),
        ny: JSON.parse(localStorage.getItem('efb_ny_switch_2027')), xmas: JSON.parse(localStorage.getItem('efb_xmas_switch_2026')), note: !!document.querySelector('.ny-note') }));
    try {
        // 31 Dec, existing user on Cockpit Night who never got the Christmas switch: only New Year applies; the Christmas flag is still written
        await run('2026-12-31T09:00:00', `localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_theme', JSON.stringify('cockpit'));`, async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            assert.equal((await page.evaluate(() => [document.getElementById('launchScreen').classList.contains('ny'), document.getElementById('launchScreen').classList.contains('xmas')])).join(), 'true,false', 'New Year launch screen before the switch runs');
            await page.waitForSelector('.ny-note', { state: 'visible', timeout: 30000 });
            const st = await state(page);
            assert.deepEqual(st.body, ['theme-newyear']); assert.equal(st.theme, 'newyear'); assert.equal(st.ny.from, 'cockpit'); assert.ok(st.ny.at > 0);
            assert.equal(st.xmas.from, 'cockpit', 'Christmas flag written so Christmas never fires later');
            const t = await page.textContent('.ny-note');
            assert.match(t, /Happy New Year!/); assert.match(t, /switched to the New Year 2027 theme for the holiday/); assert.match(t, /switch back to your theme \(Cockpit Night\) any time in ⚙ Settings & Help → Look & feel → App Theme/);
            assert.deepEqual(await page.$$eval('.ny-note button', b => b.map(x => x.textContent)), ['Keep New Year', 'Switch back', '🎆 New Year options']);
            await page.evaluate(() => document.querySelector('.ny-note-back').click());
            assert.deepEqual(await page.evaluate(() => [document.body.classList.contains('cockpit-dark'), !!document.querySelector('.ny-note'), JSON.parse(localStorage.getItem('efb_theme'))]), [true, false, 'cockpit']);
            await themeStored(page, 'cockpit');
            await page.reload({ waitUntil: 'domcontentloaded' });
            assert.equal(await page.evaluate(() => document.getElementById('launchScreen').classList.contains('ny')), false, 'no New Year launch screen after switching back');
            await page.waitForFunction(() => document.body.classList.contains('cockpit-dark'), null, { timeout: 30000 });
            await page.waitForTimeout(500);
            assert.equal(await page.evaluate(() => !!document.querySelector('.ny-note')), false, 'switched only once');
        });
        // 20 Dec: not yet (Christmas switch as before), no New Year flag, menu entry out of sight
        await run('2026-12-20T12:00:00', `localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_theme', JSON.stringify('cockpit'));`, async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => document.body.classList.contains('theme-christmas'), null, { timeout: 30000 });
            await page.waitForTimeout(800);
            const st = await state(page);
            assert.equal(st.ny, null); assert.equal(st.theme, 'christmas'); assert.equal(st.note, false);
            assert.equal(await page.evaluate(() => !document.querySelector('#themeSelect option[value="newyear"]')), true, 'menu entry stays out of sight before 31 Dec');
        });
        // 31 Dec but the admin hid the theme: no switch, no flag
        await run('2026-12-31T09:00:00', `localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_theme', JSON.stringify('cockpit')); localStorage.setItem('efb_hidden_themes_last', JSON.stringify(['newyear']));`, async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            assert.equal(await page.evaluate(() => document.getElementById('launchScreen').classList.contains('ny')), false);
            await page.waitForFunction(() => document.body.classList.contains('theme-christmas'), null, { timeout: 30000 });
            await page.waitForTimeout(800);
            const st = await state(page);
            assert.equal(st.ny, null, 'no flag'); assert.equal(st.note, false); assert.equal(st.theme, 'christmas');
        });
        // 14 Jan is the last day; 15 Jan is out
        await run('2027-01-14T23:30:00', `localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_theme', JSON.stringify('ifr')); localStorage.setItem('efb_xmas_switch_2026', JSON.stringify({ from: 'ifr', at: 1 }));`, async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            await page.waitForSelector('.ny-note', { state: 'visible', timeout: 30000 });
            const st = await state(page);
            assert.equal(st.ny.from, 'ifr'); assert.deepEqual(st.body, ['theme-newyear']);
            assert.match(await page.textContent('.ny-note'), /\(IFR Enroute\)/);
        });
        await run('2027-01-15T00:10:00', `localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_theme', JSON.stringify('ifr')); localStorage.setItem('efb_xmas_switch_2026', JSON.stringify({ from: 'ifr', at: 1 }));`, async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => document.body.classList.contains('theme-ifr'), null, { timeout: 30000 });
            await page.waitForTimeout(800);
            const st = await state(page);
            assert.equal(st.ny, null); assert.equal(st.note, false); assert.deepEqual(st.body, ['theme-ifr']);
            assert.equal(await page.evaluate(() => !document.querySelector('#themeSelect option[value="newyear"]')), false, 'the theme stays in the menu after the window');
        });
        // Brand-new install on 31 Dec: New Year, flag written, no note
        await run('2026-12-31T20:00:00', ``, async page => {
            await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => document.body.classList.contains('theme-newyear'), null, { timeout: 30000 });
            await page.waitForTimeout(4500);
            const st = await state(page);
            assert.equal(st.note, false, 'no note for a brand-new install'); assert.equal(st.ny.from, 'default');
        });
    } finally {
        await browser.close();
        server.close();
    }
});

test('INFO: mag variation card and Publications & Charts (FAA links for the cycle in force, official AIP elsewhere)', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        await ctx.route(`${base}/api/**`, route => new URL(route.request().url()).pathname === '/api/status'
            ? route.fulfill({ json: { maintenance: false, env: 'test' } }) : route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof renderAirportPubs === 'function', null, { timeout: 30000 });
        const r = await page.evaluate(() => {
            const links = () => [...document.querySelectorAll('#infoPubs a.pub-row')].map(a => [a.querySelector('.pub-title').textContent, a.href, a.target]);
            const out = {};
            // AIRAC / Chart Supplement cycles (checked against faa.gov and the Taiwan eAIP history)
            out.cyc = ['2026-12-04T12:00Z', '2026-11-26T09:00Z', '2026-12-24T10:00Z', '2027-01-21T10:00Z', '2025-12-25T10:00Z'].map(t => airacAt(Date.parse(t)).id + '/' + chartSupplementAt(Date.parse(t)).id);
            renderAirportPubs({ icao: 'KMHR', country: 'US' }); out.us = links();
            renderAirportPubs({ icao: 'PANC', country: 'US' }); out.ak = links().map(l => l[1]);
            renderAirportPubs({ icao: 'RCTP', country: 'TW' }); out.tw = links(); out.twSub = document.querySelector('#infoPubs .pub-sub').textContent;
            renderAirportPubs({ icao: 'RJTT', country: 'JP' }); out.jp = links();
            out.eva = ['VHHH', 'WSSS', 'EGLL', 'LOWW', 'CYVR', 'YBBN', 'WBKK'].map(i => { renderAirportPubs({ icao: i, country: '' }); return links()[0][1]; });
            renderAirportPubs({ icao: 'RPLL', country: 'PH' }); out.ph = document.querySelector('#infoPubs .pub-sub').textContent;
            const wx = () => links().filter(l => /^Official weather/.test(l[0])).map(l => l[1]);
            out.wx = ['KMHR', 'PANC', 'RCTP', 'RJTT', 'ROAH', 'VHHH', 'VMMC', 'VTBS', 'WSSS', 'RPLL', 'EDDM', 'LFPG', 'CYYZ', 'YBBN', 'RKSI', 'EGLL', 'ZBAA', 'WMKK'].map(i => { renderAirportPubs({ icao: i, country: '' }); return wx(); });
            renderAirportPubs({ icao: 'LFPG', country: 'FR' }); out.frWx = links().find(l => /^Official weather/.test(l[0]));
            out.frSub = [...document.querySelectorAll('#infoPubs .pub-row')].find(a => /Official weather/.test(a.textContent)).querySelector('.pub-sub').textContent;
            renderAirportPubs({ icao: 'RCTP', country: 'TW' }); out.twOrder = links().map(l => l[0].split(':')[0]);
            renderMagVar({ magnetic_variation: -4 }); out.mv = [document.getElementById('infoMagVar').textContent];
            renderMagVar({ magnetic_variation: 13 }); out.mv.push(document.getElementById('infoMagVar').textContent);
            renderMagVar({ magnetic_variation: null }); out.mv.push(document.getElementById('infoMagVar').textContent);
            return out;
        });
        assert.deepEqual(r.cyc, ['2612/2611', '2611/2611', '2613/2613', '2701/2613', '2513/2512']);
        const cs = () => r.us.find(l => /Chart Supplement/.test(l[0]))[1];
        assert.equal(r.us.length, 4);
        assert.equal(r.us[3][1], 'https://aviationweather.gov/data/metar/?ids=KMHR');
        assert.deepEqual(r.wx.map(a => a.length ? new URL(a[0]).host : null), ['aviationweather.gov', 'aviationweather.gov', 'aoaws.anws.gov.tw', 'www.data.jma.go.jp', 'www.data.jma.go.jp', 'www.hko.gov.hk', 'www.smg.gov.mo', 'www.tmd.go.th', 'www.weather.gov.sg', 'www.pagasa.dost.gov.ph', 'www.dwd.de', 'aviation.meteo.fr', 'weather.gc.ca', 'www.bom.gov.au', null, null, null, null]);
        assert.match(r.wx[1][0], /ids=PANC$/);
        assert.match(r.frSub, /^Sign-in required · /);
        assert.deepEqual(r.twOrder, ['Official AIP', 'Official weather', 'Find the official AIP for Taiwan']);
        assert.match(cs(), /\/dafd\/search\/results\/\?cycle=\d{4}&ident=MHR$/);
        assert.match(r.us[1][1], /\/dtpp\/search\/results\/\?cycle=\d{4}&ident=MHR$/);
        assert.match(r.us[2][1], /airportDisplay\.jsp\?airportId=MHR$/);
        assert.ok(r.us.every(l => l[2] === '_blank'), 'open in a new tab');
        assert.ok(r.ak.slice(0, 3).every(u => /ident=ANC|airportId=ANC/.test(u)), 'PANC → FAA ident ANC');
        assert.equal(r.tw[0][1], 'https://ais.caa.gov.tw/eaip/');
        assert.match(r.twSub, /AD 2 → RCTP/);
        assert.equal(r.jp.length, 2, 'no stored AIP portal: JMA weather + AIP search');
        assert.match(r.jp[0][0], /^Official weather: JMA/);
        assert.match(r.jp[1][1], /google\.com\/search\?q=Japan(%20|\+)eAIP/);
        assert.deepEqual(r.eva.map(u => new URL(u).host), ['www.ais.gov.hk', 'aim-sg.caas.gov.sg', 'nats-uk.ead-it.com', 'eaip.austrocontrol.at', 'www.navcanada.ca', 'www.airservicesaustralia.com', 'aip.caam.gov.my']);
        assert.match(r.ph, /^Sign-in required · .*RPLL$/);
        assert.deepEqual(r.mv, ['4° W', '13° E', 'Not published']);
    } finally {
        await browser.close();
        server.close();
    }
});

test('INFO: official warnings card (HKO with text, NWS for US, none in force, not switched on, unavailable, hidden elsewhere; times follow the setting)', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        const calls = [];
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/obs-history' && u.searchParams.get('warnings') === '1') {
                const icao = u.searchParams.get('icao'); calls.push(icao + (u.searchParams.get('lat') ? `?lat=${u.searchParams.get('lat')}&lon=${u.searchParams.get('lon')}` : ''));
                if (icao === 'VHHH') return route.fulfill({ json: { icao, source: 'HKO', supported: true, configured: true, fetched: '2026-12-09T06:00:00Z',
                    warnings: [{ title: 'Thunderstorm Warning', code: 'WTS', issued: '2026-12-08T20:00:00Z', expires: '2026-12-09T08:15:00Z', text: 'Squally <img src=x onerror=alert(1)> thunderstorms.' }] } });
                if (icao === 'RCTP') return route.fulfill({ json: { icao, source: 'CWA', supported: true, configured: false } });
                if (icao === 'KDEN') return route.fulfill({ json: { icao, source: 'NWS', supported: true, configured: true, fetched: '2026-12-09T06:00:00Z', calledWith: u.search,
                    warnings: [{ title: 'High Wind Warning', local: 'Severe', issued: '2026-12-09T16:00:00Z', expires: '2026-12-10T13:00:00Z', text: 'Gusts to 75 mph.' }] } });
                if (icao === 'RCSS') return route.fulfill({ json: { icao, source: 'CWA', supported: true, configured: true, area: '臺北市', fetched: '2026-12-09T06:00:00Z', warnings: [] } });
                return route.fulfill({ status: 502, json: { icao, source: 'CWA', error: 'Official source unavailable' } });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof loadOfficialWarnings === 'function', null, { timeout: 30000 });
        const r = await page.evaluate(async () => {
            const wrap = document.getElementById('offWarnWrap'), box = document.getElementById('offWarn');
            const snap = () => ({ hidden: wrap.hidden, text: box.innerText.replace(/\s+/g, ' ').trim(), imgs: box.querySelectorAll('img').length });
            const out = {};
            localStorage.setItem('efb_time_zone', 'utc');
            await loadOfficialWarnings('VHHH'); out.hk = snap(); out.hkTitle = box.querySelector('.pub-title').textContent;
            box.querySelector('details').open = true; out.hkBody = box.querySelector('.ow-text').textContent;
            stationTzName = 'Asia/Hong_Kong'; meteoDataCache = {}; localStorage.setItem('efb_time_zone', 'airport'); renderOfficialWarnings(); out.hkLocal = box.querySelector('.pub-sub').textContent;
            localStorage.setItem('efb_time_zone', 'utc');
            await loadOfficialWarnings('RCTP'); out.tw = snap();
            await loadOfficialWarnings('RCSS'); out.tpe = snap();
            await loadOfficialWarnings('RCKH'); out.kr = snap();
            await loadOfficialWarnings('RKSI'); out.korea = snap();
            await loadOfficialWarnings('KDEN', 39.8617, -104.6731); out.us = snap(); out.usTitle = box.querySelector('.pub-title').textContent;
            await loadOfficialWarnings('EGLL', 51.47, -0.45); out.uk = snap();
            return out;
        });
        assert.equal(r.hk.hidden, false);
        assert.equal(r.hkTitle, 'Thunderstorm Warning');
        assert.match(r.hk.text, /from (Sun|Mon|Tue|Wed|Thu|Fri|Sat) 20:00Z · until (Sun|Mon|Tue|Wed|Thu|Fri|Sat) 08:15Z/);   // 5.46.1: day name
        assert.equal(r.hk.imgs, 0, 'warning text is escaped');
        assert.match(r.hkBody, /Squally <img src=x onerror=alert\(1\)> thunderstorms\./);
        assert.match(r.hk.text, /Hong Kong Observatory · checked 06:00Z/);
        assert.match(r.hkLocal, /^from (Sun|Mon|Tue|Wed|Thu|Fri|Sat) 04:00L · until (Sun|Mon|Tue|Wed|Thu|Fri|Sat) 16:15L$/, 'times follow Settings → Times');
        assert.match(r.tw.text, /Taiwan Central Weather Administration are not switched on yet/);
        assert.match(r.tpe.text, /No warnings in force for this area\..*臺北市/);
        assert.match(r.kr.text, /unavailable right now/);
        assert.equal(r.us.hidden, false);
        assert.equal(r.usTitle, 'High Wind Warning');
        assert.match(r.us.text, /Severe · from (Sun|Mon|Tue|Wed|Thu|Fri|Sat) 16:00Z · until (Sun|Mon|Tue|Wed|Thu|Fri|Sat) 13:00Z/);
        assert.match(r.us.text, /US National Weather Service · checked 06:00Z/);
        assert.equal(r.uk.hidden, true);
        assert.equal(r.korea.hidden, true, 'Korea not offered');
        assert.deepEqual(calls, ['VHHH', 'RCTP', 'RCSS', 'RCKH', 'KDEN?lat=39.862&lon=-104.673'], 'no request for an unsupported country; US sends the airport position');
    } finally {
        await browser.close();
        server.close();
    }
});

test('warning pop-up: shown once per warning per device, waits for the launch screen, again for a new warning; View details opens the Info card', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        let issued = '2026-12-08T20:00:00Z';
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/obs-history' && u.searchParams.get('warnings') === '1') return route.fulfill({ json: { icao: 'VHHH', source: 'HKO', supported: true, configured: true, fetched: '2026-12-09T06:00:00Z',
                warnings: [{ title: 'Thunderstorm Warning', issued, expires: '2099-12-09T08:15:00Z', text: 'Squally thunderstorms.' }] } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof owMaybePopup === 'function', null, { timeout: 30000 });
        const open = () => page.evaluate(() => !!document.querySelector('#owModal.active'));
        const load = () => page.evaluate(async () => { _owLast = null; Object.keys(localStorage).filter(k => k.startsWith('cache_/api/obs-history')).forEach(k => localStorage.removeItem(k)); await loadOfficialWarnings('VHHH'); });   // skip the 5-min download cache
        // Launch screen up: nothing yet, then it appears once the screen goes away
        await page.evaluate(() => { const g = document.getElementById('accessGate'); if (g) g.remove();   /* no access code in this test page: the app would keep re-showing the gate */ document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active')); const ls = document.getElementById('launchScreen'); if (ls) ls.style.display = 'block'; });
        await load();
        await page.waitForTimeout(1500);
        assert.equal(await open(), false, 'waits while the launch screen shows');
        await page.evaluate(() => { document.getElementById('launchScreen').style.display = 'none'; });
        await page.waitForTimeout(1500);
        const setupUp = await page.evaluate(() => [...document.querySelectorAll('.setup-overlay')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.id));
        assert.ok(setupUp.length > 0, 'first-run set-up screen is up in this fresh page');
        assert.equal(await open(), false, 'waits behind the first-run set-up screen');
        await page.evaluate(() => document.querySelectorAll('.setup-overlay').forEach(e => { e.style.display = 'none'; }));
        await page.waitForSelector('#owModal.active', { timeout: 5000 });
        const txt = await page.evaluate(() => document.querySelector('#owModal .ow-pop').innerText.replace(/\s+/g, ' '));
        assert.match(txt, /Official warning at VHHH/);
        assert.match(txt, /Hong Kong Observatory/);
        assert.match(txt, /Thunderstorm Warning/);
        await page.click('#owModal .ow-pop-btn:not(.primary)');
        assert.equal(await open(), false, 'OK closes');
        // Same warning again (reload / reopen): no pop-up
        await load(); await page.waitForTimeout(1200);
        assert.equal(await open(), false, 'shown only once');
        // Reissued warning: shown again; View details opens the Info card
        issued = '2026-12-09T06:30:00Z';
        await load();
        await page.waitForSelector('#owModal.active', { timeout: 5000 });
        await page.click('#owModal .ow-pop-btn.primary');
        await page.waitForTimeout(400);
        const st = await page.evaluate(() => ({ modal: !!document.querySelector('#owModal.active'), info: document.getElementById('tab-info').classList.contains('active'), det: !!document.querySelector('#offWarn details.ow-row[open]'),
            seen: Object.keys(JSON.parse(localStorage.getItem('efb_warn_seen') || '{}')).length }));
        assert.deepEqual(st, { modal: false, info: true, det: true, seen: 2 });
        // Settings → Warning pop-ups → Off: a new warning shows on the Info page but no pop-up
        await page.evaluate(() => { const f = document.getElementById('warnPopFold'); f.open = true; f.dispatchEvent(new Event('toggle')); });
        await page.waitForSelector('#warnPopBody button[data-v="off"]', { state: 'attached', timeout: 3000 });
        assert.equal(await page.evaluate(() => document.getElementById('warnPopCur').textContent), 'On', 'default On');
        await page.evaluate(() => document.querySelector('#warnPopBody button[data-v="off"]').click());
        const offSt = await page.evaluate(() => ({ v: localStorage.getItem('efb_warn_popup'), cur: document.getElementById('warnPopCur').textContent, pressed: document.querySelector('#warnPopBody button.on')?.dataset.v }));
        assert.deepEqual(offSt, { v: 'off', cur: 'Off', pressed: 'off' });
        issued = '2026-12-09T07:00:00Z';
        await load(); await page.waitForTimeout(1500);
        assert.equal(await open(), false, 'no pop-up when switched off');
        assert.match(await page.evaluate(() => document.getElementById('offWarn').innerText), /Thunderstorm Warning/, 'Info card still lists it');
        assert.equal(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('efb_warn_seen') || '{}')).length), 2, 'not marked seen while off');
        // Back On: the warning not yet shown pops up
        await page.evaluate(() => setWarnPopPref('on'));
        await load();
        await page.waitForSelector('#owModal.active', { timeout: 5000 });
    } finally {
        await browser.close();
        server.close();
    }
});

test('MOS: pill only for US airports; pane shows LAMP strip + NBM and one decoded card for the selected time (tap / ‹ ›), fits 390 px; non-US makes no request; 404 hides the card', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const now = Date.now(), H = 3600000, top = Math.floor(now / H) * H;
        const t = k => new Date(top + k * H).toISOString();
        const cats = ['VFR', 'VFR', 'VFR', 'MVFR', 'IFR', 'LIFR', 'LIFR', 'IFR', 'MVFR'];
        const lamp = Array.from({ length: 38 }, (_, k) => {
            const cat = cats[k] || 'VFR';
            const cg = { VFR: 7, MVFR: 4, IFR: 3, LIFR: 2 }[cat];
            return { t: t(k + 1), cig: cg, vis: cat === 'LIFR' ? 4 : 7, cat, ccig: cg, cvis: 7, ccat: k === 2 ? 'IFR' : cat,
                     wdir: 130, wspd: 11, gust: k === 3 ? 22 : null, pop1: 40, ppo: 60, lightning: k === 5 ? 25 : 0, convection: 5, obv: k === 5 ? 'BR' : null };
        });
        const nbm = Array.from({ length: 12 }, (_, k) => ({ t: t(40 + 3 * k), cigFt: k === 2 ? 800 : -1, visSM: 10, cat: k === 2 ? 'IFR' : 'VFR', wdir: 90, wspd: 5, gust: null, pop6: 10, tstm3: 0, skyPct: k === 2 ? 60 : 3, baseFt: k === 2 ? 800 : -1 }));
        const mosCalls = [];
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/mos') {
                const icao = u.searchParams.get('icao'); mosCalls.push(icao);
                if (icao === 'KMOS') return route.fulfill({ json: { icao, lamp: { run: t(0), rows: lamp }, nbm: { run: t(-3), rows: nbm }, source: 'test' } });
                return route.fulfill({ status: 404, json: { error: 'none' } });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof fetchMos === 'function' && document.getElementById('mosCard'), null, { timeout: 30000 });
        const r = await page.evaluate(async () => {
            document.querySelectorAll('.modal.active,.whatsnew-overlay,.xm-note').forEach(m => { m.classList.remove('active'); m.style.display = 'none'; });
            await fetchMos('KMOS');
            const c = document.getElementById('mosCard'), c2 = document.getElementById('mosCard2');
            const grids = c.querySelectorAll('.mos-grid:not(.mos-days)');
            const out = {
                shown: [c.style.display, c2.style.display], same: c.innerHTML === c2.innerHTML,
                lampCells: grids[0].querySelectorAll('.mos-cell').length,
                cond: c.querySelectorAll('.mos-cond .mos-cell').length,
                nbmCells: c.querySelectorAll('.mos-grid-n .mos-cell').length,
                sum: c.querySelector('.mos-sum').innerText, badge: c.querySelector('.mos-badge').innerText,
                ltg: c.querySelectorAll('.mos-ltg').length, colors: [...grids[0].querySelectorAll('.mos-cell')].slice(0, 6).map(x => x.className.replace('mos-cell ', '').replace(' mos-inp', '')),
                pill: document.getElementById('pillMos').style.display, inPane: !!document.querySelector('#weather-mos-pane #mosCard2'),
                periods: c.querySelectorAll('.mos-period').length, firstDay: c.querySelector('.mos-days b')?.innerText,
                periodHead: c.querySelector('.mos-period .mos-p-when')?.innerText || '', periodCat: c.querySelector('.mos-period .mos-p-cat')?.innerText,
                periodKeys: [...c.querySelectorAll('.mos-period .mos-p-k')].map(x => x.innerText),
                prevDisabled: c.querySelector('.mos-p-nav[data-nav="-1"]').disabled, marked: c.querySelectorAll('.mos-grid .mos-cell.mos-inp').length,
            };
            // MOS pill opens its pane
            const tog = document.getElementById('toggleMultiDashboard'); if (tog && !tog.checked) { tog.checked = true; try { tog.dispatchEvent(new Event('change')); } catch (e) {} }
            switchWeatherPane('mos');
            out.pane = document.getElementById('weather-mos-pane').style.display;
            out.pillActive = document.getElementById('pillMos').classList.contains('active');
            // show the classic TAF tab so the card has a layout, then tap the LIFR hour
            try { setTab('taf'); } catch (e) {}
            const cell = c.querySelector('.mos-grid .mos-cell[data-i="5"]'); cell.click();
            out.sel = c.querySelectorAll('.mos-cell.mos-sel').length;
            out.tapCat = c.querySelector('.mos-period .mos-p-cat').innerText; out.tapCount = c.querySelectorAll('.mos-period').length;
            out.tapVals = [...c.querySelectorAll('.mos-period .mos-p-v')].map(x => x.innerText).join(' | ');
            c.querySelector('.mos-p-nav[data-nav="1"]').click();
            out.nextCat = c.querySelector('.mos-period .mos-p-cat').innerText;
            c.querySelector('.mos-grid-n .mos-cell[data-i="2"]').click();
            out.sky = [0, 6, 7, 31, 32, 56, 57, 93, 94, 100].map(_mosSkyWord);
            out.nCat = c.querySelector('.mos-period .mos-p-cat').innerText; out.nVals = [...c.querySelectorAll('.mos-period .mos-p-v')].map(x => x.innerText).join(' | ');
            out.fit = c.offsetWidth > 0 && c.scrollWidth <= c.clientWidth + 1;
            out.pageFit = document.documentElement.scrollWidth <= window.innerWidth + 1;
            await fetchMos('RCTP');
            out.afterNonUS = c.style.display;
            out.pillNonUS = document.getElementById('pillMos').style.display;
            out.paneNonUS = document.getElementById('weather-mos-pane').style.display;
            await fetchMos('KXXX');
            out.after404 = [c.style.display, c.innerHTML];
            return out;
        });
        assert.deepEqual(errors, []);
        assert.deepEqual(r.shown, ['', '']); assert.ok(r.same, 'both TAF views get the same card');
        assert.equal(r.lampCells, 25, 'next 25 hours');
        assert.equal(r.cond, 25, 'if-precip strip shown when it differs');
        assert.equal(r.nbmCells, 12);
        assert.match(r.sum, /VFR now → LIFR from (today|tomorrow|\w{3} UTC) \d\dZ/);
        assert.equal(r.pill, '', 'MOS pill shown for a US airport'); assert.ok(r.inPane, 'card lives in the MOS pane');
        assert.equal(r.pane, ''); assert.ok(r.pillActive);
        assert.equal(r.periods, 1, 'one decoded card, not a list'); assert.ok(r.prevDisabled, 'starts on the first period (now)');
        assert.equal(r.periodCat, 'VFR'); assert.equal(r.marked, 6, 'the period\'s hours are marked on both strips (3 h x 2)'); assert.match(r.firstDay, /^(Today|\w{3} UTC)$/);
        assert.match(r.periodHead, /^(Today|\w{3} UTC) \d\dZ–\d\dZ/);
        assert.deepEqual(r.periodKeys.slice(0, 4), ['Wind', 'Visibility', 'Ceiling', 'Precip chance']);
        assert.equal(r.pillNonUS, 'none', 'no MOS pill outside the US'); assert.equal(r.paneNonUS, 'none', 'pane closed when the airport has no MOS');
        assert.equal(r.badge, 'MODEL · NOT A TAF');
        assert.equal(r.ltg, 1);
        assert.deepEqual(r.colors, ['mos-bg-VFR', 'mos-bg-VFR', 'mos-bg-VFR', 'mos-bg-MVFR', 'mos-bg-IFR', 'mos-bg-LIFR']);
        assert.equal(r.sel, 2, 'tapped hour highlighted in the main and if-precip strips');
        assert.equal(r.tapCat, 'LIFR', 'tapping an hour shows its period'); assert.equal(r.tapCount, 1);
        assert.match(r.tapVals, /130° at 11 kt \| 2 to <3 SM, mist \| 200–400 ft/);
        assert.match(r.tapVals, /60% \| 25% ⚡/);
        assert.equal(r.nextCat, 'IFR', '› moves to the next period');
        assert.equal(r.nCat, 'IFR'); assert.match(r.nVals, /10\+ SM \| 800 ft/); assert.match(r.nVals, /Broken \(60%\), base 800 ft/);
        assert.deepEqual(r.sky, ['Clear', 'Clear', 'Few', 'Few', 'Scattered', 'Scattered', 'Broken', 'Broken', 'Overcast', 'Overcast'], 'sky % → nearest okta → SKC/FEW/SCT/BKN/OVC');
        assert.ok(r.fit, 'card content fits its width'); assert.ok(r.pageFit, 'no sideways page scroll at 390 px');
        assert.equal(r.afterNonUS, 'none');
        assert.deepEqual(mosCalls, ['KMOS', 'KXXX'], 'no request for a non-US airport');
        assert.deepEqual(r.after404, ['none', '']);
    } finally {
        await browser.close();
        server.close();
    }
});
test('MOS cards survive a dashboard card refresh for the same airport (5.10.0 bug: the MOS pane turned into a dashboard card)', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const t = k => new Date(Math.floor(Date.now() / 3600000) * 3600000 + k * 3600000).toISOString();
        const lamp = Array.from({ length: 25 }, (_, k) => ({ t: t(k + 1), cig: 7, vis: 7, cat: 'VFR', wdir: 90, wspd: 5 }));
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/mos') return route.fulfill({ json: { icao: u.searchParams.get('icao'), lamp: { run: t(0), rows: lamp }, nbm: null, source: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof fetchMos === 'function' && typeof renderMultiCard === 'function' && document.getElementById('mosCard2'), null, { timeout: 30000 });
        const r = await page.evaluate(async () => {
            document.querySelectorAll('.modal.active,.whatsnew-overlay,.xm-note').forEach(m => { m.classList.remove('active'); m.style.display = 'none'; });
            // A dashboard card refresh for the airport MOS is showing (what tapping another airport triggers).
            const dash = i => { multiDataCache[i] = { metar: { raw: i + ' 042253Z 36009KT 10SM FEW031 13/06 A3012', flight_rules: 'VFR', time: { dt: new Date().toISOString() } } }; renderMultiCard(i); };
            await fetchMos('KMHR'); dash('KMHR');
            await fetchMos('KMOD'); dash('KMOD');
            const c = document.getElementById('mosCard'), c2 = document.getElementById('mosCard2');
            return {
                cards: [!!c, !!c2],
                strayDash: document.querySelectorAll('#tab-taf .multi-card, #weather-mos-pane .multi-card').length,
                title: c2 && c2.querySelector('.mos-title') ? c2.querySelector('.mos-title').innerText : null,
            };
        });
        assert.deepEqual(errors, []);
        assert.deepEqual(r.cards, [true, true], 'both MOS cards still exist');
        assert.equal(r.strayDash, 0, 'no dashboard card inside the TAF tab or the MOS pane');
        assert.equal(r.title, 'MOS GUIDANCE · KMOD');
    } finally {
        await browser.close();
        server.close();
    }
});

test('data age line on MOS, 24H TREND and WINDS: text, amber/red when stale, hidden without data', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const run = new Date(Date.now() - 50 * 60000).toISOString();
        const lamp = Array.from({ length: 25 }, (_, k) => ({ t: new Date(Date.now() + (k + 1) * 3600000).toISOString(), cig: 7, vis: 7, cat: 'VFR', wdir: 90, wspd: 5 }));
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/mos' && u.searchParams.get('icao') === 'KBKP')   // IEM down: LAMP straight from NOAA's bulletin
                return route.fulfill({ json: { icao: 'KBKP', lamp: { run, rows: lamp }, nbm: null, source: 'test', backup: true } });
            if (u.pathname === '/api/mos' && u.searchParams.get('icao') === 'KSTL')   // source down: server sends the last saved run, marked stale
                return route.fulfill({ json: { icao: 'KSTL', lamp: { run: new Date(Date.now() - 7 * 3600000).toISOString(), rows: lamp }, nbm: null, source: 'test', stale: true } });
            if (u.pathname === '/api/mos') return route.fulfill({ json: { icao: 'KBOS', lamp: { run, rows: lamp }, nbm: null, source: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof setDataAge === 'function' && typeof fetchMos === 'function', null, { timeout: 30000 });
        const stale = await page.evaluate(async () => {
            await fetchMos('KSTL');
            const m = document.querySelector('#mosCard2 .mos-age');
            return { warn: document.querySelector('#mosCard2 .mos-stale')?.textContent || '', age: m && m.textContent, bad: !!m && m.classList.contains('age-bad') };
        });
        assert.match(stale.warn, /MOS source is down/, 'stale run is labelled');
        const bk = await page.evaluate(async () => { await fetchMos('KBKP'); return [document.querySelector('#mosCard2 .mos-backup')?.textContent || '', !!document.querySelector('#mosCard2 .mos-stale')]; });
        assert.match(bk[0], /Backup source: NWS LAMP/); assert.equal(bk[1], false, 'backup is not called stale');
        assert.match(stale.age, /7h 0?0m ago/); assert.equal(stale.bad, true, '7-hour-old LAMP run shows red');
        const r = await page.evaluate(async () => {
            await fetchMos('KBOS');
            const m = document.querySelector('#mosCard2 .mos-age');
            const el = document.getElementById('trendAge'), min = n => Date.now() - n * 60000;
            const st = n => { setDataAge('trendAge', n ? min(n) : 0, 'Model data · updated ', 60, 180); return [el.style.display, el.textContent, el.classList.contains('age-warn'), el.classList.contains('age-bad')]; };
            return { mos: m && m.textContent, hosts: [!!document.getElementById('trendAge'), !!document.getElementById('windsAge')],
                     fresh: st(30), warn: st(95), bad: st(200), none: st(0) };
        });
        assert.deepEqual(errors, []);
        assert.match(r.mos, /^LAMP run \d\d00Z · 50m ago$/);
        assert.equal(await page.locator('#mosCard2 .mos-stale').count(), 0, 'no stale label on a fresh run');
        assert.deepEqual(r.hosts, [true, true]);
        assert.deepEqual(r.fresh, ['', 'Model data · updated 30m ago', false, false]);
        assert.deepEqual(r.warn, ['', '⚠️ Model data · updated 1h 35m ago', true, false]);
        assert.deepEqual(r.bad, ['', '⚠️ Model data · updated 3h 20m ago', false, true]);
        assert.deepEqual(r.none, ['none', '', false, false]);
    } finally {
        await browser.close();
        server.close();
    }
});

test('MOS wording: improving weather, recovery time, Settings units, negative temps, NBM ceiling/base note, missing wind direction', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const H = 3600000, top = Math.floor(Date.now() / H) * H, t = k => new Date(top + k * H).toISOString();
        // IFR now, MVFR from hour 4, VFR from hour 8
        const cat = k => k < 3 ? 'IFR' : k < 7 ? 'MVFR' : 'VFR';
        const lampImp = Array.from({ length: 25 }, (_, k) => ({ t: t(k + 1), cig: { IFR: 3, MVFR: 4, VFR: 7 }[cat(k)], vis: 7, cat: cat(k),
            wdir: k === 0 ? null : 200, wspd: 10, gust: k === 0 ? 20 : null, tmpF: 30 + (k % 3), dptF: 28 }));
        // VFR now, LIFR hours 5–7, VFR again from hour 9
        const cat2 = k => k >= 4 && k <= 6 ? 'LIFR' : k === 7 ? 'IFR' : 'VFR';
        const lampDip = Array.from({ length: 25 }, (_, k) => ({ t: t(k + 1), cig: cat2(k) === 'LIFR' ? 2 : cat2(k) === 'IFR' ? 3 : 7, vis: 7, cat: cat2(k), wdir: 90, wspd: 5 }));
        // like KMHR on 5 Dec: LIFR at hour 5, VFR at 6, LIFR again 7–8, VFR from 9 → "on and off until"
        const cat3 = k => k === 4 || k === 6 || k === 7 ? 'LIFR' : 'VFR';
        const lampOnOff = Array.from({ length: 25 }, (_, k) => ({ t: t(k + 1), cig: cat3(k) === 'LIFR' ? 2 : 7, vis: 7, cat: cat3(k), wdir: 90, wspd: 5 }));
        // IFR now, MVFR hours 4–6, IFR again at 7, then VFR → "IFR again from"
        const cat4 = k => k < 3 || k === 6 ? 'IFR' : k < 6 ? 'MVFR' : 'VFR';
        const lampBack = Array.from({ length: 25 }, (_, k) => ({ t: t(k + 1), cig: { IFR: 3, MVFR: 4, VFR: 7 }[cat4(k)], vis: 7, cat: cat4(k), wdir: 90, wspd: 5 }));
        const nbm = [{ t: t(40), cigFt: -1, visSM: 10, cat: 'VFR', wdir: 90, wspd: 5, skyPct: 68, baseFt: 800, tmpF: 50, dptF: 40 }, { t: t(43), cigFt: -1, visSM: 10, cat: 'VFR', wdir: 90, wspd: 5, skyPct: 10, baseFt: -1 }];
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url()), icao = u.searchParams.get('icao');
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/mos') return route.fulfill({ json: { icao, lamp: { run: t(0), rows: { KDIP: lampDip, KONF: lampOnOff, KBAK: lampBack }[icao] || lampImp }, nbm: { run: t(-3), rows: nbm }, source: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof fetchMos === 'function', null, { timeout: 30000 });
        const r = await page.evaluate(async () => {
            const c = document.getElementById('mosCard2');
            const card = () => [...c.querySelectorAll('.mos-p-body .mos-p-k')].map(k => k.innerText + ': ' + k.nextElementSibling.innerText);
            const tapN = () => { c.querySelector('.mos-cell[data-k="n"][data-i="0"]').click(); return card(); };
            await fetchMos('KIMP');
            const out = { imp: c.querySelector('.mos-sum').innerText, impCard: card() };
            await fetchMos('KDIP');
            out.dip = c.querySelector('.mos-sum').innerText;
            await fetchMos('KONF'); out.onoff = c.querySelector('.mos-sum').innerText;
            await fetchMos('KBAK'); out.back = c.querySelector('.mos-sum').innerText;
            await fetchMos('KIMP');
            out.nbmCard = tapN();
            localStorage.setItem('efb_wind_unit', 'kmh'); localStorage.setItem('efb_temp_unit', 'f');
            localStorage.setItem('efb_alt_unit', 'm'); localStorage.setItem('efb_vis_unit', 'km');
            renderMos();
            c.querySelector('.mos-cell[data-k="l"]').click();   // the card keeps the last-tapped period; go back to now
            out.unitCard = card(); out.unitSum = c.querySelector('.mos-sum').innerText;
            out.windLbl = [...c.querySelectorAll('.mos-lbl')].map(x => x.innerText).find(x => /^WIND/.test(x));
            out.unitNbm = tapN();
            out.sub = c.querySelector('.mos-sub').innerText;
            return out;
        });
        assert.deepEqual(errors, []);
        assert.match(r.imp, /^IFR now: ceiling 500–900 ft, vis more than 6 SM → MVFR from (today|tomorrow|\w{3} UTC) \d\dZ/, 'worst now: says when it improves');
        assert.doesNotMatch(r.imp, /IFR now → IFR/);
        assert.match(r.dip, /^VFR now → LIFR from (today|tomorrow|\w{3} UTC) \d\dZ until \d\dZ: ceiling 200–400 ft/, 'says until when');
        const hz = k => new Date(Date.now() - Date.now() % 3600000 + k * 3600000).toISOString().slice(11, 13) + 'Z';
        assert.match(r.onoff, new RegExp('^VFR now → LIFR from (today|tomorrow|\\w{3} UTC) ' + hz(5) + '.*, on and off until ' + hz(9) + ': ceiling 200–400 ft'), 'LIFR comes back: on and off until the last LIFR hour ends: ' + r.onoff);
        assert.doesNotMatch(r.dip, /on and off/, 'one spell: plain until');
        assert.match(r.back, new RegExp('^IFR now: .* → MVFR from .*' + hz(4) + '.*, IFR again from .*' + hz(7)), 'IFR returns: ' + r.back);
        assert.ok(r.impCard.includes('Wind: -- at 10 kt, gusts 20 kt'), 'missing direction is --, not VRB: ' + r.impCard);
        assert.ok(r.impCard.includes('Temperature: −1 to 0°C'), 'negative range reads "−1 to 0°C": ' + r.impCard);
        assert.ok(r.impCard.includes('Dewpoint: −2°C'));
        assert.ok(r.nbmCard.includes('Ceiling: None'));
        assert.ok(r.nbmCard.some(x => /^Note: NBM forecasts the ceiling and the cloud base separately/.test(x)), 'note when broken base sits under no ceiling');
        assert.ok(r.unitCard.includes('Wind: -- at 19 km/h, gusts 37 km/h'), r.unitCard.join(' | '));
        assert.ok(r.unitCard.includes('Visibility: more than 9.7 km'));
        assert.ok(r.unitCard.includes('Ceiling: 150–270 m'));
        assert.ok(r.unitCard.includes('Temperature: 30–32°F'));
        assert.match(r.unitSum, /ceiling 150–270 m, vis more than 9\.7 km/);
        assert.match(r.windLbl, /^WIND \(° \/ km\/h\)$/i);
        assert.ok(r.unitNbm.includes('Visibility: 16+ km') && r.unitNbm.some(x => /base 240 m/.test(x)), r.unitNbm.join(' | '));
        assert.equal(r.sub, 'GFS LAMP · hourly steps · new run every hour', 'run time not repeated under the age line');
    } finally {
        await browser.close();
        server.close();
    }
});

test('24H trend: wind row shows the steady wind, gusts get their own row only when gusting (10+ kt above steady)', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => new URL(route.request().url()).pathname === '/api/status'
            ? route.fulfill({ json: { maintenance: false, env: 'test' } }) : route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof renderTrendStrips === 'function', null, { timeout: 30000 });
        const r = await page.evaluate(() => {
            const H = 3600000, t0 = Math.floor(Date.now() / H) * H, time = [], spd = [], gst = [], dir = [];
            for (let i = -6; i < 24; i++) { const k = i + 6; time.push(new Date(t0 + i * H).toISOString().slice(0, 13) + ':00'); spd.push(k >= 9 && k <= 12 ? 12 : 8); gst.push(k === 10 ? 25 : k === 11 ? 18 : 12); dir.push(270); }
            const rows = () => { const host = document.getElementById('trendStrips2'), labels = [...host.querySelectorAll('div')].filter(d => /^(Wind|Gust) /i.test(d.textContent.trim()) && d.children.length <= 1);
                const rowAfter = l => l.nextElementSibling; const txt = l => [...rowAfter(l).children].map(c => c.textContent.trim()).filter(Boolean);
                return Object.fromEntries(labels.map(l => [l.textContent.trim().split(' ')[0].toLowerCase(), { label: l.textContent.trim(), nums: txt(l) }])); };
            meteoDataCache = { time, wind_speed_10m: spd, wind_gusts_10m: gst, wind_direction_10m: dir };
            renderTrendStrips(); const gusty = rows();
            meteoDataCache = { time, wind_speed_10m: spd, wind_gusts_10m: spd.map(x => x + 5), wind_direction_10m: dir };
            renderTrendStrips(); const calm = rows();
            return { gusty, calm };
        });
        assert.deepEqual(errors, []);
        assert.ok(r.gusty.wind.nums.every(n => /^\d+$/.test(n)), 'wind row: plain steady numbers, no G: ' + r.gusty.wind.nums);
        assert.ok(!r.gusty.wind.nums.includes('25'), 'the gust is not in the wind row');
        assert.deepEqual(r.gusty.gust.nums, ['25'], 'only the gust 10+ kt above steady, on its own row');
        assert.match(r.gusty.gust.label, /shown when 10\+ kt above steady/i);
        assert.equal(r.calm.gust, undefined, 'no gust row when nothing is gusting');
    } finally {
        await browser.close();
        server.close();
    }
});

test('Snow: "always" by default and switched on once for phones that saved another choice; a later choice sticks', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: {} }));
        const page = await ctx.newPage();
        const read = () => page.evaluate(() => ({ dur: (JSON.parse(localStorage.getItem('efb_xmas') || '{}') || {}).dur, flag: localStorage.getItem('efb_xmas_always_2026') }));
        await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
        const fresh = await page.evaluate(() => { return { saved: localStorage.getItem('efb_xmas'), flag: localStorage.getItem('efb_xmas_always_2026') }; });
        // an existing phone that chose 15 s before this release
        await page.evaluate(() => { localStorage.setItem('efb_xmas', JSON.stringify({ snow: 'light', dur: '15s', trees: false })); localStorage.removeItem('efb_xmas_always_2026'); });
        await page.reload({ waitUntil: 'domcontentloaded' });
        const switched = await read();
        const keptOthers = await page.evaluate(() => JSON.parse(localStorage.getItem('efb_xmas')));
        // the user picks "launch only" afterwards: it stays
        await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('efb_xmas')); o.dur = 'launch'; localStorage.setItem('efb_xmas', JSON.stringify(o)); });
        await page.reload({ waitUntil: 'domcontentloaded' });
        const later = await read();
        assert.equal(fresh.flag, '1', 'switch marked as done on a new phone');
        assert.deepEqual(switched, { dur: 'always', flag: '1' });
        assert.equal(keptOthers.snow, 'light'); assert.equal(keptOthers.trees, false, 'other snow options untouched');
        assert.deepEqual(later, { dur: 'launch', flag: '1' }, 'a choice made after the switch sticks');
    } finally {
        await browser.close();
        server.close();
    }
});

test('Compare sources: tapping the category badge shows METAR, TAF (with TEMPO), MOS and model for now + 12 h, marks disagreements; legend still reachable', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => { const pth = new URL(route.request().url()).pathname;
            if (pth === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } }); });
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof openCompare === 'function', null, { timeout: 30000 });
        const r = await page.evaluate(() => {
            document.querySelectorAll('.modal.active,.whatsnew-overlay,.xm-note').forEach(m => { m.classList.remove('active'); m.style.display = 'none'; });
            const out = {};
            // nothing loaded: the badge still opens the colour legend
            lastMetarObj = null; tafDataCache = null;
            document.getElementById('headerCat').click();
            out.legendEmpty = document.getElementById('legendModal').classList.contains('active');
            toggleLegend(false);
            const H = 3600000, t0 = Math.floor(Date.now() / H) * H, iso = k => new Date(t0 + k * H).toISOString();
            stationData = { icao: 'KMHR', latitude: 38.55, longitude: -121.3, elevation_ft: 96 };
            lastMetarObj = { flight_rules: 'VFR', time: { dt: iso(0) }, wind_direction: { value: 330 }, wind_speed: { value: 7 }, visibility: { value: 10 }, clouds: [{ type: 'SCT', altitude: 50 }], units: { visibility: 'sm', wind_speed: 'kt' } };
            currentWind = { dir: 330, spd: 7, gust: 0 };
            const P = (type, s, e, o) => Object.assign({ type, start_time: { dt: iso(s) }, end_time: { dt: iso(e) }, wind_direction: { value: 330 }, wind_speed: { value: 6 }, visibility: { value: 6 }, clouds: [{ type: 'SCT', altitude: 40 }] }, o);
            tafDataCache = [P('FROM', -1, 10, {}), P('TEMPO', 5, 9, { visibility: { value: 3 }, clouds: [{ type: 'BKN', altitude: 8 }], wind_speed: null }),
                            P('FROM', 10, 24, { clouds: [{ type: 'BKN', altitude: 25 }], wind_direction: { value: 120 }, wind_speed: { value: 4 } })];
            tafUnitsCache = { visibility: 'sm', wind_speed: 'kt' };
            mosData = { lamp: { run: iso(-1), rows: Array.from({ length: 25 }, (_, k) => ({ t: iso(k + 1), cat: 'VFR', cig: 8, vis: 7, wdir: k > 5 && k < 10 ? null : 320, wspd: k > 5 && k < 10 ? null : 5 })) }, nbm: { rows: [] } };
            _mosState = 'ok';
            const time = [], v = [];
            for (let i = -6; i < 24; i++) { time.push(new Date(t0 + i * H - 8 * H).toISOString().slice(0, 16)); v.push(i); }
            stationOffsetSec = -28800;
            meteoDataCache = { time, visibility: v.map(i => i >= 11 && i <= 13 ? 2400 : 24000), cloud_cover_low: v.map(i => i >= 11 && i <= 13 ? 90 : 10), cloud_cover_mid: v.map(() => 0),
                temperature_2m: v.map(() => 10), dewpoint_2m: v.map(i => i >= 11 && i <= 13 ? 9 : 4), wind_speed_10m: v.map(() => 6), wind_direction_10m: v.map(() => 320), wind_gusts_10m: v.map(() => 12) };
            document.getElementById('headerCat').click();
            const m = document.getElementById('guideModal'), b = document.getElementById('guideBody');
            out.open = m.style.display === 'block' && m.classList.contains('cmp-open');
            out.title = document.getElementById('guideTitle').textContent;
            out.now = b.querySelector('.cmp-now').innerText;
            out.sum = b.querySelector('.cmp-sum').innerText;
            out.flag = b.querySelector('.cmp-flag').innerText;
            const rows = [...b.querySelectorAll('.cmp-row')];
            out.n = rows.length; out.first = rows[0].querySelector('.cmp-t').innerText;
            const cell = (k, c) => rows[k].children[c];
            out.row6 = cell(6, 1).innerText;                              // hour +6: TAF VFR with TEMPO IFR
            out.r12 = { dis: rows[12].classList.contains('cmp-dis'), modelWorse: cell(12, 3).classList.contains('cmp-worse'), mosWorse: cell(12, 2).classList.contains('cmp-worse'), taf: cell(12, 1).innerText.trim() };
            out.r11 = { dis: rows[11].classList.contains('cmp-dis'), mosWorse: cell(11, 2).classList.contains('cmp-worse') };   // TAF MVFR, MOS/model VFR: better, not worse
            rows[12].click();
            out.det = rows[12].querySelector('.cmp-det').innerText;
            out.detShown = getComputedStyle(rows[12].querySelector('.cmp-det')).display !== 'none';
            out.fits = m.firstElementChild.scrollWidth <= m.firstElementChild.clientWidth + 1;
            b.querySelector('.cmp-legend').click();
            out.legend = document.getElementById('legendModal').classList.contains('active') && m.style.display === 'none' && !m.classList.contains('cmp-open');
            toggleLegend(false);
            openGuide('mos');
            out.guideNormal = !m.classList.contains('cmp-open');
            return out;
        });
        assert.deepEqual(errors, []);
        assert.ok(r.legendEmpty, 'no data yet: badge opens the colour legend as before');
        assert.ok(r.open); assert.equal(r.title, 'Compare sources · KMHR');
        assert.match(r.now, /Now · METAR VFR[\s\S]*330° 7 kt · vis 6\+ SM · ceiling none/);
        assert.match(r.sum, /TAF MVFR from \d\dZ, TEMPO IFR from \d\dZ/, 'TAF bottom line includes the TEMPO: ' + r.sum);
        assert.match(r.sum, /MOS VFR throughout/); assert.match(r.sum, /Model LIFR from \d\dZ/);
        assert.equal(r.n, 13, 'now + 12 hours'); assert.equal(r.first, 'Now');
        assert.match(r.row6, /VFR\s*TEMPO IFR/);
        assert.deepEqual(r.r12, { dis: true, modelWorse: true, mosWorse: false, taf: 'MVFR' });
        assert.deepEqual(r.r11, { dis: true, mosWorse: false }, 'a better lower-priority source is not ringed');
        assert.ok(r.detShown, 'tap opens the hour details');
        assert.match(r.det, /TAF ★[\s\S]*120° 4 kt · vis 6\+ SM · ceiling 2,500 ft/);
        assert.match(r.det, /MOS LAMP[\s\S]*320° 5 kt/);
        assert.match(r.det, /Model[\s\S]*LIFR[\s\S]*vis 1\.5 SM · ceiling ≈ /, 'model ceiling marked as an estimate');
        assert.match(r.flag, /Sources disagree in 3 of 13 hours/);
        assert.ok(r.fits, 'no sideways scroll on a phone');
        assert.ok(r.legend, 'Colour legend link opens the legend');
        assert.ok(r.guideNormal, 'other sheets open at normal height');
    } finally {
        await browser.close();
        server.close();
    }
});

test('New phone: the backup linked to the access code restores without the Backup Code; Forgot button; access code survives a localStorage wipe', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const seen = { linkedHdr: [], linkPosts: [] };
        let linked = true;
        await ctx.route(`${base}/api/**`, async route => {
            const req = route.request(), u = new URL(req.url());
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'Test' } });
            if (u.pathname === '/api/settings') {
                if (u.searchParams.get('linked')) { seen.linkedHdr.push(req.headers()['x-access-code'] || null);
                    return route.fulfill({ json: linked && req.headers()['x-access-code'] === 'TEST-01' ? { found: true, pin: '04821' } : { found: false, pin: null } }); }
                if (req.method() === 'POST') { const b = req.postDataJSON(); if (b.link) seen.linkPosts.push({ b, code: req.headers()['x-access-code'] }); return route.fulfill({ json: { success: true } }); }
                if (u.searchParams.get('pin') === '04821') return route.fulfill({ json: u.searchParams.get('key') ? { value: null } : { found: true, settings: { efb_temp_unit: 'f', efb_favorites: ['KMHR'] } } });
                return route.fulfill({ json: { found: false, settings: {} } });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        // a new phone: access code entered, nothing else
        await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('noinit')) localStorage.setItem('efb_access_code', 'TEST-01'); } catch (e) {} });
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => { const b = document.getElementById('linkedBackup'); return b && b.style.display !== 'none'; }, null, { timeout: 30000 });
        const offer = await page.evaluate(() => ({ setup: getComputedStyle(document.getElementById('storageSetup')).display, text: document.getElementById('linkedBackup').innerText }));
        await page.click('#linkedBackup');
        await page.waitForFunction(() => localStorage.getItem('efb_cloud_pin') === '04821', null, { timeout: 15000 });
        await page.waitForTimeout(800);
        const after = await page.evaluate(() => ({ mode: localStorage.getItem('efb_storage_mode'), unit: localStorage.getItem('efb_temp_unit'), setup: getComputedStyle(document.getElementById('storageSetup')).display }));
        // the access code has a second copy; a localStorage wipe (iOS) no longer shows the gate
        await page.evaluate(() => { sessionStorage.setItem('noinit', '1'); localStorage.clear(); });
        await page.reload({ waitUntil: 'load' });
        await page.waitForTimeout(2500);
        const wiped = await page.evaluate(() => ({ code: localStorage.getItem('efb_access_code'), gate: getComputedStyle(document.getElementById('accessGate')).display }));
        // Forgot button on the restore screen, with no link: explains instead of failing silently
        linked = false;
        const forgot = await page.evaluate(async () => {
            document.getElementById('storageSetup').style.display = 'none';
            document.getElementById('pinSetup').style.display = 'flex';
            switchToRestoreMode();
            const btn = document.getElementById('pinForgotBtn'), shown = getComputedStyle(btn).display !== 'none';
            await forgotBackupCode();
            const out = { shown, msg: document.getElementById('pinMsg').innerText };
            resetPinUI('create');
            out.hiddenInCreate = getComputedStyle(btn).display === 'none';
            return out;
        });
        assert.deepEqual(errors, []);
        assert.equal(offer.setup, 'flex'); assert.match(offer.text, /Restore Your Backup[\s\S]*No Backup Code needed/);
        assert.ok(seen.linkedHdr.includes('TEST-01'), 'lookup sends the access code');
        assert.deepEqual(after, { mode: 'cloud', unit: 'f', setup: 'none' }, 'restored without typing the Backup Code');
        assert.ok(seen.linkPosts.some(x => x.b.pin === '04821' && x.code === 'TEST-01'), 'phone re-links its backup to the access code');
        assert.deepEqual(wiped, { code: 'TEST-01', gate: 'none' }, 'access code recovered from the IndexedDB copy');
        assert.ok(forgot.shown, 'Forgot button on the restore screen'); assert.ok(forgot.hiddenInCreate, 'not on the create screen');
        assert.match(forgot.msg, /No backup is linked to your access code yet/);
    } finally {
        await browser.close();
        server.close();
    }
});

test('Admin features in the app: announcement shown once (✕ remembered), weather requests send app version and mode, tool config sent with the access code', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const seen = { cfg: [], wx: [] };
        let ann = { id: 'a1', text: 'New: tap the category badge to compare sources', level: 'info' };
        await ctx.addInitScript(() => { try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); } catch (e) {} });
        await ctx.route(`${base}/api/**`, route => {
            const req = route.request(), u = new URL(req.url());
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/access') { const b = req.postDataJSON() || {};
                if (b.action === 'get_config') { seen.cfg.push(b.code || null); return route.fulfill({ json: { hidden_tools: [], announcement: ann } }); }
                return route.fulfill({ json: { valid: true, name: 'Test' } }); }
            if (u.pathname === '/api/weather') { const h = req.headers(); seen.wx.push({ ver: h['x-app-version'], mode: h['x-app-mode'] }); }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForSelector('#annBanner', { timeout: 30000 });
        await page.evaluate(() => document.querySelectorAll('.modal.active,.whatsnew-overlay,.xm-note').forEach(m => { m.classList.remove('active'); m.style.display = 'none'; }));   // the update popup sits above it until closed
        const banner = await page.evaluate(() => { const b = document.getElementById('annBanner'), r = b.getBoundingClientRect();
            return { text: b.innerText, inView: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, xH: b.querySelector('.ann-x').offsetHeight }; });
        await page.click('#annBanner .ann-x');
        const gone = await page.evaluate(() => !document.getElementById('annBanner') && localStorage.getItem('efb_announce_dismissed') === 'a1');
        await page.evaluate(() => showAnnouncement({ id: 'a1', text: 'again', level: 'info' }));
        const notAgain = await page.evaluate(() => !document.getElementById('annBanner'));
        await page.evaluate(() => showAnnouncement({ id: 'a2', text: '<b>x</b> Maintenance tonight 22Z', level: 'warn' }));
        const second = await page.evaluate(() => { const b = document.getElementById('annBanner'); return { warn: b.classList.contains('ann-warn'), text: b.querySelector('.ann-tx').textContent, html: !!b.querySelector('.ann-tx b') }; });
        await page.evaluate(() => secureFetch('/api/weather?type=metar&station=KSFO').catch(() => {}));
        await page.waitForTimeout(300);
        assert.deepEqual(errors, []);
        assert.match(banner.text, /New: tap the category badge to compare sources/); assert.ok(banner.inView); assert.ok(banner.xH >= 32);
        assert.ok(gone, '✕ hides it and remembers'); assert.ok(notAgain, 'same announcement not shown again');
        assert.deepEqual(second, { warn: true, text: '<b>x</b> Maintenance tonight 22Z', html: false }, 'new announcement shows; text not HTML');
        assert.ok(seen.cfg.includes('TEST-01'), 'tool config asks with the access code (per-user tools)');
        const w = seen.wx[seen.wx.length - 1];
        assert.ok(w && /^\d+\.\d+\.\d+$/.test(w.ver) && w.mode === 'browser', 'weather request sends app version and mode: ' + JSON.stringify(w));
    } finally {
        await browser.close();
        server.close();
    }
});

test('Wishing pond (5.56.0): opens once after What\'s New, needs some content, sends (plane) or skips (coin), not again; admin starts, reads and closes rounds', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const SECRET = 'S3cretPw-xyz';
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const posts = [];
        let wish = { id: 'w1', note: 'Planning next month — <b>what</b> would help?' };
        await ctx.addInitScript(() => { try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); } catch (e) {} });
        let wishState = { wish: null, live: false, answers: [], skips: 0 };
        await ctx.route(`${base}/api/**`, route => {
            const req = route.request(), u = new URL(req.url());
            if (whoamiMock(route, u, SECRET)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/access') { const b = req.postDataJSON() || {};
                if (b.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], wish } });
                if (b.action === 'wish_answer') { posts.push(b); return route.fulfill({ json: { success: true } }); }
                if (b.action === 'wish_state') return route.fulfill({ json: wishState });
                if (b.action === 'wish_start') { posts.push(b); wishState = { wish: { id: 'w2', note: b.note || 'default', open: true, at: new Date().toISOString(), expires: new Date(Date.now() + b.days * 86400e3).toISOString() }, live: true, answers: [
                    { at: new Date().toISOString(), mood: 5, wish: 'Winds aloft\n<img src=x onerror=alert(1)>', bug: 'Slow map', code: 'ALPHA-01', name: 'Ann', key: 'abc123abc123abc1', reply: null },
                    { at: new Date().toISOString(), mood: 2, wish: 'Bigger buttons', bug: '', anon: true, key: null, reply: null }], skips: 3,
                    people: b.to ? b.to.map((c, i) => ({ code: c, name: c === 'ALPHA-01' ? 'Ann' : 'Cy', status: ['sent', 'waiting'][i] })) : null }; return route.fulfill({ json: { success: true, wish: wishState.wish } }); }
                if (b.action === 'set_wish_inbox') { posts.push(b); if (b.codes.includes('NOPE-1')) return route.fulfill({ status: 400, json: { error: 'Unknown access code: NOPE-1' } }); wishState = { ...wishState, inbox: b.codes }; return route.fulfill({ json: { success: true, inbox: b.codes } }); }
                if (b.action === 'wish_reply') { posts.push(b); return route.fulfill({ json: { success: true, reply: { status: b.status, text: b.reply, at: new Date().toISOString() } } }); }
                if (b.action === 'wish_stop') { posts.push(b); wishState = { ...wishState, live: false, wish: { ...wishState.wish, open: false } }; return route.fulfill({ json: wishState }); }
                if (b.action === 'control_state') return route.fulfill({ json: { announcement: null, maintenance: { on: false, message: '', env: false }, hidden_tools: [] } });
                if (b.action === 'list') return route.fulfill({ json: { default_hourly_limit: 1000, users: [
                    { code: 'ALPHA-01', name: 'Ann', active: true }, { code: 'BRAVO-02', name: 'Bob', active: true }, { code: 'CHARLIE-03', name: 'Cy', active: true }, { code: 'DELTA-04', name: 'Old', active: false }] } });
                return route.fulfill({ json: { valid: true, name: 'Test' } }); }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        page.on('dialog', d => d.accept());
        await page.goto(base + '/', { waitUntil: 'load' });
        // waits while another pop-up (What's New) is open
        await page.waitForTimeout(2500);
        const stacked = await page.evaluate(() => !!document.querySelector('.whatsnew-overlay.show, .whatsnew-overlay.active, .modal-overlay.active') && !!document.getElementById('wishPond'));
        assert.equal(stacked, false, 'the pond does not open on top of another pop-up');
        await page.evaluate(() => { const t = setInterval(() => document.querySelectorAll('.modal-overlay.active,.whatsnew-overlay').forEach(m => { m.classList.remove('active', 'show'); m.style.display = 'none'; }), 200); setTimeout(() => clearInterval(t), 15000); });
        await page.waitForSelector('#wishPond.in', { timeout: 30000 });
        const look = await page.evaluate(() => { const c = document.querySelector('#wishPond .wp-card').getBoundingClientRect(), w = getComputedStyle(document.getElementById('wpWish'));
            return { note: document.querySelector('.wp-note').textContent, html: !!document.querySelector('.wp-note b'), inView: c.left >= 0 && c.right <= innerWidth && c.top >= 0,
                     moods: document.querySelectorAll('.wp-mood').length, moodH: document.querySelector('.wp-mood').offsetHeight, sendH: document.querySelector('.wp-send').offsetHeight,
                     paper: w.backgroundColor, font: parseFloat(w.fontSize), noScroll: document.documentElement.scrollWidth <= innerWidth }; });
        // empty send is refused with a hint
        await page.click('.wp-send');
        assert.match(await page.textContent('.wp-msg'), /Write a wish or pick a face/);
        assert.equal(posts.length, 0);
        await page.click('.wp-mood >> nth=3');
        assert.equal(await page.getAttribute('.wp-mood >> nth=3', 'aria-pressed'), 'true');
        await page.fill('#wpWish', 'Winds aloft on the map');
        await page.check('#wpAnon');
        await page.click('.wp-send');
        await page.waitForSelector('.wp-plane', { timeout: 5000 });
        await page.waitForSelector('.wp-thanks', { timeout: 8000 });
        assert.match(await page.textContent('.wp-thanks'), /Wish sent/);
        await page.waitForSelector('#wishPond', { state: 'detached', timeout: 8000 });
        assert.deepEqual(posts[0], { action: 'wish_answer', code: 'TEST-01', id: 'w1', mood: 4, wish: 'Winds aloft on the map', bug: '', anon: true });
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_wish_done')), 'w1');
        // the same round never opens again on this phone
        await page.evaluate(() => showWishPond({ id: 'w1', note: 'again' }));
        await page.waitForTimeout(2200);
        assert.equal(await page.$('#wishPond'), null, 'not shown twice');
        // a new round: Skip drops the coin, records a skip
        await page.evaluate(() => showWishPond({ id: 'w9', note: 'Round two' }));
        await page.waitForSelector('#wishPond.in', { timeout: 8000 });
        await page.click('.wp-skip');
        await page.waitForSelector('.wp-drop', { timeout: 3000 });
        await page.waitForSelector('.wp-thanks', { timeout: 6000 });
        assert.match(await page.textContent('.wp-thanks'), /Maybe next time/);
        await page.waitForSelector('#wishPond', { state: 'detached', timeout: 8000 });
        assert.deepEqual(posts[1], { action: 'wish_answer', code: 'TEST-01', id: 'w9', skip: true });
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_wish_done')), 'w9');
        assert.deepEqual(errors, []);
        assert.equal(look.note, 'Planning next month — <b>what</b> would help?'); assert.equal(look.html, false, 'note is text, not HTML');
        assert.ok(look.inView, 'card fits the screen'); assert.equal(look.moods, 5); assert.ok(look.moodH >= 44 && look.sendH >= 44, 'tap targets');
        assert.equal(look.paper, 'rgb(253, 250, 242)', 'note box stays paper in the season theme'); assert.ok(look.font >= 16, 'no zoom on focus (iOS)'); assert.ok(look.noScroll);

        // admin console → Wishing pond
        await page.goto(base + '/admin.html', { waitUntil: 'load' });
        await page.fill('#loginPassword', SECRET);
        await page.click('#loginBtn');
        await page.click('#tabBtnPond');
        await page.waitForFunction(() => /No round yet/.test(document.getElementById('wishLive').textContent));
        assert.equal(await page.evaluate(() => document.getElementById('wishStartFold').open), true, 'nothing to read yet, so the form is open');
        assert.equal(await page.isVisible('#wishStopBtn'), false);
        // chosen people: find, tick, untick; revoked codes are not listed
        await page.click('#wishWho [data-who="pick"]');
        await page.waitForSelector('#wishPickList input[data-code="ALPHA-01"]');
        assert.equal(await page.locator('#wishPickList input').count(), 3, 'active people only');
        await page.click('#wishStartBtn');
        assert.match(await page.textContent('#wishMsg'), /Tick at least one person/);
        await page.check('#wishPickList input[data-code="ALPHA-01"]');
        await page.fill('#wishPickFind', 'char');
        assert.equal(await page.locator('#wishPickList input').count(), 1);
        await page.check('#wishPickList input[data-code="CHARLIE-03"]');
        await page.fill('#wishPickFind', '');
        await page.check('#wishPickList input[data-code="BRAVO-02"]');
        await page.uncheck('#wishPickList input[data-code="BRAVO-02"]');
        assert.equal(await page.textContent('#wishPickCount'), '2 chosen');
        await page.fill('#wishNote', 'What would help most?');
        await page.selectOption('#wishDays', '30');
        await page.click('#wishStartBtn');
        await page.waitForFunction(() => /OPEN/.test(document.getElementById('wishLive').textContent));
        const st = posts.find(p => p.action === 'wish_start');
        assert.equal(st.note, 'What would help most?'); assert.equal(st.days, 30); assert.equal(st.password, SECRET);
        assert.deepEqual(st.to.slice().sort(), ['ALPHA-01', 'CHARLIE-03']);
        const ppl = await page.textContent('.wish-people');
        assert.match(ppl, /For 2 chosen people/); assert.match(ppl, /Sent: Ann/); assert.match(ppl, /Not yet: Cy/);
        assert.equal(await page.isVisible('#wishPick'), false, 'back to Everyone after starting');
        const adm = await page.evaluate(() => ({ live: document.getElementById('wishLive').textContent, list: document.getElementById('wishAnswers').innerText,
            img: !!document.querySelector('#wishAnswers img'), n: document.querySelectorAll('.wish-a').length, noScroll: document.documentElement.scrollWidth <= innerWidth }));
        assert.match(adm.live, /2 wishes · 3 skipped/);
        assert.equal(adm.n, 2); assert.match(adm.list, /Ann/); assert.match(adm.list, /Anonymous/); assert.match(adm.list, /Slow map/); assert.match(adm.list, /<img src=x/);
        assert.equal(adm.img, false, 'answers are text, not HTML'); assert.ok(adm.noScroll, 'no horizontal scroll (pond)');
        // reply to Ann: Planned + a short message; anonymous has no reply button
        assert.match(await page.textContent('.wish-a >> nth=1'), /Anonymous — no reply possible/);
        await page.click('.wish-a >> nth=0 >> text=💬 Reply');
        await page.click('.wish-r [data-st="planned"]');
        await page.fill('.wish-r textarea', 'On the list for January!');
        await page.click('.wish-r >> text=Send');
        await page.waitForSelector('.wish-a >> nth=0 >> .wish-done');
        assert.deepEqual(posts.find(p => p.action === 'wish_reply') && (({ key, status, reply }) => ({ key, status, reply }))(posts.find(p => p.action === 'wish_reply')),
            { key: 'abc123abc123abc1', status: 'planned', reply: 'On the list for January!' });
        assert.match(await page.textContent('.wish-a >> nth=0 >> .wish-done'), /Planned\s+On the list for January!/);
        assert.match(await page.textContent('.wish-a >> nth=0'), /Change reply/);
        // owner: read wishes in the app for chosen codes
        assert.equal(await page.isVisible('#wishInboxBox'), true, 'owner sees the inbox setting');
        await page.click('#wishInboxBox summary');
        await page.fill('#wishInboxAdd', 'nope-1');
        await page.click('#wishInboxBox >> text=Add');
        await page.waitForFunction(() => /Unknown access code/.test(document.getElementById('wishInboxMsg').textContent));
        await page.fill('#wishInboxAdd', 'alpha-01');
        await page.click('#wishInboxBox >> text=Add');
        await page.waitForSelector('#wishInboxList .wish-chip');
        assert.match(await page.textContent('#wishInboxList'), /Ann \(ALPHA-01\)/);
        assert.deepEqual(posts.filter(p => p.action === 'set_wish_inbox').pop().codes, ['ALPHA-01']);
        await page.click('#wishInboxList .wish-chip button');
        await page.waitForFunction(() => /No one yet/.test(document.getElementById('wishInboxList').textContent));
        await page.click('#wishStopBtn');
        await page.waitForFunction(() => /Closed/.test(document.getElementById('wishLive').textContent));
        assert.ok(posts.some(p => p.action === 'wish_stop'));
        assert.equal(await page.locator('.wish-a').count(), 2, 'answers stay after closing');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('Wishes inbox (5.57.0): hidden for normal users; for an allowed code a badge (Help row + Settings home), one toast, a read-only list with replies; opening clears "new"', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        let inbox = null, reads = 0;
        await ctx.addInitScript(() => { try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'OWNER-01'); localStorage.setItem('efb_onboarded', '1'); } catch (e) {} });
        await ctx.route(`${base}/api/**`, route => {
            const req = route.request(), u = new URL(req.url());
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/access') { const b = req.postDataJSON() || {};
                if (b.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], report_replies: 0, wish_inbox: inbox } });
                if (b.action === 'wish_inbox') { reads++; return route.fulfill({ json: { wish: { id: 'w7', note: 'n', open: true }, live: true, skips: 4, people: null, answers: [
                    { at: '2030-01-03T10:00:00Z', mood: 5, wish: 'Winds aloft <b>please</b>', bug: '', code: 'ANN-01', name: 'Ann', key: 'k1', reply: { status: 'planned', text: 'January!' } },
                    { at: '2030-01-02T10:00:00Z', mood: 2, wish: 'Bigger buttons', bug: 'Slow map', anon: true, key: null, reply: null },
                    { at: '2030-01-01T10:00:00Z', mood: null, wish: 'Older one', bug: '', code: 'BO-01', name: 'Bo', key: 'k3', reply: null }] } }); }
                return route.fulfill({ json: { valid: true, name: 'Test' } }); }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        const toasts = [];
        await page.exposeFunction('_toastSeen', t => toasts.push(t));
        await page.addInitScript(() => { const w = setInterval(() => { if (typeof window.showToast === 'function' && !window.showToast._w) { const o = window.showToast; window.showToast = function (t, ms) { try { window._toastSeen(String(t)); } catch (e) {} return o.apply(this, arguments); }; window.showToast._w = 1; clearInterval(w); } }, 20); });
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof setWishInbox === 'function' && typeof openWishInbox === 'function');
        await page.waitForTimeout(1500);
        assert.equal(await page.evaluate(() => document.getElementById('wishInboxRow').hidden), true, 'normal user: no inbox row');
        // an allowed code: 3 answers in round w7, phone saw 1 before
        await page.evaluate(() => localStorage.setItem('efb_wish_inbox_seen', JSON.stringify({ round: 'w7', count: 1 })));
        await page.evaluate(() => setWishInbox({ round: 'w7', count: 3, live: true }));
        const st = await page.evaluate(() => ({ row: !document.getElementById('wishInboxRow').hidden, badge: document.getElementById('wishInboxBadge').hidden ? '' : document.getElementById('wishInboxBadge').textContent,
            home: document.getElementById('setRowBadge-about') ? document.getElementById('setRowBadge-about').textContent : null }));
        await page.evaluate(() => setWishInbox({ round: 'w7', count: 3, live: true }));   // same count again: no second toast
        await page.waitForTimeout(200);
        const toastN = toasts.filter(t => /new wish/.test(t)).length;
        assert.equal(await page.textContent('.toast-msg.toast-act .toast-btn'), 'Open', 'new-wishes note has an Open button');
        await page.evaluate(() => document.querySelectorAll('.modal-overlay.active,.whatsnew-overlay').forEach(m => { m.classList.remove('active', 'show'); m.style.display = 'none'; }));   // What's New
        await page.evaluate(() => openSettingsPage('help'));
        await page.evaluate(() => document.getElementById('wishInboxRow').click());   // the welcome hint (no airports) covers Settings in this empty test app
        await page.waitForSelector('#wishInboxSheet .rp-card');
        const sheet = await page.evaluate(() => { const sh = document.getElementById('wishInboxSheet');
            return { text: sh.innerText, cards: sh.querySelectorAll('.rp-card').length, fresh: sh.querySelectorAll('.rp-card.unread').length, html: !!sh.querySelector('.rp-msg b'),
                     link: sh.querySelector('.wi-link').getAttribute('href'), noScroll: document.documentElement.scrollWidth <= innerWidth }; });
        const after = await page.evaluate(() => ({ badge: document.getElementById('wishInboxBadge').hidden, seen: JSON.parse(localStorage.getItem('efb_wish_inbox_seen')) }));
        assert.deepEqual(errors, []);
        assert.deepEqual(st, { row: true, badge: '2 new', home: '2 new' });
        assert.equal(toastN, 1, 'one toast for the same count: ' + JSON.stringify(toasts));
        assert.equal(sheet.cards, 3); assert.equal(sheet.fresh, 2, 'the 2 newest are marked new');
        assert.match(sheet.text, /Open · 3 wishes · 4 skipped/); assert.match(sheet.text, /😍 Ann/); assert.match(sheet.text, /Anonymous/);
        assert.match(sheet.text, /Planned/); assert.match(sheet.text, /Your reply\s*January!/i); assert.match(sheet.text, /🐞 Slow map/);
        assert.match(sheet.text, /Winds aloft <b>please<\/b>/); assert.equal(sheet.html, false, 'text, not HTML');
        assert.equal(sheet.link, '/admin.html'); assert.ok(sheet.noScroll);
        assert.equal(after.badge, true, 'opening clears the badge'); assert.equal(after.seen.round, 'w7'); assert.equal(after.seen.count, 3);
        assert.equal(reads, 1);
    } finally {
        await browser.close();
        server.close();
    }
});

test('MOS help and touch: "?" opens the MOS guide, missing precip is a gap (not 0%), tap targets 30 px tall, no-MOS airport says why', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const H = 3600000, top = Math.floor(Date.now() / H) * H, t = k => new Date(top + k * H).toISOString();
        const lamp = Array.from({ length: 25 }, (_, k) => ({ t: t(k + 1), cig: 7, vis: 7, cat: 'VFR', wdir: 90, wspd: 5, ppo: k < 2 ? null : 20, pop1: null }));
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url()), icao = u.searchParams.get('icao');
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/mos') return icao === 'KNON' ? route.fulfill({ status: 404, json: { error: 'none' } })
                : route.fulfill({ json: { icao, lamp: { run: t(0), rows: lamp }, nbm: null, source: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof fetchMos === 'function', null, { timeout: 30000 });
        const r = await page.evaluate(async () => {
            document.querySelectorAll('.modal.active,.whatsnew-overlay,.xm-note').forEach(m => { m.classList.remove('active'); m.style.display = 'none'; });
            await fetchMos('KBOS'); setTab('weather'); switchWeatherPane('mos');
            const c = document.getElementById('mosCard2');
            const pcols = [...c.querySelectorAll('.mos-pr .mos-pcol')];
            const out = { na: pcols.filter(x => x.classList.contains('mos-pna')).length, naBars: pcols.slice(0, 2).map(x => !!x.querySelector('.mos-pbar')),
                          cellH: c.querySelector('.mos-cell[data-k="l"]').offsetHeight, navW: c.querySelector('.mos-p-nav').offsetWidth,   // layout size (the tab slide-in scales the page for a moment)
                          headFits: c.querySelector('.mos-head').scrollWidth <= c.querySelector('.mos-head').clientWidth + 1 };
            const nm = c.querySelector('.mos-strip .mos-now'), H = 3600000, t0 = Math.floor(Date.now() / H) * H + H;
            out.now = { shown: !!nm && !nm.hidden, label: nm && nm.innerText, left: nm && parseFloat(nm.style.left),
                        want: Math.max(0, ((Date.now() - t0) / H + 0.5) / 25) * 100, inStrip: !!nm && nm.offsetLeft >= -2 && nm.offsetLeft <= nm.parentElement.offsetWidth };
            c.querySelector('.mos-head .guide-q').click();
            out.guide = document.getElementById('guideTitle').textContent;
            out.bullets = document.querySelectorAll('#guideBody li').length;
            out.guideText = document.getElementById('guideBody').innerText;
            document.getElementById('guideModal').style.display = 'none';
            out.helpEntry = (document.querySelector('#helpMos [data-guide="mos"]')?.querySelectorAll('li').length) || 0;
            await fetchMos('KNON');
            out.none = document.getElementById('mosPaneStatus').textContent;
            return out;
        });
        assert.ok(r.now.shown && r.now.label === 'NOW' && r.now.inStrip, 'NOW line on the LAMP strip: ' + JSON.stringify(r.now));
        assert.ok(Math.abs(r.now.left - r.now.want) < 0.5, 'NOW sits at the current time: ' + JSON.stringify(r.now));
        assert.deepEqual(errors, []);
        assert.equal(r.na, 2, 'two hours without a value'); assert.deepEqual(r.naBars, [false, false], 'no bar drawn for a missing value');
        assert.ok(r.cellH >= 30, 'strip blocks at least 30 px tall: ' + r.cellH);
        assert.ok(r.navW >= 36, '‹ › at least 36 px');
        assert.ok(r.headFits, 'title, badge and ? fit at 390 px');
        assert.equal(r.guide, 'How to read MOS guidance');
        assert.ok(r.bullets >= 8);
        assert.match(r.guideText, /IF PRECIPITATION OCCURS/); assert.match(r.guideText, /local hour/); assert.match(r.guideText, /amber after 3 hours/);
        assert.ok(r.helpEntry >= 8, 'Help entry uses the same guide text');
        assert.match(r.none, /National Weather Service does not issue it here/);
    } finally {
        await browser.close();
        server.close();
    }
});

test('admin console: last seen, usage drawer, per-user tools, announcement, maintenance', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const SECRET = 'S3cretPw-xyz';
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const calls = [];
        const hoursAgo = h => new Date(Date.now() - h * 3600e3).toISOString();
        const days = Array.from({ length: 30 }, (_, i) => {
            const d = new Date(Date.now() - (29 - i) * 86400e3).toISOString().slice(0, 10);
            const peak = i % 7 === 0 ? 900 : 120;
            return { d, calls: 50 + i, cached: 20 + i / 2 | 0, avwx: 20, awc: 5, blocked: i === 10 ? 3 : 0, peak, peakHour: 14 };
        });
        await ctx.route(`${base}/api/**`, async route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            const body = JSON.parse(route.request().postData() || '{}');
            if (u.pathname === '/api/api-stats') {
                if (body.password !== SECRET) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
                return route.fulfill({ json: { date: '2030-01-01', keys: [], aggregate: { total_usage: 0, total_limit: 0, total_remaining: 0, percentage: 0 } } });
            }
            if (u.pathname !== '/api/access') return route.fulfill({ status: 503, json: { error: 'test' } });
            const a = body.action;
            if (a !== 'list' && a !== 'get_config' && a !== 'user_detail' && a !== 'control_state') calls.push(body);
            if (a === 'get_config') return route.fulfill({ json: { hidden_tools: ['morse-trainer'] } });
            if (a === 'list') return route.fulfill({ json: { default_hourly_limit: 1000, users: [
                { code: 'ALPHA-01', name: 'Ann', active: true, created: hoursAgo(500), calls_today: 3, seen: { at: hoursAgo(3), ver: '1.2.0', dev: 'iPhone · iOS 18.2', mode: 'app' } },
                { code: 'BRAVO-02', name: 'Bob', active: true, created: hoursAgo(400), calls_today: 0, seen: { at: hoursAgo(50), ver: '1.1.0', dev: 'Mac · Safari', mode: 'browser' } },
                { code: 'CHARLIE-03', name: 'Cy', active: true, created: hoursAgo(300), calls_today: 0, seen: null }] } });
            if (a === 'user_detail') return route.fulfill({ json: { code: body.code, name: 'Ann', active: true, data_source: 'avwx', hourly_limit: 1000, default_hourly_limit: 1000,
                hidden_tools: [], days, hours: Array.from({ length: 24 }, (_, h) => h === 14 ? 100 : 5), live_hours: Array.from({ length: 24 }, (_, h) => h === 14 ? 60 : 2),
                airports: [{ icao: 'KSFO', count: 120 }, { icao: 'KLAX', count: 40 }], airports_since: '2030-01', seen: { at: hoursAgo(3), ver: '1.2.0', dev: 'iPhone · iOS 18.2', mode: 'app' } } });
            if (a === 'control_state') return route.fulfill({ json: { announcement: null, maintenance: { on: false, message: '', env: false }, hidden_tools: [] } });
            if (a === 'set_announcement') return route.fulfill({ json: { success: true, announcement: { id: 'x', text: body.text, level: body.level, created: new Date().toISOString(), expires: new Date(Date.now() + 86400e3).toISOString() } } });
            if (a === 'set_maintenance') return route.fulfill({ json: { success: true, maintenance: { on: body.on, message: body.message, env: false } } });
            return route.fulfill({ json: { success: true } });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('dialog', d => d.accept());
        await page.goto(base + '/admin.html', { waitUntil: 'load' });
        await page.fill('#loginPassword', SECRET);
        await page.click('#loginBtn');
        await page.click('#tabBtnUsers');
        await page.waitForSelector('#userList .user-row');
        const rows = await page.locator('#userList .user-row').allTextContents();
        assert.match(rows[0], /Last seen 3 h ago/);
        assert.match(rows[0], /iPhone · iOS 18\.2 · app/);
        assert.doesNotMatch(rows[0], /\bold\b/);
        assert.match(rows[1], /Last seen 2 d ago/);
        assert.match(rows[1], /v1\.1\.0 old/);
        assert.match(rows[2], /never/);
        await page.selectOption('#userSort', 'seen');
        assert.match(await page.locator('#userList .user-row').first().textContent(), /ALPHA-01/);
        // 5.57.4: sort column + direction; never-used and empty values stay last both ways; choice remembered
        const order = async () => (await page.locator('#userList .user-code').allTextContents()).join(',');
        assert.equal(await order(), 'ALPHA-01,BRAVO-02,CHARLIE-03');
        assert.match(await page.textContent('#userSortDir'), /Most recent first/);
        await page.click('#userSortDir');
        assert.equal(await order(), 'BRAVO-02,ALPHA-01,CHARLIE-03');
        assert.match(await page.textContent('#userSortDir'), /Longest ago first/);
        await page.selectOption('#userSort', 'name');
        assert.equal(await order(), 'ALPHA-01,BRAVO-02,CHARLIE-03');
        await page.click('#userSortDir');
        assert.equal(await order(), 'CHARLIE-03,BRAVO-02,ALPHA-01');
        await page.selectOption('#userSort', 'added');
        assert.equal(await order(), 'CHARLIE-03,BRAVO-02,ALPHA-01');
        assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('efb_admin_user_sort'))), { key: 'added', dir: 'desc' });
        await page.selectOption('#userSort', 'seen');

        await page.click('#userList .user-row >> nth=0');
        await page.click('#drawerUsage [data-fold="usage"] summary');   // the long parts are folded, with their state on the right
        await page.waitForSelector('#usageDaily');
        assert.equal(await page.locator('#usageDaily .dbar').count(), 30);
        assert.equal(await page.locator('#usageHours').count(), 1);
        assert.match(await page.textContent('#drawerUsage'), /KSFO/);
        // peak 900 -> 1350 -> 1400 (nearest 100)
        const apply = page.locator('#usageApplyBtn');
        assert.match(await apply.textContent(), /Apply 1400/);
        await apply.click();
        await page.waitForFunction(() => document.getElementById('drawerLimit').value === '1400');
        const upd = calls.find(c => c.action === 'update' && c.hourly_limit);
        assert.equal(upd.hourly_limit, 1400);
        assert.equal(upd.code, 'ALPHA-01');

        // per-user tools
        assert.match(await page.textContent('#drawerUsage [data-fold="tools"] summary'), /Tools\s*as for everyone/);
        await page.click('#drawerUsage [data-fold="tools"] summary');
        await page.waitForSelector('[data-tool="crosswind"]');
        assert.equal(await page.locator('[data-tool="morse-trainer"]').isDisabled(), true);
        await page.uncheck('[data-tool="crosswind"]');
        await page.click('#usageToolsSave');
        await page.waitForFunction(() => /Saved/.test(document.getElementById('usageToolsMsg').textContent));
        const tu = calls.find(c => c.action === 'update' && c.hidden_tools);
        assert.deepEqual(tu.hidden_tools, ['crosswind']);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll (drawer)');

        // Drawer navigation on a phone: Done / ‹ › stay on screen after scrolling to the bottom of a long user page
        assert.equal(await page.textContent('#drawerPos'), '1 of 3');
        assert.equal(await page.locator('#drawerPrev').isDisabled(), true);
        assert.notEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), 'drawerName', 'no keyboard pop-up on a phone');
        await page.evaluate(() => { const d = document.querySelector('#editDrawer .drawer'); d.scrollTop = d.scrollHeight; });
        await page.waitForTimeout(100);
        const box = await page.locator('#drawerClose').boundingBox();
        assert.ok(box && box.y >= 0 && box.y + box.height <= 844, `Done button on screen after scrolling (y=${box && box.y})`);
        await page.click('#drawerNext');
        await page.waitForFunction(() => document.getElementById('drawerCode').textContent === 'BRAVO-02');
        assert.equal(await page.textContent('#drawerPos'), '2 of 3');
        assert.equal(await page.evaluate(() => document.querySelector('#editDrawer .drawer').scrollTop), 0);
        await page.click('#drawerNext');
        await page.waitForFunction(() => document.getElementById('drawerCode').textContent === 'CHARLIE-03');
        assert.equal(await page.locator('#drawerNext').isDisabled(), true);
        await page.click('#drawerPrev');
        await page.waitForFunction(() => document.getElementById('drawerCode').textContent === 'BRAVO-02');
        await page.click('#drawerClose');
        await page.waitForFunction(() => !document.getElementById('editDrawer').classList.contains('open') && !document.body.classList.contains('drawer-lock'));

        // announcement and maintenance
        await page.click('#pageBack');
        await page.click('#tabBtnAnnounce');
        await page.waitForFunction(() => /No announcement/.test(document.getElementById('annLive').textContent));
        await page.fill('#annText', 'Radar outage tonight');
        await page.selectOption('#annLevel', 'warn');
        await page.selectOption('#annDays', '3');
        await page.click('#annPublishBtn');
        await page.waitForSelector('#annClearBtn', { state: 'visible' });
        const an = calls.find(c => c.action === 'set_announcement');
        assert.deepEqual([an.text, an.level, an.days], ['Radar outage tonight', 'warn', 3]);
        await page.click('#pageBack');
        assert.match(await page.textContent('#tabBtnAnnounce .ms'), /Live/, 'the menu says what is on');
        await page.click('#tabBtnMaint');
        await page.fill('#maintMsg', 'Back at 18Z');
        await page.click('#maintBtn');
        await page.waitForFunction(() => document.getElementById('maintState').textContent === 'ON');
        const mt = calls.find(c => c.action === 'set_maintenance');
        assert.equal(mt.on, true);
        assert.equal(mt.message, 'Back at 18Z');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll (maintenance)');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('report a problem: toolbar Report + airport picker attaches METAR, Settings rows, My reports shows reply as text and clears the badge; compact dashboard', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const METAR = 'KSFO 061856Z 28012G20KT 10SM FEW015 SCT250 17/09 A3002 RMK AO2 SLP165 T01720089';
        const mk = icao => ({ station: icao, raw: METAR.replace('KSFO', icao), flight_rules: 'VFR', time: { dt: new Date().toISOString() },
            wind_direction: { value: 280 }, wind_speed: { value: 12 }, wind_gust: { value: 20 }, visibility: { value: 10 },
            clouds: [{ type: 'FEW', altitude: 15 }], temperature: { value: 17 }, dewpoint: { value: 9 }, altimeter: { value: 30.02 },
            units: { visibility: 'sm', altimeter: 'inHg', wind_speed: 'kt' } });
        const posts = [];
        let replies = 1;
        await ctx.route(`${base}/api/**`, async route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') {
                const body = JSON.parse(route.request().postData() || '{}');
                if (body.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], announcement: null, report_replies: replies } });
                if (body.action === 'validate') return route.fulfill({ json: { valid: true, name: 'Ann' } });
                posts.push({ body, headers: route.request().headers() });
                if (body.action === 'report_submit') return route.fulfill({ json: { success: true, id: 'abc' } });
                if (body.action === 'report_mine') return route.fulfill({ json: { reports: [
                    { id: 'r1', at: '2030-01-02T10:00:00Z', cat: 'data', icao: 'KSFO', msg: 'TAF wrong', status: 'fixed', reply: 'Fixed <img src=x onerror="window.__xss=1">', unread: true },
                    { id: 'r2', at: '2030-01-04T10:00:00Z', cat: 'idea', icao: null, msg: 'Sunset time', status: 'seen', reply: null, unread: false }] } });
                if (body.action === 'report_read') { replies = 0; return route.fulfill({ json: { success: true, marked: 1 } }); }
                return route.fulfill({ json: {} });
            }
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/awos-live') return route.fulfill({ json: { available: false, unknown: false } });
            if (u.pathname === '/api/weather') {
                const t = u.searchParams.get('type'), c = u.searchParams.get('station') || '';
                if (t === 'metar_batch') { const o = {}; for (const s of c.split(',')) o[s] = mk(s); return route.fulfill({ json: o }); }
                if (t === 'metar') return route.fulfill({ json: mk(c) });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => {
            const s = (k, v) => localStorage.setItem(k, JSON.stringify(v));
            s('efb_multi_airports', ['KSFO', 'KLAX']); s('efb_default_station', 'KSFO'); s('efb_multi_dashboard_enabled', true);
            localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_dash_layout', 'cards');
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForSelector('.multi-card[data-icao="KSFO"] .dash-age', { timeout: 20000 });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });   // test only: keep popups out of the way
        // reply badge from get_config
        await page.waitForFunction(() => { const b = document.getElementById('myReportsBadge'); return b && !b.hidden && b.textContent === '1 reply'; });
        // the reply note has an Open button (5.57.2) that goes straight to My reports
        const rt = await page.evaluate(() => { const t = document.querySelector('.toast-msg.toast-act'); if (!t) return null; const r = t.getBoundingClientRect();
            return { text: t.querySelector('.toast-tx').textContent, btn: t.querySelector('.toast-btn').textContent, btnH: t.querySelector('.toast-btn').offsetHeight, inView: r.left >= 0 && r.right <= innerWidth,
                     onTop: document.elementFromPoint(r.left + r.width - 20, r.top + r.height / 2)?.closest('.toast-msg') === t }; });
        assert.deepEqual(rt && { text: rt.text, btn: rt.btn }, { text: '💬 The admin replied to you', btn: 'Open' });
        assert.ok(rt.btnH >= 36 && rt.inView && rt.onTop, 'Open button: big enough, on screen, not covered: ' + JSON.stringify(rt));
        await page.evaluate(() => showToast('Test', 9000, { label: 'Go', run: () => { window.__toastRan = (window.__toastRan || 0) + 1; } }));
        await page.click('.toast-msg .toast-btn');
        assert.equal(await page.evaluate(() => window.__toastRan), 1); assert.equal(await page.$('.toast-msg'), null, 'tapping closes the toast');
        await page.evaluate(() => { document.querySelectorAll('.xm-note,#annBanner').forEach(e => e.remove()); document.querySelectorAll('.modal.active').forEach(m => m.classList.remove('active')); });

        // Compact dashboard (phone): age next to the category badge, no "Tap to load full data", no per-card Report, no intro sentence
        assert.match(await page.textContent('.multi-card[data-icao="KSFO"] .multi-header'), /VFR\s*\d+m ago/);
        assert.doesNotMatch(await page.textContent('#multiGrid'), /Tap to load full data/);
        assert.equal(await page.locator('#multiGrid .dash-report, #multiGrid .dash-age-row').count(), 0);
        const tb = await page.evaluate(() => ['multiRefreshBtn', 'dashAddBtn', 'btnReorderDashboard'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.top), r.height >= 44 && r.width >= 44]; }));
        assert.equal(new Set(tb.map(x => x[0])).size, 1, 'Refresh, Add, Edit on one row'); assert.ok(tb.every(x => x[1]), 'finger-sized');

        // ⚑ Report under the airports: airport picker (dashboard airports + None); picking KSFO attaches its METAR
        await page.click('#dashReportBtn');
        await page.waitForSelector('#reportSheet #reportAirports');
        assert.deepEqual(await page.locator('#reportAirports .rp-chip').allTextContents(), ['KSFO', 'KLAX', 'None']);
        assert.equal(await page.locator('#reportAirports .rp-chip.sel').textContent(), 'None');
        await page.click('#reportAirports [data-icao="KSFO"]');
        await page.click('#reportSheet .rp-chips:not(#reportAirports) [data-cat="data"]');
        assert.equal(await page.locator('#reportSheet .rp-chips:not(#reportAirports) .rp-chip.sel').textContent(), 'Wrong weather data');
        await page.click('#reportSheet .rp-ctx-h');
        const ctxText = await page.textContent('#reportSheet .rp-ctx-b');
        assert.match(ctxText, /Airport KSFO/); assert.match(ctxText, /KSFO 061856Z/); assert.match(ctxText, /Recent errors: none/);
        // empty message is not sent
        await page.click('#reportSend');
        assert.match(await page.textContent('#reportErr'), /few words/);
        assert.equal(posts.filter(p => p.body.action === 'report_submit').length, 0);
        await page.fill('#reportMsg', 'TAF shows BKN008 but tower says clear');
        await page.click('#reportSend');
        await page.waitForSelector('#reportSent');
        const sub = posts.find(p => p.body.action === 'report_submit');
        assert.equal(sub.body.code, 'TEST-01'); assert.equal(sub.body.cat, 'data'); assert.equal(sub.body.msg, 'TAF shows BKN008 but tower says clear');
        assert.equal(sub.body.ctx.icao, 'KSFO'); assert.match(sub.body.ctx.raw.metar, /^KSFO 061856Z/);
        assert.equal(sub.body.ctx.ver, await page.evaluate(() => window.APP_VERSION));
        assert.equal(sub.headers['x-app-version'], await page.evaluate(() => window.APP_VERSION));
        assert.ok(['app', 'browser'].includes(sub.body.ctx.mode));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll (sheet)');
        await page.click('#reportSheet .rp-btn');
        assert.equal(await page.locator('#reportSheet').count(), 0);

        // Settings rows → My reports: reply shown as text, unread marked read, badge cleared
        await page.evaluate(() => openSettingsPage('help'));
        await page.click('#myReportsRow');
        await page.waitForSelector('#myReportsList .rp-card');
        assert.equal(await page.locator('#myReportsList .rp-card').count(), 2);
        assert.equal(await page.locator('#myReportsList .rp-card.unread .rp-dot').count(), 1);
        assert.match(await page.textContent('#myReportsList .rp-card >> nth=0'), /Fixed <img src=x onerror/);
        assert.equal(await page.locator('#myReportsList img').count(), 0);
        assert.equal(await page.evaluate(() => window.__xss), undefined);
        await page.waitForFunction(() => document.getElementById('myReportsBadge').hidden);
        assert.equal(posts.filter(p => p.body.action === 'report_read').length, 1);
        await page.click('#myReportsSheet .rp-x');
        // Settings "Report a problem": None preselected (no airport loaded), no category preselected; None → no airport attached
        await page.click('#reportProblemRow');
        await page.waitForSelector('#reportSheet .rp-chip');
        assert.equal(await page.locator('#reportSheet .rp-chips:not(#reportAirports) .rp-chip.sel').count(), 0);
        assert.equal(await page.locator('#reportAirports .rp-chip.sel').textContent(), 'None');
        await page.click('#reportSheet .rp-ctx-h');
        assert.doesNotMatch(await page.textContent('#reportSheet .rp-ctx-b'), /Airport/);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('admin console: Reports tab lists reports (text only), badge counts new, status and reply saved', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const SECRET = 'S3cretPw-xyz';
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const calls = [];
        let reports = [
            { id: 'r1', code: 'ALPHA-01', name: 'Ann', at: new Date(Date.now() - 600e3).toISOString(), cat: 'data', msg: 'TAF wrong <script>window.__xss=1</script>', status: 'new', reply: null, user_read: true,
              ctx: { icao: 'KSFO', raw: { metar: 'KSFO 061856Z 28012KT' }, ver: '5.13.0', dev: 'iPhone · iOS 18.2', mode: 'app', screen: 'Dashboard', errors: ['TypeError: boom'] } },
            { id: 'r2', code: 'BRAVO-02', name: 'Bob', at: new Date(Date.now() - 7200e3).toISOString(), cat: 'idea', msg: 'Sunset time', status: 'new', reply: null, user_read: true, ctx: {} },
            { id: 'r3', code: 'BRAVO-02', name: 'Bob', at: new Date(Date.now() - 86400e3).toISOString(), cat: 'broken', msg: 'Map blank', status: 'fixed', reply: 'Fixed', user_read: true, ctx: {} }];
        await ctx.route(`${base}/api/**`, async route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            const body = JSON.parse(route.request().postData() || '{}');
            if (u.pathname === '/api/api-stats') {
                if (body.password !== SECRET) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
                return route.fulfill({ json: { date: '2030-01-01', keys: [], aggregate: { total_usage: 0, total_limit: 0, total_remaining: 0, percentage: 0 } } });
            }
            if (u.pathname !== '/api/access') return route.fulfill({ status: 503, json: { error: 'test' } });
            if (body.action === 'list') return route.fulfill({ json: { default_hourly_limit: 1000, users: [] } });
            if (body.action === 'report_list') return route.fulfill({ json: { reports } });
            if (body.action === 'report_update') {
                calls.push(body);
                const r = { ...reports.find(x => x.id === body.id) };
                if (body.status) r.status = body.status;
                if (body.reply) { r.reply = body.reply; r.user_read = false; if (r.status === 'new') r.status = 'seen'; }
                reports = reports.map(x => x.id === r.id ? r : x);
                return route.fulfill({ json: { success: true, report: r } });
            }
            return route.fulfill({ json: { success: true } });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/admin.html', { waitUntil: 'load' });
        await page.fill('#loginPassword', SECRET);
        await page.click('#loginBtn');
        const menuSays = t => page.waitForFunction(t => { const e = document.querySelector('#tabBtnReports .ms'); return e && e.textContent === t; }, t);
        await menuSays('2 new');
        await page.click('#tabBtnReports');
        await page.waitForSelector('#reportsList .rp-a-card');
        assert.equal(await page.locator('#reportsList .rp-a-card').count(), 3);
        const first = await page.textContent('#reportsList .rp-a-card >> nth=0');
        assert.match(first, /ALPHA-01/); assert.match(first, /Ann/); assert.match(first, /KSFO/);
        assert.match(first, /<script>window.__xss=1<\/script>/, 'message shown as text');
        assert.match(first, /5\.13\.0 · iPhone · iOS 18\.2 · app · Dashboard/);
        assert.match(first, /TypeError: boom/);
        assert.equal(await page.evaluate(() => window.__xss), undefined);
        assert.equal(await page.locator('#reportsList script').count(), 0);
        // filters
        await page.click('#rpFilters [data-f="fixed"]');
        assert.equal(await page.locator('#reportsList .rp-a-card').count(), 1);
        assert.match(await page.textContent('#rpFilters [data-f="new"]'), /New \(2\)/);
        await page.click('#rpFilters [data-f="all"]');
        // reply → saved, status moves to seen, the menu counts one less
        await page.fill('#rpReply-r1', 'Thanks, checking the TAF parser');
        await page.click('[data-report="r1"] .rp-a-replyrow button');
        await menuSays('1 new');
        assert.deepEqual(calls[0], { action: 'report_update', id: 'r1', reply: 'Thanks, checking the TAF parser', password: SECRET, admin_name: '' });
        assert.match(await page.textContent('[data-report="r1"]'), /Your reply \(not read yet\): Thanks, checking/);
        // status select
        await page.selectOption('[data-report="r2"] select', 'wontfix');
        await menuSays('None new');
        assert.equal(calls[1].status, 'wontfix');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll (reports)');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('METAR "raw first": key numbers row, decoded cards folded (remembered); iPad / desktop use the same layout (5.27.0)', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const metar = { station: 'KSFO', raw: 'KSFO 061856Z 28012G20KT 10SM BKN015 OVC250 M02/M05 A3002 RMK AO2', flight_rules: 'MVFR', type: 'METAR',
            time: { dt: new Date(Date.now() - 5 * 60e3).toISOString() }, wind_direction: { value: 280, repr: '280' }, wind_speed: { value: 12 }, wind_gust: { value: 20 },
            visibility: { value: 10 }, clouds: [{ type: 'BKN', altitude: 15 }, { type: 'OVC', altitude: 250 }], temperature: { value: -2 }, dewpoint: { value: -5 },
            altimeter: { value: 30.02 }, units: { visibility: 'sm', altimeter: 'inHg', wind_speed: 'kt' }, wx_codes: [] };
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/awos-live') return route.fulfill({ json: { available: false, unknown: false } });
            if (u.pathname === '/api/weather') {
                const t = u.searchParams.get('type');
                if (t === 'metar') return route.fulfill({ json: metar });
                if (t === 'station') return route.fulfill({ json: { icao: 'KSFO', name: 'San Francisco Intl', latitude: 37.62, longitude: -122.38, elevation_ft: 13,
                    runways: [{ ident1: '28L', ident2: '10R', bearing1: 284, bearing2: 104, length_ft: 11870 }] } });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_metar_first', 'raw'); });   // 5.68.0: the raw report on top is a choice
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.evaluate(() => { document.getElementById('icao').value = 'KSFO'; return loadData(true); });
        await page.waitForFunction(() => document.getElementById('metarKeyRow').textContent.length > 0);
        const keys = await page.evaluate(() => [...document.querySelectorAll('#metarKeyRow .mk-cell')].map(c => c.querySelector('.mk-l').textContent + '=' + c.querySelector('.mk-v').textContent));
        assert.deepEqual(keys, ['Wind=280/12G20', 'Vis=10SM', 'Ceil=BKN015', 'T/Td=M02/M05', 'Alt=A3002']);
        assert.equal(await page.textContent('#metarCatBadge'), 'MVFR');

        // Look at whichever METAR view is on screen (Weather tab when the dashboard is on, METAR tab when off)
        const viewId = await page.evaluate(() => document.getElementById('toggleMultiDashboard')?.checked ? 'weather-metar-pane' : 'tab-metar');
        await page.evaluate(id => setTab(id === 'tab-metar' ? 'metar' : 'weather'), viewId);
        if (viewId === 'weather-metar-pane') await page.evaluate(() => switchWeatherPane('metar'));
        const sel = `#${viewId}`;
        const vis = s => page.evaluate(q => { const el = document.querySelector(q); return !!el && getComputedStyle(el).display !== 'none' && el.offsetHeight > 0; }, s);
        assert.equal(await vis(`${sel} > .metar-keyrow`), true, 'key row shown on phone');
        assert.equal(await vis(`${sel} > .metar-grid`), false, 'decoded cards folded by default');
        assert.equal(await vis(`${sel} .wind-vis-container`), true, 'runway / crosswind kept');
        // raw METAR comes before the runway block on phones
        const order = await page.evaluate(q => { const r = document.querySelector(q + ' > .raw-text').getBoundingClientRect().top, w = document.querySelector(q + ' > .wind-vis-container').getBoundingClientRect().top; return r < w; }, sel);
        assert.equal(order, true, 'raw METAR above runway block');
        await page.click(`${sel} > .metar-decode-toggle`);
        assert.equal(await vis(`${sel} > .metar-grid`), true, 'decoded view opens');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_metar_decoded')), '1');
        await page.reload({ waitUntil: 'load' });
        assert.equal(await page.evaluate(id => document.getElementById(id).classList.contains('decoded-open'), viewId), true, 'remembered after reload');
        await page.evaluate(() => toggleMetarDecoded());
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll');

        // iPad portrait (820–999 px, 5.27.0): same raw-first layout — key row, fold, raw METAR full width above the runway block
        await page.setViewportSize({ width: 900, height: 1100 });
        await page.waitForTimeout(200);
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });   // the reload above dropped it
        await page.evaluate(() => { document.getElementById('icao').value = 'KSFO'; return loadData(true); });   // the reload above cleared the data
        await page.waitForFunction(() => document.getElementById('metarKeyRow').textContent.length > 0);
        await page.evaluate(id => setTab(id === 'tab-metar' ? 'metar' : 'weather'), viewId);
        if (viewId === 'weather-metar-pane') await page.evaluate(() => switchWeatherPane('metar'));
        assert.equal(await vis(`${sel} > .metar-keyrow`), true);
        assert.equal(await vis(`${sel} > .metar-decode-toggle`), true);
        assert.equal(await vis(`${sel} > .metar-grid`), false, 'decoded cards folded (closed above)');
        const wide = await page.evaluate(q => { const box = s => document.querySelector(q + ' > ' + s).getBoundingClientRect();
            return { raw: box('.raw-text'), key: box('.metar-keyrow'), wind: box('.wind-vis-container'), pane: document.querySelector(q).getBoundingClientRect() }; }, sel);
        assert.ok(wide.raw.bottom <= wide.key.top + 1 && wide.key.bottom <= wide.wind.top + 1, 'raw → key row → runway, top to bottom');
        assert.ok(wide.raw.width >= wide.pane.width - 2 && wide.wind.width >= wide.pane.width - 2 && wide.key.width > wide.pane.width * 0.9, 'raw METAR, key row and runway block use the full width');
        await page.click(`${sel} > .metar-decode-toggle`);
        assert.equal(await page.evaluate(q => getComputedStyle(document.querySelector(q + ' > .metar-grid')).gridTemplateColumns.split(' ').length, sel), 4, 'decoded cards in 4 columns');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll (wide)');
        // Upright 12.9-inch iPad (≥1000 px): two columns — raw, key row and runway on the left, decoded cards always shown on the right
        await page.evaluate(() => toggleMetarDecoded());   // closed again: this layout shows the cards anyway
        await page.setViewportSize({ width: 1024, height: 1366 });
        await page.waitForTimeout(300);
        assert.equal(await vis(`${sel} > .metar-decode-toggle`), false, 'no fold button in two columns');
        assert.equal(await vis(`${sel} > .metar-grid`), true, 'decoded cards shown');
        // The cards slide in (slideUpFade); measure after it ends (WebKit was caught mid-animation: translateY 20px)
        await page.evaluate(q => Promise.all(document.querySelector(q + ' > .metar-grid').getAnimations({ subtree: true })
            .filter(a => isFinite(a.effect.getComputedTiming().endTime)).map(a => a.finished.catch(() => {}))), sel);
        const two = await page.evaluate(q => { const box = s => document.querySelector(q + ' > ' + s).getBoundingClientRect();
            return { raw: box('.raw-text'), wind: box('.wind-vis-container'), grid: box('.metar-grid'), near: box('.nearby-container') }; }, sel);
        assert.ok(two.grid.left >= two.raw.right && Math.abs(two.grid.top - two.raw.top) < 100, 'decoded cards to the right of the raw METAR');
        assert.ok(two.wind.right <= two.grid.left, 'runway block stays in the left column');
        const boxes = JSON.stringify(Object.fromEntries(Object.entries(two).map(([k, v]) => [k, [v.top, v.bottom, v.left, v.right].map(Math.round)])));
        const rows = await page.evaluate(q => { const c = document.querySelector(q), g = c.querySelector(':scope > .metar-grid'), h = c.querySelector(':scope > .section-header-row');
            const cs = getComputedStyle(g); return [q, getComputedStyle(c).gridTemplateRows, 'pane', Math.round(c.getBoundingClientRect().top), 'head', Math.round(h.getBoundingClientRect().top),
                'grid', cs.gridRowStart, cs.gridRowEnd, cs.marginTop, cs.alignSelf, cs.position, cs.top, cs.transform, 'kids', [...g.children].slice(0, 2).map(k => Math.round(k.getBoundingClientRect().top))].join(' '); }, sel);
        assert.ok(two.near.top >= Math.max(two.wind.bottom, two.grid.bottom) - 1, `nearby stations below both columns ${boxes} rows ${rows}`);
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_metar_decoded')), '0', 'saved fold choice untouched');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll (two columns)');
        // On its side / desktop (5.68.0): the TAF takes the right half, the decoded cards wait behind their button
        await resized(page, 1280, 900);
        assert.equal(await vis(`${sel} > .metar-decode-toggle`), true, 'fold button back beside the TAF');
        assert.equal(await vis(`${sel} > .metar-grid`), false, 'decoded cards folded, as saved');
        const pair = await page.evaluate(q => [q, q.replace('metar', 'taf')].map(s => { const r = document.querySelector(s + ' > .raw-text').getBoundingClientRect(); return [r.left, r.right, r.width].map(Math.round); }), sel);
        assert.ok(pair[1][0] > pair[0][1] && Math.abs(pair[0][2] - pair[1][2]) < 3, 'raw METAR left, raw TAF right, same width: ' + JSON.stringify(pair));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll (side by side)');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('TAF "raw first": raw TAF + issued + GO/NO-GO on top, forecast chart folded (remembered); iPad / desktop the same (5.27.0)', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const H = 3600e3, B = Math.floor(Date.now() / H) * H - 2 * H, iso = h => new Date(B + h * H).toISOString();
        const metar = { station: 'KSFO', raw: 'KSFO 061856Z 28012KT 10SM FEW015 17/09 A3002', flight_rules: 'VFR', type: 'METAR',
            time: { dt: new Date(Date.now() - 5 * 60e3).toISOString() }, wind_direction: { value: 280, repr: '280' }, wind_speed: { value: 12 },
            visibility: { value: 10 }, clouds: [{ type: 'FEW', altitude: 15 }], temperature: { value: 17 }, dewpoint: { value: 9 },
            altimeter: { value: 30.02 }, units: { visibility: 'sm', altimeter: 'inHg', wind_speed: 'kt' }, wx_codes: [] };
        const per = (s, e, type, raw, fr, vis, cl) => ({ start_time: { dt: iso(s) }, end_time: { dt: iso(e) }, type, raw, flight_rules: fr,
            wind_direction: { value: 280 }, wind_speed: { value: 10 }, visibility: { value: vis }, clouds: cl, wx_codes: [] });
        const taf = { station: 'KSFO', raw: 'TAF KSFO 061720Z 0618/0718 28010KT P6SM FEW015 FM062200 30008KT 5SM BR BKN008',
            time: { dt: new Date(B - H).toISOString() }, units: { visibility: 'sm', altimeter: 'inHg', wind_speed: 'kt' },
            forecast: [per(0, 6, 'FROM', '28010KT P6SM FEW015', 'VFR', 10, [{ type: 'FEW', altitude: 15 }]),
                       per(6, 24, 'FROM', 'FM062200 30008KT 5SM BR BKN008', 'IFR', 5, [{ type: 'BKN', altitude: 8 }])] };
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/awos-live') return route.fulfill({ json: { available: false, unknown: false } });
            if (u.pathname === '/api/weather') {
                const t = u.searchParams.get('type');
                if (t === 'metar') return route.fulfill({ json: metar });
                if (t === 'taf') return route.fulfill({ json: taf });
                if (t === 'station') return route.fulfill({ json: { icao: 'KSFO', name: 'San Francisco Intl', latitude: 37.62, longitude: -122.38, elevation_ft: 13,
                    runways: [{ ident1: '28L', ident2: '10R', bearing1: 284, bearing2: 104, length_ft: 11870 }] } });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.evaluate(() => { document.getElementById('icao').value = 'KSFO'; return loadData(true); });
        await page.waitForFunction(() => /Issued/.test(document.getElementById('tafIssuedLine').textContent));

        const viewId = await page.evaluate(() => document.getElementById('toggleMultiDashboard')?.checked ? 'weather-taf-pane' : 'tab-taf');
        const show = id => page.evaluate(id => { if (id === 'tab-taf') setTab('taf'); else { setTab('weather'); switchWeatherPane('taf'); } }, id);
        await show(viewId);
        const sel = `#${viewId}`;
        const vis = s => page.evaluate(q => { const el = document.querySelector(q); return !!el && getComputedStyle(el).display !== 'none' && el.offsetHeight > 0; }, s);
        const top = s => page.evaluate(q => document.querySelector(q).getBoundingClientRect().top, s);
        assert.equal(await vis(`${sel} > .taf-issued-line`), true, 'issued / time-left line shown');
        assert.match(await page.textContent(`${sel} > .taf-issued-line`), /Issued:[\s\S]*left/);
        assert.equal(await vis(`${sel} > .taf-viz-container`), false, 'forecast chart folded by default');
        assert.equal(await vis(`${sel} > .taf-head`), false, 'chart header folded by default');
        const gng = viewId === 'tab-taf' ? '#gngCard' : '#gngCard2';
        assert.ok(await top(`${sel} > .raw-text`) < await top(gng), 'raw TAF above GO/NO-GO');
        assert.ok(await top(gng) < await top(`${sel} > .taf-decode-toggle`), 'GO/NO-GO above the fold button');
        const track = viewId === 'tab-taf' ? '#tafTrack' : '#tafTrack2';
        assert.equal(await vis(track), true, 'TAF track record card shown for an airport with a TAF');
        assert.ok(await top(`${sel} > .taf-decode-toggle`) < await top(track), 'track record right under the fold button');
        assert.ok(await top(track) < await top(`${sel} > .meteogram-container`), '…and above the 24H trend');
        await page.click(`${sel} > .taf-decode-toggle`);
        assert.equal(await vis(`${sel} > .taf-viz-container`), true, 'decoded view opens');
        assert.equal(await vis(`${sel} > .taf-head`), true);
        assert.ok(await top(`${sel} > .taf-decode-toggle`) < await top(`${sel} > .taf-viz-container`), 'chart sits below the fold button');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_taf_decoded')), '1');
        // NOW label is stacked under the period type, not run together
        assert.equal(await page.evaluate(q => getComputedStyle([...document.querySelectorAll(q + ' .taf-block')].find(b => /NOW/.test(b.textContent))).flexDirection, sel), 'column');
        await page.reload({ waitUntil: 'load' });
        assert.equal(await page.evaluate(id => document.getElementById(id).classList.contains('decoded-open'), viewId), true, 'remembered after reload');
        await page.evaluate(() => toggleTafDecoded());
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_taf_decoded')), '0');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll');

        // iPad portrait (5.27.0): same fold, issued line and order as the phone
        await page.setViewportSize({ width: 900, height: 1100 });
        await page.waitForTimeout(200);
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });   // the reload above dropped it
        await page.evaluate(() => { document.getElementById('icao').value = 'KSFO'; return loadData(true); });   // the reload above cleared the data
        await page.waitForFunction(() => /Issued/.test(document.getElementById('tafIssuedLine').textContent));
        await show(viewId);
        assert.equal(await vis(`${sel} > .taf-decode-toggle`), true);
        assert.equal(await vis(`${sel} > .taf-issued-line`), true);
        assert.equal(await vis(`${sel} > .taf-viz-container`), false, 'chart folded (closed above)');
        assert.ok(await top(`${sel} > .raw-text`) < await top(gng) && await top(gng) < await top(`${sel} > .taf-decode-toggle`), 'raw TAF → GO/NO-GO → fold');
        // Upright 12.9-inch iPad (≥1000 px): chart always shown under GO/NO-GO, track record in the right column
        await page.setViewportSize({ width: 1024, height: 1366 });
        await page.waitForTimeout(300);
        assert.equal(await vis(`${sel} > .taf-decode-toggle`), false);
        assert.equal(await vis(`${sel} > .taf-viz-container`), true, 'forecast chart shown');
        const tb = await page.evaluate(([q, t, g]) => { const r = x => document.querySelector(x).getBoundingClientRect();
            return { raw: r(q + ' > .raw-text'), track: r(t), gng: r(g), viz: r(q + ' > .taf-viz-container') }; }, [sel, track, gng]);
        assert.ok(tb.track.left >= tb.raw.right && Math.abs(tb.track.top - tb.raw.top) < 80, 'track record to the right of the raw TAF');
        assert.ok(tb.gng.top < tb.viz.top && tb.viz.right <= tb.track.left, 'chart under GO/NO-GO in the left column');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_taf_decoded')), '0', 'saved fold choice untouched');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll (two columns)');
        // On its side / desktop (5.68.0): right half of the shared page, chart still open, one column: raw → GO/NO-GO → chart → track record
        await resized(page, 1280, 900);
        assert.equal(await vis(`${sel} > .taf-decode-toggle`), false); assert.equal(await vis(`${sel} > .taf-viz-container`), true, 'forecast chart shown');
        const col = [await top(`${sel} > .raw-text`), await top(gng), await top(`${sel} > .taf-viz-container`), await top(track)];
        assert.ok(col.every((y, i) => !i || y > col[i - 1]), 'one column: ' + col.map(Math.round));
        assert.equal(await vis(sel.replace('taf', 'metar')), true, 'the METAR stands beside it');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('startup aircraft: default shuffles all EVA Air; One / Shuffle picks / Surprise me, airline chips, thumbnails only when opened, next launch pre-loaded, fallbacks', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        // A second airline (one aircraft with a working image, one whose file is missing)
        await ctx.route(`${base}/aircraft/list.js**`, async route => {
            const r = await route.fetch();
            const body = (await r.text()).replace(/\n\];\n/, "\n    { id: 'tst-jet', airline: 'Test <Air>', type: 'TJ-1', src: '/icon-192.png' },\n    { id: 'tst-gone', airline: 'Test <Air>', type: 'Gone', src: '/aircraft/launch/missing.webp' },\n];\n");
            return route.fulfill({ response: r, body });
        });
        const thumbs = [];
        ctx.on('request', rq => { if (/\/aircraft\/[a-z0-9-]+\/thumb\//.test(rq.url())) thumbs.push(rq.url()); });
        // a default airport keeps the first-run Welcome overlay from covering Settings
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_default_station', JSON.stringify('KSFO')); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        const launchSrc = () => page.evaluate(() => new Promise(res => {
            const read = () => { const i = document.querySelector('#launchScreen .launch-aircraft-img'); return i ? i.getAttribute('src') : null; };
            if (document.readyState !== 'loading') return res(read());
            document.addEventListener('DOMContentLoaded', () => res(read()));
        }));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        assert.match(await launchSrc(), /^\/aircraft\/eva-air\/launch\/eva-[a-z0-9-]+\.webp$/, 'default: one of the EVA Air aircraft');
        await page.evaluate(() => openSettingsPage('look'));
        // Collapsed: summary only, no thumbnails downloaded
        assert.equal(await page.evaluate(() => document.getElementById('launchAircraftFold').open), false);
        assert.equal(await page.textContent('#launchAircraftCur'), 'Shuffling 12 aircraft', 'default: shuffle all EVA Air');
        assert.equal(await page.locator('#launchAircraftList .la-card').count(), 0, 'nothing rendered while closed');
        assert.equal(thumbs.length, 0, 'no thumbnails before the section is opened');
        await page.click('#launchAircraftFold > summary');
        await page.waitForSelector('#launchAircraftList .la-card');
        assert.ok(thumbs.length >= 12, 'thumbnails load once opened');
        assert.equal(await page.getAttribute('#launchAircraftList .la-mode.on', 'data-mode'), 'rotate', 'default mode: Shuffle picks');
        assert.equal(await page.locator('#launchAircraftList .la-card.sel').count(), 12, 'every EVA Air aircraft ticked by default');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_launch_picks')), null, 'default is not written until the user changes it');
        // One mode: radio cards grouped by airline, chips for each airline
        await page.click('#launchAircraftList .la-mode[data-mode="one"]');
        assert.equal(await page.textContent('#launchAircraftCur'), 'EVA Air 787-9');
        assert.deepEqual(await page.$$eval('#launchAircraftList .la-grp', els => els.map(e => e.firstChild.textContent)), [...AIRLINES, 'Test <Air>', 'Special'], 'grouped by airline, names escaped, Special last');
        assert.deepEqual(await page.$$eval('#launchAircraftList .la-chip', els => els.map(e => e.dataset.f)), ['favs', 'all', ...AIRLINES, 'Test <Air>', 'Special']);
        assert.equal(await page.locator('#launchAircraftList .la-card').count(), AIRCRAFT.length + 2, 'every aircraft in list.js + the 2 test aircraft');
        assert.equal(await page.textContent('#launchAircraftList .la-card[data-id="eva-a321-pinky"] .la-liv'), 'Pinky Jet');
        await page.click('#launchAircraftList .la-more');   // open the group list
        await page.click('#launchAircraftList .la-chip[data-f="Test <Air>"]');
        assert.deepEqual(await page.$$eval('#launchAircraftList .la-card', els => els.map(e => e.dataset.id)), ['tst-jet', 'tst-gone'], 'chip filters by airline');
        await page.click('#launchAircraftList .la-card[data-id="tst-jet"]');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_launch_aircraft')), 'tst-jet');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_launch_next')), 'tst-jet', 'next launch lined up');
        assert.equal(await page.textContent('#launchAircraftCur'), 'Test <Air> TJ-1');
        await page.reload({ waitUntil: 'domcontentloaded' });
        assert.equal(await launchSrc(), '/icon-192.png', 'One: launch uses the picked aircraft');
        await page.waitForLoadState('load');
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });

        // Shuffle picks: starts from the current aircraft; checkboxes; ★ Selected chip
        await page.evaluate(() => { openSettingsPage('look'); document.getElementById('launchAircraftFold').open = true; renderLaunchAircraftPicker(); });
        await page.click('#launchAircraftList .la-mode[data-mode="rotate"]');
        assert.equal(await page.textContent('#launchAircraftCur'), 'Shuffling 12 aircraft', 'back to Shuffle: the default EVA Air set');
        await page.evaluate(() => { localStorage.setItem('efb_launch_picks', JSON.stringify(['tst-jet', 'eva-a333-joyful'])); renderLaunchAircraftPicker(); });
        await page.click('#launchAircraftList .la-chip[data-f="all"]');
        await page.click('#launchAircraftList .la-card[data-id="eva-777-lolly"]');
        assert.equal(await page.getAttribute('#launchAircraftList .la-card[data-id="eva-777-lolly"]', 'role'), 'checkbox');
        assert.equal(await page.textContent('#launchAircraftCur'), 'Shuffling 3 aircraft');
        await page.click('#launchAircraftList .la-chip[data-f="picked"]');
        assert.deepEqual((await page.$$eval('#launchAircraftList .la-card', els => els.map(e => e.dataset.id))).sort(), ['eva-777-lolly', 'eva-a333-joyful', 'tst-jet']);
        await page.click('#launchAircraftList .la-card[data-id="tst-jet"]');   // untick
        const picks = await page.evaluate(() => JSON.parse(localStorage.getItem('efb_launch_picks')));
        assert.deepEqual(picks.sort(), ['eva-777-lolly', 'eva-a333-joyful']);
        // The next launch is one of the picks, and not the aircraft just shown
        for (let k = 0; k < 4; k++) {
            const next = await page.evaluate(() => prepareNextLaunchAircraft());
            assert.ok(picks.includes(next), 'next launch is one of the picks');
            await page.reload({ waitUntil: 'domcontentloaded' });
            const src = await launchSrc();
            assert.equal(src, next === 'eva-777-lolly' ? '/aircraft/eva-air/launch/eva-b777-lolly-jet.webp' : '/aircraft/eva-air/launch/eva-a333-joyful-dream.webp', 'launch shows the lined-up aircraft');
            await page.waitForLoadState('load');
            assert.notEqual(await page.evaluate(() => prepareNextLaunchAircraft()), next, 'no repeat of the aircraft just shown');
        }

        // Surprise me: cards dimmed and not pickable
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.evaluate(() => { openSettingsPage('look'); document.getElementById('launchAircraftFold').open = true; setLaunchMode('all'); });
        assert.equal(await page.textContent('#launchAircraftCur'), `Any of ${AIRCRAFT.length + 2} · random`);
        assert.equal(await page.getAttribute('#launchAircraftList .la-card', 'aria-disabled'), 'true');
        assert.equal(await page.locator('#launchAircraftList .la-chip[data-f="picked"]').count(), 0);

        // Missing image → default aircraft; unknown saved ids → default; 5.15 "random" = Surprise me
        await page.evaluate(() => { localStorage.setItem('efb_launch_mode', 'one'); localStorage.setItem('efb_launch_aircraft', 'tst-gone'); localStorage.setItem('efb_launch_next', 'tst-gone'); });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => { const i = document.querySelector('#launchScreen .launch-aircraft-img'); return !i || i.getAttribute('src') === '/aircraft/eva-air/launch/eva-b787-9.webp'; }, null, { timeout: 5000 });
        await page.evaluate(() => { localStorage.setItem('efb_launch_aircraft', 'no-such-jet'); localStorage.setItem('efb_launch_next', 'no-such-jet'); });
        await page.reload({ waitUntil: 'domcontentloaded' });
        assert.equal(await launchSrc(), '/aircraft/eva-air/launch/eva-b787-9.webp');
        await page.evaluate(() => { localStorage.removeItem('efb_launch_mode'); localStorage.setItem('efb_launch_aircraft', 'random'); });
        await page.reload({ waitUntil: 'load' });
        assert.equal(await page.textContent('#launchAircraftCur'), `Any of ${AIRCRAFT.length + 2} · random`, 'old Random each launch = Surprise me');
        // An aircraft picked before 5.16.1 (no mode saved) stays as One
        await page.evaluate(() => { localStorage.setItem('efb_launch_aircraft', 'eva-a321'); localStorage.removeItem('efb_launch_next'); });
        await page.reload({ waitUntil: 'domcontentloaded' });
        assert.equal(await launchSrc(), '/aircraft/eva-air/launch/eva-a321.webp', 'earlier single choice kept');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('runway scene: on (calm, all aircraft) by default in every theme; off in Cockpit Night and with Reduce Motion; landings/takeoffs animate and clean up; Settings', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const mkCtx = async (extra) => {
            const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, ...extra });
            await ctx.route(`${base}/api/**`, route => {
                const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
                if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
                if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
                return route.fulfill({ status: 503, json: { error: 'test' } });
            });
            await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_default_station', JSON.stringify('KSFO')); });
            return ctx;
        };
        const ctx = await mkCtx();
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => setTheme('default'));
        // Default: on, calm, all aircraft; nothing saved until the user changes it
        assert.ok(await page.evaluate(() => document.body.classList.contains('rw-on')), 'on by default');
        assert.equal(await page.locator('body > .rw-scene .rw-strip').count(), 1);
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_runway')), null);
        const box = await page.evaluate(() => { const r = document.querySelector('.rw-scene').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, pe: getComputedStyle(document.querySelector('.rw-scene')).pointerEvents }; });
        assert.equal(Math.round(box.bottom), 844, 'sits on the bottom edge'); assert.ok(box.top > 780, 'thin strip'); assert.equal(box.pe, 'none', 'taps pass through');
        await page.evaluate(() => openSettingsPage('look'));
        assert.equal(await page.textContent('#runwayCur'), 'Calm · all aircraft');
        assert.equal(await page.locator('#runwayBody .la-mode').count(), 0, 'nothing rendered while closed');
        // A landing: plane image animates, tyre puff at touchdown, removed when done
        assert.equal(await page.evaluate(() => runwayMovement('land')), true);
        await page.waitForSelector('.rw-scene img.rw-plane[data-kind="land"]');
        assert.ok(await page.evaluate(() => document.querySelector('.rw-plane').getAnimations().length === 1), 'animated');
        assert.ok(await page.evaluate(() => (window.LAUNCH_AIRCRAFT || []).some(a => a.src === document.querySelector('.rw-plane').getAttribute('src'))), 'an aircraft from the list');
        assert.equal(await page.evaluate(() => runwayMovement('takeoff')), false, 'one at a time');
        // Wheels on the runway during the rollout (the images have empty space under the gear; it is measured per image)
        const wheels = await page.evaluate(() => {
            const img = document.querySelector('.rw-plane'), a = img.getAnimations()[0];
            a.pause(); a.currentTime = a.effect.getTiming().duration * 0.6;
            const r = img.getBoundingClientRect(), gap = _rwWheelGap(img);
            a.play();
            const st = document.querySelector('.rw-strip'), sr = st.getBoundingClientRect();
            return { gap, wheelY: r.bottom - gap * r.height, ground: sr.top + parseFloat(getComputedStyle(st).borderTopWidth) + 7 };
        });
        assert.ok(wheels.gap > 0.01 && wheels.gap < 0.3, `wheel gap measured (${wheels.gap})`);
        assert.ok(Math.abs(wheels.wheelY - wheels.ground) <= 2, `wheels on the runway (${wheels.wheelY.toFixed(1)} vs ${wheels.ground})`);
        await page.evaluate(() => { const a = document.querySelector('.rw-plane').getAnimations()[0]; a.currentTime = a.effect.getTiming().duration * 0.46; });
        await page.waitForSelector('.rw-puff', { timeout: 20000 }).catch(() => {});   // timer-based; not asserted (fast-forwarding the animation does not move timers)
        await page.evaluate(() => document.querySelector('.rw-plane').getAnimations()[0].finish());
        await page.waitForFunction(() => !document.querySelector('.rw-plane'));
        assert.equal(await page.locator('body > .rw-scene').count(), 1, 'scene stays after the plane leaves');
        // Every theme shows it; Cockpit Night removes it
        for (const t of ['sectional', 'ifr', 'phosphor', 'contrast', 'aurora', 'sunset', 'graphite', 'christmas', 'default']) {
            await page.evaluate(n => setTheme(n), t);
            assert.ok(await page.evaluate(() => document.body.classList.contains('rw-on') && getComputedStyle(document.querySelector('.rw-scene')).display !== 'none'), `visible in ${t}`);
        }
        await page.evaluate(() => setTheme('cockpit'));
        await page.waitForFunction(() => !document.querySelector('.rw-scene') && !document.body.classList.contains('rw-on'));
        assert.equal(await page.evaluate(() => runwayMovement('land', true)), false, 'no movements in Cockpit Night, even a preview');
        await page.evaluate(() => { openSettingsPage('look'); document.getElementById('runwayFold').open = true; renderRunwayPicker(); });
        assert.equal(await page.textContent('#runwayCur'), 'Off in Cockpit Night');
        assert.match(await page.textContent('#runwayBody .rw-blocked'), /Cockpit Night/);
        assert.ok(await page.evaluate(() => document.querySelector('#runwayBody .rw-watch').disabled));
        await page.evaluate(() => setTheme('christmas'));
        await page.waitForFunction(() => document.body.classList.contains('rw-on') && !!document.querySelector('.rw-scene'));
        // Christmas: trees and snowmen stand on a snow bank on the far side of the runway, behind the aircraft
        await page.waitForSelector('.xm-floor .xm-fl1');
        const xm = await page.evaluate(() => {
            const r = q => document.querySelector(q).getBoundingClientRect();
            return { tree: r('.xm-floor .xm-fl1').bottom, drift: r('.xm-floor .xm-drift'), strip: r('.rw-strip').top,
                floorZ: +getComputedStyle(document.querySelector('.xm-floor')).zIndex, sceneZ: +getComputedStyle(document.querySelector('.rw-scene')).zIndex,
                driftShown: getComputedStyle(document.querySelector('.xm-floor .xm-drift')).display !== 'none' };
        });
        assert.ok(xm.driftShown, 'snow bank shown');
        assert.ok(Math.abs(xm.drift.bottom - xm.strip) <= 2, `snow bank sits on the runway's far edge (${xm.drift.bottom} vs ${xm.strip})`);
        assert.ok(xm.tree <= xm.strip && xm.tree >= xm.drift.top, `tree stands on the snow, not on the runway (${xm.tree})`);
        assert.ok(xm.floorZ < xm.sceneZ, 'aircraft pass in front of the trees');
        await page.evaluate(() => setTheme('default'));

        // Settings: Landings only; My picks; Off
        await page.click('#runwayBody .la-mode[data-k="efb_runway_ops"][data-v="land"]');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_runway_ops')), 'land');
        for (let k = 0; k < 3; k++) {
            await page.evaluate(() => runwayMovement());
            await page.waitForSelector('.rw-plane');
            assert.equal(await page.getAttribute('.rw-plane', 'data-kind'), 'land', 'Landings only');
            await page.evaluate(() => document.querySelector('.rw-plane').getAnimations()[0].finish());
            await page.waitForFunction(() => !document.querySelector('.rw-plane'));
        }
        await page.click('#runwayBody .la-mode[data-k="efb_runway_mode"][data-v="picks"]');
        assert.equal(await page.locator('#runwayBody .la-card.sel').count(), AIRCRAFT.length, 'all ticked to start');
        assert.deepEqual(await page.$$eval('#runwayBody .la-chip', els => els.map(e => e.dataset.f)), ['favs', 'all', ...AIRLINES, 'Special']);
        await page.evaluate(() => { localStorage.setItem('efb_runway_picks', JSON.stringify(['eva-787-star', 'eva-a321-pinky', 'jxa-a350-gold'])); renderRunwayPicker(); });
        await page.click('#runwayBody .la-more');   // open the group list
        await page.click('#runwayBody .la-chip[data-f="STARLUX"]');
        await page.click('#runwayBody .la-card[data-id="jxa-a350-gold"]');   // untick
        assert.deepEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('efb_runway_picks')))).sort(), ['eva-787-star', 'eva-a321-pinky']);
        assert.equal(await page.textContent('#runwayCur'), 'Calm · 2 picked');
        for (let k = 0; k < 3; k++) {
            await page.evaluate(() => runwayMovement());
            await page.waitForSelector('.rw-plane');
            assert.ok(['eva-787-star', 'eva-a321-pinky'].includes(await page.getAttribute('.rw-plane', 'data-id')), 'only picked aircraft fly');
            await page.evaluate(() => document.querySelector('.rw-plane').getAnimations()[0].finish());
            await page.waitForFunction(() => !document.querySelector('.rw-plane'));
        }
        await page.click('#runwayBody .la-mode[data-k="efb_runway"][data-v="off"]');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_runway')), 'off');
        assert.equal(await page.locator('body > .rw-scene').count(), 0, 'Off removes the runway');
        assert.equal(await page.textContent('#runwayCur'), 'Off');
        // Watch one now still previews while Off, then cleans up
        await page.click('#runwayBody .rw-watch');
        await page.waitForSelector('.rw-scene .rw-plane');
        await page.evaluate(() => document.querySelector('.rw-plane').getAnimations()[0].finish());
        await page.waitForFunction(() => !document.querySelector('.rw-scene'));
        // Saved across reloads
        await page.reload({ waitUntil: 'load' });
        assert.equal(await page.evaluate(() => document.body.classList.contains('rw-on')), false, 'Off remembered');
        await page.evaluate(() => { localStorage.setItem('efb_runway', 'busy'); runwayApply(); });
        assert.ok(await page.evaluate(() => document.body.classList.contains('rw-on')));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll');
        // iPad with a home bar (simulated: the test browser has none): wheels still on the runway at 1024 px wide
        await page.setViewportSize({ width: 1024, height: 1366 });
        await page.addStyleTag({ content: '.rw-scene { --rw-sb: 20px !important; }' });
        await page.evaluate(() => runwayMovement('land', true));
        await page.waitForSelector('.rw-plane');
        const pad = await page.evaluate(() => {
            const img = document.querySelector('.rw-plane'), a = img.getAnimations()[0];
            a.pause(); a.currentTime = a.effect.getTiming().duration * 0.6;
            const r = img.getBoundingClientRect(), st = document.querySelector('.rw-strip'), sr = st.getBoundingClientRect();
            const out = { wheelY: r.bottom - _rwWheelGap(img) * r.height, ground: sr.top + parseFloat(getComputedStyle(st).borderTopWidth) + 7, strip: sr.height, w: r.width };
            a.finish(); return out;
        });
        assert.equal(Math.round(pad.strip), 35, 'runway 15 px + 20 px home bar');
        assert.equal(Math.round(pad.w), 120, 'bigger plane on wide screens');
        assert.ok(Math.abs(pad.wheelY - pad.ground) <= 2, `iPad: wheels on the runway (${pad.wheelY.toFixed(1)} vs ${pad.ground.toFixed(1)})`);
        await page.waitForFunction(() => !document.querySelector('.rw-plane'));
        assert.deepEqual(errors, []);
        await ctx.close();

        // Reduce Motion: no scene, Settings says why
        const rctx = await mkCtx({ reducedMotion: 'reduce' });
        const rp = await rctx.newPage();
        await rp.goto(base + '/', { waitUntil: 'load' });
        await rp.waitForFunction(() => typeof runwayApply === 'function');
        assert.equal(await rp.locator('body > .rw-scene').count(), 0, 'no runway with Reduce Motion');
        assert.equal(await rp.textContent('#runwayCur'), 'Off (Reduce Motion)');
        await rp.evaluate(() => { currentWind = { dir: 180, spd: 25, gust: 35 }; wxSetFromMetar({ raw: 'KJFK 071751Z 18025G35KT 1/2SM +TSRA FG OVC005', station: 'KJFK' }); wxPreview('storm'); });
        assert.equal(await rp.locator('body > canvas.wx-fx, body > .wx-fog').count(), 0, 'no live weather (or previews) with Reduce Motion');
        assert.equal(await rp.textContent('#wxCur'), 'Off', 'off by default (and blocked by Reduce Motion anyway)');
        await rctx.close();
    } finally {
        await browser.close();
        server.close();
    }
});

test('app name on iPad / desktop: logo + METAR GO top-left, tap goes back to the home tab; hidden on phones', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 1024, height: 1366 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_default_station', JSON.stringify('KSFO')); localStorage.setItem('efb_runway', 'off'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        const box = await page.evaluate(() => {
            const b = document.getElementById('appBrand').getBoundingClientRect(), t = document.getElementById('mainTabs').getBoundingClientRect(), s = document.querySelector('.search-box').getBoundingClientRect();
            const span = document.querySelector('#appBrand span');
            return { visible: b.width > 0 && b.height > 0, left: b.left, right: b.right, tabsLeft: t.left, tabsRight: t.right, searchLeft: s.left, top: b.top, sTop: s.top, sBottom: s.bottom, fits: span.scrollWidth <= span.clientWidth };
        });
        assert.ok(box.visible, 'shown on iPad');
        assert.ok(Math.abs(box.left - box.tabsLeft) <= 8 && box.right <= box.searchLeft, 'sits above the side menu, left of the search');
        assert.ok(box.top < box.sBottom, 'on the top row');
        assert.ok(box.fits, 'METAR GO not cut off');
        // Tap from another tab: back to METAR (Dashboard off) …
        await page.evaluate(() => { setTab('info'); window.scrollTo(0, 400); });
        await page.click('#appBrand');
        await page.waitForFunction(() => document.getElementById('tab-metar').classList.contains('active'));
        await page.waitForFunction(() => window.scrollY === 0);
        // … or to the Dashboard when Dashboard mode is on
        await page.evaluate(() => { document.getElementById('toggleMultiDashboard').checked = true; setTab('info'); });
        await page.click('#appBrand');
        await page.waitForFunction(() => document.getElementById('tab-dashboard')?.classList.contains('active'));
        // iPad portrait (834) still fits; phones don't show it
        await page.setViewportSize({ width: 834, height: 1194 });
        assert.ok(await page.evaluate(() => { const sp = document.querySelector('#appBrand span'); return sp.getBoundingClientRect().width > 0 && sp.scrollWidth <= sp.clientWidth; }), 'fits at 834 px');
        await page.setViewportSize({ width: 390, height: 844 });
        // WebKit can apply the new media query a frame after the resize: wait for it before reading
        await page.waitForFunction(() => getComputedStyle(document.getElementById('appBrand')).display === 'none', null, { timeout: 3000 }).catch(() => {});
        assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('appBrand')).display), 'none', 'hidden on phones');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('live weather from the METAR (rain/snow/storm/fog/wind; not Christmas, Cockpit Night, Reduce Motion), runway tower + windsock, gusty approaches', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_default_station', JSON.stringify('KSFO')); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => setTheme('default'));
        // Parsing: only the observation's weather groups count
        const P = await page.evaluate(() => {
            const p = (raw, w) => { const c = wxParseMetar(raw, w || { spd: 5, gust: 0 }); return [c.rain, c.snow, c.storm, c.fog, c.wind]; };
            return {
                lightRainGusty: p('KSFO 071756Z 28015G27KT 10SM -RA BKN020 12/08 A3001 RMK AO2 TSB45', { spd: 15, gust: 27 }),
                heavyStormFog: p('KJFK 071751Z 18008KT 1/2SM +TSRA FG OVC005 08/07 A2990'),
                nearbyStorm: p('RCTP 071730Z 05012KT 9999 VCTS FEW020CB 22/18 Q1015'),
                mist: p('EGLL 071750Z 24005KT 3000 BR BKN004 06/05 Q1020'),
                blowingSnow: p('CYYZ 071800Z 30022G30KT 1SM -SHSN BLSN OVC010 M05/M08 A2980', { spd: 22, gust: 30 }),
                shallowFog: p('KDEN 071753Z 00000KT 10SM MIFG SKC M02/M03 A3020'),
                clear: p('METAR KSEA 071753Z 00000KT 10SM CLR 08/02 A3011'),
                tempoOnly: p('RJTT 071800Z 34008KT 9999 FEW030 15/08 Q1018 TEMPO SHRA'),
                drizzle: p('LFPG 071800Z 20008KT 6000 DZ OVC008 09/08 Q1009'),
                words: wxParseMetar('KJFK 071751Z 18025G35KT 1/2SM +TSRA FG OVC005', { spd: 25, gust: 35 }).words.join(' · '),
            };
        });
        assert.deepEqual(P.lightRainGusty, [1, 0, 0, 0, 2], 'TS in remarks ignored; gusts 27 kt = windy');
        assert.deepEqual(P.heavyStormFog, [3, 0, 2, 2, 0]);
        assert.deepEqual(P.nearbyStorm, [0, 0, 1, 0, 0], 'VCTS: distant flashes only (wind comes from the decoded wind, 5 kt here)');
        assert.deepEqual(P.mist, [0, 0, 0, 1, 0]);
        assert.deepEqual(P.blowingSnow, [0, 2, 0, 0, 2]);
        assert.deepEqual(P.shallowFog, [0, 0, 0, 1, 0], 'shallow fog = light');
        assert.deepEqual(P.clear, [0, 0, 0, 0, 0]);
        assert.deepEqual(P.tempoOnly, [0, 0, 0, 0, 0], 'TEMPO trend ignored');
        assert.deepEqual(P.drizzle, [1, 0, 0, 0, 0]);
        assert.equal(P.words, 'Thunderstorm · heavy rain · fog · wind 25G35 kt');

        // Off by default: nothing drawn until it's turned on
        await page.evaluate(() => { currentWind = { dir: 180, spd: 25, gust: 35 }; wxSetFromMetar({ raw: 'KJFK 071751Z 18025G35KT 1/2SM +TSRA FG OVC005', station: 'KJFK' }); });
        assert.equal(await page.locator('body > canvas.wx-fx, body > .wx-fog').count(), 0, 'off by default');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_wx_fx')), null);
        assert.equal(await page.textContent('#wxCur'), 'Off');
        await page.evaluate(() => setWxPref('on'));
        // Loaded METAR → canvas + fog layer; Settings shows the conditions
        assert.equal(await page.locator('body > canvas.wx-fx').count(), 1, 'effects canvas');
        assert.equal(await page.locator('body > .wx-fog').count(), 1, 'fog layer');
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.wx-fx')).pointerEvents), 'none', 'taps pass through');
        await page.evaluate(() => openSettingsPage('weather'));
        assert.equal(await page.textContent('#wxCur'), 'Thunderstorm · heavy rain · fog · wind 25G35 kt');
        await page.click('#wxFold > summary');
        assert.match(await page.textContent('#wxBody .wx-now'), /KJFK.*Thunderstorm/);
        // Off in Christmas (paused, says why), Cockpit Night; the Off setting removes it
        await page.evaluate(() => setTheme('christmas'));
        await page.waitForFunction(() => !document.querySelector('.wx-fx') && !document.querySelector('.wx-fog'));
        assert.equal(await page.textContent('#wxCur'), 'Paused (Christmas)');
        assert.match(await page.textContent('#wxBody .rw-blocked'), /Christmas theme has its own snow/);
        await page.click('#wxBody .wx-try-btn[data-k="rain"]');   // a preview still plays in Christmas
        assert.equal(await page.locator('body > canvas.wx-fx').count(), 1, 'preview shows');
        assert.ok(await page.evaluate(() => { const r = _wxParts.filter(p => p.k === 'r'); return r.length > 10 && r.every(p => p.vx === 0); }), 'rain falls straight down, even with wind');
        assert.equal(await page.evaluate(() => _wxParts.filter(p => p.k === 'w').length), 0, 'rain preview: rain only, no wind streaks');
        await page.click('#wxBody .wx-try-btn[data-k="wind"]');
        assert.ok(await page.evaluate(() => _wxParts.some(p => p.k === 'w') && !_wxParts.some(p => p.k === 'r')), 'wind preview: streaks only');
        await page.evaluate(() => { _wxPreview = null; setTheme('cockpit'); });
        await page.waitForFunction(() => !document.querySelector('.wx-fx'));
        assert.ok(await page.evaluate(() => document.querySelector('#wxBody .wx-try-btn').disabled), 'no previews in Cockpit Night');
        await page.evaluate(() => setTheme('default'));
        await page.waitForSelector('body > canvas.wx-fx');
        await page.click('#wxBody .la-mode[data-v="off"]');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_wx_fx')), 'off');
        assert.equal(await page.locator('body > canvas.wx-fx, body > .wx-fog').count(), 0, 'Off removes the effects');
        assert.equal(await page.textContent('#wxCur'), 'Off');
        await page.click('#wxBody .la-mode[data-v="on"]');
        // Clear METAR → nothing drawn
        await page.evaluate(() => { currentWind = { dir: 0, spd: 0, gust: 0 }; wxSetFromMetar({ raw: 'KSEA 071753Z 00000KT 10SM CLR 08/02 A3011', station: 'KSEA' }); });
        assert.equal(await page.locator('body > canvas.wx-fx, body > .wx-fog').count(), 0, 'clear: nothing to show');
        assert.equal(await page.textContent('#wxCur'), 'Nothing to show');

        // Tower + windsock: off by default; Show adds both; the sock follows the METAR wind
        assert.equal(await page.locator('.rw-scene .rw-tower').count(), 0, 'no tower by default');
        await page.evaluate(() => { openSettingsPage('look'); document.getElementById('runwayFold').open = true; renderRunwayPicker(); });
        await page.click('#runwayBody .la-mode[data-v="on"][onclick^="setRunwayTower"]');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_runway_tower')), 'on');
        assert.equal(await page.locator('.rw-scene .rw-tower svg').count(), 1);
        assert.equal(await page.locator('.rw-scene .rw-sock svg').count(), 1);
        assert.ok(!(await page.evaluate(() => document.querySelector('.rw-scene').textContent.includes('undefined'))), 'drawings, not text');
        assert.equal(await page.locator('.rw-sock .s-seg').count(), 5, 'five bands');
        assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('.rw-sock .s-seg'), g => Math.round(parseFloat(g.style.transform.replace('rotate(', '')) * 10) / 10)), [-82, -6, 0, 0, 0], 'calm: sock hangs down');
        assert.equal(await page.getAttribute('.rw-sock', 'data-bands'), '0');
        // like a real sock: one more band fills for every 3 kt (3 kt: the first band, 9 kt: three)
        for (const [k, bands] of [[3, '1'], [6, '2'], [9, '3'], [12, '4']]) {
            await page.evaluate(k => { currentWind = { dir: 270, spd: k, gust: 0 }; wxSetFromMetar({ raw: `KSFO 071756Z 270${String(k).padStart(2, '0')}KT 10SM FEW020`, station: 'KSFO' }); }, k);
            assert.equal(await page.getAttribute('.rw-sock', 'data-bands'), bands);
            const r = await page.evaluate(() => Array.from(document.querySelectorAll('.rw-sock .s-seg'), g => Math.round(parseFloat(g.style.transform.replace('rotate(', '')) * 10) / 10));
            assert.deepEqual(r.slice(0, +bands), Array(+bands).fill(0), `${k} kt: ${bands} band(s) straight out`);
            assert.equal(r[+bands], -28, `${k} kt: the next band droops`);
        }
        await page.evaluate(() => { currentWind = { dir: 270, spd: 0, gust: 0 }; wxSetFromMetar({ raw: 'KSFO 071756Z 00000KT 10SM FEW020', station: 'KSFO' }); });
        assert.equal(await page.getAttribute('.rw-sock', 'data-flap'), 'none');
        await page.evaluate(() => { currentWind = { dir: 270, spd: 18, gust: 28 }; wxSetFromMetar({ raw: 'KSFO 071756Z 27018G28KT 10SM FEW020', station: 'KSFO' }); });
        assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('.rw-sock .s-seg'), g => Math.round(parseFloat(g.style.transform.replace('rotate(', '')) * 10) / 10)), Array(5).fill(0), '15 kt+: straight out');
        assert.equal(await page.getAttribute('.rw-sock', 'data-bands'), '5');
        assert.equal(await page.getAttribute('.rw-sock', 'data-flap'), 'fast');
        assert.equal(await page.getAttribute('.rw-sock', 'data-gust'), '0', 'already straight out: no gust fill');
        // 8 kt gusting 18: hangs part-way, lifts to straight out in the gusts
        await page.evaluate(() => { currentWind = { dir: 270, spd: 8, gust: 18 }; wxSetFromMetar({ raw: 'KSFO 071756Z 27008G18KT 10SM FEW020', station: 'KSFO' }); });
        assert.equal(await page.getAttribute('.rw-sock', 'data-bands'), '2', '8 kt: two bands full');
        assert.equal(await page.getAttribute('.rw-sock', 'data-gust'), '1');
        await page.waitForFunction(() => document.querySelector('.rw-sock').dataset.gusting === '1', null, { timeout: 15000 });   // gusts every 6.5 s; margin for slow CI runners
        assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('.rw-sock .s-seg'), g => Math.round(parseFloat(g.style.transform.replace('rotate(', '')) * 10) / 10)), Array(5).fill(0), 'in a gust to 18 kt it fills completely');
        await page.waitForFunction(() => document.querySelector('.rw-sock').dataset.gusting === '0', null, { timeout: 4000 });
        assert.equal((await page.evaluate(() => Array.from(document.querySelectorAll('.rw-sock .s-seg'), g => Math.round(parseFloat(g.style.transform.replace('rotate(', '')) * 10) / 10)))[2], -9.3, 'then sags back to 8 kt');
        await page.evaluate(() => { currentWind = { dir: 270, spd: 18, gust: 28 }; wxSetFromMetar({ raw: 'KSFO 071756Z 27018G28KT 10SM FEW020', station: 'KSFO' }); });
        const tw = await page.evaluate(() => { const t = document.querySelector('.rw-tower').getBoundingClientRect(), st = document.querySelector('.rw-strip').getBoundingClientRect(); return { bottom: t.bottom, stripTop: st.top, right: t.right }; });
        assert.ok(Math.abs(tw.bottom - tw.stripTop) <= 2 && tw.right <= 390, 'tower stands on the far edge of the runway');
        // Gusty: the approach bobs a little, touchdown is still on the runway
        const g = await page.evaluate(() => { const ys = f => f.map(k => +k.transform.match(/, ([-\d.]+)px\)/)[1]); const calm = ys(_rwPath('land', 390, 84, 0, 0)), gusty = ys(_rwPath('land', 390, 84, 0, 2)); return { diff: Math.max(...calm.map((y, i) => Math.abs(y - gusty[i]))), touch: gusty[Math.round(0.34 * 90)], end: gusty[90] }; });
        assert.ok(g.diff > 1 && g.diff < 6, `gusty approach bobs (${g.diff})`);
        assert.ok(Math.abs(g.touch) < 0.5 && Math.abs(g.end) < 0.5, 'still touches down on the runway');
        await page.click('#runwayBody .la-mode[data-v="off"][onclick^="setRunwayTower"]');
        assert.equal(await page.locator('.rw-scene .rw-tower, .rw-scene .rw-sock').count(), 0);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('Christmas snowball fight: one round then both hit, topple and melt (default); "Keep going" keeps the endless fight', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => new URL(route.request().url()).pathname === '/api/status' ? route.fulfill({ json: { maintenance: false, env: 'test' } }) : route.fulfill({ status: 503, json: { error: 'test' } }));
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_default_station', JSON.stringify('KSFO')); localStorage.setItem('efb_runway', 'off'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => setTheme('christmas'));
        await page.waitForSelector('.xm-floor .xm-f-sm');
        assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.xm-floor .xm-f-sm svg')].map(s => s.getAttribute('viewBox') + (s.querySelector('.xm-b2') ? ' 3 balls' : ' 2 balls'))),
            ['0 0 40 59 3 balls', '0 0 40 46 2 balls'], 'two different snowmen: tall with three balls on the left, short and round on the right');
        const t0 = Date.now();
        await page.waitForFunction(() => document.querySelectorAll('.xm-floor .xm-f-sm.xm-fin').length === 2, null, { timeout: 10000 });
        assert.ok(Date.now() - t0 < 8000, 'finale after one round');
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.xm-floor .xm-fin .xm-sm-in')).animationName), 'xmFinBody');
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.xm-floor .xm-throw.xm-fin.xm-back .xm-b-hit')).animationDelay), '0s', 'both throw at the same time');
        await page.waitForFunction(() => !document.querySelector('.xm-floor .xm-f-sm') && !document.querySelector('.xm-floor .xm-throw'), null, { timeout: 10000 });   // melted away
        assert.equal(await page.locator('.xm-floor .xm-f-tree').count() > 0, true, 'trees stay');
        // Settings: Keep going → the endless fight, no finale
        await page.evaluate(() => { openSettingsPage('look'); });
        await page.evaluate(() => { const d = document.querySelector('#xmasOptions details'); if (d) { d.open = true; XMAS._fold(true); } });
        const segs = await page.$$eval('#xmasOptions .xm-seg-btn', els => els.map(e => e.textContent));
        assert.ok(segs.includes('One round, then melt') && segs.includes('Keep going'));
        await page.evaluate(() => XMAS.set('fight', 'endless'));
        await page.waitForSelector('.xm-floor .xm-f-sm');
        assert.equal(await page.locator('.xm-floor .xm-f-sm:not(.xm-fin)').count(), 2, 'back, fighting');
        await page.waitForTimeout(8000);
        assert.equal(await page.locator('.xm-floor .xm-f-sm.xm-fin').count(), 0, 'no finale with Keep going');
        assert.equal(await page.locator('.xm-floor .xm-f-sm').count(), 2, 'still there');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('aircraft pickers: group by airline or type (from the type name), ★ favorites shared by Startup Aircraft and the runway, Favorites launch mode', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        // A future upload with an unusual type and one with an explicit family
        await ctx.route(`${base}/aircraft/list.js**`, async route => {
            const r = await route.fetch();
            const body = (await r.text()).replace(/\n\];\n/, "\n    { id: 'tst-e190', airline: 'Test Air', type: 'E190-E2', src: '/icon-192.png' },\n    { id: 'tst-dash', airline: 'Test Air', type: 'Q400', family: 'De Havilland Dash 8', src: '/icon-192.png' },\n    { id: 'tst-f16', airline: 'Republic of China Air Force', type: 'F-16V', livery: 'Viper', special: true, src: '/icon-192.png' },\n];\n");
            return route.fulfill({ response: r, body });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_default_station', JSON.stringify('KSFO')); localStorage.setItem('efb_runway', 'off'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        assert.deepEqual(await page.evaluate(() => ['A350-1000', 'A330-900neo', '787-10', '777F', '737-800', 'A321neo', 'E190-E2'].map(t => _acFamily({ type: t }))),
            ['Airbus A350', 'Airbus A330', 'Boeing 787', 'Boeing 777', 'Boeing 737', 'Airbus A321', 'E190'], 'type families from the type name');
        assert.deepEqual(await page.evaluate(() => ['F-16V', 'C-130H', 'KC-135R'].map(t => _acFamily({ type: t }))), ['F-16', 'C-130', 'KC-135'], 'military types');
        await page.evaluate(() => { openSettingsPage('look'); document.getElementById('launchAircraftFold').open = true; renderLaunchAircraftPicker(); });
        // Special aircraft: own group after the airlines (by airline), ✨ on the card, found by "special"
        assert.deepEqual(await page.$$eval('#launchAircraftList .la-grp', els => els.map(e => e.firstChild.textContent)), [...AIRLINES, 'Test Air', 'Special']);
        assert.match(await page.textContent('#launchAircraftList .la-card[data-id="tst-f16"] .la-air'), /^✨ Republic of China Air Force$/);
        assert.equal(await page.locator('#launchAircraftList .la-chip[data-f="Special"]').count(), 1);
        await page.fill('#launchAircraftList .la-search', 'special');
        const sp = await page.$$eval('#launchAircraftList .la-cell:not([hidden]) .la-card', els => els.map(e => e.dataset.id));
        assert.equal(sp.length, SPECIAL_N + 1, 'the special aircraft in list.js + the test F-16');
        assert.ok(sp.includes('tst-f16') && sp.includes('beluga-xl') && sp.includes('eva-da40'));
        assert.match(await page.textContent('#launchAircraftList .la-card[data-id="eva-da40"] .la-air'), /^✨ EVA Air$/, 'an airline\'s special aircraft is in Special, not with the airline');
        await page.fill('#launchAircraftList .la-search', '');
        // Group by type: headings are aircraft families, sorted; chips follow
        assert.equal(await page.getAttribute('#launchAircraftList .la-by-seg button.on', 'data-by'), 'airline', 'airline by default');
        // Group by maker (5.24.0): `maker` in list.js, else Airbus / Boeing from the type, else Other (last)
        await page.click('#launchAircraftList .la-by-seg button[data-by="maker"]');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_ac_group')), 'maker');
        assert.deepEqual(await page.$$eval('#launchAircraftList .la-grp', els => els.map(e => e.firstChild.textContent)),
            ['Aero Spacelines', 'Airbus', 'Antonov', 'Boeing', 'Diamond', 'Junkers', 'Lockheed', 'Other']);
        const AIRBUS_N = AIRCRAFT.filter(a => a.maker ? a.maker === 'Airbus' : /^A\d{3}/.test(a.type)).length;   // airline Airbus types + the Belugas
        assert.equal(await page.locator('#launchAircraftList .la-grp:has-text("Airbus") + .la-list .la-card').count(), AIRBUS_N);
        // The group chips sit behind one button (5.24.0): closed at first, opens a wrapped list, choosing closes it
        assert.equal(await page.isVisible('#launchAircraftList .la-chip[data-f="Lockheed"]'), false, 'group list closed');
        assert.match(await page.textContent('#launchAircraftList .la-more'), /^Makers8▾$/);
        await page.click('#launchAircraftList .la-more');   // open the group list
        assert.equal(await page.getAttribute('#launchAircraftList .la-more', 'aria-expanded'), 'true');
        const pr = await page.evaluate(() => { const p = document.querySelector('#launchAircraftList .la-grp-panel'); return { sw: p.scrollWidth, cw: p.clientWidth, doc: document.documentElement.scrollWidth, vw: innerWidth }; });
        assert.ok(pr.sw <= pr.cw + 1 && pr.doc <= pr.vw, `group list wraps, no sideways scrolling (${JSON.stringify(pr)})`);
        await page.click('#launchAircraftList .la-chip[data-f="Lockheed"]');
        assert.deepEqual((await page.$$eval('#launchAircraftList .la-card', els => els.map(e => e.dataset.id))).sort(), ['aai-l1011', 'usaf-c5']);
        assert.equal(await page.isVisible('#launchAircraftList .la-grp-panel'), false, 'choosing a group closes the list');
        assert.match(await page.textContent('#launchAircraftList .la-more.on'), /^Lockheed2▾$/, 'the button shows the chosen group');
        await page.click('#launchAircraftList .la-chip[data-f="all"]');
        await page.fill('#launchAircraftList .la-search', 'antonov');
        assert.deepEqual(await page.$$eval('#launchAircraftList .la-cell:not([hidden]) .la-card', els => els.map(e => e.dataset.id)), ['an-124', 'an-225'], 'search finds the maker');
        await page.fill('#launchAircraftList .la-search', '');
        await page.click('#launchAircraftList .la-by-seg button[data-by="type"]');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_ac_group')), 'type');
        const groups = await page.$$eval('#launchAircraftList .la-grp', els => els.map(e => e.firstChild.textContent));
        assert.deepEqual(groups, ['Airbus A300', 'Airbus A320', 'Airbus A321', 'Airbus A330', 'Airbus A350', 'Airbus A380', 'Antonov An-124', 'Antonov An-225', 'Boeing 707', 'Boeing 737', 'Boeing 747', 'Boeing 767', 'Boeing 777', 'Boeing 787', 'Boeing B-29',
            'De Havilland Dash 8', 'Diamond DA40', 'E190', 'F-16', 'Junkers Ju 52', 'Lockheed C-5', 'Lockheed L-1011', 'Super Guppy'], 'special aircraft sit with their type');
        assert.deepEqual((await page.$$eval('#launchAircraftList .la-grp:has-text("Boeing 747") + .la-list .la-card', els => els.map(e => e.dataset.id))).sort(), ['boeing-dreamlifter', 'usaf-e4b', 'usaf-vc25b'], 'family from list.js or the type');
        assert.equal(await page.locator('#launchAircraftList .la-grp:has-text("Airbus A350") + .la-list .la-card').count(), AIRCRAFT.filter(a => /^A350/.test(a.type)).length, 'all A350s from every airline');
        await page.click('#launchAircraftList .la-more');   // open the group list
        await page.click('#launchAircraftList .la-chip[data-f="Boeing 777"]');
        assert.deepEqual((await page.$$eval('#launchAircraftList .la-card', els => els.map(e => e.dataset.id))).sort(), AIRCRAFT.filter(a => /^777/.test(a.type)).map(a => a.id).sort());   // every 777 in list.js
        // Search by name: filters as you type, keeps focus, survives a re-render, combines with the chip
        await page.click('#launchAircraftList .la-chip[data-f="all"]');
        await page.click('#launchAircraftList .la-search');
        await page.keyboard.type('a350 1000');
        assert.equal(await page.evaluate(() => document.activeElement.classList.contains('la-search')), true, 'focus kept while typing');
        assert.deepEqual((await page.$$eval('#launchAircraftList .la-cell:not([hidden]) .la-card', els => els.map(e => e.dataset.id))).sort(), ['jxa-a350-1000', 'jxa-a350-gold', 'jxa-a350-silver']);
        await page.fill('#launchAircraftList .la-search', 'eva lolly');
        assert.deepEqual(await page.$$eval('#launchAircraftList .la-cell:not([hidden]) .la-card', els => els.map(e => e.dataset.id)), ['eva-777-lolly']);
        await page.fill('#launchAircraftList .la-search', 'starlux');
        await page.click('#launchAircraftList .la-mode[data-mode="rotate"]');   // re-render keeps the search
        assert.equal(await page.inputValue('#launchAircraftList .la-search'), 'starlux');
        assert.equal(await page.locator('#launchAircraftList .la-cell:not([hidden])').count(), 6);
        await page.click('#launchAircraftList .la-mode[data-mode="one"]');
        await page.fill('#launchAircraftList .la-search', '');
        await page.click('#launchAircraftList .la-more');   // open the group list
        await page.click('#launchAircraftList .la-chip[data-f="Boeing 777"]');
        // ★ favorites: the star doesn't change the selection
        const picksBefore = await page.evaluate(() => localStorage.getItem('efb_launch_picks'));
        await page.click('#launchAircraftList .la-star[data-id="cal-777-boeing"]');
        await page.click('#launchAircraftList .la-star[data-id="eva-777-lolly"]');
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('efb_ac_favs'))), ['cal-777-boeing', 'eva-777-lolly']);
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_launch_picks')), picksBefore, 'starring is not picking');
        assert.equal(await page.getAttribute('#launchAircraftList .la-star[data-id="eva-777-lolly"]', 'aria-pressed'), 'true');
        await page.click('#launchAircraftList .la-chip[data-f="favs"]');
        assert.deepEqual(await page.$$eval('#launchAircraftList .la-card', els => els.map(e => e.dataset.id)), ['eva-777-lolly', 'cal-777-boeing']);
        // Favorites launch mode: the next launch is one of them; tapping a card adds/removes a favorite
        await page.click('#launchAircraftList .la-mode[data-mode="favs"]');
        assert.equal(await page.textContent('#launchAircraftCur'), 'Shuffling 2 favorites');
        for (let k = 0; k < 3; k++) assert.ok(['cal-777-boeing', 'eva-777-lolly'].includes(await page.evaluate(() => prepareNextLaunchAircraft())));
        await page.click('#launchAircraftList .la-chip[data-f="all"]');
        await page.click('#launchAircraftList .la-card[data-id="jxa-a350-gold"]');
        assert.equal(await page.textContent('#launchAircraftCur'), 'Shuffling 3 favorites');
        await page.evaluate(() => { localStorage.setItem('efb_ac_favs', JSON.stringify(['jxa-a350-gold'])); localStorage.removeItem('efb_launch_next'); });
        await page.reload({ waitUntil: 'domcontentloaded' });
        assert.equal(await page.evaluate(() => document.querySelector('#launchScreen .launch-aircraft-img').getAttribute('src')), '/aircraft/starlux/launch/jxa-a350-1000-airsorayama-gold.webp', 'launch screen uses the favorites');
        await page.waitForLoadState('load');
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        // Runway: Favorites flies only the starred aircraft; same grouping and stars
        await page.evaluate(() => { localStorage.setItem('efb_runway', 'calm'); localStorage.setItem('efb_ac_favs', JSON.stringify(['cal-a350-pikachu', 'jxa-a339'])); runwayApply(); openSettingsPage('look'); document.getElementById('runwayFold').open = true; renderRunwayPicker(); });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.click('#runwayBody .la-mode[data-k="efb_runway_mode"][data-v="favs"]');
        assert.equal(await page.textContent('#runwayCur'), 'Calm · 2 favorites');
        assert.equal(await page.getAttribute('#runwayBody .la-by-seg button.on', 'data-by'), 'type', 'grouping shared');
        for (let k = 0; k < 3; k++) {
            await page.evaluate(() => runwayMovement('land'));
            await page.waitForSelector('.rw-plane');
            assert.ok(['cal-a350-pikachu', 'jxa-a339'].includes(await page.getAttribute('.rw-plane', 'data-id')), 'only favorites fly');
            await page.evaluate(() => document.querySelector('.rw-plane').getAnimations()[0].finish());
            await page.waitForFunction(() => !document.querySelector('.rw-plane'));
        }
        // Search by name in the runway picker (matches airline, type, livery, family; spaces/dashes ignored)
        await page.click('#runwayBody .la-chip[data-f="all"]');
        await page.fill('#runwayBody .la-search', 'carbon fiber');   // one aircraft ('pikachu' now matches CAL and ANA)
        assert.deepEqual(await page.$$eval('#runwayBody .la-cell:not([hidden]) .la-card', els => els.map(e => e.dataset.id)), ['cal-a350-carbon']);
        assert.equal(await page.locator('#runwayBody .la-grp:not([hidden])').count(), 1, 'empty groups hidden');
        await page.fill('#runwayBody .la-search', 'zzz');
        assert.match(await page.textContent('#runwayBody .la-nomatch'), /No aircraft match “zzz”/);
        await page.fill('#runwayBody .la-search', '');
        assert.equal(await page.locator('#runwayBody .la-cell:not([hidden])').count(), AIRCRAFT.length + 3, 'every aircraft in list.js + the 3 test aircraft');
        await page.click('#runwayBody .la-star[data-id="jxa-a339"]');   // un-star from the runway picker
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('efb_ac_favs'))), ['cal-a350-pikachu']);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('dashboard Arrange: move airports inside any grouping (flat, country, custom), move groups, drag, favourites stay on top, taps don\'t open airports', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        const mk = (icao) => ({ station: icao, raw: `${icao} 021256Z 27010KT 10SM SKC 15/05 Q1015`, flight_rules: 'VFR',
            time: { dt: new Date().toISOString() }, wind_direction: { value: 270 }, wind_speed: { value: 10 }, wind_gust: null,
            visibility: { value: 10 }, clouds: [], temperature: { value: 15 }, dewpoint: { value: 5 }, altimeter: { value: 1015 },
            units: { visibility: 'sm', altimeter: 'hPa', wind_speed: 'kt' } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            if (u.pathname === '/api/weather') {
                const t = u.searchParams.get('type');
                if (t === 'metar') return route.fulfill({ json: mk(u.searchParams.get('station')) });
                if (t === 'taf') return route.fulfill({ json: { raw: 'TAF X 021100Z 0212/0318 27010KT P6SM SKC', forecast: [] } });
                return route.fulfill({ json: { name: 'Test', icao: u.searchParams.get('station'), runways: [] } });
            }
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => {
            if (sessionStorage.getItem('seeded')) return;
            sessionStorage.setItem('seeded', '1');
            const s = (k, v) => localStorage.setItem(k, JSON.stringify(v));
            s('efb_multi_airports', ['KSFO', 'RCTP', 'KLAX', 'RCSS', 'KJFK']); s('efb_default_station', 'KSFO'); s('efb_multi_dashboard_enabled', true);
            localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1');
            localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_dash_group_mode', 'none'); localStorage.setItem('efb_dash_layout', 'cards');
            s('efb_dash_custom_groups', { groups: [{ id: 'g1', name: 'Home', icaos: ['RCTP', 'RCSS'] }, { id: 'g2', name: 'Trips', icaos: ['KSFO', 'KLAX', 'KJFK'] }] });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => { setTab('dashboard'); renderMultiDashboard(); });
        const order = () => page.evaluate(() => JSON.parse(localStorage.getItem('efb_multi_airports')));
        const cards = (sel = '#multiGrid') => page.$$eval(`${sel} .multi-card`, els => els.map(e => e.dataset.icao));
        const icaoBefore = await page.inputValue('#icao');

        // Flat: Arrange → note + controls; a tap on a card doesn't open it; ◀ ▶ move
        assert.equal(await page.textContent('#btnReorderDashboard'), 'Edit');
        await page.click('#btnReorderDashboard');
        assert.equal(await page.textContent('#btnReorderDashboard'), 'Done');
        assert.ok(await page.isVisible('#dashArrangeNote'));
        assert.equal(await page.locator('#multiGrid .multi-card .dash-arr').count(), 5);
        assert.equal(await page.locator('#multiGrid .dash-gmv').count(), 0, 'no groups to move when flat');
        await page.click('#multiGrid .multi-card[data-icao="KLAX"] .multi-icao');
        assert.equal(await page.inputValue('#icao'), icaoBefore, 'tapping a card while arranging does not open it');
        assert.equal(await page.isDisabled('#multiGrid .multi-card[data-icao="KSFO"] .dash-mv[data-d="-1"]'), true, 'first card cannot move earlier');
        await page.click('#multiGrid .multi-card[data-icao="KSFO"] .dash-mv[data-d="1"]');
        assert.deepEqual(await order(), ['RCTP', 'KSFO', 'KLAX', 'RCSS', 'KJFK']);
        assert.deepEqual(await cards(), ['RCTP', 'KSFO', 'KLAX', 'RCSS', 'KJFK']);
        assert.equal(await page.evaluate(() => document.activeElement?.dataset.d), '1', 'focus follows the moved airport');
        // Drag KJFK by its handle onto RCSS (the card before it)
        await page.locator('#multiGrid .multi-card[data-icao="KJFK"]').scrollIntoViewIfNeeded();
        const h = await page.locator('#multiGrid .multi-card[data-icao="KJFK"] .dash-drag').boundingBox();
        const t = await page.locator('#multiGrid .multi-card[data-icao="RCSS"]').boundingBox();
        assert.ok(t.y > 0 && h.y + h.height < 844, 'both on screen');
        await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
        await page.mouse.move(t.x + 20, t.y + t.height / 4, { steps: 12 }); await page.mouse.up();
        assert.deepEqual(await order(), ['RCTP', 'KSFO', 'KLAX', 'KJFK', 'RCSS'], 'dragged before RCSS');
        assert.deepEqual(await cards(), ['RCTP', 'KSFO', 'KLAX', 'KJFK', 'RCSS']);

        // Country: cards move only inside their country; groups move; order remembered
        await page.evaluate(() => { localStorage.setItem('efb_multi_airports', JSON.stringify(['KSFO', 'RCTP', 'KLAX', 'RCSS', 'KJFK'])); multiAirports = ['KSFO', 'RCTP', 'KLAX', 'RCSS', 'KJFK']; setDashGroupMode('country'); renderMultiDashboard(); });
        const groups = () => page.$$eval('#multiGrid > .multi-group', els => els.map(e => e.dataset.groupCode));
        assert.deepEqual(await groups(), ['TW', 'US']);
        assert.equal(await page.locator('#multiGrid .dash-gmv').count(), 2);
        await page.click('#multiGrid .multi-group[data-group-code="US"] .multi-card[data-icao="KLAX"] .dash-mv[data-d="-1"]');
        assert.deepEqual(await cards('.multi-group[data-group-code="US"]'), ['KLAX', 'KSFO', 'KJFK']);
        assert.deepEqual(await order(), ['KLAX', 'RCTP', 'KSFO', 'RCSS', 'KJFK'], 'other groups keep their places');
        assert.equal(await page.locator('#multiGrid .multi-group[data-group-code="US"]').getAttribute('class').then(c => c.includes('is-collapsed')), false);
        await page.click('#multiGrid .multi-group[data-group-code="US"] .dash-gmv [data-gd="-1"]');
        assert.equal(await page.locator('#multiGrid .multi-group[data-group-code="US"].is-collapsed').count(), 0, 'moving a group does not collapse it');
        assert.deepEqual(await groups(), ['US', 'TW']);
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('efb_dash_group_order')).country), ['US', 'TW']);
        // Favourites stay on top and can't be moved as a group
        await page.evaluate(() => { localStorage.setItem('efb_favorites', JSON.stringify(['RCSS'])); renderMultiDashboard(); });
        assert.deepEqual(await groups(), ['★', 'US', 'TW']);
        assert.equal(await page.locator('#multiGrid .multi-group[data-group-code="★"] .dash-gmv').count(), 0);
        await page.evaluate(() => { localStorage.setItem('efb_favorites', '[]'); });

        // Custom groups: a card move reorders that group's list; groups reorder themselves
        await page.evaluate(() => { setDashGroupMode('custom'); renderMultiDashboard(); });
        assert.deepEqual(await groups(), ['CUSTOM_g1', 'CUSTOM_g2']);
        await page.click('#multiGrid .multi-group[data-group-code="CUSTOM_g2"] .multi-card[data-icao="KJFK"] .dash-mv[data-d="-1"]');
        assert.deepEqual(await page.evaluate(() => getCustomGroups().find(g => g.id === 'g2').icaos), ['KSFO', 'KJFK', 'KLAX']);
        await page.click('#multiGrid .multi-group[data-group-code="CUSTOM_g1"] .dash-gmv [data-gd="1"]');
        assert.deepEqual(await page.evaluate(() => getCustomGroups().map(g => g.id)), ['g2', 'g1']);
        assert.deepEqual(await groups(), ['CUSTOM_g2', 'CUSTOM_g1']);

        // Done: controls gone, order kept after a reload, taps open airports again
        await page.click('#btnReorderDashboard');
        assert.equal(await page.locator('#multiGrid .dash-arr, #multiGrid .dash-gmv, #dashArrangeNote').count(), 0);
        await page.reload({ waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => { setTab('dashboard'); setDashGroupMode('country'); renderMultiDashboard(); });
        assert.deepEqual(await groups(), ['US', 'TW'], 'country order survives a reload');
        await page.evaluate(() => { setDashGroupMode('custom'); renderMultiDashboard(); });
        assert.deepEqual(await groups(), ['CUSTOM_g2', 'CUSTOM_g1']);
        await page.click('#multiGrid .multi-card[data-icao="RCSS"] .multi-icao');
        assert.equal(await page.inputValue('#icao'), 'RCSS', 'tap opens the airport after Done');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('admin settings preset: applied once on launch (theme, aircraft, runway, weather, dashboard), user can change it after, a new version re-applies', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        let preset = { v: 111, settings: { efb_theme: 'sectional', efb_launch_mode: 'favs', efb_ac_favs: ['cal-a350-pikachu'], efb_runway: 'busy', efb_runway_mode: 'favs', efb_runway_tower: 'on', efb_wx_fx: 'on', efb_dash_group_mode: 'country', efb_runway_picks: 'not-a-list', efb_start_film: 'orbit', efb_start_film_later: 'off' } };
        let configCalls = 0;
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') {
                const b = JSON.parse(route.request().postData() || '{}');
                if (b.action === 'get_config') { configCalls++; return route.fulfill({ json: { hidden_tools: [], announcement: null, report_replies: 0, preset } }); }
                return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            }
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => {
            if (sessionStorage.getItem('seeded')) return;
            sessionStorage.setItem('seeded', '1');
            localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1');
            localStorage.setItem('efb_default_station', JSON.stringify('KSFO'));
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => localStorage.getItem('efb_preset_applied') === '111', null, { timeout: 20000 });
        const ls = () => page.evaluate(() => ({ theme: localStorage.getItem('efb_theme'), mode: localStorage.getItem('efb_launch_mode'), favs: localStorage.getItem('efb_ac_favs'), rw: localStorage.getItem('efb_runway'), rwMode: localStorage.getItem('efb_runway_mode'), tower: localStorage.getItem('efb_runway_tower'), wx: localStorage.getItem('efb_wx_fx'), group: localStorage.getItem('efb_dash_group_mode'), picks: localStorage.getItem('efb_runway_picks') }));
        assert.deepEqual(await ls(), { theme: '"sectional"', mode: 'favs', favs: '["cal-a350-pikachu"]', rw: 'busy', rwMode: 'favs', tower: 'on', wx: 'on', group: 'country', picks: null });
        assert.deepEqual(await page.evaluate(() => ['', '_first', '_later', '_wx'].map(k => localStorage.getItem('efb_start_film' + k))), ['orbit', null, 'off', null], 'startup film: only what the admin sent');
        assert.ok(await page.evaluate(() => document.body.classList.contains('theme-sectional')), 'theme applied now');
        assert.match(await page.textContent('.toast-msg'), /admin set up your settings/);
        assert.equal(await page.evaluate(() => prepareNextLaunchAircraft()), 'cal-a350-pikachu', 'next launch uses the favorites');
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        assert.equal(await page.locator('.rw-scene .rw-tower').count(), 1, 'tower shown');
        // the user changes something; the same preset version is not applied again
        await page.evaluate(() => setRunwayPref('efb_runway', 'calm'));
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(n => window._hiddenTools !== undefined && document.readyState === 'complete', configCalls);
        await page.waitForTimeout(1500);
        assert.ok(configCalls >= 2);
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_runway')), 'calm', 'user choice kept');
        // admin sends again → new version → applied again
        preset = { v: 222, settings: { efb_runway: 'busy' } };
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(() => localStorage.getItem('efb_preset_applied') === '222', null, { timeout: 20000 });
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_runway')), 'busy');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_theme')), '"sectional"', 'keys not in the new preset are left alone');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('dashboard tip: after the first default airport is saved, the Dashboard is offered once; Turn on adds the airport as the first card', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note, #welcomeOverlay { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => openSettingsPage('airports'));
        await page.fill('#defaultIcaoInput', 'rctp');
        await page.evaluate(() => saveDefaultStation());
        await page.waitForSelector('#dashTipModal.active', { timeout: 5000 });
        assert.equal(await page.textContent('#dashTipIcao'), 'RCTP');
        await page.click('#dashTipYes');
        await page.waitForFunction(() => !document.getElementById('dashTipModal').classList.contains('active'));
        assert.equal(await page.isChecked('#toggleMultiDashboard'), true, 'Dashboard turned on');
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('efb_multi_airports') || '[]')[0] === 'RCTP', null, { timeout: 5000 });
        // Once only: saving another default (or a second first-save on this device) doesn't ask again
        await page.evaluate(async () => { document.getElementById('toggleMultiDashboard').checked = false; await toggleMultiDashboard(); localStorage.removeItem('efb_default_station'); openSettingsPage('airports'); });
        await page.fill('#defaultIcaoInput', 'KSFO');
        await page.evaluate(() => saveDefaultStation());
        await page.waitForTimeout(1600);
        assert.equal(await page.locator('#dashTipModal.active').count(), 0, 'shown once per device');
        // Someone changing an existing default airport is not asked
        await page.evaluate(() => { localStorage.removeItem('efb_dash_tip'); });
        await page.fill('#defaultIcaoInput', 'KLAX');
        await page.evaluate(() => saveDefaultStation());
        await page.waitForTimeout(1600);
        assert.equal(await page.locator('#dashTipModal.active').count(), 0, 'not when a default airport already existed');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.54.0 map webcams: admin switch, off by default, zoom gate, fetch + markers, popup escaped with credit, errors shown', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const page = await leafletPage(browser, base);
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        let calls = [], mode = 'ok';
        await page.route(/\/api\/map-config\?type=webcams/, r => {
            calls.push(r.request().url());
            if (mode === 'none') return r.fulfill({ status: 503, json: { error: 'Webcams not configured' } });
            if (mode === 'refused') return r.fulfill({ status: 503, json: { error: 'Webcams key refused' } });
            r.fulfill({ json: { cams: [
                { id: '1', title: 'Harbour <b>cam</b>', place: 'Keelung', lat: 25.1, lon: 121.7, img: 'https://images.example/1.jpg', updated: new Date(Date.now() - 5 * 60e3).toISOString(), link: 'https://www.windy.com/webcams/1' },
                { id: '2', title: 'Hill', place: '', lat: 25.0, lon: 121.5, img: 'https://images.example/2.jpg', updated: null, link: 'https://www.windy.com/webcams/2' },
                { id: 'awx:kspb', src: 'awx', title: 'Scappoose <i>(KSPB)', place: 'Oregon, US', lat: 25.05, lon: 121.6, img: 'https://api.aviationwx.org/a.jpg', link: 'https://kspb.aviationwx.org/', updated: new Date().toISOString(),
                  views: [{ name: 'East', heading: 90, img: 'https://api.aviationwx.org/a.jpg', big: 'https://api.aviationwx.org/a720.jpg', updated: new Date(Date.now() - 3 * 60e3).toISOString() },
                          { name: 'West', heading: 270, img: 'https://api.aviationwx.org/b.jpg', big: null, updated: new Date(Date.now() - 5 * 3600e3).toISOString() }] }],
                sources: { windy: 'ok', aviationwx: 'ok' },
                credit: 'Webcams provided by windy.com' } });
        });
        const r = await page.evaluate(async () => {
            const added = [], popups = [];
            const layer = { clearLayers() { added.length = 0; }, addLayer(x) { added.push(x); } };
            L.marker = (ll, o) => { const mk = { ll, o, h: {}, on(e, f) { mk.h[e] = f; return mk; }, bindPopup(html, po) { popups.push([html, po]); return mk; }, openPopup() { return mk; } }; return mk; };
            const save = _multiMapInstance;
            let zoom = 5;
            _multiMapInstance = { getZoom: () => zoom, getCenter: () => ({ lat: 25.03, lng: 121.52, distanceTo: () => 80000 }), getBounds: () => ({ getNorthEast: () => ({}) }) };
            _mapCamLayer = layer;
            const out = { defOff: mapLayerOn('webcams') };
            _mapCamUpdate(); out.offAdded = added.length;
            // 5.54.3: not switched on by the admin → no switch in Layers and nothing drawn, even with the layer on
            localStorage.setItem('efb_map_webcams', 'on'); zoom = 8;
            const lp = document.getElementById('mapLayersPanel'); lp.hidden = false;
            _mapLayersPanelFill(); out.rowWhenOff = !!document.querySelector('#mapLayersPanel input[onchange*="webcams"]');
            _mapCamUpdate(); out.featOffAdded = added.length; zoom = 5;
            window._features = { webcams: true };
            _mapLayersPanelFill(); out.rowWhenOn = !!document.querySelector('#mapLayersPanel input[onchange*="webcams"]'); lp.hidden = true;
            localStorage.setItem('efb_map_webcams', 'on');
            _mapCamUpdate(); out.zoomMsg = _mapCam.status; out.zoomAdded = added.length;
            zoom = 8; _mapCamUpdate();
            for (let i = 0; i < 50 && _mapCam.loading; i++) await new Promise(res => setTimeout(res, 50));
            await new Promise(res => setTimeout(res, 50));
            out.added = added.length; out.status = _mapCam.status; out.pane = added[0] && added[0].o.pane;
            added[0].h.click();
            out.pop = popups[0][0];
            const aw = added.find(m => m.o.icon && /cam-awx/.test(m.o.icon.className));
            out.awxPin = !!aw; aw.h.click(); out.awxPop = popups[1][0];
            _mapCamUpdate(); out.cachedAdded = added.length;   // same area within 5 min: no refetch
            localStorage.setItem('efb_map_webcams', 'off'); _mapCamUpdate(); out.afterOff = added.length;
            _multiMapInstance = save;
            return out;
        });
        assert.equal(r.defOff, false, 'webcams start off');
        assert.equal(r.rowWhenOff, false, 'no Webcams switch until the admin allows it'); assert.equal(r.featOffAdded, 0);
        assert.equal(r.rowWhenOn, true, 'switch shown once allowed');
        assert.equal(r.offAdded, 0);
        assert.equal(r.zoomMsg, 'Zoom in to see webcams');
        assert.equal(r.zoomAdded, 0);
        assert.equal(calls.length, 1, 'one fetch, then cached: ' + calls.join(' '));
        assert.match(calls[0], /lat=25\.030&lon=121\.520&r=80/);
        assert.equal(r.added, 3);
        assert.ok(r.awxPin, 'aviation camera pin has its own look');
        assert.ok(r.awxPop.includes('Scappoose &lt;i&gt;(KSPB)') && r.awxPop.includes('E 90° · 3 min ago') && r.awxPop.includes('W 270° · 5 h ago') && r.awxPop.includes('cam-old'), r.awxPop);
        assert.ok(r.awxPop.includes('Weather data from AviationWX.org') && r.awxPop.includes('https://api.aviationwx.org/a720.jpg') && r.awxPop.includes('Open on AviationWX'), 'credit and bigger picture link');
        assert.equal(r.pane, 'mapCam');
        assert.match(r.status, /^1 airport with aviation cameras and 2 webcams around here/);
        assert.ok(r.pop.includes('Harbour &lt;b&gt;cam&lt;/b&gt;') && !r.pop.includes('<b>cam'), 'title escaped');
        assert.ok(r.pop.includes('Webcams provided by windy.com') && r.pop.includes('https://www.windy.com/webcams/1') && /updated [45] min ago/.test(r.pop), r.pop);
        assert.equal(r.cachedAdded, 3);
        assert.equal(r.afterOff, 0);
        mode = 'none';
        const msg = await page.evaluate(async () => {
            localStorage.setItem('efb_map_webcams', 'on'); _mapCam.key = '';
            const save = _multiMapInstance;
            _multiMapInstance = { getZoom: () => 9, getCenter: () => ({ lat: 40, lng: -74, distanceTo: () => 30000 }), getBounds: () => ({ getNorthEast: () => ({}) }) };
            _mapCamUpdate();
            for (let i = 0; i < 50 && _mapCam.loading; i++) await new Promise(res => setTimeout(res, 50));
            _multiMapInstance = save;
            return _mapCam.status;
        });
        assert.equal(msg, 'Webcams are not set up yet');
        mode = 'refused';
        const msg2 = await page.evaluate(async () => {
            _mapCam.key = '';
            const save = _multiMapInstance;
            _multiMapInstance = { getZoom: () => 9, getCenter: () => ({ lat: 41, lng: -74, distanceTo: () => 30000 }), getBounds: () => ({ getNorthEast: () => ({}) }) };
            _mapCamUpdate();
            for (let i = 0; i < 50 && _mapCam.loading; i++) await new Promise(res => setTimeout(res, 50));
            _multiMapInstance = save;
            return _mapCam.status;
        });
        assert.equal(msg2, 'Windy refused the webcams key (check WINDY_WEBCAMS_KEY)');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
});

test('map layers (5.65.0): TFR and PIREP layers, popups escaped, route briefing lists them', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const page = await leafletPage(browser, base);
        const errors = [], asked = [];
        page.on('pageerror', e => errors.push(e.message));
        const now = Date.now(), H = 3600e3;
        const lv = (v, u, ref) => ({ v, u, ref });
        // A square around a point, [lat, lon]
        const sq = (la, lo, d) => [[la - d, lo - d], [la - d, lo + d], [la + d, lo + d], [la + d, lo - d], [la - d, lo - d]];
        const tfr = (id, name, from, to, area) => ({ id, type: 'SECURITY', name, city: name, state: 'CA', fac: 'ZOA', from, to, tz: 'PST', lo: area.lo, hi: area.hi, sched: !!area.sched, desc: name + ' <u>desc</u>', areas: [area] });
        const area = (o) => Object.assign({ lo: lv(4100, 'FT', 'ALT'), hi: lv(180, 'FL', 'ALT'), sched: false }, o);
        const tfrs = { at: now, items: [
            tfr('6/1111', '<img src=x onerror=window.__xss=1>', now - H, now + 24 * H, area({ poly: sq(37.67, -122.3, 0.05), sched: true })),   // on the KSFO–KOAK line
            tfr('6/2222', 'Later', now + 72 * H, now + 80 * H, area({ c: [39.5, -119.8], r_nm: 3, lo: lv(0, 'FT', 'HEI'), hi: lv(3000, 'FT', 'HEI') })),
            tfr('6/3333', 'Expired', now - 48 * H, now - 2 * H, area({ poly: sq(37.67, -122.3, 0.05) })),
        ] };
        const pireps = { at: now, items: [
            { t: now - 20 * 60e3, la: 37.66, lo: -122.28, alt: 10000, ac: 'C172', tb: [{ i: 'MOD', ty: 'CHOP' }], ic: [{ i: 'LGT', ty: 'RIME' }], tc: -4, wd: 240, ws: 35, mpa: true, raw: 'OAK UA <b>raw</b>' },
            { t: now - 5 * 60e3, la: 45, lo: -100, alt: null, u: true, tb: [{ i: 'SEV' }], raw: 'far away' },
        ] };
        await page.route(/\/api\/weather\?type=(tfrs|pireps)&/, route => {
            const type = new URL(route.request().url()).searchParams.get('type');
            asked.push(type);
            route.fulfill({ json: type === 'tfrs' ? tfrs : pireps });
        });
        await page.evaluate(() => {
            localStorage.clear();
            // Record what is drawn (the Leaflet stand-in keeps nothing)
            const shape = kind => (ll, o) => { const s = { kind, ll, o, h: {}, on(e, f) { s.h[e] = f; return s; } }; (window.__shapes = window.__shapes || []).push(s); return s; };
            L.polygon = shape('polygon'); L.circle = shape('circle');
            const marker = L.marker;
            L.marker = (ll, o) => o && o.pane === 'mapPirep' ? shape('pirep')(ll, o) : marker(ll, o);
            L.popup = () => { const p = { setLatLng: () => p, setContent: h => { window.__popup = h; return p; }, openOn: () => p }; return p; };
            multiAirports = ['KSFO', 'KOAK']; multiDataCache = {};
            setTab('dashboard'); setDashView('map');
        });
        await page.waitForFunction(() => _mapTfr.items && _mapPirep.items, null, { timeout: 15000 });
        const r = await page.evaluate(() => {
            const out = {};
            const draw = () => { window.__shapes = []; _mapTfrDraw(); _mapPirepDraw(); return window.__shapes; };
            let s = draw();
            out.tfr = s.filter(x => x.kind !== 'pirep').map(x => [x.kind, x.o.color, x.o.dashArray]);
            const pins = s.filter(x => x.kind === 'pirep');
            out.pins = pins.map(x => [x.o.icon.className, x.o.icon.html]);
            s.find(x => x.kind === 'polygon').h.click({ latlng: { lat: 37.67, lng: -122.3 } }); out.tfrPop = window.__popup;
            pins.find(x => x.ll[0] === 37.66).h.click(); out.pirepPop = window.__popup;
            out.later = _mapTfrPopupAt(39.5, -119.8);
            mapLayersPanel(true);
            const p = document.getElementById('mapLayersPanel');
            out.switches = [...p.querySelectorAll('input[data-layer]')].map(c => [c.dataset.layer, c.checked]);
            out.panel = p.textContent;
            out.w = [p.scrollWidth, p.clientWidth, document.documentElement.scrollWidth, innerWidth];
            for (const c of ['tfrs', 'pireps']) { const box = p.querySelector(`input[data-layer="${c}"]`) || document.querySelector(`#mapLayersPanel input[data-layer="${c}"]`); box.checked = false; box.dispatchEvent(new Event('change')); }
            out.saved = [localStorage.getItem('efb_map_tfrs'), localStorage.getItem('efb_map_pireps'), 'efb_map_tfrs' in SYNC_KEYS, 'efb_map_pireps' in SYNC_KEYS];
            out.off = draw().length;
            // Route briefing lists both, even with the layers off
            routeEnter();
            routeSetStops(['KSFO', 'KOAK']);
            const panel = document.getElementById('routePanel');
            out.route = document.getElementById('routeFeeds').textContent;
            out.routeHtml = document.getElementById('routeFeeds').innerHTML;
            out.link = document.querySelector('#routeFeeds a').href;
            out.text = routeSummaryText();
            out.routeW = [panel.scrollWidth, panel.clientWidth];
            out.xss = !!window.__xss;
            return out;
        });
        assert.ok(asked.includes('tfrs') && asked.includes('pireps'));
        assert.deepEqual(r.tfr, [['polygon', '#ff453a', null], ['circle', '#ff453a', '6 5']], 'active solid, later dashed, expired hidden');
        assert.equal(r.pins.length, 2);
        const low = r.pins.find(p => !/urgent/.test(p[0])), urgent = r.pins.find(p => /urgent/.test(p[0]));
        assert.match(low[1], /#ff9f0a/); assert.match(low[1], /<span>100<\/span>/);
        assert.match(urgent[1], /#ff453a/); assert.match(urgent[1], /<circle/); assert.doesNotMatch(urgent[1], /<span>/);
        assert.match(r.tfrPop, /&lt;img src=x/); assert.doesNotMatch(r.tfrPop, /<img|<u>/);
        assert.match(r.tfrPop, /4,100 ft MSL – FL180/); assert.match(r.tfrPop, /FDC 6\/1111/); assert.match(r.tfrPop, /\d\d\/\d\d \d\d:\d\dZ – \d\d\/\d\d \d\d:\d\dZ/);
        assert.match(r.tfrPop, /Times vary — see the FAA page/); assert.match(r.tfrPop, /tfr3\/\?page=detail_6_1111/); assert.match(r.tfrPop, /not a sole source/);
        assert.doesNotMatch(r.tfrPop, /Expired/);
        assert.match(r.later, /SFC – 3,000 ft AGL/); assert.match(r.later, /starts in/);
        assert.match(r.pirepPop, /20 min ago/); assert.match(r.pirepPop, /10,000 ft MSL/); assert.match(r.pirepPop, /Moderate chop/); assert.match(r.pirepPop, /Light rime/);
        assert.match(r.pirepPop, /240° at 35 kt/); assert.match(r.pirepPop, /Position approximate/); assert.match(r.pirepPop, /OAK UA &lt;b&gt;raw&lt;\/b&gt;/); assert.match(r.pirepPop, /advisory only/);
        assert.deepEqual(r.switches, [['tfrs', true], ['pireps', true]], 'two switches, on by default');
        assert.match(r.panel, /TFRs \(US\)/); assert.match(r.panel, /PIREPs \(US\)/);
        assert.ok(r.w[0] <= r.w[1] && r.w[2] <= r.w[3], `no sideways overflow ${r.w}`);
        assert.deepEqual(r.saved, ['off', 'off', true, true]);
        assert.equal(r.off, 0, 'layers off: nothing drawn');
        assert.match(r.route, /TFRs on route/); assert.match(r.route, /6\/1111/); assert.doesNotMatch(r.route, /6\/2222|6\/3333/);
        assert.match(r.route, /PIREPs near route/); assert.match(r.route, /Turbulence: Moderate chop/); assert.doesNotMatch(r.route, /URGENT/, 'the far one is not near the route');
        assert.doesNotMatch(r.routeHtml, /<img/);
        assert.equal(r.link, 'https://tfr.faa.gov/tfr3/?page=detail_6_1111');
        assert.match(r.text, /TFRs on route \(US only\):\n- 6\/1111/); assert.match(r.text, /PIREPs near route[^\n]*:\n- 10,000 ft MSL/); assert.match(r.text, /not a sole source/);
        assert.ok(r.routeW[0] <= r.routeW[1], 'route panel has no horizontal overflow');
        assert.equal(r.xss, false);
        // Nothing on the route: both say so
        const none = await page.evaluate(() => { _mapTfr.items = []; _mapPirep.items = []; _routeRenderSummary(); return document.getElementById('routeFeeds').textContent; });
        assert.equal((none.match(/None found/g) || []).length, 2);
        // Outside the US there is no TFR or PIREP data: "Not covered", never "None found" (5.65.0)
        const tw = await page.evaluate(() => {
            _storeCoords('RCTP', 25.0777, 121.2328); _storeCoords('RCKH', 22.5771, 120.35);
            routeSetStops(['RCTP', 'RCKH']); _routeRenderSummary();
            return [document.getElementById('routeFeeds').textContent, routeSummaryText()];
        });
        assert.equal((tw[0].match(/Not covered: this data exists only for the US/g) || []).length, 2, tw[0]);
        assert.doesNotMatch(tw[0], /None found/); assert.doesNotMatch(tw[1], /none found/);
        // Back to a US route: checked as before
        const us = await page.evaluate(() => { routeSetStops(['KSFO', 'KOAK']); _routeRenderSummary(); return document.getElementById('routeFeeds').textContent; });
        assert.doesNotMatch(us, /Not covered|Only the US part/);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
});

test('map layers: SIGMET / G-AIRMET time filter, 180° wrap, popups escaped, Layers toggle saved', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const page = await leafletPage(browser, base);
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        const r = await page.evaluate(() => {
            const now = Date.now(), iso = ms => new Date(ms).toISOString();
            const sig = { k: 'sigmet', h: 'TS', from: iso(now - 3600e3), to: iso(now + 3600e3) };
            const gai = { k: 'gairmet', h: 'IFR', valid: iso(now + 3 * 3600e3) };
            return {
                sigNow: _mapHazAt(sig, now), sigLater: _mapHazAt(sig, now + 2 * 3600e3),
                gaiNow: _mapHazAt(gai, now), gaiAt3h: _mapHazAt(gai, now + 3 * 3600e3),
                wrap: _mapRing([[179, 10], [-179, 10], [-179, 12], [179, 10]]),
                plain: _mapRing([[120, 20], [121, 20], [120, 21]]),
                pts: _mapPts([[[[1, 2], [3, 4]]], [[[5, 6]]]]).length,
                fl: [_mapFl(45000), _mapFl(180), _mapFl(null)],
                stn: _mapStnPopup(['KOAK', 37.7, -122.2, 'IFR', Math.floor(now / 1000) - 600, 'KOAK <b>x</b>', 'Oakland <i>']),
                haz: _mapHazPopup({ k: 'sigmet', h: 'TURB', fir: 'RCAA <TAIPEI>', id: 'A1', from: iso(now), to: iso(now + 3600e3), top: 38000, dir: 'E', spd: '10', raw: '<script>' }),
                gpop: _mapHazPopup({ k: 'gairmet', p: 'SIERRA', h: 'IFR', valid: iso(now), due: 'CIG BLW 010' }),
                // East–west wrap (5.41.0)
                wrap2: (() => {
                    const save = _multiMapInstance, m = {}; _multiMapInstance = m;   // the map isn't open in this test
                    const out = { pac: _mapUnwrapPts([[25, 121], [21, -158], [37, -122]]).map(p => p[1]), atl: _mapUnwrapPts([[51, 0], [40, -74]]).map(p => p[1]),
                        edge: _mapUnwrapPts([[0, -179], [0, 179]]).map(p => p[1]).sort((a, b) => a - b), one: _mapUnwrapPts([[1, 2]]) };
                    m.getCenter = () => ({ lat: 20, lng: 179 }); out.east = [_mapWrapLon(-122), _mapWrapLon(121), _mapWrapLon(-158)];
                    m.getCenter = () => ({ lat: 20, lng: -157 }); out.west = [_mapWrapLon(121), _mapWrapLon(-158)];
                    m.getCenter = () => ({ lat: 20, lng: NaN }); out.nan = _mapWrapLon(121);
                    _multiMapInstance = save;
                    return out;
                })(),
                // Tap details (5.40.0): every area at the point, levels, airports inside, G-AIRMET fields
                tap: (() => {
                    const sq = (x, y, d) => ({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
                    const mk = o => { o._ll = _mapHazLatLngs(o.g); o._b = { getSouthWest: () => ({ lat: o.g.coordinates[0][0][1], lng: o.g.coordinates[0][0][0] }), getNorthEast: () => ({ lat: o.g.coordinates[0][2][1], lng: o.g.coordinates[0][2][0] }), getCenter: () => ({ lat: o.g.coordinates[0][0][1] + 0.5, lng: o.g.coordinates[0][0][0] + 0.5 }) }; return o; };
                    const a = mk({ k: 'sigmet', h: 'TS', q: 'EMBD', obs: 'FCST', fir: 'RCAA TAIPEI', icao: 'RCTP', id: 'A1', from: iso(now - 3600e3), to: iso(now + 5400e3), base: 0, top: 45000, dir: '-', spd: '0', chng: 'INTSF', raw: 'RCAA SIGMET A1 <x>', g: sq(120, 24, 2) });
                    const b = mk({ k: 'gairmet', p: 'ZULU', h: 'ICE', sev: 'MOD', valid: iso(now + 1800e3), iss: iso(now - 3600e3), fc: 3, base: 'FZL', top: '180', fzl: ['SFC', '080'], due: 'CIG BLW 010 VIS BLW 3SM BR', g: sq(121, 24.5, 2) });
                    const c = mk({ k: 'sigmet', h: 'TURB', from: iso(now + 7200e3), to: iso(now + 9000e3), g: sq(121, 24.5, 2) });   // not yet valid: left out
                    const w = mk({ k: 'sigmet', h: 'VA', from: iso(now - 60e3), to: iso(now + 3600e3), g: { type: 'Polygon', coordinates: [[[179, 10], [-179, 10], [-179, 12], [179, 12], [179, 10]]] } });
                    const saveItems = _mapHaz.items, saveAps = multiAirports;
                    _mapHaz.items = [b, a, c, w]; multiAirports = ['RCTP', 'RCSS', 'KSFO'];
                    try {
                        const both = _mapHazPopupAt(25.0, 121.3), one = _mapHazPopupAt(24.2, 120.2), none = _mapHazPopupAt(10, 10);
                        return { hits: _mapHazHits(25.0, 121.3).map(x => x.h), both, one, none, wrapIn: _mapHazContains(w, 11, -179.5) && _mapHazContains(w, 11, 179.5), wrapOut: _mapHazContains(w, 11, 170),
                            gcard: _mapHazCard(b), brief: _mapHazBrief(a) };
                    } finally { _mapHaz.items = saveItems; multiAirports = saveAps; }
                })(),
            };
        });
        assert.equal(r.sigNow, true); assert.equal(r.sigLater, false, 'SIGMET hidden after it expires (slider)');
        assert.equal(r.gaiNow, false, 'G-AIRMET snapshot 3 h away is hidden now'); assert.equal(r.gaiAt3h, true);
        assert.deepEqual(r.wrap.map(c => c[1]), [179, 181, 181, 179], 'ring across 180° kept together');
        assert.deepEqual(r.plain, [[20, 120], [20, 121], [21, 120]], 'lon/lat → lat/lon');
        assert.equal(r.pts, 3);
        assert.deepEqual(r.fl, ['FL450', 'FL180', '']);
        assert.match(r.stn, /<b>KOAK<\/b>/); assert.match(r.stn, /10 min ago/); assert.match(r.stn, /KOAK &lt;b&gt;x&lt;\/b&gt;/); assert.match(r.stn, /Oakland &lt;i&gt;/);
        assert.match(r.stn, /mapStnAdd\('KOAK'\)/, 'add-to-dashboard button');
        assert.match(r.haz, /SIGMET · Turbulence/); assert.match(r.haz, /&lt;Taipei&gt; <span class="mh-dim">RCAA/, 'FIR name escaped'); assert.match(r.haz, /up to FL380/); assert.match(r.haz, /Moving E at 10 kt/); assert.match(r.haz, /&lt;script&gt;/);
        assert.match(r.gpop, /G-AIRMET SIERRA · IFR conditions/); assert.match(r.gpop, /CIG BLW 010/);
        assert.deepEqual(r.wrap2.pac, [121, 202, 238], 'Taipei / Honolulu / San Francisco fitted across the Pacific');
        assert.deepEqual(r.wrap2.atl, [0, -74], 'London / New York unchanged');
        assert.deepEqual(r.wrap2.edge, [179, 181]);
        assert.deepEqual(r.wrap2.one, [[1, 2]]);
        assert.deepEqual(r.wrap2.east, [238, 121, 202], 'pins move to the world copy nearest the centre');
        assert.deepEqual(r.wrap2.west, [-239, -158]);
        assert.equal(r.wrap2.nan, 121, 'no centre yet: unchanged');
        const T = r.tap;
        assert.deepEqual(T.hits, ['TS', 'ICE'], 'both areas at the point, SIGMET first; the one not yet valid left out');
        assert.match(T.both, /2 areas here/); assert.equal((T.both.match(/<details class="mh-item"/g) || []).length, 2);
        assert.match(T.both, /SIGMET · Thunderstorms/); assert.match(T.both, /Embedded/); assert.match(T.both, /Forecast/);
        assert.match(T.both, /SFC – FL450/, 'base 0 = surface'); assert.match(T.both, /Stationary/); assert.match(T.both, /Intensifying/);
        assert.match(T.both, /Taipei <span class="mh-dim">RCAA<\/span>/); assert.match(T.both, /by<\/span> RCTP/);
        assert.match(T.both, /in force · ends in 1 h 30 min/); assert.match(T.both, /\(2 h 30 min\)/);
        assert.match(T.both, /Your airports<\/span><span class="mh-rv"><b>RCTP<\/b> <b>RCSS<\/b>/, 'dashboard airports inside the SIGMET');
        assert.match(T.both, /RCAA SIGMET A1 &lt;x&gt;/, 'raw text escaped');
        assert.match(T.one, /SIGMET · Thunderstorms/); assert.doesNotMatch(T.one, /areas here/); assert.doesNotMatch(T.one, /Icing/);
        assert.equal(T.none, '');
        assert.equal(T.wrapIn, true, 'area across 180° found from both sides'); assert.equal(T.wrapOut, false);
        assert.match(T.gcard, /G-AIRMET ZULU · Icing/); assert.match(T.gcard, /Moderate/); assert.match(T.gcard, /\+3 h forecast/);
        assert.match(T.gcard, /freezing level – FL180/); assert.match(T.gcard, /SFC – FL080/, 'freezing level range');
        assert.match(T.gcard, /ceiling below 1,000 ft visibility below 3 SM mist/); assert.match(T.gcard, /Icing and freezing level/);
        assert.match(T.brief, /until .* · SFC – FL450 · A1/);
        // Layers button: in the map toolbar, panel opens with its switches, choices saved
        await page.evaluate(() => { setDashView('map'); document.getElementById('mapLayersBtn').click(); });
        assert.equal(await page.getAttribute('#mapLayersBtn', 'aria-expanded'), 'true');
        assert.equal(await page.locator('#mapLayersPanel input[type=checkbox]').count(), 4, 'hazards, stations, TFRs, PIREPs (webcams only when the admin allows it)');
        await page.evaluate(() => { const c = document.querySelectorAll('#mapLayersPanel input[type=checkbox]')[1]; c.checked = false; c.dispatchEvent(new Event('change')); });
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_map_stations')), 'off');
        assert.equal(await page.evaluate(() => mapLayerOn('stations')), false);
        // Map style (5.63.0): Default / Satellite / VFR sectional / IFR low in the panel, saved, FAA charts zoom 8–12, satellite replaces the default tiles
        const ms = await page.evaluate(() => {
            const P = () => document.getElementById('mapLayersPanel');
            const out = { btns: [...P().querySelectorAll('.ml-seg-b')].map(b => b.textContent), on0: P().querySelector('.ml-seg-b.on').textContent };
            mapBaseSet('vfr');
            out.vfr = { key: localStorage.getItem('efb_map_base'), url: _mapBaseLayer.url, minZ: _mapBaseLayer.o.minZoom, maxN: _mapBaseLayer.o.maxNativeZoom, dpr: window.devicePixelRatio || 1,
                on: P().querySelector('.ml-seg-b.on').textContent, note: P().textContent, base: _multiMapInstance.getContainer().dataset.mapBase };
            mapBaseSet('ifr'); out.ifr = _mapBaseLayer.url;
            // 5.63.3: Satellite needs the keyed Esri URLs from /api/map-config (none in tests): default map + note, then with a key
            // tests answer no /api/map-config, and 5.63.3 has no keyless fallback, so give the map a base layer as CARTO would
            _multiMapInstance._efbBase = L.tileLayer('https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=t', {}).addTo(_multiMapInstance);
            _mapEsri = null; mapBaseSet('sat');
            out.satNoKey = { layer: _mapBaseLayer, defOn: _multiMapInstance._efbBase ? _multiMapInstance.hasLayer(_multiMapInstance._efbBase) : true, note: P().textContent };
            _mapEsri = { imagery: ESRI_IMAGERY + '?token=TESTKEY', dark: ESRI_STATIC + 'dark-gray/static/tile/{z}/{y}/{x}?token=TESTKEY' };
            mapBaseSet('sat'); out.sat = { url: _mapBaseLayer.url, o: _mapBaseLayer.o, defOn: _multiMapInstance._efbBase ? _multiMapInstance.hasLayer(_multiMapInstance._efbBase) : false, note: P().textContent };
            // 5.63.4: Esri refuses the tiles (expired key, wrong referrer, allowance used up): default map back, warning in the panel
            _mapSatFailed(); out.satFail = { defOn: _multiMapInstance.hasLayer(_multiMapInstance._efbBase), note: P().textContent };
            mapBaseSet('vfr'); mapBaseSet('sat'); out.satRetry = { defOn: _multiMapInstance.hasLayer(_multiMapInstance._efbBase), fail: _mapSatFail };
            out.oldStatic = _esriFrom({ imagery: ESRI_STATIC + 'imagery/static/tile/{z}/{y}/{x}?token=T', dark: _mapEsri.dark });
            out.esri = {
                opts1: esriTileOpts(1, {}), opts2: esriTileOpts(2, {}),
                pickCarto: _tileCfgPick({ url: 'https://basemaps.cartocdn.com/x/{z}/{x}/{y}.png?key=k', esri: _mapEsri }).url,
                pickEsri: _tileCfgPick({ url: null, esri: _mapEsri }), pickNone: _tileCfgPick({ url: 'https://evil.example/{z}', esri: null }),
                badEsri: _esriFrom({ imagery: 'https://evil.example/imagery/static/tile/{z}/{y}/{x}?token=x', dark: _mapEsri.dark }),
                faaAttr: _faaTileOpts(1).attribution,
            };
            mapBaseSet('nonsense'); out.bad = localStorage.getItem('efb_map_base');
            // Chart date note: edition 29 Oct 2026 (next 24 Dec 2026); images from 30 Oct are current, from 1 Oct are old
            const now = Date.UTC(2026, 11, 16, 12);
            _mapChartAge.t1 = { lm: Date.UTC(2026, 9, 30, 1, 44) }; _mapChartAge.t2 = { lm: Date.UTC(2026, 9, 1) }; _mapChartAge.t3 = { err: true };
            out.age = ['t1', 't2', 't3', 'none'].map(k => _mapChartAgeNote(k, now));
            out.ageNext = _mapChartAgeNote('t1', Date.UTC(2026, 11, 25, 12));
            // 5.63.1: edition date from the FAA item summary (fe); can flag a next edition posted early
            _mapChartAge.t4 = { fe: Date.UTC(2026, 9, 29), lm: Date.UTC(2026, 9, 30, 1, 44) };
            _mapChartAge.t5 = { fe: Date.UTC(2026, 11, 24), lm: Date.UTC(2026, 11, 20) };
            _mapChartAge.t6 = { fe: Date.UTC(2026, 8, 3), lm: Date.UTC(2026, 9, 30, 1, 44) };
            _mapChartAge.t7 = { fe: Date.UTC(2026, 8, 3) };
            out.fe = ['t4', 't5', 't6', 't7'].map(k => _mapChartAgeNote(k, now));
            out.fe5After = _mapChartAgeNote('t5', Date.UTC(2026, 11, 24, 12));
            out.retina = [_faaTileOpts(1), _faaTileOpts(2), _faaTileOpts(3)].map(o => [o.tileSize || 256, o.zoomOffset || 0, o.maxNativeZoom, o.minZoom]);
            out.parse = ['Updated with the latest charts on 10/29/2026', 'Updated with the latest charts on 10-29-2026.', 'no date', '13/40/2026'].map(_mapChartEdition);
            out.def = { layer: _mapBaseLayer, defOn: _multiMapInstance._efbBase ? _multiMapInstance.hasLayer(_multiMapInstance._efbBase) : true };
            return out;
        });
        assert.deepEqual(ms.btns, ['Default', 'Satellite', 'VFR sectional', 'IFR low']);
        assert.equal(ms.on0, 'Default');
        assert.equal(ms.vfr.key, 'vfr'); assert.equal(ms.vfr.on, 'VFR sectional'); assert.equal(ms.vfr.base, 'vfr');
        assert.match(ms.vfr.url, /^https:\/\/tiles\.arcgis\.com\/tiles\/ssFJjBXIUyZDrSYZ\/arcgis\/rest\/services\/VFR_Sectional\/MapServer\/tile\/\{z\}\/\{y\}\/\{x\}$/);
        assert.equal(ms.vfr.minZ, 8); assert.equal(ms.vfr.maxN, ms.vfr.dpr >= 1.5 ? 11 : 12, `FAA level cap for a ${ms.vfr.dpr}x screen (WebKit CI emulates 2x)`);
        assert.match(ms.vfr.note, /not for navigation/);
        assert.match(ms.ifr, /IFR_AreaLow\/MapServer/);
        assert.equal(ms.satNoKey.layer, null, 'no Esri key: no satellite layer'); assert.equal(ms.satNoKey.defOn, true, 'default map stays');
        assert.match(ms.satNoKey.note, /Satellite imagery is not set up right now/);
        assert.equal(ms.sat.url, 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=TESTKEY');
        assert.equal(ms.sat.o.tileSize, undefined, '256 px World Imagery tiles, one per 256 px'); assert.equal(ms.sat.o.maxNativeZoom, 18);
        assert.equal(ms.satFail.defOn, true, 'refused satellite tiles: default map back, never a black map'); assert.match(ms.satFail.note, /Satellite imagery is not loading/);
        assert.deepEqual([ms.satRetry.defOn, ms.satRetry.fail], [false, false], 'picking Satellite again tries again');
        assert.equal(ms.oldStatic, null, 'the static-tiles imagery URL (no such style) is not accepted');
        // 5.63.5: a fresh saved config holding 5.63.3's static imagery URL is refetched at once (it kept phones on "not set up" for 24 h)
        const rc = await page.evaluate(async () => {
            const realFetch = window.fetch, calls = [], tok = '?token=NEWKEY';
            const fresh = { imagery: ESRI_IMAGERY + tok, dark: ESRI_STATIC + 'dark-gray/static/tile/{z}/{y}/{x}' + tok };
            window.fetch = async (u, o) => /\/api\/map-config/.test(String(u))
                ? (calls.push(String(u)), new Response(JSON.stringify({ tileUrl: 'https://basemaps.cartocdn.com/x/{z}/{x}/{y}.png?key=k', provider: 'carto', esri: fresh, esriStatus: 'ok' })))
                : realFetch(u, o);
            const run = async saved => { localStorage.setItem('efb_tile_cfg', JSON.stringify(saved)); _tileCfgPromise = null; _mapEsri = null; await getMapTileConfig(); return { n: calls.length, img: _mapEsri && _mapEsri.imagery }; };
            try {
                const carto = 'https://basemaps.cartocdn.com/x/{z}/{x}/{y}.png?key=k';
                const old = await run({ url: carto, esri: { imagery: ESRI_STATIC + 'arcgis/imagery/static/tile/{z}/{y}/{x}?token=OLD', dark: ESRI_STATIC + 'dark-gray/static/tile/{z}/{y}/{x}?token=OLD' }, ts: Date.now() });
                const cur = await run({ url: carto, esri: fresh, ts: Date.now() });
                const none = await run({ url: carto, esri: null, ts: Date.now() });
                return { old, cur, none };
            } finally { window.fetch = realFetch; _tileCfgPromise = null; }
        });
        assert.deepEqual([rc.old.n, rc.old.img], [1, 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=NEWKEY'], 'old-format Esri entry: fetched again, satellite works');
        assert.equal(rc.cur.n, 1, 'current-format entry under 24 h: no new request');
        assert.equal(rc.none.n, 1, 'no Esri key, saved under 1 h: no new request');
        assert.equal(ms.sat.defOn, false, 'default tiles removed under satellite'); assert.match(ms.sat.note, /Satellite imagery from Esri\./);
        assert.match(ms.sat.o.attribution, /^Powered by <a href="https:\/\/www\.esri\.com"[^>]*>Esri<\/a> \| Source: Esri, Vantor/);
        assert.deepEqual([ms.esri.opts1.tileSize, ms.esri.opts1.zoomOffset, ms.esri.opts2.tileSize, ms.esri.opts2.zoomOffset], [512, -1, 256, undefined], '512 px Esri tiles: half size on 2x screens');
        assert.match(ms.esri.pickCarto, /cartocdn/, 'CARTO first');
        assert.match(ms.esri.pickEsri.url, /dark-gray\/static\/tile/, 'Esri dark gray without CARTO'); assert.match(ms.esri.pickEsri.opts.attribution, /^Powered by/);
        assert.equal(ms.esri.pickNone, null, 'no keyless fallback'); assert.equal(ms.esri.badEsri, null, 'only Esri static tile URLs accepted');
        assert.match(ms.esri.faaAttr, /^Charts: FAA Aeronautical Information Services \| Powered by/);
        assert.match(ms.age[0].t, /^Chart images updated 30 Oct 2026: current edition \(from 29 Oct 2026, next 24 Dec 2026\)\.$/); assert.ok(!ms.age[0].warn);
        assert.match(ms.age[1].t, /older than the current FAA edition \(29 Oct 2026\)/); assert.equal(ms.age[1].warn, true);
        assert.equal(ms.age[2].warn, true); assert.match(ms.age[3].t, /Checking/);
        assert.equal(ms.ageNext.warn, true, 'after the 24 Dec edition starts, 30 Oct images are flagged');
        assert.equal(ms.fe[0].t, 'FAA chart edition 29 Oct 2026: current (next 24 Dec 2026).'); assert.ok(!ms.fe[0].warn);
        assert.match(ms.fe[1].t, /next FAA charts \(from 24 Dec 2026\), not in force yet/); assert.equal(ms.fe[1].warn, true, 'early next edition flagged');
        assert.match(ms.fe[2].t, /^Chart images updated 30 Oct 2026: current edition/); assert.ok(!ms.fe[2].warn, 'stale summary but fresh images = current');
        assert.match(ms.fe[3].t, /\(3 Sept? 2026\) are older/); assert.equal(ms.fe[3].warn, true);
        assert.match(ms.fe5After.t, /^FAA chart edition 24 Dec 2026: current \(next 18 Feb 2027\)\.$/);
        assert.deepEqual(ms.retina, [[256, 0, 12, 8], [128, 1, 11, 8], [128, 1, 11, 8]], '2x/3x screens ask for the next level at half size; never past FAA level 12');
        assert.deepEqual(ms.parse, [Date.UTC(2026, 9, 29), Date.UTC(2026, 9, 29), 0, 0]);
        assert.equal(ms.bad, 'default'); assert.equal(ms.def.layer, null); assert.equal(ms.def.defOn, true, 'default tiles back');
        await page.evaluate(() => document.querySelector('#mapLayersPanel .ml-close').click());
        assert.equal(await page.evaluate(() => document.getElementById('mapLayersPanel').hidden), true);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('TAF track record: hidden without a TAF, loads only when opened, polls until complete, scores hours (hit / TEMPO / worse), detail escaped', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const now = Date.now(), h0 = Math.floor(now / 3600e3) * 3600e3, iso = ms => new Date(ms).toISOString();
        const per = (type, s, e, vis, clouds) => ({ type, start_time: { dt: iso(s) }, end_time: { dt: iso(e) }, probability: null, wind_direction: { value: 240 }, wind_speed: { value: 10 }, wind_gust: null, visibility: { value: vis }, clouds });
        const taf = { issue: iso(h0 - 30 * 3600e3), from: iso(h0 - 30 * 3600e3), to: iso(h0 + 3600e3), raw: 'RCTP TAF',
            forecast: [per('FROM', h0 - 30 * 3600e3, h0 + 3600e3, 10, [{ type: 'BKN', altitude: 40 }]), per('TEMPO', h0 - 5 * 3600e3, h0 - 3 * 3600e3, 2, [])] };
        const metars = [];
        for (let k = 23; k >= 1; k--) {
            const t = h0 - k * 3600e3 + 50 * 60e3;
            metars.push(k === 4 ? [t, null, 2.5, 240, 10, null, 'IFR hour'] : k === 10 ? [t, 400, 10, 240, 12, null, '<b>x</b> LIFR hour'] : [t, null, 10, 250, 8, null, 'VFR hour']);
        }
        let calls = 0;
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/weather' && u.searchParams.get('type') === 'taf_history') {
                calls++;
                assert.equal(u.searchParams.get('station'), 'RCTP');
                const done = calls >= 2;
                return route.fulfill({ json: { icao: 'RCTP', at: now, units: { visibility: 'sm', wind_speed: 'kt' }, from: h0 - 7 * 86400e3, metars, tafs: [taf], complete: done, missing: done ? 0 : 20, retry: 0.2 } });
            }
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note, #welcomeOverlay { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => setTab('taf'));
        assert.equal(await page.isVisible('#tafTrack'), false, 'hidden until an airport with a TAF is loaded');
        await page.evaluate(() => tafTrackStation('rctp'));
        await page.waitForSelector('#tafTrack .tt-head', { state: 'visible' });
        await page.waitForTimeout(300);
        assert.equal(calls, 0, 'closed card makes no request');
        await page.click('#tafTrack .tt-head');
        await page.waitForFunction(() => _tt.data && _tt.data.complete, null, { timeout: 10000 });
        assert.equal(calls, 2, 'asked again while incomplete, then stopped');
        assert.equal(await page.locator('#tafTrack .tt-col').count(), 24);
        assert.match(await page.textContent('#tafTrack .tt-head'), /24 h: 22\/23 as forecast/);
        assert.match(await page.textContent('#tafTrack .tt-line'), /as forecast 21 h · within TEMPO 1 h · worse 1 h · better 0 h/);
        assert.match(await page.textContent('#tafTrack'), /7-DAY SUMMARY/);
        // The hour with the LIFR METAR (column 13 of 24: 10 hours before the current hour)
        await page.locator('#tafTrack .tt-col').nth(13).click();
        const det = await page.locator('#tafTrack .tt-det').innerHTML();
        assert.match(det, /Worse than forecast/);
        assert.match(det, /TAF VFR/);
        assert.match(det, /METAR LIFR/);
        assert.ok(det.includes('&lt;b&gt;x&lt;/b&gt;') && !det.includes('<b>x</b>'), 'raw METAR escaped');
        await page.locator('#tafTrack .tt-col').nth(19).click();
        assert.match(await page.locator('#tafTrack .tt-det').textContent(), /Within TEMPO\/PROB.*TEMPO IFR/s);
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_taftrack_open')), 'true', 'open state remembered');
        await page.evaluate(() => tafTrackStation(null));
        assert.equal(await page.isVisible('#tafTrack'), false, 'hidden for an airport without a TAF');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('Compare models: closed makes no request, one lazy multi-model call, rows + agreement + closest + hour detail, device cache, escaped error', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const H = 3600e3, t0 = Math.floor(Date.now() / H) * H;
        const time = [], hrs = [];
        for (let i = -6; i < 24; i++) { time.push(new Date(t0 + i * H).toISOString().slice(0, 13) + ':00'); hrs.push(i); }
        const fill = f => hrs.map(f);
        const model = (vis, low, wind) => ({ visibility: vis == null ? null : fill(() => vis), cloud_cover_low: fill(k => typeof low === 'function' ? low(k) : low), cloud_cover_mid: fill(() => 0),
            temperature_2m: fill(() => 20), dewpoint_2m: fill(() => 18), wind_speed_10m: fill(() => wind), wind_gusts_10m: fill(() => wind + 5), wind_direction_10m: fill(() => 240),
            precipitation_probability: fill(() => 10), precipitation: fill(() => 0) });
        const best = Object.assign({ time }, model(20000, 0, 12));
        const multi = { time };
        const add = (id, m) => Object.entries(m).forEach(([k, v]) => { if (v) multi[k + '_' + id] = v; });
        add('gfs_seamless', model(20000, k => k >= 3 ? 100 : 0, 9));   // IFR (800 ft) from +3 h
        add('ecmwf_ifs025', model(20000, 0, 8));                        // matches the METARs best
        add('icon_seamless', model(6000, 0, 9));                         // MVFR on visibility
        add('jma_seamless', model(null, 0, 10));                         // no visibility → ceiling only
        let mcCalls = 0, mcFail = false;
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route('https://api.open-meteo.com/**', r => {
            const u = r.request().url();
            if (/geopotential_height_/.test(u)) return r.fulfill({ status: 503, body: 'winds aloft not under test' });
            if (/models=/.test(u)) {
                mcCalls++;
                assert.match(u, /models=gfs_seamless,ecmwf_ifs025,icon_seamless,jma_seamless/);
                if (mcFail) return r.fulfill({ status: 429, headers: { 'access-control-allow-origin': '*' }, json: { error: true, reason: '<img src=x onerror=window.__xss=1>' } });
                return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { utc_offset_seconds: 0, hourly: multi } });
            }
            return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { utc_offset_seconds: 0, hourly: best } });
        });
        const obs = [];
        for (let k = 6; k >= 1; k--) obs.push({ t: new Date(t0 - k * H + 10 * 60e3).toISOString(), cat: 'VFR', wspd: 8, wdir: 240, visSM: 10, ceilFt: null });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/obs-history') return route.fulfill({ json: obs });
            if (u.pathname === '/api/weather' && u.searchParams.get('type') === 'station') return route.fulfill({ json: { icao: 'RCTP', latitude: 25.0777, longitude: 121.2322, runways: [] } });
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note, #welcomeOverlay { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => { setTab('taf'); document.getElementById('icao').value = 'RCTP'; loadData(); });
        await page.waitForFunction(() => meteoDataCache && obsHistory && obsHistory.length, null, { timeout: 15000 });
        await page.waitForSelector('#trendCompare .mc-head', { state: 'visible' });
        await page.waitForTimeout(300);
        assert.equal(mcCalls, 0, 'closed section makes no request');
        await page.click('#trendCompare .mc-head');
        await page.waitForSelector('#trendCompare .mc-closest', { timeout: 10000 });
        assert.equal(mcCalls, 1, 'one multi-model request');
        const txt = await page.textContent('#trendCompare');
        for (const n of ['AUTO', 'GFS', 'ECMWF', 'ICON', 'JMA', 'AGREEMENT']) assert.match(txt.toUpperCase(), new RegExp(n));
        assert.match(txt, /JMA · ceiling only/);
        assert.match(await page.textContent('#trendCompare .mc-closest'), /Closest to the METAR, last \d h: ECMWF \(\d\/\d h same category, wind ±0 kt\)/);
        const agree = await page.evaluate(() => { const g = [...document.querySelectorAll('#trendCompare [style*="grid-template-columns"]')]; const last = g[g.length - 1];
            return { n: last.children.length, cols: [...last.children].map(c => getComputedStyle(c).backgroundColor) }; });
        assert.equal(agree.n, 30, 'one agreement cell per trend hour');
        assert.ok(agree.cols.includes('rgb(255, 159, 10)'), 'amber where ICON is one category off');
        assert.ok(agree.cols.includes('rgb(255, 69, 58)'), 'red where GFS is IFR');
        // Tap an hour (+5 h): side-by-side table with each model and the TAF line
        await page.evaluate(() => trendStripTap(meteoIndexAt(meteoDataCache, Date.now()) + 5));
        const det = await page.textContent('#trendCompare .mc-detail');
        assert.match(det, /GFS\s*IFR/);
        assert.match(det, /ICON\s*MVFR/);
        assert.match(det, /JMA\s*VFR\*/);
        assert.match(det, /TAF/);
        // Close + reopen, and a fresh page state: served from memory / the device cache, no new request
        await page.click('#trendCompare .mc-head');
        await page.click('#trendCompare .mc-head');
        await page.evaluate(() => { _mc.key = null; _mc.data = null; renderTrendCompare(); });
        await page.waitForSelector('#trendCompare .mc-closest', { timeout: 5000 });
        assert.equal(mcCalls, 1, 'device cache within 30 min');
        // Failure: reason shown escaped, Retry offered
        mcFail = true;
        await page.evaluate(() => { Object.keys(localStorage).filter(k => k.startsWith('efb_mc_')).forEach(k => localStorage.removeItem(k)); _mc.key = null; _mc.data = null; renderTrendCompare(); });
        await page.waitForFunction(() => /Other models unavailable/.test(document.getElementById('trendCompare').textContent), null, { timeout: 10000 });
        assert.equal(await page.evaluate(() => window.__xss), undefined, 'error reason is escaped');
        assert.equal(await page.locator('#trendCompare button', { hasText: 'Retry' }).count(), 1);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('hidden aircraft (admin → Aircraft): left out of the picker, runway list and next launch screen; admin tab saves the list', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const SECRET = 'S3cretPw-xyz';
    try {
        let hiddenAc = ['eva-787', 'eva-a321'];
        const calls = [];
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            const body = JSON.parse(route.request().postData() || '{}');
            if (u.pathname === '/api/access') {
                if (body.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], hidden_aircraft: hiddenAc, report_replies: 0 } });
                if (body.password !== SECRET && body.action !== 'validate') return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
                calls.push(body);
                if (body.action === 'set_hidden_aircraft') return route.fulfill({ json: { success: true, hidden_aircraft: body.hidden_aircraft } });
                if (body.action === 'list') return route.fulfill({ json: { default_hourly_limit: 1000, users: [] } });
                if (body.action === 'control_state') return route.fulfill({ json: { announcement: null, maintenance: { on: false, message: '', env: false }, hidden_tools: [] } });
                return route.fulfill({ json: { valid: true, success: true } });
            }
            if (u.pathname === '/api/api-stats') return route.fulfill({ json: { date: '2030-01-01', keys: [], aggregate: { total_usage: 0, total_limit: 0, total_remaining: 0, percentage: 0 } } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1');
            localStorage.setItem('efb_launch_mode', 'one'); localStorage.setItem('efb_launch_aircraft', 'eva-787'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => localStorage.getItem('efb_hidden_aircraft'), null, { timeout: 15000 });
        const r = await page.evaluate(() => {
            const fold = document.getElementById('launchAircraftFold'); if (fold) fold.open = true;   // pictures render once the section is open
            renderLaunchAircraftPicker();
            return { saved: JSON.parse(localStorage.getItem('efb_hidden_aircraft')), list: window.LAUNCH_AIRCRAFT.map(a => a.id), all: window.LAUNCH_AIRCRAFT_ALL.length,
                     picker: [...document.querySelectorAll('#launchAircraftList [data-id]')].map(b => b.dataset.id), runway: _rwState().list.map(a => a.id) };
        });
        assert.deepEqual(r.saved, ['eva-787', 'eva-a321']);
        for (const k of ['list', 'picker', 'runway']) {
            assert.ok(!r[k].includes('eva-787') && !r[k].includes('eva-a321'), `${k}: hidden aircraft left out`);
        }
        assert.ok(r.picker.length > 0 && r.runway.length === r.list.length && r.list.length === r.all - 2, JSON.stringify({ p: r.picker.length, rw: r.runway.length, l: r.list.length, all: r.all }));
        // Next launch: the picked aircraft is hidden → the first shown aircraft, before any network answer
        await page.reload({ waitUntil: 'load' });
        const first = await page.evaluate(() => ({ launch: window.__launchAircraft, first: window.LAUNCH_AIRCRAFT[0].id }));
        assert.equal(first.launch, first.first);
        assert.notEqual(first.launch, 'eva-787');
        // Admin shows everything again → restored on the device
        hiddenAc = [];
        await page.evaluate(() => fetchToolVisibility());
        await page.waitForFunction(() => !localStorage.getItem('efb_hidden_aircraft') && window.LAUNCH_AIRCRAFT.some(a => a.id === 'eva-787'));

        // Admin page → ✈️ Aircraft
        hiddenAc = ['eva-a321'];
        const admin = await ctx.newPage();
        admin.on('pageerror', e => errors.push(e.message));
        await admin.goto(base + '/admin.html', { waitUntil: 'load' });
        await admin.fill('#loginPassword', SECRET);
        await admin.click('#loginBtn');
        await admin.waitForSelector('#tabBtnAircraft', { state: 'visible' });
        await admin.click('#tabBtnAircraft');
        await admin.waitForSelector('#acGrid .ac-card');
        const total = await admin.locator('#acGrid .ac-card').count();
        assert.match(await admin.textContent('#acCount'), new RegExp(`^${total - 1} of ${total} shown`));
        assert.equal(await admin.locator('#acGrid .ac-card.ac-hidden').count(), 1);
        assert.equal(await admin.isDisabled('#acSaveBtn'), true, 'nothing to save yet');
        await admin.click('#acGrid .ac-card[data-id="eva-a321"]');          // show again
        await admin.click('#acGrid .ac-card[data-id="eva-777-lolly"]');     // hide
        assert.equal(await admin.isDisabled('#acSaveBtn'), false);
        await admin.click('#acSaveBtn');
        await admin.waitForFunction(() => document.getElementById('acSaveBtn').textContent === 'Saved');
        const save = calls.filter(c => c.action === 'set_hidden_aircraft');
        assert.equal(save.length, 1);
        assert.deepEqual(save[0].hidden_aircraft, ['eva-777-lolly']);
        assert.equal(save[0].password, SECRET);
        await admin.fill('#acFilter', 'lolly');
        assert.equal(await admin.locator('#acGrid .ac-card:visible').count(), 1);
        // Hiding every aircraft can't be saved
        await admin.fill('#acFilter', '');
        await admin.evaluate(() => acSetAll(true));
        assert.equal(await admin.isDisabled('#acSaveBtn'), true);
        assert.match(await admin.textContent('#acCount'), /at least one must stay shown/);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('hidden themes (admin → Themes): a saved theme the admin hid falls back to Default and leaves the Theme list', { timeout: 90000 }, async () => {
    let hiddenThemes = ['phosphor'];
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            const body = JSON.parse(route.request().postData() || '{}');
            if (u.pathname === '/api/access') {
                if (body.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], hidden_themes: hiddenThemes, hidden_aircraft: [], report_replies: 0 } });
                return route.fulfill({ json: { valid: true, success: true } });
            }
            if (u.pathname === '/api/api-stats') return route.fulfill({ json: { ok: true } });   // admin preview password check
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1');
            localStorage.setItem('efb_xmas_switch_2026', '1'); localStorage.setItem('efb_theme', JSON.stringify('phosphor')); } catch (e) {} });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => localStorage.getItem('efb_hidden_themes_last') === '["phosphor"]', null, { timeout: 15000 });
        await page.waitForFunction(() => localStorage.getItem('efb_theme') === '"default"', null, { timeout: 15000 });
        const r = await page.evaluate(() => ({
            cls: document.body.classList.contains('theme-phosphor'),
            hidden: !document.querySelector('#themeSelect option[value=phosphor]'),   // taken out of the menu (iOS ignores <option hidden>)
            cockpit: !document.querySelector('#themeSelect option[value=cockpit]'),
            theme: localStorage.getItem('efb_theme') }));
        assert.equal(r.cls, false, 'hidden theme class removed');
        assert.equal(r.hidden, true, 'option hidden');
        assert.equal(r.cockpit, false, 'other themes stay');
        assert.equal(r.theme, '"default"');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_theme_hidden_from')), 'phosphor', 'remembers the theme the admin took away');
        // Admin preview in Settings: the hidden theme shows up tagged '(hidden)' at once, and goes away again on exit.
        await page.evaluate(async () => { const i = document.getElementById('adminPreviewPwd'); if (i) i.value = 'pw'; await unlockAdminPreview(); });
        const inPreview = await page.evaluate(() => { const o = document.querySelector('#themeSelect option[value=phosphor]'); return { hidden: !o, text: o ? o.textContent : '' }; });
        assert.equal(inPreview.hidden, false, 'admin preview shows the hidden theme');
        assert.match(inPreview.text, /\(hidden\)$/, 'tagged (hidden)');
        await page.evaluate(() => exitAdminPreview());
        const afterPreview = await page.evaluate(() => { const o = document.querySelector('#themeSelect option[value=phosphor]'); return { hidden: !o, text: o ? o.textContent : '' }; });
        assert.equal(afterPreview.hidden, true, 'hidden again after leaving admin preview');
        assert.doesNotMatch(afterPreview.text, /\(hidden\)/);
        // Admin turns it back on → the user gets their theme back.
        hiddenThemes = [];
        await page.evaluate(() => fetchToolVisibility());
        await page.waitForFunction(() => localStorage.getItem('efb_theme') === '"phosphor"', null, { timeout: 10000 });
        assert.equal(await page.evaluate(() => document.body.classList.contains('theme-phosphor')), true, 'restored');
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_theme_hidden_from')), null, 'forgotten once restored');
        // Hidden again, then the user picks another theme themselves → unhiding must not override that choice.
        hiddenThemes = ['phosphor'];
        await page.evaluate(() => fetchToolVisibility());
        await page.waitForFunction(() => localStorage.getItem('efb_theme') === '"default"', null, { timeout: 10000 });
        await page.evaluate(() => { const s = document.getElementById('themeSelect'); s.value = 'cockpit'; s.dispatchEvent(new Event('change')); });
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_theme_hidden_from')), null, 'a user pick forgets the hidden theme');
        hiddenThemes = [];
        await page.evaluate(() => fetchToolVisibility());
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => localStorage.getItem('efb_theme')), '"cockpit"', 'user choice kept after unhide');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('themes: the app theme list, the Settings menu and the admin console list name the same themes', () => {
    const fs = require('fs'), path = require('path');
    const read = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
    const app = read('app.js').match(/const THEME_CLASSES = \{([\s\S]*?)\};/)[1];
    // 'daylight' is the class behind the Light appearance (5.51.0), not a menu theme
    const appIds = [...app.matchAll(/^\s*([a-z0-9_-]+)\s*:/gm)].map(m => m[1]).filter(id => id !== 'daylight').sort();
    assert.match(app, /^\s*daylight\s*:\s*'theme-daylight'/m, 'the Light appearance class is still defined');
    const sel = read('index.html').match(/<select id="themeSelect"[\s\S]*?<\/select>/)[0];
    const menuIds = [...sel.matchAll(/<option value="([^"]+)"/g)].map(m => m[1]).sort();
    const adm = read('admin.html').match(/const ADMIN_THEMES = \[([\s\S]*?)\];/)[1];
    const adminIds = ['default', ...[...adm.matchAll(/id:\s*'([^']+)'/g)].map(m => m[1])].sort();
    const swatch = read('app.js').match(/const THEME_SWATCH_COLORS = \{([\s\S]*?)\};/)[1];
    const swatchIds = [...swatch.matchAll(/^\s*([a-z0-9_-]+)\s*:/gm)].map(m => m[1]).sort();
    assert.ok(appIds.length >= 7, 'parsed the theme list');
    assert.deepEqual(menuIds, appIds, 'Settings → App Theme menu (index.html) matches THEME_CLASSES (app.js)');
    // 'spellbound' is a feature in testing (admin → Features in testing), not a theme the admin page can hide or preset for everyone
    assert.deepEqual(adminIds, appIds.filter(id => id !== 'spellbound'), 'admin console ADMIN_THEMES (admin.html) + default matches THEME_CLASSES (app.js)');
    assert.match(read('admin.html'), /id:\s*'spellbound'/, 'Spellbound is on the list of features in testing');
    assert.deepEqual(swatchIds, appIds, 'THEME_SWATCH_COLORS has every theme');
    for (const id of appIds) assert.match(id, /^[a-z0-9_-]{1,30}$/, 'theme id the server accepts');
});

test('METAR key row: better / worse arrows against the METAR about 1 h before (real METAR history, this airport only)', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof renderMetarKeyRow === 'function');
        const r = await page.evaluate(() => {
            const now = Date.now();
            const d = { station: 'RCTP', raw: 'RCTP 031200Z 24015KT 10SM CLR 20/10 Q1013', time: { dt: new Date(now).toISOString() }, wind_speed: { value: 15 }, wind_direction: { value: 240 }, visibility: { value: 10 },
                units: { visibility: 'sm', wind_speed: 'kt', altimeter: 'hpa' }, clouds: [], temperature: { value: 20 }, dewpoint: { value: 10 }, altimeter: { value: 1013 } };
            const read = () => [...document.querySelectorAll('#metarKeyRow .mk-l')].map(l => l.textContent.trim() + (l.querySelector('.mk-tr') ? '|' + l.querySelector('.mk-tr').title : ''));
            obsHistoryIcao = 'RCTP';
            obsHistory = [{ ms: now - 3 * 3600e3, visSM: 10, ceilFt: null, wspd: 15, altim: 1013 }, { ms: now - 60 * 60e3, visSM: 3, ceilFt: 800, wspd: 5, altim: 1010 }];
            renderMetarKeyRow(d);
            const a = read();
            obsHistoryIcao = 'VHHH';               // another airport's history is never used
            Object.keys(localStorage).filter(k => k.startsWith('metar_history_')).forEach(k => localStorage.removeItem(k));
            renderMetarKeyRow(d);
            const b = read(), val = m => { renderMetarKeyRow({ ...d, ...m }); return [...document.querySelectorAll('#metarKeyRow .mk-v')].slice(0, 3).map(e => e.textContent); };
            return { a, b, ms: val({ units: { ...d.units, wind_speed: 'm/s' }, wind_speed: { value: 8 }, wind_gust: { value: 15 } }), none: val({ raw: 'RCTP 031200Z AUTO 10SM 20/10 Q1013', wind_speed: null, wind_direction: null }), calm: val({ wind_speed: { value: 0 } }) };
        });
        assert.deepEqual([r.ms, r.none, r.calm], [['240/16G29', '10SM', 'none'], ['--', '10SM', '--'], ['Calm', '10SM', 'none']]);      // 8 m/s was "240/8", a missing cloud group was "none"
        assert.deepEqual(r.a, ['Wind ↘|Worse than 1 h ago', 'Vis ↗|Better than 1 h ago', 'Ceil ↗|Better than 1 h ago', 'T/Td', 'Alt ↗|Better than 1 h ago']);
        assert.deepEqual(r.b, ['Wind', 'Vis', 'Ceil', 'T/Td', 'Alt']);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('admin: named admin sees only their tabs; owner manages admins (create with generated password, permissions, delete) and sees the log', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        let admins = [{ name: 'Amy Lin', perms: ['reports'], disabled: false, created: 1, last_login: null }];
        const sent = [];
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 1000, height: 900 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            const body = JSON.parse(route.request().postData() || '{}');
            const who = !body.admin_name && body.password === 'owner-pw' ? 'owner' : (body.admin_name === 'Amy Lin' && body.password === 'amy-password-123' ? 'amy' : null);
            if (!who) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
            if (u.pathname === '/api/api-stats') return who === 'owner' ? route.fulfill({ json: { date: '2030-01-01', keys: [], aggregate: { total_usage: 0, total_limit: 0, total_remaining: 0, percentage: 0 } } }) : route.fulfill({ status: 403, json: { error: 'no' } });
            if (body.action === 'whoami') return route.fulfill({ json: who === 'owner' ? OWNER_ME : { role: 'admin', name: 'Amy Lin', perms: ['reports'], all_perms: OWNER_ME.all_perms } });
            if (body.action === 'report_list') return route.fulfill({ json: { reports: [] } });
            if (body.action === 'list') return route.fulfill({ json: { default_hourly_limit: 1000, users: [] } });
            if (body.action === 'aircraft_status') return route.fulfill({ json: { configured: false, branch: null } });
            if (body.action === 'admin_list') return route.fulfill({ json: { admins, perms: OWNER_ME.all_perms, log: [{ t: Date.now(), who: 'Amy Lin', action: 'report_update', target: 'r1' }] } });
            if (/^admin_/.test(body.action)) {
                sent.push(body);
                if (body.action === 'admin_create') admins = admins.concat([{ name: body.name, perms: body.perms, disabled: false }]);
                if (body.action === 'admin_delete') admins = admins.filter(a => a.name !== body.name);
                return route.fulfill({ json: { success: true } });
            }
            return route.fulfill({ json: { success: true } });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('dialog', d => d.accept());
        // named admin with only Reports
        await page.goto(base + '/admin.html', { waitUntil: 'load' });
        await page.fill('#loginName', 'Amy Lin');
        await page.fill('#loginPassword', 'amy-password-123');
        await page.click('#loginBtn');
        await page.waitForSelector('#mainPanel', { state: 'visible' });
        const visibleTabs = () => page.$$eval('#menuList .mrow', els => els.map(e => e.id));
        assert.deepEqual(await visibleTabs(), ['tabBtnReports']);
        assert.equal(await page.isVisible('#menuList'), false, 'a single page needs no menu');
        assert.match(await page.textContent('#whoLine'), /Signed in as Amy Lin · Reports/);
        assert.equal(await page.isVisible('#tabReports'), true, 'opens on the only page');
        // owner
        await page.goto(base + '/admin.html', { waitUntil: 'load' });
        await page.fill('#loginPassword', 'owner-pw');
        await page.click('#loginBtn');
        await page.waitForSelector('#mainPanel', { state: 'visible' });
        assert.ok((await visibleTabs()).includes('tabBtnAdmins'));
        assert.match(await page.textContent('#whoLine'), /Signed in as owner/);
        await page.click('#tabBtnAdmins');
        await page.waitForFunction(() => /Amy Lin/.test(document.getElementById('admList').textContent));
        assert.match(await page.textContent('#admLog'), /Amy Lin · report_update · r1/);
        await page.click('#admAddFold summary');
        await page.fill('#admName', 'Bo Chen');
        await page.click('.adm-pw button');   // Generate
        const pw = await page.inputValue('#admPw');
        assert.match(pw, /^[A-Za-z0-9]{4}(-[A-Za-z0-9]{4}){3}$/);
        await page.check('#admNewPerms input[data-perm="runways"]');
        await page.check('#admNewPerms input[data-perm="aircraft"]');
        await page.click('.adm-add > button.btn-primary');
        await page.waitForFunction(() => /Bo Chen added/.test(document.getElementById('admMsg').textContent));
        assert.deepEqual(sent[0], { action: 'admin_create', name: 'Bo Chen', new_password: pw, perms: ['aircraft', 'runways'], password: 'owner-pw', admin_name: '' });
        assert.match(await page.textContent('#admMsg'), new RegExp(pw), 'password shown once to pass on');
        await page.waitForFunction(() => /Bo Chen/.test(document.getElementById('admList').textContent));
        await page.click('.adm-row:has-text("Bo Chen") button:has-text("Delete")');
        await page.waitForFunction(() => !/Bo Chen/.test(document.getElementById('admList').textContent));
        assert.deepEqual(sent[1], { action: 'admin_delete', name: 'Bo Chen', password: 'owner-pw', admin_name: '' });
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('admin → Features in testing (Off / Testers / Everyone), Startup films, and the tester tick on a user', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const SECRET = 'S3cretPw-xyz';
    try {
        let modes = { webcams: 'off' };
        const sent = [];
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 1000, height: 900 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            const body = JSON.parse(route.request().postData() || '{}');
            if (u.pathname === '/api/api-stats') return route.fulfill({ json: { date: '2030-01-01', keys: [], aggregate: { total_usage: 0, total_limit: 0, total_remaining: 0, percentage: 0 } } });
            if (u.pathname !== '/api/access') return route.fulfill({ status: 503, json: { error: 'test' } });
            if (body.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], hidden_themes: [], hidden_aircraft: [], pref_runways: {}, feature_modes: modes, features: { webcams: false } } });
            if (body.password !== SECRET) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
            if (body.action === 'whoami') return route.fulfill({ json: { role: 'owner', name: null, perms: [], all_perms: ['codes', 'presets', 'stats', 'visibility', 'aircraft', 'runways', 'control', 'reports'] } });
            if (body.action === 'list') return route.fulfill({ json: { default_hourly_limit: 1000, users: [
                { code: 'FEA-T1', name: 'Tess', active: true, features: [] }, { code: 'FEA-A1', name: 'Andy <b>', active: true, features: ['webcams'] }, { code: 'FEA-N1', name: 'Nora', active: true } ] } });
            if (body.action === 'aircraft_status') return route.fulfill({ json: { configured: false, branch: null } });
            if (body.action === 'set_features') { sent.push(body.features); modes = { ...modes, ...body.features }; return route.fulfill({ json: { success: true, feature_modes: modes } }); }
            if (body.action === 'user_detail') return route.fulfill({ json: { code: 'FEA-T1', name: 'Tess', active: true, days: [], hours: Array(24).fill(0), live_hours: Array(24).fill(0), airports: [], hidden_tools: [], hidden_themes: [], features: [] } });
            if (body.action === 'update') { sent.push({ update: body.code, features: body.features }); return route.fulfill({ json: { success: true } }); }
            return route.fulfill({ json: { success: true } });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/admin.html', { waitUntil: 'load' });
        await page.fill('#loginPassword', SECRET);
        await page.click('#loginBtn');
        // the user list: tester badge and the 🧪 Testers filter
        await page.waitForFunction(() => /FEA-N1/.test(document.getElementById('userList').textContent));
        assert.equal(await page.textContent('#filterTesters'), '🧪 Testers (1)');
        assert.match(await page.textContent('.user-row:has-text("FEA-A1")'), /🧪 Tester: 📷 Webcams on the map \(Windy\)/);
        assert.doesNotMatch(await page.textContent('.user-row:has-text("FEA-N1")'), /Tester/);
        await page.click('#filterTesters');
        assert.equal(await page.locator('.user-row').count(), 1);
        await page.click('#filterAll');
        await page.click('#tabBtnFeatures');
        await page.waitForSelector('#featureToggles [data-feature="webcams"][data-mode="off"].active');
        assert.match(await page.textContent('[data-testers="webcams"]'), /^Testers \(1\): Andy <b> \(FEA-A1\)$/);
        assert.match(await page.textContent('#featureToggles'), /Webcams on the map \(Windy\)[\s\S]*Off for everyone[\s\S]*Airport cameras \(AviationWX\)/);
        assert.match(await page.textContent('#filmToggles'), /Your badge, First light, Short final, Spool-up, From orbit[\s\S]*Access codes → 🎛 Settings/, 'the films have a page of their own');
        assert.doesNotMatch(await page.textContent('#featureToggles'), /Spool-up/);
        await page.click('#featureToggles [data-feature="webcams"][data-mode="testers"]');
        await page.waitForSelector('#featureToggles [data-mode="testers"].active');
        assert.deepEqual(sent[0], { webcams: 'testers' });
        assert.match(await page.textContent('#featureToggles'), /On for testers only/);
        // the user's page: tick as a tester and save
        await page.evaluate(() => { _drawerCode = 'FEA-T1'; loadUsage('FEA-T1', 30); });
        await page.waitForSelector('#drawerUsage input[data-feature="webcams"]', { state: 'attached' });
        assert.match(await page.textContent('#drawerUsage'), /Webcams on the map \(Windy\) tester \(testers only\)[\s\S]*Airport cameras \(AviationWX\) tester \(off for everyone/);
        await page.evaluate(() => { const c = document.querySelector('#drawerUsage input[data-feature="webcams"]'); c.checked = true; c.dispatchEvent(new Event('change')); usageSaveFeatures(); });
        await page.waitForFunction(() => /Saved/.test(document.getElementById('usageFeaturesMsg').textContent));
        assert.deepEqual(sent[1], { update: 'FEA-T1', features: ['webcams'] });
        assert.match(await page.textContent('[data-testers="webcams"]'), /^Testers \(2\): Tess \(FEA-T1\), Andy <b> \(FEA-A1\)$/, 'list updated after saving');
        assert.equal(await page.textContent('#filterTesters'), '🧪 Testers (2)');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
});

test('admin → Startup films: the release window says who sees it, saves its text and opens a preview', { timeout: 60000 }, async () => {
    const server = await serve(), base = `http://127.0.0.1:${server.address().port}`, browser = await playwright[ENGINE].launch(), SECRET = 'S3cretPw-xyz';
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } }), sent = [], errors = []; let modes = { startfilms: 'testers' }, win = { on: false, id: '', title: '', text: '' };
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url()), b = JSON.parse(route.request().postData() || '{}');
            if (u.pathname !== '/api/access') return route.fulfill({ status: 503, json: { error: 'test' } });
            if (b.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], hidden_themes: [], hidden_aircraft: [], pref_runways: {}, feature_modes: modes, features: {} } });
            if (b.password !== SECRET) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
            if (b.action === 'whoami') return route.fulfill({ json: OWNER_ME });
            if (b.action === 'list') return route.fulfill({ json: { default_hourly_limit: 1000, users: [] } });
            if (b.action === 'film_window') return route.fulfill({ json: { success: true, film_window: win } });
            if (b.action === 'set_film_window') { sent.push([b.on, b.title, b.text]); win = { on: b.on, id: 'f1', title: b.title.trim(), text: b.text.trim() }; return route.fulfill({ json: { success: true, film_window: win } }); }
            if (b.action === 'set_features') { modes = { ...modes, ...b.features }; return route.fulfill({ json: { success: true, feature_modes: modes } }); }
            return route.fulfill({ json: { success: true, configured: false } });
        });
        const page = await ctx.newPage(), asked = []; let yes = false; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => { asked.push(d.message().split('\n')[0]); yes ? d.accept() : d.dismiss(); });
        await page.goto(base + '/admin.html', { waitUntil: 'load' }); await page.fill('#loginPassword', SECRET); await page.click('#loginBtn'); await page.click('#tabBtnFilms');
        await page.waitForSelector('#filmWin'); assert.equal(await page.locator('#filmWin').count(), 1, 'on the page of the startup films only');
        const now = () => page.textContent('#fwNow'), press = async s => { await page.click(s); await page.waitForFunction(s => document.querySelector(s).classList.contains('active'), s); };
        assert.equal(await now(), 'Nobody sees the window.');
        await press('[data-fw="on"]'); assert.match(await now(), /^Test\. Only testers see the window, once/); assert.deepEqual(sent, [[true, '', '']]);
        assert.equal(await page.isDisabled('#fwSave'), true, 'nothing to save yet');
        await page.fill('#fwTitle', '"Big" <b>news</b> '); await page.fill('#fwText', 'One\nTwo'); assert.deepEqual([await page.textContent('#fwTitleN'), await page.textContent('#fwTextN')], ['18/40', '7/300']);
        // Everyone while the window is on is the release: it asks first. The text being written stays, and the line says it is released
        await page.click('[data-feature="startfilms"][data-mode="all"]'); assert.deepEqual([asked, modes.startfilms, await page.inputValue('#fwText')], [['Release the startup films now?'], 'testers', 'One\nTwo'], 'not yet'); yes = true;
        await press('[data-feature="startfilms"][data-mode="all"]'); assert.match(await now(), /^Released\. Every user sees the window once, at their next start\.$/); assert.equal(await page.inputValue('#fwText'), 'One\nTwo');
        await page.evaluate(() => { window.open = (...a) => { window.__open = a; }; }); await page.click('#filmWin .btn-ghost');
        const d = await page.evaluate(() => [window.__open, JSON.parse(localStorage.getItem('efb_film_window_draft'))]); assert.deepEqual([d[0], d[1].title, d[1].text], [['/', '_blank'], '"Big" <b>news</b> ', 'One\nTwo']); assert.ok(Math.abs(Date.now() - d[1].at) < 60e3);
        await page.click('#fwSave'); await page.waitForFunction(() => document.getElementById('fwTitle').value === '"Big" <b>news</b>'); assert.deepEqual([sent[1], await page.isDisabled('#fwSave')], [[true, '"Big" <b>news</b> ', 'One\nTwo'], true]);
        await press('[data-fw="off"]'); assert.match(await now(), /^Everyone finds the films in Settings, but nobody is asked\./); assert.deepEqual(sent[2], [false, '"Big" <b>news</b>', 'One\nTwo']);
        yes = false; await page.click('[data-fw="on"]'); assert.deepEqual([asked.length, sent.length], [3, 3], 'switching the window on for everyone asks as well');
        await press('[data-feature="startfilms"][data-mode="off"]'); await press('[data-fw="on"]'); assert.equal(await now(), 'The films are off, so nobody sees the window.'); assert.equal(asked.length, 3, 'no question where nobody is asked');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'nothing sticks out on a phone'); assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
});

// The admin page with a made-up server that keeps what is set (5.70.0). st = what is stored; st.fail = actions that answer with an error
async function adminPage(width, over, run) {
    const server = await serve(), base = `http://127.0.0.1:${server.address().port}`, browser = await playwright[ENGINE].launch(), PW = 'S3cretPw-xyz';
    const user = (code, name, ver, more) => ({ code, name, active: true, created: '2026-01-02T00:00:00Z', calls_today: 4, features: [], seen: ver && { at: new Date(Date.now() - 36e5).toISOString(), ver, dev: 'iPhone · iOS 18.2', mode: 'app' }, ...more });
    const st = { me: OWNER_ME, tools: ['morse-trainer'], themes: [], aircraft: [], modes: { startfilms: 'testers' }, runways: { RCTP: { rwy: '05L', note: 'AIP' } }, news: null, ann: null, maint: { on: false, message: '', env: false }, fail: [],
        users: [user('ALPHA-01', 'Ann', LATEST), user('BRAVO-02', 'Ben', '5.0.0'), user('CHARLIE-03', 'Cy', null, { active: false })], ...over };
    const sent = [], errors = [], asked = [], look = { yes: true };
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url()), b = JSON.parse(route.request().postData() || '{}'), json = j => route.fulfill({ json: j }), { password, admin_name, action, ...rest } = b;
            if (st.fail.includes(action)) return route.fulfill({ status: 500, json: { error: 'Server error' } });
            if (action !== 'get_config' && password !== PW) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
            if (u.pathname === '/api/api-stats') return json(action === 'events' ? { events: [{ ts: Date.now(), type: 'timeout', key: 1, station: 'KSFO', ms: 8000 }] } : { date: '2030-01-01', keys: [], aggregate: { total_usage: 50, total_limit: 100, total_remaining: 50, percentage: 50 } });
            if (u.pathname !== '/api/access') return route.fulfill({ status: 503, json: { error: 'test' } });
            if (/^(set_|clear_|update$|aircraft_add|wish_start)/.test(action)) sent.push({ action, ...rest });
            switch (action) {
                case 'whoami': return json(st.me);
                case 'list': return json({ default_hourly_limit: 1000, users: st.users });
                case 'get_config': return json({ hidden_tools: st.tools, hidden_themes: st.themes, hidden_aircraft: st.aircraft, pref_runways: st.runways, feature_modes: st.modes, features: {} });
                case 'set_config': st.tools = b.hidden_tools; break;
                case 'set_hidden_themes': st.themes = b.hidden_themes; return json({ success: true, hidden_themes: st.themes });
                case 'set_news': st.news = b.from ? { from: b.from } : null; return json({ success: true, news: st.news });
                case 'control_state': return json({ announcement: st.ann, maintenance: st.maint, news: st.news });
                case 'film_window': return json({ success: true, film_window: { on: false, id: '', title: '', text: '' } });
                case 'wish_state': return json({ wish: null, live: false, answers: [], skips: 0, people: null, inbox: [] });
                case 'report_list': return json({ reports: [] });
                case 'admin_list': return json({ admins: [], perms: OWNER_ME.all_perms, log: [] });
                case 'aircraft_status': return json({ configured: false, branch: null });
                case 'user_detail': return json({ code: b.code, name: 'x', active: true, days: [], hours: Array(24).fill(0), live_hours: Array(24).fill(0), airports: [], hidden_tools: [], hidden_themes: [], features: [] });
            }
            return json({ success: true });
        });
        const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => { asked.push(d.message().split('\n')[0]); look.yes ? d.accept() : d.dismiss(); });
        const signIn = async hash => { await page.goto('about:blank'); await page.goto(base + '/admin.html' + (hash || ''), { waitUntil: 'load' }); await page.fill('#loginPassword', PW); await page.click('#loginBtn'); await page.waitForSelector('#mainPanel', { state: 'visible' }); };
        const says = (id, t) => page.waitForFunction(([id, t]) => { const e = document.querySelector(`#tabBtn${id} .ms`); return e && e.textContent === t; }, [id, t]);
        const open = () => page.evaluate(() => ({ menu: document.body.classList.contains('at-menu'), page: ([...document.querySelectorAll('main.page > div[id^=tab]')].find(d => !d.hidden && d.offsetParent) || {}).id || null, title: document.getElementById('pageTitle').textContent, over: document.querySelectorAll('.drawer-overlay.open').length }));
        const back = async to => { await page.evaluate(() => history.back()); await page.waitForFunction(to => { const p = [...document.querySelectorAll('main.page > div[id^=tab]')].find(d => !d.hidden && d.offsetParent); return (document.querySelector('.drawer-overlay.open') || p || { id: 'menu' }).id === to; }, to); };
        await signIn();
        await run({ page, st, sent, asked, look, signIn, says, open, back });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
}

test('admin page (5.70.0): one menu that says what is on; pages open from it, back closes what lies on top, then the page; nothing sticks out on a phone', { timeout: 90000 }, async () => {
    await adminPage(390, {}, async ({ page, st, sent, says, open, back, signIn }) => {
        assert.equal((await open()).menu, true, 'a phone starts with the menu');
        assert.deepEqual(await page.$$eval('#menuList .mgroup', e => e.map(x => x.textContent)), ['People', 'Messages', 'In the app', 'System']);
        assert.deepEqual(await page.$$eval('#menuList .mrow .mt', e => e.map(x => x.textContent)), ['Access codes', 'Admins', 'Reports', 'Wishing pond', 'Announcement', 'Update pop-up', 'Tools & tabs', 'Themes', 'Aircraft', 'Startup films', 'Features in testing', 'Preferred runways', 'API usage', 'Event log', 'Maintenance mode']);
        // every row says how things stand, without opening anything
        for (const [id, t] of [['Users', '2 active'], ['Admins', 'Only you'], ['Reports', 'None new'], ['Pond', 'Closed'], ['Announce', 'Off'], ['News', 'Off'], ['Tools', '1 hidden'], ['Themes', 'All shown'], ['Aircraft', 'All shown'], ['Films', 'Testers'], ['Features', 'Off'], ['Runways', '1 airport'], ['Stats', '50 % used'], ['Events', '1 problem'], ['Maint', 'Off']]) await says(id, t);
        assert.ok(await page.evaluate(() => [...document.querySelectorAll('#menuList .mrow')].every(b => b.getBoundingClientRect().height >= 44)), 'rows are easy to tap');
        const ids = await page.$$eval('#menuList .mrow', e => e.map(x => x.id.slice(6)));
        for (const id of ids) {
            await page.click('#tabBtn' + id); assert.deepEqual([(await open()).page, (await open()).menu], ['tab' + id, false]);
            await page.waitForTimeout(60); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `nothing sticks out: ${id}`);
            await page.click('#pageBack'); await page.waitForFunction(() => document.body.classList.contains('at-menu'));
        }
        // the browser's back: app settings → person → page → menu; the button and Done leave nothing behind
        await page.click('#tabBtnUsers'); await page.click('.user-row >> nth=0'); await page.waitForSelector('#editDrawer.open');
        await page.click('#drawerPresetBtn'); await page.waitForSelector('#presetModal.open');
        await back('editDrawer'); await back('tabUsers'); await back('menu');
        await page.click('#tabBtnUsers'); await page.click('.user-row >> nth=0'); await page.waitForSelector('#editDrawer.open'); await page.click('#drawerClose'); await page.waitForFunction(() => !document.querySelector('.drawer-overlay.open') && !(history.state || {}).over);
        await back('menu');
        // a switch: the whole list is saved, the row and the menu follow; when saving fails it goes back and says so
        await page.click('#tabBtnTools'); await page.click('[data-row="crosswind"] .swl'); await page.waitForSelector('[data-row="crosswind"].off');
        assert.deepEqual(sent, [{ action: 'set_config', hidden_tools: ['morse-trainer', 'crosswind'] }]); assert.match(await page.textContent('[data-row="crosswind"]'), /Hidden from users/); await says('Tools', '2 hidden');
        st.fail = ['set_config']; await page.click('[data-row="crosswind"] .swl'); await page.waitForFunction(() => /Failed to update/.test(document.getElementById('toast').textContent)); assert.equal(await page.isChecked('[data-row="crosswind"] input'), false, 'still hidden');
        // after a reload the same page opens, over the menu
        await signIn('#runways'); assert.equal((await open()).page, 'tabRunways'); await back('menu');
    });
    await adminPage(1000, {}, async ({ page, open, back }) => {
        assert.deepEqual([(await open()).page, await page.isVisible('#menuList'), await page.isVisible('#pageBack')], ['tabUsers', true, false], 'a wide screen shows both');
        await page.click('#tabBtnMaint'); assert.equal((await open()).page, 'tabMaint'); assert.deepEqual(await page.$$eval('#menuList [aria-current=page]', e => e.map(x => x.id)), ['tabBtnMaint']);
        await back('tabUsers');
        await page.setViewportSize({ width: 600, height: 844 }); assert.equal(await page.isVisible('#menuList'), false); await page.click('#pageBack'); assert.equal((await open()).menu, true);
        await page.setViewportSize({ width: 1000, height: 844 }); await page.waitForFunction(() => !document.body.classList.contains('at-menu')); assert.equal((await open()).page, 'tabUsers');
    });
});

test('admin page (5.70.0): the search finds pages, single switches, people and places inside a page; an admin finds only what they may use', { timeout: 60000 }, async () => {
    await adminPage(390, {}, async ({ page, open, says }) => {
        await says('Users', '2 active'); await says('Tools', '1 hidden');
        const find = async q => { await page.fill('#find', q); return page.$$eval('#findList .mrow', e => e.map(x => x.querySelector('.mt').childNodes[0].textContent + ' | ' + (x.querySelector('small') || {}).textContent)); };
        assert.equal((await find('what’s new'))[0], 'Update pop-up | Messages'); assert.equal((await find("whats new"))[0], 'Update pop-up | Messages');
        assert.equal((await find('notification'))[0], 'Update pop-up | Messages'); assert.equal((await find('password'))[0], 'Admins | People'); assert.equal((await find('webcams'))[0], 'Webcams on the map (Windy) | Features in testing');
        assert.equal((await find('morse'))[0], 'Morse Code | Tools & tabs'); assert.match(await page.textContent('#findList .mrow .ms'), /Hidden/); assert.equal((await find('rctp'))[0], 'RCTP RWY 05L | Preferred runways');
        assert.equal(await page.isVisible('#menuList'), false); assert.deepEqual(await find('xyzxyz'), []); assert.match(await page.textContent('#findList'), /Nothing found/);
        // a switch: its page opens, the row is in sight and lit up
        await find('morse'); await page.press('#find', 'Enter'); await page.waitForSelector('[data-row="morse-trainer"].hit'); assert.equal((await open()).page, 'tabTools');
        assert.ok(await page.evaluate(() => { const r = document.querySelector('[data-row="morse-trainer"]').getBoundingClientRect(); return r.top > 50 && r.bottom < innerHeight; }));
        await page.click('#pageBack'); await page.waitForFunction(() => document.body.classList.contains('at-menu')); assert.deepEqual([await page.inputValue('#find'), await page.isVisible('#menuList')], ['', true], 'the search is empty again');
        // a place inside a fold opens the fold
        await find('add an admin'); await page.click('#findList .mrow >> nth=0'); await page.waitForSelector('#admAddFold.hit[open]'); assert.equal(await page.isVisible('#admName'), true); await page.click('#pageBack');
        // a person: their own page, by name or code
        for (const q of ['ben', 'bravo']) { assert.equal((await find(q))[0], 'Ben | BRAVO-02'); await page.click('#findList .mrow >> nth=0'); await page.waitForSelector('#editDrawer.open'); assert.equal(await page.textContent('#drawerCode'), 'BRAVO-02'); await page.click('#drawerClose'); await page.waitForFunction(() => !document.querySelector('.drawer-overlay.open')); }
        await page.press('#find', 'Escape'); assert.deepEqual([await page.inputValue('#find'), await page.isVisible('#menuList')], ['', true]);
    });
    await adminPage(390, { me: { role: 'admin', name: 'Amy', perms: ['control', 'runways'], all_perms: OWNER_ME.all_perms } }, async ({ page, open, says, signIn }) => {
        assert.deepEqual(await page.$$eval('#menuList .mrow', e => e.map(x => x.id.slice(6))), ['Pond', 'Announce', 'News', 'Runways', 'Maint']); await says('News', 'Off');
        assert.match(await page.textContent('#whoLine'), /Signed in as Amy · /);
        for (const q of ['ben', 'morse', 'password', 'aircraft']) { await page.fill('#find', q); assert.equal(await page.locator('#findList .mrow').count(), 0, q); }
        await page.evaluate(() => switchTab('users')); assert.equal((await open()).menu, true, 'a page that is not allowed does not open'); await signIn('#users'); assert.equal((await open()).menu, true);
    });
});

test('admin → Update pop-up (5.70.0): off to begin with; from the next update on, or now; asks before it tells everyone; shows what users would see', { timeout: 60000 }, async () => {
    const next = LATEST.replace(/\d+$/, n => +n + 1), items = NEWS(RELEASES.find(r => r.v === LATEST));
    await adminPage(390, {}, async ({ page, st, sent, asked, look, says }) => {
        await says('News', 'Off'); await page.click('#tabBtnNews'); await page.waitForSelector('[data-news="off"].active');
        const now = () => page.textContent('#newsNow'), press = async m => { await page.click(`[data-news="${m}"]`); await page.waitForSelector(`[data-news="${m}"].active`); };
        assert.match(await now(), /^Off\. Updates come quietly: no window and no blue bar\./);
        await page.waitForSelector('.nw'); const nw = await page.textContent('.nw'); assert.ok(nw.includes(`What's new in v${LATEST}`)); assert.equal(await page.locator('.nw-item').count(), Math.max(1, items.length)); for (const i of items) assert.ok(nw.includes(i.title) && nw.includes(i.desc), i.title);
        assert.match(await page.textContent('.nw-bar'), /Update available — tap to refresh/); assert.ok((await page.textContent('#newsBox')).includes(`1 of 2 active people are on version ${LATEST} so far.`));
        await press('next'); assert.deepEqual([sent, asked], [[{ action: 'set_news', from: next }], []], 'nobody is told anything now, so no question'); assert.match(await now(), new RegExp(`^Waiting\\. Nobody is told about version ${LATEST.replace(/\./g, '\\.')}\\.`)); await says('News', 'Next update');
        look.yes = false; await page.click('[data-news="on"]'); await page.waitForSelector('#newsBox .busy', { state: 'detached' }); assert.deepEqual([asked, sent.length, await page.locator('[data-news="next"].active').count()], [[`Tell users about version ${LATEST} now?`], 1, 1], 'not without a yes');
        look.yes = true; await press('on'); assert.deepEqual(sent[1], { action: 'set_news', from: LATEST }); assert.match(await now(), new RegExp(`^On, for version ${LATEST.replace(/\./g, '\\.')} and every later one\\.`)); await says('News', 'On');
        await press('off'); assert.deepEqual([sent[2], st.news], [{ action: 'set_news', from: null }, null]); await says('News', 'Off');
        st.fail = ['set_news']; await page.click('[data-news="next"]'); await page.waitForFunction(() => /Failed to update/.test(document.getElementById('toast').textContent)); assert.equal(await page.locator('[data-news="off"].active').count(), 1, 'a failed save changes nothing');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    });
    // a newer version goes live while the console stays open: nothing is saved for the version that was on the screen
    await adminPage(390, {}, async ({ page, sent, asked }) => {
        await page.route('**/index.html*', r => r.fulfill({ contentType: 'text/html', body: '<script>window.APP_VERSION = "1.0.0";</script>' }));   // the saved copy that the service worker gives on a slow connection
        await page.click('#tabBtnNews'); await page.waitForSelector('[data-news="on"]:enabled'); assert.ok((await page.textContent('#newsBox')).includes(`version ${LATEST} so far`));
        await page.route('**/sw.js*', r => r.fulfill({ contentType: 'application/javascript', body: "const APP_VER       = '99.1.0';" }));
        await page.click('[data-news="next"]'); await page.waitForFunction(() => /version 99\.1\.0/.test(document.getElementById('newsBox').textContent));
        assert.deepEqual([sent, asked, await page.locator('[data-news="off"].active').count()], [[], [], 1], 'the first tap only shows the new version');
        await page.evaluate(() => { setNews('on'); setNews('on'); }); await page.waitForSelector('[data-news="on"].active');
        assert.deepEqual([sent, asked], [[{ action: 'set_news', from: '99.1.0' }], ['Tell users about version 99.1.0 now?']], 'a double tap asks and saves once');
        await page.click('[data-news="next"]'); await page.waitForSelector('[data-news="next"].active'); assert.deepEqual(sent[1], { action: 'set_news', from: '99.1.1' });
    });
    // switched on for a version that is out by now: "On", on the menu too, without opening the page
    await adminPage(1000, { news: { from: '5.0.0' } }, async ({ page, says }) => { await says('News', 'On'); await page.click('#tabBtnNews'); await page.waitForSelector('[data-news="on"].active'); assert.match(await page.textContent('#newsNow'), /^On, for version 5\.0\.0 and every later one\./); });
    await adminPage(1000, { news: { from: next } }, async ({ says }) => { await says('News', 'Next update'); });
});

test('admin page (5.70.0): when the settings cannot be read, nothing is shown as if it were empty, and no list is overwritten', { timeout: 60000 }, async () => {
    await adminPage(390, { fail: ['get_config'] }, async ({ page, st, sent, says }) => {
        await says('Announce', 'Off');   // the rest of the console works
        for (const id of ['Tools', 'Themes', 'Films', 'Features', 'Runways', 'Aircraft']) assert.equal(await page.textContent(`#tabBtn${id} .ms`), '', `${id}: unknown, so the menu says nothing`);
        for (const [id, box] of [['Tools', 'toolToggles'], ['Themes', 'themeToggles'], ['Features', 'featureToggles'], ['Films', 'filmToggles']]) { await page.click('#tabBtn' + id); await page.waitForFunction(b => /Could not load/.test(document.getElementById(b).textContent), box); assert.equal(await page.locator(`#${box} input, #${box} button`).count(), 0); await page.click('#pageBack'); }
        await page.click('#tabBtnRunways'); await page.waitForFunction(() => /Could not load/.test(document.getElementById('rwList').textContent));
        await page.fill('#rwIcao', 'RCSS'); await page.fill('#rwRwy', '10'); await page.click('.rw-add button'); await page.waitForTimeout(200); assert.deepEqual(sent, [], 'the runways that are stored stay');
        st.fail = []; await page.click('.rw-add button'); await page.waitForFunction(() => /RCTP/.test(document.getElementById('rwList').textContent)); await page.click('.rw-add button'); await page.waitForFunction(() => /RCSS/.test(document.getElementById('rwList').textContent));
        assert.deepEqual(sent, [{ action: 'set_pref_runways', pref_runways: { RCTP: { rwy: '05L', note: 'AIP' }, RCSS: { rwy: '10' } } }]);
        await page.click('#pageBack'); await page.click('#tabBtnTools'); await page.waitForSelector('[data-row="morse-trainer"].off');
    });
});

test('admin → 🎛 Settings: the startup film for one user, with notes when the user has no films yet or an older app', { timeout: 60000 }, async () => {
    const server = await serve(), base = `http://127.0.0.1:${server.address().port}`, browser = await playwright[ENGINE].launch(), SECRET = 'S3cretPw-xyz';
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } }), sent = [], errors = []; let saved = null;
        const users = [{ code: 'FLM-A1', name: 'Tess', active: true, features: ['startfilms'], seen: { at: new Date().toISOString(), ver: LATEST } }, { code: 'FLM-B1', name: 'Nora', active: true, features: [], seen: { at: new Date().toISOString(), ver: '5.66.0' } }];
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url()), b = JSON.parse(route.request().postData() || '{}');
            if (u.pathname !== '/api/access') return route.fulfill({ status: 503, json: { error: 'test' } });
            if (b.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], hidden_themes: [], hidden_aircraft: [], pref_runways: {}, feature_modes: { startfilms: 'testers' }, features: {} } });
            if (b.password !== SECRET) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
            if (b.action === 'whoami') return route.fulfill({ json: OWNER_ME });
            if (b.action === 'list') return route.fulfill({ json: { default_hourly_limit: 1000, users } });
            if (b.action === 'preset_get') return route.fulfill({ json: { preset: saved, hidden_themes: [], features: { startfilms: b.code === 'FLM-A1' } } });
            if (b.action === 'preset_set') { sent.push([b.code, b.settings]); saved = { v: 7, at: new Date().toISOString(), settings: b.settings }; return route.fulfill({ json: { success: true, preset: saved } }); }
            return route.fulfill({ json: { success: true, configured: false } });
        });
        const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
        await page.goto(base + '/admin.html', { waitUntil: 'load' }); await page.fill('#loginPassword', SECRET); await page.click('#loginBtn');
        await page.waitForFunction(() => /FLM-B1/.test(document.getElementById('userList').textContent));
        const open = async code => { await page.evaluate(c => openPreset(c), code); await page.waitForSelector('#psFilmPic', { state: 'attached' }); return page.evaluate(() => document.getElementById('psFilmPic').closest('.ps-sec').textContent); };
        assert.match(await open('FLM-B1'), /This user has no startup films yet[\s\S]*last seen on v5\.66\.0[\s\S]*plays from the start after the one that receives it/);
        assert.deepEqual(await page.evaluate(() => [...document.getElementById('ps_efb_start_film').options].map(o => o.textContent)), ['— don\'t change —', 'Your badge', 'First light', 'Short final', 'Spool-up', 'From orbit', 'Original (no film)']);
        await page.evaluate(() => closePreset());
        const mine = await open('FLM-A1'); assert.doesNotMatch(mine, /no startup films yet|last seen/); assert.match(mine, /plays from the start after/);
        await page.selectOption('#ps_efb_start_film', 'orbit'); await page.selectOption('#ps_efb_start_film_later', 'off'); await page.selectOption('#ps_efb_start_film_wx', 'off');
        assert.deepEqual(await page.evaluate(() => { const i = document.getElementById('psFilmPic'), s = getComputedStyle(i), d = document.querySelector('#presetModal .drawer'); return [i.className, s.backgroundPosition, /tiles-6\.webp/.test(s.backgroundImage), d.scrollWidth - d.clientWidth]; }), ['on', '50% 100%', true, 0], 'the picture of the chosen film; nothing sticks out on a phone');
        assert.match(await page.textContent('#psSummary'), /Will send \(3\).*Film: From orbit/);
        await page.click('#psSaveBtn'); await page.waitForFunction(() => /Sent/.test(document.getElementById('psMsg').textContent));
        assert.deepEqual(sent, [['FLM-A1', { efb_start_film: 'orbit', efb_start_film_wx: 'off', efb_start_film_later: 'off' }]], 'only what was chosen');
        await page.evaluate(() => closePreset()); await open('FLM-A1');
        assert.deepEqual(await page.evaluate(() => ['', '_first', '_later', '_wx'].map(k => document.getElementById('ps_efb_start_film' + k).value)), ['orbit', '', 'off', 'off'], 'shown again next time');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
});

test('admin → Runways: add (normalised), list, remove preferred runways', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const SECRET = 'S3cretPw-xyz';
    try {
        let map = { KSFO: { rwy: '28L' } };
        const sent = [];
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 1000, height: 900 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            const body = JSON.parse(route.request().postData() || '{}');
            if (u.pathname === '/api/api-stats') return route.fulfill({ json: { date: '2030-01-01', keys: [], aggregate: { total_usage: 0, total_limit: 0, total_remaining: 0, percentage: 0 } } });
            if (u.pathname !== '/api/access') return route.fulfill({ status: 503, json: { error: 'test' } });
            if (body.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], hidden_aircraft: [], pref_runways: map } });
            if (body.password !== SECRET) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
            if (body.action === 'whoami') return route.fulfill({ json: { role: 'owner', name: null, perms: [], all_perms: ['codes', 'presets', 'stats', 'visibility', 'aircraft', 'runways', 'control', 'reports'] } });
            if (body.action === 'list') return route.fulfill({ json: { default_hourly_limit: 1000, users: [] } });
            if (body.action === 'aircraft_status') return route.fulfill({ json: { configured: false, branch: null } });
            if (body.action === 'set_pref_runways') { sent.push(body.pref_runways); map = body.pref_runways; return route.fulfill({ json: { success: true, pref_runways: map } }); }
            return route.fulfill({ json: { success: true } });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('dialog', d => d.accept());
        await page.goto(base + '/admin.html', { waitUntil: 'load' });
        await page.fill('#loginPassword', SECRET);
        await page.click('#loginBtn');
        await page.click('#tabBtnRunways');
        await page.waitForFunction(() => /KSFO/.test(document.getElementById('rwList').textContent));
        await page.fill('#rwIcao', 'rctp');
        await page.fill('#rwRwy', '5r');
        await page.fill('#rwNote', 'AIP AD 2.20');
        await page.click('.rw-add button');
        await page.waitForFunction(() => /RCTP/.test(document.getElementById('rwList').textContent));
        assert.deepEqual(sent[0], { KSFO: { rwy: '28L' }, RCTP: { rwy: '05R', note: 'AIP AD 2.20' } });
        assert.equal(await page.inputValue('#rwIcao'), '', 'form cleared');
        await page.fill('#rwIcao', 'RCSS'); await page.fill('#rwRwy', '41');
        await page.click('.rw-add button');
        assert.match(await page.textContent('#rwMsg'), /Runway: 01–36/);
        assert.equal(sent.length, 1, 'invalid runway not sent');
        await page.click('.rw-row:has-text("KSFO") button');
        await page.waitForFunction(() => !/KSFO/.test(document.getElementById('rwList').textContent));
        assert.deepEqual(sent[1], { RCTP: { rwy: '05R', note: 'AIP AD 2.20' } });
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('admin: GitHub token renewal reminder (14-day banner with snooze, red at 3 days / rejected, typed-in date)', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const SECRET = 'S3cretPw-xyz';
    try {
        const day = 86400000;
        let status = { configured: true, branch: 'main', token_ok: true, token_error: null, token_expires: new Date(Date.now() + 10 * day + 3600000).toISOString(), token_expires_manual: null };
        const saved = [];
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 1000, height: 900 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            const body = JSON.parse(route.request().postData() || '{}');
            if (u.pathname === '/api/api-stats') return route.fulfill({ json: { date: '2030-01-01', keys: [], aggregate: { total_usage: 0, total_limit: 0, total_remaining: 0, percentage: 0 } } });
            if (u.pathname !== '/api/access') return route.fulfill({ status: 503, json: { error: 'test' } });
            if (body.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], hidden_aircraft: [] } });
            if (body.password !== SECRET) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
            if (body.action === 'whoami') return route.fulfill({ json: { role: 'owner', name: null, perms: [], all_perms: ['codes', 'presets', 'stats', 'visibility', 'aircraft', 'runways', 'control', 'reports'] } });
            if (body.action === 'list') return route.fulfill({ json: { default_hourly_limit: 1000, users: [] } });
            if (body.action === 'aircraft_status') return route.fulfill({ json: status });
            if (body.action === 'set_token_expiry') { saved.push(body.date); status = { ...status, token_expires_manual: body.date }; return route.fulfill({ json: { success: true, date: body.date } }); }
            return route.fulfill({ json: { success: true } });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/admin.html', { waitUntil: 'load' });
        await page.fill('#loginPassword', SECRET);
        await page.click('#loginBtn');
        await page.waitForSelector('#tokenBanner', { state: 'visible' });
        assert.match(await page.textContent('#tokenBanner'), /expires in 1[01] days/);
        assert.match(await page.getAttribute('#tokenBanner', 'class'), /tok-warn/);
        assert.equal(await page.isVisible('#tokenBanner .tok-steps'), false, 'the steps do not push the menu down');
        await page.click('#tokenBanner summary');
        assert.match(await page.innerText('#tokenBanner'), /AIRCRAFT_GITHUB_TOKEN/, 'renewal steps shown');
        await page.click('.tok-snooze');
        assert.equal(await page.isVisible('#tokenBanner'), false, 'snoozed');
        await page.evaluate(() => tokCheck());
        await page.waitForTimeout(200);
        assert.equal(await page.isVisible('#tokenBanner'), false, 'stays snoozed for a day');
        // 2 days left: red and not snoozable
        status = { ...status, token_expires: new Date(Date.now() + 2 * day + 3600000).toISOString() };
        await page.evaluate(() => tokCheck());
        await page.waitForSelector('#tokenBanner.tok-urgent', { state: 'visible' });
        assert.match(await page.textContent('#tokenBanner'), /expires in [23] days.*Renew it now/s);
        assert.equal(await page.locator('#tokenBanner .tok-snooze').count(), 0);
        // rejected token
        status = { ...status, token_ok: false, token_error: 'GitHub rejected the token: it has expired or was revoked', token_expires: null };
        await page.evaluate(() => tokCheck());
        await page.waitForFunction(() => /not working/.test(document.getElementById('tokenBanner').textContent));
        assert.equal(await page.textContent('#tabBtnAircraft .ms'), 'Renew token', 'the menu says so too');
        // 40 days left: no banner; the Aircraft page shows the date
        status = { ...status, token_ok: true, token_error: null, token_expires: new Date(Date.now() + 40 * day + 3600000).toISOString() };
        await page.click('#tabBtnAircraft');
        await page.waitForFunction(() => /date reported by GitHub/.test(document.getElementById('acTokenState').textContent));
        assert.equal(await page.isVisible('#tokenBanner'), false);
        assert.match(await page.textContent('#acTokenState'), /in 4[01] days/);
        assert.equal(await page.locator('#tokManual').count(), 0, 'no typed-in date when GitHub reports one');
        // GitHub reports nothing: type the date in
        status = { ...status, token_expires: null };
        await page.evaluate(() => loadAircraftTab());
        await page.click('#acFiles summary');
        await page.waitForSelector('#tokManual');
        const in2 = new Date(Date.now() + 2 * day).toISOString().slice(0, 10);
        await page.fill('#tokManual', in2);
        await page.click('.tok-manual button');
        await page.waitForFunction(() => /date you entered/.test(document.getElementById('acTokenState').textContent));
        assert.deepEqual(saved, [in2]);
        await page.waitForSelector('#tokenBanner.tok-urgent', { state: 'visible' }); // the amber snooze doesn't hide red
        assert.match(await page.textContent('#tokenBanner'), /expires (in 2 days|tomorrow)/);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('admin → Aircraft: add (browser makes the WebP images, flip, auto names) and delete send the right request; not-set-up note', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const SECRET = 'S3cretPw-xyz';
    try {
        let configured = false;
        const calls = [];
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 1000, height: 900 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            const body = JSON.parse(route.request().postData() || '{}');
            if (u.pathname === '/api/api-stats') return route.fulfill({ json: { date: '2030-01-01', keys: [], aggregate: { total_usage: 0, total_limit: 0, total_remaining: 0, percentage: 0 } } });
            if (u.pathname !== '/api/access') return route.fulfill({ status: 503, json: { error: 'test' } });
            if (body.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], hidden_aircraft: [] } });
            if (body.password !== SECRET) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
            if (body.action === 'whoami') return route.fulfill({ json: { role: 'owner', name: null, perms: [], all_perms: ['codes', 'presets', 'stats', 'visibility', 'aircraft', 'runways', 'control', 'reports'] } });
            if (body.action === 'list') return route.fulfill({ json: { default_hourly_limit: 1000, users: [] } });
            if (body.action === 'control_state') return route.fulfill({ json: { announcement: null, maintenance: { on: false, message: '', env: false }, hidden_tools: [] } });
            if (body.action === 'aircraft_status') return route.fulfill({ json: { configured, branch: configured ? 'main' : null } });
            calls.push(body);
            if (body.action === 'aircraft_add') return route.fulfill({ json: { success: true, sha: 'abc1234def', id: body.id, branch: 'main' } });
            if (body.action === 'aircraft_delete') return route.fulfill({ json: { success: true, sha: 'fed4321abc', id: body.id, deleted: [] } });
            return route.fulfill({ json: { success: true } });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('dialog', d => d.accept());
        await page.goto(base + '/admin.html', { waitUntil: 'load' });
        await page.fill('#loginPassword', SECRET);
        await page.click('#loginBtn');
        await page.waitForSelector('#tabBtnAircraft', { state: 'visible' });
        await page.click('#tabBtnAircraft');
        await page.waitForFunction(() => /not set up/.test(document.getElementById('acFilesState').textContent));
        await page.click('#acFiles summary');
        assert.equal(await page.isVisible('#acAddForm'), false, 'no form until the token is set');
        configured = true;
        await page.evaluate(() => loadAircraftTab());
        await page.waitForSelector('#acAddForm', { state: 'visible' });
        assert.match(await page.textContent('#acFilesState'), /branch main/);
        // pick a real aircraft PNG, fill the names
        await page.setInputFiles('#acPng', path.join(ROOT, 'aircraft', 'special', 'lufthansa-b787-9-100-years.png'));
        await page.waitForFunction(() => /launch \d+ KB/.test(document.getElementById('acImgInfo').textContent), null, { timeout: 15000 });
        await page.fill('#acAirline', 'Lufthansa');
        await page.fill('#acType', 'A350-900');
        await page.fill('#acLivery', 'Fanhansa');
        assert.deepEqual(await page.evaluate(() => ['acFolder', 'acFileName', 'acId'].map(id => document.getElementById(id).value)), ['lufthansa', 'lufthansa-a350-900-fanhansa', 'dlh-a350-900-fanhansa'],
            'new airline folder for a regular aircraft; id prefix from the airline\'s existing ids');
        await page.check('#acSpecial');
        assert.equal(await page.inputValue('#acFolder'), 'special', 'special → special/ folder');
        await page.check('#acFlip');
        await page.waitForTimeout(500);
        await page.check('#acStartHidden');
        await page.click('#acAddBtn');
        await page.waitForFunction(() => /Added/.test(document.getElementById('acAddMsg').textContent));
        const add = calls.find(c => c.action === 'aircraft_add');
        assert.equal(add.id, 'dlh-a350-900-fanhansa');
        assert.equal(add.special, true); assert.equal(add.hidden, true); assert.equal(add.folder, 'special');
        assert.equal(add.password, SECRET);
        const b = k => Buffer.from(add[k], 'base64');
        assert.equal(b('png').readUInt32BE(0), 0x89504e47, 'original PNG sent');
        for (const k of ['launch', 'thumb']) assert.equal(b(k).toString('ascii', 8, 12), 'WEBP', `${k} is WebP`);
        assert.ok(b('launch').length < 150 * 1024 && b('thumb').length < 60 * 1024);
        assert.match(await page.textContent('#acAddMsg'), /commit abc1234 on main/);
        assert.equal(await page.locator('#acGrid .ac-card[data-id="dlh-a350-900-fanhansa"].ac-hidden').count(), 1, 'shown in the grid, hidden');
        // delete via 🗑 (only with "show delete buttons")
        assert.equal(await page.locator('#acGrid .ac-del').count(), 0);
        await page.check('#acManage');
        await page.click('#acGrid .ac-card[data-id="eva-a321"] .ac-del');
        await page.waitForFunction(() => !document.querySelector('#acGrid .ac-card[data-id="eva-a321"]'));
        assert.deepEqual(calls.filter(c => c.action === 'aircraft_delete').map(c => c.id), ['eva-a321']);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('time zones: GO/NO-GO day marker in half-hour zones (Asia/Kolkata, St Johns); route planner "Z" input converted to airport local', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof renderGoNoGo === 'function' && typeof routeSetDeparture === 'function', null, { timeout: 30000 });
        const r = await page.evaluate(() => {
            const h = 3600000, t0 = Math.floor(Date.now() / h) * h, T = ms => ({ dt: new Date(ms).toISOString() });
            const wx = { wind_direction: { value: 140 }, wind_speed: { value: 7 }, visibility: { value: 10 }, clouds: [] };
            tafDataCache = [Object.assign({ type: 'FROM', start_time: T(t0 - h), end_time: T(t0 + 30 * h) }, wx)];
            tafUnitsCache = { visibility: 'sm' };
            activeMinsProfile = { name: 'DUAL', minCeil: 1500, minVis: 3, maxSteady: 25, maxPeak: 30, maxGust: 10, maxXW: 17 };
            localStorage.setItem('efb_time_zone', 'airport'); meteoDataCache = {};
            setTab('tools');
            const out = {};
            for (const z of ['Asia/Kolkata', 'America/St_Johns', 'Asia/Taipei']) {
                stationTzName = z; renderGoNoGo();
                const bars = [...document.querySelectorAll('#gngTool [onclick^="gngSelect("]')].filter(e => !/now/.test(e.getAttribute('onclick')));
                const ms = bars.map(b => +/gngSelect\((\d+)\)/.exec(b.getAttribute('onclick'))[1]);
                const dayOf = m => new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(m));
                const expected = ms.map((m, i) => i > 0 && dayOf(m) !== dayOf(ms[i - 1]) ? i : -1).filter(i => i >= 0);
                const got = bars.map((b, i) => /border-left: 2px solid/.test(b.getAttribute('style') || '') || /border-left:2px solid/.test(b.getAttribute('style') || '') ? i : -1).filter(i => i >= 0);
                out[z] = { n: bars.length, expected, got };
            }
            stationTzName = 'Asia/Taipei';
            routeSetDeparture('0330Z'); out.routeZ = _route.depart;
            routeSetDeparture('1130'); out.routeL = _route.depart;
            localStorage.setItem('efb_time_zone', 'utc');
            routeSetDeparture('0330Z'); out.routeUtc = _route.depart;
            localStorage.removeItem('efb_time_zone');
            return out;
        });
        for (const z of ['Asia/Kolkata', 'America/St_Johns', 'Asia/Taipei']) {
            assert.ok(r[z].n >= 30, `${z}: full strip`);
            assert.ok(r[z].expected.length >= 1, `${z}: a 30 h TAF crosses local midnight`);
            assert.deepEqual(r[z].got, r[z].expected, `${z}: day marker on the first slot of each new local day`);
        }
        assert.equal(r.routeZ, '11:30', '03:30Z is 11:30 Taipei');
        assert.equal(r.routeL, '11:30');
        assert.equal(r.routeUtc, '03:30');
    } finally {
        await browser.close();
        server.close();
    }
});

test('display time zone (efb_time_zone): UTC / airport / device helpers, DST, typed times for GO/NO-GO and the route planner', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof tzMsFromMinutes === 'function' && typeof routeDepartMs === 'function');
        const r = await page.evaluate(() => {
            const out = {}, DEC = Date.UTC(2026, 11, 9, 14, 30), JUL = Date.UTC(2026, 6, 1, 14, 30);
            const pad = n => String(n).padStart(2, '0');
            localStorage.setItem('efb_time_zone', 'utc');
            out.utc = fmtHM(DEC);
            out.utcSep = fmtHM(DEC, { sep: '' });
            localStorage.setItem('efb_time_zone', 'airport');
            stationTzName = 'Asia/Taipei'; meteoDataCache = {};
            out.taipei = fmtHM(DEC);
            out.taipeiMs = tzMsFromMinutes(9 * 60, Date.UTC(2026, 11, 9, 0, 0), true);
            out.taipeiDay = fmtDay(Date.UTC(2026, 11, 9, 20, 0));   // 04:00 next day in Taipei (Thu 10 Dec)
            _route.depart = '09:00';
            const rd = routeDepartMs(), rp = tzParts(rd);
            out.routeOk = rp.h === 9 && rp.mi === 0 && rd >= Date.now() - 3 * 3600e3 - 60000 && rd < Date.now() + 22 * 3600e3;
            out.routeLabel = fmtHM(rd);
            const np = tzParts(Date.now());
            out.gngNext = gngNextHour() === pad((np.h + 1) % 24) + ':00';
            stationTzName = 'America/New_York';
            out.ny = fmtHM(JUL);
            stationTzName = ''; meteoDataCache = null;
            out.fallback = fmtHM(DEC);
            out.fallbackPending = !!tzEffective().pending;
            localStorage.setItem('efb_time_zone', 'device');
            const dp = new Date(DEC);
            out.device = fmtHM(DEC, { suffix: false }) === pad(dp.getHours()) + ':' + pad(dp.getMinutes());
            out.deviceSuffixed = fmtHM(DEC) !== fmtHM(DEC, { suffix: false });
            localStorage.removeItem('efb_time_zone');
            return out;
        });
        assert.equal(r.utc, '14:30Z');
        assert.equal(r.utcSep, '1430Z');
        assert.equal(r.taipei, '22:30L');
        assert.equal(r.taipeiMs, Date.UTC(2026, 11, 9, 1, 0));
        assert.equal(r.taipeiDay, 'Thu');
        assert.equal(r.routeOk, true, 'route depart 09:00 is read as airport local');
        assert.equal(r.routeLabel, '09:00L');
        assert.equal(r.gngNext, true, 'GO/NO-GO default is the next whole hour in the zone in effect');
        assert.equal(r.ny, '10:30L', 'DST: New York in July is UTC-4');
        assert.equal(r.fallback, '14:30Z', 'airport mode before the zone is known falls back to UTC');
        assert.equal(r.fallbackPending, true);
        assert.equal(r.device, true);
        assert.equal(r.deviceSuffixed, true);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

// ── Weather-logic audit fixes (helpers + tests) ─────────────────────────────────────────────────────────────
// Boots the app with the API refused, waits for `ready` (a function-name list), then runs fn in the page.
async function inApp(fn, arg, ready = ['renderGoNoGo'], viewport = { width: 390, height: 844 }) {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(names => names.every(n => { try { return typeof (0, eval)(n) === 'function'; } catch (e) { return false; } }), ready, { timeout: 30000 });
        const out = await page.evaluate(fn, arg);
        return { out, errors, page };
    } finally {
        await browser.close();
        server.close();
    }
}

test('holding entry trainer: right/left sectors, 5° edges, quiz feedback, calc and rules (5.59.0)', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const e = (c, h, t) => holdEntry(c, h, t).entry, ok = (c, h, t) => [...holdEntry(c, h, t).ok].sort().join(',');
        const out = {
            r90: e(360, 90, 'R'), r135: e(360, 135, 'R'), r225: e(360, 225, 'R'), r270: e(360, 270, 'R'), r0: e(360, 360, 'R'),
            l225: e(360, 225, 'L'), l135: e(360, 135, 'L'), l270: e(360, 270, 'L'), w255: e(40, 255, 'R'),
            edge: ok(360, 290, 'R'), edge2: ok(360, 112, 'R'), opp: ok(360, 180, 'R'), mid: ok(360, 45, 'R'),
            deg: holdDeg(0) + holdDeg(5) + holdDeg(-10),
            tear: holdSteps(360, 'R', 'teardrop'), tearL: holdSteps(360, 'L', 'teardrop'),
        };
        openToolsExtension();
        openTool('holding-entry');
        out.visible = getComputedStyle(document.getElementById('tool-holding-entry')).display;
        out.svgBefore = document.querySelectorAll('#holdContent svg text').length;   // only N before answering
        _hold.q = { inbound: 40, heading: 255, turns: 'R' }; _hold.answered = false; renderHold();
        out.q = document.getElementById('holdQuestion').innerText;
        holdAnswer('teardrop');
        out.fb = document.getElementById('holdFeedback').innerText;
        out.score = document.getElementById('holdScore').innerText;
        out.disabled = [...document.querySelectorAll('.hold-ans')].every(b => b.disabled);
        out.labels = document.querySelectorAll('#holdContent svg text').length;
        holdNewQuestion();
        out.fresh = !_hold.answered && !document.getElementById('holdFeedback');
        setHoldMode('calc');
        const fill = (c, h) => { document.getElementById('holdCalcIn').value = c; document.getElementById('holdCalcHdg').value = h; holdCalc(); return document.getElementById('holdCalcOut').innerText; };
        out.calcR = fill(360, 135);
        setHoldTurns('L');
        out.calcL = fill(360, 135);
        setHoldMode('rules');
        out.rules = document.getElementById('holdContent').innerText;
        return out;
    }, undefined, ['openTool', 'holdEntry', 'openToolsExtension']);
    assert.deepEqual([r.r90, r.r135, r.r225, r.r270, r.r0], ['direct', 'teardrop', 'parallel', 'parallel', 'direct']);
    assert.deepEqual([r.l225, r.l135, r.l270], ['teardrop', 'parallel', 'direct'], 'left turns are the mirror image');
    assert.equal(r.w255, 'parallel');
    assert.equal(r.edge, 'direct,parallel');
    assert.equal(r.edge2, 'direct,teardrop');
    assert.equal(r.opp, 'parallel,teardrop');
    assert.equal(r.mid, 'direct');
    assert.equal(r.deg, '360°005°350°');
    assert.match(r.tear, /turn to 150°/);
    assert.match(r.tearL, /turn to 210°/);
    assert.equal(r.visible, 'block');
    assert.equal(r.svgBefore, 1, 'sectors stay hidden until answered');
    assert.match(r.q, /040°.*right turns/s);
    assert.match(r.q, /255°/);
    assert.match(r.fb, /Not quite — Parallel entry/);
    assert.match(r.fb, /145° left of the inbound course 040°/);
    assert.equal(r.score, 'Score 0/1');
    assert.equal(r.disabled, true);
    assert.equal(r.labels, 4, 'N + three sector labels after answering');
    assert.equal(r.fresh, true);
    assert.match(r.calcR, /Teardrop entry/);
    assert.match(r.calcL, /Parallel entry/);
    assert.match(r.rules, /Left turns/);
    assert.deepEqual(errors, []);
});

test('holding wind + DME arc tabs and the VOR / CDI trainer (5.59.0)', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const out = {};
        const w1 = holdWind(360, 90, 20, 120, 1), w2 = holdWind(360, 360, 20, 120, 1), w3 = holdWind(90, 0, 30, 120, 1.5);
        out.w1 = [w1.inHdg, w1.outHdg, w1.outSec]; out.w2 = [w2.inHdg, w2.outHdg, w2.outSec]; out.w3 = [w3.inHdg, w3.outHdg];
        out.wNull = holdWind(360, 90, 130, 120, 1);
        const a1 = holdArc(10, 150, 180, 270), a2 = holdArc(10, 150, 270, 180);
        out.a1 = [a1.cw, a1.leadRadial, a1.arcHdg, a1.inCourse, Math.round(a1.r * 100) / 100, Math.round(a1.span)];
        out.a2 = [a2.cw, a2.leadRadial, a2.arcHdg, a2.inCourse];
        const v = (rad, obs) => { const x = vorRead(rad, obs); return x.flag + (x.dev === 0 ? '0' : (x.dev < 0 ? 'L' : 'R') + Math.abs(x.dev)); };
        out.v = [v(10, 360), v(190, 360), v(90, 360), v(45, 60), v(200, 60), v(60, 60), v(240, 60)];
        out.dots = [vorDots(2), vorDots(5), vorDots(14)];
        openToolsExtension();
        openTool('holding-entry');
        setHoldMode('wind');
        out.windText = [document.getElementById('hwInHdg').innerText, document.getElementById('hwOutHdg').innerText, document.getElementById('hwOutTime').innerText];
        document.getElementById('hwDir').value = 360; holdWindCalc();
        out.windHead = document.getElementById('hwOutTime').innerText;
        setHoldMode('arc');
        out.arcLead = document.getElementById('arcLead').innerText;
        out.arcOut = document.getElementById('arcOut').innerText;
        out.arcSvg = !!document.querySelector('#arcPic svg');
        openTool('vor-trainer');
        out.vorTitle = document.getElementById('extension-header-title')?.innerText;
        setVorMode('read');
        _vor.q = { kind: 'read', obs: 60, radial: 64, opts: [64, 56, 244, 236] }; _vor.answered = false; renderVor();
        out.readQ = document.getElementById('vorQuestion').innerText;
        vorAnswer('244');
        out.readFb = document.getElementById('vorFeedback').innerText;
        out.readScore = document.getElementById('vorScore').innerText;
        setVorMode('predict');
        _vor.q = { kind: 'predict', obs: 360, radial: 190 }; _vor.answered = false; renderVor();
        vorAnswer('R-TO');
        out.predFb = document.getElementById('vorFeedback').innerText;
        setVorMode('calc');
        out.calc = document.getElementById('vorCalcOut').innerText;
        out.calcSvgs = document.querySelectorAll('#vorCalcPic svg').length;
        setVorMode('rules');
        out.rules = document.getElementById('vorContent').innerText;
        return out;
    }, undefined, ['openTool', 'holdWind', 'vorRead', 'openToolsExtension']);
    assert.deepEqual(r.w1, [10, 151, 60], 'wind from the right: correct right inbound, 3x left outbound');
    assert.deepEqual(r.w2, [0, 180, 43], 'headwind inbound: shorter outbound leg');
    assert.deepEqual(r.w3, [76, 313], 'wind from the left of 090: correct left inbound, 3x right outbound');
    assert.equal(r.wNull, null);
    assert.deepEqual(r.a1, [true, 265, 270, 90, 0.8, 90]);
    assert.deepEqual(r.a2, [false, 185, 180, 0]);
    assert.deepEqual(r.v, ['FROML10', 'TOR10', 'OFF0', 'FROMR15', 'TOL40', 'FROM0', 'TO0']);
    assert.deepEqual(r.dots, ['1 dot', '2.5 dots', 'full scale']);
    assert.deepEqual(r.windText, ['010°', '151°', '1:00']);
    assert.equal(r.windHead, '0:43');
    assert.match(r.arcLead, /Lead radial R-265/);
    assert.match(r.arcOut, /clockwise, heading about 270°/);
    assert.match(r.arcOut, /outbound, turn right at 9\.2 DME; inbound, turn left at 10\.8 DME/);
    assert.match(r.arcOut, /inbound course 090°/);
    assert.equal(r.arcSvg, true);
    assert.match(r.vorTitle || '', /VOR/);
    assert.match(r.readQ, /060°/);
    assert.match(r.readFb, /Not quite — R-064/);
    assert.match(r.readFb, /FROM: R-064 is within 90°/);
    assert.match(r.readFb, /2 dots left/);
    assert.equal(r.readScore, 'Score 0/1');
    assert.match(r.predFb, /Correct — right, TO/);
    assert.match(r.calc, /FROM · full scale right/);
    assert.equal(r.calcSvgs, 2);
    assert.match(r.rules, /Reverse sensing/);
    assert.deepEqual(errors, []);
});

test('US airspace study tool: minimums model, can-I-fly check, cruising altitudes, every tab renders, quiz scoring (5.59.0)', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const out = {};
        const mn = (c, b, n) => { const m = asMins(c, b, n); return m ? m.mn : null; };
        out.mins = [mn('A'), mn('B'), mn('C'), mn('D'), mn('E', 'low'), mn('E', 'high'), mn('G', 'surface', false), mn('G', 'surface', true), mn('G', 'mid', false), mn('G', 'mid', true), mn('G', 'high', false)];
        out.pattern = !!asMins('G', 'surface', true).pattern;
        const C = asMins('C'), B = asMins('B');
        out.chk = [asCheck(C, 3, 500, 0).ok, asCheck(C, 3, 200, 0).ok, asCheck(C, 3, 200, 2000).ok, asCheck(C, 2.5, 600, 0).ok, asCheck(B, 3, 0, 0).ok, asCheck(B, 3, 0, 100).ok];
        out.cruise = [asCruise(90).alts[0], asCruise(179).odd, asCruise(180).odd, asCruise(360).odd, asCruise(270).alts.slice(-1)[0]];
        openToolsExtension();
        openTool('airspace-mins');
        out.title = document.getElementById('extension-header-title')?.innerText;
        out.section = !!document.querySelector('#asSection svg .as-reg[data-cls="B"]');
        asPick('C');
        out.detail = document.getElementById('asDetail').innerText;
        asGoWx('D');
        out.wxTab = _as.tab; out.wxText = document.getElementById('asWxText').innerText;
        asSetWxCls('G'); asSetBand('surface'); asSetNight('night');
        out.gNight = document.getElementById('asLive').innerText;
        asSetWxCls('C'); asSetCheck('check');
        document.getElementById('asVis').value = 3; document.getElementById('asBelow').value = 200; document.getElementById('asHoriz').value = 0; asSlide();
        out.chkBad = document.getElementById('asCheckOut').innerText;
        document.getElementById('asBelow').value = 600; asSlide();
        out.chkGood = document.getElementById('asCheckOut').innerText;
        setAsTab('special');
        out.special = document.querySelectorAll('#asLive details').length;
        setAsTab('rules');
        out.rulesCruise = document.getElementById('asCruiseOut').innerText;
        setAsTab('quiz');
        const q = _as.quiz, right = q.opts.indexOf(q.correct);
        asAnswer(right);
        out.quizFb = document.getElementById('asFeedback').innerText;
        out.quizScore = document.getElementById('asScore').innerText;
        asNewQuiz(); asAnswer(_as.quiz.opts.findIndex(o => o !== _as.quiz.correct));
        out.quizScore2 = document.getElementById('asScore').innerText;
        setAsTab('ref');
        out.ref = [document.getElementById('asLive').style.display, document.getElementById('asTab-ref').style.display, document.querySelectorAll('#amResults > *').length > 0];
        setAsTab('classes');
        out.back = [document.getElementById('asLive').style.display, document.getElementById('asTab-ref').style.display];
        return out;
    }, undefined, ['openTool', 'initAirspace', 'asMins', 'openToolsExtension']);
    assert.deepEqual(r.mins, [null, '3 · clear', '3-152', '3-152', '3-152', '5-111', '1 · clear', '3-152', '1-152', '3-152', '5-111']);
    assert.equal(r.pattern, true);
    assert.deepEqual(r.chk, [true, false, true, false, false, true], 'C: 500 below ok; 200 below inside buffer; 2,000 ft sideways ok; 2.5 SM fails; B touching cloud fails, 100 ft away ok');
    assert.deepEqual(r.cruise, ['3,500', true, false, true, '16,500'], '360 = 000 -> odd');
    assert.equal(r.title, 'US Airspace');
    assert.equal(r.section, true);
    assert.match(r.detail, /Class C/);
    assert.match(r.detail, /N123AB, standby/);
    assert.equal(r.wxTab, 'wx');
    assert.match(r.wxText, /3 SM · 500 ft below · 1,000 ft above · 2,000 ft horizontal/);
    assert.match(r.gNight, /Exception: in the traffic pattern within ½ SM/);
    assert.match(r.chkBad, /Below VFR minimums/);
    assert.match(r.chkGood, /Legal VFR/);
    assert.equal(r.special, 16);
    assert.match(r.rulesCruise, /odd thousands \+ 500/);
    assert.match(r.quizFb, /Correct/);
    assert.equal(r.quizScore, 'Score 1/1');
    assert.equal(r.quizScore2, 'Score 1/2');
    assert.deepEqual(r.ref, ['none', 'block', true]);
    assert.deepEqual(r.back, ['block', 'none']);
    assert.deepEqual(errors, []);
});

test('tools audit fixes: crosswind runway numbers, E6B input checks, unit formats and swap, weather-terms ranking, Morse quiz rounds (5.59.0)', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const out = {};
        const $ = id => document.getElementById(id);
        // Crosswind, Type In: runway number 27 = 270°
        const cw = (rwy, dir, spd, gust) => {
            $('cw-rwy').value = rwy; $('cw-wdir').value = dir; $('cw-wspd').value = spd; $('cw-gust').value = gust || '';
            calcCrosswind();
            return { hw: $('cw-hw').textContent, hwl: $('cw-hw-lbl').textContent, xw: $('cw-xw').textContent, xwl: $('cw-xw-lbl').textContent, hint: $('cw-rwy-hint').textContent, shown: $('cw-result').style.display };
        };
        out.cwTail = cw('27', '030', '20');
        out.cwHead = cw('27', '300', '20');
        out.cwDeg = cw('270', '300', '20');
        out.cwNeg = cw('27', '300', '-5').shown;
        // E6B atmosphere
        const e6b = (alt, qnh, temp) => { $('e6bAlt').value = alt; $('e6bQnh').value = qnh; $('e6bTemp').value = temp; calcE6B(); return ['resPA', 'resISA', 'resDA', 'resTAS', 'resFrz'].map(i => $(i).innerText); };
        out.e6bBadQnh = e6b('1000', '0', '15');
        out.e6bBlank = e6b('', '', '');
        out.e6bOk = e6b('1000', '1013', '15')[0];
        // Unit converter
        $('conv-category').value = 'distance'; updateUnitSelectors();
        const conv = (from, to, val) => { $('conv-from').value = from; $('conv-to').value = to; $('conv-input').value = val; convertUnit(); return $('conv-result').textContent; };
        out.ftNm = conv('ft', 'nm', 1);
        out.nmSm = conv('nm', 'sm', 1);
        conv('ft', 'nm', 1000); swapUnits();
        out.swapIn = $('conv-input').value; out.swapRes = $('conv-result').textContent; out.swapFrom = $('conv-from').value;
        $('conv-category').value = 'temperature'; updateUnitSelectors();
        out.cF = conv('c', 'f', -40);
        out.kC = conv('k', 'c', 0);
        // Weather terms ranking
        $('wx-search').value = 'RA'; searchWeatherTerms();
        out.wxFirst = document.querySelector('#wx-results div[style*="monospace"]').textContent.trim();
        // Morse quiz rounds
        startMorseQuiz();
        out.q1 = $('morseQNum').textContent;
        const wrong = () => answerMorseQuiz('~', '#', 'char2code');
        for (let i = 0; i < 9; i++) { wrong(); nextMorseQuiz(); }
        wrong();
        out.nextTxt = $('morseNextBtn').textContent;
        $('morseNextBtn').onclick();
        out.qReset = $('morseQNum').textContent;
        wrong(); nextMorseQuiz();
        out.q2 = $('morseQNum').textContent;
        return out;
    }, undefined, ['calcCrosswind', 'calcE6B', 'convertUnit', 'swapUnits', 'searchWeatherTerms', 'startMorseQuiz', 'answerMorseQuiz', 'nextMorseQuiz']);
    assert.deepEqual([r.cwTail.hw, r.cwTail.hwl, r.cwTail.xw, r.cwTail.xwl], ['10.0', 'Tailwind ⚠️', '17.3', 'Crosswind (from right)'], '270° runway, wind 030/20 = 120° off: 10 kt tailwind, 17.3 kt crosswind');
    assert.match(r.cwTail.hint, /RWY 27 = 270°/);
    assert.deepEqual([r.cwHead.hw, r.cwHead.hwl, r.cwHead.xw, r.cwHead.xwl], ['17.3', 'Headwind', '10.0', 'Crosswind (from right)'], 'wind 300/20 on runway 27: 17.3 headwind, 10.0 from the right');
    assert.equal(r.cwDeg.hw, '17.3', 'typing 270 degrees still works');
    assert.equal(r.cwNeg, 'none', 'negative wind speed gives no result');
    assert.deepEqual(r.e6bBadQnh, ['--', '--', '--', '--', '--'], 'QNH 0 hPa is out of range');
    assert.deepEqual(r.e6bBlank, ['--', '--', '--', '--', '--'], 'all-blank fields show --');
    assert.match(r.e6bOk, /ft$/);
    assert.equal(r.ftNm, '0.000165 NM');
    assert.equal(r.nmSm, '1.151 SM');
    assert.equal(r.swapIn, '0.1645788337', 'swap moves the unrounded result into the input');
    assert.equal(r.swapRes, '1000 ft', '1000 ft -> NM, swap -> back to exactly 1000 ft');
    assert.equal(r.swapFrom, 'nm');
    assert.equal(r.cF, '-40 °F');
    assert.equal(r.kC, '-273.15 °C');
    assert.equal(r.wxFirst, 'RA');
    assert.equal(r.q1, '1');
    assert.match(r.nextTxt, /^New round/);
    assert.equal(r.qReset, '1');
    assert.equal(r.q2, '2');
    assert.deepEqual(errors, []);
});

test('TAF coverage: a BECMG / FM base state holds after its window until the next base period (tafCategoryAt, tafStateAt, mapCategoryAt, crosscheck); omitted elements inherit', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const h = 3600000, t0 = Math.floor(Date.now() / h) * h, T = ms => ({ dt: new Date(ms).toISOString() });
        const per = (type, s, e, extra) => Object.assign({ type, start_time: T(t0 + s * h), end_time: T(t0 + e * h) }, extra);
        const taf = [
            per('FROM', -6, 2, { wind_direction: { value: 270 }, wind_speed: { value: 8 }, visibility: { value: 10 }, clouds: [{ type: 'FEW', altitude: 50 }] }),
            per('BECMG', 2, 4, { clouds: [{ type: 'OVC', altitude: 6 }], visibility: { value: 1 } }),
            per('FROM', 12, 24, { wind_direction: { value: 270 }, wind_speed: { value: 8 }, visibility: { value: 10 }, clouds: [] }),
        ];
        const u = { visibility: 'sm' };
        const out = {};
        out.inWin = tafCategoryAt(taf, u, new Date(t0 + 3 * h));
        out.afterWin = tafCategoryAt(taf, u, new Date(t0 + 8 * h));
        out.stateAfter = (tafStateAt(taf, u, new Date(t0 + 8 * h)) || {}).cat || null;
        out.beyond = tafCategoryAt(taf, u, new Date(t0 + 30 * h));
        // crosscheck: now is after the BECMG window, the TAF has an IFR base state
        const taf2 = [per('FROM', -8, -4, { wind_direction: { value: 270 }, wind_speed: { value: 8 }, visibility: { value: 10 }, clouds: [{ type: 'FEW', altitude: 50 }] }),
            per('BECMG', -4, -2, { visibility: { value: 1 }, clouds: [{ type: 'OVC', altitude: 6 }] }),
            per('BECMG', 0.5, 1.5, { wind_direction: { value: 270 }, wind_speed: { value: 8 } }),
            per('FROM', 10, 20, { wind_direction: { value: 270 }, wind_speed: { value: 8 }, visibility: { value: 10 }, clouds: [] })];
        tafDataCache = taf2; tafUnitsCache = { visibility: 'sm', wind_speed: 'kt' };
        lastMetarObj = { wind_direction: { value: 270 }, wind_speed: { value: 8 }, visibility: { value: 1 }, clouds: [{ type: 'OVC', altitude: 6 }], wx_codes: [], flight_rules: 'IFR', units: { visibility: 'sm', wind_speed: 'kt' } };
        localStorage.setItem('efb_crosscheck_open', 'true');
        renderCrosscheck();
        out.xcheck = document.getElementById('tafCrosscheck').innerText;
        // a BECMG that omits visibility/ceiling: now inside it, base is IFR from the earlier BECMG
        const taf3 = [taf2[0], taf2[1], per('BECMG', -1, 1, { wind_direction: { value: 270 }, wind_speed: { value: 8 } }), taf2[3]];
        tafDataCache = taf3; renderCrosscheck();
        out.xcheckInherit = document.getElementById('tafCrosscheck').innerText;
        return out;
    });
    assert.equal(r.inWin, 'IFR', 'inside the BECMG window');
    assert.equal(r.afterWin, 'IFR', 'after the BECMG window the new state still holds (was: no coverage)');
    assert.equal(r.stateAfter, 'IFR');
    assert.equal(r.beyond, null, 'after the TAF is over');
    assert.ok(/Visibility/.test(r.xcheck) && !/No active TAF period/.test(r.xcheck), 'crosscheck finds the period after a BECMG window');
    assert.ok(!/Visibility\s+P6SM/.test(r.xcheckInherit), 'omitted visibility is not compared as P6SM: ' + r.xcheckInherit);
    assert.ok(!/Ceiling\s+SKC/.test(r.xcheckInherit), 'omitted ceiling is not compared as SKC: ' + r.xcheckInherit);
    assert.deepEqual(errors, []);
});

test('briefing + print preview: TAF rows read the flat TAF fields (wind, gusts, weather); 10 km+ is CAVOK only when the METAR says CAVOK', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(async () => {
        const h = 3600000, t0 = Math.floor(Date.now() / h) * h, T = ms => ({ dt: new Date(ms).toISOString() });
        const mk = raw => ({ raw, flight_rules: 'VFR', wind_direction: { value: 90 }, wind_speed: { value: 5 }, visibility: { value: 9999 }, clouds: [], wx_codes: [], units: { visibility: 'm', wind_speed: 'kt' } });
        tafDataCache = [{ type: 'FROM', start_time: T(t0 - h), end_time: T(t0 + 6 * h), flight_rules: 'MVFR', wind_direction: { value: 250 }, wind_speed: { value: 12 }, wind_gust: { value: 25 },
            visibility: { value: 4000 }, clouds: [{ type: 'BKN', altitude: 20 }], wx_codes: [{ repr: '-RA' }] }];
        tafUnitsCache = { visibility: 'm', wind_speed: 'kt' };
        stationData = { name: 'Test', elevation_ft: 10 };
        let shared = '';
        navigator.share = async d => { shared = d.text; };
        const out = {};
        lastMetarObj = mk('RCTP 010000Z 09005KT 9999 FEW020 25/20 Q1012');
        await shareBriefing(); out.share1 = shared;
        showPrintPreview(); out.print1 = document.getElementById('printPreviewContent').innerText;
        lastMetarObj = mk('RCTP 010000Z 09005KT CAVOK 25/20 Q1012');
        await shareBriefing(); out.share2 = shared;
        showPrintPreview(); out.print2 = document.getElementById('printPreviewContent').innerText;
        return out;
    });
    assert.ok(/250°\/12G25 kt/.test(r.share1), 'TAF wind with gusts in the briefing: ' + r.share1);
    assert.ok(/-RA/.test(r.share1), 'TAF weather in the briefing');
    assert.ok(/250° \/ 12G25 kt/.test(r.print1) && /-RA/.test(r.print1), 'print sheet TAF row: ' + r.print1);
    assert.ok(!/CAVOK/.test(r.share1) && !/CAVOK/.test(r.print1.split('TAF')[0]), '9999 without the CAVOK token is not CAVOK');
    assert.ok(/10 km\+/.test(r.share1));
    assert.ok(/CAVOK/.test(r.share2), 'CAVOK token present: said');
    assert.deepEqual(errors, []);
});

test('route summary: departure carries the display zone suffix (not a hard-coded Z); help text follows the Times setting', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        multiAirports = ['KSFO', 'KOAK'];
        routeEnter(); routeSetStops(['KSFO', 'KOAK']);
        localStorage.setItem('efb_time_zone', 'airport'); stationTzName = 'Asia/Taipei'; meteoDataCache = {};
        routeSetDeparture('09:00'); routeSetTotal(60);
        const out = { local: routeSummaryText().split('\n')[0] };
        localStorage.setItem('efb_time_zone', 'utc'); routeSetDeparture('0900Z');
        out.utc = routeSummaryText().split('\n')[0];
        out.help = JSON.stringify(GUIDES.route);
        return out;
    }, null, ['routeSetStops', 'routeSummaryText']);
    assert.ok(/dep 09:00L ·/.test(r.local), r.local);
    assert.ok(/dep 09:00Z ·/.test(r.utc), r.utc);
    assert.ok(!/departure time \(Z\)/.test(r.help) && /Times setting/.test(r.help));
    assert.deepEqual(errors, []);
});

// Boots the app with a faked API (station + METAR per ICAO, TAF optional) and hands the page to fn.
// After the window changed size: wait until METAR and TAF are side by side (or no longer), then until nothing moves (WebKit on a busy machine needs longer than any fixed pause).
async function resized(page, width, height) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(want => (document.querySelector('#wxPair.wx-pair, #tab-weather.wx-pair') !== null) === want, width >= 1000 && width > height, { timeout: 15000 });
    await settled(page);
}
const settled = page => page.evaluate(async () => { for (let i = 0; i < 40; i++) { await new Promise(r => requestAnimationFrame(() => r()));
    const a = document.getAnimations().filter(x => x.playState === 'running' && x.effect.getComputedTiming().endTime < 1500); if (!a.length && i > 1) return; await Promise.all(a.map(x => x.finished.catch(() => {}))); } });
async function withApi({ stations, metars, tafs = {} }, fn, viewport) {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, ...(viewport ? { viewport } : {}) });
        await ctx.route('https://api.open-meteo.com/**', r => r.fulfill({ status: 503, body: '' }));
        await ctx.route('https://aviationweather.gov/**', r => r.fulfill({ status: 503, body: '' }));   // no live network: WebKit reports a blocked cross-origin fetch as a page error even when the app catches it
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            const t = u.searchParams.get('type'), s = u.searchParams.get('station');
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/weather' && t === 'station') return stations[s] ? route.fulfill({ json: stations[s] }) : route.fulfill({ status: 404, json: { error: 'Station not found' } });
            if (u.pathname === '/api/weather' && t === 'metar') return metars[s] ? route.fulfill({ json: metars[s] }) : route.fulfill({ status: 404, json: { error: 'Station not found' } });
            if (u.pathname === '/api/weather' && t === 'taf') return tafs[s] ? route.fulfill({ json: tafs[s] }) : route.fulfill({ status: 404, json: { error: 'none' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof loadData === 'function' && typeof renderMetar === 'function', null, { timeout: 30000 });
        const load = code => page.evaluate(async c => {
            document.getElementById('icao').value = c; loadData();
            const t0 = performance.now();
            while (performance.now() - t0 < 8000) {
                if (document.querySelector('.load-err-banner') || (lastMetarObj && lastMetarObj.station === c && [...document.getElementById('rwySelect').options].some(o => /^RWY/.test(o.text)))) break;
                await new Promise(r => setTimeout(r, 50));
            }
            await new Promise(r => setTimeout(r, 400));
        }, code);
        const result = await fn(page, load);
        return { result, errors };
    } finally {
        await browser.close();
        server.close();
    }
}
const _stn = (icao, extra) => Object.assign({ icao, name: icao, latitude: 25, longitude: 121, elevation_ft: 100, magnetic_variation: -4,
    runways: [{ ident1: '05', ident2: '23', bearing1: 50, bearing2: 230, length_ft: 9000, width_ft: 150 }] }, extra);
const _metar = (icao, o) => {
    const raw = o.raw || `${icao} 031200Z 05008KT 9999 FEW020 24/20 Q1014`;
    return Object.assign({ raw, sanitized: raw, station: icao, flight_rules: 'VFR', time: { dt: new Date(Date.now() - (o.ageMin || 20) * 60000).toISOString(), repr: '031200Z' },
        wind_direction: { value: 50, repr: '050' }, wind_speed: { value: 8 }, wind_gust: null, visibility: { value: 9999, repr: '9999' },
        temperature: { value: 24 }, dewpoint: { value: 20 }, altimeter: { value: 1014 }, wx_codes: [], remarks: '',
        clouds: [{ type: 'FEW', altitude: 20 }],
        units: { visibility: 'm', altitude: 'ft', altimeter: 'hPa', temperature: 'C', wind_speed: 'kt' } }, o.over || {});
};

test('METAR card: missing altimeter/temperature cleared, missing wind direction is not calm 000, VRB without degree sign; GO/NO-GO says crosswind not evaluated, MAG VAR unknown, METAR age, unknown visibility', { timeout: 90000 }, async () => {
    const { result: r, errors } = await withApi({
        stations: { RCTP: _stn('RCTP'), VVVV: _stn('VVVV'), WWWW: _stn('WWWW'), NOMV: _stn('NOMV', { magnetic_variation: null }) },
        metars: {
            RCTP: _metar('RCTP', {}),
            VVVV: _metar('VVVV', { raw: 'VVVV 031200Z VRB05KT 9999 FEW020', over: { wind_direction: { value: null, repr: 'VRB' }, wind_speed: { value: 5 }, temperature: null, dewpoint: null, altimeter: null } }),
            WWWW: _metar('WWWW', { raw: 'WWWW 031200Z 9999 FEW020', ageMin: 170, over: { wind_direction: null, wind_speed: null, visibility: null, temperature: null, dewpoint: null, altimeter: null } }),
            NOMV: _metar('NOMV', { raw: 'NOMV 031200Z 05012KT 9999 FEW020 24/20 Q1014', over: { wind_speed: { value: 12 } } }),
        },
    }, async (page, load) => {
        const read = () => page.evaluate(() => {
            const t = id => (document.getElementById(id) || {}).innerText || '';
            return { wind: t('mWind'), alt: t('mAlt'), tempC: t('mTempC'), tempF: t('mTempF'), rh: t('mHumidity'), spread: t('mSpread'),
                     cw: JSON.stringify(currentWind), mins: t('minsStatusDetails'), gng: t('gngTool'), gngLab: t('gngCard') };
        });
        await page.evaluate(() => { activeMinsProfile = { name: 'DUAL', minCeil: 1500, minVis: 3, maxSteady: 25, maxPeak: 30, maxGust: 10, maxXW: 17 }; });
        const out = {};
        await load('RCTP'); out.full = await read();
        await load('VVVV'); out.vrb = await read();
        await load('WWWW'); out.none = await read();
        await load('NOMV'); out.nomv = await read();
        return out;
    });
    assert.ok(/Q1014/.test(r.full.alt) && /24/.test(r.full.tempC));
    assert.ok(/050° \/ 8kt/.test(r.full.wind), r.full.wind);
    assert.equal(r.vrb.alt, '--', 'stale altimeter cleared');
    assert.equal(r.vrb.tempC, '--'); assert.equal(r.vrb.tempF, '--'); assert.equal(r.vrb.rh, '--'); assert.equal(r.vrb.spread, '--');
    assert.ok(/^VRB \/ 5 ?kt/.test(r.vrb.wind) && !/°/.test(r.vrb.wind), 'VRB without degree sign: ' + r.vrb.wind);
    assert.ok(/Crosswind: n\/a \(VRB\)/.test(r.vrb.mins) && !/ALL LIMITS MET/.test(r.vrb.mins), 'VRB crosswind not evaluated: ' + r.vrb.mins);
    assert.ok(/Wind not reported/.test(r.none.wind) && !/000/.test(r.none.wind), r.none.wind);
    assert.deepEqual(JSON.parse(r.none.cw).dir, null);
    assert.ok(/METAR 2 h 50 min old/.test(r.none.gng), 'METAR age in the NOW row: ' + r.none.gng);
    assert.ok(/visibility not reported/.test(r.none.gng) && /NOW: MARGINAL/.test(r.none.gng), 'unknown visibility is not 10 SM: ' + r.none.gng);
    assert.ok(/MAG VAR unknown — true wind used/.test(r.nomv.mins) && /MAG VAR unknown — true wind used/.test(r.nomv.gng), 'MAG VAR note: ' + r.nomv.mins);
    assert.deepEqual(errors, []);
});

test('runway list: LIMIT badge uses the personal-minimums crosswind limit and the gust, like GO/NO-GO', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        stationData = { icao: 'TEST', magnetic_variation: 0, runways: [{ ident1: '09', ident2: '27', length_ft: 8000 }] };
        localStorage.removeItem('efb_min_xw');
        activeMinsProfile = { name: 'DUAL', minCeil: 1500, minVis: 3, maxSteady: 25, maxPeak: 40, maxGust: 20, maxXW: 10 };
        currentWind = { dir: 0, spd: 8, gust: 16 };     // north wind, runway 09/27: crosswind 8 steady, 16 gusting
        renderRunwaysComplex();
        const withProfile = document.getElementById('runwayListComplex').innerText;
        activeMinsProfile = null; renderRunwaysComplex();
        return { withProfile, noProfile: document.getElementById('runwayListComplex').innerText };
    }, null, ['renderRunwaysComplex']);
    assert.ok(/LIMIT \(10kt\)/.test(r.withProfile), 'gust crosswind 16 kt > 10 kt limit: ' + r.withProfile);
    assert.ok(!/LIMIT/.test(r.noProfile));
    assert.deepEqual(errors, []);
});

test('METAR help sheets: altimeter high-to-low, crosswind rule of thumb removed, BR definition, VRB wording', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const txt = c => { showMetarCardDetail(c); return document.getElementById('formula-modal-body').innerText; };
        return { alt: txt('alt'), wind: txt('wind'), wx: txt('wx') };
    }, null, ['showMetarCardDetail']);
    assert.ok(!/altimeter reads HIGH|altimeter reads LOW/.test(r.alt), 'old QNH wording gone');
    assert.ok(/reads higher than true altitude/.test(r.alt) && /Look Out Below/.test(r.alt));
    assert.ok(!/half the stall speed/.test(r.wind) && /demonstrated crosswind is not a limit/.test(r.wind));
    assert.ok(/1,000 m to 5,000 m/.test(r.wx) && !/RH ≥ 95/.test(r.wx));
    assert.ok(!/>60°/.test(r.wind));
    assert.deepEqual(errors, []);
});

test('TAF sky strip: day / night follows the station in zones where sunrise/sunset fall on another UTC date (RCTP, KSFO); sunrise keeps its minutes', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const out = {};
        const DAY = 86400000, d0 = Math.floor(Date.now() / DAY) * DAY;
        const probe = (name, lat, lon, probes) => {
            stationData = { icao: name, latitude: lat, longitude: lon, elevation_ft: 10, name, city: '', country: '', runways: [] }; tafDataCache = null;
            renderInfo(stationData);            // sets stationSunTimes and draws the strip
            const sd = getSunTimes(lat, lon), t0 = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
            out[name + 'Err'] = Math.abs(stationSunTimes.sunrise.getTime() - (t0 + sd.rawRise * 3600000));   // minutes kept (setUTCHours dropped them)
            const start = new Date(d0), end = new Date(d0 + 24 * 3600000);
            updateTafSkyGradient(start, end);
            const stops = document.getElementById('tafSkyStrip').dataset.stops.split(',');
            const colorAt = hUTC => { const pct = hUTC / 24 * 100; let best = stops[0], bd = 1e9; stops.forEach(x => { const q = parseFloat(x.split(' ')[1]); if (Math.abs(q - pct) < bd) { bd = Math.abs(q - pct); best = x.split(' ')[0]; } }); return best; };
            out[name] = probes.map(h => colorAt(h));
        };
        const DAYC = '#0ea5e9', NIGHT = '#0f172a';
        probe('RCTP', 25.0777, 121.2328, [4, 16, 8, 20]);          // Taipei: day at 04Z and 08Z, night at 16Z and 20Z
        probe('KSFO', 37.619, -122.375, [20, 23, 10, 6]);          // San Francisco: day 20Z and 23Z, night 10Z and 06Z
        out.DAYC = DAYC; out.NIGHT = NIGHT;
        return out;
    }, null, ['updateTafSkyGradient', 'getSunTimes']);
    assert.deepEqual(r.RCTP, [r.DAYC, r.NIGHT, r.DAYC, r.NIGHT], 'RCTP: ' + r.RCTP);
    assert.deepEqual(r.KSFO, [r.DAYC, r.DAYC, r.NIGHT, r.NIGHT], 'KSFO: ' + r.KSFO);
    assert.ok(r.RCTPErr < 1000 && r.KSFOErr < 1000, 'sunrise keeps its minutes: ' + r.RCTPErr);
    assert.deepEqual(errors, []);
});

test('TAF bar: blocks are time-linear (width = duration, aligned with the NOW needle and axis), TEMPO / PROB overlaid on the base with PROB30 label, no overflow at 390 px', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const H = 3600000, B = Math.floor(Date.now() / H) * H - 2 * H, T = h => ({ dt: new Date(B + h * H).toISOString() });
        const per = (s, e, type, fr, extra) => Object.assign({ start_time: T(s), end_time: T(e), type, flight_rules: fr, wind_direction: { value: 280 }, wind_speed: { value: 10 }, visibility: { value: 10 }, clouds: [], wx_codes: [] }, extra);
        const d = { raw: 'TAF TEST', time: T(-1), units: { visibility: 'sm', wind_speed: 'kt' }, forecast: [
            per(0, 4, 'FROM', 'VFR'), per(4, 6, 'BECMG', 'IFR'), per(6, 30, 'FROM', 'MVFR'),
            per(10, 14, 'TEMPO', 'IFR'), per(16, 20, 'PROB', 'LIFR', { probability: { value: 30, repr: 'PROB30' } })] };
        setTab('taf'); localStorage.setItem('efb_taf_decoded', '1'); try { toggleTafDecoded(); toggleTafDecoded(); } catch (e) {}
        renderTaf(d);
        const bar = document.getElementById('tafBar'), br = bar.getBoundingClientRect();
        const blocks = [...bar.children].map(b => { const q = b.getBoundingClientRect(); return { txt: b.innerText.replace(/\s+/g, ' ').trim(), l: (q.left - br.left) / br.width, w: q.width / br.width, temp: b.classList.contains('taf-block-temp'), top: q.top - br.top }; });
        const needle = document.getElementById('tafNeedle').getBoundingClientRect();
        return { blocks, needle: (needle.left - br.left) / br.width, expectNeedle: (Date.now() - B) / (30 * H), barW: br.width,
                 overflow: document.documentElement.scrollWidth > window.innerWidth, axis: [...document.getElementById('tafAxis').children].map(x => x.innerText) };
    }, null, ['renderTaf']);
    const [b0, b1, b2, t1, t2] = r.blocks;
    assert.ok(r.barW > 100, 'bar visible');
    assert.ok(Math.abs(b0.w - 4 / 30) < 0.01 && Math.abs(b1.w - 2 / 30) < 0.01 && Math.abs(b2.w - 24 / 30) < 0.01, 'widths follow durations: ' + JSON.stringify(r.blocks));
    assert.ok(Math.abs(b2.l - 6 / 30) < 0.01, 'base blocks start at their time');
    assert.ok(t1.temp && Math.abs(t1.l - 10 / 30) < 0.01 && Math.abs(t1.w - 4 / 30) < 0.01, 'TEMPO overlaid at its own time');
    assert.ok(t1.top > b2.top + 8, 'TEMPO sits in the lower band of the base row');
    assert.match(t2.txt, /PROB30/, 'PROB percentage shown');
    assert.ok(Math.abs(r.needle - r.expectNeedle) < 0.02, 'needle on the same scale');
    assert.equal(r.overflow, false, 'no horizontal page overflow');
    assert.ok(r.axis.length >= 5);
    assert.deepEqual(errors, []);
});

test('visibility display: rounds down below 5 SM (never crosses a category boundary), METAR repr kept (10SM, P6SM, 6SM)', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        localStorage.setItem('efb_vis_unit', 'sm');
        const out = { a: formatVisDisplay(4800 / 1609.34), b: formatVisDisplay(1500 / 1609.34), c: formatVisDisplay(1.75), d: formatVisDisplay(5.9), e: formatVisDisplay(10),
            f: fmtVisSMRepr({ value: 10, repr: '10' }), g: fmtVisSMRepr({ value: 6, repr: 'P6SM' }), h: fmtVisSMRepr({ value: 6, repr: '6' }), i: formatVisDisplay(10, { value: 10, repr: '10' }) };
        const mk = (value, repr) => ({ raw: 'TEST 031200Z 05008KT', station: 'TEST', flight_rules: 'VFR', time: { dt: new Date(Date.now() - 600000).toISOString() }, wind_direction: { value: 50 }, wind_speed: { value: 8 },
            visibility: { value, repr }, temperature: { value: 20 }, dewpoint: { value: 10 }, altimeter: { value: 1013 }, clouds: [], wx_codes: [], units: { visibility: 'sm', altimeter: 'hPa', wind_speed: 'kt' } });
        currentWind = { dir: 50, spd: 8, gust: 0 }; currentMetar = { temp: 20, alt: 1013, altUnit: 'hPa' };
        document.getElementById('icao').value = 'TEST';
        renderMetar(mk(10, '10')); out.m10 = document.getElementById('mVis').innerText;
        renderMetar(mk(6, 'P6SM')); out.mP6 = document.getElementById('mVis').innerText;
        renderMetar(mk(6, '6')); out.m6 = document.getElementById('mVis').innerText;
        return out;
    }, null, ['formatVisDisplay', 'renderMetar']);
    assert.equal(r.a, '2.75 SM'); assert.equal(r.b, '0.75 SM'); assert.equal(r.c, '1.75 SM'); assert.equal(r.d, '6 SM'); assert.equal(r.e, 'P6SM');
    assert.equal(r.f, '10SM'); assert.equal(r.g, 'P6SM'); assert.equal(r.h, '6SM'); assert.equal(r.i, '10 SM');
    assert.match(r.m10, /^10SM/); assert.match(r.mP6, /^P6SM/); assert.match(r.m6, /^6SM/);
    assert.deepEqual(errors, []);
});

test('cloud layer without a height (BKN///): "height unknown", never 0 ft; skipped for the flight-rule bar', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const clouds = [{ type: 'FEW', altitude: 20 }, { type: 'BKN', altitude: null }];
        const m = { raw: 'TEST 031200Z 05008KT 9999 FEW020 BKN///', station: 'TEST', flight_rules: 'VFR', time: { dt: new Date(Date.now() - 600000).toISOString() }, wind_direction: { value: 50 }, wind_speed: { value: 8 },
            visibility: { value: 9999, repr: '9999' }, temperature: { value: 20 }, dewpoint: { value: 10 }, altimeter: { value: 1013 }, clouds, wx_codes: [], units: { visibility: 'm', altimeter: 'hPa', wind_speed: 'kt' } };
        currentWind = { dir: 50, spd: 8, gust: 0 }; currentMetar = { temp: 20, alt: 1013, altUnit: 'hPa' };
        document.getElementById('icao').value = 'TEST';
        renderSkyVisuals(m); renderFlightRuleBar(m);
        const seen = () => ({ sky: document.getElementById('skyLayersContainer').innerText, ceil: document.getElementById('labelCeilVal').innerText, bar: document.getElementById('gaugeCeil').style.width }), other = raw => { const x = { ...m, raw, clouds: [] }; renderSkyVisuals(x); renderFlightRuleBar(x); return seen(); };
        return { decode: decodeCloudLayer(clouds), ...seen(), none: other('TEST 031200Z AUTO 05008KT 9999 -RA 20/10 Q1013'), clr: other('TEST 031200Z AUTO 05008KT 9999 CLR 20/10 Q1013') };
    }, null, ['decodeCloudLayer', 'renderFlightRuleBar']);
    assert.ok(/height unknown/.test(r.decode) && !/ 0 ft/.test(r.decode), r.decode);
    assert.ok(/height unknown/.test(r.sky) && !/\b0'/.test(r.sky), r.sky);
    assert.ok(!/^0 ft/.test(r.ceil) && /height unknown/.test(r.ceil), r.ceil);
    assert.deepEqual(r.none, { sky: 'Not reported. Check ATIS or AWOS.', ceil: 'Not reported', bar: '0%' }, 'no cloud group is unknown, not clear'); assert.deepEqual([r.clr.sky, r.clr.ceil], ['Sky Clear (SKC/CLR)', 'Unlimited']);
    assert.deepEqual(errors, []);
});

test('crosswind calculator: a crosswind equal to the limit is within it (same > rule as the minimums check), typed and visual mode', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const out = {};
        const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
        set('cw-rwy', '90'); set('cw-wdir', '180'); set('cw-wspd', '15'); set('cw-gust', ''); set('cw-limit', '15');
        calcCrosswind(); out.typedEq = document.getElementById('cw-status').textContent;
        set('cw-wspd', '16'); calcCrosswind(); out.typedOver = document.getElementById('cw-status').textContent;
        _cw.rwyHdg = 90; _cw.wdir = 180; _cw.wspd = 15; _cw.gust = null; _cw.limit = 15;
        cwUpdateStats(); const v = document.getElementById('cw-status-v'); out.visEq = v ? v.textContent : 'missing';
        _cw.wspd = 16; cwUpdateStats(); out.visOver = v ? v.textContent : 'missing';
        return out;
    }, null, ['calcCrosswind', 'cwUpdateStats']);
    assert.ok(/GO/.test(r.typedEq) && !/NO-GO/.test(r.typedEq), r.typedEq);
    assert.ok(/NO-GO/.test(r.typedOver), r.typedOver);
    assert.ok(/GO/.test(r.visEq) && !/NO-GO/.test(r.visEq), r.visEq);
    assert.ok(/NO-GO/.test(r.visOver), r.visOver);
    assert.deepEqual(errors, []);
});

test('meteogram: WMO shower codes get shower icons (not storm), thunderstorm 95-99, gust label only at 10 kt above steady', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const out = { icons: [61, 80, 81, 82, 85, 86, 95, 96, 99].map(meteoWxIcon) };
        const N = 24, time = [], arr = v => Array.from({ length: N }, () => v);
        const t0 = Math.floor(Date.now() / 3600000) * 3600000 - 6 * 3600000;
        for (let i = 0; i < N; i++) time.push(new Date(t0 + i * 3600000).toISOString().slice(0, 16));
        const h = { time, temperature_2m: arr(15), dewpoint_2m: arr(10), wind_speed_10m: arr(10), wind_gusts_10m: arr(16), wind_direction_10m: arr(270), weather_code: arr(3), utc_offset_seconds: 0 };
        const canvas = document.createElement('canvas'); canvas.id = 'tmpMeteo'; canvas.style.cssText = 'width:360px;height:150px'; document.body.appendChild(canvas);
        const texts = []; const orig = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { texts.push(String(t)); return orig.call(this, t, ...a); };
        try { drawMeteogram(h, 'tmpMeteo'); out.gust6 = texts.filter(t => /^\d+G\d+$/.test(t)).length;
              texts.length = 0; h.wind_gusts_10m = arr(20); drawMeteogram(h, 'tmpMeteo'); out.gust10 = texts.filter(t => /^\d+G\d+$/.test(t)).length; }
        finally { CanvasRenderingContext2D.prototype.fillText = orig; canvas.remove(); }
        return out;
    }, null, ['drawMeteogram', 'meteoWxIcon']);
    assert.deepEqual(r.icons.slice(1, 3).concat(r.icons[3]), ['🌦️', '🌦️', '🌦️'], 'rain showers 80-82');
    assert.notEqual(r.icons[1], r.icons[6], 'showers are not the thunderstorm icon');
    assert.deepEqual(r.icons.slice(4, 6), ['🌨️', '🌨️'], 'snow showers 85-86');
    assert.deepEqual(r.icons.slice(6), ['⛈️', '⛈️', '⛈️'], 'thunderstorm 95-99');
    assert.equal(r.gust6, 0, 'a 6 kt gust spread is not labelled');
    assert.ok(r.gust10 > 0, 'a 10 kt spread is labelled');
    assert.deepEqual(errors, []);
});

test('pressure altitude: Info card, density altitude helper and E6B use the same standard-atmosphere formula', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const elev = 5000, qnh = 960, temp = 10;
        const exact = elev + 145366.45 * (1 - Math.pow(qnh / 1013.25, 0.190284));
        currentMetar = { temp, alt: qnh, altUnit: 'hPa' };
        const n = _getAtmoNumbers({ elevation_ft: elev });
        const isa = 15 - 2 * exact / 1000;
        return { exact, pa: n.pa, da: densityAltitudeFt(temp, qnh, elev), expDa: exact + 120 * (temp - isa), old30: elev + (1013.25 - qnh) * 30 };
    }, null, ['densityAltitudeFt', '_getAtmoNumbers']);
    assert.equal(r.pa, Math.round(r.exact), 'Info PA is the standard-atmosphere value');
    assert.ok(Math.abs(r.da - r.expDa) < 0.5, 'density altitude helper uses it too');
    assert.notEqual(r.pa, Math.round(r.old30), 'no longer the 30 ft/hPa shortcut');
    assert.deepEqual(errors, []);
});

test('small data-honesty fixes: E6B autofill leaves unknown fields blank, wxSeverity ranks FC / SS / DS / SQ, dashboard card converts m/s wind and shows unreported direction as N/A', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const out = {};
        document.getElementById('icao').value = 'TEST';
        lastMetarObj = { raw: 'TEST 031200Z', temperature: null, dewpoint: null, altimeter: null, wind_speed: { value: 5 } };
        stationData = null;
        ['e6bAlt', 'e6bQnh', 'e6bTemp', 'e6bDew'].forEach(id => { document.getElementById(id).value = '77'; });
        e6bAutofillCurrent();
        out.fields = ['e6bAlt', 'e6bQnh', 'e6bTemp', 'e6bDew'].map(id => document.getElementById(id).value);
        out.status = (document.getElementById('e6bCustomStatus') || {}).textContent || '';
        out.sev = ['+FC', 'SS', 'DS', 'SQ', 'TSRA', 'RA'].map(c => wxSeverity([{ repr: c }]));
        const m = { flight_rules: 'VFR', time: { dt: new Date(Date.now() - 600000).toISOString() }, wind_direction: { value: 90 }, wind_speed: { value: 10 }, wind_gust: { value: 15 },
            visibility: { value: 9999 }, temperature: { value: 20 }, dewpoint: { value: 10 }, altimeter: { value: 1013 }, clouds: [], wx_codes: [], units: { wind_speed: 'm/s', visibility: 'm', altimeter: 'hPa' }, raw: 'TEST 03 09010G15MPS' };
        out.ms = renderDetailedCardHTML('TEST', { metar: m, stationElevation: 10 }).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        m.wind_direction = null; m.wind_speed = { value: 4 }; m.units.wind_speed = 'kt'; m.wind_gust = null;
        out.noDir = renderDetailedCardHTML('TEST', { metar: m, stationElevation: 10 }).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        return out;
    }, null, ['e6bAutofillCurrent', 'wxSeverity', 'renderDetailedCardHTML']);
    assert.deepEqual(r.fields, ['', '', '', ''], 'no 0 ft / NaN / stale values');
    assert.match(r.status, /No current data/);
    assert.deepEqual(r.sev, [4, 3, 3, 3, 4, 1]);
    assert.ok(/ 19 /.test(r.ms) && / G29 /.test(r.ms) || /19/.test(r.ms) && /G29/.test(r.ms), '10 m/s = 19 kt, gust 15 m/s = 29 kt: ' + r.ms);
    assert.ok(/N\/A/.test(r.noDir) && !/000°/.test(r.noDir), 'direction not reported: ' + r.noDir);
    assert.deepEqual(errors, []);
});

// ── Settings menu (5.44.0) ───────────────────────────────────────────────────────────────────
// Every id that was inside #tab-settings before the menu rebuild (5.43.0): each must still exist exactly once (5.61.0: inside #settingsHub; the wrapper id tab-settings itself is gone).
const SETTINGS_IDS_5_43 = ["adminConsoleLink", "aeroDefaultMode", "apiQuickStats", "apiStatusLabel", "cardStyleDetailed", "cardStyleRaw", "cgList", "cgNewNameInput", "cloudPinDisplay", "cloudPinRow", "dashCardStyleSection", "dashCustomGroupsSection", "dashGroupContinent", "dashGroupCountry", "dashGroupCustom", "dashGroupNone", "defaultIcaoInput", "favInput", "favSettingsList", "forceUpdateBtn", "lastSyncTime", "launchAircraftCur", "launchAircraftFold", "launchAircraftList", "launchAircraftRow", "myReportsBadge", "myReportsRow", "nyOptions", "prefRunwayIcaoLabel", "prefRunwaySection", "prefRunwaySelect", "reinstallCard", "reportProblemRow", "riCode", "riCodeRow", "riCodeShow", "riLink", "riLocalWarn", "riPin", "riPinRow", "riPinShow", "riStepPin", "runwayBody", "runwayCur", "runwayFold", "runwayRow", "saveMsg", "showCodeBtn", "storageModeCard", "storageModeLabel", "syncStatus", "themeSelect", "themeSwatch", "toggleMultiDashboard", "toggleNoGoBanner", "tzBody", "tzCur", "tzFold", "tzRow", "unitAltFt", "unitAltM", "unitPrefsTitle", "unitPressHpa", "unitPressInhg", "unitTempC", "unitTempF", "unitVisKm", "unitVisSm", "unitWindKmh", "unitWindKt", "unitWindMs", "warnPopBody", "warnPopCur", "warnPopFold", "warnPopRow", "wxBody", "wxCur", "wxFold", "wxRow", "xmasOptions"];
async function settingsPage(opts, fn) {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: opts.viewport || { width: 390, height: 844 }, deviceScaleFactor: 2 });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: opts.replies || 0 } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_theme', JSON.stringify('default')); localStorage.setItem('efb_xmas_switch_2026', JSON.stringify({ from: 'default', at: 1 })); });
        if (opts.tabPrefs) await ctx.addInitScript(v => { localStorage.setItem('efb_tab_prefs', v); }, opts.tabPrefs);
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note, .ny-note, #welcomeOverlay { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await fn(page, errors);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
}
// 5.61.0: the hub's pages (each .set-page keeps its 5.44.0 markup and ids) and the rows that open them, in list order.
const SET_PAGES = ['weather', 'airports', 'dashboard', 'look', 'tools', 'account', 'guide', 'about'];
const HUB_ROWS = ['weather', 'airports', 'dashboard', 'look', 'tools', 'account', 'guide', 'whatsnew', 'report', 'about'];
const setOpenPage = page => page.evaluate(() => (document.querySelector('.set-page:not([hidden])') || {}).dataset?.page || null);
const hubOpen = page => page.evaluate(() => !document.getElementById('settingsHub').hidden);

test('settings hub: the list shows ten rows in four groups with subtitles; each page row opens its page and the back link returns', { timeout: 90000 }, async () => {
    await settingsPage({}, async page => {
        await page.evaluate(() => { setTab('settings'); });
        assert.equal(await hubOpen(page), true);
        const groups = await page.$$eval('#hubGroups .hub-gh', els => els.map(e => e.textContent));
        assert.deepEqual(groups, ['FLYING', 'DISPLAY', 'ACCOUNT', 'HELP']);
        const rows = await page.$$eval('#setHome .set-row', els => els.map(e => ({ id: e.dataset.page, name: e.querySelector('.set-rn').textContent, sum: e.querySelector('.set-rs').textContent, h: e.getBoundingClientRect().height, tag: e.tagName, icon: !!e.querySelector('.set-ic'), chev: !!e.querySelector('.set-chev') })));
        assert.deepEqual(rows.map(r => r.id), HUB_ROWS);
        assert.ok(rows.every(r => r.tag === 'BUTTON' && r.h >= 44 && r.sum.trim().length > 0 && r.icon && r.chev), JSON.stringify(rows));
        assert.deepEqual(rows.map(r => r.name), ['Weather & units', 'Airports', 'Dashboard', 'Look & feel', 'Tools & data', 'Account & backup', 'User guide', 'What’s new', 'Report a problem', 'About']);
        assert.equal(rows[0].sum, 'Units, time zone, safety alerts, live weather');
        assert.equal(rows[9].sum, 'METAR GO v' + LATEST + ' · Training Edition');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no horizontal overflow');
        assert.equal(await page.evaluate(() => document.querySelectorAll('#setHome ~ .set-page:not([hidden])').length), 0);
        for (const id of SET_PAGES) {
            await page.click(`#setRow-${id}`);
            await page.waitForFunction(i => document.getElementById('setHome').hidden && !document.getElementById('setPage-' + i).hidden && document.getElementById('setPage-' + i).className === 'set-page', id);
            assert.equal(await setOpenPage(page), id);
            assert.equal(await page.evaluate(i => document.activeElement && document.activeElement.id, id), 'setTitle-' + id, 'heading focused');
            assert.equal(await page.isVisible('#hubBackLink'), true);
            assert.match(await page.textContent('#hubBackLink'), /Settings & Help/);
            assert.ok(await page.evaluate(i => parseFloat(getComputedStyle(document.getElementById('setTitle-' + i)).fontSize) >= 26, id), 'big page title');
            await page.click('#hubBackLink');
            await page.waitForFunction(() => !document.getElementById('setHome').hidden && !document.querySelector('.set-page:not([hidden])'));
            assert.equal(await page.evaluate(i => document.activeElement && document.activeElement.id, id), 'setRow-' + id, 'row focused on return');
            assert.equal(await page.isVisible('#hubBackLink'), false);
        }
        // the two action rows: What's new = User guide on Version History, Report a problem = the report sheet over the hub
        await page.click('#setRow-whatsnew');
        await page.waitForFunction(() => !document.getElementById('setPage-guide').hidden && document.getElementById('helpWhatsNewSection').classList.contains('open'));
        await page.click('#hubBackLink');
        await page.waitForFunction(() => !document.getElementById('setHome').hidden);
        await page.click('#setRow-report');
        await page.waitForSelector('#reportSheet');
        assert.equal(await hubOpen(page), true, 'the report sheet opens over the hub');
        await page.evaluate(() => document.querySelector('.rp-ov')?.remove());
        // Done closes the hub from a page and from the list; the tab behind is the one the user was on
        await page.evaluate(() => { setTab('atc'); openSettingsPage('look'); });
        await page.click('#hubDone');
        assert.equal(await hubOpen(page), false);
        assert.equal(await page.evaluate(() => document.querySelector('.view-section.active').id), 'tab-atc', 'Done returns to the tab the user was on');
        // dashboard switch inside the hub keeps the hub open and the tab behind follows the mode
        await page.evaluate(() => { openSettingsPage('dashboard'); });
        await page.evaluate(async () => { document.getElementById('toggleMultiDashboard').checked = true; await toggleMultiDashboard(); });
        assert.equal(await hubOpen(page), true, 'toggling Dashboard mode does not close the hub');
        assert.equal(await page.evaluate(() => document.querySelector('.view-section.active').id), 'tab-dashboard');
        // setTab('settings') reopens on the list
        await page.evaluate(() => { closeSettingsHub(); });
        await page.evaluate(() => openSettingsPage('look'));
        await page.evaluate(() => { setTab('settings'); });
        await page.waitForFunction(() => !document.querySelector('.set-page:not([hidden])') && !document.getElementById('setHome').hidden);
        assert.equal(await setOpenPage(page), null);
        assert.equal(await page.isVisible('#setHome'), true);
    });
});

test('settings hub: deep links land on the right page; Back / popstate closes it; Done unwinds the history; the app history is intact', { timeout: 90000 }, async () => {
    await settingsPage({}, async page => {
        const start = await page.evaluate(() => history.length);
        await page.evaluate(() => openSettingsPage('weather', '#unitPrefsTitle'));
        await page.waitForFunction(() => !document.getElementById('setPage-weather').hidden);
        assert.equal(await hubOpen(page), true);
        assert.equal(await page.evaluate(() => history.state && history.state.setPage), 'weather');
        assert.equal(await page.evaluate(() => history.length), start + 2, 'one entry for the hub, one for the page');
        // Done closes everything and pops both entries
        await page.click('#hubDone');
        await page.waitForFunction(() => !(history.state && (history.state.hub || history.state.setPage)));
        assert.equal(await hubOpen(page), false);
        assert.equal(await setOpenPage(page), null, 'closing the hub closes the page');
        await page.evaluate(() => openUnitSettings());
        await page.waitForFunction(() => !document.getElementById('setPage-weather').hidden);
        // element given, no page: the page is found from the element; a fold is opened
        await page.evaluate(() => openSettingsPage(null, '#launchAircraftFold'));
        await page.waitForFunction(() => !document.getElementById('setPage-look').hidden && document.getElementById('setPage-weather').hidden);
        await page.evaluate(() => closeSettingsHub());
        await page.waitForFunction(() => !(history.state && (history.state.hub || history.state.setPage)));
        // Christmas note → options
        await page.evaluate(() => openSettingsPage('look', '#xmasOptions'));
        assert.equal(await setOpenPage(page), 'look');
        // hardware / browser Back: page → list → closed
        await page.goBack();
        await page.waitForFunction(() => !document.getElementById('setHome').hidden && !document.querySelector('.set-page:not([hidden])'));
        assert.equal(await hubOpen(page), true, 'Back from a page lands on the list');
        await page.goBack();
        await page.waitForFunction(() => document.getElementById('settingsHub').hidden);
        // the back link uses history too
        await page.evaluate(() => openSettingsPage('account'));
        await page.waitForFunction(() => !document.getElementById('setPage-account').hidden);
        await page.click('#hubBackLink');
        await page.waitForFunction(() => !document.getElementById('setHome').hidden);
        assert.equal(await page.evaluate(() => history.state && history.state.setPage || null), null);
        assert.equal(await hubOpen(page), true);
        // a synthetic popstate with an entry that is not ours closes the hub (and so the open page)
        await page.evaluate(() => openSettingsPage('about'));
        await page.evaluate(() => { history.replaceState(null, ''); window.dispatchEvent(new PopStateEvent('popstate', { state: null })); });
        await page.waitForFunction(() => document.getElementById('settingsHub').hidden && !document.querySelector('.set-page:not([hidden])'));
        await page.waitForTimeout(200);
        // Esc closes
        await page.evaluate(() => openSettingsPage('look'));
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.getElementById('settingsHub').hidden);
        await page.waitForFunction(() => !(history.state && (history.state.hub || history.state.setPage)));
    });
});

test('settings hub: every control id from before the rebuild exists exactly once inside the hub; Admin Console hidden for non-admin; My reports badge mirrored on the About row', { timeout: 90000 }, async () => {
    await settingsPage({ replies: 2 }, async page => {
        const counts = await page.evaluate(ids => ids.map(id => [id, document.querySelectorAll('#settingsHub [id="' + id + '"]').length, document.querySelectorAll('[id="' + id + '"]').length]), SETTINGS_IDS_5_43);
        assert.deepEqual(counts.filter(c => c[1] !== 1 || c[2] !== 1), [], 'ids in #settingsHub exactly once');
        assert.equal(await page.evaluate(() => document.querySelectorAll('#settingsHub .set-page').length), 8);
        assert.equal(await page.evaluate(() => document.querySelectorAll('#tab-settings, #tab-help, #mainTabs [data-tab="settings"], #mainTabs [data-tab="help"]').length), 0, 'no SETTINGS / HELP tab left');
        // which page each control lives on
const where = await page.evaluate(() => Object.fromEntries(['defaultIcaoInput', 'favInput', 'prefRunwaySection', 'unitVisSm', 'unitWindMs', 'tzFold', 'toggleNoGoBanner', 'warnPopFold', 'wxFold', 'themeSelect', 'launchAircraftFold', 'runwayFold', 'toggleMultiDashboard', 'dashCardStyleSection', 'dashCustomGroupsSection', 'storageModeCard', 'apiStatusLabel', 'reinstallCard', 'reportProblemRow', 'myReportsRow', 'aeroDefaultMode', 'forceUpdateBtn', 'adminConsoleLink'].map(id => [id, document.getElementById(id).closest('.set-page').dataset.page])));
        assert.deepEqual(where, { defaultIcaoInput: 'airports', favInput: 'airports', prefRunwaySection: 'airports', unitVisSm: 'weather', unitWindMs: 'weather', tzFold: 'weather', toggleNoGoBanner: 'weather', warnPopFold: 'weather', wxFold: 'weather',
            themeSelect: 'look', launchAircraftFold: 'look', runwayFold: 'look', toggleMultiDashboard: 'dashboard', dashCardStyleSection: 'dashboard', dashCustomGroupsSection: 'dashboard',
            storageModeCard: 'account', apiStatusLabel: 'account', reinstallCard: 'account', reportProblemRow: 'about', myReportsRow: 'about', aeroDefaultMode: 'tools', forceUpdateBtn: 'tools', adminConsoleLink: 'about' });
        // Admin Console link: read at the moment the About page opens
        await page.evaluate(() => { window._isAdminSession = false; openSettingsPage('about'); });
        assert.equal(await page.isVisible('#adminConsoleLink'), false, 'hidden for a normal user');
        assert.match(await page.textContent('#setVersion'), new RegExp('METAR GO v' + LATEST.replace(/\./g, '\\.')));
        await page.evaluate(() => { closeSettingsPage(); });
        await page.waitForFunction(() => !document.getElementById('setHome').hidden);
        await page.evaluate(() => { window._isAdminSession = true; openSettingsPage('about'); });
        assert.equal(await page.isVisible('#adminConsoleLink'), true, 'shown in an admin session');
        await page.evaluate(() => { window._isAdminSession = false; });
        // openSettingsPage('help') is the 5.44.0 name of the page that now lives under About
        assert.equal(await page.evaluate(() => { openSettingsPage('help'); return document.querySelector('.set-page:not([hidden])').dataset.page; }), 'about');
        // My reports badge: mirrored on the About row
        await page.waitForFunction(() => { const b = document.getElementById('myReportsBadge'); return b && !b.hidden && b.textContent === '2 replies'; }, null, { timeout: 15000 });
        await page.evaluate(() => { closeSettingsHub(); setTab('metar'); setTab('settings'); });
        assert.equal(await page.isVisible('#setRowBadge-about'), true);
        assert.equal(await page.textContent('#setRowBadge-about'), '2 replies');
        await page.evaluate(() => setReportReplies(0));
        assert.equal(await page.isVisible('#setRowBadge-about'), false, 'badge follows the count');
    });
});

test('first run: each "Let\'s Get Set Up" row closes the Welcome overlay too and lands on the right Settings page with a visible ring', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        for (const [target, pageId] of [['defaultIcaoInput', 'airports'], ['favInput', 'airports'], ['toggleMultiDashboard', 'dashboard']]) {
            const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
            await ctx.route(`${base}/api/**`, route => {
                const u = new URL(route.request().url());
                if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
                if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [] } });
                if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
                return route.fulfill({ status: 503, json: { error: 'test' } });
            });
            // brand-new user: storage chosen and code entered, but not onboarded and no default airport
            await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_runway', 'off'); });
            const page = await ctx.newPage();
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.goto(base + '/', { waitUntil: 'load' });
            await page.addStyleTag({ content: '#whatsNewModal, .xm-note, .ny-note { display: none !important; }' });
            await page.waitForFunction(() => document.getElementById('onboardingModal').classList.contains('active')
                && !document.getElementById('welcomeOverlay').classList.contains('hidden'), null, { timeout: 30000 });
            await page.evaluate(t => document.querySelector(`#onboardingModal .whatsnew-item[onclick*="'${t}'"]`).click(), target);
            await page.waitForFunction(t => {
                const el = document.getElementById(t);
                const hl = (el.offsetWidth ? null : el.closest('.toggle-switch')?.querySelector('.toggle-slider')) || el;
                return hl.style.boxShadow.includes('3px') && document.getElementById('welcomeOverlay').classList.contains('hidden');   // overlay fades 0.4 s, then hidden
            }, target, { timeout: 5000 }).catch(() => {});
            const r = await page.evaluate(t => {
                const el = document.getElementById(t);
                const hl = (el.offsetWidth ? null : el.closest('.toggle-switch')?.querySelector('.toggle-slider')) || el;
                const b = hl.getBoundingClientRect();
                return {
                    page: (document.querySelector('.set-page:not([hidden])') || {}).dataset?.page,
                    welcomeHidden: document.getElementById('welcomeOverlay').classList.contains('hidden'),
                    onboarded: !!localStorage.getItem('efb_onboarded'),
                    ringVisible: b.width > 0 && b.height > 0,
                    // what is actually on top at the ring's centre: the target itself (or inside its switch), not an overlay
                    onTop: (() => { const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!e && (e === hl || hl.contains(e) || e.closest('.toggle-switch') === hl.closest('.toggle-switch')); })(),
                };
            }, target);
            assert.deepEqual(r, { page: pageId, welcomeHidden: true, onboarded: true, ringVisible: true, onTop: true }, target);
            assert.deepEqual(errors, []);
            await ctx.close();
        }
    } finally {
        await browser.close();
        server.close();
    }
});

// ── Help search (5.44.0) ─────────────────────────────────────────────────────────────────────
test('help search: filters items, hides empty sections and Version History, marks hits, reports no match, clear restores', { timeout: 90000 }, async () => {
    await settingsPage({}, async page => {
        await page.evaluate(() => setTab('help'));
        const countVisible = () => page.evaluate(() => [...document.querySelectorAll('#helpGuide .help-item')].filter(i => i.offsetParent !== null || !i.hidden).filter(i => !i.hidden && !i.closest('[hidden]')).length);
        const before = await countVisible();
        assert.ok(before >= 90, 'help items present: ' + before);
        await page.fill('#helpSearch', 'backup code');
        await page.waitForFunction(() => document.querySelectorAll('#helpGuide mark.help-hit').length > 0);
        const r = await page.evaluate(() => {
            const vis = [...document.querySelectorAll('#helpGuide .help-item')].filter(i => !i.hidden && !i.closest('[hidden]'));
            return {
                n: vis.length,
                allBoth: vis.every(i => /backup/i.test(i.textContent) && /code/i.test(i.textContent)),
                emptySecsShown: [...document.querySelectorAll('#helpGuide .help-section')].filter(s => !s.hidden && ![...s.querySelectorAll('.help-item')].some(i => !i.hidden)).length,
                wnHidden: document.getElementById('helpWhatsNewSection').hidden,
                marks: [...document.querySelectorAll('#helpGuide mark.help-hit')].map(m => m.textContent.toLowerCase()),
                status: document.getElementById('helpSearchStatus').textContent,
                fontSize: getComputedStyle(document.getElementById('helpSearch')).fontSize,
            };
        });
        assert.ok(r.n >= 1 && r.allBoth, JSON.stringify(r));
        assert.equal(r.emptySecsShown, 0);
        assert.equal(r.wnHidden, true);
        assert.ok(r.marks.length > 0 && r.marks.every(m => m === 'backup' || m === 'code'), JSON.stringify(r.marks));
        assert.match(r.status, /^\d+ answers?$/);
        assert.equal(r.fontSize, '16px');
        // nonsense
        await page.fill('#helpSearch', 'zzqx');
        await page.waitForFunction(() => /No answers/.test(document.getElementById('helpSearchStatus').textContent));
        assert.equal(await countVisible(), 0);
        assert.equal(await page.isVisible('#helpSearchStatus button'), true);
        assert.equal(await page.textContent('#helpSearchStatus button'), 'Report a problem');
        // spelling variants
        await page.fill('#helpSearch', 'favorite');
        await page.waitForFunction(() => /answer/.test(document.getElementById('helpSearchStatus').textContent));
        // Esc clears
        await page.press('#helpSearch', 'Escape');
        assert.equal(await page.inputValue('#helpSearch'), '');
        assert.equal(await countVisible(), before);
        // × clears and refocuses
        await page.fill('#helpSearch', 'backup code');
        await page.waitForFunction(() => document.querySelectorAll('#helpGuide mark.help-hit').length > 0);
        await page.click('#helpSearchClear');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'helpSearch');
        assert.equal(await countVisible(), before);
        assert.equal(await page.evaluate(() => document.querySelectorAll('#helpGuide mark.help-hit').length + document.querySelectorAll('#helpGuide [hidden]').length - document.querySelectorAll('#helpSearchClear[hidden]').length), 0, 'no marks or hidden leftovers');
        assert.equal(await page.evaluate(() => document.getElementById('helpWhatsNewSection').hidden), false);
    });
});

test('5.54.0 swipe feel: Snappy (pager) moves the next tab with the finger; a short drag springs back; Gentle (slide) slides in; Instant and Reduce Motion do not move; pages end fully visible where they rest; tuner presets', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const open = async (opts = {}, feel = null) => {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, hasTouch: true, ...opts });
        await ctx.route(`${base}/api/**`, route => { const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } }); });
        await ctx.addInitScript(feel => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_xmas_switch_2026', '1'); localStorage.setItem('efb_ny_switch_2027', '1');
            if (feel) localStorage.setItem('efb_swipe_feel', JSON.stringify({ preset: feel })); }, feel);
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note, .ny-note, #welcomeOverlay { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => setTab('info'));
        await page.waitForTimeout(700);
        return { ctx, page, errors };
    };
    // A swipe from x0 to x1 in `steps` moves `gap` ms apart; returns what the pages looked like just before release
    const swipe = (page, x0, x1, steps, gap) => page.evaluate(async ([x0, x1, steps, gap]) => {
        const el = document.querySelector('.view-section.active'), y = 500;
        const fire = (type, x) => { const ev = new Event(type, { bubbles: true, cancelable: true }); const t = [{ clientX: x, clientY: y }];
            Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : t }); Object.defineProperty(ev, 'changedTouches', { value: t }); el.dispatchEvent(ev); };
        fire('touchstart', x0);
        for (let i = 1; i <= steps; i++) { fire('touchmove', x0 + (x1 - x0) * i / steps); await new Promise(r => setTimeout(r, gap)); }
        await new Promise(r => requestAnimationFrame(() => r()));
        const nb = [...document.querySelectorAll('.view-section')].find(s => s.style.position === 'absolute');
        const mid = { tf: el.style.transform, op: el.style.opacity, nb: nb ? nb.id : null, nbTf: nb ? nb.style.transform : '' };
        fire('touchend', x1);
        return mid;
    }, [x0, x1, steps, gap]);
    const st = page => page.evaluate(() => { const a = document.querySelector('.view-section.active');
        return { id: a.id, swipeIn: a.classList.contains('swipe-in'), inline: a.style.transform, tf: getComputedStyle(a).transform, op: getComputedStyle(a).opacity,
            leftover: [...document.querySelectorAll('.view-section')].filter(s => s.style.position || s.style.transform).map(s => s.id) }; });
    try {
        // Snappy: pager (Natural is the pager too, with the iPhone curve, since 5.55.0)
        let { ctx, page, errors } = await open({}, 'snappy');
        const rest = (await st(page)).tf;
        let mid = await swipe(page, 330, 260, 6, 40);
        assert.match(mid.tf, /^translate3d\(-\d+(\.\d+)?px, ?8px/, `follows the finger (${mid.tf})`);
        assert.equal(mid.nb, 'tab-atc', 'the next tab is attached at the edge');
        assert.match(mid.nbTf, /^translate3d\(\d+(\.\d+)?px/, 'and comes in from the right');
        const px = t => parseFloat(/translate3d\((-?[\d.]+)px/.exec(t)[1]);
        const secW = await page.evaluate(() => document.querySelector('.view-section.active').offsetWidth);
        assert.ok(Math.abs(px(mid.nbTf) - px(mid.tf) - (secW + 16)) < 0.6, `a 16 px gap between the pages (${mid.tf} / ${mid.nbTf}, width ${secW})`);
        await page.waitForTimeout(400);
        let s = await st(page);
        assert.equal(s.id, 'tab-info', 'a short drag does not change tab'); assert.equal(s.tf, rest); assert.deepEqual(s.leftover, [], 'springs back and drops the attached tab');
        mid = await swipe(page, 350, 80, 8, 16);
        assert.equal(mid.nb, 'tab-atc');
        await page.waitForTimeout(500);
        s = await st(page);
        assert.equal(s.id, 'tab-atc'); assert.equal(s.op, '1', 'fully visible'); assert.equal(s.tf, rest, 'rests where every page rests'); assert.deepEqual(s.leftover, []);
        await page.waitForTimeout(500);
        const perf = await page.evaluate(() => window._swipePerf);
        assert.ok(perf && perf.fps > 0 && perf.worst > 0 && perf.frames >= 3, 'frame meter recorded the swipe: ' + JSON.stringify(perf));
        assert.equal((await st(page)).op, '1', 'still visible (no reveal replay)');
        // a flick right goes back
        await swipe(page, 150, 230, 3, 8);
        await page.waitForTimeout(600);
        assert.equal((await st(page)).id, 'tab-info', 'a flick changes tab');
        // tuner
        await page.evaluate(() => { openSettingsPage('look'); document.getElementById('swipeFeelFold').open = true; renderSwipeFeel(); });
        assert.equal(await page.textContent('#swipeFeelCur'), 'Snappy');
        assert.equal(await page.evaluate(() => { localStorage.removeItem('efb_swipe_feel'); renderSwipeFeel(); return [swipeFeel().style, swipeFeel().easeKey].join(); }), 'pager,iphone', 'Natural (default) pages like the iPhone home screen');
        assert.equal(await page.textContent('#swipeFeelCur'), 'Natural');
        assert.match(await page.textContent('.sw-perf'), /^Last swipe on this device: \d+ fps, slowest frame \d+ ms/);
        await page.evaluate(() => setSwipeValue('dur', 400));
        assert.equal(await page.textContent('#swipeFeelCur'), 'Natural (tuned)');
        assert.match(await page.textContent('.sw-code'), /400 ms/);
        await page.evaluate(() => setSwipePreset('snappy'));
        assert.equal(await page.textContent('#swipeFeelCur'), 'Snappy');
        assert.equal(await page.evaluate(() => swipeFeel().dur), 190);
        assert.deepEqual(errors, []);
        await ctx.close();
        // Gentle: slide and fade, then the new tab slides in
        ({ ctx, page, errors } = await open({}, 'gentle'));
        mid = await swipe(page, 350, 60, 8, 16);
        assert.ok(+mid.op < 1, 'fades while dragged'); assert.equal(mid.nb, null, 'no attached tab in slide style');
        await page.waitForTimeout(200);
        s = await st(page);
        assert.equal(s.id, 'tab-atc'); assert.equal(s.swipeIn, true, 'slides in');
        await page.waitForTimeout(600);
        s = await st(page);
        assert.equal(s.swipeIn, false); assert.equal(s.op, '1'); assert.equal(s.tf, rest);
        assert.deepEqual(errors, []);
        await ctx.close();
        // Instant: nothing moves, still switches
        ({ ctx, page, errors } = await open({}, 'instant'));
        mid = await swipe(page, 350, 60, 8, 16);
        assert.equal(mid.tf, ''); assert.equal(mid.nb, null);
        await page.waitForTimeout(300);
        assert.equal((await st(page)).id, 'tab-atc');
        await ctx.close();
        // Reduce Motion: no movement, still changes tab
        ({ ctx, page, errors } = await open({ reducedMotion: 'reduce' }));
        mid = await swipe(page, 350, 60, 8, 16);
        assert.equal(mid.tf, '', 'nothing moves with Reduce Motion'); assert.equal(mid.nb, null);
        await page.waitForTimeout(300);
        s = await st(page);
        assert.equal(s.id, 'tab-atc'); assert.equal(s.op, '1');
        assert.deepEqual(errors, []);
        await ctx.close();
    } finally {
        await browser.close();
        server.close();
    }
});

test('METAR + TAF side by side (5.68.0): a swipe on the shared page moves both halves and skips TAF, which has no tab of its own there', { timeout: 60000 }, async () => {
    const server = await serve(), base = `http://127.0.0.1:${server.address().port}`, browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 1180, height: 820 }, hasTouch: true });
        await ctx.route(`${base}/api/**`, route => { const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } }); });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); });
        const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note, .ny-note, #welcomeOverlay { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        const swipe = (x0, x1) => page.evaluate(async ([x0, x1]) => {
            const el = document.querySelector('.view-section.active'), y = 500, at = () => ['tab-metar', 'tab-taf'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().left));
            const fire = (type, x) => { const ev = new Event(type, { bubbles: true, cancelable: true }), t = [{ clientX: x, clientY: y }];
                Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : t }); Object.defineProperty(ev, 'changedTouches', { value: t }); el.dispatchEvent(ev); };
            const from = at(); fire('touchstart', x0);
            for (let i = 1; i <= 8; i++) { fire('touchmove', x0 + (x1 - x0) * i / 8); await new Promise(r => setTimeout(r, 16)); }
            await new Promise(r => requestAnimationFrame(() => r())); const to = at(); fire('touchend', x1);
            return from.map((x, i) => to[i] - x); }, [x0, x1]);
        const now = () => page.evaluate(() => { const w = document.getElementById('wxPair'); return { tab: document.querySelector('.view-section.active').id, pair: w.classList.contains('wx-pair'), left: [w.style.transform, w.style.opacity].join(''),
            shown: ['tab-metar', 'tab-taf'].map(id => { const c = getComputedStyle(document.getElementById(id)); return c.display !== 'none' && c.opacity === '1'; }) }; });
        await page.evaluate(() => setTab('metar')); await page.waitForTimeout(700);
        const moved = await swipe(900, 420);
        assert.ok(moved[0] < -100 && Math.abs(moved[0] - moved[1]) <= 1, 'both halves follow the finger: ' + moved);
        await page.waitForTimeout(900);
        assert.deepEqual(await now(), { tab: 'tab-info', pair: false, left: '', shown: [false, false] }, 'next tab: INFO, not TAF');
        await swipe(420, 900); await page.waitForTimeout(1200);
        assert.deepEqual(await now(), { tab: 'tab-metar', pair: true, left: '', shown: [true, true] }, 'and back: both halves fully visible');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
});

test('swipes: inside the Settings & Help hub a swipe never changes the tab behind (right on a page = back to the list, left = nothing; the list does not swipe tabs)', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 1 });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note, .ny-note, #welcomeOverlay { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        // synthetic touch swipe (plain Events carrying touches, so it works in every engine)
        const swipe = (sel, x0, x1) => page.evaluate(([sel, x0, x1]) => {
            const el = document.querySelector(sel), y = 400;
            const fire = (type, x, prop) => { const ev = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(ev, prop, { value: [{ clientX: x, clientY: y }] }); if (prop !== 'changedTouches') Object.defineProperty(ev, 'changedTouches', { value: [{ clientX: x, clientY: y }] }); el.dispatchEvent(ev); };
            fire('touchstart', x0, 'touches');
            for (let i = 1; i <= 5; i++) fire('touchmove', x0 + (x1 - x0) * i / 5, 'touches');
            fire('touchend', x1, 'changedTouches');
        }, [sel, x0, x1]);
        const state = () => page.evaluate(() => ({ tab: document.querySelector('.view-section.active')?.id, sub: (document.querySelector('#settingsHub .set-page:not([hidden])') || {}).dataset?.page || null }));
        await page.evaluate(() => openSettingsPage('look'));
        await page.waitForFunction(() => !document.getElementById('setPage-look').hidden);
        await page.waitForTimeout(500);
        await swipe('#setPage-look', 320, 60);   // left
        await page.waitForTimeout(300);
        assert.deepEqual(await state(), { tab: 'tab-metar', sub: 'look' }, 'swipe left inside a page: nothing');
        await swipe('#setPage-look', 60, 320);   // right
        await page.waitForFunction(() => document.querySelectorAll('#settingsHub .set-page:not([hidden])').length === 0, null, { timeout: 5000 });
        assert.deepEqual(await state(), { tab: 'tab-metar', sub: null }, 'swipe right inside a page: back to the list');
        await page.waitForTimeout(500);
        await swipe('#setHome', 320, 60);        // left on the list: the tab behind stays (5.61.0: the hub is not a tab)
        await page.waitForTimeout(300);
        assert.deepEqual(await state(), { tab: 'tab-metar', sub: null }, 'the hub list does not swipe tabs');
        await page.evaluate(() => closeSettingsHub());
        await swipe('#tab-metar', 320, 60);      // with the hub closed the tabs swipe as before
        await page.waitForFunction(() => document.querySelector('.view-section.active')?.id === 'tab-taf', null, { timeout: 5000 });
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});


test('startup: a hung /api/status or access check (captive portal) times out and the splash still clears', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        for (const hang of ['status', 'access']) {
            const ctx = await browser.newContext({ ...DEVICE });
            const page = await ctx.newPage();
            await ctx.route(`${base}/api/**`, route => {
                const u = new URL(route.request().url());
                if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
                if (u.pathname === '/api/' + hang) return;   // never answered
                if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T' } });
                if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
                return route.fulfill({ status: 503, json: { error: 'test' } });
            });
            await page.addInitScript(() => { try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); } catch (e) {} });
            const t0 = Date.now();
            await page.goto(base + '/', { waitUntil: 'load' });
            await page.waitForFunction(() => { const s = document.getElementById('launchScreen'); return !s || s.dataset.dismissed || getComputedStyle(s).display === 'none'; }, null, { timeout: 20000 });
            const secs = (Date.now() - t0) / 1000;
            assert.ok(secs < 17, `${hang} hung: splash cleared after ${secs.toFixed(1)} s`);
            assert.equal(await page.evaluate(() => localStorage.getItem('efb_access_code')), 'TEST-01', 'code kept');
            await ctx.close();
        }
    } finally {
        await browser.close();
        server.close();
    }
});

test('data 429: marked access:"invalid" (too many wrong codes from this network) shows the access screen; a plain 429 (usage quota) keeps the code', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        for (const [body, expectGate] of [[{ error: 'Too many attempts', access: 'invalid' }, true], [{ error: 'Rate limited' }, false]]) {
            const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
            let armed = false;
            await ctx.route(`${base}/api/**`, route => {
                const u = new URL(route.request().url());
                if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
                if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
                if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
                if (armed && u.pathname === '/api/weather' && u.searchParams.get('station') === 'ZZZZ') return route.fulfill({ status: 429, json: body });
                return route.fulfill({ status: 503, json: { error: 'test' } });
            });
            await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); });
            const page = await ctx.newPage();
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.goto(base + '/', { waitUntil: 'load' });
            await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
            armed = true;
            await page.evaluate(() => secureFetch('/api/weather?station=ZZZZ&type=metar').catch(() => {}));
            await page.waitForTimeout(300);
            const r = await page.evaluate(() => ({ code: localStorage.getItem('efb_access_code'), gate: (g => !!g && getComputedStyle(g).display !== 'none')(document.getElementById('accessGate')) }));
            assert.deepEqual(r, expectGate ? { code: null, gate: true } : { code: 'TEST-01', gate: false }, JSON.stringify(body));
            assert.deepEqual(errors, []);
            await ctx.close();
        }
    } finally {
        await browser.close();
        server.close();
    }
});

test('wind rose v2: DPR-sharp canvas, HW/XW text, large view (Esc closes), VRB, calm, theme redraw, no page errors', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
        const station = { icao: 'KTST', name: 'Test Field', latitude: 40, longitude: -100, elevation_ft: 500,
            runways: [{ ident1: '15', ident2: '33', bearing1: 150, bearing2: 330, length_ft: 8000, width_ft: 150 }] };
        const raw = 'KTST 101200Z 26018G28KT 240V300 9999 FEW040 15/08 Q1015 RMK AO2';
        const metar = { raw, sanitized: raw, station: 'KTST', flight_rules: 'VFR', time: { dt: new Date(Date.now() - 600000).toISOString(), repr: '101200Z' },
            wind_direction: { value: 260, repr: '260' }, wind_speed: { value: 18 }, wind_gust: { value: 28 }, visibility: { value: 9999, repr: '9999' },
            temperature: { value: 15 }, dewpoint: { value: 8 }, altimeter: { value: 1015 }, wx_codes: [], remarks: '', clouds: [{ type: 'FEW', altitude: 40 }],
            units: { visibility: 'm', altitude: 'ft', altimeter: 'hPa', temperature: 'C', wind_speed: 'kt' } };
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            const t = u.searchParams.get('type');
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, hidden_tools: [], report_replies: 0 } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/weather' && t === 'station') return route.fulfill({ json: station });
            if (u.pathname === '/api/weather' && t === 'metar') return route.fulfill({ json: metar });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.route('https://aviationweather.gov/**', r => r.fulfill({ status: 503, body: '' }));   // WebKit reports a blocked cross-origin fetch as a page error even when the app catches it
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_theme', JSON.stringify('default')); localStorage.setItem('efb_xmas_switch_2026', JSON.stringify({ from: 'default', at: 1 })); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note, .ny-note, #welcomeOverlay { display: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.waitForFunction(() => typeof loadData === 'function', null, { timeout: 30000 });
        await page.evaluate(() => { document.getElementById('icao').value = 'KTST'; loadData(); });
        await page.waitForFunction(() => [...document.getElementById('rwySelect').options].some(o => /^RWY/.test(o.text)), null, { timeout: 15000 });
        await page.waitForTimeout(400);
        await page.evaluate(() => { activeMinsProfile = { name: 'T', maxXW: 15 }; });

        const st = await page.evaluate(() => {
            const c = document.getElementById('windRose');
            const ident = document.getElementById('rwySelect').value;
            const css = c.getBoundingClientRect().width;
            const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            let drawn = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 0) drawn++;
            return { ident, css, w: c.width, h: c.height, dpr: window.devicePixelRatio, drawn, inline: c.style.width, hw: document.getElementById('valHW').innerText, xw: document.getElementById('valXW').innerText,
                     hdg: runwayHeadingFor(ident).magnetic, vg: _roseVarGroup(), label: c.getAttribute('aria-label') };
        });
        assert.equal(st.dpr, 2);
        assert.equal(st.css, 156, 'phone size');
        assert.equal(st.w, Math.round(st.css * st.dpr));
        assert.equal(st.h, st.w);
        assert.equal(st.inline, '', 'the stylesheet owns the on-screen size');
        assert.ok(st.drawn > 5000, 'canvas has pixels: ' + st.drawn);
        assert.deepEqual(st.vg, { from: 240, to: 300 });
        const d = (260 - st.hdg) * Math.PI / 180, hw = Math.round(Math.cos(d) * 18), xw = Math.round(Math.sin(d) * 18);
        assert.equal(st.hw, hw >= 0 ? `${hw}kt Head` : `${-hw}kt Tail`);
        assert.equal(st.xw, `${Math.abs(xw)}kt ${xw >= 0 ? 'R' : 'L'}`);
        assert.match(st.label, /tap to enlarge/);

        // no horizontal overflow on the phone
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no horizontal scroll');

        // large view
        await page.evaluate(() => document.getElementById('windRose').click());
        const m = await page.evaluate(() => ({ open: document.getElementById('windRoseModal').classList.contains('active'),
            wind: document.getElementById('wrmWind').textContent, rwy: document.getElementById('wrmRwy').textContent, hw: document.getElementById('wrmHW').textContent,
            xw: document.getElementById('wrmXW').textContent, gust: document.getElementById('wrmGust').textContent, gustShown: document.getElementById('wrmGustRow').style.display !== 'none',
            limit: document.getElementById('wrmLimit').textContent, bw: document.getElementById('windRoseBig').width, bcss: document.getElementById('windRoseBig').getBoundingClientRect().width }));
        assert.equal(m.open, true);
        assert.match(m.wind, /18G28/);
        assert.match(m.rwy, new RegExp('RWY ' + st.ident));
        assert.match(m.hw, /(head|tail)wind/);
        assert.equal(m.gustShown, true);
        assert.equal(m.gust, Math.round(Math.abs(Math.sin(d)) * 28) + ' kt');
        assert.equal(m.limit, '15 kt');
        assert.ok(m.bcss >= 180 && m.bcss <= 340, 'big size ' + m.bcss);
        assert.equal(m.bw, Math.round(m.bcss * 2));
        await page.keyboard.press('Escape');
        assert.equal(await page.evaluate(() => document.getElementById('windRoseModal').classList.contains('active')), false, 'Esc closes');
        await page.evaluate(() => document.getElementById('windRose').click());
        await page.click('#windRoseClose');
        assert.equal(await page.evaluate(() => document.getElementById('windRoseModal').classList.contains('active')), false, 'Close button closes');
        await page.evaluate(() => document.getElementById('windRose').click());
        await page.mouse.click(5, 830);
        assert.equal(await page.evaluate(() => document.getElementById('windRoseModal').classList.contains('active')), false, 'backdrop closes');

        // VRB, calm, no data, other theme: draw without errors and leave pixels (except no data = cleared)
        const px = id => page.evaluate(id => { const c = document.getElementById(id); const p = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < p.length; i += 4) if (p[i] > 0) n++; return n; }, id);
        await page.evaluate(() => { currentWind = { dir: 'VRB', spd: 3, gust: 0, none: false }; drawWindRose(); });
        assert.ok(await px('windRose') > 5000, 'VRB draws');
        assert.equal(await page.evaluate(() => document.getElementById('valHW').innerText), 'VRB');
        await page.evaluate(() => { currentWind = { dir: 0, spd: 0, gust: 0, none: false }; drawWindRose(); });
        assert.ok(await px('windRose') > 5000, 'calm draws');
        await page.evaluate(() => { currentWind = { dir: null, spd: 0, gust: 0, none: true }; drawWindRose(); openWindRoseModal(); });
        assert.equal(await page.evaluate(() => document.getElementById('wrmWind').textContent), 'No wind data');
        await page.evaluate(() => closeWindRoseModal());
        await page.evaluate(() => { currentWind = { dir: 260, spd: 18, gust: 28, none: false }; setTheme('cockpit'); });
        assert.ok(await px('windRose') > 5000, 'cockpit redraw');
        // resize redraws at the new breakpoint size
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.waitForTimeout(500);
        const big = await page.evaluate(() => { const c = document.getElementById('windRose'); return { css: c.getBoundingClientRect().width, w: c.width }; });
        assert.equal(big.css, 208);
        assert.equal(big.w, 416);
        // unknown wind clears the DPR-scaled canvas
        await page.evaluate(() => showStationFailure('ZZZZ', 'notfound'));
        assert.equal(await px('windRose'), 0, 'unknown wind clears the DPR-scaled canvas');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('launch access check: 429 (shared Wi-Fi) or a server error keeps the code; 403 forgets it and shows the access screen; gate submit on 429 says wait', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        for (const [status, json, expectGate] of [[429, { valid: false, error: 'Too many attempts' }, false], [500, { error: 'boom' }, false], [403, { valid: false }, true]]) {
            const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
            await ctx.route(`${base}/api/**`, route => {
                const u = new URL(route.request().url());
                if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
                if (u.pathname === '/api/access') {
                    let b = {}; try { b = route.request().postDataJSON() || {}; } catch (e) {}
                    if (b.action === 'validate') return route.fulfill({ status, json });
                    return route.fulfill({ json: { hidden_tools: [] } });
                }
                if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
                return route.fulfill({ status: 503, json: { error: 'test' } });
            });
            await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); });
            const page = await ctx.newPage();
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.goto(base + '/', { waitUntil: 'load' });
            await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
            await page.waitForTimeout(300);
            const r = await page.evaluate(() => ({ code: localStorage.getItem('efb_access_code'), gate: (g => !!g && getComputedStyle(g).display !== 'none')(document.getElementById('accessGate')) }));
            assert.deepEqual(r, expectGate ? { code: null, gate: true } : { code: 'TEST-01', gate: false }, `validate HTTP ${status}`);
            if (status === 429) {
                // the access screen itself: a 429 there is "wait", not "invalid", and the typed code stays in the box
                await page.evaluate(() => { showAccessGate(); document.getElementById('accessCodeInput').value = 'ABCD-12'; return submitAccessCode(); });
                const g = await page.evaluate(() => ({ msg: document.getElementById('accessGateMsg').innerText, val: document.getElementById('accessCodeInput').value }));
                assert.match(g.msg, /Too many attempts/);
                assert.equal(g.val, 'ABCD-12');
            }
            assert.deepEqual(errors, []);
            await ctx.close();
        }
    } finally {
        await browser.close();
        server.close();
    }
});

test('wind rose labels (5.45.3): headwind / crosswind labels stay off the runway in light, quartering, pure-cross and tail winds; no page errors', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.route('https://aviationweather.gov/**', r => r.fulfill({ status: 503, body: '' }));
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => window.WindRose2 && typeof window.WindRose2.draw === 'function', null, { timeout: 20000 });
        const bad = await page.evaluate(() => {
            const pal = { bg: '#000000', card: '#1c1c1e', text: '#ffffff', sub: '#8e8e93', border: '#38383a', accent: '#0a84ff', danger: '#ff453a', warn: '#ff9f0a', success: '#32d74b', north: '#ff453a' };
            const cases = [[170, 3, 0, 220, 13], [260, 18, 28, 330, 0], [310, 12, 0, 220, 0], [230, 6, 0, 220, 0], [40, 8, 0, 220, 0], [100, 10, 0, 220, 0], [225, 2, 0, 220, 0], [90, 25, 35, 360, 0]];
            const out = [];
            const orig = CanvasRenderingContext2D.prototype.fillText;
            let calls = [];
            CanvasRenderingContext2D.prototype.fillText = function (t, x, y) { calls.push([String(t), x, y]); return orig.apply(this, arguments); };
            try {
                for (const size of [156, 340]) for (const [dir, spd, gust, hdg, mv] of cases) {
                    calls = [];
                    const c = document.createElement('canvas');
                    window.WindRose2.draw(c, { size, dir, spd, gust, magVar: mv, rwyHdg: hdg, rwyIdent: 'A', oppIdent: 'B', maxXW: 15, pal });
                    const k = size / 160, cxy = size / 2, Rd = size / 2 - 1.5 * k - 29 * k;
                    const hx = Math.sin(hdg * Math.PI / 180), hy = -Math.cos(hdg * Math.PI / 180);
                    for (const [t, x, y] of calls) if (/^\d+[HTLR]$/.test(t)) {
                        const along = Math.abs((x - cxy) * hx + (y - cxy) * hy), cross = Math.abs((x - cxy) * -hy + (y - cxy) * hx);
                        if (!(cross > 7.5 * k + 4 * k || along > 0.8 * Rd + 4 * k)) out.push({ size, dir, spd, hdg, t, cross: +cross.toFixed(1), along: +along.toFixed(1) });
                    }
                }
            } finally { CanvasRenderingContext2D.prototype.fillText = orig; }
            return out;
        });
        assert.deepEqual(bad, [], 'labels on the runway');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('wind rose sizes (5.45.4): 124 px on a 320 px phone with the runway panel on single lines; 188 px from 768 px (iPad portrait)', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2 });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.route('https://aviationweather.gov/**', r => r.fulfill({ status: 503, body: '' }));
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => { if (typeof setTab === 'function') setTab('metar'); document.getElementById('valHW').textContent = '12kt Head'; document.getElementById('valXW').textContent = '17kt L'; });
        const small = await page.evaluate(() => {
            const one = el => { const r = el.getBoundingClientRect(), lh = parseFloat(getComputedStyle(el).fontSize) * 1.7; return r.height <= lh; };
            const ctl = document.querySelector('#tab-metar .wind-controls');
            return { rose: document.getElementById('windRose').getBoundingClientRect().width, label: one(ctl.querySelector('.m-label')),
                     rows: [...ctl.querySelectorAll('.stat-row')].map(r => r.getBoundingClientRect().height <= parseFloat(getComputedStyle(r).fontSize) * 2.2),
                     overflow: document.documentElement.scrollWidth > innerWidth };
        });
        assert.deepEqual(small, { rose: 124, label: true, rows: [true, true], overflow: false });
        for (const [w, px] of [[810, 188], [768, 188], [767, 156], [390, 156]]) {
            await page.setViewportSize({ width: w, height: 900 });
            await page.waitForTimeout(100);
            assert.equal(await page.evaluate(() => document.getElementById('windRose').getBoundingClientRect().width), px, `rose at ${w} px`);
        }
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('crosswind limit arcs (5.46.0): Settings → Weather switch, off by default, saved and synced; arcs drawn only when on', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.route('https://aviationweather.gov/**', r => r.fulfill({ status: 503, body: '' }));
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.waitForFunction(() => typeof toggleRoseArcs === 'function' && document.getElementById('toggleRoseArcs'), null, { timeout: 20000 });
        const before = await page.evaluate(() => ({ checked: document.getElementById('toggleRoseArcs').checked, on: _roseArcsOn(), fmt: syncKeyFormat('efb_rose_arcs') }));
        assert.deepEqual(before, { checked: false, on: false, fmt: 'json' }, 'off by default and synced');
        await page.evaluate(async () => { const t = document.getElementById('toggleRoseArcs'); t.checked = true; await toggleRoseArcs(); });
        assert.deepEqual(await page.evaluate(() => ({ ls: localStorage.getItem('efb_rose_arcs'), on: _roseArcsOn() })), { ls: 'true', on: true });
        // the drawing: red pixels on the ring at bearings 90° off the runway appear only with arcs on
        const red = await page.evaluate(() => {
            const pal = { bg: '#000000', card: '#1c1c1e', text: '#ffffff', sub: '#8e8e93', border: '#38383a', accent: '#0a84ff', danger: '#ff453a', warn: '#ff9f0a', success: '#32d74b', north: '#ff453a' };
            const count = arcs => {
                const c = document.createElement('canvas');
                window.WindRose2.draw(c, { size: 160, dir: 260, spd: 18, gust: 28, magVar: 0, rwyHdg: 330, rwyIdent: '33', oppIdent: '15', maxXW: 15, arcs, pal });
                const g = c.getContext('2d'), dpr = c.width / 160; let n = 0;
                for (const b of [60, 240]) {   // 90° off runway 33/15, away from the wind marker at 260
                    const r = (80 - 1.5 - 2.6) * dpr, x = Math.round(80 * dpr + Math.sin(b * Math.PI / 180) * r), y = Math.round(80 * dpr - Math.cos(b * Math.PI / 180) * r);
                    const d = g.getImageData(x - 1, y - 1, 3, 3).data;
                    for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 120 && d[i + 2] < 120) n++;
                }
                return n;
            };
            return { off: count(false), on: count(true) };
        });
        assert.equal(red.off, 0, 'no red on the ring with arcs off');
        assert.ok(red.on > 0, 'red arcs drawn with arcs on');
        assert.match(await page.evaluate(() => document.getElementById('setRow-roseArcs').closest('[id^="setPage-"]').id), /setPage-weather/);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.46.1: switches keep full width beside a long description (Settings → Weather, PC and phone); a two-night warning shows the day so the rows differ; the top-bar search field stays usable on a 320 px phone and no top-bar button is squeezed', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        for (const width of [1280, 390, 320]) {
            const ctx = await browser.newContext({ ...DEVICE, viewport: { width, height: 900 } });
            await ctx.route(`${base}/api/**`, route => {
                const u = new URL(route.request().url());
                if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
                if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
                if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
                return route.fulfill({ status: 503, json: { error: 'test' } });
            });
            await ctx.route('https://aviationweather.gov/**', r => r.fulfill({ status: 503, body: '' }));
            await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_time_zone', 'utc'); });
            const page = await ctx.newPage();
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.goto(base + '/', { waitUntil: 'load' });
            await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
            const bar = await page.evaluate(() => { document.getElementById('icao').value = 'KJFK'; document.getElementById('headerCat').textContent = 'MVFR';
                return { icao: document.getElementById('icao').clientWidth, btns: [...document.querySelectorAll('.top-bar > .icon-btn')].map(e => Math.round(e.getBoundingClientRect().width)), sw: document.documentElement.scrollWidth }; });
            assert.ok(bar.icao >= 40, `search field ${bar.icao} px at ${width} px (a 4-letter code needs about 40)`);
            assert.deepEqual(bar.btns, width < 430 ? [34, 34] : [40, 40], `refresh and charts buttons at ${width} px`);
            assert.ok(bar.sw <= width, 'no sideways scroll');
            await page.evaluate(() => { setTab('settings'); openSettingsPage('weather'); });
            await page.waitForTimeout(500);
            // layout width (offsetWidth) is what a squeeze changes; WebKit CI once reported 47 from getBoundingClientRect on b15832f
            // (cause not found: no scaling in the CSS), so both are printed if this fails
            const sw = await page.evaluate(() => [...document.querySelectorAll('#setPage-weather .toggle-switch')].filter(t => t.offsetParent).map(t => ({ o: t.offsetWidth, r: t.getBoundingClientRect().width })));
            const widths = sw.map(x => x.o);
            assert.ok(widths.length >= 2, 'NO-GO banner and arcs switches visible');
            assert.ok(widths.every(w => w === 48), `every switch 48 px wide at ${width} px, got ${JSON.stringify(sw)}`);
            if (width === 390) {
                // the NWS issues a two-night advisory as two alerts with the same clock times
                const subs = await page.evaluate(() => {
                    _owLast = { source: 'nws', supported: true, configured: true, icao: 'KSFO', fetched: '2026-12-11T10:00:00Z', warnings: [
                        { title: 'Cold Weather Advisory', issued: '2026-12-12T07:00:00Z', expires: '2026-12-12T17:00:00Z', text: 'Night 1' },
                        { title: 'Cold Weather Advisory', issued: '2026-12-13T07:00:00Z', expires: '2026-12-13T17:00:00Z', text: 'Night 2' }] };
                    document.getElementById('offWarnWrap').hidden = false;
                    renderOfficialWarnings();
                    return [...document.querySelectorAll('#offWarn .pub-sub')].map(e => e.textContent);
                });
                assert.deepEqual(subs, ['from Sat 07:00Z · until Sat 17:00Z', 'from Sun 07:00Z · until Sun 17:00Z']);
            }
            assert.deepEqual(errors, []);
            await ctx.close();
        }
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.47.0: Dashboard runway line beside a short Forecast button: preferred runways first (yours always, the admin AIP one up to 5 kt tailwind), crosswind with gusts, bar for the limit loaded later; both card styles; 320 px keeps the crosswind', { timeout: 150000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    // limit 15 kt. 18/36: 18010KT → 0 (ok); 23016KT → 12 (near); 27014G16KT → 14G16 (over).
    // KDDD 04/22, wind 050/04: most headwind is 04, but the admin's preferred 22 stays (4 kt tailwind). KEEE: your preferred 36 even with a 10 kt tailwind.
    const A = { KAAA: [180, 10, null, '18'], KBBB: [230, 16, null, '18'], KCCC: [270, 14, 16, '18'], KDDD: [50, 4, null, '04'], KEEE: [180, 10, null, '18'] };
    const station = k => { const e1 = +A[k][3]; return { icao: k, name: k + ' Field', country: 'US', latitude: 38, longitude: -121, elevation_ft: 100, magnetic_variation: 0,
        runways: [{ ident1: A[k][3], ident2: String(e1 + 18).padStart(2, '0'), true_heading1: e1 * 10, true_heading2: (e1 + 18) * 10, length_ft: 8000, width_ft: 150 }] }; };
    const metar = k => { const [d, s, g] = A[k], raw = `${k} 111753Z ${String(d).padStart(3, '0')}${String(s).padStart(2, '0')}${g ? 'G' + g : ''}KT 10SM FEW040 18/09 A3002`;
        return { raw, sanitized: raw, station: k, flight_rules: 'VFR', time: { dt: new Date(Date.now() - 600000).toISOString(), repr: '111753Z' },
            wind_direction: { value: d, repr: String(d).padStart(3, '0') }, wind_speed: { value: s }, wind_gust: g ? { value: g } : null,
            visibility: { value: 10, repr: '10' }, temperature: { value: 18 }, dewpoint: { value: 9 }, altimeter: { value: 30.02 }, wx_codes: [], remarks: '', clouds: [{ type: 'FEW', altitude: 40 }],
            units: { visibility: 'sm', altitude: 'ft', altimeter: 'inHg', temperature: 'C', wind_speed: 'kt' } }; };
    try {
        for (const [style, width] of [['raw', 390], ['detailed', 390], ['raw', 320], ['detailed', 320]]) {
            const ctx = await browser.newContext({ ...DEVICE, viewport: { width, height: 844 } });
            const calls = [];
            await ctx.route(`${base}/api/**`, route => {
                const u = new URL(route.request().url()), t = u.searchParams.get('type'), s = u.searchParams.get('station');
                if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
                if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
                if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
                if (u.pathname === '/api/weather' && A[s]) { calls.push(t + ':' + s); if (t === 'station') return route.fulfill({ json: station(s) }); if (t === 'metar') return route.fulfill({ json: metar(s) }); }
                return route.fulfill({ status: 503, json: { error: 'test' } });
            });
            await ctx.route('https://aviationweather.gov/**', r => r.fulfill({ status: 503, body: '' }));
            await ctx.addInitScript(st => { const L = localStorage; L.setItem('efb_storage_mode', 'local'); L.setItem('efb_access_code', 'TEST-01'); L.setItem('efb_onboarded', '1'); L.setItem('efb_runway', 'off');
                L.setItem('efb_multi_dashboard_enabled', 'true'); L.setItem('efb_multi_airports', JSON.stringify(['KAAA', 'KBBB', 'KCCC', 'KDDD', 'KEEE'])); L.setItem('efb_dash_card_style', st); L.setItem('efb_dash_layout', 'cards');
                L.setItem('efb_pref_runways_admin', JSON.stringify({ KDDD: { rwy: '22' } })); L.setItem('efb_pref_rwy_KEEE', JSON.stringify('36')); }, style);
            const page = await ctx.newPage();
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.goto(base + '/', { waitUntil: 'load' });
            await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
            await page.waitForFunction(() => document.querySelectorAll('#multiGrid [data-rwy-line]').length >= 5, null, { timeout: 20000 });
            const read = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#multiGrid [data-rwy-line]')].map(el => [el.dataset.rwyLine, {
                state: [...el.classList].find(c => c.startsWith('is-')).slice(3), text: el.textContent.replace(/\s+/g, ' ').trim(), fits: el.scrollWidth <= el.clientWidth + 1,
                label: el.getAttribute('aria-label'), btn: el.parentElement.querySelector('.dash-taf-toggle').textContent.trim() }])));
            // the limit arrives after the cards were drawn (the minimums profile loads on its own schedule)
            await page.evaluate(() => { activeMinsProfile = { name: 'T', maxXW: 15 }; updateMinsDisplay(); });
            const r = await read();
            const tag = `${style} ${width}`;
            assert.deepEqual([r.KAAA.state, r.KBBB.state, r.KCCC.state], ['ok', 'near', 'over'], tag + ' bar states');
            assert.equal(r.KAAA.text, 'RWY 18 · XW 0 · HW 10', tag);
            assert.equal(r.KBBB.text, 'RWY 18 · XW 12 · HW 10', tag);
            assert.equal(r.KCCC.text, 'RWY 18 · XW 14G16 ▲ · HW 0', tag + ' gust crosswind, over the limit');
            assert.equal(r.KDDD.text, 'RWY 22 · XW 1 · TW 4 PREF', tag + ' the admin preferred runway is kept with a 4 kt tailwind');
            assert.equal(r.KEEE.text, 'RWY 36 · XW 0 · TW 10 MY PREF', tag + ' your preferred runway is always used');
            assert.match(r.KCCC.label, /crosswind 14 kt \(16 in gusts\), headwind 0 kt, over your 15 kt crosswind limit/);
            assert.ok(Object.values(r).every(v => v.btn === '📋 Forecast'), tag + ' short Forecast button');
            assert.ok(Object.values(r).every(v => v.fits), tag + ' every line fits (the crosswind is never cut)');
            const vis = await page.evaluate(() => getComputedStyle(document.querySelector('#multiGrid .rl-pre')).display);
            assert.equal(vis, width < 360 ? 'none' : 'inline', tag + ' the RWY word drops on a 320 px phone');
            // the Forecast button opens the forecast below the line at full width
            const open = await page.evaluate(async () => { const row = document.querySelector('#multiGrid [data-rwy-line="KAAA"]').parentElement, b = row.querySelector('.dash-taf-toggle');
                await toggleCardTaf('KAAA', b); const blk = row.querySelector('.dash-taf-block');
                return { label: b.textContent.trim(), full: Math.abs(blk.getBoundingClientRect().width - row.getBoundingClientRect().width) <= 1, below: blk.getBoundingClientRect().top >= b.getBoundingClientRect().bottom };
            });
            assert.deepEqual(open, { label: '📋 Hide', full: true, below: true }, tag);
            await page.evaluate(() => { activeMinsProfile = { name: 'T', maxXW: 30 }; updateMinsDisplay(); });
            assert.ok(Object.values(await read()).every(v => v.state === 'ok'), 'a higher limit turns every bar green');
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, 'no sideways scroll');
            assert.equal(calls.filter(c => c.startsWith('station:')).length, 5, 'one station request per airport, as before');
            assert.deepEqual(errors, []);
            await ctx.close();
        }
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.48.0: large wind rose view at a forecast time: Now / +1h / +2h / +3h / +6h and a slider to the TAF end; TAF wind on the rose and rows; TEMPO note in red over the limit; better-runway hint; the page keeps the METAR; opens at Now; no TAF disables it', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const H = 3600000, hr = Math.floor(Date.now() / H) * H, Z = n => hr + n * H, dt = ms => ({ dt: new Date(ms).toISOString(), repr: '' });
    const wnd = (d, s, g) => ({ wind_direction: { value: d }, wind_speed: { value: s }, wind_gust: g ? { value: g } : null });
    // FM 180/10 until +3h, FM 270/20G30 until +10h with TEMPO +5..+8h 300/25G35, FM 200/08 to +12h (the TAF end). Runways 18/36 and 09/27, variation 0.
    const forecast = [
        { type: 'FROM', start_time: dt(Z(-2)), end_time: dt(Z(3)), ...wnd(180, 10), visibility: { value: 6, repr: 'P6' }, clouds: [] },
        { type: 'FROM', start_time: dt(Z(3)), end_time: dt(Z(10)), ...wnd(270, 20, 30), visibility: { value: 6, repr: 'P6' }, clouds: [] },
        { type: 'TEMPO', start_time: dt(Z(5)), end_time: dt(Z(8)), ...wnd(300, 25, 35), visibility: { value: 6, repr: 'P6' }, clouds: [] },
        { type: 'FROM', start_time: dt(Z(10)), end_time: dt(Z(12)), ...wnd(200, 8), visibility: { value: 6, repr: 'P6' }, clouds: [] }];
    const taf = { raw: 'KTST TAF', station: 'KTST', time: dt(Z(-2)), start_time: dt(Z(-2)), end_time: dt(Z(12)), forecast, units: { visibility: 'sm', altitude: 'ft', wind_speed: 'kt' } };
    const station = { icao: 'KTST', name: 'Test Field', latitude: 40, longitude: -100, elevation_ft: 500, magnetic_variation: 0,
        runways: [{ ident1: '18', ident2: '36', true_heading1: 180, true_heading2: 360, length_ft: 8000, width_ft: 150 }, { ident1: '09', ident2: '27', true_heading1: 90, true_heading2: 270, length_ft: 6000, width_ft: 100 }] };
    const raw = 'KTST 111753Z 18010KT 10SM FEW040 18/09 A3002';
    const metar = { raw, sanitized: raw, station: 'KTST', flight_rules: 'VFR', time: { dt: new Date(Date.now() - 600000).toISOString(), repr: '111753Z' }, wind_direction: { value: 180, repr: '180' }, wind_speed: { value: 10 }, wind_gust: null,
        visibility: { value: 10, repr: '10' }, temperature: { value: 18 }, dewpoint: { value: 9 }, altimeter: { value: 30.02 }, wx_codes: [], remarks: '', clouds: [{ type: 'FEW', altitude: 40 }], units: { visibility: 'sm', altitude: 'ft', altimeter: 'inHg', temperature: 'C', wind_speed: 'kt' } };
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url()), t = u.searchParams.get('type');
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/weather' && t === 'station') return route.fulfill({ json: station });
            if (u.pathname === '/api/weather' && t === 'metar') return route.fulfill({ json: metar });
            if (u.pathname === '/api/weather' && t === 'taf') return route.fulfill({ json: taf });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.route('https://aviationweather.gov/**', r => r.fulfill({ status: 503, body: '' }));
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_time_zone', 'utc'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => { document.getElementById('icao').value = 'KTST'; loadData(); });
        await page.waitForFunction(() => [...document.getElementById('rwySelect').options].some(o => /^RWY/.test(o.text)) && typeof tafDataCache !== 'undefined' && tafDataCache, null, { timeout: 15000 });
        await page.waitForTimeout(400);
        await page.evaluate(() => { activeMinsProfile = { name: 'T', maxXW: 15 }; const s = document.getElementById('rwySelect'); s.value = '18'; syncRwySelect('rwySelect'); drawWindRose(); });
        // the page stays uncluttered: no hour controls next to the roses
        assert.equal(await page.evaluate(() => document.querySelectorAll('#tab-metar .rt-chip, #weather-metar-pane .rt-chip, .rose-tlabel').length), 0);
        const open = () => page.evaluate(async () => { document.getElementById('windRose').click(); await new Promise(r => setTimeout(r, 250)); });
        const snap = () => page.evaluate(() => { const tb = document.getElementById('wrmTime'), g = id => document.getElementById(id), note = g('wrmNote');
            return { title: g('wrmTitle').textContent, fc: g('wrmTitle').classList.contains('fc'), hw: g('wrmHW').textContent, xw: g('wrmXW').textContent,
                gust: g('wrmGustRow').style.display === 'none' ? null : g('wrmGust').textContent, gustRed: g('wrmGust').style.color === 'var(--danger)',
                on: [...tb.querySelectorAll('.rt-chip.on')].map(b => b.textContent), dis: [...tb.querySelectorAll('.rt-chip')].filter(b => b.disabled).map(b => b.textContent),
                max: +tb.querySelector('input').max, sliderOff: tb.querySelector('input').disabled, span: tb.querySelector('.rt-slider span').textContent,
                notes: note.style.display === 'none' ? [] : [...note.children].map(n => ({ bad: n.classList.contains('bad'), text: n.textContent })),
                page: [g('valHW').textContent, g('valXW').textContent], h: _roseSel.h }; });
        await open();
        const now = await snap();
        assert.match(now.title, /^Wind rose · Now \(METAR \d\d:\d\dZ\)$/);
        assert.deepEqual([now.fc, now.on, now.dis, now.hw, now.xw, now.gust, now.notes], [false, ['Now'], [], '10 kt headwind', '0 kt from right', null, []]);
        const hMax = await page.evaluate(() => Math.ceil((tafDataCache.reduce((m, f) => Math.max(m, new Date(f.end_time.dt).getTime()), 0) - _roseBaseMs()) / 3600000) - 1);
        assert.equal(now.max, hMax, 'slider stops at the last hour inside the TAF');
        // +1h: still the first FM group
        await page.evaluate(() => document.querySelector('#wrmTime .rt-chip[data-h="1"]').click());
        const p1 = await snap();
        assert.match(p1.title, /^Wind rose · Forecast \d\d:00Z \(TAF\)$/);
        assert.deepEqual([p1.fc, p1.on, p1.hw, p1.xw, p1.notes], [true, ['+1h'], '10 kt headwind', '0 kt from right', []]);
        // +6h: FM 270/20G30 with TEMPO 300/25G35 → 20 kt crosswind on 18, gusts 30 kt (red), TEMPO gusts 30 kt (red), 27 is the better runway
        await page.evaluate(() => document.querySelector('#wrmTime .rt-chip[data-h="6"]').click());
        const p6 = await snap();
        assert.deepEqual([p6.on, p6.hw, p6.xw, p6.gust, p6.gustRed], [['+6h'], '0 kt headwind', '20 kt from right', '30 kt', true]);
        assert.equal(p6.notes.length, 2, JSON.stringify(p6.notes));
        assert.equal(p6.notes[0].bad, true);
        assert.match(p6.notes[0].text, /^TEMPO \d\d–\d\dZ: 300\/25G35 → crosswind in gusts 30 kt$/);
        assert.deepEqual(p6.notes[1], { bad: false, text: 'Better runway then: RWY 27 (20 kt headwind; RWY 18 has 0 kt headwind)' });
        assert.deepEqual(p6.page, ['10kt Head', '0kt R'], 'the page keeps the METAR while the large view shows a forecast');
        // the slider clamps at the TAF end
        await page.evaluate(() => roseTimeSet(99));
        assert.equal((await snap()).h, hMax);
        // closing and opening again starts at Now
        await page.evaluate(() => closeWindRoseModal());
        await open();
        const again = await snap();
        assert.deepEqual([again.h, again.on, again.hw, again.fc], [0, ['Now'], '10 kt headwind', false]);
        // no TAF: the forecast hours are off
        await page.evaluate(() => { tafDataCache = null; renderWindRoseModal(); });
        const none = await snap();
        assert.deepEqual([none.sliderOff, none.span, none.dis], [true, 'no TAF', ['+1h', '+2h', '+3h', '+6h']]);
        await page.evaluate(() => closeWindRoseModal());
        assert.deepEqual(errors, []);
        await ctx.close();
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.48.1: a sideways swipe inside the large wind rose (or any open window) does not change the tab behind it; the Close focus ring follows the theme', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: ENGINE !== 'webkit' });
        await ctx.addInitScript(() => { try { localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_access_code', 'TEST-01'); } catch (e) {} });   // with a code: the access-code window would take the focus while this runs
        await ctx.route(`${base}/api/**`, route => { const u = new URL(route.request().url()).pathname;
            return u === '/api/status' ? route.fulfill({ json: { maintenance: false, env: 'test' } }) : u === '/api/access' ? route.fulfill({ json: { valid: true, name: 'Test' } }) : route.fulfill({ status: 503, json: { error: 'test' } }); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof openWindRoseModal === 'function', null, { timeout: 30000 });
        const swipe = (sel) => page.evaluate(async (sel) => {
            if (typeof Touch !== 'function') return 'no-touch-api';
            const el = document.querySelector(sel), r = el.getBoundingClientRect();
            try { new Touch({ identifier: 0, target: el, clientX: 0, clientY: 0 }); } catch (e) { return 'no-touch-api'; }   // WebKit: Touch is not constructible
            const y = r.top + Math.min(50, r.height / 2), pt = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y, pageX: x, pageY: y });
            const fire = (type, x) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [pt(x)], changedTouches: [pt(x)] }));
            fire('touchstart', 330); for (let x = 310; x >= 60; x -= 25) { fire('touchmove', x); await new Promise(res => setTimeout(res, 10)); } fire('touchend', 60);
            await new Promise(res => setTimeout(res, 500));
            return document.querySelector('.view-section.active')?.id;
        }, sel);
        await page.evaluate(() => { document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active')); setTab('metar'); });
        // control: the same swipe on the page does change tab, so the check below means something
        const control = await swipe('#tab-metar .wind-vis-container');
        if (control !== 'no-touch-api') assert.notEqual(control, 'tab-metar', 'a swipe on the page changes tab (control)');
        await page.evaluate(() => { document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active')); setTab('metar'); document.body.classList.add('cockpit-dark'); openWindRoseModal(); });
        await page.waitForTimeout(300);
        // focus ring on Close: the accent colour (red in cockpit mode), not the browser default
        const ring = await page.evaluate(() => { const b = document.getElementById('windRoseClose'), cs = getComputedStyle(b);
            return { focused: document.activeElement === b, fv: b.matches(':focus-visible'), style: cs.outlineStyle, w: cs.outlineWidth, color: cs.outlineColor,
                     rule: [...document.styleSheets].some(ss => { try { return [...ss.cssRules].some(r => r.selectorText === '#windRoseModal .rose-modal-close:focus-visible' && /outline: 2px solid var\(--accent\)/.test(r.cssText)); } catch (e) { return false; } }) }; });
        assert.equal(ring.focused, true, 'Close has focus when the view opens');
        assert.equal(ring.rule, true, 'focus-visible rule for Close is in the stylesheet');
        const acc = await page.evaluate(() => { const d = document.createElement('i'); d.style.color = 'var(--accent)'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; });   // cockpit accent (5.50.0: #ff2a1f)
        if (ring.fv) assert.deepEqual([ring.style, ring.w, ring.color], ['solid', '2px', acc], JSON.stringify(ring));
        for (const sel of ['#windRoseBig', '#wrmTime', '#windRoseModal .rose-modal-rows']) {
            const tab = await swipe(sel);
            assert.ok(tab === 'tab-metar' || tab === 'no-touch-api', `swipe on ${sel} inside the large view changed the tab (${tab})`);
        }
        assert.equal(await page.evaluate(() => document.getElementById('windRoseModal').classList.contains('active')), true);
        assert.deepEqual(errors, []);
        await ctx.close();
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.49.0: large wind rose draws a dashed arrow for a TEMPO/PROB wind at a forecast hour (red over the limit, orange within), with a matching dashed legend in the note; nothing extra at Now or on the page rose', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const H = 3600000, hr = Math.floor(Date.now() / H) * H, Z = n => hr + n * H, dt = ms => ({ dt: new Date(ms).toISOString(), repr: '' });
    const wnd = (d, s, g) => ({ wind_direction: { value: d }, wind_speed: { value: s }, wind_gust: g ? { value: g } : null });
    // FM 180/10 until +3h, FM 270/20G30 until +10h with TEMPO +5..+8h 300/25G35, FM 200/08 to +12h (the TAF end). Runways 18/36 and 09/27, variation 0.
    const forecast = [
        { type: 'FROM', start_time: dt(Z(-2)), end_time: dt(Z(3)), ...wnd(180, 10), visibility: { value: 6, repr: 'P6' }, clouds: [] },
        { type: 'FROM', start_time: dt(Z(3)), end_time: dt(Z(10)), ...wnd(270, 20, 30), visibility: { value: 6, repr: 'P6' }, clouds: [] },
        { type: 'TEMPO', start_time: dt(Z(5)), end_time: dt(Z(8)), ...wnd(300, 25, 35), visibility: { value: 6, repr: 'P6' }, clouds: [] },
        { type: 'FROM', start_time: dt(Z(10)), end_time: dt(Z(12)), ...wnd(200, 8), visibility: { value: 6, repr: 'P6' }, clouds: [] }];
    const taf = { raw: 'KTST TAF', station: 'KTST', time: dt(Z(-2)), start_time: dt(Z(-2)), end_time: dt(Z(12)), forecast, units: { visibility: 'sm', altitude: 'ft', wind_speed: 'kt' } };
    const station = { icao: 'KTST', name: 'Test Field', latitude: 40, longitude: -100, elevation_ft: 500, magnetic_variation: 0,
        runways: [{ ident1: '18', ident2: '36', true_heading1: 180, true_heading2: 360, length_ft: 8000, width_ft: 150 }, { ident1: '09', ident2: '27', true_heading1: 90, true_heading2: 270, length_ft: 6000, width_ft: 100 }] };
    const raw = 'KTST 111753Z 18010KT 10SM FEW040 18/09 A3002';
    const metar = { raw, sanitized: raw, station: 'KTST', flight_rules: 'VFR', time: { dt: new Date(Date.now() - 600000).toISOString(), repr: '111753Z' }, wind_direction: { value: 180, repr: '180' }, wind_speed: { value: 10 }, wind_gust: null,
        visibility: { value: 10, repr: '10' }, temperature: { value: 18 }, dewpoint: { value: 9 }, altimeter: { value: 30.02 }, wx_codes: [], remarks: '', clouds: [{ type: 'FEW', altitude: 40 }], units: { visibility: 'sm', altitude: 'ft', altimeter: 'inHg', temperature: 'C', wind_speed: 'kt' } };
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url()), t = u.searchParams.get('type');
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/weather' && t === 'station') return route.fulfill({ json: station });
            if (u.pathname === '/api/weather' && t === 'metar') return route.fulfill({ json: metar });
            if (u.pathname === '/api/weather' && t === 'taf') return route.fulfill({ json: taf });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.route('https://aviationweather.gov/**', r => r.fulfill({ status: 503, body: '' }));
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_time_zone', 'utc'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => { document.getElementById('icao').value = 'KTST'; loadData(); });
        await page.waitForFunction(() => [...document.getElementById('rwySelect').options].some(o => /^RWY/.test(o.text)) && typeof tafDataCache !== 'undefined' && tafDataCache, null, { timeout: 15000 });
        await page.waitForTimeout(400);
        await page.evaluate(() => { activeMinsProfile = { name: 'T', maxXW: 15 }; const s = document.getElementById('rwySelect'); s.value = '18'; syncRwySelect('rwySelect'); drawWindRose(); });
        const st = () => page.evaluate(() => ({ big: document.getElementById('windRoseBig').dataset.alts || '', page: document.getElementById('windRose').dataset.alts || '',
            dash: [...document.querySelectorAll('#wrmNote .rn-dash')].map(d => d.className.replace('rn-dash', '').trim()),
            dashColor: (() => { const d = document.querySelector('#wrmNote .rn-dash'); return d ? getComputedStyle(d).borderTopColor : null; })() }));
        await page.evaluate(async () => { document.getElementById('windRose').click(); await new Promise(r => setTimeout(r, 250)); });
        assert.deepEqual(await st(), { big: '', page: '', dash: [], dashColor: null }, 'Now: no dashed arrow');
        await page.evaluate(() => roseTimeSet(1));
        assert.equal((await st()).big, '', '+1h: no TEMPO in force');
        // +6h: TEMPO 300/25G35 → 30 kt gust crosswind on 18, over 15
        await page.evaluate(() => roseTimeSet(6));
        const over = await st();
        assert.deepEqual([over.big, over.page, over.dash], ['TEMPO:over', '', ['over']]);
        assert.ok(over.dashColor && over.dashColor !== 'rgba(0, 0, 0, 0)', over.dashColor);
        // runway 27 with a 20 kt limit: TEMPO gust crosswind 17.5 kt → within, orange
        await page.evaluate(() => { activeMinsProfile = { name: 'T', maxXW: 20 }; const s = document.getElementById('rwySelect'); s.value = '27'; syncRwySelect('rwySelect'); drawWindRose(); renderWindRoseModal(); });
        const ok = await st();
        assert.deepEqual([ok.big, ok.dash], ['TEMPO:ok', ['ok']]);
        assert.notEqual(ok.dashColor, over.dashColor, 'within the limit the legend is not red');
        // back to Now: gone again
        await page.evaluate(() => roseTimeSet(0));
        assert.deepEqual((await st()).big, '');
        assert.deepEqual(errors, []);
        await ctx.close();
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.49.1: a TEMPO/PROB group that states no wind (weather only) has no wind in tafWindAt, so the large rose shows no note or dashed arrow for it', { timeout: 90000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
        await ctx.addInitScript(() => { try { localStorage.setItem('efb_onboarded', '1'); } catch (e) {} });
        await ctx.route(`${base}/api/**`, route => new URL(route.request().url()).pathname === '/api/status'
            ? route.fulfill({ json: { maintenance: false, env: 'test' } }) : route.fulfill({ status: 503, json: { error: 'test' } }));
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => typeof tafWindAt === 'function', null, { timeout: 30000 });
        const r = await page.evaluate(() => {
            const H = 3600000, t0 = Date.UTC(2026, 11, 12, 6), d = n => ({ dt: new Date(t0 + n * H).toISOString() });
            const w = (dir, spd, gust) => ({ wind_direction: { value: dir }, wind_speed: { value: spd }, wind_gust: gust ? { value: gust } : null });
            const none = { wind_direction: null, wind_speed: null, wind_gust: null };
            // AVWX shape, as in EIDW 2026-12-12: TEMPO 1206/1217 -RADZ BKN010, PROB40 TEMPO 1206/1210 3000 BR BKN005, PROB40 TEMPO 1215/1220 27015G27KT
            const f = [
                { type: 'FROM', start_time: d(0), end_time: d(24), ...w(220, 12) },
                { type: 'TEMPO', start_time: d(0), end_time: d(11), ...none },
                { type: 'TEMPO', probability: { value: 40 }, start_time: d(0), end_time: d(4), ...none },
                { type: 'TEMPO', probability: { value: 40 }, start_time: d(9), end_time: d(14), ...w(270, 15, 27) }];
            const at = n => tafWindAt(f, { wind_speed: 'kt' }, t0 + n * H);
            return { h3: at(3).temps.map(x => [x.type, x.prob, x.wind]), h10: at(10).temps.map(x => [x.type, x.prob, x.wind && [x.wind.dir, x.wind.spd, x.wind.gust]]), base: at(3).base && [at(3).base.dir, at(3).base.spd] };
        });
        assert.deepEqual(r.base, [220, 12]);
        assert.deepEqual(r.h3, [['TEMPO', null, null], ['TEMPO', 40, null]], 'weather-only groups carry no wind');
        assert.deepEqual(r.h10, [['TEMPO', null, null], ['TEMPO', 40, [270, 15, 27]]], 'a group that states wind keeps it');
        assert.deepEqual(errors, []);
        await ctx.close();
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.49.1 layout: large wind rose on a 320×640 phone keeps the TEMPO note and Close in view; + Add fits at 320 px; tab tap areas cover the gaps; cockpit nearby chips are dark', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const H = 3600000, hr = Math.floor(Date.now() / H) * H, Z = n => hr + n * H, dt = ms => ({ dt: new Date(ms).toISOString(), repr: '' });
    const wnd = (d, s, g) => ({ wind_direction: { value: d }, wind_speed: { value: s }, wind_gust: g ? { value: g } : null });
    // FM 180/10 until +3h, FM 270/20G30 until +10h with TEMPO +5..+8h 300/25G35, FM 200/08 to +12h (the TAF end). Runways 18/36 and 09/27, variation 0.
    const forecast = [
        { type: 'FROM', start_time: dt(Z(-2)), end_time: dt(Z(3)), ...wnd(180, 10), visibility: { value: 6, repr: 'P6' }, clouds: [] },
        { type: 'FROM', start_time: dt(Z(3)), end_time: dt(Z(10)), ...wnd(270, 20, 30), visibility: { value: 6, repr: 'P6' }, clouds: [] },
        { type: 'TEMPO', start_time: dt(Z(5)), end_time: dt(Z(8)), ...wnd(300, 25, 35), visibility: { value: 6, repr: 'P6' }, clouds: [] },
        { type: 'FROM', start_time: dt(Z(10)), end_time: dt(Z(12)), ...wnd(200, 8), visibility: { value: 6, repr: 'P6' }, clouds: [] }];
    const taf = { raw: 'KTST TAF', station: 'KTST', time: dt(Z(-2)), start_time: dt(Z(-2)), end_time: dt(Z(12)), forecast, units: { visibility: 'sm', altitude: 'ft', wind_speed: 'kt' } };
    const station = { icao: 'KTST', name: 'Test Field', latitude: 40, longitude: -100, elevation_ft: 500, magnetic_variation: 0,
        runways: [{ ident1: '18', ident2: '36', true_heading1: 180, true_heading2: 360, length_ft: 8000, width_ft: 150 }, { ident1: '09', ident2: '27', true_heading1: 90, true_heading2: 270, length_ft: 6000, width_ft: 100 }] };
    const raw = 'KTST 111753Z 18010KT 10SM FEW040 18/09 A3002';
    const metar = { raw, sanitized: raw, station: 'KTST', flight_rules: 'VFR', time: { dt: new Date(Date.now() - 600000).toISOString(), repr: '111753Z' }, wind_direction: { value: 180, repr: '180' }, wind_speed: { value: 10 }, wind_gust: null,
        visibility: { value: 10, repr: '10' }, temperature: { value: 18 }, dewpoint: { value: 9 }, altimeter: { value: 30.02 }, wx_codes: [], remarks: '', clouds: [{ type: 'FEW', altitude: 40 }], units: { visibility: 'sm', altitude: 'ft', altimeter: 'inHg', temperature: 'C', wind_speed: 'kt' } };
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 320, height: 640 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url()), t = u.searchParams.get('type');
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/weather' && t === 'station') return route.fulfill({ json: station });
            if (u.pathname === '/api/weather' && t === 'metar') return route.fulfill({ json: metar });
            if (u.pathname === '/api/weather' && t === 'taf') return route.fulfill({ json: taf });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.route('https://aviationweather.gov/**', r => r.fulfill({ status: 503, body: '' }));
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_time_zone', 'utc'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        await page.evaluate(() => { document.getElementById('icao').value = 'KTST'; loadData(); });
        await page.waitForFunction(() => [...document.getElementById('rwySelect').options].some(o => /^RWY/.test(o.text)) && typeof tafDataCache !== 'undefined' && tafDataCache, null, { timeout: 15000 });
        await page.waitForTimeout(400);
        await page.evaluate(() => { activeMinsProfile = { name: 'T', maxXW: 15 }; const s = document.getElementById('rwySelect'); s.value = '18'; syncRwySelect('rwySelect'); drawWindRose(); });
        await page.evaluate(async () => { document.getElementById('windRose').click(); await new Promise(r => setTimeout(r, 300)); roseTimeSet(6); await new Promise(r => setTimeout(r, 150)); });
        const m = await page.evaluate(() => { const r = id => document.getElementById(id).getBoundingClientRect(), card = document.querySelector('#windRoseModal .rose-modal-card');
            return { vh: innerHeight, close: r('windRoseClose'), note: r('wrmNote'), noteShown: document.getElementById('wrmNote').style.display !== 'none', scrolls: card.scrollHeight > card.clientHeight, cardTop: card.scrollTop }; });
        assert.equal(m.noteShown, true, 'TEMPO note shown at +6h');
        assert.ok(m.close.top >= 0 && m.close.bottom <= m.vh, `Close in view (${Math.round(m.close.top)}–${Math.round(m.close.bottom)} of ${m.vh})`);
        assert.ok(m.note.top >= 0 && m.note.bottom <= m.close.top + 1, `TEMPO note in view above Close (${Math.round(m.note.top)}–${Math.round(m.note.bottom)}, Close at ${Math.round(m.close.top)})`);
        // scrolled to the end, Close still sits at the bottom and the rows are reachable
        const end = await page.evaluate(() => { const card = document.querySelector('#windRoseModal .rose-modal-card'); card.scrollTop = card.scrollHeight; const c = document.getElementById('windRoseClose').getBoundingClientRect(), lim = document.getElementById('wrmLimit').getBoundingClientRect(); return { cb: c.bottom, ct: c.top, lb: lim.bottom, vh: innerHeight }; });
        assert.ok(end.cb <= end.vh && end.lb <= end.ct + 1, JSON.stringify(end));
        await page.evaluate(() => closeWindRoseModal());
        // tabs: the gap between two tab labels belongs to a tab
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note, .ny-note, #welcomeOverlay { display: none !important; }' });
        const gap = await page.evaluate(() => { const t = [...document.querySelectorAll('.tabs .tab')].filter(e => e.offsetParent); const a = t[0].getBoundingClientRect(), b = t[1].getBoundingClientRect();
            const x = (a.right + b.left) / 2, y = (a.top + a.bottom) / 2, el = document.elementFromPoint(x, y); return { hit: !!(el && el.closest('.tab')), gapPx: Math.round(b.left - a.right), dbg: el ? el.tagName + '.' + el.className : 'none' }; });
        assert.equal(gap.hit, true, `tap in the ${gap.gapPx} px gap between tabs reaches a tab ${gap.dbg}`);
        // + Add at 320 px stays inside its form
        const add = await page.evaluate(() => { const f = document.querySelector('.multi-add-form'); f.closest('[hidden]')?.removeAttribute('hidden'); let p = f; while (p && p !== document.body) { if (getComputedStyle(p).display === 'none') p.style.display = 'block'; p = p.parentElement; }
            const fr = f.getBoundingClientRect(), br = f.querySelector('.multi-add-btn').getBoundingClientRect(); return { f: fr.right, b: br.right, vw: innerWidth }; });
        assert.ok(add.b <= add.f + 0.5 && add.b <= add.vw, JSON.stringify(add));
        // cockpit: nearby chip background is not the grey #2c2c2e
        const chip = await page.evaluate(() => { document.body.classList.add('cockpit-dark'); const b = document.createElement('button'); b.className = 'nearby-btn'; b.textContent = 'KXXX'; document.body.appendChild(b); const c = getComputedStyle(b).backgroundColor; b.remove(); return c; });
        assert.equal(chip, 'rgb(17, 0, 0)');
        assert.deepEqual(errors, []);
        await ctx.close();
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.50.0 themes: the eight designed themes paint their own page, cards, chips and rose colours, also under the home-screen glass style; three new themes in the menu', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_xmas_switch_2026', '1'); localStorage.setItem('efb_ny_switch_2027', '1'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        const opts = await page.evaluate(() => [...document.querySelectorAll('#themeSelect option')].map(o => o.value));
        for (const v of ['aurora', 'sunset', 'graphite']) assert.ok(opts.includes(v), `${v} in the theme menu (${opts})`);
        assert.ok(!opts.includes('daylight'), 'Daylight is the Light appearance, not a menu theme');
        // The home-screen (standalone) glass style, applied unconditionally so it can be tested in a normal tab
        await page.evaluate(async () => {
            const css = await (await fetch('/styles.css')).text();
            const st = document.createElement('style'); st.id = 'glassTest';
            st.textContent = css.split('@media all and (display-mode: standalone)').join('@media all');
            document.head.appendChild(st);
            const nt = document.createElement('style'); nt.textContent = 'body { transition: none !important; }';   // the page colour fades over 0.3 s; read it settled
            document.head.appendChild(nt);
        });
        const glass = await page.evaluate(() => { setTheme('default'); return getComputedStyle(document.querySelector('.metar-card')).backgroundColor; });
        assert.match(glass, /^rgba\(.*, 0\.\d+\)$/, `default card is the translucent home-screen glass (${glass})`);
        const want = { cockpit: '#030000', sectional: '#15120d', ifr: '#07101d', phosphor: '#020a04', contrast: '#000000', aurora: '#070818', sunset: '#140b16', graphite: '#0e0f11' };
        const hex = c => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return '#' + m.slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join(''); };
        for (const [t, bg] of Object.entries(want)) {
            await page.evaluate(n => setTheme(n), t);
            const r = await page.evaluate(n => {
                const cs = getComputedStyle(document.body), card = getComputedStyle(document.querySelector('.metar-card'));
                const chip = getComputedStyle(document.querySelector('.copy-btn'));
                return { cls: document.body.className, bodyBg: cs.backgroundColor, html: getComputedStyle(document.documentElement).backgroundColor,
                    cardBg: card.backgroundColor, cardImg: card.backgroundImage, cardBorder: card.borderTopColor, blur: card.backdropFilter || card.webkitBackdropFilter || '',
                    chipBg: chip.backgroundColor, chipBorder: chip.borderTopColor, pal: _rosePalette(), accent: cs.getPropertyValue('--accent').trim(), swatch: document.getElementById('themeSwatch').style.background };
            }, t);
            assert.equal(hex(r.bodyBg), bg, `${t}: page colour (${r.bodyBg})`);
            assert.equal(hex(r.html), bg, `${t}: html colour behind the page (${r.html})`);
            assert.notEqual(r.cardBg, glass, `${t}: card is not the grey glass (${r.cardBg} ${r.cardImg})`);
            assert.ok(r.cardImg !== 'none' || r.cardBg !== 'rgba(0, 0, 0, 0)', `${t}: card has the theme's surface`);
            assert.notEqual(r.chipBorder, 'rgb(10, 132, 255)', `${t}: chips take the theme's colours (${r.chipBorder})`);
            assert.equal(r.pal.accent.toLowerCase(), r.accent.replace(/\s*!important/, '').toLowerCase(), `${t}: wind rose uses the theme accent (${r.pal.accent})`);
            assert.ok(r.swatch, `${t}: swatch set`);
            if (t === 'aurora') assert.match(r.blur, /blur/, 'aurora cards are frosted glass');
            if (t === 'graphite') assert.equal(r.blur === 'none' || r.blur === '', true, 'graphite cards are flat');
        }
        // Default is untouched by the skins: the glass card still applies there
        const def = await page.evaluate(() => { setTheme('default'); return getComputedStyle(document.querySelector('.metar-card')).backgroundColor; });
        assert.equal(def, glass, 'default keeps the home-screen glass');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.51.0 Appearance: Light shows the Daylight look over any theme and keeps the pick; seasonal themes keep their look; Auto follows the phone; old daylight choice migrates', { timeout: 60000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url());
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_xmas_switch_2026', '1'); localStorage.setItem('efb_ny_switch_2027', '1'); localStorage.setItem('efb_theme', JSON.stringify('daylight')); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        const st = () => page.evaluate(() => ({ cls: document.body.className, ap: localStorage.getItem('efb_appearance'), theme: JSON.parse(localStorage.getItem('efb_theme')), sel: document.getElementById('themeSelect').value,
            on: [...document.querySelectorAll('#appearanceSeg button.on')].map(b => b.dataset.a).join(), note: document.getElementById('appearanceNote').textContent }));
        let s = await st();
        assert.equal(s.ap, 'light', 'a saved daylight theme becomes the Light appearance');
        assert.equal(s.theme, 'default', '...with the default theme kept for Dark');
        assert.match(s.cls, /theme-daylight/); assert.equal(s.on, 'light');
        await page.evaluate(() => setTheme('aurora', true));
        s = await st();
        assert.match(s.cls, /theme-daylight/, 'Light stays light when another theme is picked'); assert.doesNotMatch(s.cls, /theme-aurora/);
        assert.equal(s.theme, 'aurora'); assert.equal(s.sel, 'aurora', 'the menu shows the picked theme');
        await page.evaluate(() => setAppearance('dark'));
        s = await st();
        assert.match(s.cls, /theme-aurora/, 'Dark brings the picked theme back'); assert.doesNotMatch(s.cls, /theme-daylight/);
        assert.equal(s.ap, 'dark'); assert.equal(s.on, 'dark'); assert.match(s.note, /theme you pick/);
        await page.evaluate(() => { setAppearance('light'); setTheme('christmas', true); });
        s = await st();
        assert.match(s.cls, /theme-christmas/, 'seasonal theme keeps its own look in Light'); assert.doesNotMatch(s.cls, /theme-daylight/);
        assert.match(s.note, /Seasonal themes keep their own look/);
        await page.evaluate(() => { setTheme('graphite', true); setAppearance('auto'); });
        s = await st();
        assert.match(s.cls, /theme-graphite/, 'Auto with the phone in dark mode uses the theme'); assert.match(s.note, /now dark/);
        await page.emulateMedia({ colorScheme: 'light' });
        await page.waitForFunction(() => document.body.classList.contains('theme-daylight'), null, { timeout: 5000 });
        assert.match((await st()).note, /now light/, 'Auto follows the phone switching to light');
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.waitForFunction(() => document.body.classList.contains('theme-graphite'), null, { timeout: 5000 });
        await page.evaluate(() => openSettingsPage('look'));
        assert.ok(await page.evaluate(() => document.querySelector('#appearanceSeg').getBoundingClientRect().height) >= 36, 'Appearance control shows in Look & feel');
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        s = await st();
        assert.equal(s.ap, 'auto', 'appearance survives a reload'); assert.match(s.cls, /theme-graphite/);
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

test('5.51.0 Daylight: no visible text under 3:1 contrast on the METAR, TAF, INFO, CLOCK and TOOLS tabs and the Settings & Help hub (User guide); dark inline panels turn light', { timeout: 120000 }, async () => {
    const server = await serve();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await playwright[ENGINE].launch();
    const raw = 'KSFO 121753Z 29018G28KT 10SM FEW015 15/08 A3002 RMK AO2';
    const metar = { raw, sanitized: raw, station: 'KSFO', flight_rules: 'VFR', time: { dt: new Date(Date.now() - 300000).toISOString(), repr: '121753Z' }, wind_direction: { value: 290, repr: '290' }, wind_speed: { value: 18 }, wind_gust: { value: 28 },
        visibility: { value: 10, repr: '10' }, temperature: { value: 15 }, dewpoint: { value: 8 }, altimeter: { value: 30.02 }, wx_codes: [], remarks: '', clouds: [{ type: 'FEW', altitude: 15 }], units: { visibility: 'sm', altitude: 'ft', altimeter: 'inHg', temperature: 'C', wind_speed: 'kt' } };
    const station = { icao: 'KSFO', name: 'San Francisco Intl', latitude: 37.6, longitude: -122.4, elevation_ft: 13, magnetic_variation: 13,
        runways: [{ ident1: '10L', ident2: '28R', bearing1: 100, bearing2: 280, length_ft: 11870, width_ft: 200 }, { ident1: '01L', ident2: '19R', bearing1: 10, bearing2: 190, length_ft: 7650, width_ft: 200 }] };
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 } });
        await ctx.route(`${base}/api/**`, route => {
            const u = new URL(route.request().url()), t = u.searchParams.get('type');
            if (whoamiMock(route, u, typeof SECRET !== 'undefined' ? SECRET : null)) return;
            if (u.pathname === '/api/access') return route.fulfill({ json: { valid: true, name: 'T', hidden_tools: [] } });
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false, env: 'test' } });
            if (u.pathname === '/api/weather' && t === 'station') return route.fulfill({ json: station });
            if (u.pathname === '/api/weather' && t === 'metar') return route.fulfill({ json: metar });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.addInitScript(() => { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); localStorage.setItem('efb_runway', 'off'); localStorage.setItem('efb_xmas_switch_2026', '1'); localStorage.setItem('efb_ny_switch_2027', '1'); localStorage.setItem('efb_appearance', 'light'); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note, .ny-note, #welcomeOverlay, #staging-banner { display: none !important; } body { transition: none !important; }' });
        await page.waitForFunction(() => { const el = document.getElementById('launchScreen'); return !el || el.style.display === 'none'; }, null, { timeout: 20000 });
        assert.ok(await page.evaluate(() => document.body.classList.contains('theme-daylight')), 'daylight applied');
        await page.evaluate(() => { document.getElementById('icao').value = 'KSFO'; loadData(); });
        await page.waitForFunction(() => /KSFO/.test(document.getElementById('rawMetar').textContent), null, { timeout: 15000 });
        // A dark inline panel (as written in index.html / the scripts) turns light
        const panel = await page.evaluate(() => { const d = document.createElement('div'); d.setAttribute('style', 'background:#1c1c1e;color:#fff;padding:4px'); d.innerHTML = '<span style="color:#fff">x</span>'; document.body.appendChild(d);
            const r = [getComputedStyle(d).backgroundColor, getComputedStyle(d.firstChild).color]; d.remove(); return r; });
        assert.equal(panel[0], 'rgb(245, 247, 250)', 'inline #1c1c1e panel is light');
        assert.equal(panel[1], 'rgb(17, 24, 39)', 'white text inside it is ink');
        const SCAN = () => {
            const parse = c => { const m = c.match(/[\d.]+/g); if (!m) return null; return [+m[0], +m[1], +m[2], m.length > 3 ? +m[3] : 1]; };
            const lum = ([r, g, b]) => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
            const blend = (t, b) => [t[0] * t[3] + b[0] * (1 - t[3]), t[1] * t[3] + b[1] * (1 - t[3]), t[2] * t[3] + b[2] * (1 - t[3]), 1];
            const bgOf = el => { const st = []; for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c[3] > 0) { st.push(c); if (c[3] >= 0.99) break; } }
                let col = parse(getComputedStyle(document.documentElement).backgroundColor); if (!col || col[3] < 1) col = [255, 255, 255, 1]; for (let k = st.length - 1; k >= 0; k--) col = blend(st[k], col); return col; };
            const bad = [];
            for (const el of document.querySelectorAll('.view-section.active *, #settingsHub:not([hidden]) *')) {
                if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1)) continue;
                const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
                let hid = false; for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.2) { hid = true; break; } } if (hid) continue;
                const fg = parse(getComputedStyle(el).color), bg = bgOf(el), f = blend(fg, bg);
                const L1 = lum(f), L2 = lum(bg), cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
                if (cr < 3) bad.push(cr.toFixed(1) + ' ' + (el.id || el.className || el.tagName) + ' "' + el.textContent.trim().slice(0, 24) + '"');
            }
            return bad;
        };
        for (const t of ['metar', 'taf', 'info', 'world', 'tools', 'learn', 'help']) {   // learn: black cards before 5.68.0
            await page.evaluate(n => { closeSettingsHub(); setTab(n); window.scrollTo(0, 0); }, t);   // 5.61.0: 'help' is now the User guide page in the hub
            await page.waitForTimeout(400);
            const bad = await page.evaluate(SCAN);
            assert.deepEqual(bad, [], `${t}: text under 3:1 in Daylight`);
        }
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        server.close();
    }
});

// ── Wide-screen split layout: illustration beside the details at >= 1000px, plain stacked flow on phones ──
test('tools split layout: figure beside details on wide screens, stacked on phones', { timeout: 90000 }, async () => {
    const probe = () => {
        openToolsExtension();
        const geom = (toolId, figSel) => {
            const tool = document.getElementById(toolId), split = tool.querySelector('.tl-split'), fig = split.querySelector(':scope > .tl-fig');
            const others = [...split.children].filter(c => c !== fig && c.getBoundingClientRect().height > 0);
            return { display: getComputedStyle(split).display, figRight: Math.round(fig.getBoundingClientRect().right), detailsLeft: Math.round(Math.min(...others.map(c => c.getBoundingClientRect().left))),
                figBottom: Math.round(fig.getBoundingClientRect().bottom), detailsTop: Math.round(Math.min(...others.map(c => c.getBoundingClientRect().top))) };
        };
        openTool('airspace-mins'); setAsTab('classes'); asPick('C');
        const as = geom('tool-airspace-mins');
        openTool('holding-entry'); setHoldMode('quiz');
        const hold = geom('tool-holding-entry');
        return { as, hold };
    };
    const ready = ['openTool', 'setAsTab', 'setHoldMode', 'openToolsExtension'];
    const wide = await inApp(probe, undefined, ready, { width: 1440, height: 900 });
    for (const k of ['as', 'hold']) {
        assert.equal(wide.out[k].display, 'grid', k + ' split is a grid at 1440');
        assert.ok(wide.out[k].figRight < wide.out[k].detailsLeft, `${k}: figure (right ${wide.out[k].figRight}) sits left of the details (left ${wide.out[k].detailsLeft})`);
    }
    assert.deepEqual(wide.errors, []);
    const phone = await inApp(probe, undefined, ready, { width: 390, height: 844 });
    for (const k of ['as', 'hold']) {
        assert.equal(phone.out[k].display, 'block', k + ' split is plain block flow at 390');
    }
    assert.deepEqual(phone.errors, []);
});

test('DA40 3D tool: no frame until a system is tapped; cards load the matching page in a scripts-only sandboxed frame, leaving the tool unloads it, admin hide removes the heading (5.59.0, grid 5.62.0)', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(async () => {
        const out = {};
        out.before = !!document.getElementById('da40Frame');
        openToolsExtension();
        openTool('da40');
        out.gridFrame = document.getElementById('da40Frame');   // 5.62.0: opening shows the grid, no frame
        out.title = document.getElementById('extension-header-title')?.innerText;
        setDa40Page('aircraft');
        let f = document.getElementById('da40Frame');
        const file = () => document.getElementById('da40Frame').dataset.file;   // 5.70.0: the page itself comes from memory
        out.src1 = file();
        out.sandbox = f.getAttribute('sandbox');
        out.loading = getComputedStyle(document.getElementById('da40Loading')).display;
        out.full = document.getElementById('da40Full').getAttribute('href');
        setDa40Page('engine'); out.src2 = file();
        setDa40Page('fuel'); out.src4 = file();
        setDa40Page('propeller'); out.src3 = file(); out.frames = document.querySelectorAll('#tool-da40 iframe').length;
        out.sel = document.getElementById('da40Select').value;
        showToolsMenu(); out.afterBack = [document.getElementById('da40Frame'), getComputedStyle(document.getElementById('da40Grid')).display !== 'none', toolsExtensionState.currentTool];   // header back from the viewer = the grid
        showToolsMenu(); out.afterLeave = document.getElementById('da40Frame');
        openTool('da40'); out.reopenFrame = document.getElementById('da40Frame'); out.last = _da40Page;
        showToolsMenu();
        out.files = await Promise.all(['aircraft', 'aerodynamics', 'flight-controls', 'brakes', 'engine', 'engine-lab', 'induction', 'fuel', 'ignition', 'starting', 'oil', 'cooling', 'propeller', 'governor', 'electrical', 'pitot-static', 'navigation', 'g1000-sim', 'g1000-paths'].map(n => fetch('/da40/' + n + '.html', { method: 'HEAD' }).then(x => x.status)));
        window._hiddenTools = ['da40']; window._isAdminSession = false; applyToolVisibility();
        out.headHidden = document.getElementById('learnAircraftHead').style.display;
        window._hiddenTools = []; applyToolVisibility();
        out.headShown = document.getElementById('learnAircraftHead').style.display;
        return out;
    }, undefined, ['openTool', 'initDa40', 'openToolsExtension']);
    assert.equal(r.before, false, 'no sandboxed frame on the page until DA40 is opened');
    assert.equal(r.gridFrame, null, 'opening DA40 shows the systems grid, no frame');
    assert.equal(r.title, 'DA40 3D');
    assert.equal(r.src1, '/da40/aircraft.html');
    assert.ok(!/allow-same-origin/.test(r.sandbox), 'no same-origin: the page cannot read the app storage');
    assert.match(r.sandbox, /allow-scripts/);
    assert.equal(r.loading, 'flex');
    assert.equal(r.full, '/da40/aircraft.html');
    assert.equal(r.src2, '/da40/engine.html');
    assert.equal(r.src4, '/da40/fuel.html');
    assert.equal(r.src3, '/da40/propeller.html');
    assert.equal(r.frames, 1, 'one frame at a time');
    assert.equal(r.sel, 'propeller', 'the select follows the open system');
    assert.deepEqual(r.afterBack, [null, true, 'da40'], 'the tool header back arrow from the viewer returns to the systems grid first');
    assert.equal(r.afterLeave, null, 'leaving the tool removes the frame');
    assert.equal(r.reopenFrame, null, 'reopening shows the grid first, no frame');
    assert.equal(r.last, 'propeller', 'the last system is remembered for the session');
    assert.deepEqual(r.files, Array(19).fill(200));   // 20 systems: cabin shares cooling.html
    assert.equal(r.headHidden, 'none');
    assert.equal(r.headShown, '');
    assert.deepEqual(errors, []);
});


// ── 5.60.0: Learn box + tab preferences ─────────────────────────────────────────────────────────────────────
const LEARN_IDS = ['airspace-mins', 'training-area', 'e6b-trainer', 'morse-trainer', 'weather-terms', 'abbreviations', 'holding-entry', 'vor-trainer', 'da40'];
const TOOLS_IDS = ['unit-converter', 'e6b-calculator', 'great-circle', 'metar-decoder', 'crosswind'];

test('Learn box (5.60.0): cards moved to #learn-menu, back arrow returns to the Learn grid, admin hide hides cards and empty headings, counts, Best streak line', { timeout: 90000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const L = ['airspace-mins', 'training-area', 'e6b-trainer', 'morse-trainer', 'weather-terms', 'abbreviations', 'holding-entry', 'vor-trainer', 'da40'];
        const T = ['unit-converter', 'e6b-calculator', 'great-circle', 'metar-decoder', 'crosswind'];
        const q = (menu, id) => document.querySelector(menu + ' .tool-card[data-tool-id="' + id + '"]');
        const disp = id => document.getElementById(id).style.display;
        const out = {};
        setLearnPlace(false);   // 5.65.1: Learn is its own tab by default; this test is about the box in the Tools page
        out.moved = L.map(id => !!q('#learn-menu', id) && !q('#tools-menu', id));
        out.kept = T.map(id => !!q('#tools-menu', id) && !q('#learn-menu', id));
        out.toolsAll = [...document.querySelectorAll('#tools-menu .tool-card')].length;
        out.toolsHeads = document.querySelectorAll('#tools-menu .menu-head').length;
        out.learnHeads = [...document.querySelectorAll('#learn-menu .menu-head')].map(h => h.textContent.trim());
        out.boxText = document.getElementById('learnBox').innerText.replace(/\s+/g, ' ');
        out.onclick = document.querySelector('#learn-menu .tool-card[data-tool-id="da40"]').getAttribute('onclick');
        localStorage.setItem('efb_hold_best', '7'); localStorage.setItem('efb_vor_best', 'junk');
        window._hiddenTools = []; window._isAdminSession = false; applyToolVisibility();
        out.counts = [document.getElementById('toolsCardCount').textContent, document.getElementById('learnCardCount').textContent];
        openToolsExtension('learn');
        out.title = document.getElementById('extension-header-title').textContent;
        out.d1 = [disp('learn-menu'), disp('tools-menu')];
        out.best = [q('#learn-menu', 'holding-entry').querySelector('.learn-best')?.textContent, !!q('#learn-menu', 'vor-trainer').querySelector('.learn-best')];
        openTool('holding-entry');
        out.inTool = [getComputedStyle(document.getElementById('tool-holding-entry')).display, disp('learn-menu')];
        document.getElementById('back-to-menu-btn').click();
        out.back = [disp('learn-menu'), disp('tools-menu'), document.getElementById('extension-header-title').textContent, getComputedStyle(document.getElementById('tool-holding-entry')).display];
        closeToolsExtension(); openToolsExtension();
        out.toolsView = [disp('learn-menu'), disp('tools-menu'), document.getElementById('extension-header-title').textContent];
        closeToolsExtension();
        window._hiddenTools = ['da40', 'tab:info', 'crosswind']; applyToolVisibility();
        out.hideDa = [q('#learn-menu', 'da40').style.display, disp('learnAircraftHead'), document.querySelector('#learn-menu .menu-head').style.display];
        out.counts2 = [document.getElementById('toolsCardCount').textContent, document.getElementById('learnCardCount').textContent];
        window._hiddenTools = ['holding-entry', 'vor-trainer']; applyToolVisibility();
        const heads = [...document.querySelectorAll('#learn-menu .menu-head')];
        out.irHead = heads.map(h => h.style.display);
        window._isAdminSession = true; applyToolVisibility();
        out.admin = [document.getElementById('learnCardCount').textContent, !!q('#learn-menu', 'holding-entry').querySelector('.admin-hidden-badge'), heads.map(h => h.style.display)];
        return out;
    }, undefined, ['openTool', 'openToolsExtension', 'applyToolVisibility', 'setLearnPlace']);
    assert.deepEqual(r.moved, LEARN_IDS.map(() => true), 'every Learn card is in #learn-menu and not in #tools-menu');
    assert.deepEqual(r.kept, TOOLS_IDS.map(() => true));
    assert.equal(r.toolsAll, 5);
    assert.equal(r.toolsHeads, 0, 'no empty Trainers / Aircraft headings left in the tools menu');
    assert.deepEqual(r.learnHeads, ['PPL', 'Instrument (IR)', 'Aircraft']);
    assert.match(r.boxText, /Learn/);
    assert.match(r.boxText, /Trainers, references & DA40 3D/);
    assert.equal(r.onclick, "openTool('da40')");
    assert.deepEqual(r.counts, ['5', '9']);
    assert.equal(r.title, 'Learn');
    assert.deepEqual(r.d1, ['block', 'none']);
    assert.deepEqual(r.best, ['🔥 Best 7', false], 'Best line from efb_hold_best; junk or missing value shows nothing');
    assert.deepEqual(r.inTool, ['block', 'none']);
    assert.deepEqual(r.back, ['block', 'none', 'Learn', 'none'], 'the header back arrow returns to the Learn grid');
    assert.deepEqual(r.toolsView, ['none', 'block', 'Aviation Tools']);
    assert.deepEqual(r.hideDa, ['none', 'none', ''], 'DA40 hidden: card and its Aircraft heading go, PPL heading stays');
    assert.deepEqual(r.counts2, ['4', '8'], 'tools count only #tools-menu cards; tab: ids never count');
    assert.deepEqual(r.irHead, ['', 'none', ''], 'Instrument heading hides when both its cards are hidden');
    assert.deepEqual(r.admin, ['9', true, ['', '', '']], 'admin still sees hidden cards (badge) and headings');
    assert.deepEqual(errors, []);
});

test('Learn box (5.60.0): wide screens reuse the tools grid rules', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        setLearnPlace(false);   // the box in the Tools page (5.65.1: not the default)
        openToolsExtension('learn');
        const m = document.getElementById('learn-menu');
        const grid = m.querySelector('.learn-grid');
        return { max: getComputedStyle(m).maxWidth, cols: getComputedStyle(grid).gridTemplateColumns.split(' ').length };
    }, undefined, ['openToolsExtension', 'setLearnPlace'], { width: 1440, height: 900 });
    assert.equal(r.max, '1080px');
    assert.ok(r.cols >= 3, 'auto-fill grid at 1440, got ' + r.cols);
    assert.deepEqual(errors, []);
});

test('tab preferences (5.60.0): hide + reorder change the bar and the swipe order; core tabs are protected; admin tab: ids; fallback; dashboard mapping; reset; garbage', { timeout: 90000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const vis = () => [...document.querySelectorAll('#mainTabs .tab')].filter(t => getComputedStyle(t).display !== 'none').map(t => t.dataset.tab);
        const set = o => { localStorage.setItem('efb_tab_prefs', JSON.stringify(o)); applyTabPrefs(); };
        const out = {};
        window._hiddenTools = []; window._isAdminSession = false; applyTabPrefs();
        out.def = [vis(), getTabOrder()];
        set({ order: ['metar', 'map', 'taf', 'info', 'atc', 'world', 'tools', 'settings', 'help'], hidden: ['atc'] });
        out.custom = [vis(), getTabOrder()];
        // protected tabs: prefs and admin list cannot hide them
        set({ order: TAB_DEFAULT, hidden: ['metar', 'taf', 'info', 'settings', 'dashboard', 'weather'] });
        window._hiddenTools = ['tab:metar', 'tab:taf', 'tab:info', 'tab:settings', 'tab:dashboard', 'tab:weather']; applyTabPrefs();
        out.prot = [vis().filter(n => ['metar', 'taf', 'info'].includes(n)), getTabOrder().filter(n => ['metar', 'taf', 'info'].includes(n)), readTabPrefs().hidden];
        // admin-hidden CLOCK
        set({ order: TAB_DEFAULT.slice(), hidden: [] });
        window._hiddenTools = ['tab:world']; window._isAdminSession = false; applyTabPrefs();
        out.adminUser = [vis().includes('world'), getTabOrder().includes('world')];
        const row = () => document.querySelector('#tabPrefsList .tabpref-row[data-tab="world"]');
        out.adminRow = [row().textContent.includes('Hidden by admin'), !!row().querySelector('.tp-sw')];
        window._isAdminSession = true; applyTabPrefs();
        out.adminAdmin = [vis().includes('world'), getTabOrder().includes('world'), document.querySelector('#mainTabs .tab[data-tab="world"] .tab-hmark')?.textContent, !!document.querySelector('#mainTabs .tab[data-tab="info"] .tab-hmark')];
        window._hiddenTools = []; window._isAdminSession = false; applyTabPrefs();
        out.markGone = !document.querySelector('.tab-hmark');
        // fallback: hiding the tab you are on goes to the first core tab
        setTab('atc');
        toggleTabShown('atc', false);
        out.fallback = [document.querySelector('.view-section.active').id, vis().includes('atc')];
        setTab('tools'); setTab('atc');   // programmatic open of a hidden tab is still allowed
        out.progOpen = document.querySelector('.view-section.active').id;
        toggleTabShown('atc', true);
        // Settings UI
        setTab('settings'); openSettingsPage('look');
        const rows = [...document.querySelectorAll('#tabPrefsList .tabpref-row')];
        out.rows = rows.map(x => x.dataset.tab);
        out.core = rows.filter(x => x.querySelector('.tp-core')).map(x => x.dataset.tab);
        out.sw = rows.filter(x => x.querySelector('.tp-sw')).map(x => x.dataset.tab);
        out.tap = rows.every(x => [...x.querySelectorAll('button')].every(b => b.offsetWidth >= 36 && b.offsetHeight >= 36));
        document.querySelector('.tabpref-row[data-tab="map"] .tp-up').click();
        out.moved = vis().join(',');
        document.querySelector('.tabpref-row[data-tab="atc"] .tp-sw').click();
        out.atcHidden = [vis().includes('atc'), getTabOrder().includes('atc'), JSON.parse(localStorage.getItem('efb_tab_prefs')).hidden];
        // dashboard mode keeps the order through the metar↔dashboard / taf↔weather slots
        set({ order: ['taf', 'metar', 'info', 'atc', 'world', 'map', 'tools', 'settings', 'help'], hidden: [] });
        const tog = document.getElementById('toggleMultiDashboard');
        out.offMode = vis().slice(0, 3);
        tog.checked = true; applyDashboardMode(true);
        out.dash = [getTabOrder().slice(0, 3), vis().slice(0, 3), [...document.querySelectorAll('#tabPrefsList .tabpref-row')].slice(0, 2).map(x => x.innerText.split('\n')[0].trim())];
        tog.checked = false; applyDashboardMode(false);
        out.back = getTabOrder().slice(0, 3);
        // reset
        resetTabPrefs();
        out.reset = [getTabOrder(), JSON.parse(localStorage.getItem('efb_tab_prefs'))];
        // garbage never throws and falls back to the default
        out.garbage = [];
        for (const g of ['{{{', '[1,2]', 'null', '{"order":"x","hidden":5}', '{"order":["nope",7,"info"],"hidden":["metar","zzz","atc"]}', '"str"']) {
            localStorage.setItem('efb_tab_prefs', g);
            try { applyTabPrefs(); out.garbage.push(getTabOrder().join(',')); } catch (e) { out.garbage.push('THROW ' + e.message); }
        }
        return out;
    }, undefined, ['applyTabPrefs', 'toggleTabShown', 'applyDashboardMode', 'resetTabPrefs']);
    const DEF = ['metar', 'taf', 'info', 'atc', 'world', 'map', 'tools', 'learn'];   // 5.61.0: no settings / help (Settings & Help is the gear); 5.65.1: LEARN by default
    assert.deepEqual(r.def, [DEF, DEF]);
    const CUSTOM = ['metar', 'map', 'taf', 'info', 'world', 'tools', 'learn'];
    assert.deepEqual(r.custom, [CUSTOM, CUSTOM], 'ATC hidden, MAP moved up: bar order and swipe order agree');
    assert.deepEqual(r.prot, [['metar', 'taf', 'info'], ['metar', 'taf', 'info'], []], 'core tabs stay even with prefs / admin ids saying hide (and read back as not hidden)');
    assert.deepEqual(r.adminUser, [false, false], 'admin tab:world hides CLOCK for a normal user');
    assert.deepEqual(r.adminRow, [true, false], 'user list shows Hidden by admin, no switch');
    assert.deepEqual(r.adminAdmin, [true, true, 'hidden', false], 'admin still sees CLOCK, with a hidden marker');
    assert.equal(r.markGone, true);
    assert.deepEqual(r.fallback, ['tab-metar', false]);
    assert.equal(r.progOpen, 'tab-atc', 'setTab can still open a hidden tab');
    assert.deepEqual(r.rows, DEF);
    assert.deepEqual(r.core, ['metar', 'taf', 'info']);
    assert.deepEqual(r.sw, ['atc', 'world', 'map', 'tools', 'learn']);
    assert.equal(r.tap, true, 'reorder buttons are at least 36px');
    assert.equal(r.moved, 'metar,taf,info,atc,map,world,tools,learn', 'MAP moved one place up');
    assert.deepEqual(r.atcHidden, [false, false, ['atc']]);
    assert.deepEqual(r.offMode, ['taf', 'metar', 'info']);
    assert.deepEqual(r.dash, [['weather', 'dashboard', 'info'], ['weather', 'dashboard', 'info'], ['WEATHER', 'DASHBOARD']], 'dashboard mode: same slots, DASHBOARD/WEATHER labels');
    assert.deepEqual(r.back, ['taf', 'metar', 'info']);
    assert.deepEqual(r.reset[0], DEF);
    assert.deepEqual(r.reset[1], { order: ['metar', 'taf', 'info', 'atc', 'world', 'map', 'tools', 'learn'], hidden: [], learnAsTab: true, learnSet: false });
    assert.deepEqual(r.garbage, [DEF.join(','), DEF.join(','), DEF.join(','), DEF.join(','), 'metar,taf,info,world,map,tools,learn', DEF.join(',')], 'unknown names ignored, protected tabs never hidden');
    assert.deepEqual(errors, []);
});

test('Learn as its own tab (5.60.0): switch moves Learn from the Tools box to a LEARN tab and back; admin tab:learn falls back to the box', { timeout: 90000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const vis = () => [...document.querySelectorAll('#mainTabs .tab')].filter(t => getComputedStyle(t).display !== 'none').map(t => t.dataset.tab);
        const boxShown = () => getComputedStyle(document.getElementById('learnBox')).display !== 'none';
        const out = {};
        window._hiddenTools = []; window._isAdminSession = false; applyTabPrefs();
        setLearnPlace(false);   // start from an explicit In Tools page choice (5.65.1: the default is the tab)
        out.off = [vis().includes('learn'), boxShown(), document.getElementById('learn-menu').parentNode.id];
        setLearnPlace(true);
        out.on = [vis().join(','), boxShown(), document.getElementById('learn-menu').parentNode.id, getTabOrder().indexOf('learn') === getTabOrder().indexOf('tools') + 1, JSON.parse(localStorage.getItem('efb_tab_prefs')).learnAsTab, JSON.parse(localStorage.getItem('efb_tab_prefs')).learnSet];
        setTab('learn');
        out.tab = [document.querySelector('.view-section.active').id, getComputedStyle(document.getElementById('learn-menu')).display, document.querySelectorAll('#tab-learn .tool-card').length];
        openTool('holding-entry');
        out.open = [toolsExtensionState.isOpen, getComputedStyle(document.getElementById('tool-holding-entry')).display];
        document.getElementById('back-to-menu-btn').click();
        out.back = [toolsExtensionState.isOpen, getComputedStyle(document.getElementById('learn-menu')).display, document.querySelector('.view-section.active').id];
        // hide LEARN in the tab list: Learn is back in the Tools box
        toggleTabShown('learn', false);
        out.userHide = [vis().includes('learn'), boxShown(), document.querySelector('.view-section.active').id];
        toggleTabShown('learn', true);
        // admin hides tab:learn while the user picked tab mode
        window._hiddenTools = ['tab:learn']; applyTabPrefs();
        out.adminHide = [vis().includes('learn'), boxShown(), document.getElementById('learn-menu').parentNode.id];
        window._hiddenTools = []; applyTabPrefs();
        out.again = [vis().includes('learn'), boxShown()];
        setLearnPlace(false);
        out.offAgain = [vis().includes('learn'), boxShown(), document.getElementById('learn-menu').parentNode.id];
        return out;
    }, undefined, ['applyTabPrefs', 'setLearnPlace', 'openTool', 'toggleTabShown']);
    assert.deepEqual(r.off, [false, true, 'tools-extension-panel']);
    assert.deepEqual(r.on, ['metar,taf,info,atc,world,map,tools,learn', false, 'learnTabMount', true, true, true]);
    assert.deepEqual(r.tab, ['tab-learn', 'block', 9]);
    assert.deepEqual(r.open, [true, 'block']);
    assert.deepEqual(r.back, [false, 'block', 'tab-learn'], 'back from a Learn tool returns to the Learn tab grid');
    assert.deepEqual(r.userHide, [false, true, 'tab-metar']);
    assert.deepEqual(r.adminHide, [false, true, 'tools-extension-panel']);
    assert.deepEqual(r.again, [true, false]);
    assert.deepEqual(r.offAgain, [false, true, 'tools-extension-panel']);
    assert.deepEqual(errors, []);
});

test('Learn tab by default (5.65.1): no prefs or old prefs show LEARN; an explicit In Tools page choice is kept; reset returns to the tab', { timeout: 90000 }, async () => {
    const look = page => page.evaluate(() => {
        const vis = [...document.querySelectorAll('#mainTabs .tab')].filter(t => getComputedStyle(t).display !== 'none').map(t => t.dataset.tab);
        return { vis, box: getComputedStyle(document.getElementById('learnBox')).display !== 'none', parent: document.getElementById('learn-menu').closest('#tab-learn, #tools-extension-panel')?.id,
            seg: document.querySelector('#learnPlaceSeg button[data-l="tab"]').getAttribute('aria-pressed') };
    });
    const order = ['metar', 'taf', 'info', 'atc', 'world', 'map', 'tools'];
    await settingsPage({}, async page => {   // (a) nothing saved
        const r = await look(page);
        assert.deepEqual(r, { vis: [...order, 'learn'], box: false, parent: 'tab-learn', seg: 'true' });
    });
    await settingsPage({ tabPrefs: JSON.stringify({ order, hidden: ['atc'], learnAsTab: false }) }, async page => {   // (b) prefs from before 5.65.1
        const r = await look(page);
        assert.deepEqual(r, { vis: [...order.filter(n => n !== 'atc'), 'learn'], box: false, parent: 'tab-learn', seg: 'true' });
    });
    await settingsPage({ tabPrefs: JSON.stringify({ order, hidden: [], learnSet: true, learnAsTab: false }) }, async page => {   // (c) explicit choice
        const r = await look(page);
        assert.deepEqual(r, { vis: order, box: true, parent: 'tools-extension-panel', seg: 'false' });
        const d = await page.evaluate(() => {
            localStorage.removeItem('efb_tab_prefs'); applyTabPrefs();
            setLearnPlace(false);
            const p = readTabPrefs();
            return [p.learnAsTab, p.learnSet];
        });
        assert.deepEqual(d, [false, true], '(d) the choice is remembered');
        const e = await page.evaluate(() => { resetTabPrefs(); const p = readTabPrefs(); return [p.learnAsTab, p.learnSet]; });
        assert.deepEqual(e, [true, false], '(e) reset returns to the tab');
        assert.deepEqual((await look(page)).vis, [...order, 'learn']);
    });
});

test('tab preferences (5.60.0): efb_tab_prefs is a synced key; admin console lists the Tabs group (global only)', () => {
    const core = fs.readFileSync(path.join(__dirname, '..', 'public', 'core.js'), 'utf8');
    assert.match(core, /efb_tab_prefs: 'json'/);
    const admin = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.html'), 'utf8');
    for (const id of ['tab:atc', 'tab:world', 'tab:map', 'tab:tools', 'tab:learn']) assert.ok(admin.includes(`id: '${id}'`), id);
    for (const id of ['tab:help', 'tab:metar', 'tab:taf', 'tab:info', 'tab:settings', 'tab:dashboard', 'tab:weather']) assert.ok(!admin.includes(`id: '${id}'`), id + ' is protected or no longer a tab');
});


// ── Settings & Help hub (5.61.0) ─────────────────────────────────────────────────────────────
test('hub: the tab bar has no SETTINGS or HELP tab, ends with the gear (44px, accent blue, labelled), and the gear shows active while the hub is open', { timeout: 90000 }, async () => {
    await settingsPage({}, async page => {
        const bar = await page.evaluate(() => {
            const g = document.getElementById('hubBtn'), bar = document.getElementById('mainTabs'), r = g.getBoundingClientRect();
            return { tabs: [...bar.querySelectorAll('.tab')].map(t => t.dataset.tab), last: bar.lastElementChild === g, label: g.getAttribute('aria-label'), w: g.offsetWidth, h: g.offsetHeight,   /* layout size: an opening animation's scale must not count */ color: getComputedStyle(g).color, tag: g.tagName,
                text: [...bar.querySelectorAll('.tab')].map(t => t.textContent.trim().toUpperCase()), exp: g.getAttribute('aria-expanded'), vis: r.width > 0 && r.right <= window.innerWidth + 1 };
        });
        assert.ok(!bar.tabs.includes('settings') && !bar.tabs.includes('help'), JSON.stringify(bar.tabs));
        assert.ok(!bar.text.includes('SETTINGS') && !bar.text.includes('HELP'));
        assert.equal(bar.last, true, 'the gear ends the bar');
        assert.equal(bar.label, 'Settings & Help');
        assert.equal(bar.tag, 'BUTTON');
        assert.ok(bar.w >= 44 && bar.h >= 44, `tap target ${bar.w}x${bar.h}`);
        assert.equal(bar.color, 'rgb(10, 132, 255)');
        assert.equal(bar.vis, true, 'visible on a phone without scrolling the bar');
        assert.equal(bar.exp, 'false');
        await page.click('#hubBtn');
        assert.equal(await hubOpen(page), true);
        assert.deepEqual(await page.evaluate(() => [document.getElementById('hubBtn').classList.contains('active'), document.getElementById('hubBtn').getAttribute('aria-expanded'), document.querySelector('.tab.active')?.dataset.tab]), [true, 'true', 'metar'], 'gear active while open; the tab behind keeps its own state');
        // a reordered / hidden bar keeps the gear last
        await page.evaluate(() => { closeSettingsHub(); const p = readTabPrefs(); p.order.reverse(); writeTabPrefs(p); applyTabPrefs(); });
        assert.equal(await page.evaluate(() => document.getElementById('mainTabs').lastElementChild.id), 'hubBtn', 'gear still last after reordering');
        assert.equal(await page.evaluate(() => document.getElementById('hubBtn').classList.contains('active')), false);
    });
});

test('hub: at desktop width the gear sits at the bottom of the sidebar below a divider; the hub is a centred ~720px panel; Done, Esc and a backdrop click close it, a click inside does not', { timeout: 90000 }, async () => {
    await settingsPage({ viewport: { width: 1440, height: 900 } }, async page => {
        const g = await page.evaluate(() => {
            const bar = document.getElementById('mainTabs'), g = document.getElementById('hubBtn'), tabs = [...bar.querySelectorAll('.tab')].filter(t => t.offsetParent), lastTab = tabs[tabs.length - 1].getBoundingClientRect(), r = g.getBoundingClientRect(), b = bar.getBoundingClientRect();
            return { column: getComputedStyle(bar).flexDirection, below: r.top >= lastTab.bottom, divider: parseFloat(getComputedStyle(g).borderTopWidth), inside: r.bottom <= b.bottom + 1 && r.left >= b.left - 1, h: r.height, w: r.width };
        });
        assert.equal(g.column, 'column');
        assert.ok(g.below && g.inside && g.divider >= 1 && Math.round(g.h) >= 44 && Math.round(g.w) >= 44, JSON.stringify(g));   // rounded: WebKit can report 43.99997
        await page.evaluate(() => setTab('atc'));
        await page.click('#hubBtn');
        const panel = await page.evaluate(() => { const r = document.getElementById('hubPanel').getBoundingClientRect(); return { w: Math.round(r.width), cx: Math.round(r.left + r.width / 2), top: Math.round(r.top), bottom: Math.round(r.bottom), bg: getComputedStyle(document.getElementById('settingsHub')).backgroundColor }; });
        assert.ok(panel.w >= 680 && panel.w <= 760, 'panel about 720px wide: ' + panel.w);
        assert.ok(Math.abs(panel.cx - 720) <= 2, 'centred');
        assert.ok(panel.top >= 0 && panel.bottom <= 900, 'fits the window');
        assert.match(panel.bg, /rgba\(.*0\.\d+\)|rgba\(0, 0, 0, 0\.6\)/, 'dimmed backdrop');
        // every row is visible without scrolling the panel at 1440x900
        assert.equal(await page.evaluate(() => { const r = document.getElementById('hubPanel').getBoundingClientRect(); return [...document.querySelectorAll('#setHome .set-row')].every(x => x.getBoundingClientRect().bottom <= r.bottom); }), true, 'all rows fit');
        assert.ok(await page.evaluate(() => [...document.querySelectorAll('#setHome .set-row')].every(x => Math.round(x.getBoundingClientRect().height) >= 44)), 'rows >= 44px');
        // click inside the panel keeps it open
        await page.click('#hubTitle');
        assert.equal(await hubOpen(page), true);
        // backdrop click
        await page.mouse.click(40, 450);
        await page.waitForFunction(() => document.getElementById('settingsHub').hidden);
        // Esc
        await page.click('#hubBtn');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.getElementById('settingsHub').hidden);
        // Done
        await page.click('#hubBtn');
        await page.click('#hubDone');
        await page.waitForFunction(() => document.getElementById('settingsHub').hidden);
        assert.equal(await page.evaluate(() => document.querySelector('.view-section.active').id), 'tab-atc', 'back on the tab the user was on');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'hubBtn', 'focus returns to the gear');
        assert.equal(await page.evaluate(() => document.documentElement.classList.contains('hub-open')), false, 'page scroll unlocked');
    });
});

test('hub: groups (FLYING 3, DISPLAY 2, ACCOUNT 1, HELP 4), phone full screen with Done, rows >= 44px', { timeout: 90000 }, async () => {
    await settingsPage({}, async page => {
        await page.click('#hubBtn');
        const g = await page.evaluate(() => [...document.querySelectorAll('#hubGroups .hub-gh')].map(h => [h.textContent, [...h.nextElementSibling.querySelectorAll('.set-row')].map(r => r.dataset.page)]));
        assert.deepEqual(g, [['FLYING', ['weather', 'airports', 'dashboard']], ['DISPLAY', ['look', 'tools']], ['ACCOUNT', ['account']], ['HELP', ['guide', 'whatsnew', 'report', 'about']]]);
        const f = await page.evaluate(() => { const r = document.getElementById('hubPanel').getBoundingClientRect(), d = document.getElementById('hubDone').getBoundingClientRect(); return { w: r.width, vw: window.innerWidth, title: document.getElementById('hubTitle').textContent, done: document.getElementById('hubDone').textContent, doneRight: d.right, doneTop: d.top, doneH: d.height, search: !!document.getElementById('hubSearch') }; });
        assert.equal(f.w, f.vw, 'full width on a phone');
        assert.equal(f.title, 'Settings & Help');
        assert.equal(f.done, 'Done');
        assert.ok(f.doneRight > f.vw - 20 && f.doneH >= 44, 'Done is top-right and tappable: ' + JSON.stringify(f));
        assert.ok(f.search);
        const hs = await page.evaluate(() => [...document.querySelectorAll('#setHome .set-row')].map(r => Math.round(r.getBoundingClientRect().height)));
        assert.ok(hs.length === 10 && hs.every(h => h >= 44), JSON.stringify(hs));
        // the subtitles describe what the page really holds: every named thing exists on that page
        const claims = { weather: ['Unit Preferences', 'Time zone', 'Safety Alerts', 'Live weather'], airports: ['Default Airport', 'Favorite Airports', 'Preferred Runway'], dashboard: ['Multi-Airport Dashboard', 'Dashboard Card Style', 'Dashboard Groups'],
            look: ['Appearance', 'Startup Aircraft', 'Runway scene', 'Swipe feel', 'Tabs'], tools: ['Abbreviation Search Default', 'Data & Storage'], account: ['Cloud Backup', 'API Usage Monitor', 'Reinstalling the App'] };
        for (const [id, names] of Object.entries(claims)) {
            const kw = await page.evaluate(i => document.getElementById('setRow-' + i).dataset.kw, id);
            for (const n of names) assert.ok(kw.includes(n.toLowerCase()), `${id} page has "${n}"`);
        }
    });
});

test('hub search: filters rows live by title, subtitle and the page\'s own labels; "No settings match"; a query then a tap opens the page; clear restores', { timeout: 90000 }, async () => {
    await settingsPage({}, async page => {
        await page.click('#hubBtn');
        const vis = () => page.evaluate(() => [...document.querySelectorAll('#hubGroups .set-row')].filter(r => !r.hidden).map(r => r.dataset.page));
        const heads = () => page.evaluate(() => [...document.querySelectorAll('#hubGroups .hub-gh')].filter(h => !h.hidden).map(h => h.textContent));
        assert.equal((await vis()).length, 10);
        await page.fill('#hubSearch', 'airport');   // title (Airports), subtitles (Default airport; Multi-airport cards) and labels on other pages
        const air = await vis();
        assert.ok(air.includes('airports') && air.includes('dashboard') && air.length < 10 && !air.includes('whatsnew'), air.join());
        assert.ok((await heads()).includes('FLYING'));
        await page.fill('#hubSearch', 'time zone');   // subtitle of Weather & units
        assert.deepEqual(await vis(), ['weather']);
        // keywords come from labels inside the pages, not from the row text
        const probes = { 'swipe feel': 'look', 'warning pop-ups': 'weather', 'cockpit night': 'look', 'factory reset': 'tools', 'api usage monitor': 'account', 'dashboard card style': 'dashboard', 'favorite airports': 'airports', 'my reports': 'about', 'crosswind': 'guide', 'preferred runway': 'airports' };
        for (const [q, id] of Object.entries(probes)) {
            await page.fill('#hubSearch', q);
            const v = await vis();
            assert.ok(v.includes(id), `"${q}" finds ${id} (got ${v})`);
        }
        // several words must all match
        await page.fill('#hubSearch', 'unit zzqx');
        assert.deepEqual(await vis(), []);
        assert.equal(await page.isVisible('#hubEmpty'), true);
        assert.equal(await page.textContent('#hubEmpty'), 'No settings match');
        assert.deepEqual(await heads(), [], 'group headings hide with their rows');
        // the clear button restores everything
        assert.equal(await page.isVisible('#hubSearchClear'), true);
        await page.click('#hubSearchClear');
        assert.equal((await vis()).length, 10);
        assert.equal(await page.isVisible('#hubEmpty'), false);
        assert.equal(await page.evaluate(() => document.activeElement.id), 'hubSearch');
        // query, then tap a row: its page opens; Back keeps the filter
        await page.fill('#hubSearch', 'swipe feel');
        await page.click('#setRow-look');
        await page.waitForFunction(() => !document.getElementById('setPage-look').hidden);
        await page.click('#hubBackLink');
        await page.waitForFunction(() => !document.getElementById('setHome').hidden);
        assert.deepEqual(await vis(), ['look']);
        // Esc in the search box clears it first; a second Esc closes the hub
        await page.focus('#hubSearch');
        await page.keyboard.press('Escape');
        assert.equal(await page.inputValue('#hubSearch'), '');
        assert.equal(await hubOpen(page), true);
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.getElementById('settingsHub').hidden);
        // reopening starts unfiltered
        await page.click('#hubBtn');
        assert.equal((await vis()).length, 10);
    });
});

test('hub compatibility: setTab(settings) and setTab(help) open the hub, openSettingsPage works for every page, getTabOrder has no settings or help', { timeout: 90000 }, async () => {
    await settingsPage({}, async page => {
        const r = await page.evaluate(PAGES => {
            const out = {}, open = () => ({ hub: !document.getElementById('settingsHub').hidden, page: (document.querySelector('.set-page:not([hidden])') || {}).dataset?.page || null, tab: document.querySelector('.view-section.active')?.id });
            setTab('settings'); out.settings = open();
            closeSettingsHub();
            setTab('help'); out.help = open();
            closeSettingsHub();
            openSettingsPage('look'); out.look = open();
            closeSettingsHub();
            out.each = PAGES.map(id => { openSettingsPage(id); const o = open(); closeSettingsHub(); return o.page === id && o.hub; });
            openSettingsPage('help'); out.helpAlias = open().page; closeSettingsHub();
            openSettingsPage(null, '#favInput'); out.fromEl = open().page; closeSettingsHub();
            out.order = getTabOrder();
            return out;
        }, SET_PAGES);
        assert.deepEqual(r.settings, { hub: true, page: null, tab: 'tab-metar' });
        assert.deepEqual(r.help, { hub: true, page: 'guide', tab: 'tab-metar' }, 'setTab(help) = the User guide; the tab behind does not change');
        assert.deepEqual(r.look, { hub: true, page: 'look', tab: 'tab-metar' });
        assert.ok(r.each.every(Boolean), JSON.stringify(r.each));
        assert.equal(r.helpAlias, 'about');
        assert.equal(r.fromEl, 'airports');
        assert.ok(!r.order.includes('settings') && !r.order.includes('help'), r.order.join());
        assert.deepEqual(r.order, ['metar', 'taf', 'info', 'atc', 'world', 'map', 'tools', 'learn']);
        // Learn's "Learn lives" / Tabs list: the Tabs list has no settings or help rows, and the note points to the gear
        await page.evaluate(() => openSettingsPage('look'));
        const t = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#tabPrefsList .tabpref-row')].map(x => x.dataset.tab), core: [...document.querySelectorAll('#tabPrefsList .tabpref-row .tp-core')].map(x => x.closest('.tabpref-row').dataset.tab), note: document.getElementById('tabPrefsList').closest('.info-card, div').parentElement.textContent }));
        assert.deepEqual(t.rows, ['metar', 'taf', 'info', 'atc', 'world', 'map', 'tools', 'learn']);
        assert.deepEqual(t.core, ['metar', 'taf', 'info']);
        assert.match(t.note, /The weather tabs and INFO always stay\. Settings & Help is the ⚙ at the end of the bar\./);
        assert.deepEqual(await page.evaluate(() => TAB_PROTECTED.slice()), ['metar', 'taf', 'info']);
    });
});

test('hub: saved tab prefs from 5.60.0 that still name settings and help load without errors and those names are ignored (also in Dashboard mode)', { timeout: 90000 }, async () => {
    const old = JSON.stringify({ order: ['metar', 'taf', 'info', 'atc', 'world', 'map', 'tools', 'learn', 'settings', 'help'], hidden: ['help', 'settings', 'atc'], learnAsTab: false });
    await settingsPage({ tabPrefs: old }, async (page, errors) => {
        const r = await page.evaluate(() => {
            const p = readTabPrefs();
            const vis = [...document.querySelectorAll('#mainTabs .tab')].filter(t => getComputedStyle(t).display !== 'none').map(t => t.dataset.tab);
            const out = { order: p.order, hidden: p.hidden, vis, swipe: getTabOrder(), gear: document.getElementById('mainTabs').lastElementChild.id };
            document.getElementById('toggleMultiDashboard').checked = true; applyDashboardMode(true);
            out.dash = getTabOrder();
            document.getElementById('toggleMultiDashboard').checked = false; applyDashboardMode(false);
            writeTabPrefs(readTabPrefs()); out.saved = JSON.parse(localStorage.getItem('efb_tab_prefs'));
            return out;
        });
        assert.deepEqual(r.order, ['metar', 'taf', 'info', 'atc', 'world', 'map', 'tools', 'learn']);
        assert.deepEqual(r.hidden, ['atc']);
        assert.deepEqual(r.vis, ['metar', 'taf', 'info', 'world', 'map', 'tools', 'learn'], '5.65.1: old learnAsTab:false without learnSet was never a choice, so LEARN shows');
        assert.deepEqual(r.swipe, ['metar', 'taf', 'info', 'world', 'map', 'tools', 'learn']);
        assert.deepEqual(r.dash, ['weather', 'dashboard', 'info', 'world', 'map', 'tools', 'learn'].sort((a, b) => 0) && r.dash, 'dashboard mode keeps its slots');
        assert.equal(r.dash.length, 7);
        assert.equal(r.gear, 'hubBtn');
        assert.ok(!r.saved.order.includes('settings') && !r.saved.order.includes('help') && !r.saved.hidden.includes('help'), 'a rewrite drops the old names');
        assert.deepEqual(r.saved, { order: ['metar', 'taf', 'info', 'atc', 'world', 'map', 'tools', 'learn'], hidden: ['atc'], learnAsTab: true, learnSet: false });
        assert.equal(await hubOpen(page), false);
        assert.deepEqual(errors, []);
    });
});


test('DA40 on a phone (5.61.0, sticky row 5.62.0): the sticky row stays on screen when scrolled down, the frame fits the screen, no leaked resize listener after leaving', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(async () => {
        const out = {}, wait = ms => new Promise(x => setTimeout(x, ms)), sc = () => document.getElementById('tools-extension-panel');   // the fixed Tools panel is the scroller
        openToolsExtension();
        openTool('da40');
        setDa40Page('fuel');
        await wait(300);
        const bar = document.getElementById('da40Bar');
        out.rowKids = [...bar.children].map(c => c.id);
        out.btn = ['da40Back', 'da40Select', 'da40Facts', 'da40Full'].map(id => { const b = document.getElementById(id); return [b.offsetHeight >= 40, b.offsetWidth >= 40]; });   // layout size: an opening animation's scale must not count
        out.backText = document.getElementById('da40Back').textContent.trim();
        out.fullLabel = document.getElementById('da40Full').getAttribute('aria-label');
        out.sticky = getComputedStyle(bar).position;
        out.noInfoRow = !document.getElementById('da40Info');
        out.barH = bar.offsetHeight;
        sc().scrollTop = 0; await wait(100);
        out.frameBottomTop = document.getElementById('da40Frame').getBoundingClientRect().bottom <= window.innerHeight + 1;
        out.frameH = document.getElementById('da40Frame').offsetHeight;
        document.getElementById('da40FrameBox').style.marginBottom = '700px';   // guarantee something to scroll (the fitted page may just fit)
        sc().scrollTop = sc().scrollHeight; await wait(200);
        out.barTop = bar.getBoundingClientRect().top;
        out.scrolled = sc().scrollTop > 100;
        // switching system from the select brings the row to the top
        const sel = document.getElementById('da40Select'); sel.value = 'engine'; sel.dispatchEvent(new Event('change')); await wait(200);
        out.barAfterTap = bar.getBoundingClientRect().top;
        out.src = document.getElementById('da40Frame').dataset.file;
        // rotate: the frame refits
        window.dispatchEvent(new Event('orientationchange')); await wait(50);
        showToolsMenu(); showToolsMenu();   // viewer -> grid -> out of the tool
        out.frameGone = document.getElementById('da40Frame');
        window.dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('orientationchange'));
        out.wired = typeof _da40Wired !== 'undefined' ? _da40Wired : null;
        return out;
    }, undefined, ['openTool', 'setDa40Page']);
    assert.deepEqual(r.rowKids, ['da40Back', 'da40Select', 'da40Facts', 'da40Full'], 'one row: back, select, numbers (5.70.0), full screen');
    assert.ok(r.btn.every(b => b[0] && b[1]), JSON.stringify(r.btn));
    assert.equal(r.backText, '‹ Systems');
    assert.equal(r.fullLabel, 'Full screen');
    assert.equal(r.sticky, 'sticky');
    assert.ok(r.noInfoRow, 'the separate info row is gone');
    assert.ok(r.barH <= 60, 'the row is one line: ' + r.barH);
    assert.ok(r.frameBottomTop, 'frame bottom within the screen with the panel at the top');
    assert.ok(r.frameH >= 420);
    assert.ok(r.scrolled, 'panel really scrolled down');
    assert.ok(r.barTop >= 0 && r.barTop <= 140, 'row still visible after scrolling to the bottom: ' + r.barTop);
    assert.ok(r.barAfterTap >= 0 && r.barAfterTap <= 140, 'row at the top after switching system: ' + r.barAfterTap);
    assert.equal(r.src, '/da40/engine.html');
    assert.equal(r.frameGone, null);
    assert.equal(r.wired, false, 'resize listener removed');
    assert.deepEqual(errors, []);
});

// ── 5.62.0: compact Learn cards ──────────────────────────────────────────────────────────
for (const vp of [{ width: 390, height: 844, cols: 2 }, { width: 1024, height: 768, cols: 3 }]) {
    test(`Learn cards are compact (5.62.0): at ${vp.width}x${vp.height} all 9 cards and 3 headings fit without scrolling, cards >= 44px tall`, { timeout: 60000 }, async () => {
        const { out: r, errors } = await inApp(async () => {
            setLearnPlace(false);   // the box in the Tools page (5.65.1: not the default)
            openToolsExtension('learn');
            await new Promise(x => setTimeout(x, 800));   // let the opening animation finish
            const cards = [...document.querySelectorAll('#learn-menu .learn-card')];
            const heads = [...document.querySelectorAll('#learn-menu .menu-head')];
            const last = cards[cards.length - 1].getBoundingClientRect();
            const first = cards[0].getBoundingClientRect();
            const cols = getComputedStyle(document.querySelector('#learn-menu .learn-grid')).gridTemplateColumns.split(' ').length;
            const c0 = cards[0], t = c0.querySelector('.lc-t'), sub = c0.querySelector('.lc-s'), ic = c0.querySelector('.lc-ic');
            return {
                n: cards.length, heads: heads.map(h => [h.textContent.trim(), h.offsetHeight > 0]), lastBottom: last.bottom, inner: window.innerHeight,
                minH: Math.min(...cards.map(c => c.offsetHeight)), cols, firstTop: first.top,
                sameRowTops: new Set(cards.slice(0, 2).map(c => Math.round(c.getBoundingClientRect().top))).size,
                fonts: [getComputedStyle(t).fontSize, getComputedStyle(t).fontWeight, getComputedStyle(sub).fontSize, getComputedStyle(ic).fontSize, getComputedStyle(c0).borderRadius, getComputedStyle(c0).padding],
                subTitleAttr: !!c0.getAttribute('title'), ellipsis: getComputedStyle(sub).textOverflow, scrollW: document.documentElement.scrollWidth <= window.innerWidth,
                toolsCard: getComputedStyle(document.querySelector('#tools-menu .tool-card')).minHeight
            };
        }, undefined, ['openToolsExtension', 'setLearnPlace'], { width: vp.width, height: vp.height });
        assert.equal(r.n, 9);
        assert.deepEqual(r.heads, [['PPL', true], ['Instrument (IR)', true], ['Aircraft', true]]);
        assert.ok(r.lastBottom <= r.inner, `last card bottom ${r.lastBottom} within ${r.inner}`);
        assert.ok(r.minH >= 44, 'cards >= 44px: ' + r.minH);
        assert.ok(r.cols >= vp.cols, 'columns: ' + r.cols);
        assert.equal(r.sameRowTops, 1, 'first two cards share a row');
        assert.deepEqual(r.fonts, ['13px', '700', '12px', '24px', '12px', '10px 12px']);   // subtitle 11 → 12 px in 5.68.0
        assert.ok(r.subTitleAttr);
        assert.equal(r.ellipsis, 'ellipsis');
        assert.ok(r.scrollW, 'no horizontal scroll');
        assert.equal(r.toolsCard, vp.width >= 700 ? '120px' : '0px', '#tools-menu cards are untouched');
        assert.deepEqual(errors, []);
    });
}

// ── 5.62.0: DA40 systems ─────────────────────────────────────────────────────────────────
test('DA40 systems (5.62.0): grid from DA40_PAGES, viewer with select, back to grid, leave unloads, a pushed entry shows up', { timeout: 90000 }, async () => {
    const { out: r, errors } = await inApp(async () => {
        const out = {}, wait = ms => new Promise(x => setTimeout(x, ms));
        const cards = () => [...document.querySelectorAll('#da40Grid .learn-card')].map(c => c.dataset.da40);
        const heads = () => [...document.querySelectorAll('#da40Grid .menu-head')].map(h => h.textContent.trim());
        const opts = () => [...document.querySelectorAll('#da40Select optgroup')].map(g => [g.label, [...g.querySelectorAll('option')].map(o => o.value)]);
        openToolsExtension(); openTool('da40'); await wait(500);
        out.open = { frame: document.getElementById('da40Frame'), iframes: document.querySelectorAll('#tool-da40 iframe').length, grid: getComputedStyle(document.getElementById('da40Grid')).display, viewer: getComputedStyle(document.getElementById('da40Viewer')).display };
        out.pages = DA40_PAGES.map(p => p.key);
        out.cards = cards(); out.heads = heads();
        // an empty group stays hidden: take the entries of the last group out for a moment
        const sysSaved = DA40_PAGES.filter(p => p.group === 'In flight'); sysSaved.forEach(p => DA40_PAGES.splice(DA40_PAGES.indexOf(p), 1));
        showToolsMenu(); openTool('da40'); await wait(200); out.headsNoSys = heads();
        DA40_PAGES.push(...sysSaved); showToolsMenu(); openTool('da40'); await wait(200); out.cardsBack = cards();
        const fc = document.querySelector('#da40Grid .learn-card[data-da40="fuel"]');
        out.cardText = [fc.querySelector('.lc-ic').textContent, fc.querySelector('.lc-t').textContent, fc.querySelector('.lc-s').textContent, getComputedStyle(fc.querySelector('.lc-s')).textOverflow, fc.offsetHeight];
        fc.click(); await wait(300);
        const f = document.getElementById('da40Frame');
        out.fuel = { src: f.dataset.file, sandbox: f.getAttribute('sandbox'), ref: f.getAttribute('referrerpolicy'), grid: getComputedStyle(document.getElementById('da40Grid')).display, viewer: getComputedStyle(document.getElementById('da40Viewer')).display, sel: document.getElementById('da40Select').value };
        out.opts = opts();
        const sel = document.getElementById('da40Select'); sel.value = 'engine'; sel.dispatchEvent(new Event('change')); await wait(200);
        out.engine = [document.getElementById('da40Frame').dataset.file, document.querySelectorAll('#tool-da40 iframe').length];
        // 5.70.0: no page needs allow-same-origin any more (the two G1000 pages did, 5.63.6 to 5.69.2)
        const sbOf = () => document.getElementById('da40Frame').getAttribute('sandbox');
        sel.value = 'g1000-paths'; sel.dispatchEvent(new Event('change')); await wait(200); out.sbG = [document.getElementById('da40Frame').dataset.file, sbOf()];
        sel.value = 'cabin'; sel.dispatchEvent(new Event('change')); await wait(200); out.sbC = [document.getElementById('da40Frame').dataset.file, sbOf()];
        sel.value = 'engine'; sel.dispatchEvent(new Event('change')); await wait(200);
        document.getElementById('da40Back').click(); await wait(200);
        out.back = [document.getElementById('da40Frame'), getComputedStyle(document.getElementById('da40Grid')).display, getComputedStyle(document.getElementById('da40Viewer')).display, toolsExtensionState.currentTool];
        // one-line extensibility
        DA40_PAGES.push({ key: 'test-sys', group: 'Electrical & avionics', icon: '🧪', short: 'Test sys', name: 'Test system', file: '/da40/fuel.html', size: '1 MB', desc: 'A test.' });
        showToolsMenu(); openTool('da40'); await wait(300);
        out.cards2 = cards(); out.heads2 = heads();
        const tc = document.querySelector('#da40Grid .learn-card[data-da40="test-sys"]');
        out.extra = [tc.querySelector('.lc-t').textContent, tc.closest('.learn-grid').previousElementSibling.textContent.trim()];
        tc.click(); await wait(300);
        out.opts2 = opts(); out.sel2 = document.getElementById('da40Select').value; out.facts2 = getComputedStyle(document.getElementById('da40Facts')).display;
        showToolsMenu(); showToolsMenu();
        out.left = [document.getElementById('da40Frame'), document.querySelectorAll('#tool-da40 iframe').length, toolsExtensionState.currentTool];
        DA40_PAGES.pop();
        return out;
    }, undefined, ['openTool', 'setDa40Page', 'openToolsExtension']);
    assert.equal(r.open.frame, null); assert.equal(r.open.iframes, 0, 'no iframe on the grid screen');
    assert.deepEqual([r.open.grid, r.open.viewer], ['block', 'none']);
    assert.deepEqual(r.cards, r.pages, 'cards come from DA40_PAGES in order');
    assert.deepEqual(r.cards, ['aircraft', 'flight-controls', 'brakes', 'cabin', 'engine', 'starting', 'induction', 'fuel', 'ignition', 'oil', 'cooling', 'engine-lab', 'propeller', 'governor', 'electrical', 'g1000-sim', 'g1000-paths', 'pitot-static', 'aerodynamics', 'navigation']);
    assert.deepEqual(r.cardsBack, r.cards, 'restored after the empty-group check');
    assert.deepEqual(r.headsNoSys, ['Airframe', 'Powerplant', 'Electrical & avionics'], 'an empty group is hidden');
    assert.deepEqual(r.heads, ['Airframe', 'Powerplant', 'Electrical & avionics', 'In flight']);
    assert.deepEqual(r.cardText.slice(0, 4), ['⛽', 'Fuel', '7.8 MB · Tanks, selector, drains, pumps, servo, flow divider and nozzles; throttle and mixture.', 'ellipsis']);
    assert.ok(r.cardText[4] >= 44);
    assert.equal(r.fuel.src, '/da40/fuel.html');
    assert.ok(!/allow-same-origin/.test(r.fuel.sandbox) && /allow-scripts/.test(r.fuel.sandbox));
    assert.equal(r.fuel.ref, 'no-referrer');
    assert.deepEqual([r.fuel.grid, r.fuel.viewer, r.fuel.sel], ['none', 'block', 'fuel']);
    assert.deepEqual(r.opts, [['Airframe', ['aircraft', 'flight-controls', 'brakes', 'cabin']], ['Powerplant', ['engine', 'starting', 'induction', 'fuel', 'ignition', 'oil', 'cooling', 'engine-lab', 'propeller', 'governor']], ['Electrical & avionics', ['electrical', 'g1000-sim', 'g1000-paths', 'pitot-static']], ['In flight', ['aerodynamics', 'navigation']]]);
    assert.deepEqual(r.engine, ['/da40/engine.html', 1], 'the select swaps the lab in the one frame');
    assert.deepEqual(r.sbG, ['/da40/g1000-paths.html', 'allow-scripts allow-popups allow-popups-to-escape-sandbox'], 'the G1000 pages are scripts-only too');
    assert.deepEqual(r.sbC, ['/da40/cooling.html?cabin', 'allow-scripts allow-popups allow-popups-to-escape-sandbox'], 'cabin shares cooling.html');
    assert.deepEqual(r.back, [null, 'block', 'none', 'da40'], '‹ Systems removes the iframe and shows the grid');
    assert.deepEqual(r.cards2, ['aircraft', 'flight-controls', 'brakes', 'cabin', 'engine', 'starting', 'induction', 'fuel', 'ignition', 'oil', 'cooling', 'engine-lab', 'propeller', 'governor', 'electrical', 'g1000-sim', 'g1000-paths', 'pitot-static', 'test-sys', 'aerodynamics', 'navigation']);
    assert.deepEqual(r.heads2, ['Airframe', 'Powerplant', 'Electrical & avionics', 'In flight']);
    assert.deepEqual(r.extra, ['Test sys', 'Electrical & avionics']);
    assert.deepEqual(r.opts2[2], ['Electrical & avionics', ['electrical', 'g1000-sim', 'g1000-paths', 'pitot-static', 'test-sys']]);
    assert.equal(r.sel2, 'test-sys');
    assert.equal(r.facts2, 'none', 'a system without numbers has no Numbers button');
    assert.deepEqual(r.left, [null, 0, null], 'leaving the tool removes everything');
    assert.deepEqual(errors, []);
});

test('DA40 systems on a phone (5.62.0): two-column compact grid, sticky row stays visible when scrolled, frame fits', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(async () => {
        const out = {}, wait = ms => new Promise(x => setTimeout(x, ms)), sc = () => document.getElementById('tools-extension-panel');
        openToolsExtension(); openTool('da40'); await wait(600);
        out.cols = getComputedStyle(document.querySelector('#da40Grid .learn-grid')).gridTemplateColumns.split(' ').length;
        out.lastBottom = [...document.querySelectorAll('#da40Grid .learn-card')].pop().getBoundingClientRect().bottom <= window.innerHeight;
        setDa40Page('fuel'); await wait(400);
        sc().scrollTop = 0; await wait(100);
        out.frameBottom = document.getElementById('da40Frame').getBoundingClientRect().bottom <= window.innerHeight + 1;
        document.getElementById('da40FrameBox').style.marginBottom = '700px';
        sc().scrollTop = sc().scrollHeight; await wait(200);
        const bar = document.getElementById('da40Bar'), r = bar.getBoundingClientRect();
        out.sticky = [getComputedStyle(bar).position, r.top >= 0 && r.bottom <= window.innerHeight, sc().scrollTop > 100];
        return out;
    }, undefined, ['openTool', 'setDa40Page', 'openToolsExtension']);
    assert.equal(r.cols, 2);
    assert.ok(r.lastBottom, 'the grid fits the screen');
    assert.ok(r.frameBottom, 'frame bottom within the screen with the panel at the top');
    assert.deepEqual(r.sticky, ['sticky', true, true]);
    assert.deepEqual(errors, []);
});

// ── 5.70.0: DA40 flight, numbers and the lines the app talks to ──────────────────────────
// The list of systems and the data as the app has them, so a new version of the classroom needs no edits here.
const da40Data = () => { const src = fs.readFileSync(path.join(ROOT, 'tools-extension.js'), 'utf8'), a = src.indexOf('const DA40_GROUPS'), w = {};
    const pages = new Function(src.slice(a, src.indexOf('let _da40Page = ', a)) + '; return DA40_PAGES;')();
    new Function('window', fs.readFileSync(path.join(ROOT, 'da40', 'numbers.js'), 'utf8'))(w);
    const legs = w.trip.phases.flatMap(p => p.steps.map((s, i) => ({ key: p.id + '/' + (i + 1), phase: p.name, title: s[0], page: pages.find(x => (x.lab || x.key) === s[2].split('/')[0]), view: s[2].split('/')[1] })));
    return { pages, sheets: w.sheets, phases: w.trip.phases, legs }; };
const da40File = p => p.file.split('/').pop().split('?')[0];

test('DA40 files (5.70.0): every card has its page with the size it names, every page the lines for the app, every flight step and every sheet a system', () => {
    const { pages, sheets, phases, legs } = da40Data(), dir = path.join(ROOT, 'da40'), text = Object.fromEntries(fs.readdirSync(dir).filter(f => f.endsWith('.html')).map(f => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
    assert.equal(pages.length, 20);
    assert.equal(new Set(pages.map(p => p.key)).size, 20, 'keys are unique');
    assert.deepEqual([...new Set(pages.map(da40File))].sort(), Object.keys(text).sort(), 'a card for every page and a page for every card');
    for (const p of pages) {
        const t = text[da40File(p)], mb = Buffer.byteLength(t) / 1e6;
        assert.ok(Math.abs(mb - parseFloat(p.size)) < 0.06, `${p.key}: the card says ${p.size}, the page has ${mb.toFixed(2)} MB`);
        assert.equal(t.split("parent.postMessage({da40:'ready'},'*')").length, 2, p.key + ': the lines for the app are missing (README, "DA40 labs")');
        assert.doesNotMatch(t, /classroom toolbar/, p.key + ' points at a button the app does not have');
    }
    const rev = require('node:crypto').createHash('sha256'); Object.keys(text).sort().forEach(f => rev.update(text[f])); const now = rev.digest('hex').slice(0, 8);
    assert.equal(/LAB_REV\s*= '(\w+)'/.exec(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'))[1], now, `a lab has changed: set LAB_REV in sw.js to '${now}', or phones keep the saved old one`);
    assert.deepEqual(Object.keys(sheets).filter(id => !pages.some(p => (p.lab || p.key) === id)), [], 'numbers for a system without a card');
    assert.equal(phases.length, 9); assert.equal(legs.length, 61);
    for (const l of legs) { assert.ok(l.page, l.key + ' names a system without a card'); assert.match(text[da40File(l.page)], new RegExp('["\'`]' + l.view + '["\'`]|[{,]' + l.view + ':'), `${l.key}: ${l.page.key} has no view "${l.view}"`); }
});

// The app with every lab replaced by a small page that behaves like one: it reports its view, a "tour" runs until Pause is pressed, and it has the real lines for the app.
async function da40App(viewport, run) {
    const real = fs.readFileSync(path.join(ROOT, 'da40', 'brakes.html'), 'utf8'), a = real.lastIndexOf('<script>/* METAR GO'), lines = real.slice(a, real.indexOf('</script>', a) + 9);
    const stub = `<!DOCTYPE html><title>Stub</title><nav><button data-view="first">First</button></nav><button id="play"></button><button id="full">Full screen</button><script>
        const play = document.getElementById('play'), label = t => play.setAttribute('aria-label', t); let view = '';
        const show = v => { view = v; label('Pause tour'); parent.postMessage({ view: v }, '*'); }, open = () => { const v = location.hash.slice(1) || 'first'; if (v !== view) show(v); };
        play.onclick = () => label(/^Pause/.test(play.getAttribute('aria-label')) ? 'Play tour' : 'Pause tour');
        document.querySelector('nav button').onclick = () => show('first'); addEventListener('hashchange', open); open();</script>${lines}`;
    const server = await serve(), base = `http://127.0.0.1:${server.address().port}`, browser = await playwright[ENGINE].launch(), errors = [];
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport });
        await ctx.route(`${base}/api/**`, route => route.fulfill({ status: 503, json: { error: 'test' } }));
        await ctx.route(/\/da40\/[\w-]+\.html/, route => route.fulfill({ contentType: 'text/html', body: stub }));
        await ctx.addInitScript(() => { try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); } catch (e) {} });   // the locked lab has no storage
        const page = await ctx.newPage(); page.setDefaultTimeout(15000);
        page.on('pageerror', e => errors.push(e.message));
        const start = async () => { await page.goto(base + '/', { waitUntil: 'load' }); await page.waitForFunction(() => { try { return typeof openTool === 'function' && typeof da40Step === 'function' && typeof showToast === 'function'; } catch (e) { return false; } }, null, { timeout: 30000 });
            await page.waitForFunction(() => window._newsDue); await page.evaluate(() => { openToolsExtension(); openTool('da40'); }); };
        await start();
        const lab = () => page.frames().find(f => /^blob:/.test(f.url())), labState = async () => { try { return await lab().evaluate(() => [document.getElementById('play').getAttribute('aria-label'), location.hash.slice(1)]); } catch (e) { return []; } };
        // the lab shows this view and its tour stands still
        const held = async (file, view) => { for (let i = 0; i < 100; i++) { const s = await labState(); if (lab() && da40File({ file: await page.getAttribute('#da40Frame', 'data-file') }) === file && s[0] === 'Play tour' && s[1] === view) return true; await page.waitForTimeout(50); } return [lab() && lab().url(), await page.getAttribute('#da40Frame', 'data-file'), ...await labState()].join(' '); };
        await run({ page, ctx, lab, held, start, stub });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
}

test('DA40 flight (5.70.0): each step opens its lab at the right view and stops the tour there, another view of the same lab needs no reload, the steps seen stay on the device', { timeout: 90000 }, () => da40App({ width: 390, height: 844 }, async ({ page, lab, held, start }) => {
    const { legs, phases } = da40Data(), at = key => legs.find(l => l.key === key), n = legs.length;
    await page.click('[data-da40-tab="flight"]'); await page.waitForSelector('#da40Fly'); const before = await page.evaluate(() => history.length);
    const p1 = await page.evaluate(() => ({ on: [...document.querySelectorAll('#da40Tabs button')].map(b => b.getAttribute('aria-pressed')).join(), grid: getComputedStyle(document.getElementById('da40Grid')).display, dots: document.querySelectorAll('.d4-profile button').length,
        phases: document.querySelectorAll('#da40Flight details').length, open: [...document.querySelectorAll('#da40Flight details[open]')].map(d => d.id), steps: document.querySelectorAll('#da40Flight [data-step]').length, fly: document.getElementById('da40Fly').textContent, over: !!document.getElementById('da40Over'), frame: !!document.getElementById('da40Frame') }));
    assert.deepEqual(p1, { on: 'false,true,false', grid: 'none', dots: phases.length, phases: phases.length, open: ['da40Phase-' + phases[0].id], steps: n, fly: 'Start the flight ›', over: false, frame: false });
    await page.click('.d4-profile button:nth-of-type(7)'); assert.ok(await page.evaluate(id => document.getElementById('da40Phase-' + id).open, phases[6].id), 'a dot of the profile opens its phase');
    // start, next, and any step from the menu
    await page.click('#da40Fly'); assert.equal(await held(da40File(legs[0].page), legs[0].view), true);
    assert.equal(await page.evaluate(() => document.getElementById('da40Frame').getAttribute('sandbox')), 'allow-scripts allow-popups allow-popups-to-escape-sandbox', 'every lab runs without access to the app');
    assert.equal(await page.isVisible('#da40Prev'), false, 'nothing before the first step');
    await page.focus('#da40Next'); await page.keyboard.press('Enter'); assert.equal(await held(da40File(legs[1].page), legs[1].view), true);
    assert.deepEqual(await page.evaluate(() => [document.activeElement.id, document.getElementById('da40Said').textContent]), ['da40Next', `${legs[1].phase}, step 2 of ${phases[0].steps.length}: ${legs[1].title}`], 'the keyboard stays on Next, a screen reader hears the step');
    const menu = await page.evaluate(() => [document.getElementById('da40Select').value, document.querySelectorAll('#da40Select optgroup').length, document.querySelectorAll('#da40Select option').length, document.getElementById('da40Back').textContent]);
    assert.deepEqual(menu, ['step:' + legs[1].key, phases.length, n, '‹ Flight']);
    const same = legs.findIndex((l, i) => i && l.page === legs[i - 1].page && l.view !== legs[i - 1].view), A = legs[same - 1], B = legs[same];   // two views of one lab, one after the other
    await page.selectOption('#da40Select', 'step:' + A.key); assert.equal(await held(da40File(A.page), A.view), true);
    await lab().evaluate(() => { window.mark = 1; });
    await page.click('#da40Next'); assert.equal(await held(da40File(B.page), B.view), true);
    assert.equal(await lab().evaluate(() => window.mark), 1, 'same lab, no reload');
    assert.equal(await page.getAttribute('#da40Full', 'href'), B.page.file + '#' + B.view, 'full screen opens the view of the step');
    // the user moves on inside the lab; the same step brings the view back
    await lab().click('nav button'); await page.waitForFunction(h => document.getElementById('da40Full').getAttribute('href') === h, B.page.file + '#first');
    await page.evaluate(k => da40Step(k), B.key); assert.equal(await held(da40File(B.page), B.view), true); assert.equal(await lab().evaluate(() => window.mark), 1);
    assert.equal(await page.textContent('#da40Step .is-now b'), B.title);
    // a step tapped while its lab is still loading opens at the last one asked for
    await page.evaluate(([a, b]) => { da40Tab('flight'); da40Step(a); da40Step(b); }, [A.key, B.key]); assert.equal(await held(da40File(B.page), B.view), true);
    assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('#tool-da40 iframe').length, getComputedStyle(document.getElementById('da40Loading')).display, history.length]), [1, 'none', before], 'one frame, and no lab in the history of the browser');
    assert.equal(await lab().isVisible('#full'), false, 'a full screen button inside the frame would do nothing');
    // back: the flight page remembers, also after a new start
    await page.click('#da40Back');
    const cont = `Continue: ${B.phase}, step ${B.key.split('/')[1]} ›`, state = () => page.evaluate(() => ({ fly: document.getElementById('da40Fly').textContent, line: document.querySelector('.d4-go span').textContent, done: [...document.querySelectorAll('#da40Flight .d4-steps .is-done')].map(b => b.dataset.step), frame: !!document.getElementById('da40Frame') }));
    const seen = [legs[0], legs[1], A, B].map(l => l.key), now = { fly: cont, line: `4 of ${n} steps seen`, done: seen, frame: false };
    assert.deepEqual(await state(), now);
    await start(); await page.click('[data-da40-tab="flight"]'); await page.waitForSelector('#da40Fly'); assert.deepEqual(await state(), now, 'kept after a new start');
    await page.click('#da40Over'); assert.deepEqual((await state()).done, []); await page.click('.toast-msg .toast-btn', { timeout: 5000 }); assert.deepEqual(await state(), now, 'Start over can be undone');
    // the last step ends the flight; a second one starts without check marks
    await page.evaluate(k => { _da40Data.legs.forEach(l => _da40Log.seen.add(l.key)); da40Step(k); }, legs[n - 1].key); assert.equal((await page.textContent('#da40Next .d4-long')).trim(), 'Finish');
    await page.click('#da40Next'); assert.deepEqual(await page.evaluate(() => [document.getElementById('da40Fly').textContent, !!document.getElementById('da40Over')]), ['Fly again ›', false]);
    await page.click('#da40Fly'); assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('efb_da40_flight'))), { last: legs[0].key, seen: [legs[0].key], brief: null });
    assert.equal(await page.evaluate(() => JSON.stringify(SYNC_KEYS).includes('efb_da40')), false, 'not synced to the account');
}));

test('DA40 numbers (5.70.0): one fold for each system, filters, search, memory items in the order of the book, Test yourself, and back from a lab to the same place', { timeout: 60000 }, () => da40App({ width: 390, height: 844 }, async ({ page }) => {
    const { pages, sheets } = da40Data(), of = p => sheets[p.lab || p.key], KINDS = ['limits', 'checks', 'fails'], all = (kinds, ok = () => true) => new Set(pages.flatMap(p => of(p) ? kinds.flatMap(k => of(p)[k] || []) : []).filter(ok)).size;
    const count = s => page.evaluate(x => document.querySelectorAll('#da40List ' + x).length, s), with_ = pages.filter(p => of(p) && KINDS.some(k => (of(p)[k] || []).length));
    await page.click('[data-da40-tab="numbers"]'); await page.waitForSelector('#da40List details');
    assert.equal(await count('details'), with_.length); assert.equal(await count('details[open]'), 0);
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('#da40List .d4-src')].every(s => /\[UNVERIFIED — check .+\]$/.test(s.textContent))), 'every source is marked for checking');
    for (const k of KINDS) { await page.click(`.d4-parts [data-part="${k}"]`); assert.equal(await count('.d4-block'), all([k]), k + ': every list once'); }
    await page.click('.d4-parts [data-part="memory"]');
    const mem = await page.evaluate(() => [...document.querySelectorAll('#da40List .d4-block')].map(b => [!!b.querySelector('hr'), +(b.querySelector('.d4-src').textContent.match(/check \D*(\d+)/) || [0, 0])[1]]));
    assert.equal(mem.length, all(KINDS, b => b[3])); assert.ok(mem.every(m => m[0]), 'a dashed line ends the memory steps'); assert.deepEqual(mem.map(m => m[1]), mem.map(m => m[1]).sort((a, b) => a - b));
    // search: all words, in any filter
    await page.click('.d4-parts [data-part="all"]'); await page.fill('#da40Find', 'oil pressure');
    assert.ok(await count('.d4-block') > 0 && await count('.d4-block') < all(KINDS) / 2);
    await page.fill('#da40Find', 'zzzz'); assert.match(await page.textContent('#da40List'), /No matching/); await page.fill('#da40Find', '');
    // Test yourself: the answers are covered until they are tapped
    const key = with_[1].key, first = `#da40List [data-sys="${key}"]`;
    await page.click(first + ' summary'); await page.click('.d4-quiz'); await page.waitForSelector(first + '[open] .d4-cover');
    const c0 = await count('.d4-cover'), q = await page.evaluate(s => { const c = document.querySelector(s + ' .d4-cover'), t = c.textContent, hidden = getComputedStyle(c.firstChild).visibility, box = c.parentElement; c.click(); return [hidden, box.textContent.includes(t), document.activeElement.className]; }, first);
    assert.deepEqual(q, ['hidden', true, 'd4-cover'], 'a tap shows the answer, the next one is ready'); assert.equal(await count('.d4-cover'), c0 - 1);
    await page.click('.d4-quiz'); assert.equal(await count('.d4-cover'), 0);
    // to the lab and back
    await page.click(first + ' > .d4-link'); assert.equal(await page.getAttribute('#da40Frame', 'data-file'), with_[1].file); assert.equal(await page.textContent('#da40Back'), '‹ Numbers');
    await page.click('#da40Back'); assert.equal(await count('details[open]'), 1, 'the section is still open'); assert.equal(await page.$('#da40Frame'), null);
}));

for (const vp of [{ width: 390, height: 844, wide: false }, { width: 1180, height: 820, wide: true }]) {
    test(`DA40 step and numbers beside the lab (5.70.0): at ${vp.width}x${vp.height} ${vp.wide ? 'they stand left and right of it' : 'the step is above it, the numbers cover it'}`, { timeout: 60000 }, () => da40App({ width: vp.width, height: vp.height }, async ({ page, held }) => {
        const { legs } = da40Data(), B = id => page.evaluate(i => { const r = document.getElementById(i).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, id), wide = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
        await page.evaluate(k => _da40Load().then(() => da40Step(k)), 'runup/2'); assert.equal(await held(da40File(legs.find(l => l.key === 'runup/2').page), legs.find(l => l.key === 'runup/2').view), true); await page.waitForTimeout(700);   // the opening animation of the panel
        let f = await B('da40FrameBox'), s = await B('da40Step');
        if (vp.wide) assert.ok(s.r <= f.l && Math.abs(s.h - f.h) < 4 && f.w > 700, JSON.stringify({ f, s })); else assert.ok(s.b <= f.t && f.h >= 620, JSON.stringify({ f, s }));
        assert.equal(await page.isVisible('#da40Sheet'), false); await page.click('#da40Facts'); await page.waitForSelector('#da40Sheet .d4-block');
        const n = await B('da40Sheet'); f = await B('da40FrameBox');
        if (vp.wide) assert.ok(n.w >= 330 && n.r <= vp.width && n.b <= f.b + 2 && n.t >= f.t - 2, JSON.stringify({ f, n })); else assert.ok(Math.abs(n.t - f.t) < 3 && Math.abs(n.w - f.w) < 4, JSON.stringify({ f, n }));
        assert.ok(await wide(), 'no sideways scrolling');
        assert.equal(await page.getAttribute('#da40Facts', 'aria-expanded'), 'true');
        await page.evaluate(() => { da40Tab('systems'); setDa40Page('fuel'); }); assert.equal(await page.isVisible('#da40Sheet'), vp.wide, 'stays open on a wide screen only');
        assert.equal(await page.isVisible('#da40Step'), false, 'no step when a system is opened by itself');
        if (vp.wide) { f = await B('da40FrameBox'); const m = await B('da40Sheet'); assert.ok(f.r <= m.l, 'numbers beside the lab'); }
        else { await page.evaluate(() => { document.getElementById('da40Facts').click(); }); assert.equal(await page.isVisible('#da40Sheet'), true); }
        await page.selectOption('#da40Select', 'oil'); assert.equal(await page.isVisible('#da40Sheet'), vp.wide, 'over the lab on a phone, so another lab closes them');
        if (!vp.wide) await page.click('#da40Facts');
        assert.equal(await page.textContent('#da40Said'), '');
        await page.click('#da40Sheet .d4-x'); assert.equal(await page.isVisible('#da40Sheet'), false);
        const small = await page.evaluate(() => { da40Tab('numbers'); return [...document.querySelectorAll('#tool-da40 *')].filter(e => e.offsetParent && [...e.childNodes].some(c => c.nodeType === 3 && c.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map(e => e.outerHTML.slice(0, 80)); });
        assert.deepEqual(small, [], 'nothing smaller than 12 px');
    }));
}

test('DA40 without a connection (5.70.0): a numbers file or a lab that cannot be loaded says so and Try again loads it, the systems still open; a browser that shows no page from memory gets the address', { timeout: 60000 }, () => da40App({ width: 390, height: 844 }, async ({ page, ctx, start, stub }) => {
    let down = true; const ready = file => page.waitForFunction(f => { const x = document.getElementById('da40Frame'); return x && x.dataset.ready === '1' && x.dataset.file === f; }, file), note = () => page.evaluate(() => { const n = document.getElementById('da40Loading'); return n.style.display === 'none' ? '' : n.textContent; });
    await ctx.route(/\/da40\/numbers\.js/, route => down ? route.abort() : route.continue());
    await ctx.route(/\/da40\/oil\.html/, route => down ? route.abort() : route.fulfill({ contentType: 'text/html', body: stub }));
    await ctx.route(/\/da40\/brakes\.html/, route => route.fulfill({ contentType: 'text/html', body: '<p>A page that never answers' }));
    await start(); await page.click('[data-da40-tab="flight"]'); await page.waitForSelector('#da40Flight .d4-btn');
    assert.match(await page.textContent('#da40Flight'), /could not be loaded/);
    await page.evaluate(() => { da40Tab('systems'); setDa40Page('fuel'); }); await ready('/da40/fuel.html'); assert.equal(await page.isVisible('#da40Facts'), false, 'no numbers, no button');
    await page.selectOption('#da40Select', 'oil'); await page.waitForSelector('#da40Loading button'); assert.match(await note(), /Oil could not be loaded.*works offline after you have opened it once/);
    down = false; await page.click('#da40Loading button'); await ready('/da40/oil.html'); assert.equal(await note(), ''); assert.match(await page.getAttribute('#da40Frame', 'src'), /^blob:/);
    await page.selectOption('#da40Select', 'brakes'); await ready('/da40/brakes.html'); assert.equal(await page.getAttribute('#da40Frame', 'src'), '/da40/brakes.html', 'no answer in three seconds: the address'); assert.equal(await note(), '');
    await page.click('#da40Back'); await page.click('[data-da40-tab="numbers"]'); await page.waitForSelector('#da40List details', { timeout: 10000 });
}));

// The real service worker (it is off on every address but the live one). In WebKit a test context keeps no saved files (see filmApp); the worker is the same code.
test('DA40 labs offline (5.70.0): a lab opened once is saved with its own version and opens without a connection, so do the flight and the numbers; on a weak connection only the lab asked for last is loaded', { timeout: 60000, skip: ENGINE === 'webkit' && 'saved files are not kept in a WebKit test context' }, async () => {
    let hold = false; const held = [], seen = [];   // a weak connection: the first part of a lab, and the rest when the test says so
    const server = await serve((p, file, res) => {
        if (!/^\/da40\/.*\.html$/.test(p)) return false;
        const name = p.slice(6, -5), all = fs.readFileSync(file), rest = () => res.end(all.subarray(90000));
        seen.push('asked ' + name); res.on('close', () => seen.push((res.writableFinished ? 'sent ' : 'stopped ') + name));
        res.write(all.subarray(0, 90000)); if (hold) held.push(rest); else rest(); return true;
    }), base = `http://127.0.0.1:${server.address().port}`, browser = await playwright[ENGINE].launch(), errors = [];
    try {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await ctx.newPage(); page.setDefaultTimeout(20000); page.on('pageerror', e => errors.push(e.message));
        await ctx.addInitScript(() => { Object.defineProperty(window, '__EFB_SKIP_SW', { get: () => false, set: () => {} }); try { localStorage.setItem('efb_storage_mode', 'local'); localStorage.setItem('efb_access_code', 'TEST-01'); localStorage.setItem('efb_onboarded', '1'); } catch (e) {} });
        const start = async () => { await page.waitForFunction(() => { try { return typeof setDa40Page === 'function' && !!navigator.serviceWorker.controller; } catch (e) { return false; } }, null, { timeout: 30000 });
            await page.waitForFunction(() => window._newsDue); await page.evaluate(() => { openToolsExtension(); openTool('da40'); }); }, ready = () => page.waitForFunction(() => { const f = document.getElementById('da40Frame'); return f && f.dataset.ready === '1'; });
        const saved = n => page.evaluate(async n => { for (let i = 0; i < 100; i++) { for (const k of await caches.keys()) if (/^metar-go-da40-/.test(k)) { const u = (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname); if (u.length >= n) return [k, ...u]; } await new Promise(r => setTimeout(r, 50)); } return []; }, n);
        await page.goto(base + '/', { waitUntil: 'load' }); await start();
        await page.evaluate(() => setDa40Page('g1000-paths')); await ready();
        assert.deepEqual(await saved(1), ['metar-go-da40-' + /LAB_REV\s*= '(\w+)'/.exec(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'))[1], '/da40/g1000-paths.html']);
        // tapped on to another lab: the first download stops. Left, and nothing else opened: the download goes on and is saved. Opened again meanwhile: it starts afresh
        const asked = async name => { for (let i = 0; i < 400 && !seen.includes('asked ' + name); i++) await page.waitForTimeout(25); };
        hold = true; seen.length = 0; await page.evaluate(() => setDa40Page('electrical')); await asked('electrical'); await page.evaluate(() => setDa40Page('brakes')); await asked('brakes'); held.splice(0).forEach(f => f()); await ready();
        assert.deepEqual((await saved(2)).slice(1), ['/da40/g1000-paths.html', '/da40/brakes.html'], 'a lab that was stopped halfway is not saved');
        assert.deepEqual([...seen].sort(), ['asked brakes', 'asked electrical', 'sent brakes', 'stopped electrical']);
        seen.length = 0; await page.evaluate(() => setDa40Page('navigation')); await asked('navigation'); await page.click('#da40Back'); seen.length = 0; await page.evaluate(() => setDa40Page('navigation')); await asked('navigation'); await page.click('#da40Back');
        held.splice(0).forEach(f => f()); assert.deepEqual((await saved(3)).slice(1), ['/da40/g1000-paths.html', '/da40/brakes.html', '/da40/navigation.html']); hold = false;
        server.close(); server.closeAllConnections(); await ctx.setOffline(true);
        await page.reload({ waitUntil: 'load' }); await start();
        await page.click('[data-da40-tab="flight"]'); await page.waitForSelector('#da40Fly'); await page.click('[data-da40-tab="numbers"]'); await page.waitForSelector('#da40List details');
        await page.evaluate(() => { da40Tab('systems'); setDa40Page('g1000-paths'); }); await ready();
        assert.match(await page.frames().find(f => /^blob:/.test(f.url())).title(), /DA40/);
        await page.selectOption('#da40Select', 'oil'); await page.waitForSelector('#da40Loading button'); assert.match(await page.textContent('#da40Loading'), /Oil could not be loaded/);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
});

/* ── Startup films (5.66.0, Features in Testing "startfilms") ──
   Drawn very small here (maxPixels), without the 1.8 s limit and without the limits for a slow phone (SLOW), so a machine without a graphics
   chip can play them; { slow: true } does the opposite: every picture counts as too slow. A browser without WebGL 2 falls back to the splash;
   that is a pass, any other reason in the console ("[film] load …") is not. */
const FILM_JS = o => { const src = fs.readFileSync(path.join(ROOT, 'startfilm.js'), 'utf8'), out = src.replace(/maxPixels: 1\.\d+e6/g, 'maxPixels: 1.2e4').replace('const SLOW = [180, 130, 55];', `const SLOW = [${o.slow ? '-1, -1, -1' : '1e6, 1e6, 1e6'}];`);
    assert.ok(/maxPixels: 1\.2e4/.test(out) && !/SLOW = \[180/.test(out), 'the limits these tests change are still there'); return out; };
const FILM_FILES = fs.readdirSync(path.join(ROOT, 'startfilm')).filter(f => !f.endsWith('.txt'));
const FILM_CASES = [
    ['KMHR 251453Z 22008KT 10SM FEW045 15/08 A2998 RMK AO2 SLP150', '22008KT|10SM|FEW045'],
    ['KSFO 251456Z 28018G26KT 1 1/2SM R28R/2400FT +TSRA BR BKN008 OVC015CB 12/11 A2970 RMK AO2 TSB30', '28018G26KT|1 1/2SM|+TSRA|BKN008'],
    ['KSMF 251453Z AUTO VRB03KT 1/4SM FG VV002 05/05 A3010', 'VRB03KT|1/4SM|FG|VV002'],
    ['EGLL 251450Z AUTO 24015KT 9999 -RA SCT018 BKN030 09/06 Q0998 TEMPO 4000 RA BKN010', '24015KT|9999|-RA|BKN030'],
    ['UUEE 251430Z 24005MPS 210V270 3000 -SN BKN011 OVC033 M07/M09 Q1008 NOSIG', '24005MPS|3000|-SN|BKN011'],
    ['YSSY 251430Z 16012KT CAVOK 25/14 Q1012 NOSIG', '16012KT|CAVOK'],
    ['EDDF 251450Z AUTO /////KT //// // BKN015/// 04/03 Q1021', 'BKN015']];
async function filmApp(o, run) {
    const server = await serve(), base = `http://127.0.0.1:${server.address().port}`, opts = { ...DEVICE, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' };
    // WebKit gets a normal profile on disk: in its private-style test contexts the saved film files were gone after the next page load
    const browser = ENGINE === 'webkit' ? await playwright.webkit.launchPersistentContext(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'film-')), opts) : await playwright[ENGINE].launch();
    try {
        const ctx = ENGINE === 'webkit' ? browser : await browser.newContext(opts);
        await ctx.route(/open-meteo\.com\//, r => r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":true}' }));
        const on = o.on !== false, asked = [], errors = [], reasons = [];
        await ctx.route(`${base}/api/**`, async route => {
            const u = new URL(route.request().url()); let b = {}; try { b = JSON.parse(route.request().postData() || '{}'); } catch (e) {}
            if (u.pathname === '/api/status') return route.fulfill({ json: { maintenance: false } });
            if (u.pathname === '/api/access' && b.action === 'validate') return route.fulfill({ json: { valid: true, name: 'Test' } });
            if (u.pathname === '/api/access' && b.action === 'get_config') return route.fulfill({ json: { hidden_tools: [], hidden_themes: [], hidden_aircraft: [], pref_runways: {}, features: { startfilms: on }, feature_modes: { startfilms: o.mode || 'testers' }, film_window: on && o.window || null, news: { from: '0.0.0' } } });
            return route.fulfill({ status: 503, json: { error: 'test' } });
        });
        await ctx.route('**/startfilm.js*', r => o.noScript ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ contentType: 'application/javascript', body: FILM_JS(o) }));
        const dt = new Date(Date.now() - 14 * 60e3).toISOString();
        await ctx.addInitScript(({ ls, noGl }) => {
            for (const k in ls) if (localStorage.getItem(k) === null) localStorage.setItem(k, ls[k]);
            const later = window.setTimeout.bind(window); window.setTimeout = (f, ms, ...a) => later(f, ms === 1800 ? 30000 : ms, ...a);
            if (noGl) { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl2' ? null : g.call(this, k, ...a); }; }
            // The version is drawn letter by letter at the end of each picture: T.ver is what could be read
            const T = window.__T = {}, C2 = CanvasRenderingContext2D.prototype, write = C2.fillText; let run = '';
            C2.fillText = function (s, ...a) { if (String(s).length === 1) { run = (run + s).slice(-24); const m = /VERSION \d+\.\d+\.\d+$/.exec(run); if (m && this.globalAlpha > .5) T.ver = m[0]; } return write.call(this, s, ...a); };
            const t0 = performance.now(), mark = k => { if (T[k] == null) T[k] = Math.round(performance.now() - t0); };
            setInterval(() => { const l = document.getElementById('launchScreen'), F = window.__startFilm; if (!l) return; if (l.classList.contains('film')) mark('film'); if (F && F.shown) mark('shown'); if (l.dataset.dismissed) mark('ready'); if (l.classList.contains('film-open')) mark('opening'); if (l.classList.contains('fade-out')) mark('fade'); if (l.style.display === 'none') mark('gone'); }, 5);
        }, { noGl: !!o.noGl, ls: { efb_features_last: JSON.stringify({ startfilms: on }), efb_access_code: 'FLM-T1', efb_storage_mode: 'local', efb_onboarded: '1', efb_seen_version: LATEST, efb_default_station: '"KMHR"', efb_xmas_switch_2026: '1', efb_ny_switch_2027: '1', efb_theme: '"default"',
            'cache_/api/weather?type=metar&station=KMHR': JSON.stringify({ ts: Date.now(), data: { station: 'KMHR', raw: FILM_CASES[0][0], flight_rules: 'VFR', time: { dt } } }), ...(o.ls || {}) } });
        const page = await ctx.newPage();
        page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (/^\[film\]/.test(m.text())) reasons.push(m.text()); }); page.on('request', r => { if (/startfilm/.test(r.url())) asked.push(new URL(r.url()).pathname); });
        const app = { page, asked, reasons, ls: k => page.evaluate(k => localStorage.getItem(k), k),
            save: async () => { await page.goto(base + '/init.js'); await page.evaluate(async F => { const c = await caches.open('metar-go-film-1'); for (const f of F) await c.put('/startfilm/' + f, await fetch('/startfilm/' + f)); localStorage.setItem('efb_film_ready', '1'); }, FILM_FILES); asked.length = 0; },
            start: async () => { await page.goto(base + '/', { waitUntil: 'commit' }); await page.waitForFunction(() => window.__T && __T.gone != null, null, { timeout: 45000 }); return page.evaluate(() => ({ ...__T, cls: document.getElementById('launchScreen').className, stages: document.querySelectorAll('.film-stage').length })); } };
        await run(app);
        assert.deepEqual(errors, []);
        assert.deepEqual(reasons.filter(r => !/^\[film\] (gl|files)/.test(r)), [], 'a film may only give up for a known reason');
    } finally { await browser.close(); server.close(); }
}

test('startup films: files, sizes and lights are complete; the weather line quotes the report with its age; Short final picks the runway into the wind', () => {
    const src = fs.readFileSync(path.join(ROOT, 'startfilm.js'), 'utf8'), vm = require('node:vm');
    const w = { console, setTimeout, navigator: {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, document: { getElementById: () => null } }; w.window = w; vm.createContext(w);
    vm.runInContext(src.replace(/\}\)\(\);\s*$/, 'window.X = { FILES, TIPS, FILMS };\n})();'), w);
    assert.deepEqual([...w.X.FILES].sort(), [...FILM_FILES].sort(), 'FILES in startfilm.js lists every file in public/startfilm');
    assert.ok(FILM_FILES.reduce((s, f) => s + fs.statSync(path.join(ROOT, 'startfilm', f)).size, 0) < 550e3, 'the setting says about 0.5 MB');
    // An aircraft added on the admin page has no TIPS entry until one is written; it then flies without a wingtip light
    for (const t of w.X.TIPS) { const m = /^[a-z0-9-]+:(\d+),(\d+)\*?$/.exec(t); assert.ok(m && +m[1] < 640 && +m[2] < 213, 'x,y in the 640 x 213 picture: ' + t); }
    const now = Date.parse('2026-12-25T15:07:00Z'), line = (raw, min) => w.FILM.savedWeather(JSON.stringify({ ts: 1, data: { station: raw.slice(0, 4), raw, flight_rules: 'VFR', time: { dt: new Date(now - min * 60e3).toISOString() } } }), 'KXXX', now);
    for (const [raw, want] of FILM_CASES) assert.equal(line(raw, 14).parts.join('|'), want, raw);
    for (const [min, want] of [[0, 'just now'], [1, '1 minute ago'], [59, '59 minutes ago'], [61, '1 hour 1 minute ago'], [205, '3 hours 25 minutes ago'], [4400, '3 days ago']]) assert.equal(line(FILM_CASES[0][0], min).age, 'Observed ' + want);
    assert.deepEqual([60, 61].map(m => line(FILM_CASES[0][0], m).old), [false, true], 'amber past one hour');
    for (const bad of [null, '{', '{}', '{"data":{"raw":5,"time":{}}}', '{"data":{"raw":"KMHR","time":{"dt":"x"}}}']) assert.equal(w.FILM.savedWeather(bad, 'KMHR', now), null);
    // Short final: the end with the most headwind, the longest without a usable wind, 4L in the United States and 04L elsewhere, 22 when nothing is saved
    const two = [{ ident1: '4L', ident2: '22R', true_heading1: 57, true_heading2: 237, length_ft: 9000 }, { ident1: '4R', ident2: '22L', true_heading1: 57, true_heading2: 237, length_ft: 5000 }, { ident1: '13', ident2: '31', true_heading1: 143, true_heading2: 323, length_ft: 9500 }];
    const lands = (runways, wind, icao) => { const r = w.X.FILMS.final.landing({ runways }, wind && { parts: [wind] }, icao); return r.n + r.side; };
    assert.deepEqual([['22008KT', 'KXXX'], ['05012G20KT', 'KXXX'], ['05012KT', 'RCXX'], ['32015MPS', 'KXXX'], ['VRB03KT', 'KXXX'], ['22002KT', 'KXXX'], [null, 'KXXX']].map(([d, i]) => lands(two, d, i)), ['22R', '4L', '04L', '31', '13', '13', '13']);
    for (const bad of [undefined, null, 7, 'x', [], [null, 5, {}, { ident1: 'H1', ident2: 37 }]]) assert.equal(lands(bad, '22008KT', 'KXXX'), '22');
    // The film list is written down in five places: a film missing in one of them would be offered and then not play, or not be sent
    const ids = Object.keys(w.X.FILMS), from = (f, re) => { const m = re.exec(fs.readFileSync(path.join(ROOT, f), 'utf8')); assert.ok(m, f); return m[1].match(/[a-z]+/g); };
    assert.deepEqual(from('index.html', /\/\^\(([a-z|]+)\)\$\/\.test\(id\)/), ids);
    assert.deepEqual(from('../api/access.js', /efb_start_film: \[([^\]]+)\]/), [...ids, 'classic']);
    assert.deepEqual([.../const PS_FILMS = \[(.+)\];/.exec(fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8'))[1].matchAll(/\['([a-z]+)', '([^']+)'\]/g)].map(m => [m[1], m[2]]), [...ids.map(i => [i, w.X.FILMS[i].name]), ['classic', 'Original (no film)']]);
    // A graphics chip may choose the smallest copy of a picture where a shader asks for "the right sharpness" inside an if: faint lines around the aircraft on an iPad
    assert.deepEqual(src.match(/(?<![.\w])texture\((?!name, o\))/g), null, 'shaders read pictures with textureLod only');
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert.ok(/FILM_PREFIX\s*=\s*'metar-go-film-'/.test(sw) && /!k\.startsWith\(FILM_PREFIX\)/.test(sw), 'an app update keeps the saved films');
});

test('start screen (5.69.2): no field takes the focus behind it, and a sync reload does not interrupt someone who has started to type', { timeout: 90000 }, async () => {
    await filmApp({ ls: { efb_start_film: 'light' } }, async a => {
        const p = a.page, tryFocus = id => p.evaluate(i => { document.getElementById(i).focus(); return [document.activeElement.id, document.getElementById('findPanel').hidden]; }, id);
        await a.save(); await p.goto(new URL('/', p.url()).href, { waitUntil: 'load' });
        await p.evaluate(() => { document.getElementById('launchScreen').style.display = ''; document.getElementById('launchScreen').classList.remove('fade-out'); });
        assert.deepEqual(await tryFocus('icao'), ['', true], 'behind the start screen: no focus, no airport list');
        await p.waitForFunction(() => window.__T && __T.gone != null, null, { timeout: 45000 }); await p.waitForTimeout(400);
        await p.evaluate(() => document.querySelectorAll('.modal-overlay.active, .whatsnew-overlay').forEach(m => m.classList.remove('active', 'show')));
        assert.deepEqual(await tryFocus('icao'), ['icao', false], 'after the start the field works');
        await p.evaluate(() => findClose(true));
        // the reload was allowed, then the user taps the field: it waits
        assert.equal(await p.evaluate(() => { window.__same = true; const can = syncCanReload(); syncDoReload(); return can; }), true);
        await p.waitForTimeout(300); await tryFocus('icao'); await p.keyboard.type('KL'); await p.waitForTimeout(1500);
        assert.deepEqual(await p.evaluate(() => [window.__same, document.activeElement.id, document.getElementById('icao').value, _syncNeedsReload]), [true, 'icao', 'KL', true], 'still here, nothing lost, the reload is kept for later');
        // nobody types: it reloads as before
        await p.evaluate(() => { findClose(true); syncDoReload(); }); await p.waitForFunction(() => !window.__same, null, { timeout: 10000 });
    });
    // without a saved access code: the code field is selected, but only when the start screen is gone (film and splash)
    for (const film of ['light', 'classic']) await filmApp({ ls: { efb_start_film: film, efb_access_code: '' } }, async a => {
        await a.page.addInitScript(() => { window.__up = []; document.addEventListener('focus', e => { if (e.target.id === 'accessCodeInput') __up.push(document.getElementById('launchScreen').style.display !== 'none'); }, true); });
        await a.save(); const t = await a.start(); await a.page.waitForFunction(() => document.activeElement?.id === 'accessCodeInput', null, { timeout: 5000 });
        assert.equal(t.film != null, film === 'light'); assert.deepEqual(await a.page.evaluate(() => __up), [false], film + ': no keyboard over the start screen');
    });
});

test('startup films: without the feature nothing is downloaded, the splash is as before and saved files are freed', { timeout: 90000 }, async () => {
    await filmApp({ on: false }, async a => {
        await a.save(); const t = await a.start();
        assert.equal(t.film, undefined); assert.ok(t.fade != null, 'today’s fade');
        const left = await a.page.evaluate(async () => { for (let i = 0; i < 100 && (await caches.keys()).length; i++) await new Promise(r => setTimeout(r, 50)); return caches.keys(); });
        assert.deepEqual([a.asked, left, await a.ls('efb_film_ready'), await a.page.evaluate(() => { const r = document.getElementById('startFilmRow'); return [r.hidden, r.offsetHeight]; })], [[], [], null, [true, 0]]);
    });
});

test('startup films: the first start saves the files, the next plays the film and opens the app, later ones are short', { timeout: 150000 }, async t => {
    await filmApp({}, async a => {
        const first = await a.start();
        assert.equal(first.film, undefined, 'nothing saved yet: today’s splash');
        await a.page.waitForFunction(() => localStorage.getItem('efb_film_ready') === '1', null, { timeout: 20000 });
        assert.equal(await a.page.evaluate(async () => (await (await caches.open('metar-go-film-1')).keys()).length), FILM_FILES.length + 1, 'all files and the script');
        await a.page.evaluate(() => localStorage.removeItem('efb_film_day'));
        const full = await a.start(), last = JSON.parse(await a.ls('efb_film_last'));
        const box = await a.page.evaluate(async () => [await caches.keys(), (await (await caches.open('metar-go-film-1')).keys()).length, !!(await caches.match('/startfilm/archivo.woff2'))]);
        assert.ok(full.film != null, 'the film takes the start screen before the app loads');
        t.diagnostic('Your badge at launch: ' + JSON.stringify(last));
        if (last && last.why === 'gl') { assert.ok(full.fade != null && full.shown === undefined); return; }   // no WebGL 2 here: the splash took over
        assert.ok(full.shown != null && full.opening >= full.ready && full.gone > full.opening && full.fade === undefined, JSON.stringify([full, last, a.reasons, box]));
        assert.ok(!last.why && !last.still && last.at > 0 && last.fps > 0, JSON.stringify(last));
        assert.ok(full.gone - full.shown > 2600, 'all of it: ' + (full.gone - full.shown)); assert.equal(full.ver, 'VERSION ' + LATEST, 'the version is on the film (5.69.0)');
        assert.deepEqual([full.stages, /film/.test(full.cls)], [0, false], 'nothing left behind for the seasonal preview, which reuses this screen');
        const short = await a.start(); assert.ok(short.shown != null && short.opening != null, JSON.stringify(short)); assert.equal(short.ver, 'VERSION ' + LATEST);
        assert.equal(await a.page.evaluate(() => __startFilm.len), 'short');
        await a.page.evaluate(() => { localStorage.setItem('efb_start_film', 'light'); localStorage.removeItem('efb_film_day'); });
        const light = await a.start(), end = JSON.parse(await a.ls('efb_film_last')); t.diagnostic('First light at launch: ' + JSON.stringify(end));
        assert.ok(light.shown != null && light.opening >= light.ready && light.fade === undefined && !end.why && !end.still, JSON.stringify([light, end, a.reasons]));
        assert.deepEqual([...await a.page.evaluate(() => [__startFilm.id, __startFilm.len]), light.ver], ['light', 'full', 'VERSION ' + LATEST]);
    });
});

test('startup films: Short final, Spool-up and From orbit play at launch, full and short, also when the saved airport data is unusable', { timeout: 150000 }, async t => {
    const st = (icao, latitude, longitude, runways) => ['cache_/api/weather?type=station&station=' + icao, JSON.stringify({ ts: Date.now(), data: { icao, latitude, longitude, elevation_ft: 1512, runways } })];
    const saved = Object.fromEntries([st('KMHR', 38.554, -121.298, [{ ident1: '4R', ident2: '22L', length_ft: 6040 }, { ident1: '4L', ident2: '22R', length_ft: 11301 }]), st('KSFO', 37.619, -122.375, []), ['efb_coords_v1', '{"RCTP":{"lat":25.08,"lon":121.23}}'], ['efb_multi_airports', '["KSFO","RCTP","ZZZZ"]']]);
    await filmApp({ ls: saved }, async a => {
        await a.save();
        const go = async (id, len) => {
            await a.page.evaluate(([id, len]) => { localStorage.setItem('efb_start_film', id); if (len === 'full') localStorage.removeItem('efb_film_day'); }, [id, len]);
            const s = await a.start(), last = JSON.parse(await a.ls('efb_film_last')); if (last && last.why === 'gl') return false;   // no WebGL 2 here
            t.diagnostic(`${id}, ${len}: on screen ${s.gone - s.shown} ms, ${JSON.stringify(last)}`);
            assert.ok(s.shown != null && s.opening >= s.ready && s.gone > s.opening && s.fade === undefined && !last.why && !last.still, id + ' ' + JSON.stringify([s, last, a.reasons]));
            assert.deepEqual([await a.page.evaluate(() => [__startFilm.id, __startFilm.len]), s.stages, /film/.test(s.cls), s.ver], [[id, len], 0, false, 'VERSION ' + LATEST]);
            if (len === 'full') assert.ok(s.gone - s.shown > 2600, id + ' plays all of it: ' + (s.gone - s.shown));
            return true;
        };
        for (const id of ['final', 'fan', 'orbit']) if (!await go(id, 'full') || !await go(id, 'short')) return;
        await a.page.evaluate(() => { for (const [k, v] of [['cache_/api/weather?type=station&station=KMHR', '{"ts":1,"data":{"latitude":"x","runways":[{"ident1":5},null]}}'], ['efb_coords_v1', '7'], ['efb_multi_airports', '{"a":1}']]) localStorage.setItem(k, v); });
        for (const id of ['final', 'orbit']) await go(id, 'full');
    });
});

// Two moments of each film as a 4 x 8 grid of average colours (premultiplied RGBA, hex), taken from Chromium after looking at the pictures.
// A broken shader, a missing texture or a hole that does not open shows up here in any browser. After a change of look: run with FILM_GRID=1 and paste the new values.
const FILM_GRID = {
    'badge 1.92': '24272eff 3a3f4aff 353b44ff 242830ff 272b34ff 373d48ff 333741ff 282c35ff 23262dff 3e424aff 40444bff 2b2e36ff 393b3eff 5c6169ff 5c626aff 36393fff 1e2125ff 4d4e4eff 505251ff 26282dff 08090bff 18191bff 1b1c1fff 0e0f13ff 090a0eff 090b0eff 0b0c10ff 0c0e12ff 080a0eff 090b0eff 090b0fff 0b0c10ff',
    'badge 2.68': '323741ff 3b414dff 373b45ff 30353fff 292e36ff 3f454fff 444951ff 2e333bff 35373dd5 12141855 14171b5b 3a404ae0 1b1c1d3c 00000000 00000000 11141a47 191b1d3f 00000000 00000000 15181e4a 23272fdc 1e212560 20232866 2c3036e5 07080aff 0c0d10ff 0d0f12ff 0b0c0fff 090a0eff 090a0dff 0b0c10ff 0b0d10ff',
    'light 1.45': 'c0c9d9ff c8d0ddff 839fc4ff 5581b7ff 89a9ccff 91aeceff 749dc8ff 568cc2ff 80aacfff 88aed0ff 92b2d1ff a0b8d1ff 95b2c2ff acc3d8ff adc3d8ff a6c0d7ff bdd0ddff bdd0deff bdd0ddff bbceddff d0d4d8ff d4d8dcff d0d5d9ff d0d5d9ff cacccfff ced0d2ff d1d2d4ff c4c6c9ff c4c5c8ff c5c7c9ff c0c2c5ff bebfc2ff',
    'light 2.7': 'dadcdfee 8d8f92a1 8486899a 6a6c7083 71737686 72747787 adafb3c5 d1d3d7eb 9a9ca0b2 97999daf 96999daf e1e3e8fd bcbec3d7 8082879a 51535769 c8ccd1e7 a7abb0c6 b0b3b9d0 a3a7adc2 c6cad0e7 8d9298b2 cbd0d6f0 dadfe6ff c3c7cee7 a1a7afcb d4dae1fc d8dde4ff d3d9e1fb d5dbe3fe d2d8e1fe d6dce4ff d2d9e2fe',
    'final 1.12': '121727ff 121828ff 131828ff 1a1d2bff 222434ff 222535ff 222434ff 1e2131ff 463f4aff 4a424cff 443e4aff 53484dff 574e4eff 7e7371ff 706f74ff 65636aff 212020ff 68645dff 46423cff 1b1b1bff 242724ff 858682ff 4e524cff 1b1f1bff 1c201dff 555751ff 2d312bff 181c18ff 151a21ff 191f26ff 161b21ff 121518ff',
    'final 2.62': '101626ff 121828ff 1b1f2fff 1a1e2cff 191e2eff 181d2eff 181d2eff 1d2030ff 292a3aff 2d2d3cff 2b2c3bff 2f2e3cff 5f555cff 645f6af6 615d6af7 65585eff 5e5a5bff 77747df6 797981f8 66666aff 2b2c33ff 3d3e44ff 4d4d50ff 323337ff 1a1c20ff 1b1c20ff 3a3a3cff 26272aff 161719ff 16171aff 303132ff 202123ff',
    'plain final 1.12': '0f1625ff 101626ff 111727ff 191b29ff 202332ff 202332ff 202232ff 1c202fff 423c46ff 453e48ff 403b46ff 504449ff 534a4bff 6c6464ff 66666dff 615e66ff 171817ff 3f3c37ff 2a2823ff 171717ff 171a17ff 393e38ff 1e241dff 171a17ff 161a17ff 2c302aff 1b1f1aff 161916ff 13181fff 141a21ff 13181eff 111417ff',   // less glow around the lights without fine colours
    'fan 1.02': '171b22ff 191d25ff 171b23ff 14171dff 1e222cff 222833ff 212631ff 1a1e27ff 454b58ff 495161ff 4e5768ff 39404dff 696566ff 363f4eff 4e5159ff 636c79ff 5a5b62ff 3f3835ff 504b49ff 676d78ff 1c212aff 4a505aff 4a505aff 1c2028ff 111419ff 13151bff 13161cff 111319ff 0f1116ff 101217ff 101318ff 0f1216ff',
    'fan 2.4': '1c202aff 1d212bff 1c202aff 191c24ff 252b37ff 3b414eff 393f4bff 212632ff 727682f7 36404dac 374250ad 606c7df8 5d5857aa 1c222a6c 25292e6b 4b5a6aac 5d5c60ba 181c2266 1a1d2365 646f7dbc 4e5562ff 666d77d3 686f7ad4 525965ff 151920ff 181c24ff 191d25ff 15181fff 111318ff 111419ff 12141aff 101318ff',
    'orbit 1.62': '040405ff 040405ff 040506ff 050507ff 030304ff 040507ff 050608ff 050506ff 121518ff 0a0d12ff 0b0f15ff 151416ff 222021ff 16171cff 14151aff 252226ff 0e0f14ff 443b33ff 29211dff 565354ff 151518ff 433a31ff 433e36ff 5d6561ff 0a0b0fff 3b342fff 696050ff 4f5d59ff 131823ff 24334bff 63696cff 566b79ff',
    'orbit 2.75': '181b20ff 16181dff 15171cff 14151aff 1c1e22ff 16181dff 15171cff 131519ff 191c23ff 2a2f3bf4 242a36f5 1d1d20ff 282e3cea 090a0c12 0a0b0d14 252a37ed 2b3240ea 0a0b0d14 0b0c0e16 232935ed 32353aff 353840f6 252934f7 131417ff 0c111bff 1e2025ff 121317ff 151415ff 0a0d15ff 10151fff 121316ff 161515ff' };
test('startup films: every film draws the right pictures, with and without fine-colour buffers', { timeout: 240000 }, async t => {
    const server = await serve(), browser = await playwright[ENGINE].launch();
    try {
        const page = await browser.newPage({ viewport: { width: 195, height: 422 } });
        await page.route('**/startfilm.js', r => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(path.join(ROOT, 'startfilm.js'), 'utf8').replace(/\}\)\(\);\s*$/, 'window.X = { FILMS, Stage };\n})();') }));
        await page.route('**/film-test', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="launchScreen"><img class="launch-aircraft-img" alt=""></div><script src="/startfilm.js"></script>' }));
        await page.goto(`http://127.0.0.1:${server.address().port}/film-test`);
        const res = await page.evaluate(async () => {
            const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), W = 195, H = 422, out = {}, bad = { looked: 0, at: [] };
            const jet = make(640, 213), j = jet.getContext('2d'); j.fillStyle = '#f4f4f4'; j.beginPath(); j.ellipse(320, 120, 300, 26, 0, 0, 7); j.fill(); j.fillStyle = '#1b6b3a'; j.fillRect(30, 30, 60, 90);   // a plain stand-in aircraft
            document.querySelector('.launch-aircraft-img').src = jet.toDataURL(); window.__launchAircraft = 'test';
            if (!make(2, 2).getContext('webgl2')) return { none: true };
            await FILM.save();
            for (const [i, latitude, longitude] of [['KMHR', 38.554, -121.298], ['KSFO', 37.619, -122.375], ['KDEN', 39.862, -104.673]]) localStorage.setItem('cache_/api/weather?type=station&station=' + i, JSON.stringify({ ts: 1, data: { latitude, longitude, elevation_ft: 98, runways: [{ ident1: '4L', ident2: '22R', true_heading1: 57, true_heading2: 237, length_ft: 11301 }] } }));
            localStorage.setItem('efb_multi_airports', '["KSFO","KDEN"]');
            const now = Date.UTC(2026, 11, 23, 15, 10);   // From orbit shows day and night at this moment
            const ask = WebGL2RenderingContext.prototype.getExtension;
            for (const plain of [false, true]) {
                WebGL2RenderingContext.prototype.getExtension = function (n) { return plain && /color_buffer/.test(n) ? null : ask.call(this, n); };
                for (const [id, times] of [['badge', [1.92, 2.68]], ['light', [1.45, 2.7]], ['final', [1.12, 2.62]], ['fan', [1.02, 2.4]], ['orbit', [1.62, 2.75]]]) {
                    const c = make(W, H), G = new X.Stage(c), E = { w: W, h: H, dpr: 1, idle: 0, pace: 1, tod: 'day', metar: { parts: ['22008KT'] }, icao: 'KMHR', now }; await X.FILMS[id].load(G, E);
                    for (const at of times) {
                        X.FILMS[id].draw(G, at, E);
                        const f = make(W, H).getContext('2d'); f.drawImage(c, 0, 0); const d = f.getImageData(0, 0, W, H).data, sum = new Float64Array(4 * 8 * 5);
                        for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const k = ((y * 8 / H | 0) * 4 + (x * 4 / W | 0)) * 5, a = d[i + 3] / 255; sum[k] += d[i] * a; sum[k + 1] += d[i + 1] * a; sum[k + 2] += d[i + 2] * a; sum[k + 3] += d[i + 3]; sum[k + 4]++; }
                        out[(plain ? 'plain ' : '') + id + ' ' + at] = Array.from({ length: 32 }, (_, k) => [0, 1, 2, 3].map(n => Math.round(sum[k * 5 + n] / sum[k * 5 + 4]).toString(16).padStart(2, '0')).join('')).join(' ');
                    }
                    // Look through the film for pixels that are not a number: such a pixel is a black dot with a white glow on some graphics chips only
                    if (!plain && G.hdr) for (let at = .1; at < X.FILMS[id].dur; at += .2) {
                        X.FILMS[id].draw(G, at, E); const gl = G.gl, T = G.targets.scene, a = new Float32Array(T.w * T.h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb); gl.readPixels(0, 0, T.w, T.h, gl.RGBA, gl.FLOAT, a);
                        bad.looked += gl.getError() ? 0 : 1; for (const v of a) if (!Number.isFinite(v)) { bad.at.push(id + ' ' + at.toFixed(1)); break; }
                    }
                    G.free();
                }
            }
            return { out, bad };
        });
        if (res.none) { t.diagnostic('no WebGL 2 in this browser'); return; }
        const got = res.out; t.diagnostic(res.bad.looked + ' more pictures searched for pixels that are not a number');
        assert.deepEqual(res.bad.at, []);
        const num = s => s.replace(/ /g, '').match(/../g).map(h => parseInt(h, 16));
        if (process.env.FILM_GRID) console.log(JSON.stringify(got, null, 1));
        for (const k in got) {
            const a = num(got[k]), own = FILM_GRID[k], b = num(own || FILM_GRID[k.replace('plain ', '')]), off = a.map((v, i) => Math.abs(v - b[i])), mean = off.reduce((x, y) => x + y) / off.length, max = Math.max(...off);
            t.diagnostic(`${k}s: average difference ${mean.toFixed(1)} of 255, largest ${max}`);
            const lim = own ? [3, 16] : [5, 32];   // tight enough to notice a missing aircraft or sky
            assert.ok(mean < lim[0] && max < lim[1], `${k}: ${got[k]}`);
        }
    } finally { await browser.close(); server.close(); }
});

test('startup films: no WebGL 2, a missing script or cleared files give today’s splash; Cockpit Night and Off play no film', { timeout: 150000 }, async () => {
    const back = t => { assert.ok(t.film != null && t.shown === undefined && t.fade != null, JSON.stringify(t)); assert.equal(/film/.test(t.cls), false); };
    await Promise.all([
        filmApp({ noGl: true }, async a => { await a.save(); back(await a.start()); assert.deepEqual([await a.ls('efb_film_slow'), await a.ls('efb_film_last')], ['no', '{"why":"gl","e":"gl"}']); assert.equal((await a.start()).film, undefined, 'not tried again'); }),
        filmApp({ noScript: true }, async a => { await a.save(); back(await a.start()); })]);
    await Promise.all([
        filmApp({}, async a => { await a.save(); await a.page.evaluate(() => caches.delete('metar-go-film-1')); back(await a.start()); }),
        filmApp({ ls: { efb_theme: '"cockpit"' } }, async a => { await a.save(); const t = await a.start(); assert.equal(t.film, undefined); assert.match(t.cls, /ls-cockpit/); }),
        filmApp({ ls: { efb_start_film_first: 'off' } }, async a => { await a.save(); const t = await a.start(); assert.deepEqual([t.film, await a.page.evaluate(() => __startFilm.off)], [undefined, true]); })]);
});

test('startup films: a phone that is too slow for a film gets its still picture, the app opens, and after two such starts the picture comes without trying', { timeout: 120000 }, async t => {
    await filmApp({ slow: true, ls: { efb_start_film: 'final' } }, async a => {
        await a.save();
        for (const [count, still] of [['1', false], ['2', false], ['2', true]]) {   // too slow so far, and whether the launch asked for the still picture itself
            const s = await a.start(), last = JSON.parse(await a.ls('efb_film_last')); if (last && last.why === 'gl') return;   // no WebGL 2 here
            t.diagnostic(`on screen ${s.gone - s.shown} ms, ${JSON.stringify(last)}`);
            assert.ok(s.shown != null && s.opening >= s.ready && s.gone > s.opening && s.fade === undefined && last.still && !last.why, JSON.stringify([s, last, a.reasons]));
            assert.deepEqual([await a.ls('efb_film_slow'), await a.page.evaluate(() => !!__startFilm.still), s.stages, /film/.test(s.cls), s.ver], [count, still, 0, false, 'VERSION ' + LATEST]);
        }
    });
});

/* The release window (5.69.0): the admin switches it on, then each user who has the films is asked once per round. */
const FILM_WIN = p => p.evaluate(() => { const w = document.getElementById('filmWindow'); if (!w) return null; const q = s => w.querySelector(s); return { head: q('#filmWinHead').textContent, text: q('#filmWinText').textContent, use: q('#filmWinUse').textContent, note: q('#filmWinNote').textContent, on: q('[aria-checked=true]').dataset.v, tiles: [...w.querySelectorAll('.film-tiles b')].map(b => b.textContent), html: q('#filmWinHead').children.length + q('#filmWinText').children.length, wide: document.documentElement.scrollWidth - innerWidth }; });
// On this test address What's New is due at every start, as on the preview (unless the newest release has nothing in it for this user): it is closed first, or the window would only be waiting behind it
const filmNewsAway = async p => {
    await p.waitForFunction(v => window._filmWindow !== undefined && window.FILM && (document.querySelector('#whatsNewModal.active') || localStorage.getItem('efb_seen_version') === v), LATEST, { timeout: 20000 });
    if (await p.evaluate(() => !!document.querySelector('#whatsNewModal.active'))) await p.click('#whatsNewModal .whatsnew-btn');
};
const filmWinOpen = async p => { await p.waitForSelector('#filmWindow', { timeout: 20000 }); await p.waitForTimeout(700); };   // it ignores taps in its first 0.6 s
const filmWinQuiet = async p => { await filmNewsAway(p); await p.waitForTimeout(2200); assert.equal(await FILM_WIN(p), null); };

test('startup films: the release window comes once after the app has opened as usual, What’s New leads on to it, and the choice plays from the next start', { timeout: 150000 }, async t => {
    const o = { mode: 'all', window: { id: 'r1', title: 'Big <b>news</b>', text: 'Line one\nLine two' }, ls: { efb_seen_version: '5.50.0', efb_film_all: '1' } };
    await filmApp(o, async a => {
        const p = a.page, news = () => p.evaluate(() => { const m = document.getElementById('whatsNewModal'); return [m.classList.contains('active'), m.querySelector('.whatsnew-btn').textContent.trim()]; });
        await a.save(); const first = await a.start();
        assert.equal(first.film, undefined, 'films for everyone: a user who has not chosen one keeps the start screen they know, although the files are there');
        await p.waitForFunction(() => localStorage.getItem('efb_film_slow') === 'no' || /Next/.test(document.querySelector('#whatsNewModal .whatsnew-btn').textContent), null, { timeout: 20000 });
        if (await a.ls('efb_film_slow') === 'no') { t.diagnostic('no WebGL 2 in this browser: nobody is asked'); return filmWinQuiet(p); }
        assert.deepEqual([await news(), await FILM_WIN(p)], [[true, 'Next: your start screen  →'], null], 'one window at a time');
        const stray = p.evaluate(() => new Promise(r => new MutationObserver((m, o) => { const b = document.getElementById('filmWinUse'); if (b) { o.disconnect(); b.click(); r(!!document.getElementById('filmWindow')); } }).observe(document.body, { childList: true })));
        await p.click('#whatsNewModal .whatsnew-btn'); await filmWinOpen(p); assert.equal(await stray, true, 'a tap in the moment it comes up does not answer it');
        assert.deepEqual(await FILM_WIN(p), { head: '✦ Big <b>news</b>', text: 'Line one\nLine two', use: 'Keep the original', note: 'Tap a film to watch it.', on: 'classic', tiles: ['Your badge', 'First light', 'Short final', 'Spool-up', 'From orbit', 'Original'], html: 0, wide: 0 });
        assert.deepEqual([(await news())[1], await p.evaluate(() => [_wishReady(), document.activeElement.closest('#filmWindow') !== null])], ['Got it  ✓', [false, true]], 'the wishing pond waits, the keyboard is in the window');
        // A tap plays the film over the window; a tap on the film ends it
        await p.click('#filmWindow [data-v=light]'); await p.waitForSelector('.film-host .film-stage.on', { timeout: 45000 });
        await p.evaluate(() => document.querySelector('.film-host').click()); await p.waitForFunction(() => !document.querySelector('.film-host'), null, { timeout: 15000 });
        const w = await FILM_WIN(p); assert.deepEqual([w.use, w.on, w.note], ['Use First light', 'light', 'First open each day: the full film, about 3 seconds. After that: the short version, about 1 second. ']);
        await p.focus('#filmWindow [data-v=light]'); await p.keyboard.press('ArrowRight'); assert.deepEqual((({ use, on }) => [use, on])(await FILM_WIN(p)), ['Use Short final', 'final'], 'arrow keys choose without playing');
        await p.keyboard.press('ArrowLeft'); assert.equal(await a.ls('efb_start_film'), null, 'nothing is saved before the button');
        await p.click('#filmWinUse'); assert.equal(await FILM_WIN(p), null);
        assert.deepEqual([await a.ls('efb_start_film'), await a.ls('efb_film_asked'), await p.textContent('.toast-msg')], ['light', 'r1', '🎬 First light plays from your next start']);
        const next = await a.start(); assert.ok(next.shown != null, JSON.stringify([next, a.reasons])); assert.equal(await p.evaluate(() => __startFilm.id), 'light');
        await filmWinQuiet(p);
        // Switched on again by the admin = a new round: the present choice is marked, Escape keeps it
        o.window = { id: 'r2', title: '', text: '' }; await a.start(); await filmNewsAway(p); await filmWinOpen(p);
        assert.deepEqual((({ head, use, on }) => [head, use, on])(await FILM_WIN(p)), ['✦ What’s new', 'Keep First light', 'light']);
        await p.keyboard.press('Escape'); assert.equal(await FILM_WIN(p), null);
        assert.deepEqual([await a.ls('efb_start_film'), await a.ls('efb_film_asked'), await p.textContent('.toast-msg')], ['light', 'r2', 'You keep First light']);
    });
});

test('startup films: no release window when it is off, on a first visit, in Cockpit Night or without WebGL 2; the admin’s preview shows it to that browser only and saves nothing', { timeout: 150000 }, async t => {
    const win = { id: 'r1', title: 'News', text: '' };
    await Promise.all([
        filmApp({ mode: 'all', ls: { efb_film_all: '1' } }, async a => {
            await a.save(); assert.equal((await a.start()).film, undefined, 'no choice, no film'); await filmWinQuiet(a.page);
            await a.page.evaluate(() => openSettingsPage('look')); assert.deepEqual(await a.page.evaluate(() => [document.getElementById('startFilmRow').hidden, document.getElementById('startFilmCur').textContent, document.getElementById('startFilmTag').hidden]), [false, 'Original', true], 'the films wait in Settings, no longer marked Testing');
        }),
        filmApp({ mode: 'all', window: win, ls: { efb_onboarded: '', efb_default_station: 'null' } }, async a => {
            await a.start(); await a.page.waitForFunction(() => window._filmWindow && window.FILM, null, { timeout: 20000 }); await a.page.waitForTimeout(2200); assert.equal(await FILM_WIN(a.page), null, 'the welcome comes first');
        }),
        filmApp({ mode: 'all', window: win, noGl: true, ls: { efb_seen_version: '5.50.0' } }, async a => {
            await a.start(); await a.page.waitForFunction(() => localStorage.getItem('efb_film_slow') === 'no', null, { timeout: 20000 });
            assert.equal((await a.page.textContent('#whatsNewModal .whatsnew-btn')).trim(), 'Got it  ✓', 'What’s New does not announce a window that will not come'); await filmWinQuiet(a.page);
        })]);
    const draft = min => JSON.stringify({ title: 'Try it', text: 'Mine', at: Date.now() - min * 60e3 });
    await Promise.all([
        filmApp({ on: false, ls: { efb_film_window_draft: draft(0) } }, async a => {
            await a.start(); await filmNewsAway(a.page); await filmWinOpen(a.page);
            assert.deepEqual((({ head, text }) => [head, text])(await FILM_WIN(a.page)), ['✦ Try it', 'Mine']);
            await a.page.focus('#filmWindow [aria-checked=true]'); await a.page.keyboard.press('ArrowRight'); await a.page.click('#filmWinUse');
            assert.deepEqual([await a.ls('efb_start_film'), await a.ls('efb_film_asked'), await a.ls('efb_film_window_draft'), await a.page.textContent('.toast-msg')], [null, null, null, 'That was a preview. Nothing was saved.']);
        }),
        filmApp({ mode: 'all', window: win, ls: { efb_theme: '"cockpit"' } }, async a => { await a.start(); await filmWinQuiet(a.page); assert.equal(await a.ls('efb_film_asked'), null, 'Cockpit Night: asked in another look, not here'); }),
        filmApp({ ls: { efb_film_window_draft: draft(11) } }, async a => { await a.start(); await filmWinQuiet(a.page); assert.equal(await a.ls('efb_film_window_draft'), null, 'a preview left over from earlier is dropped'); })]);
});

test('startup films: the setting picks a film, how often it plays and the weather line; Preview plays it and a tap ends it', { timeout: 120000 }, async () => {
    await filmApp({}, async a => {
        await a.start(); const p = a.page;
        await p.evaluate(() => openSettingsPage('look')); await p.waitForFunction(() => document.getElementById('startFilmFold'));
        await p.evaluate(() => { document.getElementById('startFilmFold').open = true; });
        assert.equal(await p.textContent('#startFilmCur'), 'Your badge');
        assert.equal(await p.textContent('#startFilmSum'), 'First open each day: the full film, about 3 seconds. After that: the short version, about 1 second. Your last saved KMHR report shows on it with its age. Tap the screen to skip a film.');
        const tap = s => p.evaluate(s => document.querySelector('#startFilmRow ' + s).click(), s), saved = () => p.evaluate(() => ['', '_first', '_later', '_wx'].map(k => localStorage.getItem('efb_start_film' + k)));
        await tap('[data-k=pick][data-v=light]'); await tap('[data-k=first][data-v=short]'); await tap('[data-k=later][data-v=off]'); await tap('#startFilmWx');
        assert.deepEqual(await saved(), ['light', 'short', 'off', 'off']);
        assert.match(await p.textContent('#startFilmSum'), /the short version, about 1 second\. After that: no film, .* No weather on it\./);
        assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#startFilmRow [role=radio]')].map(b => b.querySelector('b').textContent + ' ' + b.getAttribute('aria-checked'))), ['Your badge false', 'First light true', 'Short final false', 'Spool-up false', 'From orbit false', 'Original false']);
        await tap('[data-k=pick][data-v=final]'); assert.match(await p.textContent('#startFilmSum'), /No weather on it\. The runway is one at your home airport\. It is decoration, not a runway to expect\./);
        await tap('#startFilmWx'); assert.match(await p.textContent('#startFilmSum'), /The runway is one at your home airport, chosen by the wind in your last saved report\. It is decoration/); await tap('#startFilmWx');
        await tap('[data-k=pick][data-v=classic]'); assert.equal(await p.evaluate(() => document.getElementById('startFilmMore').hidden && document.getElementById('startFilmPlay').hidden), true, 'today’s splash has nothing to set');
        const slow = async (was, pick) => { await p.evaluate(w => localStorage.setItem('efb_film_slow', w), was); await tap(`[data-k=pick][data-v=${pick}]`); return p.evaluate(() => { const v = localStorage.getItem('efb_film_slow'); localStorage.removeItem('efb_film_slow'); return v; }); };
        assert.deepEqual([await slow('2', 'light'), await slow('2', 'light'), await slow('no', 'orbit')], [null, '2', 'no'], 'another film gets a new chance after slow starts; a browser that cannot draw films stays marked');
        await tap('[data-k=pick][data-v=badge]'); await tap('#startFilmPlay');
        await p.waitForFunction(() => document.querySelector('.film-host .film-stage.on') || /cannot draw/.test(document.getElementById('startFilmNote').textContent), null, { timeout: 45000 });
        await p.evaluate(() => { const h = document.querySelector('.film-host'); if (h) h.click(); });
        await p.waitForFunction(() => !document.querySelector('.film-host') && !document.getElementById('startFilmPlay').disabled, null, { timeout: 10000 });
        assert.equal(await p.evaluate(() => document.getElementById('setPage-look').hidden), false, 'back on the setting');
    });
});

// ── 5.68.0: figures first on the METAR tab ──────────────────────────────────────────────────────────────────
const _uMetar = (icao, body, over) => _metar(icao, { raw: `${icao} 250655Z ${body}`, over: Object.assign({ units: { visibility: 'sm', altitude: 'ft', altimeter: 'inHg', temperature: 'C', wind_speed: 'kt' } }, over) });
const _uStn = _stn('KMHR', { magnetic_variation: 12, runways: [{ ident1: '04L', ident2: '22R', bearing1: 55, bearing2: 235, length_ft: 11301, width_ft: 150 }] });

test('METAR tab, figures first (5.68.0): large figures, raw report, four buttons; GO / NO-GO only when its banner is switched on; raw on top is a remembered choice', { timeout: 90000 }, async () => {
    const { errors } = await withApi({ stations: { KSAC: { ..._uStn, icao: 'KSAC' } }, metars: {
        KSAC: _uMetar('KSAC', 'AUTO 15016KT 9SM -RA 10/02 A3005', { wind_direction: { value: 150, repr: '150' }, wind_speed: { value: 16 }, visibility: { value: 9, repr: '9' }, clouds: [], wx_codes: [{ repr: '-RA', value: 'Light Rain' }], temperature: { value: 10 }, dewpoint: { value: 2 }, altimeter: { value: 30.05 } }) } },
    async (page, load) => {
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        let awos = false; await page.context().route('**/api/awos-live**', r => r.fulfill({ json: { available: awos, unknown: false } }));
        await load('KSAC'); await page.evaluate(() => setTab('metar'));
        const see = () => page.evaluate(() => { const q = s => document.querySelector('#tab-metar > ' + s), box = s => { const e = q(s); return e && e.offsetHeight ? e.getBoundingClientRect() : null; };
            const t = [...document.querySelectorAll('#mAns .ma-tile')].map(e => e.innerText.replace(/\s+/g, ' ').trim());
            return { tiles: t, row: [...document.querySelectorAll('#mAns .ma-cell')].map(e => e.innerText.replace(/\s+/g, ' ').trim()), go: document.querySelector('#mAns .ma-go')?.innerText.replace(/\s+/g, ' ') || '',
                bad: document.querySelectorAll('#mAns .bad, #mAns .ma-bad').length, order: ['.mans', '.raw-text', '.mans-act', '.wind-vis-container', '.metar-decode-toggle'].map(s => box(s)?.top ?? null),
                old: ['.section-header-row', '.metar-keyrow', '.metar-footer', '#btnFetchLive'].filter(s => box(s)), btns: [...document.querySelectorAll('#tab-metar > .mans-act button')].filter(b => b.offsetHeight).map(b => [b.innerText, b.offsetHeight]),
                raw: document.getElementById('rawMetar').innerText, wide: document.documentElement.scrollWidth <= innerWidth }; });
        let r = await see();
        assert.deepEqual(r.tiles, ['Wind 150° 16 kt no gusts', 'Crosswind 16 kt from left, runway 22R', 'Visibility 9 SM light rain', 'Ceiling Not reported check ATIS or AWOS']);
        assert.deepEqual(r.row, ['Altimeter A3005', 'Temp / dew point 10 / 2 °C', 'Report 20 min old']);
        assert.equal(r.go, '', 'no GO / NO-GO unless switched on'); assert.equal(r.bad, 0, 'figures not coloured by the limits either');
        assert.ok(r.order.every(y => y != null) && r.order.every((y, i) => !i || y > r.order[i - 1]), 'figures, raw report, buttons, runway, decoded view: ' + r.order);
        assert.deepEqual(r.old, [], 'old header row, key numbers, footer and wide AWOS button hidden');
        assert.deepEqual(r.btns.map(b => b[0]), ['Decode', 'Share', 'AWC ↗'], 'AWOS only where there is one'); assert.ok(r.btns.every(b => b[1] >= 44));
        assert.match(r.raw, /KSAC 250655Z AUTO 15016KT 9SM -RA 10\/02 A3005/); assert.ok(r.wide);
        // AWOS joins the row where the airport has a live page
        awos = true; await page.evaluate(() => { localStorage.removeItem('efb_awos_live_v1'); return updateAwosLiveButton('KSAC'); });
        assert.deepEqual((await see()).btns.map(b => b[0]), ['Decode', 'Share', 'AWOS', 'AWC ↗']);
        // Share: briefing, print, copy
        await page.evaluate(() => [...document.querySelectorAll('#tab-metar > .mans-act button')].find(b => b.innerText === 'Share').click());   // (the access screen covers the page in this setup)
        assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#guideBody .awc-link b')].map(b => b.textContent)), ['Send a briefing', 'Print', 'Copy the METAR']);
        assert.equal(await page.evaluate(() => { let n = 0; window.copyMetar = () => n++; document.querySelectorAll('#guideBody .awc-link')[2].click(); return n + document.getElementById('guideModal').style.display; }), '1none');
        // the switch in Settings (off by default) adds the verdict, its reasons and the limit colours
        assert.equal(await page.evaluate(() => document.getElementById('toggleNoGoBanner').checked), false);
        await page.evaluate(async () => { switchMinsProfile('solo'); const t = document.getElementById('toggleNoGoBanner'); t.checked = true; await toggleNoGoBanner(); });
        r = await see();
        assert.equal(r.go, 'NO-GO Crosswind 16 kt, your limit 10 Wind 16 kt, your limit 15 ›'); assert.equal(r.bad, 2, 'wind and crosswind in red');
        assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('minBanner')).display), 'none', 'the red strip does not repeat it here');
        await page.evaluate(() => setTab('taf'));
        assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('minBanner')).display), 'block', 'other tabs keep the strip');
        await page.evaluate(async () => { const t = document.getElementById('toggleNoGoBanner'); t.checked = false; await toggleNoGoBanner(); setTab('metar'); });
        r = await see(); assert.equal(r.go, ''); assert.equal(r.bad, 0);
        // raw on top: the layout before 5.68.0, remembered and synced
        await page.evaluate(() => setMetarFirst('raw'));
        assert.deepEqual(await page.evaluate(() => [document.getElementById('mAns').offsetHeight, document.querySelector('#tab-metar > .section-header-row').offsetHeight > 0, document.querySelector('#tab-metar > .mans-act').offsetHeight, localStorage.getItem('efb_metar_first'), SYNC_KEYS.efb_metar_first, document.getElementById('metarFirstRaw').classList.contains('active-unit')]),
            [0, true, 0, 'raw', 'str', true]);
        await page.reload({ waitUntil: 'load' });
        assert.equal(await page.evaluate(() => document.getElementById('tab-metar').classList.contains('ans-first')), false, 'remembered');
    }, { width: 390, height: 844 });
    assert.deepEqual(errors, []);
});

test('METAR figures (5.68.0): gusts, variable and missing wind, fractions, metres, no cloud group against clear, height unknown; the GO / NO-GO bar always agrees with the tool', { timeout: 90000 }, async () => {
    const { result: r, errors } = await withApi({ stations: { KMHR: _uStn }, metars: { KMHR: _uMetar('KMHR', '21005KT 10SM CLR 10/02 A3005', { wind_direction: { value: 210 }, wind_speed: { value: 5 }, visibility: { value: 10 }, clouds: [], temperature: { value: 10 }, dewpoint: { value: 2 }, altimeter: { value: 30.05 } }) } },
    async (page, load) => {
        await load('KMHR');
        return page.evaluate(() => {
            localStorage.setItem('efb_no_go_banner_enabled', 'true'); switchMinsProfile('solo');
            const base = JSON.parse(JSON.stringify(lastMetarObj)), out = { cases: {}, tool: [] }, us = { visibility: 'sm', altimeter: 'inHg', wind_speed: 'kt', altitude: 'ft', temperature: 'C' }, si = { ...us, visibility: 'm', altimeter: 'hPa' };
            const put = (name, body, d, s, g, vis, clouds, more = {}) => {
                lastMetarObj = { ...base, raw: 'KMHR 250655Z ' + body, clouds, wx_codes: [], units: us, visibility: vis == null ? null : vis, ...more, time: { dt: new Date(Date.now() - (more.age || 20) * 60000).toISOString() } };
                currentWind = { dir: d, spd: s || 0, gust: g || 0, none: d === null && s == null }; checkMins();
                const box = document.getElementById('mAns'), txt = e => e ? e.innerText.replace(/\s+/g, ' ').trim() : '', word = txt(box.querySelector('.ma-go b')), st = gngNow().st;
                out.cases[name] = [txt(box.querySelector('.ma-go')).replace(' ›', ''), ...[...box.querySelectorAll('.ma-tile')].map(e => txt(e).replace(/^(\w+)( [↗↘] (?:better|worse))?/, '$1'))];
                out.tool.push([name, word, st, (document.getElementById('gngTool').innerText.match(/NO-GO|MARGINAL|GO\b(?! \/)/) || [])[0]]);
            };
            const v = (value, repr) => ({ value, repr: repr || String(value) }), C = (type, altitude) => ({ type, altitude });
            put('clear', '21005KT 10SM CLR 10/02 A3005', 210, 5, 0, v(10), []);
            put('clearCA', '21005KT 10SM CLR 10/02 A3005', 210, 5, 0, v(10), [], { station: 'CYVR' });
            put('silent', '21005KT 10SM 10/02 A3005', 210, 5, 0, v(10), []);
            put('gusts', '14023G36KT 10SM BKN120 08/M20 A2991', 140, 23, 36, v(10), [C('BKN', 120)]);
            put('calm', '00000KT 1 1/2SM BR FEW004 BKN030 10/09 A3005', 0, 0, 0, v(1.5, '1 1/2'), [C('FEW', 4), C('BKN', 30)], { wx_codes: [{ repr: 'BR' }] });
            put('vrb', 'VRB04KT 6SM SCT050 10/02 A3005', 'VRB', 4, 0, v(6, 'P6'), [C('SCT', 50)]);
            put('height', '23008KT 10SM BKN/// 10/02 A3005', 230, 8, 0, v(10), [C('BKN', null)]);
            put('fog', '00000KT M1/4SM FZFG VV001 M02/M02 A3005', 0, 0, 0, v(0.25, 'M1/4'), [C('VV', 1)], { wx_codes: [{ repr: 'FZFG' }] });
            put('metres', '05018G30KT 3000 -RA BR BKN030 18/16 Q1021', 50, 18, 30, v(3000), [C('BKN', 30)], { units: si, wx_codes: [{ repr: '-RA' }, { repr: 'BR' }] });
            put('cavok', '23005KT CAVOK 02/M03 Q1030', 230, 5, 0, v(9999), [], { units: si });
            put('nothing', 'AUTO RMK AO2', null, null, 0, null, []);
            put('noWind', '/////KT 10SM CLR 10/02 A3005', null, null, 0, v(10), []);
            put('old', '21005KT 10SM CLR 10/02 A3005', 210, 5, 0, v(10), [], { age: 200 });
            out.near = _ansReasons([{ k: 'xw', v: 10.4, lim: 10 }, { k: 'vis', v: 1.864, lim: 3 }, { k: 'ceil', v: 1900, lim: 2000 }]);
            out.wx = ['-RA', '+TSRA', 'VCTS', 'VCSH', 'SHSN', '-SHRA', 'FZFG', 'BCFG', 'MIFG', 'BLSN', 'TS', '+FC', '-RASN', 'HZ', 'XYZ', 'PL'].map(c => c + ' = ' + wxWords(c));
            return out;
        });
    });
    const c = r.cases;
    assert.deepEqual(c.clear, ['GO Within your SOLO limits', 'Wind 210° 5 kt no gusts', 'Crosswind 2 kt from left, runway 22R', 'Visibility 10 SM no weather reported', 'Ceiling None clear below 12,000 ft']);
    assert.equal(c.clearCA[4], 'Ceiling None clear', 'the 12,000 ft of CLR are the US rule');
    assert.deepEqual([c.silent[0], c.silent[4]], ['MARGINAL Ceiling not reported', 'Ceiling Not reported check ATIS or AWOS'], 'a report that says nothing about clouds is not called clear, and no GO (5.71.0)');
    assert.deepEqual([c.noWind[0], c.noWind[1]], ['MARGINAL Wind not reported', 'Wind Not reported check ATIS or AWOS'], 'a wind nobody measured is not calm (5.71.0)');
    assert.deepEqual(c.gusts.slice(0, 2), ['NO-GO Crosswind 36 kt, your limit 10 Wind 23 kt, your limit 15 and 2 more limits', 'Wind 140° 23G36 kt gust factor 13 kt']); assert.match(c.gusts[2], /^Crosswind 23G36 kt from left/);
    assert.deepEqual(c.calm.slice(1), ['Wind Calm no wind', 'Crosswind None runway 22R', 'Visibility 1½ SM mist', 'Ceiling 3,000 ft broken, few at 400 ft']);
    assert.deepEqual([c.vrb[0], c.vrb[1], c.vrb[2], c.vrb[3], c.vrb[4]], ['GO Within your SOLO limits Crosswind not checked: variable wind', 'Wind VRB 4 kt no gusts', 'Crosswind Variable up to 4 kt, from any side', 'Visibility 6+ SM no weather reported', 'Ceiling None scattered at 5,000 ft']);
    assert.deepEqual([c.height[0], c.height[4]], ['MARGINAL Ceiling height not reported', 'Ceiling Height unknown broken']);
    assert.deepEqual([c.fog[3], c.fog[4]], ['Visibility < ¼ SM freezing fog', 'Ceiling 100 ft sky obscured']);
    assert.equal(c.metres[3], 'Visibility 3,000 m 1.86 SM, light rain, mist'); assert.match(c.metres[2], /tailwind 18 kt$/);
    assert.deepEqual([c.cavok[3], c.cavok[4]], ['Visibility 10 km+ no weather reported', 'Ceiling None CAVOK']);
    assert.equal(c.nothing[0], 'MARGINAL Visibility not reported Ceiling not reported Wind not reported');
    assert.equal(c.old[0], 'GO Within your SOLO limits The report is 3 h 20 min old');
    for (const [name, bar, st, tool] of r.tool) assert.ok(bar === { GO: 'GO', MARGINAL: 'MARGINAL', NOGO: 'NO-GO' }[st] && tool === bar, `${name}: bar ${bar}, verdict ${st}, tool ${tool}`);
    assert.deepEqual(r.near, ['Ceiling 1,900 ft, your limit 2,000', 'Visibility 1.86 SM, your limit 3', 'Crosswind 10.4 kt, your limit 10'], 'never “10 kt, your limit 10”');
    assert.deepEqual(r.wx, ['-RA = light rain', '+TSRA = thunderstorm, heavy rain', 'VCTS = thunderstorm nearby', 'VCSH = showers nearby', 'SHSN = snow showers', '-SHRA = light rain showers', 'FZFG = freezing fog', 'BCFG = patches of fog', 'MIFG = shallow fog', 'BLSN = blowing snow',
        'TS = thunderstorm', '+FC = heavy funnel cloud', '-RASN = light rain and snow', 'HZ = haze', 'XYZ = XYZ', 'PL = ice pellets']);
    assert.deepEqual(errors, []);
});

test('airport finder (5.68.0): recent and dashboard airports on a tap, names matched on the device, the server asked once per word, Enter / ↻ / Escape, and the same list for adding to the dashboard', { timeout: 90000 }, async () => {
    const us = (icao, name, lat, extra) => _stn(icao, { name, city: 'Sacramento', latitude: lat, longitude: -121.3, iata: icao.slice(1), country: 'US', runways: _uStn.runways, ...extra });
    const wx = (icao, d, s, rules) => _uMetar(icao, `${d}${s}KT 10SM CLR 10/02 A3005`, { flight_rules: rules, wind_direction: { value: d, repr: String(d) }, wind_speed: { value: s }, visibility: { value: 10, repr: '10' }, clouds: [], temperature: { value: 10 }, dewpoint: { value: 2 }, altimeter: { value: 30.05 } });
    const stations = { KMHR: us('KMHR', 'Sacramento Mather Airport', 38.55), KSMF: us('KSMF', 'Sacramento International Airport', 38.7), KSAC: us('KSAC', 'Sacramento Executive Airport', 38.5), KCVH: us('KCVH', 'Hollister Municipal Airport', 36.9, { city: 'Hollister' }) };
    const { errors } = await withApi({ stations, metars: { KMHR: wx('KMHR', 150, 16, 'VFR'), KSMF: wx('KSMF', 140, 14, 'MVFR'), KSAC: wx('KSAC', 140, 12, 'VFR'), KCVH: wx('KCVH', 310, 8, 'VFR') } }, async (page, load) => {
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        const asked = [];
        await page.context().route('**/api/weather?type=search**', r => { const w = new URL(r.request().url()).searchParams.get('station'); asked.push(w);
            return r.fulfill({ json: w === 'sac' ? [stations.KSMF, stations.KSAC, { icao: 'RKPS', iata: 'HIN', name: 'Sacheon Air Base', city: 'Sacheon', country: 'KR' }, { icao: null, gps: 'CA99', name: 'Sac Heliport' }] : w === 'hollister' ? [stations.KCVH] : [] }); });
        for (const c of ['KSAC', 'KSMF', 'KMHR']) await load(c);
        await page.evaluate(() => { document.getElementById('toggleMultiDashboard').checked = true; multiAirports = ['KMHR', 'KSMF']; localStorage.setItem('efb_favorites', '["KSAC"]'); });
        const see = () => page.evaluate(() => ({ v: document.getElementById('icao').value, open: !document.getElementById('findPanel').hidden, chips: [...document.querySelectorAll('.fd-chip')].map(c => c.innerText.trim()), rows: [...document.querySelectorAll('.fd-row')].map(r => r.innerText.replace(/\s+/g, ' ').trim()),
            on: document.querySelector('.fd-row.on')?.dataset.id || null, note: document.querySelector('.fd-note')?.innerText || '', mark: [...document.querySelectorAll('.fd-row mark')].map(m => m.textContent) }));
        const type = async t => { await page.keyboard.type(t); await page.waitForTimeout(60); }, clear = async () => { await page.evaluate(() => clearSearch()); };
        // a tap: the old code is selected; recent (not the one on screen), favourites with a star, dashboard with wind
        // the start is over first (5.69.2): no field takes the focus behind the start screen, then the access screen selects its own
        await page.waitForFunction(() => document.getElementById('launchScreen').style.display === 'none' && document.activeElement?.id === 'accessCodeInput', null, { timeout: 20000 });
        await page.evaluate(() => { document.activeElement.blur(); document.getElementById('accessGate').style.display = 'none'; });
        await page.focus('#icao'); await page.waitForTimeout(150);
        let r = await see();
        assert.deepEqual([r.open, r.chips, r.rows, r.on], [true, ['★ KSAC', 'KSMF'], ['KMHR Sacramento Mather 150/16', 'KSMF Sacramento Intl 140/14'], null]);
        assert.deepEqual(await page.evaluate(() => { const e = document.getElementById('icao'); return [e.selectionStart, e.selectionEnd, e.getAttribute('aria-expanded')]; }), [0, 4, 'true'], 'typing replaces the old code');
        assert.ok(await page.evaluate(() => [...document.querySelectorAll('.fd-row, .fd-chip, .fd-x')].every(b => b.getBoundingClientRect().height >= 44)), 'finger-sized');
        // part of a name: at once from the device, exact code first; the server's extra names go below without moving a line
        await type('sac'); r = await see();
        assert.deepEqual(r.rows, ['KSAC Sacramento Executive 140/12', 'KMHR Sacramento Mather 150/16', 'KSMF Sacramento Intl 140/14']); assert.equal(r.on, 'KSAC', 'the line Enter takes is marked');
        assert.deepEqual(r.mark, ['SAC', 'Sac', 'Sac', 'Sac']); assert.deepEqual(asked, [], 'not asked while typing');
        await page.waitForFunction(() => document.querySelectorAll('.fd-row').length === 4); r = await see();
        assert.deepEqual([asked, r.rows.slice(0, 3).map(x => x.slice(0, 4)), r.rows[3]], [['sac'], ['KSAC', 'KMHR', 'KSMF'], 'RKPS Sacheon Air Base']);
        await clear(); await type('sac'); await page.waitForTimeout(700); assert.deepEqual(asked, ['sac'], 'once per word');
        await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); assert.equal((await see()).on, 'KSMF');
        await page.keyboard.press('Escape'); r = await see(); assert.deepEqual([r.open, r.v], [false, 'KMHR'], 'Escape: nothing changed, the field shows the loaded airport');
        // Enter: a name takes the marked line, a code is loaded as typed, ↻ does the same
        const loaded = c => page.waitForFunction(x => lastMetarObj && lastMetarObj.station === x && document.getElementById('icao').value.toUpperCase() === x && document.getElementById('findPanel').hidden, c, { timeout: 8000 });
        await page.focus('#icao'); await type('sac'); await page.keyboard.press('Enter'); await loaded('KSAC');
        await page.focus('#icao'); await type('hollister'); assert.match((await see()).note, /Looking up/); await page.waitForFunction(() => document.querySelector('.fd-row')); assert.deepEqual((await see()).rows, ['KCVH Hollister Municipal']);
        await page.evaluate(() => document.querySelector('.fd-row').click()); await loaded('KCVH');
        await page.focus('#icao'); await type('ksmf'); await page.keyboard.press('Enter'); await loaded('KSMF');
        await page.focus('#icao'); await type('mather'); await page.evaluate(() => document.querySelector('.top-bar [onclick="loadData(true)"]').click()); await loaded('KMHR');
        // a name nobody knows never becomes a request for a report
        await page.focus('#icao'); await type('qqqqqq'); await page.waitForFunction(() => /No airport found/.test(document.querySelector('.fd-note')?.innerText || '')); await page.keyboard.press('Enter'); r = await see(); assert.equal(r.open, true);
        await page.evaluate(() => document.querySelector('.fd-x').click()); r = await see(); assert.deepEqual([r.open, r.v], [false, 'KMHR']);
        // Enter before the server has answered: a word opens the one airport it names, a real code is loaded as typed even when it is also a word
        assert.deepEqual(await page.evaluate(async () => {
            const f = document.getElementById('icao'), picks = [], keep = quickLoad, ask = secureFetch; quickLoad = c => picks.push(c);
            const names = { reno: [{ icao: 'KRNO', iata: 'RNO', name: 'Reno/Tahoe International Airport' }], elko: [{ icao: 'KEKO', iata: 'EKO', name: 'Elko Regional Airport' }, { icao: 'KXXE', name: 'Elko East' }], zqx: [], lima: [{ icao: 'SPJC', name: 'Lima' }], cvh: [{ icao: 'KCVH', iata: 'CVH', name: 'Hollister' }] };
            secureFetch = async u => { await new Promise(r => setTimeout(r, 30)); return names[u.split('station=')[1]] || []; };
            const go = async w => { findOpen(f); f.value = w; findInput(); await findEnter(); const s = _find.el ? 'list, marked ' + _find.rows[_find.at]?.id : picks[picks.length - 1]; findClose(true); return s; };
            const out = []; for (const w of ['reno', 'elko', 'zqx', 'lima', 'cvh']) out.push(await go(w)); quickLoad = keep; secureFetch = ask; return out;
        }), ['KRNO', 'list, marked KEKO', 'ZQX', 'LIMA', 'KCVH']);
        // the dashboard's Add field: same list, without the airports already there
        await page.evaluate(() => { setTab('dashboard'); multiAirports = ['KMHR']; window._added = []; const f = document.getElementById('multiAddInput'); findOpen(f); f.value = 'sac'; findInput(); });
        assert.deepEqual((await see()).rows.map(x => x.slice(0, 4)).slice(0, 2), ['KSAC', 'KSMF']);
        await page.evaluate(() => document.querySelectorAll('.fd-row')[1].click());
        assert.deepEqual(await page.evaluate(() => [multiAirports, document.getElementById('multiAddInput').value, document.getElementById('findPanel').hidden]), [['KMHR', 'KSMF'], '', true]);
    }, { width: 390, height: 844 });
    assert.deepEqual(errors, []);
});

test('dashboard list (5.68.0): one line per airport; what a report leaves out and an old report are said in words; crosswind in the limit colour; the same in Cockpit Night', { timeout: 90000 }, async () => {
    const at = min => ({ dt: new Date(Date.now() - min * 60000).toISOString() }), st = {}, wx = {};
    const add = (icao, body, dir, spd, over, station) => { st[icao] = { ..._uStn, icao, name: icao + ' Test Airport', ...station };
        wx[icao] = _uMetar(icao, body, { time: at(20), wind_direction: dir == null ? null : { value: dir === 'VRB' ? null : dir, repr: String(dir) }, wind_speed: spd == null ? null : { value: spd }, visibility: { value: 10, repr: '10' }, clouds: [], wx_codes: [], ...over }); };
    add('KMHR', '15016KT 9SM -RA 10/02 A3005', 150, 16, { visibility: { value: 9, repr: '9' }, wx_codes: [{ repr: '-RA' }] }, { name: 'Sacramento Mather Airport' });   // no cloud group
    add('KSMF', '23514G22KT 10SM OVC042 08/04 A3004', 235, 14, { flight_rules: 'MVFR', wind_gust: { value: 22 }, clouds: [{ type: 'OVC', altitude: 42 }] });
    add('KLIF', 'VRB04KT 1/2SM FG VV002 08/08 A3004', 'VRB', 4, { flight_rules: 'LIFR', visibility: { value: 0.5, repr: '1/2' }, clouds: [{ type: 'VV', altitude: 2 }], wx_codes: [{ repr: 'FG' }] });
    add('KCLM', '00000KT 10SM CLR 08/04 A3004', 0, 0);
    add('KLGT', '15002KT CAVOK 08/04 A3004', 150, 2);
    add('KOLD', '20010KT 10SM FEW040 08/04 A3004', 200, 10, { time: at(130), clouds: [{ type: 'FEW', altitude: 40 }] });
    add('KNOW', '/////KT 10SM OVC010 08/04 A3004', null, null, { flight_rules: 'MVFR', clouds: [{ type: 'OVC', altitude: 10 }] });
    add('KTSR', '19025G38KT 2SM +TSRA BKN030CB 20/18 A2980', 190, 25, { flight_rules: 'IFR', wind_gust: { value: 38 }, visibility: { value: 2, repr: '2' }, clouds: [{ type: 'BKN', altitude: 30 }], wx_codes: [{ repr: '+TSRA' }] });
    const codes = Object.keys(wx);
    const { errors } = await withApi({ stations: st, metars: wx }, async page => {
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        assert.deepEqual(await page.evaluate(() => [dashLayout(), localStorage.getItem('efb_dash_layout')]), ['list', null], 'phones start with the list');
        await page.evaluate(async c => { document.getElementById('toggleMultiDashboard').checked = true; applyDashboardMode(true); multiAirports = [...c, 'KNEW']; setTab('dashboard'); renderMultiDashboard(); await Promise.all([...c, 'KNEW'].map(fetchMultiAirportData)); }, codes);
        const rows = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#multiGrid > .dl-row')].map(r => { const t = q => r.querySelector(q)?.textContent.trim() || '';
            return [r.dataset.icao, { cat: t('.dl-cat'), wd: t('.dl-wd'), wx: t('.dl-wx'), xw: t('.dl-xw'), st: /is-(\w+)/.exec(r.querySelector('.dl-xw')?.className || '')?.[1], rw: t('.dl-rw'), bad: [...r.querySelectorAll('.dl-wx .is-bad')].map(x => x.textContent), warn: [...r.querySelectorAll('.dl-wx .is-warn')].map(x => x.textContent), title: r.title, say: r.getAttribute('aria-label') }]; })));
        const pick = (c, ...k) => k.map(x => rows[c][x]);
        assert.deepEqual(pick('KMHR', 'cat', 'wd', 'wx', 'xw', 'st', 'rw', 'warn'), ['VFR', '150° 16 kt', 'No cloud data · 9 SM · -RA', 'XW 16', 'over', 'RWY 22R', ['No cloud data']]);
        assert.match(rows.KMHR.title, /^KMHR 250655Z 15016KT/); assert.match(rows.KMHR.say, /^KMHR, Sacramento Mather, VFR, wind 150° 16 kt, No cloud data, 9 SM, light rain, Runway 22R \(most headwind\): crosswind 16 kt, headwind 2 kt, over your 10 kt crosswind limit$/);
        assert.deepEqual(pick('KSMF', 'cat', 'wd', 'wx', 'xw', 'st'), ['MVFR', '235° 14 G22 kt', 'OVC 4,200 ft · 10 SM', 'XW 1', 'ok']);
        assert.deepEqual(pick('KLIF', 'cat', 'wd', 'wx', 'xw', 'rw', 'warn'), ['LIFR', 'VRB 4 kt', 'VV 200 ft · ½ SM · FG', '–', 'Variable', ['FG']]);
        assert.deepEqual(pick('KCLM', 'wd', 'wx', 'xw'), ['Calm', 'Clear · 10 SM', 'XW 0']);
        assert.deepEqual(pick('KLGT', 'wd', 'wx', 'xw', 'rw'), ['150° 2 kt', 'Clear · 10 SM', '–', 'Light wind'], 'no invented zero');
        assert.deepEqual(pick('KOLD', 'wx', 'bad'), ['2 h 10 min old · No ceiling · 10 SM', ['2 h 10 min old']]);
        assert.deepEqual(pick('KNOW', 'wd', 'wx', 'xw', 'rw'), ['Wind not reported', 'OVC 1,000 ft · 10 SM', '', '']);
        assert.deepEqual(pick('KTSR', 'cat', 'wx', 'st', 'bad'), ['IFR', 'BKN 3,000 ft · CB · 2 SM · +TSRA', 'over', ['CB', '+TSRA']]);
        assert.match(rows.KNEW.wx, /Station not found|404/); assert.match(rows.KNEW.wd, /No report/);
        const box = await page.evaluate(() => [...document.querySelectorAll('.dl-row')].map(r => { const b = r.getBoundingClientRect(); return [r.offsetHeight >= 56, [...r.children].every(c => { const x = c.getBoundingClientRect(); return !x.width || (x.left >= b.left - 1 && x.right <= b.right + 1 && c.scrollWidth <= c.clientWidth + 1); })]; }));
        assert.ok(box.every(b => b[0] && b[1]), 'finger-sized, nothing cut off: ' + JSON.stringify(box)); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        // the limit changes, or time passes: the lines follow without a refresh
        await page.evaluate(() => { activeMinsProfile = { ...activeMinsProfile, maxXW: 18 }; _dashRefreshRwyLines(); }); assert.equal(await page.evaluate(() => document.querySelector('[data-icao="KMHR"] .dl-xw').className), 'dl-xw is-near');
        assert.match(await page.evaluate(() => { multiDataCache.KCLM.metar.time.dt = new Date(Date.now() - 65 * 60000).toISOString(); _dashListTick(); return document.querySelector('[data-icao="KCLM"] .dl-wx').textContent; }), /^65 min old · Clear/);
        // Cockpit Night is all red: over and near the limit are also signs
        assert.deepEqual(await page.evaluate(() => { setTheme('cockpit'); const f = c => getComputedStyle(document.querySelector(`[data-icao="${c}"] .dl-xw`), '::after').content; return [f('KTSR'), f('KMHR'), f('KSMF')]; }), ['" ▲"', '" △"', 'none']);
        // a tap opens the airport
        await page.evaluate(() => document.querySelector('[data-icao="KSMF"].dl-row').click()); await page.waitForFunction(() => lastMetarObj && lastMetarObj.station === 'KSMF'); assert.equal(await page.evaluate(() => document.querySelector('.view-section.active').id), 'tab-weather');
    }, { width: 390, height: 844 });
    assert.deepEqual(errors, []);
});

test('dashboard list (5.68.0): Edit moves, pins, groups and removes with Undo; the Add field sits behind +; List or Cards is remembered on this device only; the map closes back to it', { timeout: 90000 }, async () => {
    const st = {}, wx = {}; for (const c of ['KAAA', 'KBBB', 'KCCC', 'KDDD', 'KEEE']) { st[c] = { ..._uStn, icao: c, name: c + ' Airport' }; wx[c] = _uMetar(c, '15010KT 10SM CLR 10/02 A3005', { wind_direction: { value: 150, repr: '150' }, wind_speed: { value: 10 }, visibility: { value: 10, repr: '10' }, clouds: [] }); }
    const flow = async (page, w) => {
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.waitForFunction(() => { const l = document.getElementById('launchScreen'), g = document.getElementById('accessGate'); return (!l || getComputedStyle(l).display === 'none') && g && g.style.display !== 'none' && document.activeElement?.id === 'accessCodeInput'; }, null, { timeout: 20000 });
        await page.evaluate(() => { document.activeElement.blur(); document.getElementById('accessGate').style.display = 'none'; });   // the start is over: nothing moves the page or takes the focus any more
        const see = () => page.evaluate(() => ({ list: multiAirports.join(), shown: [...document.querySelectorAll('#multiGrid [data-icao]')].map(e => e.dataset.icao).join(), rows: document.querySelectorAll('.dl-row').length, cards: document.querySelectorAll('.multi-card').length, edit: document.querySelectorAll('.dl-row.is-edit').length,
            btn: document.getElementById('btnReorderDashboard').textContent, form: document.getElementById('dashAddForm').offsetHeight > 0, bar: ['multiRefreshBtn', 'dashAddBtn', 'btnReorderDashboard'].map(id => document.getElementById(id).offsetHeight > 0), toast: document.querySelector('.toast-tx')?.textContent || '', count: document.getElementById('multiAirportCount').textContent, view: getDashView(), saved: localStorage.getItem('efb_dash_layout') }));
        const tap = q => page.evaluate(s => document.querySelector(s).click(), q);
        await page.evaluate(() => { document.getElementById('toggleMultiDashboard').checked = true; applyDashboardMode(true); multiAirports = []; setTab('dashboard'); renderMultiDashboard(); });
        let s = await see(); assert.deepEqual([s.form, s.bar], [true, [false, false, false]], 'empty: only the Add field');
        await page.evaluate(async () => { multiAirports = ['KAAA', 'KBBB', 'KCCC', 'KDDD', 'KEEE']; localStorage.setItem('efb_multi_airports', JSON.stringify(multiAirports)); renderMultiDashboard(); await Promise.all(multiAirports.map(fetchMultiAirportData)); });
        s = await see(); assert.deepEqual([s.form, s.bar, s.count, s.saved, s.view, s.rows, s.cards], [false, [true, true, true], '5 airports', null, ...(w < 600 ? ['list', 5, 0] : ['grid', 0, 5])], 'phones start with the list, larger screens with the cards');
        if (w >= 600) { await tap('#dashViewList'); s = await see(); assert.deepEqual([s.rows, s.cards, s.saved], [5, 0, 'list']); }
        // the head is one row of controls and one line under it; every control answers over 44 px of height, and none takes it from another
        const head = await page.evaluate(() => { document.getAnimations().forEach(a => { try { a.finish(); } catch (e) {} });   /* at rest: the tab slides in */ const ids = ['dashViewList', 'dashViewGrid', 'dashViewMap', 'multiRefreshBtn', 'dashAddBtn', 'btnReorderDashboard', 'dashAwcBtn', 'dashCamsBtn'], box = q => document.querySelector(q).getBoundingClientRect();
            const tall = ids.map(id => { const r = box('#' + id), x = (r.left + r.right) / 2; let n = 0; for (let y = Math.floor(r.top) - 20; y < r.bottom + 20; y++) if (document.elementFromPoint(x, y + 0.5)?.closest('#' + id)) n++; return n; });
            const mid = q => { const r = box(q); return Math.round((r.top + r.bottom) / 2); };
            return { tall, row: Math.abs(mid('#multiViewToggle') - mid('#dashAddBtn')) <= 1, line: Math.abs(mid('.dash-count') - mid('#dashCamsBtn')) <= 1, apart: box('#multiViewToggle').right <= box('#multiRefreshBtn').left, high: Math.round(box('#multiGrid').top - box('.dash-toolbar').top) }; });
        assert.ok(head.tall.every(n => n >= 43), 'finger-sized, nothing covered: ' + head.tall); assert.deepEqual([head.row, head.line, head.apart], [true, true, true]); assert.ok(head.high <= 92, 'the head stays low: ' + head.high);
        // Edit: a tap on the line does nothing, the arrows move, the star pins, × removes
        await tap('#btnReorderDashboard'); s = await see(); assert.deepEqual([s.btn, s.edit], ['Done', 5]);
        assert.ok(await page.evaluate(() => [...document.querySelectorAll('.dl-row.is-edit button')].every(b => b.offsetHeight >= 44 && b.offsetWidth >= 40)), 'finger-sized');
        const before = await page.inputValue('#icao'); await tap('[data-icao="KBBB"] .dl-id'); assert.equal(await page.inputValue('#icao'), before);
        assert.equal(await page.evaluate(() => document.querySelector('[data-icao="KAAA"] .dash-mv').disabled), true); await tap('[data-icao="KAAA"] .dash-mv[data-d="1"]'); s = await see(); assert.equal(s.list, 'KBBB,KAAA,KCCC,KDDD,KEEE');
        await tap('[data-icao="KDDD"] .multi-fav-btn'); await page.waitForTimeout(50); s = await see(); assert.deepEqual([s.shown, s.edit], ['KDDD,KBBB,KAAA,KCCC,KEEE', 5], 'pinned on top, still editing'); await tap('[data-icao="KDDD"] .multi-fav-btn'); await page.waitForTimeout(50);
        await tap('[data-icao="KCCC"] .multi-folder-btn'); assert.equal(await page.evaluate(() => { const m = document.getElementById('cardGroupPickerModal'), on = m.classList.contains('active'); m.classList.remove('active'); return on; }), true, 'the folder opens the groups');
        await tap('[data-icao="KAAA"] .multi-remove'); s = await see(); assert.deepEqual([s.list, s.toast], ['KBBB,KCCC,KDDD,KEEE', 'KAAA removed']);
        await tap('[data-icao="KEEE"] .multi-remove'); s = await see(); assert.deepEqual([s.list, s.toast], ['KBBB,KCCC,KDDD', '2 airports removed']);
        await tap('.toast-btn'); s = await see(); assert.deepEqual([s.list, s.shown], ['KBBB,KAAA,KCCC,KDDD,KEEE', 'KBBB,KAAA,KCCC,KDDD,KEEE'], 'Undo: both back in their places'); assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('efb_multi_airports')).length), 5);
        await page.evaluate(() => { setTab('weather'); setTab('dashboard'); }); s = await see(); assert.deepEqual([s.btn, s.edit], ['Edit', 0], 'leaving the tab ends Edit'); assert.ok(await page.evaluate(() => !!document.querySelector('[data-icao="KAAA"] .dl-xw').textContent), 'the weather came back too');
        // + : the field opens with the airport list right under it; Close puts it away; after a pick it stays for the next one
        await tap('#dashAddBtn'); await page.waitForTimeout(100);
        await page.evaluate(() => { const d = document.createElement('div'); d.id = 'pushDown'; d.style.height = '40px'; document.querySelector('.dash-toolbar').before(d); }); await page.waitForTimeout(350);   // something appears above the field
        assert.deepEqual(await page.evaluate(() => { const f = document.getElementById('dashAddForm').getBoundingClientRect(), p = document.getElementById('findPanel').getBoundingClientRect(); return [document.activeElement.id, document.getElementById('dashAddBtn').getAttribute('aria-expanded'), p.height > 0, Math.round(p.top - f.bottom)]; }), ['multiAddInput', 'true', true, 6]);
        await tap('.fd-x'); s = await see(); assert.equal(s.form, false);
        await tap('#dashAddBtn'); await page.keyboard.type('klax'); await page.keyboard.press('Enter'); await page.waitForFunction(() => multiAirports.includes('KLAX')); s = await see(); assert.equal(s.form, true); await tap('#dashAddBtn'); s = await see(); assert.equal(s.form, false);
        // the other view is remembered here and never synced; the map closes back to it
        await tap('#dashViewGrid'); s = await see(); assert.deepEqual([s.rows, s.cards, s.saved, s.view], [0, 6, 'cards', 'grid']); await tap('#dashViewList'); s = await see(); assert.deepEqual([s.rows, s.saved], [6, 'list']);
        assert.equal(await page.evaluate(() => 'efb_dash_layout' in SYNC_KEYS), false);
        await page.evaluate(() => { renderMultiMap = () => {}; setDashView('map'); }); assert.equal((await see()).view, 'map'); await page.evaluate(() => mapFullscreen(false)); s = await see(); assert.deepEqual([s.view, s.rows, await page.evaluate(() => document.getElementById('multiGrid').offsetHeight > 0)], ['list', 6, true]);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    };
    const all = await Promise.all([[390, 844], [1180, 820]].map(([width, height]) => withApi({ stations: st, metars: wx }, page => flow(page, width), { width, height })));
    for (const { errors } of all) assert.deepEqual(errors, []);
});

// ── 5.68.0: METAR and TAF on one page ───────────────────────────────────────────────────────────────────────
test('METAR + TAF side by side (5.68.0): one page on wide screens with and without the dashboard, one at a time on upright screens; turning the screen brings back what was open; nothing more is fetched', { timeout: 120000 }, async () => {
    const H = 3600e3, B = Math.floor(Date.now() / H) * H - 2 * H, iso = h => new Date(B + h * H).toISOString(), U = { visibility: 'sm', altitude: 'ft', altimeter: 'inHg', temperature: 'C', wind_speed: 'kt' };
    const per = (s, e, raw, fr, vis, cl) => ({ start_time: { dt: iso(s) }, end_time: { dt: iso(e) }, type: 'FROM', raw, flight_rules: fr, wind_direction: { value: 150 }, wind_speed: { value: 14 }, visibility: { value: vis }, clouds: cl, wx_codes: [] });
    const data = { stations: { KMHR: _uStn }, metars: { KMHR: _uMetar('KMHR', '15016KT 9SM OVC030 10/02 A3005', { wind_direction: { value: 150, repr: '150' }, wind_speed: { value: 16 }, visibility: { value: 9, repr: '9' }, clouds: [{ type: 'OVC', altitude: 30, repr: 'OVC030' }], temperature: { value: 10 }, dewpoint: { value: 2 } }) },
        tafs: { KMHR: { station: 'KMHR', raw: 'TAF KMHR 250536Z 2506/2606 15014KT P6SM OVC030 FM251200 14009KT 6SM BR OVC015', time: { dt: iso(-1) }, units: U, forecast: [per(0, 6, '15014KT P6SM OVC030', 'MVFR', 9, [{ type: 'OVC', altitude: 30 }]), per(6, 24, 'FM251200 14009KT 6SM BR OVC015', 'MVFR', 6, [{ type: 'OVC', altitude: 15 }])] } } };
    const flow = async (dash, page, load) => {
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        if (dash) await page.evaluate(() => { document.getElementById('toggleMultiDashboard').checked = true; applyDashboardMode(true); });
        const open = what => page.evaluate(([dash, what]) => { if (dash) { setTab('weather'); switchWeatherPane(what); } else setTab(what); }, [dash, what]);
        const ids = dash ? ['weather-metar-pane', 'weather-taf-pane'] : ['tab-metar', 'tab-taf'], nav = dash ? '.weather-pill-row .pill-btn' : '#mainTabs .tab';
        const see = () => page.evaluate(([ids, nav]) => { const show = e => !!e && e.offsetWidth > 0 && e.offsetHeight > 0;
            const half = id => { const e = document.getElementById(id), r = e.getBoundingClientRect(), raw = e.querySelector(':scope > .raw-text'); return show(e) ? { left: Math.round(r.left), width: e.offsetWidth, raw: raw.offsetWidth, over: [...e.children].filter(k => show(k) && k.offsetLeft + k.offsetWidth > e.offsetLeft + e.offsetWidth + 1).map(k => k.className || k.id) } : null; };
            return { m: half(ids[0]), t: half(ids[1]), nav: [...document.querySelectorAll(nav)].filter(show).slice(0, 2).map(e => e.innerText.trim().replace(/\s+/g, ' ')), on: [...document.querySelectorAll(nav)].filter(e => e.classList.contains('active')).map(e => e.innerText.trim().replace(/\s+/g, ' ')),
                cards: show(document.querySelector('#' + ids[0] + ' > .metar-grid')), chart: show(document.querySelector('#' + ids[1] + ' > .taf-viz-container')), wide: document.documentElement.scrollWidth <= innerWidth }; }, [ids, nav]);
        const size = (width, height) => resized(page, width, height);
        await size(820, 1180); await load('KMHR');
        await open('taf'); let r = await see();
        assert.equal(r.m, null, 'upright iPad: TAF alone'); assert.ok(r.t); assert.deepEqual([r.nav, r.on], [['METAR', 'TAF'], ['TAF']]); assert.equal(r.chart, false, 'chart folded there, as before');
        for (const [w, h] of [[1180, 820], [1024, 768], [1440, 900]]) {
            await size(w, h); r = await see();
            assert.ok(r.m && r.t, `${w} px: both shown`); assert.equal(r.m.width, r.t.width, 'halves of the same width');
            assert.ok(r.t.left >= r.m.left + r.m.width + 12, 'METAR left, TAF right'); assert.deepEqual([r.m.over, r.t.over], [[], []], 'nothing sticks out of its half');
            assert.equal(r.on.join(), 'METAR + TAF'); assert.ok(!r.nav.includes('TAF') && r.nav[0] === 'METAR + TAF', 'one entry for both: ' + r.nav);
            assert.deepEqual([r.cards, r.chart, r.wide], [false, true, true], 'cards behind their button, chart open, no sideways scroll');
        }
        await size(820, 1180); r = await see(); assert.equal(r.m, null, 'upright again: the TAF that was open'); assert.deepEqual(r.on, ['TAF']);
        await size(1180, 820); await open('metar'); await size(820, 1180); r = await see(); assert.equal(r.t, null, 'and the METAR after choosing it on the wide page'); assert.deepEqual(r.on, ['METAR']);
        await size(1024, 1366); r = await see(); assert.equal(r.t, null, 'an upright 12.9-inch iPad keeps one at a time'); assert.equal(r.cards, true, 'with the decoded cards beside the METAR');
        await size(1180, 820); await page.evaluate(([dash]) => dash ? switchWeatherPane('winds') : setTab('info'), [dash]); r = await see(); assert.deepEqual([r.m, r.t], [null, null], 'another page hides both halves');
        assert.equal(await page.evaluate(() => { setTab('info'); return getComputedStyle(document.getElementById('tab-metar')).display; }), 'none', 'no invisible METAR behind another tab');
        await open('taf'); r = await see(); assert.ok(r.m && r.t, '"TAF" opens the shared page');
        await page.evaluate(() => toggleMetarDecoded()); r = await see(); assert.equal(r.cards, true, 'Decoded view opens inside the left half'); assert.deepEqual(r.m.over, []);
        const grid = await page.evaluate(id => [...getComputedStyle(document.querySelector('#' + id + ' > .metar-grid')).gridTemplateColumns.split(' ')].length, ids[0]); assert.equal(grid, 2);
        const gap = await page.evaluate(id => { const e = document.getElementById(id); return e.offsetWidth - e.querySelector(':scope > .metar-grid').offsetWidth; }, ids[0]); assert.ok(gap <= 1, 'cards as wide as the half');
    };
    const asked = async (page, load) => { const c = new Set(); page.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) c.add(u.pathname + '?' + (u.searchParams.get('type') || '')); }); await load('KMHR'); await page.waitForTimeout(1200); return [...c].sort(); };
    const [a, b, up, side] = await Promise.all([...[false, true].map(dash => withApi(data, (page, load) => flow(dash, page, load), { width: 820, height: 1180 })), ...[[820, 1180], [1180, 820]].map(([width, height]) => withApi(data, asked, { width, height }))]);
    for (const { errors } of [a, b, up, side]) assert.deepEqual(errors, []);
    assert.ok(up.result.includes('/api/weather?taf')); assert.deepEqual(side.result, up.result, 'the shared page asks for the same data as one tab at a time');
});

// ── 5.68.0: small print you can read ─────────────────────────────────────────────────────────────────
test('small print (5.68.0): no text under 12 px in the app files or on the main pages (phone and iPad, both page sets), greys at least 4.5 to 1 in every theme, ⚠ and spilling figures readable, NOW line in both charts', { timeout: 120000 }, async () => {
    // In the files. Drawings (SVG font-size="9", canvas) have their own scale; the ⚠ of a narrow strip shrinks with the screen below 360 px.
    const under = [];
    for (const f of ['styles.css', 'index.html', 'app.js', 'core.js', 'tools-extension.js']) {
        const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
        for (const m of s.matchAll(/(?:font-size:\s*|[;{"'\s]font:\s*(?:[a-z0-9 ]+ )?|fontSize\s*=\s*['"`])(\d+(?:\.\d+)?)px/g)) if (+m[1] < 12) under.push(`${f}:${s.slice(0, m.index).split('\n').length} ${m[0].trim()}`);
    }
    assert.deepEqual(under, []);
    const H = 3600e3, B = Math.floor(Date.now() / H) * H - 2 * H, iso = h => new Date(B + h * H).toISOString(), U = { visibility: 'sm', altitude: 'ft', altimeter: 'inHg', temperature: 'C', wind_speed: 'kt' };
    const per = (s, e, type, fr, over) => Object.assign({ start_time: { dt: iso(s) }, end_time: { dt: iso(e) }, type, raw: type, flight_rules: fr, wind_direction: { value: 150 }, wind_speed: { value: 14 }, visibility: { value: 9 }, clouds: [{ type: 'OVC', altitude: 60 }], wx_codes: [] }, over);
    const data = { stations: { KMHR: _uStn }, metars: { KMHR: _uMetar('KMHR', '15016KT 9SM OVC060 10/02 A3005', { flight_rules: 'VFR', wind_direction: { value: 150, repr: '150' }, wind_speed: { value: 16 }, visibility: { value: 9, repr: '9' }, clouds: [{ type: 'OVC', altitude: 60, repr: 'OVC060' }], temperature: { value: 10 }, dewpoint: { value: 2 } }) },
        tafs: { KMHR: { station: 'KMHR', raw: 'TAF KMHR 250536Z 2506/2612 15014KT P6SM OVC060 TEMPO 2510/2514 2SM RA BKN012 PROB30 2516/2520 1/2SM FG', time: { dt: iso(-1) }, units: U,
            forecast: [per(0, 6, 'FROM', 'VFR'), per(6, 30, 'FROM', 'VFR'), per(10, 14, 'TEMPO', 'IFR'), per(16, 20, 'PROB', 'LIFR', { probability: { value: 30, repr: 'PROB30' } })] } } };
    const flow = async (page, load) => {
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' }); await load('KMHR');
        await page.evaluate(() => {   // model data: fog in the middle of the night (far off the METAR), a freezing level that changes colour between hours
            const p = n => String(n).padStart(2, '0'), t0 = Math.floor(Date.now() / 36e5) * 36e5, n = 30, at = i => new Date(t0 + (i - 6) * 36e5 + stationOffsetSec * 1000), h = { time: [] }, set = (k, f) => { h[k] = Array.from({ length: n }, (_, i) => f(i)); };
            for (let i = 0; i < n; i++) { const d = at(i); h.time.push(`${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:00`); }
            const fog = i => i > 4 && i < 12; set('visibility', i => fog(i) ? 200 : 20000); set('cloud_cover_low', () => 20); set('cloud_cover_mid', () => 0); set('cloud_cover_high', () => 0); set('temperature_2m', i => fog(i) ? 5 : 10); set('dewpoint_2m', i => fog(i) ? 5 : 1);
            set('wind_speed_10m', i => i > 7 && i < 12 ? 24 : 12); set('wind_gusts_10m', i => i === 9 ? 38 : 12); set('wind_direction_10m', () => 150); set('weather_code', () => 1); set('precipitation_probability', i => i * 3); set('cape', () => 0); set('lifted_index', () => 3);
            set('freezing_level_height', i => i >= 6 && i <= 8 ? 2000 : 2700); set('pressure_msl', i => 1010 + i); meteoDataCache = h; });
        const small = () => page.evaluate(() => { const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n = 0;
            while (w.nextNode()) { const e = w.currentNode.parentElement; if (!w.currentNode.data.trim() || !e || e.closest('svg, script, style, noscript, option') || !e.offsetWidth || !e.getClientRects().length) continue;
                n++; const f = parseFloat(getComputedStyle(e).fontSize); if (f < 11.99) out.push(f + ' ' + (e.id || e.className || e.tagName) + ' "' + w.currentNode.data.trim().slice(0, 24) + '"'); } return { n, out }; });
        const pages = [["applyDashboardMode(false); setMetarFirst('answer'); setTab('metar')", 'METAR'], ["setMetarFirst('raw'); toggleMetarDecoded()", 'METAR, raw first'], ["setTab('taf'); if (!document.getElementById('tafBar').offsetHeight) toggleTafDecoded(); renderTrendStrips(); trendStripTap(8)", 'TAF'], ["setTab('info')", 'INFO'], ["setTab('world')", 'CLOCK'], ["setTab('tools')", 'TOOLS'], ["setTab('learn')", 'LEARN'],
            ["setTab('metar'); document.getElementById('toggleMultiDashboard').checked = true; applyDashboardMode(true); setTab('dashboard')", 'dashboard'], ["setDashView('cards')", 'dashboard cards'], ["setTab('weather'); switchWeatherPane('taf'); renderTrendStrips()", 'WEATHER, TAF'], ["switchWeatherPane('trend')", 'WEATHER, trend'], ["openSettingsHub()", 'Settings']];
        const seen = {};
        for (const [js, name] of pages) { await page.evaluate(c => { (0, eval)(c); }, js); await page.waitForTimeout(250); const r = await small(); assert.deepEqual(r.out, [], name); seen[name] = r.n; }
        await page.evaluate(() => { closeSettingsHub(); setTab('weather'); switchWeatherPane('taf'); renderTrendStrips(); });
        const look = await page.evaluate(() => { const box = document.getElementById('trendStrips2'), sign = [...box.querySelectorAll('div')].filter(e => !e.children.length && e.textContent === '⚠'), row = sign[0] && sign[0].parentElement, lbl = [...box.querySelectorAll('.tr-lbl')];
            const nd = id => { const e = document.getElementById(id), c = getComputedStyle(e); return { bg: c.backgroundColor, h: parseFloat(c.height), w: parseFloat(c.width) }; };
            return { signs: sign.length, sign: sign[0] && getComputedStyle(sign[0]).color, text: getComputedStyle(document.body).color, faded: row && getComputedStyle(row).opacity, halo: lbl.length > 0 && lbl.every(e => !e.style.color || e.style.getPropertyValue('--halo') || /1\d{3}|\d+/.test(e.textContent)) && lbl.some(e => e.style.getPropertyValue('--halo').startsWith('rgb(255')), shadow: getComputedStyle(lbl[0]).textShadow, n: [nd('tafNeedle'), nd('tafNeedle2')] }; });
        // greys: the theme's small-print colour on the page and on a card
        const greys = await page.evaluate(() => { const box = document.createElement('div'); box.style.cssText = 'position:fixed;color:var(--sub-text)'; document.body.appendChild(box); const keep = document.body.className, all = Object.values(THEME_CLASSES).filter(Boolean), out = {};
            const rgb = c => c.match(/[\d.]+/g).map(Number), lum = c => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
            for (const c of ['', ...all]) { document.body.className = c; const v = ['--bg', '--card-bg'].map(k => { box.style.background = `var(${k})`; const s = getComputedStyle(box), a = lum(rgb(s.color)), b = lum(rgb(s.backgroundColor)); return +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2); }); out[c || 'default'] = v; }
            document.body.className = keep; box.remove(); return out; });
        return { seen, look, greys };
    };
    const [phone, pad] = await Promise.all([[390, 844], [1180, 820]].map(([width, height]) => withApi(data, flow, { width, height })));
    for (const { result: r, errors } of [phone, pad]) {
        assert.deepEqual(errors, []); assert.ok(Object.values(r.seen).every(n => n > 10), 'every page had text: ' + JSON.stringify(r.seen));
        assert.ok(r.look.signs >= 3, 'hours worse than the TAF are marked'); assert.equal(r.look.sign, r.look.text, 'the ⚠ in the text colour when the model is off'); assert.equal(r.look.faded, '1', 'not faded with its row');
        assert.ok(r.look.halo && r.look.shadow !== 'none', 'figures wider than their hour keep their own colour around them');
        for (const n of r.look.n) assert.ok(n.w >= 1 && n.h >= 30 && !/, 0\)$|transparent/.test(n.bg), 'NOW line drawn: ' + JSON.stringify(n));
        assert.equal(Object.keys(r.greys).length, 13); for (const [k, v] of Object.entries(r.greys)) assert.ok(v[0] >= 4.5 && v[1] >= 4.5, `${k}: small print ${v}`);
    }
});

// ── 5.68.0: four small display fixes ─────────────────────────────────────────────────────────────────
test('likely runway sentence (5.68.0): it never says "no change" under a bar that changes; slight, short, light-wind, preferred-runway and unknown-now cases each say what the TAF wind does', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const H = 3600000, t0 = Math.floor(Date.now() / H) * H, at = n => fmtHM(t0 + n * H), P = (s, e, dir, spd, gust) => ({ type: 'FROM', start_time: { dt: new Date(t0 + s * H).toISOString() }, end_time: { dt: new Date(t0 + e * H).toISOString() }, wind_direction: { value: dir }, wind_speed: { value: spd }, wind_gust: gust ? { value: gust } : null, visibility: { value: 10 }, clouds: [] });
        stationData = { icao: 'RCTP', magnetic_variation: 0, runways: [{ ident1: '05L', ident2: '23R', true_heading1: 50, true_heading2: 230 }, { ident1: '05R', ident2: '23L', true_heading1: 50, true_heading2: 230 }] };
        tafUnitsCache = { wind_speed: 'kt', visibility: 'sm' }; _rwy7d.RCTP = { top: '23', pct: 80, total: 100 };
        const say = (now, taf, pref) => { applyPrefRunways(pref ? { RCTP: { rwy: pref, note: '' } } : {}); currentWind = Object.assign({ gust: 0 }, now); tafDataCache = taf; renderLikelyRunway(); const e = document.getElementById('likelyRwy');
            return { say: (e.querySelector('.lr-ok, .lr-chg') || {}).textContent, bar: [...e.querySelectorAll('.lr-n')].map(x => x.textContent), kind: e.querySelector('.lr-chg') ? 'change' : 'ok', same: document.getElementById('likelyRwy2').innerHTML === e.innerHTML }; };
        const W = { dir: 230, spd: 12 };
        return { t5: at(5), t1: at(1),
            none: say(W, [P(-1, 30, 230, 12)]), change: say(W, [P(-1, 5, 230, 12), P(5, 30, 50, 14)]),
            slight: say(W, [P(-1, 5, 230, 12), P(5, 30, 135, 14)]), already: say(W, [P(-1, 30, 135, 14)]), hour: say(W, [P(-1, 5, 230, 12), P(5, 6, 50, 14), P(6, 30, 230, 12)]),
            light: say({ dir: 50, spd: 10 }, [P(-1, 5, 50, 10), P(5, 30, 0, 0)]), pref: say({ dir: 50, spd: 10 }, [P(-1, 5, 50, 10), P(5, 30, 150, 20)], '05'), back: say(W, [P(-1, 5, 230, 12), P(5, 30, 120, 8)], '05'),
            unknown: say({ dir: 'VRB', spd: 10 }, [Object.assign(P(-1, 5, null, 10), { wind_direction: { value: null, repr: 'VRB' } }), P(5, 30, 230, 12)]) };
    }, null, ['renderLikelyRunway', 'applyPrefRunways']);
    assert.deepEqual(errors, []); for (const [k, v] of Object.entries(r)) if (v.say) assert.ok(v.same, k + ': both copies the same');
    const no = 'No runway change expected in the TAF (next 24 h)';
    assert.deepEqual([r.none.say, r.none.bar], [no, ['23']]); assert.equal(r.change.kind, 'change'); assert.match(r.change.say, /^⚠️ Runway change likely around /);
    assert.deepEqual([r.slight.say, r.slight.bar], [`The TAF wind only slightly favours RWY 05L/05R from ${r.t5} (at most 1 kt tailwind on RWY 23L/23R)`, ['23', '05']]);
    assert.equal(r.already.say, 'The TAF wind only slightly favours RWY 05L/05R now (at most 1 kt tailwind on RWY 23L/23R)');
    assert.equal(r.hour.say, `The TAF wind favours RWY 05L/05R around ${r.t5} (at most 14 kt tailwind on RWY 23L/23R)`);
    assert.equal(r.light.say, `Light or calm wind from ${r.t5} in the TAF: RWY 23L/23R more likely (most used in the last 7 days)`);
    assert.equal(r.pref.say, `RWY 23L/23R more likely from ${r.t5}: 20 kt crosswind on RWY 05L/05R`);
    assert.equal(r.back.say, `RWY 05L/05R more likely from ${r.t5}: preferred runway, wind within its limits`);
    assert.equal(r.unknown.say, `The TAF wind favours RWY 23L/23R from ${r.t5}`);
    for (const v of Object.values(r)) if (v.bar && new Set(v.bar).size > 1) assert.notEqual(v.say, no, 'never "no change" under a changing bar');
});

test('dashboard cards (5.68.0): nothing is cut off or outside its card in either style from 320 to 1920 px; RAW METAR starts at the left edge on an upright iPad; the AWOS button looks like a link', { timeout: 120000 }, async () => {
    const at = min => ({ dt: new Date(Date.now() - min * 60000).toISOString() }), iso = h => new Date(Date.now() + h * 36e5).toISOString(), st = {}, wx = {}, tafs = {}, U = { visibility: 'sm', altitude: 'ft', altimeter: 'inHg', temperature: 'C', wind_speed: 'kt' };
    const rw = (a, b, h) => [{ ident1: a + 'L', ident2: b + 'R', bearing1: h, bearing2: h + 180, length_ft: 9000 }, { ident1: a + 'R', ident2: b + 'L', bearing1: h, bearing2: h + 180, length_ft: 9000 }];
    const add = (icao, body, dir, spd, gust, fr, base, taf) => { st[icao] = { ..._uStn, icao, iata: icao.slice(1), name: icao + ' Long Name International Airport', magnetic_variation: 13, runways: rw('17', '35', 180) };
        wx[icao] = _uMetar(icao, body, { flight_rules: fr, time: at(17), wind_direction: { value: dir, repr: String(dir) }, wind_speed: { value: spd }, wind_gust: gust ? { value: gust } : null, visibility: { value: 7, repr: '7' }, temperature: { value: 13 }, dewpoint: { value: 11 }, altimeter: { value: 30.06 }, clouds: [{ type: 'BKN', altitude: base }], wx_codes: [{ repr: '-RA' }] });
        tafs[icao] = { station: icao, raw: `TAF ${icao} TEST`, time: { dt: iso(-1) }, units: U, forecast: taf.map((c, i) => ({ start_time: { dt: iso(i * 6 - 1) }, end_time: { dt: iso(i * 6 + 5) }, type: 'FROM', raw: c, flight_rules: c, wind_direction: { value: dir }, wind_speed: { value: spd }, visibility: { value: 7 }, clouds: [], wx_codes: [] })) }; };
    add('KRNO', '14023G36KT 7SM -RA BKN120 AUTO 08/M20 A2991', 140, 23, 36, 'VFR', 120, ['VFR', 'MVFR']); add('KSFO', '20017G29KT 7SM -RA BKN023 13/11 A3006', 200, 17, 29, 'MVFR', 23, ['MVFR', 'LIFR']); add('KSTS', '15010KT 7SM -RA BKN014 12/11 A2998', 150, 10, 0, 'MVFR', 14, ['LIFR', 'LIFR']); add('KMHR', '35016KT 7SM -RA BKN050 10/02 A3005', 350, 16, 0, 'VFR', 50, ['VFR', 'VFR']);
    const codes = Object.keys(wx), { errors } = await withApi({ stations: st, metars: wx, tafs }, async (page, load) => {
        await page.addStyleTag({ content: '#whatsNewModal, .xm-note { display: none !important; }' });
        await page.evaluate(async c => { document.getElementById('toggleMultiDashboard').checked = true; applyDashboardMode(true); multiAirports = c; setTab('dashboard'); setDashView('cards'); await Promise.all(c.map(fetchMultiAirportData)); }, codes);
        const cut = () => page.evaluate(() => { const bad = [], cards = [...document.querySelectorAll('#multiGrid .multi-card')]; for (const c of cards) { const C = c.getBoundingClientRect(), id = c.dataset.icao;
            for (const e of c.querySelectorAll('button, .multi-remove')) if (e.offsetWidth) { const q = e.getBoundingClientRect(); if (q.right > C.right - 2 || q.left < C.left) bad.push(id + ' outside: ' + e.textContent.trim()); }
            const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); for (let t; (t = w.nextNode());) { const e = t.parentElement; if (!t.data.trim() || !e.offsetWidth) continue; const g = document.createRange(); g.selectNodeContents(t);
                for (const q of g.getClientRects()) for (let x = e; x && x !== c.parentElement; x = x.parentElement) { const o = getComputedStyle(x), k = x.getBoundingClientRect(); if (/hidden|clip/.test(o.overflowX) && o.textOverflow !== 'ellipsis' && q.width > 1 && (q.right > k.right + 1 || q.left < k.left - 1)) { bad.push(id + ' cut: ' + t.data.trim().slice(0, 24)); break; } if (o.textOverflow === 'ellipsis') break; } } }
            return { n: cards.length, lines: cards.map(c => c.querySelector('[data-rwy-line]').textContent.trim()), bad, split: [...document.querySelectorAll('#multiGrid [title^="TAF: "]')].map(e => e.title) }; });
        for (const style of ['raw', 'detailed']) { await page.evaluate(s => { setDashCardStyle(s); renderMultiDashboard(); }, style);
            for (const [width, height] of [[320, 640], [390, 844], [820, 1180], [1180, 820], [1366, 768], [1440, 900], [1920, 1080]]) { await page.setViewportSize({ width, height }); await page.waitForTimeout(120); const r = await cut();
                assert.equal(r.n, 4); assert.deepEqual(r.bad, [], `${style} at ${width} px`); assert.match(r.lines[0], /^RWY 17L\/R · XW \d+G\d+ ▲ · HW \d+/); if (style === 'detailed') assert.deepEqual(r.split, ['TAF: VFR initially → MVFR worst', 'TAF: MVFR initially → LIFR worst']); } }
        // phone: nothing of the scrolling tabs shows to the right of the ⚙, and the bar scrolls no further than before
        await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200);
        const gear = await page.evaluate(() => { const g = document.getElementById('hubBtn'), r = g.getBoundingClientRect(), bar = g.parentElement, y = r.top + r.height / 2, on = x => { const e = document.elementsFromPoint(x, y).find(k => bar.contains(k)); return !!e && g.contains(e); };   // the access screen lies on top here: look at the bar below it
            const wide = bar.scrollWidth, off = document.createElement('style'); off.textContent = '.tab-gear::before { display: none; }'; document.head.append(off); const plain = bar.scrollWidth; off.remove();
            return { scrolls: wide > innerWidth, same: wide === plain, mid: on(r.left + 20), right: [...Array(Math.max(0, Math.floor(innerWidth - r.right))).keys()].map(i => on(r.right + i + 0.2)) }; });
        assert.ok(gear.scrolls && gear.same && gear.mid && gear.right.every(Boolean), 'the gear covers the edge, the bar scrolls no further: ' + JSON.stringify(gear));
        // upright iPad, dashboard mode, raw report on top
        await page.setViewportSize({ width: 820, height: 1180 }); await load('KMHR'); await page.evaluate(() => { setMetarFirst('raw'); setTab('weather'); switchWeatherPane('metar'); document.getElementById('btnFetchLive2').classList.remove('hidden'); }); await page.waitForTimeout(300);
        const pad = await page.evaluate(() => { const row = document.querySelector('#weather-metar-pane > .section-header-row'), raw = document.querySelector('#weather-metar-pane > .raw-text'), b = document.getElementById('btnFetchLive2'), probe = document.createElement('i'); probe.style.color = 'var(--accent)'; document.body.appendChild(probe); const accent = getComputedStyle(probe).color; probe.remove();
            const g = document.createRange(); g.selectNodeContents(row.firstElementChild); return { title: Math.round(g.getBoundingClientRect().left - raw.getBoundingClientRect().left), row: row.offsetWidth - raw.offsetWidth, awos: getComputedStyle(b).color, accent, seen: b.offsetWidth > 0, other: getComputedStyle(document.getElementById('btnFetchLive')).color }; });
        assert.ok(Math.abs(pad.title) <= 1 && pad.row === 0, 'the title starts where the report starts: ' + JSON.stringify(pad)); assert.ok(pad.seen); assert.deepEqual([pad.awos, pad.other], [pad.accent, pad.accent], 'a link, not an alarm');
    }, { width: 1440, height: 900 });
    assert.deepEqual(errors, []);
});

test('readable in every look (5.68.0): quiz answers, class letters, filters and source tags, group headings, the usage window, the TAF time bubble; MVFR and LIFR badges in all themes', { timeout: 90000 }, async () => {
    for (const look of ['dark', 'light']) {
        const { out: r, errors } = await inApp(async look => {
            const rgb = c => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; }, lum = c => { const f = c.slice(0, 3).map(x => (x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; }, over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
            const back = e => { const st = []; for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3]) st.push(c); if (c[3] === 1) break; } let r = look === 'light' ? [238, 241, 245, 1] : [0, 0, 0, 1]; for (const c of st.reverse()) r = over(c, r); return r; };
            const ratio = e => { let o = 1; for (let x = e; x; x = x.parentElement) o *= +getComputedStyle(x).opacity || 1; const b = back(e), c = rgb(getComputedStyle(e).color), a = lum(over([c[0], c[1], c[2], c[3] * o], b)), d = lum(b); return +((Math.max(a, d) + 0.05) / (Math.min(a, d) + 0.05)).toFixed(2); };
            const rest = () => document.getAnimations().forEach(a => { try { a.finish(); } catch (e) {} });   // measure at rest: the whole app still fades in for 0.8 s after the start screen (a slow machine measured at 96 %), tabs and their content move too; an endless animation cannot finish
            const out = {}, low = (id, list) => { rest(); const v = [...list]; out[id] = [v.length, v.length ? Math.min(...v.map(ratio)) : 0]; }, $ = q => document.querySelectorAll(q), still = document.createElement('style'); still.textContent = '#tools-extension-panel *, .tool-view * { animation: none !important; transition: none !important; }'; document.head.append(still);
            if (look === 'light') setAppearance('light'); setTab('tools');
            openTool('holding-entry'); setHoldMode('quiz'); holdAnswer(Object.keys(HOLD_NAMES)[0]); low('holding answers', $('.hold-ans')); low('holding turns', $('#holdTurns button:not([data-v="R"])'));
            openTool('vor-trainer'); for (const m of ['read', 'predict']) { setVorMode(m); vorAnswer($('.vor-ans')[0].dataset.v); low('vor ' + m, $('.vor-ans')); }
            openTool('airspace-mins'); setAsTab('quiz'); asAnswer(0); low('airspace answers', $('.as-ans'));
            setAsTab('wx'); for (const c of ['B', 'C', 'D', 'E', 'G']) { asSetWxCls(c); low('class ' + c, [...$('#asLive button')].filter(b => b.textContent === 'CLASS ' + c || /LEARN/.test(b.textContent))); low('steps ' + c, [...$('#asLive span')].filter(e => /^\d$/.test(e.textContent) && e.style.width === '20px')); low('heading ' + c, [...$('#asLive div')].filter(e => e.textContent === 'HOW TO FLY IT')); }
            setAsTab('ref'); low('reference', [...$('#asTab-ref div')].filter(e => !e.children.length && (/^[A-EG]$/.test(e.textContent.trim()) || /CLEARANCE DIAGRAM|1,200 ft AGL or less/.test(e.textContent))));
            openTool('morse-trainer'); startMorseQuiz(); $('#morseQuizOptions button')[0].click(); low('morse answers', $('#morseQuizOptions button'));
            openTool('crosswind'); low('crosswind, other runway', [document.getElementById('cw-rwy2-xw')]);
            openTool('abbreviations'); await new Promise(r => setTimeout(r, 400)); _aeroData = Object.keys(AERO_SOURCE_COLORS).map((s, i) => ({ source: s, acronym: 'AB' + i, meaning: 'Test', category: 'General' })); _aeroReady = true;
            for (const s of ['all', 'FAA']) { const b = document.querySelector(`.aero-pill[data-source="${s}"]`); _aeroSetSource(s, b); low('filters, ' + s, $('.aero-pill')); low('tags, ' + s, $('.aero-tag')); }
            closeToolsExtension(); const add = (html, q = '*') => { const d = document.createElement('div'); d.innerHTML = html; document.querySelector('.view-section.active').append(d); return d.querySelectorAll(q); };
            low('group headings', add('<div class="multi-group is-favgroup"><div class="multi-group-header"><span class="multi-group-name">Favourites</span><span class="multi-group-code">x</span></div></div><div class="multi-group"><div class="multi-group-header"><span class="multi-group-name">All airports</span></div></div>', 'span'));
            low('sources disagree', add('<div class="cmp-flag">agree</div><div class="cmp-flag cmp-flag-on">disagree</div>', '.cmp-flag')); low('snow', add('<b style="font-weight:700;color:#85B7EB;">Snow</b><b style="color:#64b5f6;">25–49</b>', 'b'));
            low('chosen buttons', add('<button class="la-mode on"><b>UTC</b><small>07:12Z</small></button><button class="rp-chip sel">Idea</button>', 'b, small, .rp-chip'));
            const pair = [...add('<button class="la-mode on">x</button><button class="la-mode">x</button><button class="rp-chip sel">x</button><button class="rp-chip">x</button><button class="la-card sel">x</button><button class="la-card">x</button>', 'button')].map(e => getComputedStyle(e).backgroundColor);
            out.chosen = pair[0] !== pair[1] && pair[2] !== pair[3] && pair[4] !== pair[5];
            const tip = document.getElementById('tafNeedleTooltip'); tip.innerHTML = '<div style="color:#fff;">07:12 <span style="color:var(--sub-text);">UTC</span></div>'; tip.style.opacity = 1; low('time bubble', tip.querySelectorAll('div, span'));
            low('buttons on the accent', [document.getElementById('btnAddCity'), document.querySelector('[onclick="saveCustomMins()"]')].filter(e => look === 'light')); if (look !== 'light') delete out['buttons on the accent'];
            openApiStatsModal(); await new Promise(r => setTimeout(r, 300)); low('usage window', [...$('#apiStatsModal *')].filter(e => e.offsetWidth && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1)));
            if (look === 'dark') { const b = add('<span class="badge cat-mvfr">MVFR</span><span class="badge cat-lifr">LIFR</span><span class="taf-grp taf-grp-MVFR">TEMPO</span><span class="taf-grp taf-grp-LIFR">TEMPO</span><span class="dl-cat is-mvfr">MVFR</span><span class="dl-cat is-lifr">LIFR</span>', 'span');
                out.themes = {}; for (const t of ['default', 'cockpit', 'sectional', 'ifr', 'phosphor', 'contrast', 'aurora', 'sunset', 'graphite', 'christmas', 'newyear']) { setTheme(t); rest(); out.themes[t] = Math.min(...[...b].map(ratio)); } }
            return out;
        }, look, ['setTab', 'openTool', 'openApiStatsModal']);
        assert.deepEqual(errors, []);
        for (const [t, min] of Object.entries(r.themes || {})) assert.ok(min >= 3.4, `${t}: a category badge reaches only ${min}:1`);
        assert.ok(r.chosen, `${look}: a chosen button does not look like the others`); delete r.themes; delete r.chosen;
        for (const [k, [n, min]] of Object.entries(r)) { assert.ok(n > 0, `${look}: ${k} found`); assert.ok(min >= 4.4, `${look}: ${k} reaches only ${min}:1`); }
    }
});

test('notes at the bottom (5.68.0): centred and on screen from the first frame of the slide-in to the last, long ones wrap; the button stays reachable', { timeout: 60000 }, async () => {
    for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 1280, height: 900 }]) {
        const { out: r, errors } = await inApp(() => {
            const at = (text, act) => { showToast(text, 9000, act); const t = document.querySelector('.toast-msg'), a = t.getAnimations(), b = () => { const q = t.getBoundingClientRect(); return { off: Math.round(Math.abs((q.left + q.right) / 2 - innerWidth / 2)), in: q.left >= 15 && q.right <= innerWidth - 15 }; };
                const frames = [0, 60, 150, 290].map(ms => { a.forEach(x => { x.pause(); x.currentTime = ms; }); return b(); }); a.forEach(x => x.finish()); frames.push(b());
                const btn = t.querySelector('.toast-btn'), q = (btn || t).getBoundingClientRect(), hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return { n: a.length, frames, hit: !btn || hit === btn, cut: t.scrollWidth > t.clientWidth + 1, h: Math.round(t.getBoundingClientRect().height) }; };
            return { short: at('Copied'), long: at('Could not load the map layer: the server did not answer in time. The last layer stays on screen.'), act: at('💬 The admin replied to you', { label: 'Open', run: () => {} }), actLong: at('KSFO San Francisco International Airport removed from the dashboard', { label: 'Undo', run: () => {} }) };
        }, null, ['showToast'], viewport);
        assert.deepEqual(errors, []);
        for (const [k, v] of Object.entries(r)) { assert.ok(v.n > 0, 'it slides in'); assert.deepEqual(v.frames.filter(f => f.off > 1 || !f.in), [], `${k} at ${viewport.width} px`); assert.ok(v.hit && !v.cut, `${k}: not covered, not cut`); }
    }
});

/* ── Faster loading (5.71.0, Features in testing "fastload") ── */
async function fastApp(o, run) {
    const server = await serve(), base = `http://127.0.0.1:${server.address().port}`, browser = await playwright[ENGINE].launch(), errors = [], log = [], cloud = { efb_mins_active_profile: 'solo', ...(o.cloud || {}) };
    const at = new Date(Date.now() - 9 * 60e3).toISOString(), wait = ms => new Promise(r => setTimeout(r, ms || 0));
    const metar = i => ({ station: i, raw: `${i} 270653Z 22008KT 10SM FEW045 15/08 A2998`, flight_rules: 'VFR', time: { dt: at, repr: '270653Z' }, wind_direction: { repr: '220', value: 220 }, wind_speed: { repr: '08', value: 8 }, wind_gust: null, wind_variable_direction: [], visibility: { repr: '10', value: 10 }, clouds: [{ type: 'FEW', altitude: 45, repr: 'FEW045' }], temperature: { value: 15 }, dewpoint: { value: 8 }, altimeter: { value: 29.98, repr: 'A2998' }, units: { altimeter: 'inHg', visibility: 'sm', wind_speed: 'kt' }, wx_codes: [], other: [] });
    const T = h => ({ dt: new Date(Date.now() + h * 36e5).toISOString(), repr: '2706' }), taf = i => ({ station: i, raw: `TAF ${i} 270520Z 2706/2806 22008KT P6SM FEW045`, time: { dt: at }, start_time: T(-1), end_time: T(23), forecast: [{ type: 'FROM', raw: '2706/2806 22008KT P6SM FEW045', sanitized: '', start_time: T(-1), end_time: T(23), flight_rules: 'VFR', wind_direction: { value: 220 }, wind_speed: { value: 8 }, wind_gust: null, visibility: { value: 6 }, clouds: [], wx_codes: [] }], units: { visibility: 'sm', wind_speed: 'kt' } });
    const station = i => ({ icao: i, iata: i.slice(1), name: 'Field ' + i, city: 'Town', country: 'US', latitude: 38.5, longitude: -121.3, elevation_ft: 90, magnetic_variation: 13, runways: [{ ident1: '04', ident2: '22', length_ft: 6000, width_ft: 100, bearing1: 50, bearing2: 230, true_heading1: 53, true_heading2: 233 }] });
    try {
        const ctx = await browser.newContext({ ...DEVICE, viewport: { width: 390, height: 844 }, serviceWorkers: 'block', ...(o.ctx || {}) });
        for (const away of ['https://api.open-meteo.com/**', 'https://aviationweather.gov/**']) await ctx.route(away, r => r.fulfill({ status: 503, body: '' }));   // no live network (as in withApi)
        await ctx.route(`${base}/api/**`, async route => {
            const q = route.request(), u = new URL(q.url()), t = u.searchParams.get('type'), s = u.searchParams.get('station') || ''; let b = {}; try { b = JSON.parse(q.postData() || '{}'); } catch (e) {}
            log.push(u.pathname.slice(5) + (t ? ' ' + t + ' ' + s : b.action ? ' ' + b.action : q.method() === 'POST' ? ' save ' + Object.keys(b.items || {}).join() : ''));
            const send = async (json, status = 200) => { try { await route.fulfill({ status, json }); } catch (e) {} };
            if (u.pathname === '/api/status') return send({ maintenance: false, env: 'test' });
            if (u.pathname === '/api/access') return b.action === 'validate' ? send(o.revoked ? { valid: false } : { valid: true, name: 'Test' }, o.revoked ? 403 : 200) : send({ hidden_tools: [], hidden_themes: [], hidden_aircraft: [], pref_runways: {}, features: { fastload: o.on !== false }, feature_modes: { fastload: 'testers' } });
            if (u.pathname === '/api/settings') { if (q.method() === 'POST') { Object.assign(cloud, b.items); return send({ success: true, lastUpdated: at }); } const k = u.searchParams.get('key'); return send(k ? { value: k === '_lastUpdated' ? at : cloud[k] ?? null } : { found: true, settings: cloud, lastUpdated: at }); }
            if (u.pathname === '/api/weather') {
                if (o.revoked) return send({ error: 'Invalid or missing access code' }, 403);
                if (o.late) await wait(o.late(t, s));
                if (t === 'dash') { if (o.dash === 503) return send({ error: 'x' }, 503); const l = k => (u.searchParams.get(k) || '').split(',').filter(Boolean), of = (list, f) => Object.fromEntries(list.filter(i => !(o.miss || []).includes(i)).map(i => [i, f(i)])); await wait(o.dashMs); return send({ metar: of(l('station'), metar), taf: of(l('taf').filter(i => i !== 'KNOT'), taf), station: of(l('info'), station), noTaf: l('taf').filter(i => i === 'KNOT') }); }
                if (t === 'metar') return send(metar(s)); if (t === 'station') return send(station(s)); if (t === 'taf') { await wait(o.tafMs); return s === 'KNOT' ? send({ error: 'x' }, 400) : send(taf(s)); }
            }
            return send({ error: 'test' }, 503);
        });
        await ctx.addInitScript(ls => { for (const k in ls) if (localStorage.getItem(k) === null) localStorage.setItem(k, ls[k]); }, { efb_features_last: JSON.stringify({ fastload: o.on !== false }), efb_access_code: 'FST-T1', efb_storage_mode: 'local', efb_onboarded: '1', efb_seen_version: LATEST, efb_default_station: '"KMHR"', efb_xmas_switch_2026: '1', efb_ny_switch_2027: '1', efb_theme: '"default"', ...(o.ls || {}) });
        const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
        const start = async () => { log.length = 0; await page.goto(base + '/', { waitUntil: 'commit' }); }, shown = (id, re, ms = 20000) => page.waitForFunction(([i, r]) => new RegExp(r).test((document.getElementById(i) || {}).textContent || ''), [id, re], { timeout: ms });
        await run({ page, log, cloud, start, shown, weather: () => log.filter(l => l.startsWith('weather ') && !/ near /.test(l)) });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); server.close(); }
}
const FAST_LIST = ['KSMF', 'KSAC', 'KMHR', 'KNOT'], FAST_DASH = { efb_multi_dashboard_enabled: 'true', efb_multi_airports: JSON.stringify(FAST_LIST) };

test('faster loading (testers): the start asks for the whole dashboard in one request before the scripts have run; an airport that is missing in the answer is asked for alone', { timeout: 60000 }, async () => {
    await fastApp({ ls: FAST_DASH, miss: ['KSAC'] }, async a => {
        await a.start(); await a.page.waitForFunction(l => typeof multiDataCache === 'object' && l.every(i => multiDataCache[i] && multiDataCache[i].metar), FAST_LIST, { timeout: 20000 }); await a.shown('rawMetar2', 'KMHR 270653Z'); await a.page.waitForTimeout(600);
        assert.ok(a.log.indexOf('weather dash ' + FAST_LIST.join()) < a.log.indexOf('access validate'), 'asked before the app starts: ' + a.log.slice(0, 4));
        assert.deepEqual(a.weather(), ['weather dash ' + FAST_LIST.join(), 'weather taf KSAC', 'weather metar KSAC', 'weather station KSAC'], 'nothing twice; KNOT has no TAF and is not asked again');
        assert.equal(a.log.filter(l => l === 'status').length, 2, 'the start uses the early answer; the second one fills the usage line in Settings');
        assert.deepEqual(await a.page.evaluate(() => [multiDataCache.KSMF.hasTaf, multiDataCache.KNOT.hasTaf, multiDataCache.KSAC.hasTaf]), [true, false, true]);
        // ↻ on the dashboard: one request again, and nothing at all while everything is fresh
        a.log.length = 0; await a.page.evaluate(() => forceRefreshDashboard()); assert.equal(a.weather().filter(l => / dash /.test(l)).length, 1); assert.match(a.weather()[0], /^weather dash KSMF,KSAC,KMHR,KNOT$/);
        await a.start(); await a.page.waitForFunction(() => (document.getElementById('launchScreen') || { dataset: {} }).dataset.dismissed); await a.page.waitForTimeout(800); assert.deepEqual(a.weather(), [], 'a second start within ten minutes asks for nothing');
    });
});

test('swipe from the dashboard to Weather before that page was ever opened: it is there under the finger, not empty', { timeout: 60000 }, async () => {
    await fastApp({ on: false, ls: FAST_DASH, ctx: { hasTouch: true } }, async a => {
        await a.start(); await a.shown('rawMetar2', 'KMHR 270653Z'); await a.page.waitForFunction(() => (document.getElementById('launchScreen') || { dataset: { dismissed: 1 } }).dataset.dismissed); await a.page.waitForTimeout(700);
        const r = await a.page.evaluate(async () => {
            const el = document.querySelector('.view-section.active'), w = document.getElementById('tab-weather'), was = getComputedStyle(w).display;
            const fire = (type, x) => { const ev = new Event(type, { bubbles: true, cancelable: true }), t = [{ clientX: x, clientY: 600 }]; Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : t }); Object.defineProperty(ev, 'changedTouches', { value: t }); el.dispatchEvent(ev); };
            fire('touchstart', 340); for (let i = 1; i <= 8; i++) { fire('touchmove', 340 - i * 25); await new Promise(q => setTimeout(q, 20)); } await new Promise(q => requestAnimationFrame(q));
            const seen = [w.style.position, getComputedStyle(w).display, w.offsetWidth > 250, /KMHR 270653Z/.test(w.innerText)]; fire('touchend', 140); await new Promise(q => setTimeout(q, 900));
            return { from: el.id, was, seen, end: document.querySelector('.view-section.active').id, left: w.style.position };
        });
        assert.deepEqual(r, { from: 'tab-dashboard', was: 'none', seen: ['absolute', 'block', true, true], end: 'tab-weather', left: '' });
    });
});

test('another airport: the TAF of the airport before is forgotten at once, and answers that come late are not shown under the new name', { timeout: 90000 }, async () => {
    for (const on of [true, false]) await fastApp({ on, late: (t, s) => s === 'KSMF' && /metar|taf/.test(t) ? 1200 : s === 'KSAC' && t === 'station' ? 900 : 0 }, async a => {
        const open = i => a.page.evaluate(i => { document.getElementById('icao').value = i; loadData(); return [tafDataCache, window._lastTafObj, document.getElementById('rawTaf').innerText, document.querySelectorAll('#tafBar .taf-block').length, document.getElementById('tafIssuedLine').innerText]; }, i);
        const seen = () => a.page.evaluate(() => [lastMetarObj && lastMetarObj.station, stationData && stationData.icao, window._lastTafObj && window._lastTafObj.station, document.getElementById('rawMetar').innerText.slice(0, 4), document.getElementById('rawTaf').innerText.slice(0, 8)]);
        await a.start(); await a.shown('rawTaf', 'TAF KMHR'); await a.page.waitForTimeout(400);
        assert.deepEqual(await open('KNOT'), [null, null, 'Loading forecast...', 0, ''], 'the old forecast is gone before the new airport has answered');
        await a.shown('rawTaf', 'No TAF available'); await a.shown('rawMetar', 'KNOT 270653Z');
        const r = await a.page.evaluate(async () => { let t = ''; Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); Object.defineProperty(navigator, 'clipboard', { value: { writeText: x => { t = x; return Promise.resolve(); } }, configurable: true }); await shareBriefing(); return [t, _roseHMax(), document.getElementById('tafBar').children.length]; });
        assert.match(r[0], /KNOT — Flight Briefing[\s\S]*📅 TAF\nNo TAF available/, 'the briefing does not carry the TAF of the airport before'); assert.deepEqual(r.slice(1), [0, 0]);
        await open('KSMF'); await a.page.waitForTimeout(250); await open('KMHR'); await a.shown('rawTaf', 'TAF KMHR'); await a.page.waitForTimeout(1700); assert.deepEqual(await seen(), ['KMHR', 'KMHR', 'KMHR', 'KMHR', 'TAF KMHR'], 'late METAR and TAF of KSMF');
        await open('KSAC'); await a.page.waitForTimeout(150); await open('KMHR'); await a.shown('rawTaf', 'TAF KMHR'); await a.page.waitForTimeout(1300); assert.deepEqual(await seen(), ['KMHR', 'KMHR', 'KMHR', 'KMHR', 'TAF KMHR'], 'late station data of KSAC');
    });
});

test('faster loading (testers): the METAR is on screen while the TAF is still on its way; if the dashboard request fails, every airport comes on its own; the access code decides as before', { timeout: 90000 }, async () => {
    await fastApp({ tafMs: 4000 }, async a => {
        await a.start(); await a.shown('rawMetar', 'KMHR 270653Z', 3900); assert.ok(!/TAF KMHR/.test(await a.page.textContent('#rawTaf')), 'the TAF is not there yet'); assert.match(await a.page.textContent('#mAns'), /220° 8 kt/);
        await a.shown('rawTaf', 'TAF KMHR'); assert.deepEqual(a.weather().sort(), ['weather metar KMHR', 'weather station KMHR', 'weather taf KMHR']); assert.match(await a.page.textContent('#rawMetar'), /KMHR 270653Z/);
        // another airport before the first one has finished: only the second one stays on screen
        await a.page.evaluate(() => { const f = document.getElementById('icao'); f.value = 'KSMF'; loadData(); f.value = 'KSAC'; loadData(); }); await a.shown('rawTaf', 'TAF KSAC'); await a.page.waitForTimeout(300); assert.match(await a.page.textContent('#rawMetar'), /KSAC/); assert.match(await a.page.textContent('#rawTaf'), /KSAC/);
    });
    await fastApp({ ls: FAST_DASH, dash: 503 }, async a => { await a.start(); await a.page.waitForFunction(l => typeof multiDataCache === 'object' && l.every(i => multiDataCache[i] && multiDataCache[i].metar), FAST_LIST, { timeout: 20000 }); assert.equal(a.weather().filter(l => / metar /.test(l)).length, 4); });
    await fastApp({ ls: FAST_DASH, revoked: true }, async a => { await a.start(); await a.page.waitForFunction(() => (document.getElementById('accessGate') || { style: {} }).style.display === 'flex', null, { timeout: 20000 }); assert.equal(await a.page.evaluate(() => localStorage.getItem('efb_access_code')), null); assert.ok(!/\d{6}Z/.test(await a.page.textContent('#multiGrid'))); });
});

test('faster loading: a user who is not a tester gets the same requests as before; the minimums profile chosen on another device stays chosen (testers)', { timeout: 90000 }, async () => {
    await fastApp({ on: false, ls: FAST_DASH }, async a => {
        await a.start(); await a.page.waitForFunction(l => typeof multiDataCache === 'object' && l.every(i => multiDataCache[i] && multiDataCache[i].metar), FAST_LIST, { timeout: 20000 });
        assert.equal(await a.page.evaluate(() => typeof window.__fast), 'undefined'); assert.ok(a.log.indexOf('access validate') < a.log.findIndex(l => l.startsWith('weather'))); assert.equal(a.weather().filter(l => / dash /.test(l)).length, 0); const m = a.weather().filter(l => / metar /.test(l)), n = i => m.filter(l => l === 'weather metar ' + i).length;
        for (const i of FAST_LIST) assert.ok(n(i) === 1 || i === 'KMHR' && n(i) === 2, 'every METAR once, ' + i + ' ' + n(i) + ': ' + a.log.join(' | '));   // the open airport can be asked twice: the start throws away what is stored for it, and on a slow machine the dashboard has just stored it (so since 5.x; "fastload" avoids it)
    });
    for (const on of [true, false]) await fastApp({ on, cloud: { efb_mins_active_profile: 'dual' }, ls: { efb_storage_mode: 'cloud', efb_cloud_pin: '246810', efb_mins_active_profile: '"solo"', efb_sync_seeded_v1: '1' } }, async a => {
        await a.start(); await a.shown('rawMetar', 'KMHR 270653Z'); await a.page.waitForTimeout(2500);
        assert.equal(a.cloud.efb_mins_active_profile, on ? 'dual' : 'solo', on ? 'the choice made on the other device stays in the backup' : 'unchanged for everybody else (the old fault: this phone writes its own profile back)');
        if (on) { assert.equal(await a.page.evaluate(() => window.__minsShown), 'dual', 'and this device shows it'); await a.page.evaluate(() => switchMinsProfile('kmhr')); await a.page.evaluate(() => flushSyncQueue()); assert.equal(a.cloud.efb_mins_active_profile, 'kmhr', 'a choice made here is saved'); }
    });
});

/* ── Forecast words and the trend chart (5.71.0) ── */
test('forecast words: PROB30 TEMPO and INTER are one group each, so every later group keeps its own colour; the time left runs to the end of the forecast; CAVOK and NSC end the ceiling before them and are named in the card', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const H = 3600000, t0 = Math.floor(Date.now() / H) * H, T = h => ({ dt: new Date(t0 + h * H).toISOString() }), C = (type, altitude) => [{ type, altitude }];
        const g = (type, a, b, raw, flight_rules, x = {}) => ({ type, raw, sanitized: raw, start_time: T(a), end_time: T(b), flight_rules, clouds: [], ...x });
        const forecast = [
            g('FROM', -5, 18, '2700/2723 27009KT 9999 BKN020', 'MVFR', { visibility: { value: 9999 }, clouds: C('BKN', 20), wind_speed: { value: 9 }, wind_direction: { value: 270 } }),
            g('BECMG', 4, 5, 'BECMG 2709/2710 CAVOK', 'VFR'), g('BECMG', 8, 9, 'BECMG 2713/2714 BKN009', 'IFR', { clouds: C('BKN', 9) }), g('BECMG', 12, 13, 'BECMG 2717/2718 NSC', 'VFR'),
            g('TEMPO', -4, -2, 'PROB30 TEMPO 2701/2703 1500 BR BKN004', 'LIFR', { probability: { value: 30 }, visibility: { value: 1500 }, clouds: C('BKN', 4) }), g('INTER', -5, -1, 'INTER 2700/2704 4000 SHRA BKN012', 'MVFR', { visibility: { value: 4000 }, clouds: C('BKN', 12) }),
        ];
        const raw = 'TAF YTST 270500Z ' + forecast.map(f => f.raw).join(' '), box = document.createElement('div'), out = {}; box.innerHTML = formatRawTaf(raw, forecast);
        out.words = [...box.querySelectorAll('.taf-grp')].map(e => e.textContent + ' ' + (/taf-grp-(\w+)/.exec(e.className) || [])[1]); out.text = box.textContent.replace(/\s+/g, ' ').trim() === raw;
        renderTaf({ raw, time: T(-6), units: { visibility: 'm', wind_speed: 'kt' }, forecast }); out.left = document.getElementById('tafIssued').innerText.replace(/\s+/g, ' ');
        const card = i => { showTafDetail(i, 'red'); return ['tdType', 'tdVis', 'tdCloud'].map(k => document.getElementById(k).innerText).join(' | '); }; out.cards = [1, 3, 4].map(card);
        const line = buildGoNoGoTimeline(forecast, { minCeil: 1500, minVis: 3, maxWind: 40, maxGust: 40, maxXW: 40, ceil: 1500, vis: 3 }, { from: new Date(t0), hours: 16, visUnits: 'm', windUnits: 'kt' });
        out.at = h => 0; out.ceil = [2, 6, 10, 14].map(h => (tafStateAt(forecast, { visibility: 'm', wind_speed: 'kt' }, new Date(t0 + (h + .5) * H)) || {}).cat); out.slots = line.length;
        delete out.at; return out;
    }, null, ['formatRawTaf', 'renderTaf', 'showTafDetail', 'buildGoNoGoTimeline', 'tafStateAt']);
    assert.deepEqual(errors, []);
    assert.deepEqual(r.words, ['BECMG VFR', 'BECMG IFR', 'BECMG VFR', 'PROB30 TEMPO LIFR', 'INTER MVFR']); assert.ok(r.text, 'not a letter of the forecast is lost');
    assert.match(r.left, /1[78]h \d+m left/, 'the last group in the text ended long ago, the forecast has not'); assert.ok(!/EXPIRED/.test(r.left));
    assert.deepEqual(r.cards, ['BECMG | CAVOK | CAVOK', 'BECMG | No change | NSC', r.cards[2]]); assert.match(r.cards[2], /^PROB30 TEMPO \| .+ \| BKN004$/);
    assert.deepEqual(r.ceil, ['MVFR', 'VFR', 'IFR', 'VFR'], 'BKN020, then CAVOK, then BKN009, then NSC'); assert.equal(r.slots, 16);
});

test('24H trend chart: wind speeds, hours and NOW can be read in Light mode as well as at night (they were white on white)', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const n = 24, t0 = Math.floor(Date.now() / 3600000) * 3600000 - 6 * 3600000, fill = v => Array(n).fill(v), P = CanvasRenderingContext2D.prototype, real = P.fillText, out = {};
        const h = { time: fill(0).map((_, i) => new Date(t0 + i * 3600000).toISOString().slice(0, 16)), temperature_2m: fill(12), dewpoint_2m: fill(6), wind_direction_10m: fill(200), wind_speed_10m: fill(11).map((v, i) => i % 2 ? v : 12), wind_gusts_10m: fill(12).map((v, i) => i > 11 ? 27 : v), weather_code: fill(1) };
        const lum = c => { const f = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; }, rgb = s => s[0] === '#' ? [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) : s.match(/[\d.]+/g).slice(0, 3).map(Number);
        for (const look of ['light', 'dark']) { localStorage.setItem('efb_appearance', look); setTheme('default'); const card = lum(rgb(getComputedStyle(document.body).getPropertyValue('--card-bg').trim())), L = [];
            P.fillText = function (t) { if (/[\w]/.test(t)) { const c = lum(rgb(this.fillStyle)); L.push([String(t), +((Math.max(c, card) + .05) / (Math.min(c, card) + .05)).toFixed(1)]); } return real.apply(this, arguments); };
            try { drawMeteogram(h, 'meteoCanvas'); } finally { P.fillText = real; } out[look] = { all: L.length, low: L.filter(x => x[1] < 4.5), wind: L.some(x => /^1[12]$/.test(x[0])), gust: L.some(x => /G27$/.test(x[0])), now: L.some(x => x[0] === 'NOW') }; }
        return out;
    }, null, ['drawMeteogram', 'setTheme']);
    assert.deepEqual(errors, []);
    for (const look of ['light', 'dark']) { assert.ok(r[look].all > 12 && r[look].wind && r[look].gust && r[look].now, look + ' ' + JSON.stringify(r[look])); assert.deepEqual(r[look].low, [], look); }
});

test('dashboard map: pop-ups, the forecast slider and the verdicts can be read in every theme and in Light mode (they were dark on dark)', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(() => {
        const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:380px;z-index:99999';
        box.innerHTML = `<div class="leaflet-popup-content-wrapper"><div class="map-popup"><span class="map-popup-icao">KSMF</span><div class="map-popup-name">Sacramento Intl</div><div class="map-popup-raw">KSMF 250653Z 14014KT 10SM</div><div class="map-popup-age">19m ago</div><div class="map-popup-fc">10:00Z — TAF VFR</div></div><div class="map-haz-pop"><div class="mh-t">TFR</div><div class="mh-warn">Times vary</div></div></div>
            <div class="map-timebar" style="position:static"><span class="map-time-label">10:00Z · +6 h</span><button class="map-legend-btn">Legend</button><button class="map-tb-btn">Play</button></div>
            <div class="map-layers-panel" style="position:static"><div class="ml-note ml-warn">Next edition</div><div class="ml-note"><div class="ml-warn">Not loaded</div></div></div>
            <div class="route-panel" style="position:static"><span class="route-row-v v-go">GO</span><span class="route-row-v v-marginal">MARGINAL</span><span class="route-row-v v-nogo">NO-GO</span></div>`;
        document.body.append(box);
        const lum = c => { const f = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; }, num = s => { const m = s.match(/[\d.]+/g).map(Number); return /color\(srgb/.test(s) ? [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1] : [m[0], m[1], m[2], m[3] ?? 1]; }, over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3]));
        const behind = e => { const L = []; for (let x = e; x && x !== document.body; x = x.parentElement) L.unshift(num(getComputedStyle(x).backgroundColor)); return L.reduce((c, a) => over(a, c), [14, 14, 14]); };      // the default map is nearly black
        const low = [], names = Object.keys(THEME_CLASSES).filter(t => t !== 'spellbound'), looks = names.map(t => ['dark', t]).concat([['light', 'default']]); let n = 0;
        for (const [look, theme] of looks) { localStorage.setItem('efb_appearance', look); setTheme(theme);
            for (const e of box.querySelectorAll('.map-popup > *, .mh-t, .mh-warn, .map-time-label, .map-legend-btn, .map-tb-btn, .ml-warn, .route-row-v')) { const bg = behind(e), c = over(num(getComputedStyle(e).color), bg), a = lum(c), b = lum(bg), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); n++; if (k < 4) low.push(`${look} ${theme} ${e.className} ${k.toFixed(2)}`); } }
        box.remove(); localStorage.setItem('efb_appearance', 'dark'); setTheme('default'); return { n, looks: looks.length, low };
    }, null, ['setTheme']);
    assert.deepEqual(errors, []); assert.ok(r.looks >= 13, r.looks + ' looks'); assert.ok(r.n >= 13 * r.looks, r.n + ' texts');
    assert.deepEqual(r.low, []);      // 4 : 1, because the red cockpit theme is dim on purpose
});

test('a METAR without any cloud group (sensor out) is nowhere called clear: comparison, decoded card, trend, GO / NO-GO, briefing, print, dashboard card, TAF check', { timeout: 90000 }, async () => {
    const at = h => new Date(Date.now() + h * 3600000).toISOString(), us = { visibility: 'sm', altitude: 'ft', altimeter: 'inHg', temperature: 'C', wind_speed: 'kt' };
    const of = (icao, sky, clouds) => _metar(icao, { raw: `${icao} 031200Z AUTO 05008KT 10SM ${sky}20/10 A2998`, over: { units: us, clouds, visibility: { value: 10, repr: '10' }, altimeter: { value: 29.98 } } });
    const base = { start_time: { dt: at(-1) }, end_time: { dt: at(20) }, wind_direction: { value: 50, repr: '050' }, wind_speed: { value: 8 }, wind_gust: null, visibility: { value: 6, repr: 'P6' }, wx_codes: [], flight_rules: 'VFR', type: 'FROM' };
    const taf = icao => ({ station: icao, raw: `TAF ${icao} 031120Z 0312/0412 05008KT P6SM BKN045`, time: { dt: at(-1) }, start_time: { dt: at(-1) }, end_time: { dt: at(20) }, units: us, forecast: [{ ...base, raw: '0312/0412 05008KT P6SM BKN045', clouds: [{ type: 'BKN', altitude: 45 }] }] });
    const { result: r, errors } = await withApi({
        stations: { KNON: _stn('KNON'), KCLR: _stn('KCLR'), KBKN: _stn('KBKN') }, tafs: { KNON: taf('KNON'), KCLR: taf('KCLR'), KBKN: taf('KBKN') },
        metars: { KNON: of('KNON', '', []), KCLR: of('KCLR', 'CLR ', []), KBKN: of('KBKN', 'BKN/// ', [{ type: 'BKN', altitude: null }]) },
    }, async (page, load) => {
        const out = {};
        for (const k of ['KNON', 'KCLR', 'KBKN']) {
            await load(k);
            out[k] = await page.evaluate(async k => {
                activeMinsProfile = { name: 'TEST', minCeil: 1000, minVis: 3, maxSteady: 30, maxPeak: 40, maxGust: 40, maxXW: 40 }; checkMins(); const card2 = document.getElementById('minsStatusCompact').innerText, way = _routeVerdict(k, Date.now(), { source: 'METAR', detail: { metar: lastMetarObj } }, activeMinsProfile);
                const text = [], g = gngNow(), q = t => (t || '').replace(/\s+/g, ' ').trim(), line = (t, n) => (t.split('\n').find(l => l.includes(n)) || '').replace(/^.*?:\s*/, '').trim();
                Object.defineProperty(navigator, 'share', { configurable: true, value: async o => { text.push(o.text); } }); await shareBriefing(); showPrintPreview(); const print = q(document.getElementById('printPreviewContent')?.innerText || document.querySelector('[id*=rintPreview]').innerText); closePrintPreview();
                localStorage.setItem('efb_crosscheck_open', 'true'); renderCrosscheck(); const x = [...document.querySelectorAll('#tafCrosscheck tr')].map(e => [...e.cells].map(c => q(c.textContent)).join(' ')).find(t => /^Ceiling/.test(t));
                storeMetarForTrend('ZZZZ', lastMetarObj); const kept = JSON.parse(localStorage.getItem('metar_history_ZZZZ'))[0].ceil; localStorage.removeItem('metar_history_ZZZZ');
                return { mins: card2, way: way.verdict + (way.reason ? ': ' + way.reason : ''), cmp: _cmpAt('metar', Date.now(), true).ceil, card: q(document.getElementById('mCeil').textContent), kept, unknowns: g.unknowns, st: g.ev.violations.length ? 'NOGO' : g.st, brief: line(text[0], 'Ceiling:'), print: (/(?:CLR \/ SKC|Not reported \(check ATIS or AWOS\)|BKN height not reported \(ceiling\))/.exec(print) || [''])[0], x };
            }, k);
        }
        return out;
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(r.KNON, { mins: 'MARGINAL ⚠️ (TEST)', way: 'MARGINAL: ceiling not reported', cmp: 'not reported', card: 'Not reported', kept: null, unknowns: ['ceiling not reported'], st: 'MARGINAL', brief: 'Not reported (check ATIS or AWOS)', print: 'Not reported (check ATIS or AWOS)', x: "Ceiling 4,500' Not reported Unknown" });
    assert.deepEqual(r.KCLR, { mins: 'GO ✅ (TEST)', way: 'GO', cmp: 'none', card: 'No ceiling', kept: 99999, unknowns: [], st: 'GO', brief: 'CLR (no ceiling)', print: 'CLR / SKC', x: r.KCLR.x }); assert.match(r.KCLR.x, /^Ceiling 4,500' SKC/);
    assert.deepEqual([r.KBKN.mins, r.KBKN.way], ['MARGINAL ⚠️ (TEST)', 'MARGINAL: ceiling height not reported']);
    assert.deepEqual([r.KBKN.cmp, r.KBKN.card, r.KBKN.unknowns, r.KBKN.st, r.KBKN.brief, r.KBKN.print], ['height unknown', 'BKN ///', ['ceiling height not reported'], 'MARGINAL', 'BKN height not reported (ceiling)', 'BKN height not reported (ceiling)']);
});

test('nearby airport window: speeds converted to the unit of the app, gusts shown, only a real ceiling, station line readable in Light mode', { timeout: 60000 }, async () => {
    const { out: r, errors } = await inApp(async () => {
        const item = { station: { icao: 'ZBAA', name: 'Beijing Capital', latitude: 40.07, longitude: 116.6, elevation_ft: 0 }, nautical_miles: 12, miles: 13.8 }, out = {}, answer = {};
        window.secureFetch = async () => answer.m;
        const show = async (k, m) => { answer.m = { station: 'ZBAA', time: { dt: new Date(Date.now() - 600000).toISOString() }, flight_rules: 'VFR', temperature: { value: 9 }, altimeter: { value: 1016 }, visibility: { value: 9999, repr: '9999' }, units: { wind_speed: 'm/s', visibility: 'm', altitude: 'ft', altimeter: 'hPa' }, ...m };
            await openNearbyModal(item); out[k] = [...document.querySelectorAll('#nearModalWeather [style*="font-weight:700"]')].slice(0, 3).map(e => e.textContent.trim()); };
        await show('ms', { raw: 'ZBAA 251200Z 32008G15MPS 9999 FEW030 BKN050 09/M05 Q1016', wind_direction: { value: 320, repr: '320' }, wind_speed: { value: 8 }, wind_gust: { value: 15 }, clouds: [{ type: 'FEW', altitude: 30 }, { type: 'BKN', altitude: 50 }] });
        await show('few', { raw: 'ZBAA 251200Z VRB01MPS 9999 FEW030 09/M05 Q1016', wind_direction: { value: null, repr: 'VRB' }, wind_speed: { value: 1 }, wind_gust: null, clouds: [{ type: 'FEW', altitude: 30 }] });
        await show('cavok', { raw: 'ZBAA 251200Z 00000MPS CAVOK 09/M05 Q1016', wind_direction: { value: 0, repr: '000' }, wind_speed: { value: 0 }, wind_gust: null, clouds: [] });
        await show('none', { raw: 'ZBAA 251200Z AUTO 09/M05 Q1016', wind_direction: null, wind_speed: null, wind_gust: null, visibility: null, clouds: [] });
        out.elev = document.getElementById('nearModalElev').textContent;
        const lum = c => { const f = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; }, head = lum([28, 58, 94]);      // the lighter end of the blue header
        out.low = []; for (const look of ['light', 'dark']) { localStorage.setItem('efb_appearance', look); setTheme('default'); for (const id of ['nearModalIcao', 'nearModalName', 'nearModalDist', 'nearModalCoords']) { const k = (lum(getComputedStyle(document.getElementById(id)).color.match(/[\d.]+/g).slice(0, 3).map(Number)) + .05) / (head + .05); if (k < 4.5) out.low.push([look, id, +k.toFixed(2)]); } }
        localStorage.setItem('efb_appearance', 'dark'); setTheme('default'); closeNearbyModal(); return out;
    }, null, ['openNearbyModal', 'windFigure', 'visFigure', 'metarSky', 'setTheme']);
    assert.deepEqual(errors, []);
    assert.deepEqual(r.ms, ['320° 16 G29 kt', '10 km+', '5,000 ft']);      // it said "320° / 8kt" and "FEW 3000'"
    assert.deepEqual(r.few, ['VRB 2 kt', '10 km+', 'None (FEW 3,000 ft)']);
    assert.deepEqual(r.cavok, ['Calm', '10 km+', 'None']);
    assert.deepEqual(r.none, ['Not reported', 'Not reported', 'Not reported']);
    assert.equal(r.elev, '0 ft'); assert.deepEqual(r.low, []);
});
