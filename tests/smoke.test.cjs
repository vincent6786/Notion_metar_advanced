// Browser smoke test: serve public/ locally, load the app in Chromium with the
// API faked, and fail on any JavaScript error or missing same-origin file.
// Run: npm run test:smoke   (needs Playwright + Chromium)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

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
    const browser = await chromium.launch();
    try {
        const ctx = await browser.newContext();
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
